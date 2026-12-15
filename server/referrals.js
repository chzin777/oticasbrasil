import { randomBytes } from 'node:crypto';
import { sameBuyer } from './guests.js';

/* Indique e ganhe
   - Cada cliente tem um código de indicação (ex.: MARIA7K2Q), que também funciona como cupom.
   - O amigo usa o código na 1ª compra e ganha settings.referral.friendPercent% de desconto.
   - Quando o pagamento do amigo é confirmado, quem indicou ganha um cupom de crédito (CRED…) de uso único,
     só para a conta dele, com valor, compra mínima e validade definidos em Configurações. */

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
export const evaluateReferralCoupon = async (queryable, settings, code, subtotal, customerId, { lock = false } = {}) => {
  const { rows: rewards } = await queryable.query(
    'SELECT referrer_id, coupon_code, amount, min_subtotal, expires_at FROM referral_rewards WHERE UPPER(coupon_code) = $1',
    [code],
  );
  const reward = rewards[0];
  if (reward) {
    if (!customerId) return { error: 'Entre na sua conta para usar este cupom.' };
    if (reward.referrer_id !== customerId) return { error: 'Este cupom é de outra conta.' };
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
    if (lock) await queryable.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`referral-first:${buyer?.cpf || customerId}`]);
    const { rows: previous } = await queryable.query(
      `SELECT 1 FROM orders WHERE ${sameBuyer('$1')} AND status <> 'canceled' LIMIT 1`,
      [customerId],
    );
    if (previous[0]) return { error: 'O código de indicação vale só na primeira compra.' };
  }
  const percent = settings.referral.friendPercent;
  const name = firstNameOf(owner.name);
  return {
    coupon: { desc: `Indicação${name ? ` de ${name}` : ''}: ${percent}% OFF na primeira compra` },
    discount: subtotal * percent / 100,
  };
};

/* Cria o cupom de crédito de quem indicou para cada pedido pago com código de indicação (idempotente:
   um cupom por pedido; os dois containers do deploy podem rodar juntos) */
export const grantReferralRewards = async (pool, settings) => {
  const { rows } = await pool.query(
    `SELECT o.id AS order_id, o.customer_id, c.id AS referrer_id
       FROM orders o
       JOIN customers c ON c.referral_code IS NOT NULL AND UPPER(c.referral_code) = UPPER(o.coupon_code)
       LEFT JOIN referral_rewards r ON r.referred_order_id = o.id
      WHERE o.payment_status = 'paid' AND o.status <> 'canceled' AND r.id IS NULL AND c.id <> o.customer_id
      LIMIT 100`,
  );
  let created = 0;
  for (const row of rows) {
    const expiresAt = new Date(Date.now() + settings.referral.rewardValidDays * 24 * 60 * 60 * 1000);
    const { rowCount } = await pool.query(
      `INSERT INTO referral_rewards (referrer_id, referred_order_id, referred_customer_id, coupon_code, amount, min_subtotal, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT DO NOTHING`,
      [row.referrer_id, row.order_id, row.customer_id, `CRED${randomPart(6)}`, settings.referral.rewardAmount, settings.referral.rewardMinSubtotal, expiresAt],
    );
    created += rowCount;
  }
  return created;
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
    friendPercent: settings.referral.friendPercent,
    rewardAmount: settings.referral.rewardAmount,
    rewardMinSubtotal: settings.referral.rewardMinSubtotal,
    rewardValidDays: settings.referral.rewardValidDays,
    friendsWhoBought: friends[0]?.orders ?? 0,
    friendsPending: friends[0]?.pending ?? 0,
    rewards: rewards.map((reward) => ({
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

/* Aviso para quem chega pelo link (?indicacao=CODIGO): nome de quem indicou e o desconto */
export const referralInvite = async (pool, settings, code) => {
  if (!settings.referral.enabled || !code) return null;
  const { rows } = await pool.query('SELECT name, referral_code FROM customers WHERE UPPER(referral_code) = $1', [code]);
  if (!rows[0]) return null;
  return { code: rows[0].referral_code, name: firstNameOf(rows[0].name), friendPercent: settings.referral.friendPercent };
};
