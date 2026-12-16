/* Acessos do site: visitas, páginas, cliques e exibições dos produtos, e o relatório do painel.
   Tudo anônimo: só o código aleatório do navegador, sem IP, nome ou conta. */

const VISITOR = /^[a-z0-9-]{16,64}$/i;
const PRODUCT = /^[\w.-]{1,80}$/;
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|facebookexternalhit|preview|monitor|curl|wget|python/i;
const KINDS = ['page', 'click', 'cart', 'order'];
const DAY = 86_400_000;
/* Brasília não tem horário de verão: a diferença para o UTC é fixa */
const BRT = 3 * 3_600_000;
const RETENTION_DAYS = 180;
const MAX_CUSTOM_DAYS = 93;
const PAID = `o.status IN ('payment_confirmed', 'processing', 'shipped', 'completed') AND COALESCE(o.payment_status, '') <> 'refunded'`;

const short = (value, max) => String(value || '').trim().toLowerCase().slice(0, max);

/* De onde a visita veio: anúncio, campanha (utm), site de origem ou aplicativo que abriu o link */
export const visitSource = ({ ref, utm, ad } = {}, userAgent = '', ownHost = '') => {
  const host = short(ref, 120).replace(/^(www|m|l|lm|web|out)\./, '');
  const campaign = short(utm, 60).replace(/[^\p{L}\p{N} ._-]/gu, '');
  const text = `${campaign} ${host}`;
  if (ad === 'google') return 'Google Ads';
  if (/instagram|^ig\b/.test(text) || /instagram/i.test(userAgent)) return 'Instagram';
  if (/facebook|^fb\b|\bmeta\b/.test(text) || ad === 'meta' || /FBAN|FBAV/.test(userAgent)) return 'Facebook';
  if (/whatsapp|wa\.me/.test(text)) return 'WhatsApp';
  if (campaign) return `Campanha: ${campaign}`;
  if (!host || host === ownHost.replace(/^www\./, '').split(':')[0] || host.endsWith('oticasbrasil.com.br')) return 'Direto';
  if (/(^|\.)google\./.test(host)) return 'Google';
  if (/(^|\.)bing\.com$/.test(host)) return 'Bing';
  if (/tiktok/.test(host)) return 'TikTok';
  if (/youtube|youtu\.be/.test(host)) return 'YouTube';
  return host;
};

const deviceOf = (userAgent) => (/ipad|tablet|android(?!.*mobile)/i.test(userAgent) ? 'tablet' : /mobi|iphone|android/i.test(userAgent) ? 'mobile' : 'desktop');

/* Página sem dados pessoais: o código do pedido nunca é guardado */
const cleanPath = (value) => {
  const path = String(value || '').split(/[?#]/)[0].slice(0, 80);
  if (!/^\/[\w\-/.]*$/.test(path)) return null;
  return path.startsWith('/pedido/') ? '/pedido' : path;
};

const dayStart = (time) => Math.floor((time - BRT) / DAY) * DAY + BRT;
const parseDay = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? Date.parse(`${value}T03:00:00Z`) : NaN);
const dayKey = (time) => new Date(time - BRT).toISOString().slice(0, 10);

/* Período escolhido e o anterior equivalente, os dois cortados na mesma altura (hoje até agora x ontem até esta hora) */
export const reportRange = (query, now = Date.now()) => {
  const today = dayStart(now);
  let from = today;
  let end = today + DAY;
  let previous = null;
  const period = ['week', 'month', '30d', 'custom'].includes(query.period) ? query.period : 'today';
  if (period === 'week') from = today - ((new Date(today - BRT).getUTCDay() + 6) % 7) * DAY;
  if (period === '30d') from = today - 29 * DAY;
  if (period === 'month') {
    const local = new Date(today - BRT);
    from = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) + BRT;
    previous = Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 1, 1) + BRT;
  }
  if (period === 'custom') {
    from = parseDay(query.from);
    end = parseDay(query.to) + DAY;
    if (!Number.isFinite(from) || !Number.isFinite(end) || end <= from || from > now || end - from > MAX_CUSTOM_DAYS * DAY) return null;
    end = Math.min(end, today + DAY);
  }
  const to = Math.min(end, now);
  previous ??= period === 'week' ? from - 7 * DAY : from - (end - from);
  const bucket = end - from <= DAY ? 3_600_000 : DAY;
  return { period, from, to, end, bucket, prevFrom: previous, prevTo: Math.min(previous + (to - from), from) };
};

export const registerAnalytics = (app, deps) => {
  const { pool, jsonError, requireSameOrigin, requireAdmin, loadStoreState, currentProducts, limitByIp } = deps;

  /* ---------- Registro (loja) ---------- */

  app.post('/api/store/events', requireSameOrigin, async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const visitorId = String(body.visitorId || '');
      const sessionId = String(body.sessionId || '');
      const userAgent = String(req.get('user-agent') || '');
      if (!VISITOR.test(visitorId) || !VISITOR.test(sessionId) || !userAgent || BOT.test(userAgent)) return res.status(204).end();
      // Limite alto: uma loja ou operadora inteira pode sair pelo mesmo endereço
      if (!(await limitByIp(req, res, 'site-events', 3000, 3600))) return;

      const events = (Array.isArray(body.events) ? body.events : []).slice(0, 60).flatMap((event) => {
        const kind = KINDS.includes(event?.kind) ? event.kind : null;
        const productId = PRODUCT.test(String(event?.productId ?? '')) ? String(event.productId) : null;
        const path = kind === 'page' ? cleanPath(event.path) : null;
        if (!kind || (kind === 'page' && !path) || (['click', 'cart'].includes(kind) && !productId)) return [];
        return [{ kind, path, productId }];
      });
      const seen = [...new Set((Array.isArray(body.impressions) ? body.impressions : []).map(String).filter((id) => PRODUCT.test(id)))].slice(0, 200);
      const pages = events.filter((event) => event.kind === 'page').length;

      const { rowCount } = await pool.query(
        `INSERT INTO site_sessions (session_id, visitor_id, source, device, pages) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (session_id) DO UPDATE SET last_seen_at = NOW(), pages = site_sessions.pages + EXCLUDED.pages
         WHERE site_sessions.visitor_id = EXCLUDED.visitor_id`,
        [sessionId, visitorId, visitSource(body.source || {}, userAgent, String(req.get('host') || '')), deviceOf(userAgent), pages],
      );
      if (rowCount && events.length) {
        await pool.query(
          `INSERT INTO site_events (session_id, visitor_id, kind, path, product_id)
           SELECT $1, $2, * FROM UNNEST($3::text[], $4::text[], $5::text[])`,
          [sessionId, visitorId, events.map((e) => e.kind), events.map((e) => e.path), events.map((e) => e.productId)],
        );
      }
      if (rowCount && seen.length) {
        await pool.query(
          `INSERT INTO product_impressions (day, product_id, total)
           SELECT (NOW() AT TIME ZONE 'America/Sao_Paulo')::date, id, 1 FROM UNNEST($1::text[]) AS id ORDER BY id
           ON CONFLICT (day, product_id) DO UPDATE SET total = product_impressions.total + 1`,
          [seen],
        );
      }
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Relatório (painel) ---------- */

  const totalsOf = async (from, to) => {
    const range = [new Date(from), new Date(to)];
    const [sessions, events, orders, impressions] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS visits, COUNT(DISTINCT visitor_id)::int AS visitors,
                COUNT(*) FILTER (WHERE pages <= 1)::int AS single_page,
                COALESCE(AVG(EXTRACT(EPOCH FROM last_seen_at - started_at)), 0)::float AS seconds
         FROM site_sessions WHERE started_at >= $1 AND started_at < $2`,
        range,
      ),
      pool.query(
        `SELECT COUNT(*) FILTER (WHERE kind = 'page')::int AS pages, COUNT(*) FILTER (WHERE kind = 'click')::int AS clicks,
                COUNT(*) FILTER (WHERE kind = 'cart')::int AS carts
         FROM site_events WHERE created_at >= $1 AND created_at < $2`,
        range,
      ),
      pool.query(
        `SELECT COUNT(*)::int AS orders, COALESCE(SUM(o.total), 0)::float AS revenue
         FROM orders o WHERE ${PAID} AND o.created_at >= $1 AND o.created_at < $2`,
        range,
      ),
      pool.query(
        'SELECT COALESCE(SUM(total), 0)::int AS total FROM product_impressions WHERE day BETWEEN $1::date AND $2::date',
        [dayKey(from), dayKey(to - 1)],
      ),
    ]);
    const s = sessions.rows[0];
    return {
      visits: s.visits,
      visitors: s.visitors,
      singlePage: s.single_page,
      seconds: s.seconds,
      ...events.rows[0],
      impressions: impressions.rows[0].total,
      ...orders.rows[0],
    };
  };

  const seriesOf = async (from, to, bucket) => {
    const params = [new Date(from), new Date(to), bucket / 1000];
    const index = (column) => `FLOOR(EXTRACT(EPOCH FROM ${column} - $1::timestamptz) / $3::int)::int`;
    const [visits, pages] = await Promise.all([
      pool.query(`SELECT ${index('started_at')} AS i, COUNT(DISTINCT visitor_id)::int AS total FROM site_sessions WHERE started_at >= $1 AND started_at < $2 GROUP BY 1`, params),
      pool.query(`SELECT ${index('created_at')} AS i, COUNT(*)::int AS total FROM site_events WHERE kind = 'page' AND created_at >= $1 AND created_at < $2 GROUP BY 1`, params),
    ]);
    return { visitors: new Map(visits.rows.map((row) => [row.i, row.total])), pages: new Map(pages.rows.map((row) => [row.i, row.total])) };
  };

  app.get('/api/admin/reports/insights', requireAdmin('catalog'), async (req, res, next) => {
    try {
      const range = reportRange(req.query);
      if (!range) return jsonError(res, 400, `Escolha um período válido, de até ${MAX_CUSTOM_DAYS} dias.`);
      const { period, from, to, end, bucket, prevFrom, prevTo } = range;
      const between = [new Date(from), new Date(to)];
      const { rows: [{ since }] } = await pool.query('SELECT MIN(started_at) AS since FROM site_sessions');
      const started = since ? new Date(since).getTime() : Infinity;
      // Só compara quando o período anterior inteiro já era medido
      const comparable = started <= prevFrom;

      const [totals, previous, series, prevSeries, online, funnel, sources, devices, pages, feed, productEvents, viewed, sales, impressions, measuredOrders, searches, misses, searchTotals, state] = await Promise.all([
        totalsOf(from, to),
        comparable ? totalsOf(prevFrom, prevTo) : null,
        seriesOf(from, to, bucket),
        comparable ? seriesOf(prevFrom, prevTo, bucket) : null,
        pool.query(`SELECT COUNT(DISTINCT visitor_id)::int AS total FROM site_sessions WHERE last_seen_at > NOW() - INTERVAL '2 minutes'`),
        pool.query(
          `SELECT COUNT(*) FILTER (WHERE product)::int AS product, COUNT(*) FILTER (WHERE cart)::int AS cart,
                  COUNT(*) FILTER (WHERE checkout)::int AS checkout, COUNT(*) FILTER (WHERE ordered)::int AS ordered
           FROM (
             SELECT BOOL_OR(e.kind = 'page' AND e.product_id IS NOT NULL) AS product, BOOL_OR(e.kind = 'cart') AS cart,
                    BOOL_OR(e.path = '/checkout') AS checkout, BOOL_OR(e.kind = 'order') AS ordered
             FROM site_sessions s JOIN site_events e ON e.session_id = s.session_id
             WHERE s.started_at >= $1 AND s.started_at < $2 GROUP BY s.session_id
           ) steps`,
          between,
        ),
        pool.query(
          `SELECT s.source, COUNT(*)::int AS visits, COUNT(*) FILTER (WHERE e.cart)::int AS carts, COUNT(*) FILTER (WHERE e.ordered)::int AS orders
           FROM site_sessions s
           LEFT JOIN LATERAL (
             SELECT BOOL_OR(kind = 'cart') AS cart, BOOL_OR(kind = 'order') AS ordered FROM site_events WHERE session_id = s.session_id
           ) e ON TRUE
           WHERE s.started_at >= $1 AND s.started_at < $2
           GROUP BY s.source ORDER BY visits DESC LIMIT 12`,
          between,
        ),
        pool.query('SELECT device, COUNT(*)::int AS visits FROM site_sessions WHERE started_at >= $1 AND started_at < $2 GROUP BY device ORDER BY visits DESC', between),
        pool.query(
          `SELECT path, COUNT(*)::int AS views, COUNT(DISTINCT visitor_id)::int AS visitors
           FROM site_events WHERE kind = 'page' AND product_id IS NULL AND created_at >= $1 AND created_at < $2
           GROUP BY path ORDER BY views DESC LIMIT 12`,
          between,
        ),
        pool.query(
          `SELECT e.id::text, e.kind, e.path, e.product_id, e.created_at, s.source, s.device
           FROM site_events e JOIN site_sessions s ON s.session_id = e.session_id
           WHERE e.kind <> 'click' AND e.created_at >= $1 AND e.created_at < $2
           ORDER BY e.id DESC LIMIT 30`,
          between,
        ),
        pool.query(
          `SELECT product_id, COUNT(*) FILTER (WHERE kind = 'click')::int AS clicks, COUNT(*) FILTER (WHERE kind = 'cart')::int AS carts,
                  COUNT(*) FILTER (WHERE kind = 'page')::int AS views
           FROM site_events WHERE product_id IS NOT NULL AND created_at >= $1 AND created_at < $2 GROUP BY product_id`,
          between,
        ),
        // Antes da medição completa já havia o registro de quem viu cada produto: ele cobre os dias anteriores
        pool.query(
          `SELECT product_id, COUNT(DISTINCT visitor_id)::int AS visitors FROM (
             SELECT product_id, visitor_id FROM site_events WHERE kind = 'page' AND product_id IS NOT NULL AND created_at >= $1 AND created_at < $2
             UNION
             SELECT product_id, visitor_id FROM product_views WHERE viewed_at >= $1 AND viewed_at < LEAST($2::timestamptz, COALESCE($3::timestamptz, 'infinity'))
           ) seen GROUP BY product_id`,
          [...between, since],
        ),
        pool.query(
          `SELECT i.product_id, MAX(i.product_snapshot->>'name') AS name, SUM(i.quantity)::int AS units, COUNT(DISTINCT o.id)::int AS orders,
                  SUM(i.quantity * i.unit_price)::float AS revenue
           FROM order_items i JOIN orders o ON o.id = i.order_id
           WHERE ${PAID} AND o.created_at >= $1 AND o.created_at < $2 GROUP BY i.product_id`,
          between,
        ),
        pool.query('SELECT product_id, SUM(total)::int AS total FROM product_impressions WHERE day BETWEEN $1::date AND $2::date GROUP BY product_id', [dayKey(from), dayKey(to - 1)]),
        pool.query(
          `SELECT COUNT(*)::int AS total FROM orders o WHERE ${PAID} AND o.created_at >= GREATEST($1::timestamptz, $3::timestamptz) AND o.created_at < $2`,
          [...between, since ?? between[1]],
        ),
        pool.query(
          `SELECT query, COUNT(*)::int AS total, ROUND(AVG(results))::int AS results, MAX(searched_at) AS last_at
           FROM search_queries WHERE searched_at >= $1 AND searched_at < $2 GROUP BY query ORDER BY total DESC, last_at DESC LIMIT 20`,
          between,
        ),
        pool.query(
          `SELECT query, COUNT(*)::int AS total, MAX(searched_at) AS last_at
           FROM search_queries WHERE results = 0 AND searched_at >= $1 AND searched_at < $2 GROUP BY query ORDER BY total DESC, last_at DESC LIMIT 30`,
          between,
        ),
        pool.query('SELECT COUNT(*)::int AS searches, COUNT(*) FILTER (WHERE results = 0)::int AS empty FROM search_queries WHERE searched_at >= $1 AND searched_at < $2', between),
        loadStoreState(),
      ]);

      const catalog = new Map(currentProducts(state).map((product) => [product.id, product]));
      const productRows = new Map();
      const rowOf = (id) => {
        if (!productRows.has(id)) productRows.set(id, { id, impressions: 0, clicks: 0, visitors: 0, views: 0, carts: 0, orders: 0, units: 0, revenue: 0 });
        return productRows.get(id);
      };
      for (const { product_id: id, ...counts } of productEvents.rows) Object.assign(rowOf(id), counts);
      for (const row of viewed.rows) rowOf(row.product_id).visitors = row.visitors;
      for (const row of impressions.rows) rowOf(row.product_id).impressions = row.total;
      const soldNames = new Map();
      for (const { product_id: id, name, ...counts } of sales.rows) {
        Object.assign(rowOf(id), counts);
        soldNames.set(id, name);
      }
      const products = [...productRows.values()]
        // Código que não é do catálogo nem de um pedido não entra
        .filter((row) => catalog.has(row.id) || soldNames.has(row.id))
        .map((row) => {
          const product = catalog.get(row.id);
          return {
            ...row,
            name: product?.name || soldNames.get(row.id) || row.id,
            brand: product?.brand || '',
            category: product?.category || '',
            image: product?.image || null,
            price: Number(product?.price) || 0,
            active: product?.active === true,
          };
        });

      const buckets = Math.ceil((end - from) / bucket);
      const elapsed = Math.ceil((to - from) / bucket);
      res.json({
        period,
        from: dayKey(from),
        to: dayKey(end - 1),
        since,
        // Parte do período é de antes da medição
        partial: started > from,
        updatedAt: new Date().toISOString(),
        online: online.rows[0].total,
        totals: { ...totals, measuredOrders: measuredOrders.rows[0].total },
        previous: previous && { ...previous, measuredOrders: previous.orders },
        hourly: bucket < DAY,
        series: Array.from({ length: buckets }, (_, i) => ({
          label: bucket < DAY ? `${String(i).padStart(2, '0')}h` : dayKey(from + i * bucket),
          visitors: i < elapsed ? series.visitors.get(i) || 0 : null,
          pages: i < elapsed ? series.pages.get(i) || 0 : null,
          previous: prevSeries && prevFrom + i * bucket < prevTo ? prevSeries.visitors.get(i) || 0 : null,
        })),
        funnel: { visits: totals.visits, ...funnel.rows[0] },
        sources: sources.rows,
        devices: devices.rows,
        pages: pages.rows,
        feed: feed.rows.map((row) => ({
          id: row.id,
          kind: row.kind,
          path: row.path,
          product: row.product_id ? catalog.get(row.product_id)?.name || null : null,
          image: row.product_id ? catalog.get(row.product_id)?.image || null : null,
          at: row.created_at,
          source: row.source,
          device: row.device,
        })),
        products,
        searches: searches.rows,
        misses: misses.rows,
        searchTotals: searchTotals.rows[0],
        feedPath: '/google-shopping.xml',
      });
    } catch (error) {
      next(error);
    }
  });

  setInterval(() => {
    void Promise.all([
      pool.query(`DELETE FROM site_events WHERE created_at < NOW() - make_interval(days => $1::int)`, [RETENTION_DAYS]),
      pool.query(`DELETE FROM site_sessions WHERE last_seen_at < NOW() - make_interval(days => $1::int)`, [RETENTION_DAYS]),
      pool.query(`DELETE FROM product_impressions WHERE day < CURRENT_DATE - $1::int`, [RETENTION_DAYS]),
    ]).catch((error) => console.error('[acessos] Falha na limpeza:', error.message));
  }, DAY).unref();
};
