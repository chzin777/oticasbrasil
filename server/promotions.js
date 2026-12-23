/* Promoções do Marketing: frete grátis, ofertas relâmpago, kits (compre junto) e aviso de baixa de preço.
   As regras de preço são espelhadas em src/lib/promotions.ts (a loja mostra o mesmo que o servidor cobra). */

import { sameBuyer } from './guests.js';

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const flag = (value, fallback) => (typeof value === 'boolean' ? value : fallback);
const object = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
const number = (value, fallback, min, max) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
};
const money = (value) => Math.round(number(value, 0, 0, 1000000) * 100) / 100;
const stringList = (value, max = 500, length = 120) => (Array.isArray(value)
  ? [...new Set(value.filter((item) => typeof item === 'string').map((item) => item.trim().slice(0, length)).filter(Boolean))].slice(0, max)
  : []);
const isoDate = (value) => {
  const time = Date.parse(String(value || ''));
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
};
const id = (value) => (typeof value === 'string' && /^[a-z0-9-]{4,64}$/i.test(value) ? value : `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
const SHIPPING_SERVICE_KEYS = ['pac', 'sedex', 'sedex12', 'sedex10'];
const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

/* Produtos, marcas e categorias de uma regra; tudo vazio = vale para todos */
export const normalizeScope = (value) => {
  const scope = object(value);
  return {
    productIds: stringList(scope.productIds, 2000),
    brands: stringList(scope.brands, 300),
    categories: stringList(scope.categories, 20),
  };
};

/* Oferta relâmpago também aceita tags; `tags` (nome, produtos e regras) é preenchido na leitura e nunca gravado */
const normalizeOfferScope = (value) => ({ ...normalizeScope(value), tagIds: stringList(object(value).tagIds, 100) });

const scopeIsEmpty = (scope) => !scope.productIds.length && !scope.brands.length && !scope.categories.length && !scope.tagIds?.length;

const lower = (value) => String(value || '').trim().toLowerCase();

/* Produto vinculado à tag diretamente ou por atributo (marca, categoria, material...) */
const matchesTag = (product, tag) => tag.productIds.includes(product.id)
  || tag.rules.some((rule) => lower(rule.value) && lower(product[rule.attribute]) === lower(rule.value));

export const matchesScope = (product, scope, emptyMatches) => {
  if (!product) return false;
  if (scopeIsEmpty(scope)) return emptyMatches;
  return scope.productIds.includes(product.id)
    || scope.brands.some((brand) => lower(brand) === lower(product.brand))
    || scope.categories.includes(product.category)
    || Boolean(scope.tags?.some((tag) => matchesTag(product, tag)));
};

export const defaultPromotions = {
  freeShipping: {
    enabled: false,
    minSubtotal: 0,
    minItems: 1,
    include: { productIds: [], brands: [], categories: [] },
    exclude: { productIds: [], brands: [], categories: [] },
    states: [],
    /** Serviços dos Correios que ficam grátis (pac, sedex, sedex12, sedex10); vazio = a opção mais barata */
    services: [],
  },
  flashOffers: [],
  kits: [],
};

export const normalizePromotions = (input) => {
  const source = object(input);
  const shipping = object(source.freeShipping);
  return {
    freeShipping: {
      enabled: flag(shipping.enabled, false),
      minSubtotal: money(shipping.minSubtotal),
      minItems: Math.round(number(shipping.minItems, 1, 1, 99)),
      include: normalizeScope(shipping.include),
      exclude: normalizeScope(shipping.exclude),
      states: stringList(shipping.states, 27, 2).map((uf) => uf.toUpperCase()).filter((uf) => UFS.includes(uf)),
      services: [...new Set(stringList(shipping.services, 4, 10).map((service) => service.toLowerCase()).filter((service) => SHIPPING_SERVICE_KEYS.includes(service)))],
    },
    flashOffers: (Array.isArray(source.flashOffers) ? source.flashOffers : []).slice(0, 50).map((raw) => {
      const offer = object(raw);
      return {
        id: id(offer.id),
        name: text(offer.name, 80) || 'Oferta relâmpago',
        active: flag(offer.active, true),
        startsAt: isoDate(offer.startsAt),
        endsAt: isoDate(offer.endsAt),
        discountType: offer.discountType === 'fixed' ? 'fixed' : 'percentage',
        discountValue: offer.discountType === 'fixed' ? money(offer.discountValue) : number(offer.discountValue, 0, 0, 95),
        scope: normalizeOfferScope(offer.scope),
        unitsPerProduct: Math.round(number(offer.unitsPerProduct, 0, 0, 100000)),
        showOnHome: flag(offer.showOnHome, true),
      };
    }),
    kits: (Array.isArray(source.kits) ? source.kits : []).slice(0, 100).map((raw) => {
      const kit = object(raw);
      const items = (Array.isArray(kit.items) ? kit.items : [])
        .map((item) => ({ productId: text(object(item).productId, 120), quantity: Math.round(number(object(item).quantity, 1, 1, 10)) }))
        .filter((item, index, list) => item.productId && list.findIndex((other) => other.productId === item.productId) === index)
        .slice(0, 6);
      return {
        id: id(kit.id),
        name: text(kit.name, 80) || 'Compre junto',
        active: flag(kit.active, true),
        items,
        discountType: kit.discountType === 'fixed' ? 'fixed' : 'percentage',
        discountValue: kit.discountType === 'fixed' ? money(kit.discountValue) : number(kit.discountValue, 0, 0, 90),
      };
    }),
  };
};

export class PromotionsError extends Error {}

export const validatePromotions = (promotions) => {
  for (const offer of promotions.flashOffers) {
    if (!offer.startsAt || !offer.endsAt) throw new PromotionsError(`Informe o início e o fim da oferta "${offer.name}".`);
    if (Date.parse(offer.endsAt) <= Date.parse(offer.startsAt)) throw new PromotionsError(`O fim da oferta "${offer.name}" precisa ser depois do início.`);
    if (!(offer.discountValue > 0)) throw new PromotionsError(`Informe o desconto da oferta "${offer.name}".`);
    if (scopeIsEmpty(offer.scope)) throw new PromotionsError(`Escolha os produtos, marcas, categorias ou tags da oferta "${offer.name}".`);
  }
  for (const kit of promotions.kits) {
    if (kit.items.length < 2) throw new PromotionsError(`O kit "${kit.name}" precisa de pelo menos 2 produtos.`);
    if (!(kit.discountValue > 0)) throw new PromotionsError(`Informe o desconto do kit "${kit.name}".`);
  }
};

export const loadPromotions = async (pool) => {
  const { rows } = await pool.query('SELECT data FROM store_promotions WHERE id = 1');
  const promotions = normalizePromotions(rows[0]?.data);
  const tagIds = [...new Set(promotions.flashOffers.flatMap((offer) => offer.scope.tagIds))];
  if (!tagIds.length) return promotions;
  // Lido a cada consulta: produto que entra ou sai da tag entra ou sai da oferta na hora
  const { rows: tags } = await pool.query(
    `SELECT t.id::text, t.name,
            ARRAY(SELECT a.product_id FROM product_tag_assignments a WHERE a.tag_id = t.id) AS product_ids,
            COALESCE((SELECT jsonb_agg(jsonb_build_object('attribute', r.attribute, 'value', r.value)) FROM product_tag_rules r WHERE r.tag_id = t.id), '[]'::jsonb) AS rules
       FROM product_tags t WHERE t.id::text = ANY($1::text[])`,
    [tagIds],
  );
  const byId = new Map(tags.map((tag) => [tag.id, { id: tag.id, name: tag.name, productIds: tag.product_ids, rules: tag.rules }]));
  for (const { scope } of promotions.flashOffers) scope.tags = scope.tagIds.map((tagId) => byId.get(tagId)).filter(Boolean);
  return promotions;
};

/* ---------- Ofertas relâmpago ---------- */

const round = (value) => Math.round(value * 100) / 100;

const offerRunning = (offer, now) => offer.active
  && offer.startsAt && offer.endsAt
  && Date.parse(offer.startsAt) <= now && now < Date.parse(offer.endsAt);

/* Unidades vendidas em cada oferta (pedidos cancelados devolvem as unidades): chave "oferta:produto" */
export const loadFlashSold = async (pool) => {
  const { rows } = await pool.query(
    `SELECT oi.product_snapshot->>'flashOfferId' AS offer_id, oi.product_id, SUM(oi.quantity)::int AS sold
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
      WHERE o.status <> 'canceled' AND oi.product_snapshot ? 'flashOfferId'
      GROUP BY 1, 2`,
  );
  return new Map(rows.map((row) => [`${row.offer_id}:${row.product_id}`, row.sold]));
};

/* Oferta que vale agora para o produto (a primeira da lista que ainda tem unidades) */
export const flashOfferFor = (product, offers, sold, now = Date.now()) => {
  for (const offer of offers) {
    if (!offerRunning(offer, now) || !matchesScope(product, offer.scope, false)) continue;
    const remaining = offer.unitsPerProduct > 0
      ? Math.max(0, offer.unitsPerProduct - (sold.get(`${offer.id}:${product.id}`) || 0))
      : null;
    if (remaining === 0) continue;
    const base = Number(product.price) || 0;
    const price = offer.discountType === 'fixed'
      ? Math.max(0.01, round(base - offer.discountValue))
      : Math.max(0.01, round(base * (1 - offer.discountValue / 100)));
    if (price >= base) continue;
    return { offer, price, basePrice: base, remaining };
  }
  return null;
};

/* Produto com o preço da oferta aplicado (o "De" passa a ser o preço normal) */
export const withFlashOffer = (product, offers, sold, now = Date.now()) => {
  const match = flashOfferFor(product, offers, sold, now);
  if (!match) return product;
  return {
    ...product,
    price: match.price,
    originalPrice: Math.max(Number(product.originalPrice) || 0, match.basePrice),
    flashOffer: { id: match.offer.id, name: match.offer.name, endsAt: match.offer.endsAt, remaining: match.remaining, basePrice: match.basePrice },
  };
};

/* ---------- Frete grátis ---------- */

/* lines: [{ product, quantity, unitPrice }]; state: UF do endereço (null = ainda não informado) */
export const evaluateFreeShipping = (config, lines, state = null) => {
  if (!config.enabled) return { enabled: false, applies: false, remaining: 0 };
  const eligible = lines.filter((line) => matchesScope(line.product, config.include, true) && !matchesScope(line.product, config.exclude, false));
  const subtotal = eligible.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const quantity = eligible.reduce((sum, line) => sum + line.quantity, 0);
  const regionOk = !config.states.length || !state || config.states.includes(String(state).toUpperCase());
  return {
    enabled: true,
    applies: quantity > 0 && quantity >= config.minItems && subtotal >= config.minSubtotal && regionOk,
    remaining: round(Math.max(0, config.minSubtotal - subtotal)),
    missingItems: Math.max(0, config.minItems - quantity),
    regionOk,
  };
};

/* ---------- Kits (compre junto) ---------- */

/* Desconto dos kits completos na sacola; cada unidade entra em um kit só (o de maior desconto primeiro) */
export const evaluateKits = (kits, lines) => {
  const available = new Map();
  const prices = new Map();
  for (const line of lines) {
    available.set(line.product.id, (available.get(line.product.id) || 0) + line.quantity);
    prices.set(line.product.id, line.unitPrice);
  }
  const candidates = kits
    .filter((kit) => kit.active && kit.items.length >= 2 && kit.items.every((item) => prices.has(item.productId)))
    .map((kit) => {
      const value = kit.items.reduce((sum, item) => sum + prices.get(item.productId) * item.quantity, 0);
      const discount = kit.discountType === 'fixed' ? Math.min(value, kit.discountValue) : value * kit.discountValue / 100;
      return { kit, discount };
    })
    .sort((a, b) => b.discount - a.discount);
  let total = 0;
  const applied = [];
  for (const { kit, discount } of candidates) {
    const times = Math.min(...kit.items.map((item) => Math.floor((available.get(item.productId) || 0) / item.quantity)));
    if (times < 1) continue;
    kit.items.forEach((item) => available.set(item.productId, available.get(item.productId) - item.quantity * times));
    total += discount * times;
    applied.push({ id: kit.id, name: kit.name, times, discount: round(discount * times) });
  }
  return { discount: round(total), applied };
};

/* ---------- Rotas ---------- */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const registerPromotions = (app, deps) => {
  const {
    pool, redis, jsonError, requireSameOrigin, requireAdmin, audit, getSession, loadStoreState, currentProducts,
    sendEmail, emailLayout, itemsTable, escapeHtml, limitByIp, siteUrl, evaluateCoupon, couponLimitError, crmCustomerProfile, crmMarketPrice,
  } = deps;

  /* Configuração pública: o que a loja precisa para mostrar preços, barra de frete e kits */
  app.get('/api/store/offers', async (_req, res, next) => {
    try {
      const [promotions, sold] = await Promise.all([loadPromotions(pool), loadFlashSold(pool)]);
      const now = Date.now();
      res.set('Cache-Control', 'no-store');
      res.json({
        serverTime: new Date(now).toISOString(),
        freeShipping: promotions.freeShipping,
        // Só as ofertas que ainda vão acontecer ou estão valendo (com o que já foi vendido de cada produto)
        flashOffers: promotions.flashOffers
          .filter((offer) => offer.active && offer.endsAt && Date.parse(offer.endsAt) > now)
          .map((offer) => ({
            ...offer,
            sold: Object.fromEntries([...sold.entries()]
              .filter(([key]) => key.startsWith(`${offer.id}:`))
              .map(([key, value]) => [key.slice(offer.id.length + 1), value])),
          })),
        kits: promotions.kits.filter((kit) => kit.active),
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/admin/promotions', requireAdmin('catalog'), async (_req, res, next) => {
    try {
      res.json({ promotions: await loadPromotions(pool) });
    } catch (error) {
      next(error);
    }
  });

  app.put('/api/admin/promotions', requireSameOrigin, requireAdmin('catalog'), async (req, res, next) => {
    try {
      const promotions = normalizePromotions(req.body);
      validatePromotions(promotions);
      await pool.query(
        `INSERT INTO store_promotions (id, data, updated_at) VALUES (1, $1::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
        [JSON.stringify(promotions)],
      );
      await audit(req.admin, 'promotions.update', 'promotions', null);
      res.json({ promotions: await loadPromotions(pool) });
    } catch (error) {
      if (error instanceof PromotionsError) return jsonError(res, 400, error.message);
      next(error);
    }
  });

  /* ---------- Avise-me se baixar o preço ---------- */

  const effectivePrices = async () => {
    const [state, promotions, sold] = await Promise.all([loadStoreState(), loadPromotions(pool), loadFlashSold(pool)]);
    const now = Date.now();
    return new Map(currentProducts(state)
      .filter((product) => product?.active === true)
      .map((product) => [product.id, withFlashOffer(product, promotions.flashOffers, sold, now)]));
  };

  app.post('/api/store/price-alerts', requireSameOrigin, async (req, res, next) => {
    try {
      if (!(await limitByIp(req, res, 'price-alert-attempts', 30, 3600))) return;
      let email = String(req.body?.email || '').trim().toLowerCase().slice(0, 254);
      // Logado: usa o e-mail da conta (a lista de desejos inscreve sozinha)
      if (!email) {
        const session = await getSession(req).catch(() => null);
        if (session?.role === 'customer') {
          const { rows } = await pool.query('SELECT email FROM customers WHERE id = $1', [session.id]);
          email = String(rows[0]?.email || '').toLowerCase();
        }
        // Sem login e sem e-mail não é erro: o botão de aviso pede o e-mail e a lista de desejos só não inscreve
        if (!email) return res.json({ needsEmail: true });
      }
      if (!EMAIL.test(email)) return jsonError(res, 400, 'Informe um e-mail válido.');
      const productId = String(req.body?.productId || '').slice(0, 120);
      const product = (await effectivePrices()).get(productId);
      if (!product) return jsonError(res, 404, 'Produto não encontrado.');
      // Uma inscrição pendente por e-mail e produto: inscrever de novo atualiza o preço de referência
      await pool.query(
        `INSERT INTO price_alerts (email, product_id, base_price) VALUES ($1, $2, $3)
         ON CONFLICT (LOWER(email), product_id) WHERE notified_at IS NULL
         DO UPDATE SET base_price = EXCLUDED.base_price, created_at = NOW()`,
        [email, productId, Number(product.price)],
      );
      res.status(201).json({ ok: true, email });
    } catch (error) {
      next(error);
    }
  });

  const ALERTS_SQL = `WITH alerts AS (
      SELECT id, 'price' AS kind, email, NULL AS phone, NULL AS name, product_id, base_price, notified_price, created_at, notified_at
      FROM price_alerts
      UNION ALL
      SELECT id, 'stock', email, phone, name, product_id, NULL, NULL, created_at, notified_at
      FROM stock_alerts
    )
    SELECT a.*, c.id AS customer_id, c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone, c.cpf AS customer_cpf,
           (SELECT MAX(m.created_at) FROM alert_messages m WHERE m.alert_id = a.id) AS contacted_at,
           EXISTS (
             SELECT 1 FROM orders o JOIN order_items i ON i.order_id = o.id
             WHERE o.customer_id = c.id AND i.product_id = a.product_id AND o.created_at > a.created_at
               AND o.payment_status = 'paid' AND o.status <> 'canceled'
           ) AS bought
    FROM alerts a
    LEFT JOIN LATERAL (
      SELECT id, name, email, phone, cpf FROM customers
      WHERE LOWER(email) = LOWER(a.email)
         OR (a.email IS NULL AND regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g') IN (a.phone, SUBSTRING(a.phone FROM 3)))
      ORDER BY guest, created_at LIMIT 1
    ) c ON TRUE`;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const loadAlert = async (alertId) => {
    if (!UUID.test(alertId)) return null;
    const { rows } = await pool.query(`${ALERTS_SQL} WHERE a.id = $1`, [alertId]);
    return rows[0] || null;
  };

  /* Painel: quem pediu aviso de preço ou de volta ao estoque, com o cadastro da loja quando existe */
  app.get('/api/admin/product-alerts', requireAdmin('customers'), async (_req, res, next) => {
    try {
      const [{ rows }, state, prices] = await Promise.all([
        pool.query(`${ALERTS_SQL} ORDER BY a.created_at DESC LIMIT 2000`),
        loadStoreState(),
        effectivePrices(),
      ]);
      const products = new Map(currentProducts(state).map((product) => [product.id, product]));
      res.json({
        alerts: rows.map((row) => {
          const product = products.get(row.product_id);
          const active = prices.get(row.product_id);
          const email = row.email || row.customer_email || '';
          const phone = row.phone || row.customer_phone || '';
          return {
            id: row.id,
            kind: row.kind,
            name: row.customer_name || row.name || '',
            email,
            phone,
            hasAccount: Boolean(row.customer_id),
            customerId: row.customer_id || null,
            contactedAt: row.contacted_at || null,
            bought: Boolean(row.bought),
            // O CRM junta o cadastro primeiro pelo CPF, depois pelo e-mail
            crmSearch: row.customer_cpf || email || phone,
            productId: row.product_id,
            productName: product?.name || 'Produto removido do catálogo',
            productImage: product?.image || '',
            productActive: Boolean(active),
            basePrice: row.base_price === null ? null : Number(row.base_price),
            currentPrice: active ? Number(active.price) : null,
            notifiedPrice: row.notified_price === null ? null : Number(row.notified_price),
            createdAt: row.created_at,
            notifiedAt: row.notified_at,
          };
        }),
      });
    } catch (error) {
      next(error);
    }
  });

  /* Preço caiu (preço novo ou oferta relâmpago): um aviso por inscrição */
  /* Painel: quem é essa pessoa (compras no site, nas lojas físicas e crediário) e o que já foi enviado a ela */
  app.get('/api/admin/product-alerts/:id/profile', requireAdmin('customers'), async (req, res, next) => {
    try {
      const alert = await loadAlert(req.params.id);
      if (!alert) return jsonError(res, 404, 'Aviso não encontrado.');
      const [{ rows: purchases }, { rows: messages }, crm] = await Promise.all([
        alert.customer_id ? pool.query(
          `SELECT COUNT(*)::int AS orders, COALESCE(SUM(total), 0)::float8 AS total, MAX(created_at) AS last_at
           FROM orders WHERE ${sameBuyer('$1')} AND payment_status = 'paid' AND status <> 'canceled'`,
          [alert.customer_id],
        ) : { rows: [] },
        pool.query('SELECT id, message, coupon_code, price::float8 AS price, actor_name, created_at FROM alert_messages WHERE alert_id = $1 ORDER BY created_at DESC LIMIT 20', [alert.id]),
        crmCustomerProfile({
          cpf: alert.customer_cpf || '',
          email: alert.email || alert.customer_email || '',
          phone: alert.phone || alert.customer_phone || '',
          customerId: alert.customer_id || '',
        }),
      ]);
      res.json({
        site: { orders: purchases[0]?.orders ?? 0, total: purchases[0]?.total ?? 0, lastAt: purchases[0]?.last_at ?? null },
        crm: { available: Boolean(crm), profile: crm?.profile ?? null },
        messages: messages.map((row) => ({ id: row.id, message: row.message, couponCode: row.coupon_code, price: row.price, actor: row.actor_name, at: row.created_at })),
      });
    } catch (error) {
      next(error);
    }
  });

  /* Painel: por quanto outras lojas da internet vendem este produto (base do preço sugerido) */
  app.get('/api/admin/market-price/:productId', requireAdmin('catalog'), async (req, res, next) => {
    try {
      const product = currentProducts(await loadStoreState()).find((item) => item.id === req.params.productId);
      if (!product) return jsonError(res, 404, 'Produto não encontrado.');
      res.json({ market: await crmMarketPrice({ code: text(product.id, 64), name: text(product.name, 160), brand: text(product.brand, 60) }) });
    } catch (error) {
      next(error);
    }
  });

  /* Painel: aviso enviado na mão, com recado e cupom opcionais. O aviso automático continua valendo, a não ser que a equipe o encerre */
  app.post('/api/admin/product-alerts/:id/notify', requireSameOrigin, requireAdmin('customers'), async (req, res, next) => {
    try {
      const alert = await loadAlert(req.params.id);
      if (!alert) return jsonError(res, 404, 'Aviso não encontrado.');
      const email = alert.email || alert.customer_email;
      if (!email) return jsonError(res, 400, 'Esta pessoa não deixou e-mail. Fale com ela pelo CRM.');
      const message = text(req.body?.message, 1200);
      if (!message) return jsonError(res, 400, 'Escreva a mensagem do aviso.');
      const product = (await effectivePrices()).get(alert.product_id);
      if (!product) return jsonError(res, 409, 'O produto está fora do site. Ative o produto antes de avisar.');
      const price = Number(product.price);

      const code = text(req.body?.couponCode, 40).toUpperCase();
      let coupon = null;
      if (code) {
        const state = await loadStoreState();
        const result = evaluateCoupon(state, code, price, { email });
        const problem = result.error || await couponLimitError(pool, state, code, alert.customer_id);
        if (problem) return jsonError(res, 409, `O cupom ${code} não serve para este aviso. ${problem}`);
        coupon = result.coupon;
      }

      // Dois cliques seguidos (ou duas pessoas ao mesmo tempo) não mandam o e-mail repetido
      const lock = `promotions:manual-alert:${alert.id}`;
      if (!(await redis.set(lock, '1', { condition: 'NX', expiration: { type: 'EX', value: 60 } }))) {
        return jsonError(res, 409, 'Um aviso acabou de ser enviado a esta pessoa. Espere um minuto para enviar outro.');
      }
      const brl = (value) => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      const dropped = alert.base_price !== null && price < Number(alert.base_price) - 0.009;
      const rules = coupon ? [
        coupon.paymentMethod && `pagamento com ${{ pix: 'Pix', card: 'cartão de crédito', boleto: 'boleto' }[coupon.paymentMethod]}`,
        Number(coupon.minSubtotal) > 0 && `compras a partir de ${brl(coupon.minSubtotal)}`,
        coupon.expiresAt && `uso até ${String(coupon.expiresAt).slice(0, 10).split('-').reverse().join('/')}`,
      ].filter(Boolean) : [];
      const couponBox = coupon ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0 8px;"><tr><td align="center" style="border:2px dashed #4156b8;border-radius:14px;background:#f4f6ff;padding:18px;font-family:Arial,sans-serif;color:#061748;">
<div style="font-size:13px;">Seu cupom de <strong>${coupon.discountPercent ? `${Number(coupon.discountPercent).toLocaleString('pt-BR')}%` : brl(coupon.discountAmount)}</strong> de desconto</div>
<div style="font-size:24px;font-weight:800;letter-spacing:2px;margin:6px 0;">${escapeHtml(code)}</div>
${rules.length ? `<div style="font-size:12px;color:#5b6478;">Válido para ${rules.join(', ')}.</div>` : ''}</td></tr></table>` : '';
      let sent = false;
      try {
        sent = await sendEmail(
          email,
          coupon ? `Um cupom para você: ${product.name}` : dropped ? `Baixou o preço: ${product.name}` : `Sobre o produto que você quer: ${product.name}`,
          emailLayout({
            badge: coupon ? 'Cupom para você' : dropped ? 'Baixou o preço' : 'Seu aviso',
            preheader: message.slice(0, 120),
            title: coupon ? 'Temos uma condição especial para você' : dropped ? 'O preço que você esperava chegou' : 'Sobre o produto que você quer',
            intro: escapeHtml(message).replace(/\r?\n/g, '<br>'),
            body: `${itemsTable([{ name: product.name, image: product.image, price, quantity: 1 }])}${couponBox}`,
            cta: { label: 'Ver produto', url: `${siteUrl}/produto/${encodeURIComponent(product.id)}${coupon ? `?cupom=${encodeURIComponent(code)}` : ''}` },
            footnote: 'Você recebeu este e-mail porque pediu para ser avisado sobre este produto.',
          }),
        );
      } catch (error) {
        console.error('[avisos] Falha no envio manual:', error.message);
      }
      if (!sent) {
        await redis.del(lock).catch(() => {});
        return jsonError(res, 502, 'O e-mail não foi enviado. Tente novamente em instantes.');
      }
      await pool.query(
        'INSERT INTO alert_messages (alert_id, email, message, coupon_code, price, actor_name) VALUES ($1, $2, $3, $4, $5, $6)',
        [alert.id, email, message, coupon ? code : null, price, req.admin?.name ?? 'Equipe'],
      );
      if (req.body?.finish === true) {
        await (alert.kind === 'price'
          ? pool.query('UPDATE price_alerts SET notified_at = NOW(), notified_price = $2 WHERE id = $1 AND notified_at IS NULL', [alert.id, price])
          : pool.query('UPDATE stock_alerts SET notified_at = NOW() WHERE id = $1 AND notified_at IS NULL', [alert.id]));
      }
      await pool.query(
        `INSERT INTO audit_log (actor_id, actor_name, action, entity, entity_id, details) VALUES ($1, $2, 'notify', 'product_alert', $3, $4::jsonb)`,
        [req.admin?.id ?? null, req.admin?.name ?? 'Equipe', alert.id, JSON.stringify({ productId: alert.product_id, coupon: coupon ? code : null })],
      ).catch((error) => console.error('Falha ao registrar atividade:', error.message));
      res.status(201).json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  const notifyPriceDrops = async () => {
    const { rows } = await pool.query(
      'SELECT id, email, product_id, base_price FROM price_alerts WHERE notified_at IS NULL ORDER BY created_at LIMIT 1000',
    );
    if (!rows.length) return;
    const products = await effectivePrices();
    for (const alert of rows) {
      const product = products.get(alert.product_id);
      const before = Number(alert.base_price);
      if (!product || !(Number(product.price) < before - 0.009)) continue;
      const { rowCount } = await pool.query(
        'UPDATE price_alerts SET notified_at = NOW(), notified_price = $2 WHERE id = $1 AND notified_at IS NULL',
        [alert.id, Number(product.price)],
      );
      if (!rowCount) continue;
      const brl = (value) => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      const ending = product.flashOffer
        ? ` A oferta vale até ${new Date(product.flashOffer.endsAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}.`
        : '';
      await sendEmail(
        alert.email,
        `Baixou o preço: ${product.name}`,
        emailLayout({
          badge: 'Baixou o preço',
          preheader: `${product.name} agora por ${brl(product.price)}.`,
          title: 'O preço que você esperava chegou',
          intro: `<strong>${escapeHtml(product.name)}</strong> saiu de <span style="text-decoration:line-through;">${brl(before)}</span> para <strong>${brl(product.price)}</strong>.${ending}`,
          body: '',
          cta: { label: 'Ver produto', url: `${siteUrl}/produto/${encodeURIComponent(product.id)}` },
          footnote: 'Você recebeu este e-mail porque pediu para ser avisado quando o preço deste produto baixasse (ou o colocou na sua lista de desejos). Este é um aviso único.',
        }),
      ).catch((error) => console.error('[baixou-o-preco] Falha ao enviar:', error.message));
    }
  };

  return {
    start: () => {
      const run = async () => {
        const locked = await redis.set('promotions:price-drop-lock', String(Date.now()), { condition: 'NX', expiration: { type: 'EX', value: 240 } }).catch(() => null);
        if (!locked) return;
        await notifyPriceDrops().catch((error) => console.error('[baixou-o-preco] Falha na rotina:', error.message));
      };
      setTimeout(() => void run(), 90 * 1000);
      setInterval(() => void run(), 5 * 60 * 1000);
    },
  };
};
