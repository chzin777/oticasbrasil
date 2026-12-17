import { randomBytes } from 'node:crypto';
import { CRM_CUSTOMER_ID, sameBuyer } from './guests.js';
import { enqueueIntegrationEvent, integrationConfigured } from './integration.js';
import { matchesScope } from './promotions.js';

/* Indique e ganhe (valores e regras em Marketing > Indique e ganhe)
   - Cada cliente tem um código de indicação (ex.: MARIA7K2Q), que também funciona como cupom e vai nos links de produto.
   - O amigo compra com o código e ganha o desconto da regra de cada produto.
   - Depois que o pagamento do amigo é confirmado (e passa o prazo definido), quem indicou ganha um cupom de
     crédito (CRED…) de uso único, só para a conta dele. */

const round = (value) => Math.round(value * 100) / 100;

/* Valores que valem para o produto: a regra do próprio produto ganha da regra da marca, que ganha da regra da categoria;
   sem regra, valem os valores gerais. Espelhada em src/lib/referral.ts */
export const referralRuleFor = (referral, product) => {
  const levels = [
    (scope) => ({ productIds: scope.productIds, brands: [], categories: [] }),
    (scope) => ({ productIds: [], brands: scope.brands, categories: [] }),
    (scope) => ({ productIds: [], brands: [], categories: scope.categories }),
  ];
  for (const only of levels) {
    const rule = referral.rules.find((item) => item.active && matchesScope(product, only(item.scope), false));
    if (rule) return rule;
  }
  return referral;
};

/* Desconto do amigo e crédito de quem indicou. Porcentagem: sobre cada produto. Valor em reais: uma vez por pedido,
   valendo o maior entre os produtos. lines: [{ product, quantity, unitPrice }]; paidRatio: parte do preço que foi
   mesmo paga (o crédito em % é sobre o valor já com os descontos). */
export const referralAmounts = (referral, lines, paidRatio = 1) => {
  const totals = { friend: { percent: 0, fixed: 0 }, reward: { percent: 0, fixed: 0 } };
  let subtotal = 0;
  for (const line of lines) {
    const rule = referralRuleFor(referral, line.product);
    const value = line.unitPrice * line.quantity;
    subtotal += value;
    for (const [side, base] of [['friend', value], ['reward', value * paidRatio]]) {
      const amount = rule[`${side}Value`];
      if (rule[`${side}Type`] === 'percentage') totals[side].percent += base * amount / 100;
      else totals[side].fixed = Math.max(totals[side].fixed, amount);
    }
  }
  return {
    friend: round(Math.min(subtotal, totals.friend.percent + totals.friend.fixed)),
    reward: round(totals.reward.percent + totals.reward.fixed),
  };
};

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randomPart = (length) => Array.from(randomBytes(length), (byte) => CODE_CHARS[byte % CODE_CHARS.length]).join('');
const firstNameOf = (name) => String(name || '').trim().split(/\s+/)[0] || '';
const namePart = (name) => firstNameOf(name)
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toUpperCase().replace(/[^A-Z]/g, '')
  .slice(0, 8) || 'AMIGO';
const brl = (value) => `R$ ${Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/* Código do cliente (gera na primeira vez) */
export const ensureReferralCode = async (pool, customerId) => {
  const { rows } = await pool.query('SELECT name, referral_code FROM customers WHERE id = $1', [customerId]);
  if (!rows[0]) return null;
  if (rows[0].referral_code) return rows[0].referral_code;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = `${namePart(rows[0].name)}${randomPart(4)}`;
    try {
      const { rows: updated } = await pool.query(
        'UPDATE customers SET referral_code = $2 WHERE id = $1 AND referral_code IS NULL RETURNING referral_code',
        [customerId, code],
      );
      if (updated[0]) return updated[0].referral_code;
      const { rows: current } = await pool.query('SELECT referral_code FROM customers WHERE id = $1', [customerId]);
      return current[0]?.referral_code ?? null;
    } catch (error) {
      if (error.code !== '23505') throw error; // código repetido: tenta outro
    }
  }
  throw new Error('Não foi possível gerar o código de indicação.');
};

/* Cupom de indicação (do amigo) ou de crédito (de quem indicou).
   Devolve null quando o código não é do programa; { error } quando é, mas não vale; ou { coupon, discount }.
   Com lock (dentro da transação do pedido), trava o código/cliente para dois pedidos ao mesmo tempo não passarem do limite. */
export const evaluateReferralCoupon = async (queryable, settings, code, subtotal, customerId, { lock = false, lines = null } = {}) => {
  const { rows: rewards } = await queryable.query(
    `SELECT r.referrer_id, r.coupon_code, r.amount, r.min_subtotal, r.expires_at,
            (o.status = 'canceled' OR COALESCE(o.payment_status, '') = 'refunded') AS undone
       FROM referral_rewards r JOIN orders o ON o.id = r.referred_order_id
      WHERE UPPER(r.coupon_code) = $1`,
    [code],
  );
  const reward = rewards[0];
  if (reward) {
    if (!customerId) return { error: 'Entre na sua conta para usar este cupom.' };
    if (reward.referrer_id !== customerId) return { error: 'Este cupom é de outra conta.' };
    if (reward.undone) return { error: 'A compra do amigo foi cancelada, e este crédito não vale mais.' };
    if (reward.expires_at && new Date(reward.expires_at).getTime() < Date.now()) return { error: 'Este cupom expirou.' };
    const minSubtotal = Number(reward.min_subtotal || 0);
    if (minSubtotal > 0 && subtotal < minSubtotal) return { error: `Cupom válido para compras a partir de ${brl(minSubtotal)}.` };
    if (lock) await queryable.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`coupon:${code}`]);
    const { rows: used } = await queryable.query(
      `SELECT 1 FROM orders WHERE UPPER(coupon_code) = $1 AND status <> 'canceled' LIMIT 1`,
      [code],
    );
    if (used[0]) return { error: 'Você já usou este cupom.' };
    return {
      coupon: { desc: `Crédito do Indique e ganhe (${brl(reward.amount)})` },
      discount: Math.min(subtotal, Number(reward.amount)),
    };
  }

  const { rows: owners } = await queryable.query('SELECT id, name, cpf FROM customers WHERE UPPER(referral_code) = $1', [code]);
  const owner = owners[0];
  if (!owner) return null;
  if (!settings.referral.enabled) return { error: 'O programa Indique e ganhe não está ativo no momento.' };
  if (customerId) {
    const { rows: [buyer] } = await queryable.query('SELECT cpf FROM customers WHERE id = $1', [customerId]);
    if (owner.id === customerId || (buyer?.cpf && buyer.cpf === owner.cpf)) return { error: 'Seu código é para indicar amigos; ele não vale nas suas compras.' };
    if (settings.referral.firstPurchaseOnly) {
      if (lock) await queryable.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`referral-first:${buyer?.cpf || customerId}`]);
      const { rows: previous } = await queryable.query(
        `SELECT 1 FROM orders WHERE ${sameBuyer('$1')} AND status <> 'canceled' LIMIT 1`,
        [customerId],
      );
      if (previous[0]) return { error: 'O código de indicação vale só na primeira compra.' };
    }
  }
  const { friendMinSubtotal } = settings.referral;
  if (subtotal < friendMinSubtotal) return { error: `Código de indicação válido para compras a partir de ${brl(friendMinSubtotal)}.` };
  // Sem a lista de produtos (página aberta antes desta versão), usa os valores gerais
  const amounts = referralAmounts(settings.referral, lines ?? [{ product: null, quantity: 1, unitPrice: subtotal }]);
  if (amounts.friend <= 0 && amounts.reward <= 0) return { error: 'Os produtos da sacola não participam do Indique e ganhe.' };
  const name = firstNameOf(owner.name);
  return {
    referral: true,
    coupon: { desc: `Indicação${name ? ` de ${name}` : ''}${settings.referral.firstPurchaseOnly ? ' na primeira compra' : ''}` },
    discount: Math.min(subtotal, amounts.friend),
  };
};

/* Cria o cupom de crédito de quem indicou para cada pedido pago com código de indicação, passado o prazo de liberação
   (idempotente: um cupom por pedido; os dois containers do deploy podem rodar juntos) */
export const grantReferralRewards = async (pool, settings) => {
  const { rewardDelayDays, maxRewards, rewardMinSubtotal, rewardValidDays } = settings.referral;
  const { rows } = await pool.query(
    `SELECT o.id AS order_id, o.customer_id, o.referral_reward, c.id AS referrer_id
       FROM orders o
       JOIN customers c ON c.referral_code IS NOT NULL AND UPPER(c.referral_code) = UPPER(o.coupon_code)
       LEFT JOIN referral_rewards r ON r.referred_order_id = o.id
      WHERE o.referral_reward > 0 AND o.payment_status = 'paid' AND o.status <> 'canceled'
        AND o.paid_at <= NOW() - make_interval(days => $1::int)
        AND r.id IS NULL AND c.id <> o.customer_id
        AND ($2::int = 0 OR (SELECT COUNT(*) FROM referral_rewards g WHERE g.referrer_id = c.id) < $2::int)
      ORDER BY o.paid_at
      LIMIT 100`,
    [rewardDelayDays, maxRewards],
  );
  let created = 0;
  for (const row of rows) {
    const expiresAt = new Date(Date.now() + rewardValidDays * 24 * 60 * 60 * 1000);
    const { rowCount } = await pool.query(
      `INSERT INTO referral_rewards (referrer_id, referred_order_id, referred_customer_id, coupon_code, amount, min_subtotal, expires_at)
       SELECT $1::uuid, $2::uuid, $3::uuid, $4, $5::numeric, $6::numeric, $7::timestamptz
        WHERE $8::int = 0 OR (SELECT COUNT(*) FROM referral_rewards g WHERE g.referrer_id = $1::uuid) < $8::int
       ON CONFLICT DO NOTHING`,
      [row.referrer_id, row.order_id, row.customer_id, `CRED${randomPart(6)}`, row.referral_reward, rewardMinSubtotal, expiresAt, maxRewards],
    );
    if (rowCount) await enqueueReferral(pool, row.order_id).catch((error) => console.warn('[indique] CRM:', error.message));
    created += rowCount;
  }
  return created;
};

/* Indicações do site, uma por pedido feito com código: quem indicou, quem comprou, valores e o crédito */
const REFERRAL_ROWS = `
  SELECT o.id AS order_id, o.created_at, o.paid_at, o.status, o.payment_status, o.subtotal, o.total, o.referral_discount, o.referral_reward,
         c.id AS referred_id, ${CRM_CUSTOMER_ID} AS referred_crm_id, c.name AS referred_name, c.phone AS referred_phone,
         i.id AS referrer_id, i.name AS referrer_name, i.phone AS referrer_phone, i.referral_code,
         (SELECT array_agg(it.product_snapshot->>'name' ORDER BY it.id) FROM order_items it WHERE it.order_id = o.id) AS products,
         r.coupon_code AS reward_code, r.amount AS reward_amount, r.created_at AS reward_at, r.expires_at AS reward_expires_at,
         u.created_at AS reward_used_at
    FROM orders o
    JOIN customers c ON c.id = o.customer_id
    JOIN customers i ON UPPER(i.referral_code) = UPPER(o.coupon_code)
    LEFT JOIN referral_rewards r ON r.referred_order_id = o.id
    LEFT JOIN LATERAL (
      SELECT s.created_at FROM orders s WHERE UPPER(s.coupon_code) = UPPER(r.coupon_code) AND s.status <> 'canceled' LIMIT 1
    ) u ON TRUE
   WHERE o.referral_reward IS NOT NULL`;

const referralStatus = (row) => {
  if (row.status === 'canceled' || row.payment_status === 'refunded') return 'canceled';
  if (row.reward_used_at) return 'used';
  if (row.reward_code) return row.reward_expires_at && new Date(row.reward_expires_at).getTime() < Date.now() ? 'expired' : 'released';
  return row.payment_status === 'paid' ? 'paid' : 'awaiting_payment';
};

const referralView = (row) => ({
  orderId: row.order_id,
  status: referralStatus(row),
  createdAt: row.created_at,
  paidAt: row.paid_at,
  subtotal: Number(row.subtotal),
  total: Number(row.total),
  discount: Number(row.referral_discount || 0),
  code: row.referral_code,
  products: (row.products || []).filter(Boolean).slice(0, 10),
  referrer: { customerId: row.referrer_id, name: row.referrer_name, phone: row.referrer_phone },
  referred: { customerId: row.referred_crm_id, name: row.referred_name, phone: row.referred_phone },
  reward: {
    amount: Number(row.reward_amount ?? row.referral_reward ?? 0),
    code: row.reward_code,
    releasedAt: row.reward_at,
    expiresAt: row.reward_expires_at,
    usedAt: row.reward_used_at,
  },
});

/* Manda a indicação para o CRM (tela Indicação Premiada). orderId: compra do amigo ou compra que usou o crédito */
export const enqueueReferral = async (queryable, orderId) => {
  if (!integrationConfigured) return;
  const { rows } = await queryable.query(
    `${REFERRAL_ROWS} AND (o.id = $1 OR o.id = (
       SELECT g.referred_order_id FROM orders used JOIN referral_rewards g ON UPPER(g.coupon_code) = UPPER(used.coupon_code) WHERE used.id = $1))`,
    [orderId],
  );
  for (const row of rows) await enqueueIntegrationEvent(queryable, 'referral.upsert', { ...referralView(row), sentAt: new Date().toISOString() });
};

/* Painel: números do programa e as últimas indicações */
export const referralReport = async (pool) => {
  const [{ rows }, { rows: [totals] }] = await Promise.all([
    pool.query(`${REFERRAL_ROWS} ORDER BY o.created_at DESC LIMIT 100`),
    pool.query(
      `SELECT COUNT(*) FILTER (WHERE o.status <> 'canceled')::int AS orders,
              COALESCE(SUM(o.total) FILTER (WHERE o.payment_status = 'paid' AND o.status <> 'canceled'), 0) AS sold,
              COALESCE(SUM(o.referral_discount) FILTER (WHERE o.payment_status = 'paid' AND o.status <> 'canceled'), 0) AS discounts,
              (SELECT COALESCE(SUM(amount), 0) FROM referral_rewards) AS credits
         FROM orders o WHERE o.referral_reward IS NOT NULL`,
    ),
  ]);
  return {
    totals: { orders: totals.orders, sold: Number(totals.sold), discounts: Number(totals.discounts), credits: Number(totals.credits) },
    items: rows.map(referralView),
  };
};

/* Painel do cliente: código, amigos que compraram e cupons de crédito */
export const referralSummary = async (pool, customerId, settings) => {
  const code = await ensureReferralCode(pool, customerId);
  const [{ rows: friends }, { rows: rewards }] = await Promise.all([
    pool.query(
      `SELECT COUNT(*) FILTER (WHERE o.status <> 'canceled')::int AS orders,
              COUNT(*) FILTER (WHERE o.status <> 'canceled' AND o.payment_status <> 'paid')::int AS pending
         FROM orders o
        WHERE UPPER(o.coupon_code) = UPPER($1) AND o.customer_id <> $2`,
      [code, customerId],
    ),
    pool.query(
      `SELECT r.coupon_code, r.amount, r.min_subtotal, r.expires_at, r.created_at,
              EXISTS (SELECT 1 FROM orders f WHERE f.id = r.referred_order_id AND (f.status = 'canceled' OR f.payment_status = 'refunded')) AS undone,
              EXISTS (SELECT 1 FROM orders o WHERE UPPER(o.coupon_code) = UPPER(r.coupon_code) AND o.status <> 'canceled') AS used
         FROM referral_rewards r
        WHERE r.referrer_id = $1
        ORDER BY r.created_at DESC`,
      [customerId],
    ),
  ]);
  return {
    enabled: settings.referral.enabled,
    code,
    friendsWhoBought: friends[0]?.orders ?? 0,
    friendsPending: friends[0]?.pending ?? 0,
    // Crédito de compra cancelada não aparece (só se já foi usado)
    rewards: rewards.filter((reward) => reward.used || !reward.undone).map((reward) => ({
      code: reward.coupon_code,
      amount: Number(reward.amount),
      minSubtotal: Number(reward.min_subtotal),
      expiresAt: reward.expires_at,
      createdAt: reward.created_at,
      used: reward.used,
      expired: !reward.used && reward.expires_at && new Date(reward.expires_at).getTime() < Date.now(),
    })),
  };
};

/* Aviso para quem chega pelo link (?indicacao=CODIGO): nome de quem indicou */
export const referralInvite = async (pool, settings, code) => {
  if (!settings.referral.enabled || !code) return null;
  const { rows } = await pool.query('SELECT name, referral_code FROM customers WHERE UPPER(referral_code) = $1', [code]);
  if (!rows[0]) return null;
  const { firstPurchaseOnly, friendValue, rules } = settings.referral;
  return {
    code: rows[0].referral_code,
    name: firstNameOf(rows[0].name),
    firstPurchaseOnly,
    // Há desconto para o amigo em pelo menos parte da loja
    discount: friendValue > 0 || rules.some((rule) => rule.active && rule.friendValue > 0),
  };
};
