import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import next from 'next';
import pg from 'pg';
import { createClient } from 'redis';
import { Resend } from 'resend';
import { registerAdminRoutes, loadPoliciesWithProducts } from './admin.js';
import { loadSettings, maxInstallmentsFor, protectionCostFor } from './settings.js';
import { enqueueReferral, ensureReferralCode, evaluateReferralCoupon, grantReferralRewards, referralAmounts, referralInvite, referralSummary } from './referrals.js';
import { AsaasError, asaasConfigured, cancelAsaasCharge, createAsaasCharge, ensureAsaasCustomer, getAsaasPaymentReceipt, getAsaasPaymentStatus, getPaymentInstructions, parseCardInput, registerAsaasWebhook, renewPixPayment } from './asaas.js';
import { otpEmail, registerEngagement, storeCodeOf } from './engagement.js';
import { externalizeInlineImages, resizedMedia } from './media.js';
import { registerShopExtras, rememberAddress } from './shop-extras.js';
import { registerAnalytics } from './analytics.js';
import { registerTeamReport } from './teamReport.js';
import { registerMarketPrices } from './marketPrices.js';
import { claimGuestOrders, CRM_CUSTOMER_ID, newAccessToken, orderLink, promoteGuest, removeIdleGuests, sameBuyer } from './guests.js';
import { applyFreeShipping, correiosConfigured, CorreiosError, cancelShippingLabel, createShippingLabel, quoteShipping, shippingLabelPdf, trackObject } from './correios.js';
import { withCustomerName } from './productNames.js';
import { createVm7Orders, vm7OrdersEnabled } from './vm7Orders.js';
import { availableUnits, groupByModel, isErpProduct, rankSales, withLiveStock, withSalesRank } from './catalogView.js';
import { evaluateFreeShipping, evaluateKits, flashOfferFor, loadFlashSold, loadPromotions, registerPromotions, withFlashOffer } from './promotions.js';
import {
  enqueueIntegrationEvent,
  enqueueHistoricalSync,
  integrationConfigured,
  integrationSecretMatches,
  startIntegrationWorker,
  startPixReminderWorker,
  validateIntegrationConfig,
  crmCustomerProfile,
  crmMarketPrice,
  crmSalesRanking,
} from './integration.js';

const { Pool } = pg;
const scrypt = promisify(scryptCallback);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const port = Number(process.env.PORT || 3000);
const sessionCookieName = 'oticas_session';
const sessionLifetimeSeconds = 60 * 60 * 24 * 7; // cliente: 7 dias
const adminSessionLifetimeSeconds = 60 * 60 * 24; // painel: 24 horas
const sessionLifetimeFor = (user) => (user?.role === 'admin' ? adminSessionLifetimeSeconds : sessionLifetimeSeconds);
/* O Asaas só devolve o token do cartão com a tokenização liberada na conta; sem ela a loja não oferece salvar cartão */
const CARD_TOKENIZATION_KEY = 'asaas:card-tokenization';
const isCookieSecure = process.env.COOKIE_SECURE === 'true';
const accessoryProduct = {
  id: 'accessory-zeiss-lens-care',
  name: 'Kit Zeiss Lens Care',
  category: 'acessorios',
  price: 39,
  image: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?auto=format&fit=crop&w=200&q=80',
};
// Acréscimo por tipo de lente — espelha LENS_OPTIONS em src/data/mockData.ts
const lensUpcharges = {
  'Ultra Fina Índice 1.67 Asférica': 220,
  'Fotossensível Transitions® Gen 8': 380,
};

if (!process.env.DATABASE_URL || !process.env.MIGRATION_DATABASE_URL) {
  throw new Error('DATABASE_URL e MIGRATION_DATABASE_URL são obrigatórias.');
}
if (!process.env.REDIS_PASSWORD) {
  throw new Error('REDIS_PASSWORD é obrigatória.');
}
if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 12) {
  throw new Error('Configure ADMIN_EMAIL e uma ADMIN_PASSWORD com pelo menos 12 caracteres.');
}
validateIntegrationConfig();

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 20 });
const migrationPool = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL, max: 2 });
const redis = createClient({
  socket: {
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: Number(process.env.REDIS_PORT || 6379),
  },
  password: process.env.REDIS_PASSWORD,
});

redis.on('error', (error) => {
  console.error('Falha na conexão Redis:', error.message);
});

const nextApp = next({ dev: false, dir: root });
const handleNext = nextApp.getRequestHandler();

const app = express();
app.disable('x-powered-by');
/* Cabeçalhos de segurança em todas as respostas: sem embutir o site em outro (clickjacking), sem adivinhar tipo de arquivo,
   HTTPS obrigatório no navegador e sem acesso a câmera/microfone/localização por padrão */
app.use((req, res, next) => {
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(self), payment=(self)');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (viaHttps(req)) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  next();
});
/* Endereços antigos (www. e loja.) mandam o visitante para o domínio principal com 301; só GET/HEAD,
   para não quebrar POSTs que ainda chegam neles (ex.: webhook do Asaas) */
const PRIMARY_URL = (process.env.SITE_URL || 'https://oticasbrasil.com.br').replace(/\/$/, '');
const PRIMARY_HOST = new URL(PRIMARY_URL).host;
const LEGACY_HOSTS = new Set([`www.${PRIMARY_HOST}`, `loja.${PRIMARY_HOST}`]);
app.use((req, res, next) => {
  const host = String(req.headers.host || '').toLowerCase();
  if ((req.method === 'GET' || req.method === 'HEAD') && LEGACY_HOSTS.has(host)) return res.redirect(301, `${PRIMARY_URL}${req.originalUrl}`);
  next();
});
app.use(express.json({ limit: '10mb' }));

const jsonError = (res, status, message) => res.status(status).json({ error: message });
// CPF com dígitos verificadores válidos (o Asaas recusa a cobrança de CPF inválido)
const isValidCpf = (value) => {
  const cpf = String(value || '').replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (length) => {
    let sum = 0;
    for (let i = 0; i < length; i += 1) sum += Number(cpf[i]) * (length + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
};
// IP real do cliente (Cloudflare Tunnel -> nginx -> app), exigido pelo Asaas na cobrança de cartão
const clientIp = (req) => String(
  req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket.remoteAddress || '',
).trim().replace(/^::ffff:/, '');
const hashPassword = async (password) => {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
};

const verifyPassword = async (password, storedHash) => {
  const [saltHex, keyHex] = String(storedHash).split(':');
  if (!saltHex || !keyHex || !/^[a-f0-9]+$/i.test(saltHex) || !/^[a-f0-9]+$/i.test(keyHex)) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};

// Acesso pelo site público chega via Cloudflare em HTTPS (o túnel até o servidor é HTTP interno)
const viaHttps = (req) => Boolean(req && (
  /"scheme":"https"/.test(String(req.headers['cf-visitor'] || ''))
  || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https'
));

const cookieOptions = (maxAge, req) => [
  `${sessionCookieName}=`,
  'Path=/',
  'HttpOnly',
  'SameSite=Lax',
  ...(isCookieSecure || viaHttps(req) ? ['Secure'] : []),
  ...(maxAge === undefined ? [] : [`Max-Age=${maxAge}`]),
].join('; ');

const readSessionToken = (req) => {
  const cookie = req.headers.cookie?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${sessionCookieName}=`));
  return cookie?.slice(sessionCookieName.length + 1) || '';
};

const getSession = async (req) => {
  const token = readSessionToken(req);
  if (!token) return null;
  const raw = await redis.get(`session:${token}`);
  if (!raw) return null;
  return { token, ...JSON.parse(raw) };
};

const createSession = async (res, user) => {
  const token = randomBytes(32).toString('hex');
  const lifetime = sessionLifetimeFor(user);
  await redis.set(`session:${token}`, JSON.stringify(user), { EX: lifetime });
  res.setHeader('Set-Cookie', cookieOptions(lifetime, res.req).replace(`${sessionCookieName}=`, `${sessionCookieName}=${token}`));
};

const destroySession = async (req, res) => {
  const token = readSessionToken(req);
  if (token) await redis.del(`session:${token}`);
  res.setHeader('Set-Cookie', cookieOptions(0, req));
};

const requireCustomer = async (req, res, next) => {
  try {
    const session = await getSession(req);
    if (!session || session.role !== 'customer') return jsonError(res, 401, 'Entre na sua conta para continuar.');
    const { rows } = await pool.query('SELECT blocked FROM customers WHERE id = $1', [session.id]);
    if (!rows[0] || rows[0].blocked) {
      await destroySession(req, res);
      return jsonError(res, 401, 'Sua conta não está disponível. Entre em contato com a loja.');
    }
    req.session = session;
    next();
  } catch (error) {
    next(error);
  }
};

/* Quem pode fechar pedido: conta logada ou visitante que acabou de informar os dados (POST /api/checkout/guest).
   A sessão de visitante não abre mais nada: todo o resto da conta segue em requireCustomer. */
const requireBuyer = async (req, res, next) => {
  try {
    const session = await getSession(req);
    if (session?.role !== 'guest') return requireCustomer(req, res, next);
    const { rows } = await pool.query('SELECT 1 FROM customers WHERE id = $1 AND guest AND NOT blocked', [session.id]);
    if (!rows[0]) return jsonError(res, 401, 'Confira seus dados na primeira etapa e tente de novo.');
    req.session = session;
    next();
  } catch (error) {
    next(error);
  }
};

/* Um pedido: pelo dono logado ou pelo código secreto do link (compra sem cadastro), que abre só aquele pedido */
const requireOrderAccess = async (req, res, next) => {
  try {
    const token = String(req.get('x-order-token') || '').slice(0, 100);
    const orderId = String(req.params.id || req.body?.orderId || '');
    if (!token || !UUID.test(orderId)) return requireCustomer(req, res, next);
    const { rows } = await pool.query(
      `SELECT o.customer_id FROM orders o JOIN customers c ON c.id = o.customer_id
        WHERE o.id = $1 AND o.access_token = $2 AND c.guest AND NOT c.blocked`,
      [orderId, token],
    );
    if (!rows[0]) return requireCustomer(req, res, next);
    req.session = { id: rows[0].customer_id, role: 'guest' };
    next();
  } catch (error) {
    next(error);
  }
};

/* Em `next dev` a API chega pelo proxy do Next, que informa o endereço local em x-forwarded-host */
const isLocalDevProxy = (originUrl, req) =>
  ['localhost', '127.0.0.1'].includes(originUrl.hostname) && originUrl.host === req.get('x-forwarded-host');

const requireSameOrigin = (req, res, next) => {
  const origin = req.get('origin');
  if (origin) {
    try {
      const originUrl = new URL(origin);
      if (originUrl.host !== req.get('host') && !isLocalDevProxy(originUrl, req)) {
        return jsonError(res, 403, 'Origem da solicitação inválida.');
      }
    } catch {
      return jsonError(res, 403, 'Origem da solicitação inválida.');
    }
  }
  next();
};

const limitAttempts = async (req, res, next) => {
  try {
    const identity = String(req.body?.email || '').trim().toLowerCase().slice(0, 254);
    const address = (clientIp(req) || 'unknown').replace(/[^a-z0-9:._-]/gi, '').slice(0, 64);
    const key = `login-attempts:${address}:${identity}`;
    const attempts = await redis.incr(key);
    if (attempts === 1) await redis.expire(key, 600);
    if (attempts > 12) return jsonError(res, 429, 'Muitas tentativas. Aguarde alguns minutos e tente novamente.');
    req.resetLoginAttempts = () => redis.del(key);
    next();
  } catch (error) {
    next(error);
  }
};

const readSeed = async () => {
  const raw = await readFile(path.join(root, 'server', 'catalog-seed.json'), 'utf8');
  const seed = JSON.parse(raw);
  if (!Array.isArray(seed.products) || !seed.coupons || typeof seed.coupons !== 'object') {
    throw new Error('O catálogo inicial está inválido.');
  }
  return seed;
};

let seed;
let seedProducts;
// Sem cupons de exemplo: só valem os cupons cadastrados no painel ou enviados pelo CRM
const seedCoupons = {};

/* Os dados da loja passam de 5 MB por causa de fotos embutidas: aqui elas viram arquivos em /media e o resultado leve
   fica guardado até o registro mudar no banco (xmin/ctid). Quem chama recebe sempre uma cópia própria.
   O painel lê e salva os dados originais por /api/admin/state. */
let storeStateCache = { version: null, json: 'null' };
const loadStoreState = async () => {
  const { rows: [current] } = await pool.query(`SELECT xmin::text || ctid::text AS version FROM store_state WHERE id = 1`);
  if (!current) return null;
  if (current.version !== storeStateCache.version) {
    const { rows: [row] } = await pool.query(`SELECT xmin::text || ctid::text AS version, data FROM store_state WHERE id = 1`);
    if (!row) return null;
    const complete = await externalizeInlineImages(row.data, path.join(root, 'media'));
    if (!complete) return row.data;
    storeStateCache = { version: row.version, json: JSON.stringify(row.data ?? null) };
  }
  return JSON.parse(storeStateCache.json);
};

/* Nome interno, nome do VM7 e preço de custo são só do painel: saem de tudo o que vai para a loja ou fica salvo no pedido */
const withoutInternalFields = (product) => {
  if (!product || typeof product !== 'object') return product;
  const { internalName: _internalName, erpName: _erpName, cost: _cost, ...visible } = product;
  return visible;
};

const currentProducts = (state) => {
  const removed = new Set(Array.isArray(state?.removed) ? state.removed : []);
  const overrides = state?.overrides && typeof state.overrides === 'object' ? state.overrides : {};
  const custom = Array.isArray(state?.custom) ? state.custom : [];
  const seedIds = new Set(seedProducts.map((product) => product.id));
  const customIds = new Set(custom.map((product) => product?.id));
  // Produtos do ERP editados/ativados no painel existem só como override (o SKU não está no catálogo inicial)
  const erpProducts = Object.values(overrides).filter((product) =>
    product && typeof product.id === 'string' && !seedIds.has(product.id) && !customIds.has(product.id) && !removed.has(product.id));
  return [
    ...seedProducts
      .filter((product) => !removed.has(product.id))
      .map((product) => overrides[product.id] || product),
    ...erpProducts,
    ...custom,
    accessoryProduct,
  ].map((product) => withCustomerName(withStoreVisibility(product), catalogStockCache.map?.get(String(product?.id))?.name));
};

const lowerEmail = (value) => String(value || '').trim().toLowerCase();
const normalizeCouponCode = (value) => String(value || '').trim().toUpperCase().slice(0, 40);

const PAYMENT_LABEL = { pix: 'Pix', card: 'cartão de crédito', boleto: 'boleto' };
/* Confere o cupom salvo no painel e devolve o desconto ou o motivo da recusa.
   `paymentMethod` e `email` só são conferidos quando informados: antes de entrar na conta ainda não se sabe quem é
   (o pedido sempre informa os dois). */
const evaluateCoupon = (state, code, subtotal, { paymentMethod, email } = {}) => {
  const coupons = state?.coupons && typeof state.coupons === 'object' ? state.coupons : {};
  const coupon = coupons[code];
  if (!coupon || coupon.active === false) return { error: 'Cupom inválido ou inativo.' };
  const expiration = coupon.expiresAt
    ? new Date(`${String(coupon.expiresAt).slice(0, 10)}T23:59:59`).getTime()
    : null;
  if (expiration !== null && expiration < Date.now()) return { error: 'Este cupom expirou.' };
  if (coupon.customerEmail && email && lowerEmail(coupon.customerEmail) !== lowerEmail(email)) {
    return { error: 'Este cupom é pessoal. Entre com o e-mail que recebeu o cupom.' };
  }
  if (coupon.paymentMethod && paymentMethod && coupon.paymentMethod !== paymentMethod) {
    return { error: `Este cupom vale só para pagamento com ${PAYMENT_LABEL[coupon.paymentMethod] || 'outra forma'}. Escolha essa forma e aplique de novo.` };
  }
  const minSubtotal = Number(coupon.minSubtotal || 0);
  if (minSubtotal > 0 && subtotal < minSubtotal) {
    return { error: `Cupom válido para compras a partir de R$ ${minSubtotal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.` };
  }
  const value = coupon.discountPercent
    ? subtotal * Number(coupon.discountPercent) / 100
    : Number(coupon.discountAmount || 0);
  return { coupon, discount: Math.min(subtotal, Math.max(0, value)) };
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* Limite de uso do cupom (total e por cliente), contando pedidos não cancelados.
   No checkout roda dentro da transação com trava por cupom: dois pedidos ao mesmo tempo não passam do limite. */
const couponLimitError = async (queryable, state, code, customerId, { lock = false } = {}) => {
  const coupon = state?.coupons?.[code];
  const maxUses = Math.floor(Number(coupon?.maxUses) || 0);
  const maxPerCustomer = Math.floor(Number(coupon?.maxUsesPerCustomer) || 0);
  if (maxUses <= 0 && maxPerCustomer <= 0) return null;
  if (lock) await queryable.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`coupon:${code}`]);
  const { rows } = await queryable.query(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE ${sameBuyer('$2')})::int AS mine
       FROM orders
      WHERE UPPER(coupon_code) = $1 AND status <> 'canceled'`,
    [code, customerId || null],
  );
  if (maxUses > 0 && rows[0].total >= maxUses) return 'Este cupom já atingiu o limite de usos.';
  if (maxPerCustomer > 0 && customerId && rows[0].mine >= maxPerCustomer) {
    return maxPerCustomer === 1 ? 'Você já usou este cupom.' : `Você já usou este cupom ${maxPerCustomer} vezes, o limite por cliente.`;
  }
  return null;
};
const validDate = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value));

const enqueueCustomer = (queryable, customer) => enqueueIntegrationEvent(queryable, 'customer.upsert', {
  customerId: customer.id,
  sourceUpdatedAt: customer.updated_at,
  name: customer.name,
  email: customer.email,
  phone: customer.phone,
  cpf: customer.cpf,
  address: customer.address || {},
});

const enqueueOrder = async (queryable, orderId) => {
  if (!integrationConfigured) return;
  const { rows } = await queryable.query(
    `SELECT o.id, ${CRM_CUSTOMER_ID} AS customer_id, o.status, o.payment_status, o.payment_method, o.delivery_method,
            o.address, o.subtotal, o.discount, o.total, o.coupon_code, o.tracking_code, o.created_at, o.updated_at,
            o.shipping_service, o.shipping_cost, o.installments, o.protection_cost, o.protection_months,
            c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone, c.cpf AS customer_cpf,
            c.address AS customer_address, c.updated_at AS customer_updated_at,
            COALESCE(json_agg(json_build_object(
              'productId', i.product_id,
              'product', json_build_object(
                'name', i.product_snapshot->>'name',
                'image', CASE WHEN i.product_snapshot->>'image' LIKE 'data:%' THEN '' ELSE i.product_snapshot->>'image' END,
                'category', i.product_snapshot->>'category',
                'selectedOptions', COALESCE(i.product_snapshot->'selectedOptions', '{}'::jsonb)
              ),
              'quantity', i.quantity,
              'unitPrice', i.unit_price
            )) FILTER (WHERE i.id IS NOT NULL), '[]'::json) AS items
     FROM orders o
     JOIN customers c ON c.id = o.customer_id
     LEFT JOIN order_items i ON i.order_id = o.id
     WHERE o.id = $1
     GROUP BY o.id, c.id`,
    [orderId],
  );
  const order = rows[0];
  if (!order) throw new Error('Pedido não encontrado para sincronização.');
  await enqueueIntegrationEvent(queryable, 'order.upsert', {
    order: {
      id: order.id,
      status: order.status,
      paymentStatus: order.payment_status,
      paymentMethod: order.payment_method,
      deliveryMethod: order.delivery_method,
      address: order.address,
      subtotal: Number(order.subtotal),
      discount: Number(order.discount),
      total: Number(order.total),
      couponCode: order.coupon_code,
      trackingCode: order.tracking_code,
      // Usados no aviso de nova venda para a equipe (CRM)
      shippingService: order.shipping_service,
      shippingCost: Number(order.shipping_cost || 0),
      protectionCost: Number(order.protection_cost || 0),
      protectionMonths: order.protection_months ?? null,
      installments: Number(order.installments || 1),
      createdAt: order.created_at,
      updatedAt: order.updated_at,
      items: order.items,
    },
    customer: {
      customerId: order.customer_id,
      sourceUpdatedAt: order.customer_updated_at,
      name: order.customer_name,
      email: order.customer_email,
      phone: order.customer_phone,
      cpf: order.customer_cpf,
      address: order.customer_address || {},
    },
  });
  await enqueueReferral(queryable, order.id);
};

app.get('/api/health', async (_req, res, next) => {
  try {
    await Promise.all([pool.query('SELECT 1'), redis.ping()]);
    res.set('Cache-Control', 'no-store');
    res.json({ status: 'ok', commit: process.env.GIT_COMMIT || 'dev', version: process.env.APP_VERSION || 'dev' });
  } catch (error) {
    next(error);
  }
});

app.get('/api/store/state', async (req, res, next) => {
  try {
    const state = await loadStoreState();
    // Os códigos de cupom não vão para o navegador: são conferidos só pelo servidor
    // As edições dos produtos também não: a vitrine já recebe os produtos prontos em /api/store/products
    sendJsonCompressed(req, res, { state: state ? {
      ...state,
      coupons: null,
      overrides: {},
      custom: (Array.isArray(state.custom) ? state.custom : []).map(withStoreVisibility).map((product) => withCustomerName(product)).map(withoutInternalFields),
    } : null });
  } catch (error) {
    next(error);
  }
});

/* Cupom da surpresa de Ano Novo: só é revelado se estiver cadastrado, ativo e dentro da validade */
app.get('/api/store/seasonal-coupon', async (_req, res, next) => {
  try {
    const settings = await loadSettings(pool);
    const code = normalizeCouponCode(settings.seasonal.newYearCouponCode);
    if (!settings.seasonal.newYearEnabled || !code) return res.json({ coupon: null });
    const state = await loadStoreState();
    const coupon = state?.coupons && typeof state.coupons === 'object' ? state.coupons[code] : null;
    if (!coupon || coupon.active === false) return res.json({ coupon: null });
    if (coupon.expiresAt) {
      const expiration = new Date(`${String(coupon.expiresAt).slice(0, 10)}T23:59:59`).getTime();
      if (expiration < Date.now()) return res.json({ coupon: null });
    }
    res.json({
      coupon: {
        code,
        discountPercent: Number(coupon.discountPercent) || 0,
        discountAmount: Number(coupon.discountAmount) || 0,
        minSubtotal: Number(coupon.minSubtotal) || 0,
        expiresAt: coupon.expiresAt ? String(coupon.expiresAt).slice(0, 10) : null,
      },
    });
  } catch (error) {
    next(error);
  }
});

app.post('/api/store/coupons/validate', requireSameOrigin, async (req, res, next) => {
  try {
    const address = (clientIp(req) || 'unknown').replace(/[^a-z0-9:._-]/gi, '').slice(0, 64);
    const key = `coupon-attempts:${address}`;
    if (Number(await redis.get(key)) >= 20) return jsonError(res, 429, 'Muitas tentativas. Aguarde alguns minutos e tente novamente.');
    // Só código recusado conta: o checkout confere de novo o cupom já aplicado a cada mudança de quantidade
    const countAttempt = async () => {
      if (await redis.incr(key) === 1) await redis.expire(key, 900);
    };

    const code = normalizeCouponCode(req.body?.code);
    const subtotal = Number(req.body?.subtotal);
    if (!code || !Number.isFinite(subtotal) || subtotal < 0) {
      return jsonError(res, 400, 'Informe um cupom válido.');
    }
    const couponState = await loadStoreState();
    const session = await getSession(req).catch(() => null);
    const customerId = session?.role === 'customer' ? session.id : null;
    const paymentMethod = PAYMENT_LABEL[req.body?.paymentMethod] ? req.body.paymentMethod : undefined;
    const personal = customerId && couponState?.coupons?.[code]?.customerEmail;
    const { rows: accounts } = personal ? await pool.query('SELECT email FROM customers WHERE id = $1', [customerId]) : { rows: [] };
    // Cupons do painel primeiro; senão, código de indicação ou crédito do Indique e ganhe
    // Produtos da sacola: o desconto da indicação muda por produto, marca e categoria
    const catalog = Array.isArray(req.body?.items) ? new Map(currentProducts(couponState).map((product) => [product.id, product])) : null;
    const lines = catalog && req.body.items.slice(0, 50).map((item) => ({
      product: catalog.get(item?.productId) ?? null,
      quantity: Math.min(99, Math.max(0, Math.round(Number(item?.quantity)) || 0)),
      unitPrice: Math.max(0, Number(item?.price) || 0),
    }));
    const result = couponState?.coupons?.[code]
      ? evaluateCoupon(couponState, code, subtotal, { paymentMethod, email: accounts[0]?.email })
      : (await evaluateReferralCoupon(pool, await loadSettings(pool), code, subtotal, customerId, { lines })) ?? evaluateCoupon(couponState, code, subtotal);
    if (result.error) {
      await countAttempt();
      return jsonError(res, 400, result.error);
    }
    const limitError = couponState?.coupons?.[code] ? await couponLimitError(pool, couponState, code, customerId) : null;
    if (limitError) return jsonError(res, 400, limitError);
    res.json({ code, desc: String(result.coupon.desc || ''), discount: Math.round(result.discount * 100) / 100 });
  } catch (error) {
    next(error);
  }
});

app.get('/api/store/settings', async (_req, res, next) => {
  try {
    res.json({ settings: await loadSettings(pool) });
  } catch (error) {
    next(error);
  }
});

/* Nota média e quantidade de avaliações aprovadas por produto (estrelas dos cards), guardadas por 5 min */
let reviewStatsCache = null;
const loadReviewStats = async () => {
  if (reviewStatsCache && Date.now() - reviewStatsCache.at < 5 * 60 * 1000) return reviewStatsCache.map;
  const { rows } = await pool.query(
    `SELECT product_id, ROUND(AVG(rating)::numeric, 1)::float AS average, COUNT(*)::int AS count
       FROM product_reviews WHERE status = 'approved' GROUP BY product_id`,
  );
  const map = new Map(rows.map((row) => [row.product_id, row]));
  reviewStatsCache = { at: Date.now(), map };
  return map;
};
/* Estrelas das avaliações aprovadas + estoque atual do VM7 (selo "Últimas unidades" e "Esgotado") */
const withReviewStats = (product, stats, stock) => {
  const row = stats.get(product.id);
  return { ...withLiveStock(withoutInternalFields(product), stock), ...(row ? { rating: row.average, reviewCount: row.count } : {}) };
};

/* Vendas das lojas físicas nos últimos 90 dias (vêm do CRM), guardadas por 12h; sem resposta, vale a última lista recebida */
const SALES_RANKING_KEY = 'store:sales-ranking:v1';
let salesRanking = { at: 0, ranks: null, loading: null };
const loadSalesRanking = () => {
  if (!salesRanking.loading && Date.now() - salesRanking.at > 30 * 60 * 1000) {
    salesRanking.loading = (async () => {
      const saved = await redis.get(SALES_RANKING_KEY).then((value) => (value ? JSON.parse(value) : null)).catch(() => null);
      let sales = saved?.sales;
      if (!sales || Date.now() - saved.at > 12 * 60 * 60 * 1000) {
        const fresh = await crmSalesRanking();
        if (fresh?.length) {
          sales = fresh;
          await redis.set(SALES_RANKING_KEY, JSON.stringify({ at: Date.now(), sales })).catch(() => undefined);
        }
      }
      salesRanking = { at: Date.now(), ranks: sales ? rankSales(sales) : salesRanking.ranks, loading: null };
    })().catch((error) => {
      console.warn('[mais-vendidos] Vendas das lojas indisponíveis:', error.message);
      salesRanking = { ...salesRanking, at: Date.now(), loading: null };
    });
  }
  return salesRanking.ranks;
};

app.get('/api/store/products', async (req, res, next) => {
  try {
    const state = await loadStoreState();
    const products = currentProducts(state);
    const [stats, stock] = await Promise.all([loadReviewStats().catch(() => new Map()), getCatalogStock().catch(() => null)]);
    if (req.query.scope === 'active') {
      const ranks = loadSalesRanking();
      const storefront = groupByModel(products.filter((product) => product.active === true).map((product) => withReviewStats(product, stats, stock)), stock)
        .map((product) => withSalesRank(product, ranks));
      return sendJsonCompressed(req, res, { products: storefront });
    }

    const [promotions, flashSold] = await Promise.all([loadPromotions(pool), loadFlashSold(pool)]);
    const now = Date.now();
    // Preço da oferta relâmpago já aplicado (a sacola restaurada usa este preço)
    sendJsonCompressed(req, res, { products: products.map((product) => withReviewStats(withFlashOffer(product, promotions.flashOffers, flashSold, now), stats, stock)) });
  } catch (error) {
    next(error);
  }
});

/* Ranking de produtos por unidades vendidas (pedidos cancelados não contam); só ids e quantidades */
app.get('/api/store/best-sellers', async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT oi.product_id, SUM(oi.quantity)::int AS sold
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
        WHERE o.status <> 'canceled'
        GROUP BY oi.product_id
        ORDER BY sold DESC
        LIMIT 20`,
    );
    res.set('Cache-Control', 'public, max-age=300');
    res.json({ products: rows.map((row) => ({ id: row.product_id, sold: row.sold })) });
  } catch (error) {
    next(error);
  }
});

/* Lojas inativas: todas as 1xx (100 a 199), a 2202, as encerradas abaixo, as baixadas no VM7 ("(BAIXADA)" no nome)
   e as desativadas no cadastro de lojas. Não aparecem no site e o estoque delas não conta para o cliente */
const CLOSED_STORES = new Set([5, 15, 32, 302, 304]);
const CLOSED_STORE_NAME = /\b(?:BAIXADA|INATIV[AO]|N[AÃ]O USAR)\b/i;
let deactivatedStores = new Set();
const isClosedStore = (code, name) => {
  if (CLOSED_STORE_NAME.test(String(name ?? ''))) return true;
  const number = Number(String(code ?? '').trim() || NaN);
  return Number.isFinite(number) && ((number >= 100 && number <= 199) || number === 2202 || CLOSED_STORES.has(number) || deactivatedStores.has(number));
};
/* Cadastro repetido da mesma loja: só é inativa quando nenhum deles está ativo. Falha na leitura mantém a última lista */
const refreshDeactivatedStores = async () => {
  try {
    const { rows } = await pool.query('SELECT name, active FROM stores');
    const active = new Map();
    for (const store of rows) {
      const code = storeCodeOf(store.name);
      if (code) active.set(Number(code), Boolean(active.get(Number(code))) || store.active === true);
    }
    deactivatedStores = new Set([...active].filter(([, isActive]) => !isActive).map(([code]) => code));
  } catch (error) {
    console.error('[lojas] Falha ao ler as lojas inativas:', error.message);
  }
};

/* Catálogo do ERP (painel) com o estoque das lojas inativas zerado; a quantidade parada nelas vai à parte, só para consulta */
const withoutClosedStoreStock = (payload) => {
  if (!payload || !Array.isArray(payload.data)) return payload;
  return {
    ...payload,
    data: payload.data.map((row) => (isClosedStore(row?.LOJA, row?.UNEM_NOME)
      ? { ...row, QTDE_EST_DISP: 0, LOJA_INATIVA: true, QTDE_LOJA_INATIVA: Number(row.QTDE_EST_DISP) || 0 }
      : row)),
  };
};

app.get('/api/stores', async (_req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, name, address, address_number, complement, postal_code, city, state, neighborhoods, active, kind, radius_km, lat, lng, number
       FROM stores
       WHERE active = true
       ORDER BY number`,
    );
    // O código da loja no ERP vem do nome ("LJ 129 ..."); a coluna number é só a ordem do cadastro
    res.json({ stores: result.rows.filter((store) => !isClosedStore(storeCodeOf(store.name), store.name)) });
  } catch (error) {
    next(error);
  }
});

/* ---------- Dados Promocionais Públicos (Tags + Políticas Ativas) ---------- */

app.get('/api/store/promotions', async (_req, res, next) => {
  try {
    const [tagsResult, policiesResult] = await Promise.all([
      pool.query(
        `SELECT t.id::text, t.name, t.color,
                COALESCE((SELECT json_agg(product_id) FROM (SELECT DISTINCT a2.product_id FROM product_tag_assignments a2 WHERE a2.tag_id = t.id) sub_a), '[]'::json) AS assigned_product_ids,
                COALESCE((SELECT json_agg(rule_obj) FROM (SELECT DISTINCT jsonb_build_object('attribute', r2.attribute, 'value', r2.value) AS rule_obj FROM product_tag_rules r2 WHERE r2.tag_id = t.id) sub_r), '[]'::json) AS rules
         FROM product_tags t
         ORDER BY t.created_at DESC`,
      ),
      pool.query(
        `SELECT p.id::text, p.name, p.trigger_type, p.discount_type, p.discount_value, p.all_products,
                p.value_operator, p.min_cart_value, p.max_cart_value,
                p.quantity_operator, p.min_items, p.max_items,
                p.progression_steps,
                COALESCE((SELECT json_agg(product_id) FROM (SELECT DISTINCT dp2.product_id FROM discount_policy_products dp2 WHERE dp2.policy_id = p.id) sub_dp), '[]'::json) AS product_ids
         FROM discount_policies p
         WHERE p.active = TRUE
           AND (p.duration_value IS NULL OR p.created_at + (p.duration_value || ' ' || p.duration_unit)::interval > NOW())
         ORDER BY p.created_at DESC`,
      ),
    ]);

    const tags = tagsResult.rows.map((t) => ({
      id: t.id,
      name: t.name,
      color: t.color,
      assignedProductIds: t.assigned_product_ids || [],
      rules: (t.rules || []).map((r) => ({ attribute: r.attribute, value: r.value })),
    }));

    const policies = policiesResult.rows.map((p) => ({
      id: p.id,
      name: p.name,
      // A consulta já traz só as ativas; sem este campo a sacola ignorava todas
      active: true,
      trigger: p.trigger_type,
      discountType: p.discount_type,
      discountValue: Number(p.discount_value),
      allProducts: p.all_products,
      valueOperator: p.value_operator,
      minCartValue: p.min_cart_value ? Number(p.min_cart_value) : null,
      maxCartValue: p.max_cart_value ? Number(p.max_cart_value) : null,
      quantityOperator: p.quantity_operator,
      minItems: p.min_items,
      maxItems: p.max_items,
      progressionSteps: p.progression_steps || [],
      productIds: p.product_ids || [],
    }));

    res.json({ tags, policies });
  } catch (error) {
    next(error);
  }
});

const INTEGRATION_API_URL = process.env.INTEGRATION_API_URL || 'http://oticas-integration-api:4000';
const INTEGRATION_API_KEY = process.env.INTEGRATION_API_KEY || '';

const PRODUCTS_CACHE_TTL_SECONDS = 300; // 5 minutos

/* Catálogo do VM7 com custo e markup: só para o painel. Em função porque requireAdmin é criado mais abaixo */
const adminOnly = (req, res, next) => requireAdmin()(req, res, next);

app.get('/api/integration/products', adminOnly, async (req, res, next) => {
  if (!INTEGRATION_API_KEY) return jsonError(res, 503, 'Chave da API de integração não configurada.');
  try {
    const limit = String(req.query.limit || '1000');
    const offset = String(req.query.offset || '0');
    const cacheKey = `integration:products:v2:${limit}:${offset}`;

    // Tenta servir do cache Redis primeiro
    let cached = null;
    try {
      const raw = await redis.get(cacheKey);
      if (raw) cached = JSON.parse(raw);
    } catch (cacheErr) {
      console.warn('[products-cache] Falha ao ler cache Redis:', cacheErr.message);
    }

    if (cached && typeof cached === 'object') {
      return res.json(withoutClosedStoreStock(cached));
    }

    // Cache miss: busca na API externa
    const url = new URL('/v1/products', INTEGRATION_API_URL);
    url.searchParams.set('limit', limit);
    url.searchParams.set('offset', offset);
    const response = await fetch(url.toString(), {
      headers: { 'x-api-key': INTEGRATION_API_KEY },
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) throw new Error(`API respondeu HTTP ${response.status}`);
    const data = await response.json();

    // Popula cache para próximas requisições
    try {
      await redis.set(cacheKey, JSON.stringify(data), { EX: PRODUCTS_CACHE_TTL_SECONDS });
    } catch (cacheErr) {
      console.warn('[products-cache] Falha ao escrever cache Redis:', cacheErr.message);
    }

    res.json(withoutClosedStoreStock(data));
  } catch (error) {
    next(error);
  }
});

/* Rota otimizada: retorna TODOS os produtos de uma vez, com cache Redis do catálogo completo */
const ALL_PRODUCTS_CACHE_KEY = 'integration:products:all:v4';
const ALL_PRODUCTS_CACHE_TTL = 600; // 10 minutos
const ALL_PRODUCTS_BACKUP_KEY = 'integration:products:all:last-good';
const INTERNAL_PAGE_SIZE = 500;

const readCachedCatalog = async (key) => {
  try {
    const raw = await redis.get(key);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && Array.isArray(parsed.data) && parsed.data.length > 0 ? parsed : null;
  } catch (cacheErr) {
    console.warn('[products-all-cache] Falha ao ler cache Redis:', cacheErr.message);
    return null;
  }
};

// Uma única atualização do catálogo por vez, mesmo com várias visitas simultâneas
let allProductsRefresh = null;
const refreshAllProducts = () => {
  if (!allProductsRefresh) {
    allProductsRefresh = fetchAllProductsFromIntegration().finally(() => {
      allProductsRefresh = null;
    });
  }
  return allProductsRefresh;
};

/* Estoque por SKU (total e por loja) a partir do último catálogo completo do ERP; null se ainda não houver catálogo */
let catalogStockCache = { at: 0, map: null };
const getCatalogStock = async () => {
  if (catalogStockCache.map && Date.now() - catalogStockCache.at < 60_000) return catalogStockCache.map;
  const catalog = await readCachedCatalog(ALL_PRODUCTS_BACKUP_KEY);
  if (!catalog) return catalogStockCache.map;
  await refreshDeactivatedStores();
  const map = new Map();
  for (const row of catalog.data) {
    const sku = String(row?.SKU || '').trim();
    if (!sku) continue;
    const store = String(row.LOJA ?? '').trim();
    const closed = isClosedStore(store, row.UNEM_NOME);
    const quantity = closed ? 0 : Number(row.QTDE_EST_DISP) || 0;
    let entry = map.get(sku);
    if (!entry) {
      entry = { total: 0, closedTotal: 0, byStore: new Map(), storeNames: new Map(), name: String(row.PRODUTO || '').trim() };
      map.set(sku, entry);
    }
    entry.total += quantity;
    if (closed) entry.closedTotal += Math.max(0, Number(row.QTDE_EST_DISP) || 0);
    entry.storeNames.set(store, String(row.UNEM_NOME ?? '').trim());
    entry.byStore.set(store, (entry.byStore.get(store) || 0) + quantity);
  }
  catalogStockCache = { at: Date.now(), map };
  return map;
};

/* Produto que só tem peça em loja inativa sai da loja sozinho (e volta quando uma loja ativa tiver).
   Vale para tudo o que lê o catálogo: vitrine, busca, página do produto, sitemap e compra. O cadastro no painel não muda */
const onlyInClosedStores = (product) => {
  if (!catalogStockCache.map || !isErpProduct(product)) return false;
  const entry = catalogStockCache.map.get(String(product.id)) ?? catalogStockCache.map.get(String(product.sku || '').trim());
  return Boolean(entry) && entry.total <= 0 && entry.closedTotal > 0;
};
const withStoreVisibility = (product) => (product?.active === true && onlyInClosedStores(product) ? { ...product, active: false } : product);

/* JSON comprimido (gzip) quando o navegador aceita: o catálogo é grande e ia sem compressão */
const sendJsonCompressed = (req, res, payload) => {
  const body = Buffer.from(JSON.stringify(payload));
  res.set('Vary', 'Accept-Encoding');
  res.type('application/json');
  if (body.length > 1024 && /\bgzip\b/.test(req.get('accept-encoding') || '')) {
    res.set('Content-Encoding', 'gzip');
    return res.send(zlib.gzipSync(body, { level: 6 }));
  }
  return res.send(body);
};

/* Loja (scope=active): só as linhas dos produtos ativos e sem custo/markup/preço oferta.
   O painel continua usando o catálogo completo. */
const STOREFRONT_HIDDEN_FIELDS = ['LOJA_INATIVA', 'QTDE_LOJA_INATIVA', 'CUSTO_ULT_ENT', 'CUSTO_MD', 'MARKUP', 'MARKUP_CAD', 'PRC_OFERTA'];
const catalogForScope = async (req, payload) => {
  if (req.query.scope !== 'active') return payload;
  const state = await loadStoreState();
  const overrides = state?.overrides && typeof state.overrides === 'object' ? state.overrides : {};
  const removed = new Set(Array.isArray(state?.removed) ? state.removed : []);
  const active = new Set(Object.values(overrides)
    .filter((product) => product && product.active === true && !removed.has(product.id) && !onlyInClosedStores(product))
    .map((product) => String(product.id)));
  const data = (payload?.data ?? [])
    .filter((row) => active.has(String(row?.SKU ?? '').trim()) && !row.LOJA_INATIVA)
    .map((row) => {
      const slim = { ...row };
      STOREFRONT_HIDDEN_FIELDS.forEach((field) => delete slim[field]);
      return slim;
    });
  return { ...payload, data, total: data.length };
};

app.get('/api/integration/products/all', (req, res, next) => (req.query.scope === 'active' ? next() : adminOnly(req, res, next)), async (req, res, next) => {
  if (!INTEGRATION_API_KEY) return jsonError(res, 503, 'Chave da API de integração não configurada.');
  try {
    const cached = await readCachedCatalog(ALL_PRODUCTS_CACHE_KEY);
    if (cached) return sendJsonCompressed(req, res, await catalogForScope(req, withoutClosedStoreStock(cached)));

    // Cache vencido: responde na hora com o último catálogo válido e atualiza em segundo plano
    const backup = await readCachedCatalog(ALL_PRODUCTS_BACKUP_KEY);
    if (backup) {
      refreshAllProducts().catch((error) => {
        console.error('[products-all] Falha ao atualizar catálogo em segundo plano:', error.message);
      });
      return sendJsonCompressed(req, res, await catalogForScope(req, withoutClosedStoreStock(backup)));
    }

    sendJsonCompressed(req, res, await catalogForScope(req, withoutClosedStoreStock(await refreshAllProducts())));
  } catch (error) {
    next(error);
  }
});

/* Uma página do catálogo, com nova tentativa quando o ERP demora ou falha */
async function fetchCatalogPage(url, attempts = 2) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url.toString(), {
        headers: { 'x-api-key': INTEGRATION_API_KEY },
        signal: AbortSignal.timeout(45000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const json = await response.json();
      if (!Array.isArray(json?.data)) throw new Error(json?.error || 'resposta sem dados');
      return json.data;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function fetchAllProductsFromIntegration() {
    // Catálogo completo pronto na API de integração (todas as lojas, lido de uma vez do ERP)
    try {
      const response = await fetch(new URL('/v1/products/all', INTEGRATION_API_URL).toString(), {
        headers: { 'x-api-key': INTEGRATION_API_KEY },
        signal: AbortSignal.timeout(60000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const json = await response.json();
      if (!Array.isArray(json?.data) || json.data.length === 0) throw new Error('catálogo vazio');
      const full = { data: json.data, total: json.data.length };
      const serialized = JSON.stringify(full);
      await redis.set(ALL_PRODUCTS_CACHE_KEY, serialized, { EX: ALL_PRODUCTS_CACHE_TTL }).catch(() => undefined);
      await redis.set(ALL_PRODUCTS_BACKUP_KEY, serialized).catch(() => undefined);
      return full;
    } catch (error) {
      console.warn('[products-all] Catálogo completo indisponível, usando páginas:', error.message);
    }

    // Cache miss: busca primeira página para validar conectividade, depois lotes paralelos controlados
    const allItems = [];
    let failedPages = 0;
    const BATCH_SIZE = 3; // 3 páginas paralelas por lote (API externa degrada sob alta concorrência)
    const MAX_PAGES = 20; // Safety cap: 10k produtos

    // Primeira página obrigatória (valida auth e conectividade)
    const firstUrl = new URL('/v1/products', INTEGRATION_API_URL);
    firstUrl.searchParams.set('limit', String(INTERNAL_PAGE_SIZE));
    firstUrl.searchParams.set('offset', '0');
    const firstRes = await fetch(firstUrl.toString(), {
      headers: { 'x-api-key': INTEGRATION_API_KEY },
      signal: AbortSignal.timeout(45000),
    });
    if (!firstRes.ok) throw new Error(`API respondeu HTTP ${firstRes.status} na primeira página`);
    const firstJson = await firstRes.json();
    const firstItems = firstJson.data ?? [];
    allItems.push(...firstItems);

    // Páginas restantes em lotes paralelos controlados
    if (firstItems.length >= INTERNAL_PAGE_SIZE) {
      for (let batchStart = 1; batchStart < MAX_PAGES; batchStart += BATCH_SIZE) {
        const batchEnd = Math.min(batchStart + BATCH_SIZE, MAX_PAGES);
        const batchPromises = [];
        for (let page = batchStart; page < batchEnd; page++) {
          const offset = page * INTERNAL_PAGE_SIZE;
          const url = new URL('/v1/products', INTEGRATION_API_URL);
          url.searchParams.set('limit', String(INTERNAL_PAGE_SIZE));
          url.searchParams.set('offset', String(offset));
          batchPromises.push(
            fetchCatalogPage(url).catch((err) => {
              console.error(`[products-all] Página ${page} falhou:`, err.message);
              failedPages += 1;
              return null;
            })
          );
        }
        const batchResults = await Promise.all(batchPromises);
        let batchComplete = true;
        for (const items of batchResults) {
          if (!items) {
            batchComplete = false;
            break;
          }
          allItems.push(...items);
          if (items.length < INTERNAL_PAGE_SIZE) {
            batchComplete = false;
            break;
          }
        }
        if (!batchComplete) break;
      }
    }

    const result = { data: allItems, total: allItems.length };
    if (allItems.length === 0) throw new Error('API de integração retornou catálogo vazio');

    // Página falhou (ERP lento): o catálogo veio pela metade e sumiria lojas e produtos.
    // Mantém o último catálogo completo e só tenta de novo na próxima visita.
    // Por páginas o catálogo também para em 10 mil linhas: bem menor que o último completo, deixaria produto com estoque como esgotado
    const backup = await readCachedCatalog(ALL_PRODUCTS_BACKUP_KEY);
    if (failedPages > 0 || (backup && allItems.length < backup.data.length * 0.8)) {
      const fallback = backup && backup.data.length >= allItems.length ? backup : result;
      try {
        await redis.set(ALL_PRODUCTS_CACHE_KEY, JSON.stringify(fallback), { EX: 120 });
      } catch (cacheErr) {
        console.warn('[products-all-cache] Falha ao escrever cache Redis:', cacheErr.message);
      }
      return fallback;
    }

    // Cacheia resultado completo e guarda cópia sem expiração para quedas da integração
    try {
      const serialized = JSON.stringify(result);
      await redis.set(ALL_PRODUCTS_CACHE_KEY, serialized, { EX: ALL_PRODUCTS_CACHE_TTL });
      await redis.set(ALL_PRODUCTS_BACKUP_KEY, serialized);
    } catch (cacheErr) {
      console.warn('[products-all-cache] Falha ao escrever cache Redis:', cacheErr.message);
    }

    return result;
}

app.post('/api/integrations/crm/events', async (req, res, next) => {
  if (!integrationSecretMatches(req.get('authorization'))) {
    return jsonError(res, integrationConfigured ? 401 : 503, 'Integração não autenticada ou não configurada.');
  }
  const { eventId, type, data } = req.body || {};
  if (!UUID.test(String(eventId)) || !data || typeof data !== 'object' || Array.isArray(data)) {
    return jsonError(res, 400, 'Evento de integração inválido.');
  }
  if (type === 'pix.whatsapp_action') {
    const orderId = String(data.orderId || '');
    const action = data.action;
    const phone = typeof data.phone === 'string' ? data.phone : '';
    if (!UUID.test(orderId) || !['paid', 'generate_pix'].includes(action) || !phone) {
      return jsonError(res, 400, 'Ação de Pix inválida.');
    }

    try {
      const { rows } = await pool.query(
        `SELECT o.id, o.status, o.payment_status, o.payment_method, o.asaas_payment_id, o.payment_url,
                o.pix_expires_at, o.created_at, c.phone AS customer_phone
         FROM orders o JOIN customers c ON c.id = o.customer_id
         WHERE o.id = $1`,
        [orderId],
      );
      const order = rows[0];
      const normalizePhone = (value) => {
        const digits = String(value || '').replace(/\D/g, '');
        const local = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
        // O WhatsApp às vezes informa o celular sem o nono dígito
        return local.length === 11 && local[2] === '9' ? local.slice(0, 2) + local.slice(3) : local;
      };
      if (!order || !order.customer_phone || normalizePhone(order.customer_phone) !== normalizePhone(phone)) {
        return res.json({ message: 'Não localizei esse pedido para este número. Confira a conversa ou fale com a nossa equipe.' });
      }
      const shortId = order.id.slice(0, 8).toUpperCase();
      if (order.payment_method !== 'pix' || !order.asaas_payment_id || !asaasConfigured) {
        return res.json({ message: 'Não foi possível consultar o Pix deste pedido agora. Fale com a nossa equipe para receber ajuda.' });
      }
      if (order.status !== 'awaiting_payment' || !['pending', 'overdue'].includes(order.payment_status)) {
        return res.json({
          message: order.payment_status === 'paid'
            ? `O pagamento do pedido #${shortId} já foi confirmado. Obrigado!`
            : `O pedido #${shortId} não está mais aguardando pagamento.`,
        });
      }

      if (action === 'paid') {
        const payment = await getAsaasPaymentStatus(order.asaas_payment_id);
        if (payment.paid) {
          await pool.query(
            `UPDATE orders
             SET payment_status = 'paid',
                 status = CASE WHEN status = 'awaiting_payment' THEN 'payment_confirmed' ELSE status END,
                 paid_at = COALESCE(paid_at, NOW()),
                 updated_at = NOW()
             WHERE id = $1 AND payment_status IN ('pending', 'overdue')`,
            [order.id],
          );
          await enqueueOrder(pool, order.id);
          return res.json({ message: `Pagamento do pedido #${shortId} confirmado. Obrigado!` });
        }
        return res.json({ message: `Ainda não identificamos o pagamento do pedido #${shortId}. Se acabou de pagar, aguarde alguns instantes; vamos conferir automaticamente.` });
      }

      const expiry = order.pix_expires_at
        ? new Date(order.pix_expires_at)
        : new Date(new Date(order.created_at).getTime() + 24 * 60 * 60 * 1000);
      const renew = order.payment_status === 'overdue' || expiry.getTime() <= Date.now();
      if (renew) await renewPixPayment(order.asaas_payment_id);
      const instructions = await getPaymentInstructions('pix', order.asaas_payment_id, order.payment_url);
      if (!instructions.pix?.payload) {
        return jsonError(res, 422, 'Não foi possível gerar o código Pix agora.');
      }
      const pixExpiresAt = instructions.pix.expiresAt && Number.isFinite(Date.parse(instructions.pix.expiresAt))
        ? new Date(instructions.pix.expiresAt)
        : renew ? new Date(Date.now() + 24 * 60 * 60 * 1000) : null;
      if (renew || pixExpiresAt) {
        await pool.query(
          `UPDATE orders
           SET payment_status = 'pending', pix_expires_at = COALESCE($2, pix_expires_at), updated_at = NOW()
           WHERE id = $1 AND payment_status IN ('pending', 'overdue')`,
          [order.id, pixExpiresAt],
        );
        if (renew) await enqueueOrder(pool, order.id);
      }
      return res.json({
        message: `Código Pix do pedido #${shortId} (copia e cola):\n\n${instructions.pix.payload}\n\nPague pelo aplicativo do seu banco.`,
      });
    } catch (error) {
      next(error);
      return;
    }
  }
  if (!['contact.upsert', 'promotion.upsert'].includes(type)) {
    return jsonError(res, 400, 'Tipo de evento de integração não suportado.');
  }

  const client = await pool.connect().catch(next);
  if (!client) return;
  try {
    await client.query('BEGIN');
    const { rows: received } = await client.query(
      `INSERT INTO integration_inbox (event_id) VALUES ($1)
       ON CONFLICT (event_id) DO NOTHING RETURNING event_id`,
      [eventId],
    );
    if (!received[0]) {
      await client.query('COMMIT');
      return res.json({ accepted: true, duplicate: true });
    }

    if (type === 'contact.upsert') {
      const customerId = String(data.customerId || '');
      const name = typeof data.name === 'string' ? data.name.trim().slice(0, 160) : '';
      const email = typeof data.email === 'string' ? data.email.trim().toLowerCase().slice(0, 254) : '';
      const phone = typeof data.phone === 'string' ? data.phone.trim().slice(0, 40) : '';
      const sourceUpdatedAt = data.sourceUpdatedAt;
      const address = data.address && typeof data.address === 'object' && !Array.isArray(data.address)
        ? data.address
        : {};
      if (!UUID.test(customerId) || name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !validDate(sourceUpdatedAt)) {
        await client.query('ROLLBACK');
        return jsonError(res, 400, 'Dados de contato do CRM inválidos.');
      }
      const { rows } = await client.query(
        `UPDATE customers
         SET name = $1, email = $2, phone = $3,
             address = jsonb_set(
               CASE WHEN $4 <> '' THEN jsonb_set(address, '{city}', to_jsonb($4::text), true) ELSE address END,
               '{state}',
               CASE WHEN $5 <> '' THEN to_jsonb($5::text) ELSE COALESCE(address->'state', '""'::jsonb) END,
               true
             ),
             updated_at = $6
         WHERE id = $7 AND updated_at <= $6
         RETURNING id`,
        [
          name,
          email,
          phone || null,
          String(address.city || '').slice(0, 120),
          String(address.state || '').slice(0, 2).toUpperCase(),
          new Date(sourceUpdatedAt),
          customerId,
        ],
      );
      if (!rows[0]) {
        const { rows: existing } = await client.query('SELECT id FROM customers WHERE id = $1', [customerId]);
        if (!existing[0]) {
          await client.query('ROLLBACK');
          return jsonError(res, 404, 'A conta correspondente não existe na loja.');
        }
      }
    } else {
      const code = normalizeCouponCode(data.code);
      const campaignId = typeof data.campaignId === 'string' ? data.campaignId.trim().slice(0, 120) : '';
      const discountPercent = Number(data.discountPercent);
      const discountAmount = Number(data.discountAmount);
      const hasPercent = Number.isFinite(discountPercent) && discountPercent > 0;
      const hasAmount = Number.isFinite(discountAmount) && discountAmount > 0;
      const minSubtotal = data.minSubtotal === undefined ? undefined : Number(data.minSubtotal);
      const active = data.active === true;
      const expiresAt = data.expiresAt ? String(data.expiresAt).slice(0, 10) : undefined;
      if (
        !/^[A-Z0-9_-]{3,40}$/.test(code) ||
        !campaignId ||
        hasPercent === hasAmount ||
        (hasPercent && discountPercent > 100) ||
        (hasAmount && discountAmount > 100000) ||
        (minSubtotal !== undefined && (!Number.isFinite(minSubtotal) || minSubtotal < 0)) ||
        (expiresAt && !validDate(expiresAt))
      ) {
        await client.query('ROLLBACK');
        return jsonError(res, 400, 'A promoção enviada pelo CRM é inválida.');
      }
      await client.query("SELECT pg_advisory_xact_lock(hashtext('oticasbrasil.store_state'))");
      const { rows } = await client.query('SELECT data FROM store_state WHERE id = 1 FOR UPDATE');
      const state = rows[0]?.data || {};
      const coupons = { ...(state.coupons || seedCoupons) };
      const existingCoupon = coupons[code];
      if (existingCoupon && existingCoupon.crmCampaignId !== campaignId) {
        await client.query('ROLLBACK');
        return jsonError(res, 409, 'Este código já está em uso por outro cupom da loja.');
      }
      coupons[code] = {
        ...(hasPercent ? { discountPercent } : { discountAmount }),
        desc: String(data.description || `Promoção ${code}`).trim().slice(0, 120),
        active,
        crmCampaignId: campaignId,
        ...(minSubtotal === undefined ? {} : { minSubtotal }),
        ...(expiresAt ? { expiresAt } : {}),
      };
      await client.query(
        `INSERT INTO store_state (id, data, updated_at)
         VALUES (1, $1::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
        [JSON.stringify({ ...state, coupons })],
      );
    }

    await client.query('COMMIT');
    res.json({ accepted: true });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error?.code === '23505') return jsonError(res, 409, 'O e-mail já está associado a outra conta da loja.');
    next(error);
  } finally {
    client.release();
  }
});

const generateOtp = () => String(Math.floor(100000 + Math.random() * 900000));
const OTP_TTL_MS = 10 * 60 * 1000;

const sendOtpEmail = async (email, code) => {
  if (!resend) {
    console.warn('RESEND_API_KEY não configurada; OTP não enviado para', email);
    return;
  }
  try {
    await resend.emails.send({
      from: process.env.EMAIL_FROM || 'Óticas Brasil <no-reply@oticasbrasil.com.br>',
      to: email,
      subject: 'Seu código de verificação - Óticas Brasil',
      html: otpEmail(code),
    });
  } catch (error) {
    console.error('Falha ao enviar OTP via Resend:', error.message || error);
  }
};

app.post('/api/auth/register/send-otp', requireSameOrigin, limitAttempts, async (req, res, next) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 160) : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const cpf = typeof req.body?.cpf === 'string' ? req.body.cpf.replace(/\D/g, '').slice(0, 11) : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.replace(/\D/g, '').slice(0, 11) : '';
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonError(res, 400, 'Informe seu nome e um e-mail válido.');
    }
    if (password.length < 10 || password.length > 256) {
      return jsonError(res, 400, 'A senha deve ter pelo menos 10 caracteres.');
    }
    if (cpf.length !== 11) {
      return jsonError(res, 400, 'CPF inválido. Informe os 11 dígitos.');
    }
    if (phone.length < 10 || phone.length > 11) {
      return jsonError(res, 400, 'Telefone inválido. Informe DDD + número.');
    }

    const { rows: existing } = await pool.query(
      'SELECT email, cpf, phone FROM customers WHERE NOT guest AND (email = $1 OR cpf = $2 OR phone = $3) LIMIT 1',
      [email, cpf, phone],
    );
    if (existing[0]?.email === email) return jsonError(res, 409, 'Já existe uma conta com este e-mail. Entre na sua conta.');
    if (existing[0]?.cpf === cpf) return jsonError(res, 409, 'Já existe uma conta cadastrada com este CPF.');
    if (existing[0]?.phone === phone) return jsonError(res, 409, 'Já existe uma conta cadastrada com este telefone.');

    const code = generateOtp();
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);
    await pool.query(
      `INSERT INTO email_verifications (email, code, expires_at) VALUES ($1, $2, $3)`,
      [email, code, expiresAt],
    );
    await sendOtpEmail(email, code);

    res.json({ message: 'Código de verificação enviado para o seu e-mail.' });
  } catch (error) {
    next(error);
  }
});

app.post('/api/auth/register/verify-otp', requireSameOrigin, limitAttempts, async (req, res, next) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 160) : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const cpf = typeof req.body?.cpf === 'string' ? req.body.cpf.replace(/\D/g, '').slice(0, 11) : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.replace(/\D/g, '').slice(0, 11) : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!code || code.length !== 6 || !/^\d{6}$/.test(code)) {
      return jsonError(res, 400, 'Informe o código de 6 dígitos recebido por e-mail.');
    }
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonError(res, 400, 'Dados inválidos. Reinicie o cadastro.');
    }
    if (password.length < 10 || password.length > 256) {
      return jsonError(res, 400, 'A senha deve ter pelo menos 10 caracteres.');
    }
    if (cpf.length !== 11) {
      return jsonError(res, 400, 'CPF inválido. Informe os 11 dígitos.');
    }
    if (phone.length < 10 || phone.length > 11) {
      return jsonError(res, 400, 'Telefone inválido. Informe DDD + número.');
    }

    const { rows: otpRows } = await pool.query(
      `SELECT id FROM email_verifications
       WHERE email = $1 AND code = $2 AND used_at IS NULL AND expires_at > NOW()
       ORDER BY created_at DESC LIMIT 1`,
      [email, code],
    );
    if (!otpRows[0]) {
      return jsonError(res, 400, 'Código inválido ou expirado. Solicite um novo.');
    }

    const passwordHash = await hashPassword(password);
    const client = await pool.connect();
    let rows;
    try {
      await client.query('BEGIN');
      await client.query('UPDATE email_verifications SET used_at = NOW() WHERE id = $1', [otpRows[0].id]);
      // Já comprou sem cadastro com este e-mail: aquele registro vira a conta
      const promoted = await promoteGuest(client, email, { passwordHash, name, cpf, phone });
      ({ rows } = promoted ? { rows: [promoted] } : await client.query(
        `INSERT INTO customers (id, email, password_hash, name, cpf, phone)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT DO NOTHING
         RETURNING id, email, name, cpf, phone, address, updated_at`,
        [randomUUID(), email, passwordHash, name, cpf, phone],
      ));
      if (rows[0]) {
        await enqueueCustomer(client, rows[0]);
        for (const orderId of await claimGuestOrders(client, rows[0].id, email)) await enqueueOrder(client, orderId);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
    if (!rows[0]) {
      const { rows: dup } = await pool.query(
        'SELECT email, cpf, phone FROM customers WHERE NOT guest AND (email = $1 OR cpf = $2 OR phone = $3) LIMIT 1',
        [email, cpf, phone],
      );
      if (dup[0]?.cpf === cpf) return jsonError(res, 409, 'Já existe uma conta cadastrada com este CPF.');
      if (dup[0]?.phone === phone) return jsonError(res, 409, 'Já existe uma conta cadastrada com este telefone.');
      return jsonError(res, 409, 'Já existe uma conta com este e-mail. Entre na sua conta.');
    }
    const user = {
      id: rows[0].id,
      email: rows[0].email,
      name: rows[0].name,
      cpf: rows[0].cpf,
      phone: rows[0].phone,
      address: rows[0].address,
      role: 'customer',
    };
    await req.resetLoginAttempts();
    await createSession(res, user);
    res.status(201).json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        cpf: user.cpf,
        phone: user.phone,
        address: user.address,
      },
    });
  } catch (error) {
    next(error);
  }
});

const claimOrders = async (accountId, email) => {
  const { rows } = await pool.query('SELECT 1 FROM customers WHERE guest AND email = $1 LIMIT 1', [email]);
  if (!rows[0]) return;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const orderId of await claimGuestOrders(client, accountId, email)) await enqueueOrder(client, orderId);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
};

app.post('/api/auth/login', requireSameOrigin, limitAttempts, async (req, res, next) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const { rows } = await pool.query(
      'SELECT id, email, name, cpf, phone, address, password_hash, blocked, email_verified FROM customers WHERE email = $1 AND NOT guest',
      [email],
    );
    if (!rows[0] || !(await verifyPassword(password, rows[0].password_hash))) {
      return jsonError(res, 401, 'E-mail ou senha incorretos.');
    }
    if (rows[0].blocked) {
      return jsonError(res, 403, 'Sua conta não está disponível. Entre em contato com a loja.');
    }
    const user = {
      id: rows[0].id,
      email: rows[0].email,
      name: rows[0].name,
      cpf: rows[0].cpf,
      phone: rows[0].phone,
      address: rows[0].address,
      role: 'customer',
    };
    await req.resetLoginAttempts();
    // Compras feitas sem entrar, com o e-mail confirmado desta conta, aparecem em Minhas compras
    if (rows[0].email_verified) {
      await claimOrders(user.id, user.email).catch((error) => console.error('[conta] falha ao juntar compras sem cadastro:', error.message));
    }
    await createSession(res, user);
    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        cpf: user.cpf,
        phone: user.phone,
        address: user.address,
      },
    });
  } catch (error) {
    next(error);
  }
});

app.get('/api/auth/session', async (req, res, next) => {
  try {
    const session = await getSession(req);
    if (!session || session.role !== 'customer') return res.json({ user: null });
    const { rows } = await pool.query(
      'SELECT cpf, phone, address, blocked FROM customers WHERE id = $1',
      [session.id],
    );
    if (!rows[0] || rows[0].blocked) return res.json({ user: null });
    res.json({
      user: {
        id: session.id,
        email: session.email,
        name: session.name,
        cpf: rows[0]?.cpf || '',
        phone: rows[0]?.phone || '',
        address: rows[0]?.address || {},
      },
    });
  } catch (error) {
    next(error);
  }
});

/* ---------- Google OAuth ---------- */

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || '';

app.get('/api/auth/google/url', (_req, res) => {
  if (!GOOGLE_CLIENT_ID || !GOOGLE_REDIRECT_URI) {
    return jsonError(res, 501, 'Google OAuth não configurado no servidor.');
  }
  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'offline',
    prompt: 'consent',
  });
  res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
});

app.post('/api/auth/google/callback', requireSameOrigin, limitAttempts, async (req, res, next) => {
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) {
    return jsonError(res, 501, 'Google OAuth não configurado no servidor.');
  }
  try {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!code) return jsonError(res, 400, 'Código de autorização ausente.');

    // Exchange code for tokens
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: GOOGLE_REDIRECT_URI,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenResponse.ok) {
      const errText = await tokenResponse.text();
      console.error('[google-oauth] Token exchange failed:', errText);
      return jsonError(res, 401, 'Falha na autenticação com Google.');
    }
    const tokens = await tokenResponse.json();

    // Get user info
    const userInfoResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (!userInfoResponse.ok) return jsonError(res, 401, 'Não foi possível obter dados do Google.');
    const googleUser = await userInfoResponse.json();

    if (!googleUser.sub || !googleUser.email || !googleUser.email_verified) {
      return jsonError(res, 400, 'Conta Google não verificada ou sem e-mail.');
    }

    const email = googleUser.email.toLowerCase().slice(0, 254);
    const name = (googleUser.name || googleUser.email.split('@')[0]).slice(0, 160);
    const googleSub = googleUser.sub;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Try to find existing user by google_sub or email
      let { rows } = await client.query(
        'SELECT id, email, google_sub, name, cpf, phone, address, blocked FROM customers WHERE NOT guest AND (google_sub = $1 OR email = $2) ORDER BY (google_sub = $1) DESC NULLS LAST LIMIT 1',
        [googleSub, email],
      );

      let userRow = rows[0];

      if (!userRow) {
        // Já comprou sem cadastro com este e-mail (o Google confirma que é dela): aquele registro vira a conta
        userRow = await promoteGuest(client, email, { googleSub });
        if (userRow) await enqueueCustomer(client, userRow);
      }
      if (!userRow) {
        // Create new customer with Google auth
        ({ rows } = await client.query(
          `INSERT INTO customers (id, email, google_sub, name)
           VALUES ($1, $2, $3, $4)
           RETURNING id, email, name, cpf, phone, address, updated_at`,
          [randomUUID(), email, googleSub, name],
        ));
        userRow = rows[0];
        await enqueueCustomer(client, userRow);
      } else if (!userRow.google_sub && userRow.email === email) {
        // Link existing email account to Google
        await client.query(
          'UPDATE customers SET google_sub = $1 WHERE id = $2',
          [googleSub, userRow.id],
        );
      }

      if (userRow.blocked) {
        await client.query('ROLLBACK');
        return jsonError(res, 403, 'Sua conta não está disponível. Entre em contato com a loja.');
      }
      for (const orderId of await claimGuestOrders(client, userRow.id, email)) await enqueueOrder(client, orderId);

      await client.query('COMMIT');

      const user = {
        id: userRow.id,
        email: userRow.email,
        name: userRow.name,
        cpf: userRow.cpf,
        phone: userRow.phone,
        address: userRow.address,
        role: 'customer',
      };
      await req.resetLoginAttempts();
      // Quem entrou pelo Google não troca senha nesta sessão
      await createSession(res, { ...user, loginMethod: 'google' });
      res.json({
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          cpf: user.cpf,
          phone: user.phone,
          address: user.address,
        },
      });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    next(error);
  }
});

app.post('/api/auth/logout', requireSameOrigin, async (req, res, next) => {
  try {
    await destroySession(req, res);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.patch('/api/auth/profile', requireSameOrigin, requireCustomer, async (req, res, next) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 160) : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
    const cpf = typeof req.body?.cpf === 'string' ? req.body.cpf.replace(/\D/g, '') : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 40) : '';
    const address = req.body?.address && typeof req.body.address === 'object'
      ? {
          cep: String(req.body.address.cep || '').slice(0, 16),
          street: String(req.body.address.street || '').slice(0, 180),
          number: String(req.body.address.number || '').slice(0, 30),
          complement: String(req.body.address.complement || '').slice(0, 120),
          neighborhood: String(req.body.address.neighborhood || '').slice(0, 120),
          city: String(req.body.address.city || '').slice(0, 120),
          state: String(req.body.address.state || '').slice(0, 2).toUpperCase(),
        }
      : null;
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonError(res, 400, 'Informe seu nome e um e-mail válido.');
    }
    if (cpf && cpf.length !== 11) return jsonError(res, 400, 'Informe um CPF válido.');
    if (phone && phone.replace(/\D/g, '').length < 10) return jsonError(res, 400, 'Informe um telefone válido.');

    const client = await pool.connect();
    let rows;
    try {
      await client.query('BEGIN');
      ({ rows } = await client.query(
      `UPDATE customers
       SET name = $1, email = $2, cpf = $3, phone = $4,
           email_verified = (email_verified AND email = $2),
           address = COALESCE($5::jsonb, address), updated_at = NOW()
       WHERE id = $6 RETURNING id, email, name, cpf, phone, address, updated_at`,
      [name, email, cpf || null, phone || null, address ? JSON.stringify(address) : null, req.session.id],
      ));
      if (rows[0]) await enqueueCustomer(client, rows[0]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
    if (!rows[0]) return jsonError(res, 404, 'Conta não encontrada.');
    const updatedSession = {
      id: rows[0].id,
      email: rows[0].email,
      name: rows[0].name,
      cpf: rows[0].cpf,
      phone: rows[0].phone,
      address: rows[0].address,
      role: 'customer',
    };
    // Atualiza os dados sem renovar o prazo da sessão
    await redis.set(`session:${req.session.token}`, JSON.stringify(updatedSession), { KEEPTTL: true });
    res.json({ user: updatedSession });
  } catch (error) {
    if (error?.code === '23505') return jsonError(res, 409, 'Este e-mail já está em uso.');
    next(error);
  }
});

/* Dados de segurança da conta: se há senha própria, se o Google está vinculado e desde quando é cliente */
/* Sessões antigas não guardam o método: sem senha cadastrada, só pode ter sido pelo Google */
const sessionLoginMethod = (session, hasPassword) =>
  session.loginMethod === 'google' || !hasPassword ? 'google' : 'password';

app.get('/api/auth/account', requireCustomer, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT password_hash IS NOT NULL AS has_password, google_sub IS NOT NULL AS google_linked, created_at
         FROM customers WHERE id = $1`,
      [req.session.id],
    );
    if (!rows[0]) return jsonError(res, 404, 'Conta não encontrada.');
    res.json({
      hasPassword: rows[0].has_password,
      googleLinked: rows[0].google_linked,
      loginMethod: sessionLoginMethod(req.session, rows[0].has_password),
      createdAt: rows[0].created_at,
    });
  } catch (error) {
    next(error);
  }
});

/* Troca de senha. Conta criada só pelo Google ainda não tem senha: pode criar uma sem informar a atual. */
app.post('/api/auth/password', requireSameOrigin, requireCustomer, limitAttempts, async (req, res, next) => {
  try {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (newPassword.length < 10 || newPassword.length > 256) {
      return jsonError(res, 400, 'A nova senha deve ter pelo menos 10 caracteres.');
    }
    const { rows } = await pool.query('SELECT password_hash FROM customers WHERE id = $1', [req.session.id]);
    if (!rows[0]) return jsonError(res, 404, 'Conta não encontrada.');
    if (sessionLoginMethod(req.session, !!rows[0].password_hash) === 'google') {
      return jsonError(res, 403, 'Você entrou com o Google. A senha é gerenciada pela sua conta Google.');
    }
    if (rows[0].password_hash) {
      if (!currentPassword || !(await verifyPassword(currentPassword, rows[0].password_hash))) {
        return jsonError(res, 401, 'A senha atual está incorreta.');
      }
      if (await verifyPassword(newPassword, rows[0].password_hash)) {
        return jsonError(res, 400, 'A nova senha precisa ser diferente da atual.');
      }
    }
    const passwordHash = await hashPassword(newPassword);
    await pool.query('UPDATE customers SET password_hash = $1, updated_at = NOW() WHERE id = $2', [passwordHash, req.session.id]);
    await req.resetLoginAttempts?.();
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

registerAsaasWebhook(app, { pool, onOrderChanged: (orderId) => enqueueOrder(pool, orderId) });

const { requireAdmin, audit } = registerAdminRoutes(app, {
  pool,
  jsonError,
  hashPassword,
  verifyPassword,
  getSession,
  createSession,
  destroySession,
  requireSameOrigin,
  limitAttempts,
  loadStoreState,
  mediaDirectory: path.join(root, 'media'),
  currentProducts,
  getCatalogStock,
  enqueueOrderEvent: enqueueOrder,
  enqueueIntegrationEvent,
  enqueueHistoricalSync,
  integrationConfigured,
  getStorePromotions: (state) => ({
    coupons: state?.coupons || seedCoupons,
    discountPolicies: Array.isArray(state?.discountPolicies) ? state.discountPolicies : [],
  }),
});

app.get('/api/cart', requireCustomer, async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT items FROM carts WHERE customer_id = $1', [req.session.id]);
    res.json({ items: rows[0]?.items || [] });
  } catch (error) {
    next(error);
  }
});

app.put('/api/cart', requireSameOrigin, requireCustomer, async (req, res, next) => {
  const client = await pool.connect().catch(next);
  if (!client) return;
  try {
    const items = req.body?.items;
    if (!Array.isArray(items) || items.length > 100) return jsonError(res, 400, 'O carrinho é inválido.');
    const sanitized = [];
    for (const item of items) {
      if (!item || typeof item.productId !== 'string' || !Number.isInteger(item.quantity) ||
          item.quantity < 1 || item.quantity > 99) {
        return jsonError(res, 400, 'Há um item inválido no carrinho.');
      }
      sanitized.push({
        productId: item.productId.slice(0, 120),
        quantity: item.quantity,
        options: item.options && typeof item.options === 'object' ? item.options : {},
      });
    }
    await client.query('BEGIN');
    const { rows: cartRows } = await client.query(
      `INSERT INTO carts (customer_id, items, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (customer_id) DO UPDATE SET items = EXCLUDED.items, updated_at = NOW()
       RETURNING updated_at`,
      [req.session.id, JSON.stringify(sanitized)],
    );
    const { rows: customerRows } = await client.query(
      `SELECT id, name, email, phone, cpf, address, updated_at
       FROM customers WHERE id = $1`,
      [req.session.id],
    );
    const state = await loadStoreState();
    const products = new Map(currentProducts(state).map((product) => [product.id, product]));
    const total = sanitized.reduce((sum, item) => {
      const product = products.get(item.productId);
      return sum + (Number(product?.price) || 0) * item.quantity;
    }, 0);
    await enqueueIntegrationEvent(client, 'cart.upsert', {
      customerId: req.session.id,
      updatedAt: cartRows[0].updated_at,
      items: sanitized.map((item) => {
        const product = products.get(item.productId);
        return {
          ...item,
          name: product?.name || item.productId,
          unitPrice: Number(product?.price) || 0,
        };
      }),
      total: Math.round(total * 100) / 100,
      customer: customerRows[0] ? {
        customerId: customerRows[0].id,
        sourceUpdatedAt: customerRows[0].updated_at,
        name: customerRows[0].name,
        email: customerRows[0].email,
        phone: customerRows[0].phone,
        cpf: customerRows[0].cpf,
        address: customerRows[0].address || {},
      } : null,
    });
    await client.query('COMMIT');
    res.json({ items: sanitized });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    next(error);
  } finally {
    client.release();
  }
});

/* Compra sem cadastro: guarda os dados de contato do visitante logo antes do pedido. Não consulta nem altera contas:
   quem usa o e-mail de uma conta compra normalmente, sem ver nada dela. */
const sanitizeCartItems = (items) => (Array.isArray(items) ? items.slice(0, 100) : [])
  .filter((item) => item && typeof item.productId === 'string' && Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 99)
  .map((item) => ({
    productId: item.productId.slice(0, 120),
    quantity: item.quantity,
    options: Object.fromEntries(['color', 'size', 'lensType']
      .filter((key) => typeof item.options?.[key] === 'string')
      .map((key) => [key, item.options[key].slice(0, 120)])),
  }));

/* Sacola de quem compra sem cadastro: guardada para o lembrete por e-mail se a pessoa parar no meio */
const saveGuestCart = async (guestId, rawItems) => {
  const items = sanitizeCartItems(rawItems);
  if (!items.length) return;
  await pool.query(
    `INSERT INTO carts (customer_id, items, updated_at, recovery_token) VALUES ($1, $2::jsonb, NOW(), $3)
     ON CONFLICT (customer_id) DO UPDATE SET items = EXCLUDED.items, updated_at = NOW(),
       recovery_token = COALESCE(carts.recovery_token, EXCLUDED.recovery_token)`,
    [guestId, JSON.stringify(items), newAccessToken()],
  );
};

/* Link do lembrete: devolve só os produtos da sacola, nunca os dados da pessoa */
app.get('/api/checkout/bag/:token', async (req, res, next) => {
  try {
    if (!(await engagement.limitByIp(req, res, 'guest-bag', 60, 3600))) return;
    const { rows } = await pool.query('SELECT items FROM carts WHERE recovery_token = $1', [String(req.params.token).slice(0, 100)]);
    if (!rows[0]) return jsonError(res, 404, 'Esta sacola não está mais disponível.');
    res.set('Cache-Control', 'no-store');
    res.json({ items: sanitizeCartItems(rows[0].items) });
  } catch (error) {
    next(error);
  }
});

app.post('/api/checkout/guest', requireSameOrigin, async (req, res, next) => {
  try {
    const session = await getSession(req);
    if (session?.role === 'customer') return jsonError(res, 409, 'Você já entrou na sua conta. Recarregue a página para continuar.');
    if (!(await engagement.limitByIp(req, res, 'guest-checkout', 120, 3600))) return;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().replace(/\s+/g, ' ').slice(0, 160) : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
    const cpf = String(req.body?.cpf || '').replace(/\D/g, '');
    const phone = String(req.body?.phone || '').replace(/\D/g, '');
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonError(res, 400, 'Informe seu nome e um e-mail válido.');
    if (!isValidCpf(cpf)) return jsonError(res, 400, 'O CPF informado é inválido. Confira os números.');
    if (phone.length < 10 || phone.length > 11) return jsonError(res, 400, 'Telefone inválido. Informe DDD + número.');
    const { rows: blocked } = await pool.query('SELECT 1 FROM customers WHERE blocked AND (email = $1 OR cpf = $2) LIMIT 1', [email, cpf]);
    if (blocked[0]) return jsonError(res, 403, 'Não foi possível concluir a compra pelo site. Fale com a gente pelo WhatsApp.');

    if (session?.role === 'guest') {
      const { rows } = await pool.query(
        `SELECT c.name, c.email, c.cpf, c.phone, COUNT(o.id)::int AS orders,
                COALESCE(BOOL_OR(o.idempotency_key = $2), FALSE) AS same_attempt
           FROM customers c LEFT JOIN orders o ON o.customer_id = c.id
          WHERE c.id = $1 AND c.guest GROUP BY c.id`,
        [session.id, String(req.body?.idempotencyKey || '')],
      );
      const guest = rows[0];
      const same = guest && guest.name === name && guest.email === email && guest.cpf === cpf && guest.phone === phone;
      // Resposta perdida: o pedido desta tentativa já existe e vai ser devolvido, sem cobrar de novo
      if (guest && (same || guest.same_attempt)) {
        if (!guest.same_attempt) await saveGuestCart(session.id, req.body?.items);
        return res.json({ ok: true });
      }
      if (guest && guest.orders === 0) {
        await pool.query(
          // Outro CPF = outro cadastro no Asaas
          `UPDATE customers SET asaas_customer_id = CASE WHEN cpf = $3 THEN asaas_customer_id END,
                  name = $1, email = $2, cpf = $3, phone = $4, updated_at = NOW()
            WHERE id = $5 AND guest`,
          [name, email, cpf, phone, session.id],
        );
        await saveGuestCart(session.id, req.body?.items);
        return res.json({ ok: true });
      }
      // Dados diferentes depois de uma compra: registro novo, para não mudar o pedido anterior
    }
    const id = randomUUID();
    await pool.query(
      'INSERT INTO customers (id, email, name, cpf, phone, guest, email_verified) VALUES ($1, $2, $3, $4, $5, TRUE, FALSE)',
      [id, email, name, cpf, phone],
    );
    await saveGuestCart(id, req.body?.items);
    await createSession(res, { id, role: 'guest' });
    res.status(201).json({ ok: true });
  } catch (error) {
    next(error);
  }
});

/* Mesma tentativa de compra enviada de novo (resposta perdida, recarga, toque duplo): devolve o pedido já feito, sem nova cobrança */
const IDEMPOTENCY_KEY = /^[a-z0-9-]{16,64}$/i;
const sendExistingOrder = async (res, customerId, idempotencyKey) => {
  const { rows } = await pool.query(
    `SELECT id, status, payment_status, payment_method, delivery_method, subtotal, discount, total, created_at,
            installments, asaas_payment_id, payment_url, access_token
     FROM orders WHERE customer_id = $1 AND idempotency_key = $2`,
    [customerId, idempotencyKey],
  );
  const order = rows[0];
  if (!order) return false;
  const instructions = order.asaas_payment_id && order.payment_status !== 'paid'
    ? await getPaymentInstructions(order.payment_method, order.asaas_payment_id, order.payment_url)
    : {};
  res.status(200).json({
    order: {
      id: order.id,
      status: order.status,
      paymentStatus: order.payment_status,
      cardSaved: false,
      ...instructions,
      paymentMethod: order.payment_method,
      deliveryMethod: order.delivery_method,
      subtotal: Number(order.subtotal),
      discount: Number(order.discount),
      total: Number(order.total),
      createdAt: order.created_at,
      installments: order.installments,
      paymentUrl: order.payment_url,
      paymentDemo: !asaasConfigured,
      repeated: true,
      accessToken: order.access_token || undefined,
    },
  });
  return true;
};

app.post('/api/orders', requireSameOrigin, requireBuyer, async (req, res, next) => {
  // Compra sem cadastro: sem cartão nem endereço salvos, e o pedido ganha o código secreto do link
  const isGuest = req.session.role === 'guest';
  const client = await pool.connect().catch(next);
  let createdCharge = null;
  if (!client) return;
  try {
    const { items, address, deliveryMethod, paymentMethod, couponCode } = req.body || {};
    const idempotencyKey = typeof req.body?.idempotencyKey === 'string' && IDEMPOTENCY_KEY.test(req.body.idempotencyKey)
      ? req.body.idempotencyKey
      : null;
    if (idempotencyKey && await sendExistingOrder(res, req.session.id, idempotencyKey)) return;
    if (!Array.isArray(items) || items.length < 1 || items.length > 50) {
      return jsonError(res, 400, 'Adicione produtos válidos ao pedido.');
    }
    if (!address || typeof address !== 'object' || !['sedex', 'boutique'].includes(deliveryMethod)) {
      return jsonError(res, 400, 'Informe uma opção de entrega válida.');
    }
    if (!['pix', 'card', 'boleto'].includes(paymentMethod)) {
      return jsonError(res, 400, 'Informe uma forma de pagamento válida.');
    }
    const settings = await loadSettings(pool);
    if (settings.maintenance.enabled) {
      return jsonError(res, 503, 'A loja está em manutenção. Tente novamente em instantes.');
    }
    if (!settings.payment[paymentMethod].enabled) {
      return jsonError(res, 400, 'Esta forma de pagamento não está disponível no momento.');
    }
    const deliveryEnabled = deliveryMethod === 'boutique' ? settings.delivery.pickupEnabled : settings.delivery.homeEnabled;
    if (!deliveryEnabled) {
      return jsonError(res, 400, 'Esta opção de entrega não está disponível no momento.');
    }

    const { rows: customerRows } = await pool.query(
      'SELECT id, name, cpf, phone, email, address, asaas_customer_id, asaas_notifications_off FROM customers WHERE id = $1',
      [req.session.id],
    );
    if (
      !customerRows[0] ||
      customerRows[0].name.trim().length < 2 ||
      String(customerRows[0].cpf || '').replace(/\D/g, '').length !== 11 ||
      String(customerRows[0].phone || '').replace(/\D/g, '').length < 10
    ) {
      return jsonError(res, 400, 'Complete seu nome, CPF e telefone antes de finalizar o pedido.');
    }
    if (!isValidCpf(customerRows[0].cpf)) {
      return jsonError(res, 400, 'O CPF informado é inválido. Corrija na etapa Identificação.');
    }
    const safeAddress = {
      cep: String(address.cep || '').slice(0, 16),
      street: String(address.street || '').slice(0, 180),
      number: String(address.number || '').slice(0, 30),
      complement: String(address.complement || '').slice(0, 120),
      neighborhood: String(address.neighborhood || '').slice(0, 120),
      city: String(address.city || '').slice(0, 120),
      state: String(address.state || '').slice(0, 2).toUpperCase(),
    };
    if (
      deliveryMethod === 'sedex' &&
      (
        safeAddress.cep.replace(/\D/g, '').length !== 8 ||
        !safeAddress.street.trim() ||
        !safeAddress.number.trim() ||
        !safeAddress.complement.trim() ||
        !safeAddress.city.trim() ||
        !/^[A-Z]{2}$/.test(safeAddress.state)
      )
    ) {
      return jsonError(res, 400, 'Preencha um endereço de entrega válido.');
    }

    const state = await loadStoreState();
    const products = new Map(currentProducts(state).map((product) => [product.id, product]));
    const [promotions, flashSold] = await Promise.all([loadPromotions(pool), loadFlashSold(pool)]);
    const orderItems = [];
    for (const item of items) {
      const product = products.get(item?.productId);
      // O kit de acessório oferecido na sacola não passa pela ativação do catálogo
      const sellable = product && (product.active === true || product.id === accessoryProduct.id);
      if (!sellable || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
        return jsonError(res, 400, 'Um produto do pedido está indisponível ou inválido.');
      }
      const options = item.options && typeof item.options === 'object' ? item.options : {};
      // Acréscimo da lente escolhida (mesma tabela exibida na loja)
      const lensExtra = product.id === accessoryProduct.id ? 0 : (lensUpcharges[String(options.lensType || '')] || 0);
      // Oferta relâmpago valendo agora: preço da oferta, até acabarem as unidades reservadas para ela
      const flash = product.id === accessoryProduct.id ? null : flashOfferFor(product, promotions.flashOffers, flashSold);
      if (flash && flash.remaining !== null && item.quantity > flash.remaining) {
        return jsonError(res, 400, `A oferta de ${product.name} tem só ${flash.remaining} ${flash.remaining === 1 ? 'unidade restante' : 'unidades restantes'}. Ajuste a quantidade.`);
      }
      const price = (flash ? flash.price : Number(product.price)) + lensExtra;
      if (!Number.isFinite(price) || price < 0) {
        return jsonError(res, 400, 'O preço de um produto está inválido.');
      }
      orderItems.push({
        product,
        quantity: item.quantity,
        options,
        unitPrice: Math.round(price * 100) / 100,
        flashOfferId: flash ? flash.offer.id : null,
      });
    }

    // Estoque do VM7 somado em todas as lojas: produto esgotado não é vendido, mesmo que já estivesse na sacola
    const liveStock = await getCatalogStock().catch(() => null);
    const wanted = new Map();
    for (const item of orderItems) wanted.set(item.product, (wanted.get(item.product) || 0) + item.quantity);
    for (const [product, quantity] of wanted) {
      const units = product.id === accessoryProduct.id ? null : availableUnits(product, liveStock);
      if (units === null || units >= quantity) continue;
      return jsonError(res, 409, units === 0
        ? `${product.name} esgotou. Remova o produto da sacola para continuar.`
        : `${product.name} tem só ${units} ${units === 1 ? 'unidade' : 'unidades'} em estoque. Ajuste a quantidade.`);
    }

    // Retirada: a loja escolhida precisa ter estoque de todos os itens (quando o ERP informa o estoque)
    if (deliveryMethod === 'boutique') {
      const pickupStoreId = String(req.body?.pickupStoreId || '').slice(0, 64);
      if (!pickupStoreId) return jsonError(res, 400, 'Escolha a loja onde você vai retirar o pedido.');
      const { rows: storeRows } = await pool.query(
        `SELECT id, name, address, address_number, neighborhoods, city, state
         FROM stores WHERE id = $1 AND active = true`,
        [pickupStoreId],
      );
      const store = storeRows[0];
      const code = storeCodeOf(store?.name);
      if (!store || isClosedStore(code, store.name)) return jsonError(res, 400, 'A loja escolhida para retirada não está disponível.');
      const stock = await getCatalogStock();
      for (const item of orderItems) {
        const entry = stock?.get(item.product.id);
        if (entry && code && (entry.byStore.get(code) || 0) < item.quantity) {
          return jsonError(res, 400, `${item.product.name} não tem estoque na loja escolhida. Escolha outra loja.`);
        }
      }
      const neighborhood = Array.isArray(store.neighborhoods) ? store.neighborhoods[0] || '' : '';
      safeAddress.pickupStore = {
        id: store.id,
        code,
        label: `Loja ${code || ''} ${store.city ? `· ${store.city}` : ''}`.replace(/\s+/g, ' ').trim(),
        address: [store.address, store.address_number, neighborhood, store.city, store.state].filter(Boolean).join(', '),
      };
    }

    const subtotal = orderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    let discount = 0;

    // Validate and apply policy discount server-side
    const { policyId, policyDiscount: clientPolicyDiscount } = req.body || {};
    let appliedPolicyDiscount = 0;
    if (policyId && typeof policyId === 'string') {
      const policies = await loadPoliciesWithProducts(pool);
      const policy = policies.find((p) => p.id === policyId && p.active);
      if (policy) {
        // Check expiration
        let expired = false;
        if (policy.duration && policy.createdAt) {
          const durationMs = policy.duration.value * (policy.duration.unit === 'hours' ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000);
          if (Date.now() > new Date(policy.createdAt).getTime() + durationMs) expired = true;
        }
        // Check product scope
        let inScope = true;
        if (!policy.allProducts && policy.productIds?.length) {
          const orderProductIds = orderItems.map((i) => i.product.id);
          inScope = policy.productIds.some((pid) => orderProductIds.includes(pid));
        }
        // Check trigger conditions
        let triggerMet = false;
        const totalItems = orderItems.reduce((sum, i) => sum + i.quantity, 0);
        switch (policy.trigger) {
          case 'cart_value': {
            const op = policy.valueOperator || 'minimum';
            if (op === 'minimum' && subtotal >= (policy.minCartValue || 0)) triggerMet = true;
            else if (op === 'maximum' && subtotal <= (policy.maxCartValue || Infinity)) triggerMet = true;
            else if (op === 'between' && subtotal >= (policy.minCartValue || 0) && subtotal <= (policy.maxCartValue || Infinity)) triggerMet = true;
            break;
          }
          case 'item_quantity': {
            const op = policy.quantityOperator || 'minimum';
            if (op === 'minimum' && totalItems >= (policy.minItems || 0)) triggerMet = true;
            else if (op === 'maximum' && totalItems <= (policy.maxItems || Infinity)) triggerMet = true;
            else if (op === 'between' && totalItems >= (policy.minItems || 0) && totalItems <= (policy.maxItems || Infinity)) triggerMet = true;
            break;
          }
          case 'first_purchase':
          case 'new_customer': {
            const { rows: orderCountRows } = await pool.query(`SELECT COUNT(*)::int AS cnt FROM orders WHERE ${sameBuyer('$1')}`, [req.session.id]);
            triggerMet = (orderCountRows[0]?.cnt || 0) === 0;
            break;
          }
          case 'returning_customer': {
            const { rows: orderCountRows } = await pool.query(`SELECT COUNT(*)::int AS cnt FROM orders WHERE ${sameBuyer('$1')}`, [req.session.id]);
            triggerMet = (orderCountRows[0]?.cnt || 0) > 1;
            break;
          }
          default:
            break;
        }
        if (!expired && inScope && triggerMet) {
          appliedPolicyDiscount = policy.discountType === 'percentage'
            ? (subtotal * policy.discountValue) / 100
            : policy.discountValue;
          appliedPolicyDiscount = Math.min(subtotal, Math.max(0, appliedPolicyDiscount));
        }
      }
    }
    discount += appliedPolicyDiscount;

    // Kits (compre junto) completos na sacola
    const promoLines = orderItems.map((item) => ({ product: item.product, quantity: item.quantity, unitPrice: item.unitPrice }));
    const kitDiscount = Math.min(subtotal - appliedPolicyDiscount, evaluateKits(promotions.kits, promoLines).discount);
    discount += kitDiscount;
    // Frete grátis pela regra do painel (o valor do frete entra quando o cálculo dos Correios estiver ligado)
    const freeShipping = deliveryMethod === 'sedex' && evaluateFreeShipping(promotions.freeShipping, promoLines, safeAddress.state).applies;

    const normalizedCode = normalizeCouponCode(couponCode);
    let referralDiscount = null;
    if (normalizedCode) {
      const result = state?.coupons?.[normalizedCode]
        ? evaluateCoupon(state, normalizedCode, subtotal, { paymentMethod, email: customerRows[0].email })
        : (await evaluateReferralCoupon(pool, settings, normalizedCode, subtotal, req.session.id, { lines: promoLines })) ?? evaluateCoupon(state, normalizedCode, subtotal);
      if (result.error) {
        return jsonError(res, 400, `O cupom informado não é válido para este pedido. ${result.error}`);
      }
      const couponDiscount = Math.min(subtotal - appliedPolicyDiscount - kitDiscount, result.discount);
      discount += couponDiscount;
      if (result.referral) referralDiscount = Math.round(couponDiscount * 100) / 100;
    }
    if (paymentMethod === 'pix') discount += (subtotal - discount) * settings.payment.pix.discountPercent / 100;
    discount = Math.round(discount * 100) / 100;
    // Crédito de quem indicou: combinado no pedido, com as regras de hoje (liberado depois do pagamento)
    const referralReward = referralDiscount === null || subtotal <= 0
      ? null
      : referralAmounts(settings.referral, promoLines, Math.max(0, subtotal - discount) / subtotal).reward;

    // Frete dos Correios (entrega em casa): o servidor recalcula o serviço escolhido; o desconto do Pix não vale no frete
    let shipping = null;
    if (deliveryMethod === 'sedex') {
      try {
        const quote = await quoteShipping(redis, settings.delivery, safeAddress.cep, orderItems.reduce((sum, item) => sum + item.quantity, 0));
        if (quote.configured) {
          const options = applyFreeShipping(quote.options, freeShipping, promotions.freeShipping.services);
          shipping = options.find((option) => option.service === req.body?.shippingService);
          if (!shipping) return jsonError(res, 400, 'Escolha uma opção de frete válida para o seu CEP.');
        }
      } catch (error) {
        if (error instanceof CorreiosError) return jsonError(res, 400, `Não foi possível calcular o frete. ${error.message}`);
        throw error;
      }
    }
    const shippingCost = shipping ? shipping.price : 0;
    // Proteção contra quebra (opcional): % do valor dos produtos; o desconto do Pix não vale nela
    const protectionCost = req.body?.protection === true ? protectionCostFor(subtotal, settings.protection) : 0;
    const total = Math.max(0, Math.round((subtotal - discount + shippingCost + protectionCost) * 100) / 100);

    // Parcelas: o servidor confere contra as regras do painel (máximo, parcela mínima e valor mínimo do pedido)
    const installmentRules = paymentMethod === 'pix' ? null : settings.payment[paymentMethod];
    const allowedInstallments = maxInstallmentsFor(total, installmentRules);
    const installments = req.body?.installments === undefined ? 1 : Number(req.body.installments);
    if (!Number.isInteger(installments) || installments < 1 || installments > allowedInstallments) {
      return jsonError(res, 400, allowedInstallments > 1
        ? `Escolha entre 1 e ${allowedInstallments} parcelas para este pedido.`
        : 'Este pedido não pode ser parcelado nesta forma de pagamento.');
    }
    if (asaasConfigured && total < 5) {
      return jsonError(res, 400, 'O valor mínimo para pagamento online é R$ 5,00.');
    }
    // Cartão digitado no checkout da loja (checkout transparente)
    let cardInput = null;
    let savedCard = null;
    if (asaasConfigured && paymentMethod === 'card') {
      // Contra teste de cartões roubados: no máximo 8 tentativas de cartão por hora por conta e por IP
      for (const key of [`card-attempts:customer:${isGuest ? String(customerRows[0].cpf).replace(/\D/g, '') : req.session.id}`, `card-attempts:ip:${clientIp(req).slice(0, 64)}`]) {
        const attempts = await redis.incr(key);
        if (attempts === 1) await redis.expire(key, 3600);
        if (attempts > 8) return jsonError(res, 429, 'Muitas tentativas de pagamento com cartão. Aguarde uma hora ou use Pix ou boleto.');
      }
      const savedCardId = isGuest ? '' : String(req.body?.savedCardId || '');
      if (savedCardId) {
        if (!/^[0-9a-f-]{36}$/i.test(savedCardId)) return jsonError(res, 400, 'Cartão salvo inválido.');
        const { rows: cardRows } = await pool.query(
          'SELECT id, token FROM customer_cards WHERE id = $1 AND customer_id = $2',
          [savedCardId, req.session.id],
        );
        savedCard = cardRows[0];
        if (!savedCard) return jsonError(res, 400, 'Este cartão salvo não está mais disponível. Escolha outro cartão.');
      } else {
        cardInput = parseCardInput(req.body?.card);
        if (cardInput.error) return jsonError(res, 400, cardInput.error);
      }
    }

    await client.query('BEGIN');
    if (normalizedCode) {
      const limitError = state?.coupons?.[normalizedCode]
        ? await couponLimitError(client, state, normalizedCode, req.session.id, { lock: true })
        : (await evaluateReferralCoupon(client, settings, normalizedCode, subtotal, req.session.id, { lock: true, lines: promoLines }))?.error;
      if (limitError) {
        await client.query('ROLLBACK');
        return jsonError(res, 400, `O cupom informado não é válido para este pedido. ${limitError}`);
      }
    }
    const { rows } = await client.query(
      `INSERT INTO orders
        (id, customer_id, status, payment_status, payment_method, delivery_method, address, prescription, coupon_code, subtotal, discount, total, installments, idempotency_key, free_shipping,
         shipping_service, shipping_cost, shipping_days, protection_cost, protection_months, access_token, referral_discount, referral_reward)
       VALUES ($1, $2, 'awaiting_payment', $11, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9, $10, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)
       RETURNING id, status, payment_status, payment_method, delivery_method, subtotal, discount, total, created_at, access_token`,
      [
        randomUUID(),
        req.session.id,
        paymentMethod,
        deliveryMethod,
        JSON.stringify(safeAddress),
        // A loja online não vende lentes: nenhum pedido guarda receita
        null,
        normalizedCode || null,
        subtotal,
        discount,
        total,
        asaasConfigured ? 'pending' : 'demo_unpaid',
        installments,
        idempotencyKey,
        // Grátis só se o serviço escolhido saiu grátis (com frete grátis só no PAC, quem escolhe SEDEX paga)
        shipping ? Boolean(shipping.free) : freeShipping,
        shipping ? shipping.service : null,
        shippingCost,
        shipping ? shipping.days : null,
        protectionCost,
        protectionCost > 0 ? settings.protection.months : null,
        isGuest ? newAccessToken() : null,
        referralDiscount,
        referralReward,
      ],
    );
    const order = rows[0];
    await client.query(
      'UPDATE customers SET address = $1::jsonb, updated_at = NOW() WHERE id = $2',
      [JSON.stringify(safeAddress), req.session.id],
    );
    // Entrega em casa: o endereço entra na lista de endereços salvos (ou só sobe para o topo se já existir)
    if (deliveryMethod === 'sedex' && !isGuest) await rememberAddress(client, req.session.id, safeAddress);
    for (const item of orderItems) {
      const productSnapshot = { ...withoutInternalFields(item.product), selectedOptions: item.options, ...(item.flashOfferId ? { flashOfferId: item.flashOfferId } : {}) };
      await client.query(
        `INSERT INTO order_items (order_id, product_id, product_snapshot, quantity, unit_price)
         VALUES ($1, $2, $3::jsonb, $4, $5)`,
        [order.id, item.product.id, JSON.stringify(productSnapshot), item.quantity, item.unitPrice],
      );
    }
    // Cobrança no Asaas antes do COMMIT: se ela falhar, o pedido não fica registrado sem cobrança
    let paymentUrl = null;
    let orderStatus = order.status;
    let paymentStatus = order.payment_status;
    let instructions = {};
    let cardSaved = false;
    if (asaasConfigured) {
      const customer = customerRows[0];
      const asaasCustomerId = await ensureAsaasCustomer(client, { ...customer, address: safeAddress.pickupStore ? customer.address || {} : safeAddress });
      const charge = await createAsaasCharge({
        asaasCustomerId,
        orderId: order.id,
        paymentMethod,
        total,
        installments,
        boletoDueDays: settings.payment.boleto.dueDays,
        card: cardInput?.card,
        cardToken: savedCard?.token,
        holder: cardInput && {
          name: customer.name,
          email: customer.email,
          cpfCnpj: String(customer.cpf || '').replace(/\D/g, ''),
          postalCode: cardInput.postalCode,
          addressNumber: cardInput.addressNumber,
          phone: String(customer.phone || '').replace(/\D/g, ''),
        },
        remoteIp: clientIp(req),
      });
      createdCharge = charge;
      paymentUrl = charge.paymentUrl;
      // Cartão novo aprovado: o token presente (ou não) diz se a tokenização está liberada no Asaas
      if (paymentMethod === 'card' && !savedCard && charge.approved) {
        await redis.set(CARD_TOKENIZATION_KEY, charge.savedCard ? 'on' : 'off').catch(() => undefined);
      }
      if (charge.approved) {
        paymentStatus = 'paid';
        orderStatus = 'payment_confirmed';
      }
      if (savedCard) {
        await client.query('UPDATE customer_cards SET last_used_at = NOW() WHERE id = $1', [savedCard.id]);
        cardSaved = true;
      } else if (charge.approved && charge.savedCard && req.body?.saveCard === true && !isGuest) {
        // Só o token do Asaas fica guardado, com bandeira e final do cartão para o cliente reconhecer
        await client.query(
          `INSERT INTO customer_cards (customer_id, token, brand, last4, holder_name, expiry, last_used_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW())
           ON CONFLICT (customer_id, token) DO UPDATE SET last_used_at = NOW()`,
          [
            req.session.id,
            charge.savedCard.token,
            String(charge.savedCard.brand).slice(0, 30),
            String(charge.savedCard.last4 || cardInput.card.number.slice(-4)).slice(-4),
            cardInput.card.holderName,
            `${cardInput.card.expiryMonth}/${cardInput.card.expiryYear.slice(-2)}`,
          ],
        );
        cardSaved = true;
      } else if (charge.approved && req.body?.saveCard === true && !isGuest) {
        console.warn('[asaas] cartão aprovado, mas sem token: ative a tokenização de cartão na conta do Asaas para salvar cartões.');
      }
      await client.query(
        `UPDATE orders SET asaas_payment_id = $1, asaas_installment_id = $2, payment_url = $3, payment_status = $4, status = $5
         WHERE id = $6`,
        [charge.paymentId, charge.installmentId, paymentUrl, paymentStatus, orderStatus, order.id],
      );
      instructions = await getPaymentInstructions(paymentMethod, charge.paymentId, paymentUrl);
      if (paymentMethod === 'pix' && instructions.pix?.expiresAt) {
        const pixExpiresAt = new Date(instructions.pix.expiresAt);
        if (Number.isFinite(pixExpiresAt.getTime())) {
          await client.query('UPDATE orders SET pix_expires_at = $1 WHERE id = $2', [pixExpiresAt, order.id]);
        }
      }
    }
    await enqueueOrder(client, order.id);
    await client.query('COMMIT');
    createdCharge = null;
    res.status(201).json({
      order: {
        id: order.id,
        status: orderStatus,
        paymentStatus,
        cardSaved,
        ...instructions,
        paymentMethod: order.payment_method,
        deliveryMethod: order.delivery_method,
        subtotal: Number(order.subtotal),
        discount: Number(order.discount),
        total: Number(order.total),
        createdAt: order.created_at,
        installments,
        paymentUrl,
        paymentDemo: !asaasConfigured,
        accessToken: order.access_token || undefined,
      },
    });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    // O pedido não foi gravado: a cobrança já criada no Asaas não pode ficar para o cliente
    if (createdCharge) await cancelAsaasCharge(createdCharge);
    // A mesma tentativa estava em andamento noutra requisição e já virou pedido: devolve esse pedido
    if (error?.code === '23505' && error?.constraint === 'orders_idempotency_idx') {
      const key = req.body?.idempotencyKey;
      if (await sendExistingOrder(res, req.session.id, key).catch(() => false)) return;
    }
    if (error instanceof AsaasError) {
      return req.body?.paymentMethod === 'card'
        ? jsonError(res, 402, `Pagamento não aprovado. ${error.message}`)
        : jsonError(res, 422, `Não foi possível gerar a cobrança. ${error.message}`);
    }
    next(error);
  } finally {
    client.release();
  }
});

/* Situação do pagamento (consultada a cada poucos segundos no checkout) e, com ?details=1, QR Code/boleto de novo */
app.get('/api/orders/:id/payment', requireOrderAccess, async (req, res, next) => {
  try {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return jsonError(res, 404, 'Pedido não encontrado.');
    const { rows } = await pool.query(
      `SELECT id, status, payment_status, payment_method, installments, asaas_payment_id, payment_url
       FROM orders WHERE id = $1 AND customer_id = $2`,
      [req.params.id, req.session.id],
    );
    const order = rows[0];
    if (!order) return jsonError(res, 404, 'Pedido não encontrado.');
    const pending = ['pending', 'partially_paid', 'overdue'].includes(order.payment_status);
    const instructions = req.query.details && pending && order.asaas_payment_id
      ? await getPaymentInstructions(order.payment_method, order.asaas_payment_id, order.payment_url)
      : {};
    res.json({
      payment: {
        orderId: order.id,
        status: order.status,
        paymentStatus: order.payment_status,
        paymentMethod: order.payment_method,
        installments: order.installments,
        ...instructions,
      },
    });
  } catch (error) {
    next(error);
  }
});

/* Comprovante do pedido (página /comprovante/:id): pedido, itens, cliente, loja e dados da transação no Asaas */
/* Comprovante do pedido: o cliente vê só os dele; o painel (permissão de pedidos) vê o de qualquer pedido */
const sendOrderReceipt = (scope) => async (req, res, next) => {
  try {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return jsonError(res, 404, 'Pedido não encontrado.');
    const customerId = scope === 'admin' ? null : req.session.id;
    const { rows } = await pool.query(
      `SELECT o.id, o.status, o.payment_status, o.payment_method, o.delivery_method, o.address, o.coupon_code,
              o.subtotal, o.discount, o.total, o.installments, o.created_at, o.asaas_payment_id, o.canceled_at, o.paid_at,
              o.shipping_service, o.shipping_cost, o.protection_cost, o.protection_months,
              c.name AS customer_name, c.email AS customer_email, c.cpf AS customer_cpf,
              COALESCE(json_agg(json_build_object(
                'productId', i.product_id,
                'name', i.product_snapshot->>'name',
                'brand', i.product_snapshot->>'brand',
                'color', COALESCE(i.product_snapshot->>'variantLabel', i.product_snapshot->>'colorName'),
                'quantity', i.quantity,
                'unitPrice', i.unit_price
              ) ORDER BY i.id) FILTER (WHERE i.id IS NOT NULL), '[]'::json) AS items
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       LEFT JOIN order_items i ON i.order_id = o.id
       WHERE o.id = $1 AND ($2::uuid IS NULL OR o.customer_id = $2)
       GROUP BY o.id, c.id`,
      [req.params.id, customerId],
    );
    const order = rows[0];
    if (!order) return jsonError(res, 404, 'Pedido não encontrado.');
    let transaction = null;
    if (asaasConfigured && order.asaas_payment_id) {
      transaction = await getAsaasPaymentReceipt(order.asaas_payment_id).catch((error) => {
        console.warn('[receipt] Asaas indisponível:', error.message);
        return null;
      });
    }
    const settings = await loadSettings(pool);
    const cpf = String(order.customer_cpf || '').replace(/\D/g, '');
    res.json({
      receipt: {
        orderId: order.id,
        status: order.status,
        paymentStatus: order.payment_status,
        paymentMethod: order.payment_method,
        deliveryMethod: order.delivery_method,
        address: order.address,
        couponCode: order.coupon_code,
        subtotal: Number(order.subtotal),
        discount: Number(order.discount),
        shippingCost: Number(order.shipping_cost || 0),
        shippingService: order.shipping_service || null,
        protectionCost: Number(order.protection_cost || 0),
        protectionMonths: order.protection_months ?? null,
        total: Number(order.total),
        installments: order.installments,
        createdAt: order.created_at,
        canceledAt: order.canceled_at,
        paidAt: order.paid_at,
        items: order.items.map((item) => ({ ...item, unitPrice: Number(item.unitPrice) })),
        customer: {
          name: order.customer_name,
          email: order.customer_email,
          // CPF parcialmente oculto, como nos comprovantes de maquininha
          cpf: cpf.length === 11 ? `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**` : '',
        },
        store: settings.store,
        transaction,
      },
    });
  } catch (error) {
    next(error);
  }
};

app.get('/api/orders/:id/receipt', requireOrderAccess, sendOrderReceipt('customer'));
app.get('/api/admin/orders/:id/receipt', requireAdmin('orders'), sendOrderReceipt('admin'));

/* Indique e ganhe: painel do cliente e aviso para quem chega pelo link de indicação */
app.get('/api/account/referral', requireCustomer, async (req, res, next) => {
  try {
    const settings = await loadSettings(pool);
    await grantReferralRewards(pool, settings).catch((error) => console.warn('[indique] créditos:', error.message));
    res.json({ referral: await referralSummary(pool, req.session.id, settings) });
  } catch (error) {
    next(error);
  }
});

/* Código do cliente para os links de produto; sem login devolve null (a loja só convida a entrar) */
app.get('/api/store/my-referral-code', async (req, res, next) => {
  try {
    const session = await getSession(req).catch(() => null);
    const settings = session?.role === 'customer' ? await loadSettings(pool) : null;
    res.set('Cache-Control', 'no-store');
    res.json({ code: settings?.referral.enabled ? await ensureReferralCode(pool, session.id) : null });
  } catch (error) {
    next(error);
  }
});

app.get('/api/store/referral/:code', async (req, res, next) => {
  try {
    const code = normalizeCouponCode(req.params.code);
    res.json({ invite: await referralInvite(pool, await loadSettings(pool), code) });
  } catch (error) {
    next(error);
  }
});

/* Pedidos do cliente com os itens; com orderId, só aquele */
const customerOrders = async (customerId, orderId = null) => {
  const { rows } = await pool.query(
    `SELECT o.id, o.status, o.payment_status, o.payment_method, o.delivery_method,
            o.subtotal, o.discount, o.total, o.created_at, o.updated_at, o.tracking_code, o.address,
            o.installments, o.payment_url, o.coupon_code, o.canceled_at, o.checked_at,
            o.shipping_service, o.shipping_cost, o.shipping_days, o.free_shipping, o.protection_cost, o.protection_months,
            COALESCE(json_agg(json_build_object(
              'productId', i.product_id,
              'product', i.product_snapshot - 'cost',
              'quantity', i.quantity,
              'unitPrice', i.unit_price
            )) FILTER (WHERE i.id IS NOT NULL), '[]'::json) AS items
     FROM orders o
     LEFT JOIN order_items i ON i.order_id = o.id
     WHERE o.customer_id = $1 AND ($2::uuid IS NULL OR o.id = $2::uuid)
     GROUP BY o.id
     ORDER BY o.created_at DESC`,
    [customerId, orderId],
  );
  return rows;
};

app.get('/api/orders', requireCustomer, async (req, res, next) => {
  try {
    res.json({ orders: await customerOrders(req.session.id) });
  } catch (error) {
    next(error);
  }
});

/* Pedido aberto pelo link do e-mail (compra sem cadastro), com as avaliações e a troca dele */
app.get('/api/orders/:id', requireOrderAccess, async (req, res, next) => {
  try {
    if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Pedido não encontrado.');
    const [order] = await customerOrders(req.session.id, req.params.id);
    if (!order) return jsonError(res, 404, 'Pedido não encontrado.');
    const [reviews, returns, customer] = await Promise.all([
      pool.query('SELECT product_id, rating, status FROM product_reviews WHERE customer_id = $1 AND order_id = $2', [req.session.id, order.id]),
      pool.query(
        `SELECT id, order_id, kind, reason, details, items, status, store_note, created_at, updated_at
           FROM return_requests WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [order.id],
      ),
      pool.query('SELECT name, email FROM customers WHERE id = $1', [req.session.id]),
    ]);
    res.set('Cache-Control', 'no-store');
    res.json({
      order,
      reviews: reviews.rows.map((row) => ({ productId: row.product_id, rating: row.rating, status: row.status })),
      return: returns.rows[0] ? {
        id: returns.rows[0].id,
        orderId: returns.rows[0].order_id,
        kind: returns.rows[0].kind,
        reason: returns.rows[0].reason,
        details: returns.rows[0].details,
        items: returns.rows[0].items,
        status: returns.rows[0].status,
        storeNote: returns.rows[0].store_note,
        createdAt: returns.rows[0].created_at,
        updatedAt: returns.rows[0].updated_at,
      } : null,
      customer: customer.rows[0],
    });
  } catch (error) {
    next(error);
  }
});

/* "Comprou sem conta?": manda para o e-mail informado os links dos pedidos feitos sem cadastro.
   A resposta é sempre a mesma, para não revelar quem já comprou. */
app.post('/api/orders/lookup', requireSameOrigin, async (req, res, next) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonError(res, 400, 'Informe um e-mail válido.');
    if (!(await engagement.limitByIp(req, res, 'order-lookup', 10, 3600))) return;
    res.json({ ok: true });
    // Depois da resposta: nem o tempo de espera muda quando há pedidos. No máximo 3 e-mails por hora para o mesmo endereço
    const key = `order-lookup:email:${email}`;
    const sent = await redis.incr(key);
    if (sent === 1) await redis.expire(key, 3600);
    if (sent > 3) return;
    const { rows } = await pool.query(
      `SELECT o.id, o.access_token, o.status, o.total, o.created_at, c.name
         FROM orders o JOIN customers c ON c.id = o.customer_id
        WHERE c.guest AND NOT c.blocked AND c.email = $1 AND o.access_token IS NOT NULL
          AND o.created_at > NOW() - INTERVAL '1 year'
        ORDER BY o.created_at DESC LIMIT 10`,
      [email],
    );
    if (!rows.length) return;
    await engagement.sendEmail(email, rows.length === 1 ? 'Link da sua compra - Óticas Brasil' : 'Links das suas compras - Óticas Brasil', engagement.emailLayout({
      badge: 'Suas compras',
      preheader: 'Abra sua compra sem precisar de senha.',
      title: rows.length === 1 ? 'Aqui está a sua compra' : 'Aqui estão as suas compras',
      intro: 'Toque na compra para ver o pagamento, a entrega e o rastreio. O link é só seu: não encaminhe este e-mail.',
      body: rows.map((row) => engagement.infoBlock(
        `Compra de ${new Date(row.created_at).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`,
        `<a href="${orderLink(PRIMARY_URL, row.id, row.access_token)}" style="color:#4156b8;font-weight:700;">Pedido #${row.id.slice(0, 8).toUpperCase()}</a> · R$ ${Number(row.total).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      )).join(''),
      cta: { label: 'Abrir a compra mais recente', url: orderLink(PRIMARY_URL, rows[0].id, rows[0].access_token) },
      footnote: 'Você recebeu este e-mail porque pediram os links das compras feitas com este endereço. Se não foi você, é só ignorar.',
    }));
  } catch (error) {
    if (res.headersSent) console.error('[pedido] falha ao enviar os links das compras:', error.message);
    else next(error);
  }
});

/* Frete dos Correios para um CEP: produto (página do produto) ou itens da sacola (checkout) */
app.post('/api/store/shipping/quote', requireSameOrigin, async (req, res, next) => {
  try {
    const address = (clientIp(req) || 'unknown').replace(/[^a-z0-9:._-]/gi, '').slice(0, 64);
    const key = `shipping-quote:${address}`;
    const attempts = await redis.incr(key);
    if (attempts === 1) await redis.expire(key, 600);
    if (attempts > 120) return jsonError(res, 429, 'Muitas consultas de frete. Aguarde alguns minutos.');
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 50) : [];
    const settings = await loadSettings(pool);
    if (!settings.delivery.homeEnabled) return res.json({ configured: false, options: [] });
    const [state, promotions, flashSold] = await Promise.all([loadStoreState(), loadPromotions(pool), loadFlashSold(pool)]);
    const products = new Map(currentProducts(state).map((product) => [product.id, product]));
    const lines = items.flatMap((item) => {
      const product = products.get(item?.productId);
      const quantity = Math.max(1, Math.min(99, Math.round(Number(item?.quantity) || 1)));
      if (!product) return [];
      return [{ product, quantity, unitPrice: Number(withFlashOffer(product, promotions.flashOffers, flashSold).price) || 0 }];
    });
    const quantity = Math.max(1, lines.reduce((sum, line) => sum + line.quantity, 0));
    const quote = await quoteShipping(redis, settings.delivery, req.body?.cep, quantity);
    if (!quote.configured) return res.json({ configured: false, options: [] });
    const uf = typeof req.body?.state === 'string' ? req.body.state.slice(0, 2).toUpperCase() : null;
    const free = lines.length > 0 && evaluateFreeShipping(promotions.freeShipping, lines, uf).applies;
    res.json({ configured: true, options: applyFreeShipping(quote.options, free, promotions.freeShipping.services) });
  } catch (error) {
    if (error instanceof CorreiosError) return jsonError(res, 400, error.message);
    next(error);
  }
});

/* Etiqueta no admin: baixar o PDF ou gerar de novo depois de corrigir o que os Correios recusaram */
app.get('/api/admin/orders/:id/label', requireAdmin('orders'), async (req, res, next) => {
  try {
    if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Pedido não encontrado.');
    const { rows } = await pool.query('SELECT label_id, tracking_code FROM orders WHERE id = $1', [req.params.id]);
    if (!rows[0]?.label_id || !rows[0].tracking_code) return jsonError(res, 404, 'Este pedido ainda não tem etiqueta.');
    const pdf = await shippingLabelPdf(rows[0].tracking_code);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="etiqueta-${rows[0].tracking_code}.pdf"`);
    res.send(pdf);
  } catch (error) {
    if (error instanceof CorreiosError) return jsonError(res, 502, error.message);
    next(error);
  }
});

app.post('/api/admin/orders/:id/label', requireSameOrigin, requireAdmin('orders'), async (req, res, next) => {
  try {
    if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Pedido não encontrado.');
    const { rows } = await pool.query(
      `UPDATE orders SET label_attempts = 0, label_error = NULL
        WHERE id = $1 AND delivery_method = 'sedex' AND label_id IS NULL
          AND status IN ('payment_confirmed', 'processing')
      RETURNING id`,
      [req.params.id],
    );
    if (!rows[0]) return jsonError(res, 409, 'Só dá para gerar etiqueta de pedido pago, para entrega e ainda sem etiqueta.');
    await createLabelFor(rows[0].id);
    const { rows: result } = await pool.query('SELECT label_id, tracking_code, label_error FROM orders WHERE id = $1', [rows[0].id]);
    if (!result[0]?.label_id) return jsonError(res, 422, result[0]?.label_error || 'Os Correios não geraram a etiqueta.');
    res.json({ trackingCode: result[0].tracking_code });
  } catch (error) {
    next(error);
  }
});

/* Pedido pago gravado no VM7: sozinho a cada minuto, ou pelo painel quando o envio precisa de atenção */
const vm7Orders = createVm7Orders({ pool, loadSettings });
app.post('/api/admin/orders/:id/vm7', requireSameOrigin, requireAdmin('integration_send'), async (req, res, next) => {
  try {
    if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Pedido não encontrado.');
    if (!vm7OrdersEnabled) return jsonError(res, 503, 'O envio de pedidos ao VM7 está desligado.');
    if (!await vm7Orders.resend(req.params.id, req.admin.name)) return jsonError(res, 409, 'Só dá para enviar pedido pago, não cancelado e que ainda não foi ao VM7.');
    const { rows } = await pool.query('SELECT vm7_status, vm7_order_number, vm7_error FROM orders WHERE id = $1', [req.params.id]);
    if (rows[0]?.vm7_status !== 'sent') return jsonError(res, 422, rows[0]?.vm7_error || 'O VM7 não gravou o pedido.');
    res.json({ orderNumber: rows[0].vm7_order_number });
  } catch (error) {
    next(error);
  }
});

/* Fatura o pedido no VM7 e gera a NFe (só por aqui: nenhuma nota sai sozinha) */
app.post('/api/admin/orders/:id/nfe', requireSameOrigin, requireAdmin('integration_send'), async (req, res, next) => {
  try {
    if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Pedido não encontrado.');
    if (!vm7OrdersEnabled) return jsonError(res, 503, 'A integração com o VM7 está desligada.');
    const failure = await vm7Orders.issueNfe(req.params.id, req.admin.name, req.body?.confirmed === true);
    if (failure) return jsonError(res, 422, failure);
    const { rows } = await pool.query('SELECT vm7_nfe_number FROM orders WHERE id = $1', [req.params.id]);
    res.json({ number: rows[0]?.vm7_nfe_number ?? null });
  } catch (error) {
    next(error);
  }
});

/* Página Integração VM7: conexão, totais, pedidos com problema e registros */
app.get('/api/admin/vm7', requireAdmin('integration'), async (_req, res, next) => {
  try {
    res.json(await vm7Orders.overview());
  } catch (error) {
    next(error);
  }
});
app.get('/api/admin/vm7/events', requireAdmin('integration'), async (req, res, next) => {
  try {
    const level = ['info', 'warn', 'error'].includes(req.query.level) ? req.query.level : null;
    const before = /^\d{1,15}$/.test(String(req.query.before || '')) ? String(req.query.before) : null;
    res.json(await vm7Orders.events({ level, before }));
  } catch (error) {
    next(error);
  }
});

/* Rastreio do pedido do cliente pelos Correios */
app.get('/api/orders/:id/tracking', requireOrderAccess, async (req, res, next) => {
  try {
    if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Pedido não encontrado.');
    const { rows } = await pool.query('SELECT tracking_code FROM orders WHERE id = $1 AND customer_id = $2', [req.params.id, req.session.id]);
    if (!rows[0]) return jsonError(res, 404, 'Pedido não encontrado.');
    if (!rows[0].tracking_code || !correiosConfigured) return res.json({ tracking: null });
    res.json({ tracking: await trackObject(redis, rows[0].tracking_code) });
  } catch (error) {
    if (error instanceof CorreiosError) return jsonError(res, 502, 'Os Correios não responderam agora. Tente de novo em instantes.');
    next(error);
  }
});

/* Rastreio do pedido no admin (mesmo andamento que o cliente vê) */
app.get('/api/admin/orders/:id/tracking', requireAdmin('orders'), async (req, res, next) => {
  try {
    if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Pedido não encontrado.');
    const { rows } = await pool.query('SELECT tracking_code FROM orders WHERE id = $1', [req.params.id]);
    if (!rows[0]) return jsonError(res, 404, 'Pedido não encontrado.');
    if (!rows[0].tracking_code || !correiosConfigured) return res.json({ tracking: null });
    res.json({ tracking: await trackObject(redis, rows[0].tracking_code) });
  } catch (error) {
    if (error instanceof CorreiosError) return jsonError(res, 502, 'Os Correios não responderam agora. Tente de novo em instantes.');
    next(error);
  }
});

/* Etiqueta dos Correios: pedido pago para entrega gera a pré-postagem sozinho (rastreio no pedido, PDF no admin) */
const LABEL_MAX_ATTEMPTS = 5;

const labelSender = async (settings) => {
  const origin = String(settings.delivery.originCep || '').replace(/\D/g, '');
  const { rows } = await pool.query(
    `SELECT name, address, address_number, complement, postal_code, city, state, neighborhoods
       FROM stores
      WHERE active = true AND regexp_replace(COALESCE(postal_code, ''), '\\D', '', 'g') = $1
      ORDER BY number
      LIMIT 1`,
    [origin],
  );
  const store = rows[0];
  if (!store) throw new CorreiosError(`Nenhuma loja ativa cadastrada no CEP de origem do frete (${origin || 'vazio'}).`);
  return {
    name: settings.store.legalName || settings.store.name || 'Óticas Brasil',
    phone: settings.store.phone,
    address: {
      cep: origin,
      street: store.address,
      number: store.address_number,
      complement: store.complement,
      neighborhood: Array.isArray(store.neighborhoods) ? store.neighborhoods[0] : '',
      city: store.city,
      state: store.state,
    },
  };
};

const createLabelFor = async (orderId) => {
  const { rows } = await pool.query(
    `SELECT o.id, o.address, o.shipping_service, c.name, c.cpf, c.phone,
            COALESCE(json_agg(json_build_object(
              'name', i.product_snapshot->>'name',
              'quantity', i.quantity,
              'value', i.unit_price * i.quantity
            )) FILTER (WHERE i.id IS NOT NULL), '[]'::json) AS items
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       LEFT JOIN order_items i ON i.order_id = o.id
      WHERE o.id = $1
      GROUP BY o.id, c.name, c.cpf, c.phone`,
    [orderId],
  );
  const order = rows[0];
  if (!order) return;
  try {
    const settings = await loadSettings(pool);
    const label = await createShippingLabel({
      delivery: settings.delivery,
      serviceKey: order.shipping_service,
      sender: await labelSender(settings),
      recipient: { name: order.name, document: order.cpf, phone: order.phone, address: order.address || {} },
      items: (order.items || []).map((item) => ({ name: item.name, quantity: Number(item.quantity) || 1, value: Number(item.value) || 0 })),
      orderId: order.id,
    });
    await pool.query(
      `UPDATE orders SET label_id = $1, tracking_code = $2, label_error = NULL, updated_at = NOW()
        WHERE id = $3 AND label_id IS NULL`,
      [label.id, label.trackingCode, order.id],
    );
  } catch (error) {
    console.error(`[correios] Falha ao gerar a etiqueta do pedido ${order.id}:`, error.message);
    await pool.query(
      'UPDATE orders SET label_error = $1, label_attempts = label_attempts + 1 WHERE id = $2',
      [String(error.message || 'Erro desconhecido').slice(0, 500), order.id],
    );
    if (!(error instanceof CorreiosError)) throw error;
  }
};

const createPendingLabels = async () => {
  if (!correiosConfigured) return;
  const locked = await redis.set('correios:label-lock', String(Date.now()), { condition: 'NX', expiration: { type: 'EX', value: 110 } }).catch(() => null);
  if (!locked) return;
  const { rows } = await pool.query(
    `SELECT id FROM orders
      WHERE delivery_method = 'sedex' AND status IN ('payment_confirmed', 'processing')
        AND label_id IS NULL AND tracking_code IS NULL AND label_attempts < $1
        AND created_at > NOW() - INTERVAL '30 days'
      ORDER BY created_at
      LIMIT 20`,
    [LABEL_MAX_ATTEMPTS],
  );
  for (const order of rows) await createLabelFor(order.id).catch(() => {});
  await cancelLabelsOfCanceledOrders();
};

/* Pedido cancelado (pelo cliente, pelo admin ou pelo Asaas) cancela a etiqueta ainda não postada nos Correios */
const cancelLabelsOfCanceledOrders = async () => {
  const { rows } = await pool.query(
    `SELECT id, label_id FROM orders
      WHERE status = 'canceled' AND label_id IS NOT NULL AND label_canceled_at IS NULL
        AND label_attempts < $1
      ORDER BY updated_at
      LIMIT 20`,
    [LABEL_MAX_ATTEMPTS],
  );
  for (const order of rows) {
    try {
      await cancelShippingLabel(order.label_id);
      await pool.query('UPDATE orders SET label_canceled_at = NOW(), label_error = NULL WHERE id = $1', [order.id]);
    } catch (error) {
      console.error(`[correios] Falha ao cancelar a etiqueta do pedido ${order.id}:`, error.message);
      await pool.query(
        'UPDATE orders SET label_error = $1, label_attempts = label_attempts + 1 WHERE id = $2',
        [`Cancelamento da etiqueta: ${String(error.message || 'erro desconhecido')}`.slice(0, 500), order.id],
      ).catch(() => {});
    }
  }
};

/* Etiqueta postada (primeiro movimento real no rastreio) vira "Enviado" sozinho */
const markPostedOrders = async () => {
  const { rows } = await pool.query(
    `SELECT id, tracking_code FROM orders
      WHERE delivery_method = 'sedex' AND status IN ('payment_confirmed', 'processing')
        AND label_id IS NOT NULL AND tracking_code IS NOT NULL
      ORDER BY updated_at LIMIT 200`,
  );
  for (const order of rows) {
    try {
      const tracking = await trackObject(redis, order.tracking_code);
      const moved = (tracking?.events || []).some((event) => !/pr[ée]-?postag|etiqueta/i.test(`${event.description} ${event.detail}`));
      if (!moved) continue;
      const { rowCount } = await pool.query(
        "UPDATE orders SET status = 'shipped', updated_at = NOW() WHERE id = $1 AND status IN ('payment_confirmed', 'processing')",
        [order.id],
      );
      if (rowCount) await enqueueOrder(pool, order.id).catch(() => {});
    } catch (error) {
      console.error(`[correios] Falha ao rastrear o pedido ${order.id}:`, error.message);
    }
  }
};

/* Pedido enviado e entregue pelos Correios vira "Concluído" sozinho (o aviso de pedido concluído sai por e-mail) */
const completeDeliveredOrders = async () => {
  if (!correiosConfigured) return;
  const locked = await redis.set('correios:delivered-lock', String(Date.now()), { condition: 'NX', expiration: { type: 'EX', value: 1500 } }).catch(() => null);
  if (!locked) return;
  await markPostedOrders();
  const { rows } = await pool.query(
    `SELECT id, tracking_code FROM orders
      WHERE status = 'shipped' AND delivery_method = 'sedex' AND tracking_code IS NOT NULL
      ORDER BY updated_at LIMIT 200`,
  );
  for (const order of rows) {
    try {
      const tracking = await trackObject(redis, order.tracking_code);
      if (!tracking?.delivered) continue;
      const { rowCount } = await pool.query(
        "UPDATE orders SET status = 'completed', updated_at = NOW() WHERE id = $1 AND status = 'shipped'",
        [order.id],
      );
      if (rowCount) await enqueueOrder(pool, order.id).catch(() => {});
    } catch (error) {
      console.error(`[correios] Falha ao rastrear o pedido ${order.id}:`, error.message);
    }
  }
};

app.get('/api/customer/status', requireCustomer, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT COUNT(*)::int AS order_count,
              MIN(created_at) AS first_order_at,
              MAX(created_at) AS last_order_at
         FROM orders
        WHERE ${sameBuyer('$1')}`,
      [req.session.id],
    );
    const stats = rows[0] || {};
    const hasOrders = (stats.order_count || 0) > 0;
    res.json({
      hasOrders,
      orderCount: stats.order_count || 0,
      isFirstPurchase: !hasOrders,
      isReturningCustomer: hasOrders && (stats.order_count || 0) > 1,
      firstOrderAt: stats.first_order_at || null,
      lastOrderAt: stats.last_order_at || null,
    });
  } catch (error) {
    next(error);
  }
});

const engagement = registerEngagement(app, {
  pool,
  redis,
  resend,
  jsonError,
  requireSameOrigin,
  requireCustomer,
  requireOrderAccess,
  requireAdmin,
  loadStoreState,
  currentProducts,
  getCatalogStock,
  siteUrl: (process.env.SITE_URL || 'https://oticasbrasil.com.br').replace(/\/$/, ''),
});

registerShopExtras(app, {
  pool,
  canSaveCards: async () => (await redis.get(CARD_TOKENIZATION_KEY).catch(() => null)) !== 'off',
  jsonError,
  requireSameOrigin,
  requireCustomer,
  requireOrderAccess,
  requireAdmin,
  getSession,
  loadStoreState,
  currentProducts,
  sendEmail: engagement.sendEmail,
  emailLayout: engagement.emailLayout,
  escapeHtml: engagement.escapeHtml,
  limitByIp: engagement.limitByIp,
  publicName: engagement.publicName,
  siteUrl: (process.env.SITE_URL || 'https://oticasbrasil.com.br').replace(/\/$/, ''),
  onOrderChanged: (orderId) => enqueueOrder(pool, orderId),
});

registerAnalytics(app, {
  pool,
  jsonError,
  requireSameOrigin,
  requireAdmin,
  loadStoreState,
  currentProducts,
  limitByIp: engagement.limitByIp,
});

const promotionsModule = registerPromotions(app, {
  pool,
  redis,
  jsonError,
  requireSameOrigin,
  requireAdmin,
  audit,
  getSession,
  loadStoreState,
  currentProducts,
  sendEmail: engagement.sendEmail,
  emailLayout: engagement.emailLayout,
  escapeHtml: engagement.escapeHtml,
  itemsTable: engagement.itemsTable,
  evaluateCoupon,
  couponLimitError,
  crmCustomerProfile,
  crmMarketPrice,
  limitByIp: engagement.limitByIp,
  siteUrl: (process.env.SITE_URL || 'https://oticasbrasil.com.br').replace(/\/$/, ''),
});

registerTeamReport(app, { pool, jsonError, requireAdmin });
const marketPrices = registerMarketPrices(app, { pool, redis, requireAdmin, loadStoreState, currentProducts, getCatalogStock, crmMarketPrice });

app.use('/api', (_req, res) => jsonError(res, 404, 'Endpoint não encontrado.'));
// Fotos de produtos hospedadas no servidor (volume oticas_site_media); nomes nunca mudam, então cache longo
app.use('/media', resizedMedia(path.join(root, 'media')));
app.use('/media', express.static(path.join(root, 'media'), { maxAge: '365d', immutable: true, index: false, fallthrough: false }));
// Tudo o que não é /api é atendido pelo Next.js (páginas, assets e arquivos de public/).
app.all('*', (req, res) => handleNext(req, res));

app.use((error, _req, res, _next) => {
  console.error('Erro da API:', error);
  if (res.headersSent) return;
  jsonError(res, 500, 'Não foi possível concluir a solicitação. Tente novamente.');
});

const start = async () => {
  seed = await readSeed();
  seedProducts = seed.products;
  await Promise.all([nextApp.prepare(), redis.connect(), migrationPool.connect().then((client) => client.release())]);
  const schema = await readFile(path.join(root, 'server', 'schema.sql'), 'utf8');
  await migrationPool.query(schema);
  const adminHash = await hashPassword(process.env.ADMIN_PASSWORD);
  await migrationPool.query(
    `INSERT INTO admin_users (name, email, password_hash, role)
     SELECT 'Administrador', $1, $2, 'owner'
     WHERE NOT EXISTS (SELECT 1 FROM admin_users)`,
    [process.env.ADMIN_EMAIL.trim().toLowerCase(), adminHash],
  );
  let poolReady = false;
  for (let attempt = 1; attempt <= 15; attempt++) {
    try {
      await pool.query('SELECT 1');
      poolReady = true;
      break;
    } catch (error) {
      if (attempt === 15) throw error;
      console.warn(`PgBouncer ainda não está pronto (tentativa ${attempt}/15).`);
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
  if (!poolReady) throw new Error('Não foi possível conectar ao banco de dados pelo PgBouncer.');
  const currentState = await loadStoreState();
  const currentPromotions = {
    coupons: currentState?.coupons || seedCoupons,
    discountPolicies: Array.isArray(currentState?.discountPolicies) ? currentState.discountPolicies : [],
  };
  // Primeira subida com a integração ligada: manda o histórico sozinho, sem depender do botão do painel.
  const { rows: [synced] } = integrationConfigured
    ? await pool.query(`SELECT EXISTS (SELECT 1 FROM integration_outbox WHERE event_type <> 'promotions.snapshot') AS done`)
    : { rows: [{ done: true }] };
  if (!synced.done) {
    const queued = await enqueueHistoricalSync(pool, currentPromotions, currentProducts(currentState));
    console.info(`Histórico enviado ao CRM: ${queued.customers} clientes, ${queued.carts} carrinhos, ${queued.orders} pedidos.`);
  } else {
    await enqueueIntegrationEvent(pool, 'promotions.snapshot', currentPromotions);
  }
  startIntegrationWorker(pool);
  startPixReminderWorker(pool);
  // Antes de abrir a loja: produto só com peça em loja inativa já nasce escondido; depois confere a cada minuto
  await getCatalogStock().catch(() => undefined);
  setInterval(() => void getCatalogStock().catch(() => undefined), 60 * 1000);
  loadSalesRanking();
  engagement.start();
  promotionsModule.start();
  if (integrationConfigured) marketPrices.start();
  setTimeout(() => void completeDeliveredOrders(), 2 * 60 * 1000);
  setInterval(() => void completeDeliveredOrders(), 30 * 60 * 1000);
  const cleanGuests = () => removeIdleGuests(pool).catch((error) => console.warn('[visitantes] limpeza:', error.message));
  setTimeout(() => void cleanGuests(), 5 * 60 * 1000);
  setInterval(() => void cleanGuests(), 24 * 60 * 60 * 1000);
  setTimeout(() => void createPendingLabels(), 90 * 1000);
  setInterval(() => void createPendingLabels(), 2 * 60 * 1000);
  await vm7Orders.start();
  // Indique e ganhe: cupom de crédito de quem indicou assim que o pagamento do amigo é confirmado
  const grantRewards = () => loadSettings(pool)
    .then((settings) => grantReferralRewards(pool, settings))
    .then((created) => { if (created) console.info(`[indique] ${created} crédito(s) de indicação criado(s).`); })
    .catch((error) => console.warn('[indique] créditos:', error.message));
  setTimeout(() => void grantRewards(), 60 * 1000);
  setInterval(() => void grantRewards(), 5 * 60 * 1000);
  createServer(app).listen(port, '0.0.0.0', () => {
    console.info(`Óticas Brasil disponível na porta ${port}.`);
  });
};

start().catch((error) => {
  console.error('Não foi possível iniciar a aplicação:', error);
  process.exitCode = 1;
});
