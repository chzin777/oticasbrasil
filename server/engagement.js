import { loadFlashSold, loadPromotions, withFlashOffer } from './promotions.js';
import { availableUnits } from './catalogView.js';
import { productPath } from './productUrl.js';
import { enqueueIntegrationEvent } from './integration.js';
import { orderLink } from './guests.js';

/* Engajamento da loja: avaliações, "avise-me quando chegar", carrinho abandonado e avisos de pedido por e-mail */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHOTO = /^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i;
const MAX_PHOTO_LENGTH = 1_500_000;
const REVIEWABLE_STATUSES = ['shipped', 'completed'];
const WORKER_INTERVAL_MS = 10 * 60 * 1000;

/* Código da loja no ERP a partir do nome cadastrado ("LJ 29 ...", "OPTICA BRASIL LTDA LJ 05 (BAIXADA)") */
export const storeCodeOf = (name) => {
  const match = String(name || '').match(/\bLJ\s*0*(\d+)/i);
  return match ? match[1] : null;
};

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const money = (value) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const publicName = (fullName) => {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Cliente';
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
};

const isWebImage = (url) => typeof url === 'string' && /^https?:\/\//i.test(url);

const SITE_URL = (process.env.SITE_URL || 'https://oticasbrasil.com.br').replace(/\/$/, '');
const BRAND = { navy: '#061748', blue: '#4156b8', lime: '#C4D600', ink: '#0b1736', text: '#4a5671', muted: '#8a93a8', line: '#e9ecf2', soft: '#f5f7fb' };
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

/* Imagem com endereço completo (fotos hospedadas na loja vêm como /media/...) */
const emailImage = (url) => (isWebImage(url) ? url : typeof url === 'string' && url.startsWith('/') ? `${SITE_URL}${url}` : null);

/* Linha do tempo do pedido: steps = rótulos, current = etapa atual (as anteriores aparecem concluídas) */
const progressBar = (steps, current) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 26px;"><tr>
${steps.map((label, index) => {
    const done = index < current;
    const now = index === current;
    const dot = done ? BRAND.navy : now ? BRAND.lime : '#ffffff';
    const border = done || now ? (now ? BRAND.lime : BRAND.navy) : '#d5dae4';
    const mark = done ? '&#10003;' : String(index + 1);
    const color = done ? '#ffffff' : now ? BRAND.navy : '#a3abbd';
    return `<td align="center" valign="top" width="${Math.floor(100 / steps.length)}%" style="padding:0 2px;">
  <table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr><td width="28" height="28" align="center" valign="middle" style="width:28px;height:28px;border-radius:14px;background:${dot};border:2px solid ${border};font:700 12px/28px ${FONT};color:${color};">${mark}</td></tr></table>
  <div style="margin-top:7px;font:${now ? 700 : 500} 11px/1.3 ${FONT};color:${now ? BRAND.ink : done ? BRAND.text : '#a3abbd'};">${escapeHtml(label)}</div>
</td>`;
  }).join('')}
</tr></table>`;

/* Bloco de informação com rótulo (endereço, retirada, pagamento) */
const infoBlock = (label, html) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px;background:${BRAND.soft};border-radius:14px;"><tr><td style="padding:16px 18px;">
  <div style="font:700 10px/1 ${FONT};letter-spacing:1.2px;text-transform:uppercase;color:${BRAND.muted};">${escapeHtml(label)}</div>
  <div style="margin-top:8px;font:400 14px/1.55 ${FONT};color:${BRAND.ink};">${html}</div>
</td></tr></table>`;

/* Resumo de valores: [{ label, value, strong?, accent? }] */
const totalsTable = (rows) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 22px;">
${rows.map((row) => `<tr>
  <td style="padding:${row.strong ? '12px 0 0' : '4px 0'};${row.strong ? `border-top:1px solid ${BRAND.line};` : ''}font:${row.strong ? 700 : 400} ${row.strong ? 15 : 13}px/1.4 ${FONT};color:${row.strong ? BRAND.ink : BRAND.text};">${escapeHtml(row.label)}</td>
  <td align="right" style="padding:${row.strong ? '12px 0 0' : '4px 0'};${row.strong ? `border-top:1px solid ${BRAND.line};` : ''}font:${row.strong ? 800 : 600} ${row.strong ? 18 : 13}px/1.4 ${FONT};color:${row.accent ? '#0f8a5f' : BRAND.ink};white-space:nowrap;">${row.value}</td>
</tr>`).join('')}
</table>`;

const emailLayout = ({ title, intro, body = '', cta, footnote = '', badge = '', preheader = '', progress = null, secondary = null }) => `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta name="color-scheme" content="light only"><title>${escapeHtml(String(title).replace(/<[^>]+>/g, ''))}</title>
<style>@media (max-width:620px){.ob-pad{padding-left:22px!important;padding-right:22px!important}.ob-title{font-size:22px!important}.ob-btn a{display:block!important;text-align:center!important}}</style></head>
<body style="margin:0;padding:0;background:#eef1f6;-webkit-font-smoothing:antialiased;">
${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>` : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f6;"><tr><td align="center" style="padding:28px 12px 36px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;">
<tr><td style="background:${BRAND.navy};border-radius:20px 20px 0 0;padding:26px 32px;" class="ob-pad">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td><a href="${SITE_URL}" style="text-decoration:none;"><img src="${SITE_URL}/logos/logo-white.png" width="148" height="38" alt="Óticas Brasil" style="display:block;width:148px;height:auto;border:0;color:#ffffff;font:700 18px ${FONT};"></a></td>
    <td align="right" style="font:600 12px ${FONT};color:#aab5d6;"><a href="${SITE_URL}/minhas-compras" style="color:#aab5d6;text-decoration:none;">Minhas compras</a></td>
  </tr></table>
</td></tr>
<tr><td style="height:4px;background:${BRAND.lime};line-height:4px;font-size:0;">&nbsp;</td></tr>
<tr><td style="background:#ffffff;padding:36px 40px 12px;" class="ob-pad">
  ${badge ? `<div style="margin:0 0 14px;"><span style="display:inline-block;background:#eef1fc;color:${BRAND.blue};font:800 10px/1 ${FONT};letter-spacing:1.4px;text-transform:uppercase;padding:7px 11px;border-radius:999px;">${escapeHtml(badge)}</span></div>` : ''}
  <h1 class="ob-title" style="margin:0 0 12px;font:800 26px/1.25 ${FONT};letter-spacing:-0.4px;color:${BRAND.ink};">${title}</h1>
  <p style="margin:0 0 26px;font:400 15px/1.65 ${FONT};color:${BRAND.text};">${intro}</p>
  ${progress ? progressBar(progress.steps, progress.current) : ''}
  ${body}
  ${cta ? `<table role="presentation" cellpadding="0" cellspacing="0" class="ob-btn" style="margin:8px 0 6px;"><tr><td style="border-radius:12px;background:${BRAND.navy};"><a href="${escapeHtml(cta.url)}" style="display:inline-block;padding:15px 30px;font:700 15px/1 ${FONT};color:#ffffff;text-decoration:none;border-radius:12px;">${escapeHtml(cta.label)} &rarr;</a></td></tr></table>` : ''}
  ${secondary ? `<p style="margin:14px 0 0;font:400 13px/1.5 ${FONT};color:${BRAND.muted};">${secondary}</p>` : ''}
</td></tr>
<tr><td style="background:#ffffff;padding:20px 40px 34px;" class="ob-pad">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${BRAND.line};"><tr>
    <td style="padding-top:20px;font:400 13px/1.55 ${FONT};color:${BRAND.text};"><strong style="color:${BRAND.ink};">Precisa de ajuda?</strong> É só responder este e-mail ou falar com a gente pelo <a href="${SITE_URL}" style="color:${BRAND.blue};font-weight:600;text-decoration:none;">site</a>.</td>
  </tr></table>
</td></tr>
<tr><td style="background:${BRAND.soft};border-radius:0 0 20px 20px;padding:22px 40px;" class="ob-pad">
  <p style="margin:0 0 6px;font:700 12px ${FONT};color:${BRAND.ink};">Óticas Brasil</p>
  <p style="margin:0;font:400 11px/1.6 ${FONT};color:${BRAND.muted};">${footnote || 'Você recebeu este e-mail por ter uma conta ou um pedido na loja online da Óticas Brasil.'}</p>
</td></tr>
</table></td></tr></table></body></html>`;

const itemsTable = (items) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px;">${items.map((item, index) => {
  const image = emailImage(item.image);
  return `
<tr>
  <td width="76" valign="middle" style="padding:12px 0;${index ? `border-top:1px solid ${BRAND.line};` : ''}">
    <table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="64" height="64" align="center" valign="middle" style="width:64px;height:64px;border:1px solid ${BRAND.line};border-radius:12px;background:#ffffff;">${image ? `<img src="${escapeHtml(image)}" alt="" width="58" style="display:block;width:58px;height:auto;max-height:58px;border:0;border-radius:10px;">` : ''}</td></tr></table>
  </td>
  <td valign="middle" style="padding:12px 12px 12px 4px;${index ? `border-top:1px solid ${BRAND.line};` : ''}font:600 14px/1.4 ${FONT};color:${BRAND.ink};">${escapeHtml(item.name)}${item.quantity > 1 ? `<div style="margin-top:3px;font:400 12px ${FONT};color:${BRAND.muted};">Quantidade: ${item.quantity}</div>` : ''}</td>
  <td valign="middle" align="right" style="padding:12px 0;${index ? `border-top:1px solid ${BRAND.line};` : ''}font:700 14px ${FONT};color:${BRAND.ink};white-space:nowrap;">${item.price !== undefined ? money(item.price) : ''}</td>
</tr>`;
}).join('')}</table>`;

/* Código de verificação em destaque (cadastro e login) */
export const otpEmail = (code) => emailLayout({
  badge: 'Verificação',
  preheader: `Seu código é ${code}. Ele vale por 10 minutos.`,
  title: 'Seu código de verificação',
  intro: 'Use o código abaixo para confirmar seu e-mail na Óticas Brasil. Ele vale por <strong>10 minutos</strong>.',
  body: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;"><tr><td align="center" style="background:${BRAND.soft};border:1px dashed #c9d1e3;border-radius:16px;padding:22px 12px;font:800 34px/1 ${FONT};letter-spacing:10px;color:${BRAND.navy};">${escapeHtml(code)}</td></tr></table>`,
  footnote: 'Se você não pediu este código, pode ignorar este e-mail com segurança: ninguém acessa sua conta sem ele.',
});

export const registerEngagement = (app, deps) => {
  const {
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
    siteUrl,
  } = deps;

  const fromAddress = process.env.EMAIL_FROM || 'Óticas Brasil <no-reply@oticasbrasil.com.br>';

  const sendEmail = async (to, subject, html) => {
    if (!resend) {
      console.warn(`[engajamento] RESEND_API_KEY ausente; e-mail "${subject}" não enviado.`);
      return false;
    }
    const { error } = await resend.emails.send({ from: fromAddress, to, subject, html });
    if (error) throw new Error(error.message || 'Falha no envio do e-mail.');
    return true;
  };

  const activeProducts = async () => {
    const state = await loadStoreState();
    return currentProducts(state).filter((product) => product?.active === true && product.category !== 'acessorios');
  };

  const limitByIp = async (req, res, scope, max, seconds) => {
    const address = String(req.headers['cf-connecting-ip'] || req.ip || 'unknown').replace(/[^a-z0-9:._-]/gi, '').slice(0, 64);
    const key = `${scope}:${address}`;
    const attempts = await redis.incr(key);
    if (attempts === 1) await redis.expire(key, seconds);
    if (attempts > max) {
      jsonError(res, 429, 'Muitas tentativas. Aguarde alguns minutos e tente novamente.');
      return false;
    }
    return true;
  };

  const reviewSummaries = async () => {
    const { rows } = await pool.query(
      `SELECT product_id, ROUND(AVG(rating)::numeric, 1)::float AS average, COUNT(*)::int AS count
       FROM product_reviews WHERE status = 'approved' GROUP BY product_id`,
    );
    return new Map(rows.map((row) => [row.product_id, { average: row.average, count: row.count }]));
  };

  /* ---------- SEO: dados públicos dos produtos ativos para metadados e sitemap ---------- */

  const seoImage = (url) => (isWebImage(url) ? url : typeof url === 'string' && url.startsWith('/') ? `${siteUrl}${url}` : null);
  const seoBrand = (text) => String(text || '').toLowerCase().replace(/(^|\s|-)(\p{L})/gu, (_m, sep, ch) => sep + ch.toUpperCase());
  const realColor = (color) => (color && !/^\d+$/.test(color) && color !== 'Padrão' ? String(color) : '');
  /* Valor do cadastro que diz algo ("n/a", "-", "0" e vazio ficam de fora) */
  const realValue = (value) => {
    const text = String(value ?? '').trim();
    return text && !/^(n\/?a|-+|0|nenhum|null|undefined)$/i.test(text) ? text : '';
  };
  const CATEGORY_LABEL = { 'oculos-de-sol': 'Óculos de sol', armacoes: 'Armação de grau', 'rayban-meta': 'Óculos Ray-Ban Meta' };

  /* Descrição para o Google: a do cadastro quando ela diz algo além do nome; senão montada com as características do produto */
  const seoDescriptionOf = (product) => {
    const own = String(product.seoDescription || product.description || '').replace(/\s+/g, ' ').trim();
    const name = String(product.name || '').trim();
    if (own && own.replace(/[\s-]+/g, ' ').toLowerCase().trim() !== `${name} ${product.brand || ''}`.toLowerCase().trim()
      && own.toLowerCase() !== name.toLowerCase() && own.length >= 60) return own;
    const details = [
      realValue(product.material) && `material ${realValue(product.material).toLowerCase()}`,
      realValue(product.shape) && `formato ${realValue(product.shape).toLowerCase()}`,
      realValue(realColor(product.colorName)) && `cor ${realColor(product.colorName).toLowerCase()}`,
      realValue(product.calibre) && `tamanho ${realValue(product.calibre)}`,
    ].filter(Boolean);
    const kind = product.category === 'oculos-de-sol' ? 'com proteção UV e' : 'para usar com suas lentes de grau, com';
    return `${name} original ${seoBrand(product.brand)} na Óticas Brasil, ${kind} garantia.${details.length ? ` ${details.join(', ').replace(/^./, (c) => c.toUpperCase())}.` : ''} Compre online com entrega para todo o Brasil ou retire em uma de nossas lojas.`;
  };

  const seoProduct = (product, summary, stock) => {
    const image = seoImage(product.image);
    const gallery = [image, ...(Array.isArray(product.gallery) ? product.gallery : []).map(seoImage)]
      .filter((url, index, list) => url && list.indexOf(url) === index).slice(0, 8);
    const regular = Number(product.originalPrice) > Number(product.price) ? Number(product.originalPrice) : null;
    return {
      id: product.id,
      path: productPath(product),
      name: product.name,
      brand: seoBrand(product.brand),
      category: product.category,
      categoryLabel: CATEGORY_LABEL[product.category] || '',
      price: Number(product.price) || 0,
      originalPrice: regular,
      priceValidUntil: product.flashOffer?.endsAt || null,
      image,
      images: gallery,
      description: seoDescriptionOf(product),
      seoTitle: product.seoTitle?.trim() || null,
      sku: String(product.sku || product.id),
      color: realColor(product.colorName),
      material: realValue(product.material),
      shape: realValue(product.shape),
      inStock: stock === undefined ? true : stock > 0,
      rating: summary?.average ?? null,
      reviewCount: summary?.count ?? 0,
    };
  };

  /* Catálogo de SEO montado uma vez a cada 60s: ler o estado inteiro da loja a cada página deixava a abertura do produto lenta.
     Preço igual ao da página (com oferta relâmpago): o Google reprova preço diferente do exibido */
  let seoCatalog = null;
  const loadSeoCatalog = () => {
    if (seoCatalog && Date.now() - seoCatalog.at < 60 * 1000) return seoCatalog.promise;
    const promise = Promise.all([activeProducts(), reviewSummaries(), getCatalogStock(), loadPromotions(pool), loadFlashSold(pool)])
      .then(([products, summaries, stock, promotions, sold]) => {
        const now = Date.now();
        return new Map(products.map((raw) => {
          const product = withFlashOffer(raw, promotions.flashOffers, sold, now);
          return [product.id, seoProduct(product, summaries.get(product.id), availableUnits(product, stock) ?? undefined)];
        }));
      });
    seoCatalog = { at: Date.now(), promise };
    promise.catch(() => { if (seoCatalog?.promise === promise) seoCatalog = null; });
    return promise;
  };

  app.get('/api/seo/products', async (_req, res, next) => {
    try {
      res.json({ products: [...(await loadSeoCatalog()).values()] });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/seo/products/:id', async (req, res, next) => {
    try {
      // Aceita o código ou o link com nome (o código numérico fica no fim)
      const catalog = await loadSeoCatalog();
      const product = catalog.get(req.params.id) || catalog.get(/-(\d+)$/.exec(req.params.id)?.[1] || '');
      if (!product) return jsonError(res, 404, 'Produto não encontrado.');
      res.json({ product });
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Feed do Google Shopping (Merchant Center) ---------- */

  const GOOGLE_CATEGORY = {
    'oculos-de-sol': 'Apparel & Accessories > Clothing Accessories > Sunglasses',
    armacoes: 'Health & Beauty > Personal Care > Vision Care > Eyeglasses',
    'rayban-meta': 'Electronics > Electronics Accessories > Wearable Technology',
  };
  const xml = (value) => escapeHtml(String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''));
  const absoluteUrl = (url) => (isWebImage(url) ? url : typeof url === 'string' && url.startsWith('/') ? `${siteUrl}${url}` : null);
  const priceText = (value) => `${Number(value).toFixed(2)} BRL`;
  const titleCase = (text) => String(text || '').toLowerCase().replace(/(^|\s|-)(\p{L})/gu, (_m, sep, ch) => sep + ch.toUpperCase());

  app.get('/google-shopping.xml', async (_req, res, next) => {
    try {
      const [products, stock, promotions, sold] = await Promise.all([activeProducts(), getCatalogStock(), loadPromotions(pool), loadFlashSold(pool)]);
      const now = Date.now();
      const items = products.map((raw) => {
        // Mesmo preço da página do produto (com oferta relâmpago, se houver): o Google reprova preço diferente
        const product = withFlashOffer(raw, promotions.flashOffers, sold, now);
        const image = absoluteUrl(product.image);
        if (!image || !(Number(product.price) > 0)) return '';
        const available = stock ? (stock.get(product.id)?.total || 0) > 0 : (Number(product.stock) || 0) > 0;
        const regular = Number(product.originalPrice) > Number(product.price) ? Number(product.originalPrice) : Number(product.price);
        const onSale = regular > Number(product.price);
        const gallery = (Array.isArray(product.gallery) ? product.gallery : []).map(absoluteUrl).filter((url) => url && url !== image).slice(0, 10);
        const description = seoDescriptionOf(product).slice(0, 5000);
        const saleEnd = product.flashOffer?.endsAt ? new Date(product.flashOffer.endsAt) : null;
        const saleStart = product.flashOffer?.startsAt ? new Date(product.flashOffer.startsAt) : new Date(now);
        return `
    <item>
      <g:id>${xml(product.id)}</g:id>
      <g:title>${xml(titleCase(product.seoTitle?.trim() || product.name).slice(0, 150))}</g:title>
      <g:description>${xml(description)}</g:description>
      <g:link>${xml(`${siteUrl}${productPath(product)}`)}</g:link>
      <g:image_link>${xml(image)}</g:image_link>${gallery.map((url) => `
      <g:additional_image_link>${xml(url)}</g:additional_image_link>`).join('')}
      <g:availability>${available ? 'in_stock' : 'out_of_stock'}</g:availability>
      <g:price>${priceText(regular)}</g:price>${onSale ? `
      <g:sale_price>${priceText(product.price)}</g:sale_price>${saleEnd ? `
      <g:sale_price_effective_date>${saleStart.toISOString()}/${saleEnd.toISOString()}</g:sale_price_effective_date>` : ''}` : ''}
      <g:condition>new</g:condition>
      <g:brand>${xml(titleCase(product.brand))}</g:brand>
      <g:mpn>${xml(product.sku || product.id)}</g:mpn>
      <g:identifier_exists>no</g:identifier_exists>${GOOGLE_CATEGORY[product.category] ? `
      <g:google_product_category>${xml(GOOGLE_CATEGORY[product.category])}</g:google_product_category>` : ''}
      <g:product_type>${xml([product.category === 'oculos-de-sol' ? 'Óculos de sol' : product.category === 'armacoes' ? 'Armações' : product.category, product.subcategory].filter(Boolean).join(' > '))}</g:product_type>${product.colorName && !/^\d+$/.test(product.colorName) && product.colorName !== 'Padrão' ? `
      <g:color>${xml(product.colorName)}</g:color>` : ''}
    </item>`;
      }).join('');
      res
        .type('application/xml; charset=utf-8')
        .set('Cache-Control', 'public, max-age=900')
        .send(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>Óticas Brasil</title>
    <link>${xml(siteUrl)}</link>
    <description>Óculos de sol e armações da Óticas Brasil</description>${items}
  </channel>
</rss>
`);
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Avise-me quando chegar ---------- */

  app.post('/api/store/stock-alerts', requireSameOrigin, async (req, res, next) => {
    try {
      if (!(await limitByIp(req, res, 'stock-alert-attempts', 15, 3600))) return;
      const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 254);
      const productId = String(req.body?.productId || '').slice(0, 120);
      // Celular com DDD (10 ou 11 dígitos, com ou sem o 55): o aviso também sai pelo WhatsApp
      const digits = String(req.body?.phone || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
      const phone = digits.length === 10 || digits.length === 11 ? `55${digits}` : null;
      const name = String(req.body?.name || '').trim().slice(0, 120) || null;
      if (email && !EMAIL.test(email)) return jsonError(res, 400, 'Informe um e-mail válido.');
      if (req.body?.phone && !phone) return jsonError(res, 400, 'Informe o celular com DDD.');
      if (!email && !phone) return jsonError(res, 400, 'Informe seu WhatsApp ou e-mail.');
      const product = (await activeProducts()).find((item) => item.id === productId);
      if (!product) return jsonError(res, 404, 'Produto não encontrado.');
      if (email) {
        await pool.query(
          `INSERT INTO stock_alerts (email, product_id, phone, name) VALUES ($1, $2, $3, $4)
           ON CONFLICT (LOWER(email), product_id) WHERE notified_at IS NULL
           DO UPDATE SET phone = COALESCE(EXCLUDED.phone, stock_alerts.phone), name = COALESCE(EXCLUDED.name, stock_alerts.name)`,
          [email, productId, phone, name],
        );
      } else {
        await pool.query(
          `INSERT INTO stock_alerts (product_id, phone, name) VALUES ($1, $2, $3)
           ON CONFLICT (phone, product_id) WHERE notified_at IS NULL AND phone IS NOT NULL AND email IS NULL DO NOTHING`,
          [productId, phone, name],
        );
      }
      res.status(201).json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Avaliações ---------- */

  app.get('/api/store/products/:id/reviews', async (req, res, next) => {
    try {
      const productId = String(req.params.id).slice(0, 120);
      const [{ rows }, { rows: summaryRows }] = await Promise.all([
        pool.query(
          `SELECT r.id, r.rating, r.comment, r.created_at, (r.photo IS NOT NULL) AS has_photo, c.name
           FROM product_reviews r JOIN customers c ON c.id = r.customer_id
           WHERE r.product_id = $1 AND r.status = 'approved'
           ORDER BY r.created_at DESC LIMIT 50`,
          [productId],
        ),
        pool.query(
          `SELECT ROUND(AVG(rating)::numeric, 1)::float AS average, COUNT(*)::int AS count
           FROM product_reviews WHERE product_id = $1 AND status = 'approved'`,
          [productId],
        ),
      ]);
      res.json({
        summary: { average: summaryRows[0]?.average || 0, count: summaryRows[0]?.count || 0 },
        reviews: rows.map((row) => ({
          id: row.id,
          rating: row.rating,
          comment: row.comment,
          author: publicName(row.name),
          createdAt: row.created_at,
          photoUrl: row.has_photo ? `/api/store/reviews/${row.id}/photo` : null,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/store/reviews/:id/photo', async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) return jsonError(res, 404, 'Foto não encontrada.');
      const { rows } = await pool.query(
        `SELECT photo FROM product_reviews WHERE id = $1 AND status = 'approved' AND photo IS NOT NULL`,
        [req.params.id],
      );
      const match = rows[0]?.photo?.match(/^data:(image\/[a-z]+);base64,(.+)$/i);
      if (!match) return jsonError(res, 404, 'Foto não encontrada.');
      res.setHeader('Content-Type', match[1]);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(Buffer.from(match[2], 'base64'));
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/reviews/mine', requireCustomer, async (req, res, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT product_id, rating, status FROM product_reviews WHERE customer_id = $1`,
        [req.session.id],
      );
      res.json({ reviews: rows.map((row) => ({ productId: row.product_id, rating: row.rating, status: row.status })) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/reviews', requireSameOrigin, requireOrderAccess, async (req, res, next) => {
    try {
      const productId = String(req.body?.productId || '').slice(0, 120);
      const orderId = String(req.body?.orderId || '');
      const rating = Number(req.body?.rating);
      const comment = String(req.body?.comment || '').trim().slice(0, 1500);
      const photo = req.body?.photo ? String(req.body.photo) : null;
      if (!UUID.test(orderId) || !productId) return jsonError(res, 400, 'Pedido ou produto inválido.');
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) return jsonError(res, 400, 'Escolha de 1 a 5 estrelas.');
      if (photo && (photo.length > MAX_PHOTO_LENGTH || !PHOTO.test(photo))) {
        return jsonError(res, 400, 'A foto deve ser JPG, PNG ou WebP de até 1 MB.');
      }
      const { rows: orderRows } = await pool.query(
        `SELECT o.status FROM orders o
         JOIN order_items i ON i.order_id = o.id
         WHERE o.id = $1 AND o.customer_id = $2 AND i.product_id = $3
         LIMIT 1`,
        [orderId, req.session.id, productId],
      );
      if (!orderRows[0]) return jsonError(res, 404, 'Este produto não está nos seus pedidos.');
      if (!REVIEWABLE_STATUSES.includes(orderRows[0].status)) {
        return jsonError(res, 400, 'Você poderá avaliar assim que o pedido for enviado ou retirado.');
      }
      await pool.query(
        `INSERT INTO product_reviews (product_id, customer_id, order_id, rating, comment, photo)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (customer_id, product_id) DO UPDATE
           SET order_id = EXCLUDED.order_id, rating = EXCLUDED.rating, comment = EXCLUDED.comment,
               photo = EXCLUDED.photo, status = 'pending', updated_at = NOW()`,
        [productId, req.session.id, orderId, rating, comment, photo],
      );
      res.status(201).json({ ok: true, status: 'pending' });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/admin/reviews', requireAdmin('catalog'), async (req, res, next) => {
    try {
      const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
      const { rows } = await pool.query(
        `SELECT r.id, r.product_id, r.rating, r.comment, r.photo, r.status, r.created_at,
                c.name AS customer_name, c.email AS customer_email
         FROM product_reviews r JOIN customers c ON c.id = r.customer_id
         WHERE r.status = $1
         ORDER BY r.created_at DESC LIMIT 200`,
        [status],
      );
      const names = new Map(currentProducts(await loadStoreState()).map((product) => [product.id, product.name]));
      res.json({
        reviews: rows.map((row) => ({
          id: row.id,
          productId: row.product_id,
          productName: names.get(row.product_id) || row.product_id,
          rating: row.rating,
          comment: row.comment,
          photo: row.photo,
          status: row.status,
          createdAt: row.created_at,
          customerName: row.customer_name,
          customerEmail: row.customer_email,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/admin/reviews/:id', requireSameOrigin, requireAdmin('catalog'), async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) return jsonError(res, 400, 'Avaliação inválida.');
      const status = req.body?.status;
      if (!['approved', 'rejected', 'pending'].includes(status)) return jsonError(res, 400, 'Situação inválida.');
      const { rows } = await pool.query(
        `UPDATE product_reviews SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING id, status`,
        [status, req.params.id],
      );
      if (!rows[0]) return jsonError(res, 404, 'Avaliação não encontrada.');
      await pool.query(
        `INSERT INTO audit_log (actor_id, actor_name, action, entity, entity_id, details)
         VALUES ($1, $2, $3, 'review', $4, $5::jsonb)`,
        [req.admin.id, req.admin.name, `review.${status}`, rows[0].id, JSON.stringify({ status })],
      );
      res.json({ review: rows[0] });
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Rotinas em segundo plano ---------- */

  const productLookup = async () => new Map(currentProducts(await loadStoreState()).map((product) => [product.id, product]));

  /* Carrinho parado há mais de 3 horas (até 3 dias), sem pedido depois dele: um lembrete a cada 7 dias */
  const remindAbandonedCarts = async () => {
    const { rows } = await pool.query(
      `SELECT DISTINCT ON (cu.email) c.customer_id, c.items, c.updated_at, c.recovery_token, cu.name, cu.email, cu.guest
       FROM carts c JOIN customers cu ON cu.id = c.customer_id
       WHERE jsonb_array_length(c.items) > 0
         AND c.updated_at < NOW() - INTERVAL '3 hours'
         AND c.updated_at > NOW() - INTERVAL '3 days'
         AND (c.reminder_sent_at IS NULL OR c.reminder_sent_at < NOW() - INTERVAL '7 days')
         AND cu.blocked = FALSE
         AND NOT EXISTS (
           -- Comprou depois, com ou sem conta: mesmo cliente, e-mail ou CPF
           SELECT 1 FROM orders o JOIN customers b ON b.id = o.customer_id
            WHERE (b.id = cu.id OR b.email = cu.email OR (cu.cpf <> '' AND b.cpf = cu.cpf))
              AND o.created_at > c.updated_at - INTERVAL '10 minutes'
         )
         -- No máximo um lembrete por semana para o mesmo e-mail
         AND NOT EXISTS (
           SELECT 1 FROM carts sent JOIN customers s ON s.id = sent.customer_id
            WHERE s.email = cu.email AND sent.reminder_sent_at > NOW() - INTERVAL '7 days'
         )
       ORDER BY cu.email, c.updated_at DESC
       LIMIT 50`,
    );
    if (!rows.length) return;
    const products = await productLookup();
    for (const cart of rows) {
      const items = (Array.isArray(cart.items) ? cart.items : [])
        .map((item) => ({ item, product: products.get(item.productId) }))
        .filter(({ product }) => product?.active === true)
        .map(({ item, product }) => ({ name: product.name, image: product.image, price: Number(product.price) * item.quantity, quantity: item.quantity }));
      // Marca antes de enviar: se o envio falhar, não insiste em loop a cada rodada
      const { rowCount } = await pool.query(
        `UPDATE carts SET reminder_sent_at = NOW()
         -- O banco guarda microssegundos e o JavaScript só milissegundos: comparar direto nunca batia
         WHERE customer_id = $1 AND date_trunc('milliseconds', updated_at) = $2`,
        [cart.customer_id, cart.updated_at],
      );
      if (!rowCount || !items.length) continue;
      const firstName = String(cart.name || '').split(' ')[0] || 'Olá';
      const total = items.reduce((sum, item) => sum + item.price, 0);
      const perks = [
        ['local_shipping', 'Frete calculado na hora', 'ou retire grátis em uma das nossas lojas'],
        ['lock', 'Pagamento seguro', 'Pix, boleto ou cartão de crédito'],
        ['autorenew', 'Troca fácil', 'em até 30 dias pelo próprio site'],
      ];
      await sendEmail(
        cart.email,
        `${firstName}, seus óculos ainda estão na sacola`,
        emailLayout({
          badge: 'Sua sacola',
          preheader: 'Guardamos os itens que você escolheu. Finalize em poucos cliques.',
          title: `${escapeHtml(firstName)}, você esqueceu algo na sacola`,
          intro: 'Guardamos tudo do jeitinho que você deixou. Finalize quando quiser, mas fique de olho: o estoque é limitado.',
          body: `${itemsTable(items)}${totalsTable([{ label: 'Total dos produtos', value: money(total), strong: true }])}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;background:#f5f7fb;border-radius:14px;"><tr>${perks.map(([, title, text]) => `<td valign="top" width="33%" style="padding:16px 14px;font:400 12px/1.45 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#4a5671;"><strong style="display:block;margin-bottom:3px;color:#0b1736;font-size:13px;">${title}</strong>${text}</td>`).join('')}</tr></table>`,
          cta: { label: 'Finalizar minha compra', url: cart.guest && cart.recovery_token ? `${siteUrl}/checkout#sacola=${cart.recovery_token}` : `${siteUrl}/checkout` },
          footnote: 'Você recebeu este lembrete porque deixou itens na sacola da loja online da Óticas Brasil. Enviamos no máximo um lembrete por semana.',
        }),
      ).catch((error) => console.error('[carrinho-abandonado] Falha ao enviar:', error.message));
    }
  };

  /* Produto voltou ao estoque (soma de todas as lojas no ERP): avisa quem pediu */
  const notifyBackInStock = async () => {
    const { rows } = await pool.query(
      `SELECT id, email, phone, name, product_id FROM stock_alerts WHERE notified_at IS NULL ORDER BY created_at LIMIT 500`,
    );
    if (!rows.length) return;
    const stock = await getCatalogStock();
    if (!stock) return;
    const products = await productLookup();
    for (const alert of rows) {
      const product = products.get(alert.product_id);
      const available = stock.get(alert.product_id)?.total || 0;
      if (!product || product.active !== true || available <= 0) continue;
      const { rowCount } = await pool.query(
        'UPDATE stock_alerts SET notified_at = NOW() WHERE id = $1 AND notified_at IS NULL',
        [alert.id],
      );
      if (!rowCount) continue;
      // WhatsApp pelo CRM (modelo aprovado na Meta); falha no envio não segura o e-mail
      if (alert.phone) {
        await enqueueIntegrationEvent(pool, 'stock.back_in', {
          alertId: alert.id,
          name: alert.name || '',
          phone: alert.phone,
          product: { id: product.id, name: product.name, url: `${siteUrl}${productPath(product)}` },
        }).catch((error) => console.error('[avise-me] Falha ao agendar o WhatsApp:', error.message));
      }
      if (!alert.email) continue;
      await sendEmail(
        alert.email,
        `Chegou: ${product.name}`,
        emailLayout({
          badge: 'Chegou',
          preheader: `${product.name} está disponível de novo.`,
          title: 'O produto que você queria chegou!',
          intro: `Boa notícia: <strong>${escapeHtml(product.name)}</strong> está disponível de novo. Corre, porque as unidades costumam acabar rápido.`,
          body: itemsTable([{ name: product.name, image: product.image, price: Number(product.price), quantity: 1 }]),
          cta: { label: 'Ver produto', url: `${siteUrl}/produto/${encodeURIComponent(product.id)}` },
          footnote: 'Você recebeu este e-mail porque pediu para ser avisado quando este produto chegasse. Este é um aviso único.',
        }),
      ).catch((error) => console.error('[avise-me] Falha ao enviar:', error.message));
    }
  };

  /* Pedido enviado, pronto para retirada ou concluído: avisa o cliente uma vez por mudança */
  const notifyOrderStatus = async () => {
    const { rows } = await pool.query(
      `SELECT o.id, o.status, o.payment_method, o.delivery_method, o.tracking_code, o.address, o.access_token, c.name, c.email,
              o.subtotal::float AS subtotal, o.discount::float AS discount, o.total::float AS total,
              o.shipping_cost::float AS shipping_cost, o.protection_cost::float AS protection_cost, o.protection_months, o.free_shipping, o.installments, o.shipping_days, o.checked_at,
              COALESCE(json_agg(json_build_object(
                'name', i.product_snapshot->>'name',
                'image', i.product_snapshot->>'image',
                'quantity', i.quantity,
                'price', i.unit_price * i.quantity
              )) FILTER (WHERE i.id IS NOT NULL), '[]'::json) AS items
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       LEFT JOIN order_items i ON i.order_id = o.id
       WHERE (o.status IN ('payment_confirmed', 'processing', 'shipped', 'completed', 'canceled')
              OR (o.status = 'awaiting_payment' AND o.payment_status = 'pending'))
         AND o.notified_status IS DISTINCT FROM o.status
         AND o.created_at > NOW() - INTERVAL '60 days'
       GROUP BY o.id, c.name, c.email
       LIMIT 50`,
    );
    for (const order of rows) {
      const { rowCount } = await pool.query(
        'UPDATE orders SET notified_status = $1 WHERE id = $2 AND notified_status IS DISTINCT FROM $1',
        [order.status, order.id],
      );
      if (!rowCount) continue;
      const shortId = order.id.slice(0, 8).toUpperCase();
      const firstName = escapeHtml(String(order.name || '').split(' ')[0] || 'Olá');
      const pickup = order.delivery_method === 'boutique';
      const store = order.address?.pickupStore;
      const orderUrl = orderLink(siteUrl, order.id, order.access_token);
      // Compra sem cadastro: o botão do e-mail abre o pedido sem senha
      const where = order.access_token ? 'no botão abaixo, sem precisar de senha' : 'em Minhas compras';
      const steps = ['Pedido', 'Pagamento', 'Preparação', pickup ? 'Pronto' : 'Enviado', pickup ? 'Retirado' : 'Entregue'];
      const stepOf = { awaiting_payment: 0, payment_confirmed: 1, processing: 2, shipped: 3, completed: 4 };
      const paymentLabel = order.payment_method === 'pix' ? 'Pix' : order.payment_method === 'boleto' ? 'Boleto' : order.payment_method === 'card'
        ? `Cartão de crédito${Number(order.installments) > 1 ? ` em ${order.installments}x` : ''}` : escapeHtml(order.payment_method || '');
      const address = order.address || {};
      const deliveryHtml = pickup
        ? `<strong>Retirada na loja</strong><br>${escapeHtml(store?.label || 'Loja escolhida na compra')}${store?.address ? `<br><span style="color:#8a93a8;">${escapeHtml(store.address)}</span>` : ''}`
        : `<strong>${escapeHtml([address.street, address.number].filter(Boolean).join(', '))}</strong>${address.complement ? ` · ${escapeHtml(address.complement)}` : ''}<br>${escapeHtml([address.neighborhood, address.city && `${address.city}${address.state ? ` - ${address.state}` : ''}`].filter(Boolean).join(', '))}${address.cep ? `<br><span style="color:#8a93a8;">CEP ${escapeHtml(address.cep)}</span>` : ''}`;
      const shippingValue = pickup ? 'Retirada grátis' : order.free_shipping || !(order.shipping_cost > 0) ? 'Grátis' : money(order.shipping_cost);
      const totals = totalsTable([
        { label: 'Produtos', value: money(order.subtotal) },
        ...(order.discount > 0 ? [{ label: 'Descontos', value: `- ${money(order.discount)}`, accent: true }] : []),
        { label: pickup ? 'Retirada' : 'Frete', value: shippingValue, accent: shippingValue.includes('rátis') },
        ...(order.protection_cost > 0 ? [{ label: `Proteção contra quebra (${order.protection_months} meses)`, value: money(order.protection_cost) }] : []),
        { label: 'Total', value: money(order.total), strong: true },
      ]);
      const details = `${itemsTable(order.items || [])}${totals}${infoBlock(pickup ? 'Retirada' : 'Entrega', deliveryHtml)}${infoBlock('Pagamento', paymentLabel)}`;
      let message;
      if (order.status === 'awaiting_payment') {
        message = {
          subject: `Recebemos seu pedido #${shortId}`,
          badge: `Pedido #${shortId}`,
          preheader: 'Seu pedido está reservado. Falta só o pagamento.',
          title: `${firstName}, recebemos seu pedido!`,
          intro: `Seus produtos estão reservados e aguardando o pagamento${order.payment_method === 'pix' ? ' via <strong>Pix</strong>' : order.payment_method === 'boleto' ? ' do <strong>boleto</strong>' : ''}. O QR Code ou o boleto ficam disponíveis ${where}.`,
          cta: { label: 'Ver pagamento', url: orderUrl },
          progress: { steps, current: 0 },
          body: details,
        };
      } else if (order.status === 'payment_confirmed') {
        message = {
          subject: `Pagamento aprovado - pedido #${shortId}`,
          badge: 'Pagamento aprovado',
          preheader: 'Tudo certo com o pagamento. Já estamos preparando seu pedido.',
          title: `Oba, ${firstName}! Pagamento aprovado`,
          intro: `O pagamento do pedido <strong>#${shortId}</strong> foi confirmado. Agora é com a gente: já começamos a preparar tudo.`,
          cta: { label: 'Acompanhar pedido', url: orderUrl },
          progress: { steps, current: 1 },
          body: details,
        };
      } else if (order.status === 'processing' && order.checked_at) {
        message = {
          subject: `Pedido #${shortId} conferido e embalado`,
          badge: 'Pedido conferido',
          preheader: pickup ? 'Conferimos cada item. Logo fica pronto para retirada.' : 'Conferimos cada item. Agora é só aguardar a coleta dos Correios.',
          title: `${firstName}, seu pedido foi conferido!`,
          intro: pickup
            ? `Conferimos item por item do pedido <strong>#${shortId}</strong> e ele já está embalado. Avisamos assim que estiver pronto para retirada.`
            : `Conferimos item por item do pedido <strong>#${shortId}</strong> e ele já está embalado, aguardando a coleta dos Correios. Avisamos assim que sair para entrega.`,
          cta: { label: 'Acompanhar pedido', url: orderUrl },
          progress: { steps, current: 2 },
          body: details,
        };
      } else if (order.status === 'processing') {
        message = {
          subject: `Pedido #${shortId} em preparação`,
          badge: `Pedido #${shortId}`,
          preheader: pickup ? 'Estamos separando seu pedido para a retirada.' : 'Estamos separando e embalando seu pedido.',
          title: `${firstName}, seu pedido está em preparação`,
          intro: `Nossa equipe está separando e conferindo cada item. Avisamos assim que ele ${pickup ? 'estiver pronto para retirada' : 'for enviado'}.`,
          cta: { label: 'Acompanhar pedido', url: orderUrl },
          progress: { steps, current: 2 },
          body: details,
        };
      } else if (order.status === 'canceled') {
        message = {
          subject: `Pedido #${shortId} cancelado`,
          badge: 'Pedido cancelado',
          preheader: `O pedido #${shortId} foi cancelado.`,
          title: `${firstName}, seu pedido foi cancelado`,
          intro: `O pedido <strong>#${shortId}</strong> foi cancelado. Se o pagamento já tinha sido feito, o estorno sai pela mesma forma de pagamento. Qualquer dúvida, é só falar com a gente.`,
          cta: { label: order.access_token ? 'Ver pedido' : 'Ver meus pedidos', url: orderUrl },
          body: `${itemsTable(order.items || [])}${totals}`,
        };
      } else if (order.status === 'shipped' && pickup) {
        message = {
          subject: `Pedido #${shortId} pronto para retirada`,
          badge: 'Pronto para retirar',
          preheader: `Seu pedido já está esperando por você${store?.label ? ` na ${store.label}` : ''}.`,
          title: `${firstName}, seu pedido está pronto!`,
          intro: `Já pode passar para buscar${store?.label ? ` na <strong>${escapeHtml(store.label)}</strong>` : ' na loja escolhida'}. Leve um documento com foto e o número do pedido <strong>#${shortId}</strong>.`,
          cta: { label: 'Ver detalhes da retirada', url: orderUrl },
          progress: { steps, current: 3 },
          body: details,
        };
      } else if (order.status === 'shipped') {
        message = {
          subject: `Pedido #${shortId} enviado`,
          badge: 'A caminho',
          preheader: order.tracking_code ? `Código de rastreio: ${order.tracking_code}` : 'Seu pedido saiu para entrega.',
          title: `${firstName}, seu pedido está a caminho!`,
          intro: `O pedido <strong>#${shortId}</strong> saiu para entrega${order.shipping_days ? ` e deve chegar em até <strong>${order.shipping_days} ${order.shipping_days === 1 ? 'dia útil' : 'dias úteis'}</strong>` : ''}.`,
          cta: { label: 'Rastrear entrega', url: orderUrl },
          progress: { steps, current: 3 },
          body: `${order.tracking_code ? infoBlock('Código de rastreio', `<span style="font-size:18px;font-weight:800;letter-spacing:1.5px;">${escapeHtml(order.tracking_code)}</span>`) : ''}${details}`,
        };
      } else {
        message = {
          subject: `Como ficaram seus óculos? Pedido #${shortId}`,
          badge: 'Pedido concluído',
          preheader: 'Conta pra gente o que achou. Leva menos de um minuto.',
          title: `${firstName}, conta pra gente o que achou`,
          intro: `Seu pedido <strong>#${shortId}</strong> foi concluído. Sua avaliação, com foto se quiser, ajuda outros clientes a escolher o óculos certo.`,
          cta: { label: 'Avaliar meus produtos', url: orderUrl },
          progress: { steps, current: 4 },
          body: itemsTable(order.items || []),
          secondary: `Precisa trocar ou devolver? Você pode pedir ${where} em até 30 dias.`,
        };
      }
      await sendEmail(
        order.email,
        message.subject,
        emailLayout(message),
      ).catch((error) => console.error('[pedido] Falha ao enviar aviso:', error.message));
    }
  };

  const runWorkers = async () => {
    // Uma rodada por vez, mesmo com mais de uma instância da aplicação
    const locked = await redis.set('engagement:worker-lock', String(Date.now()), { condition: 'NX', expiration: { type: 'EX', value: 540 } }).catch(() => null);
    if (!locked) return;
    for (const [name, task] of [
      ['avise-me', notifyBackInStock],
      ['carrinho-abandonado', remindAbandonedCarts],
    ]) {
      try {
        await task();
      } catch (error) {
        console.error(`[engajamento:${name}] Falha na rotina:`, error.message);
      }
    }
  };

  /* Avisos de pedido saem em até 1 minuto (rodada curta e separada dos lembretes) */
  const runOrderNotifications = async () => {
    const locked = await redis.set('engagement:order-notify-lock', String(Date.now()), { condition: 'NX', expiration: { type: 'EX', value: 50 } }).catch(() => null);
    if (!locked) return;
    await notifyOrderStatus().catch((error) => console.error('[engajamento:pedido] Falha na rotina:', error.message));
  };

  return {
    sendEmail,
    emailLayout,
    infoBlock,
    totalsTable,
    itemsTable,
    escapeHtml,
    limitByIp,
    publicName,
    start: () => {
      setTimeout(() => void runWorkers(), 60 * 1000);
      setInterval(() => void runWorkers(), WORKER_INTERVAL_MS);
      setInterval(() => void runOrderNotifications(), 60 * 1000);
    },
  };
};
