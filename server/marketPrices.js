import { availableUnits, productModelKey } from './catalogView.js';
import { loadFlashSold, loadPromotions, withFlashOffer } from './promotions.js';

/* Comparação semanal dos nossos preços com os de outras lojas da internet (painel > Preços da internet).
   Uma pesquisa por modelo, uma de cada vez: todas as cores usam o mesmo resultado. Cada pesquisa gasta crédito de IA no CRM. */

const REFRESH_DAYS = 7;
const RETRY_HOURS = 6;
const TICK_MS = 60 * 1000;
const CATEGORIES = new Set(['oculos-de-sol', 'armacoes', 'rayban-meta']);
/* Muito abaixo do nosso preço costuma ser réplica, usado ou peça avulsa */
const FAKE_BELOW = 0.35;

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/* Nosso preço x o mesmo modelo lá fora; modelos só parecidos não entram na conta */
export const compareOffers = (price, offers) => {
  const same = (Array.isArray(offers) ? offers : []).filter((offer) => offer.igual && Number(offer.preco) >= price * FAKE_BELOW)
    .sort((a, b) => a.preco - b.preco);
  if (!same.length || !(price > 0)) return { offers: same, typical: null, difference: null };
  const typical = Math.round(median(same.map((offer) => Number(offer.preco))) * 100) / 100;
  return { offers: same, typical, difference: Math.round((price / typical - 1) * 1000) / 10 };
};

export const registerMarketPrices = (app, { pool, redis, requireAdmin, loadStoreState, currentProducts, getCatalogStock, crmMarketPrice }) => {
  /* Óculos ativos e com estoque, por modelo: esgotado não é vendido, então não gasta pesquisa */
  const sellable = async () => {
    const stock = await getCatalogStock().catch(() => null);
    return currentProducts(await loadStoreState())
      .filter((product) => product.active === true && CATEGORIES.has(product.category) && availableUnits(product, stock) !== 0)
      .map((product) => ({ product, key: productModelKey(product, stock) || `sku:${product.id}` }));
  };

  app.get('/api/admin/market-prices', requireAdmin('catalog'), async (_req, res, next) => {
    try {
      const [rows, { rows: saved }, promotions, sold] = await Promise.all([
        sellable(),
        pool.query('SELECT model_key, offers, checked_at FROM market_prices WHERE checked_at IS NOT NULL'),
        loadPromotions(pool),
        loadFlashSold(pool),
      ]);
      const markets = new Map(saved.map((row) => [row.model_key, row]));
      const now = Date.now();
      res.json({
        products: rows.map(({ product: raw, key }) => {
          const product = withFlashOffer(raw, promotions.flashOffers, sold, now);
          const market = markets.get(key);
          const price = Number(product.price) || 0;
          return {
            id: product.id, name: product.name, brand: product.brand, color: product.colorName || '', image: product.image || null, price,
            checkedAt: market?.checked_at ?? null,
            ...compareOffers(price, market?.offers),
          };
        }),
      });
    } catch (error) {
      next(error);
    }
  });

  const refreshNext = async () => {
    const models = new Map();
    for (const { product, key } of await sellable()) if (!models.has(key)) models.set(key, product);
    if (!models.size) return;
    const { rows } = await pool.query(
      `SELECT model_key FROM market_prices
        WHERE checked_at > NOW() - make_interval(days => $1) OR attempted_at > NOW() - make_interval(hours => $2)`,
      [REFRESH_DAYS, RETRY_HOURS],
    );
    const fresh = new Set(rows.map((row) => row.model_key));
    const due = [...models].find(([key]) => !fresh.has(key));
    if (!due) return;
    const [key, product] = due;
    // Marca antes de pesquisar: se falhar, só tenta este modelo de novo em algumas horas
    await pool.query(
      `INSERT INTO market_prices (model_key, attempted_at) VALUES ($1, NOW())
       ON CONFLICT (model_key) DO UPDATE SET attempted_at = NOW()`,
      [key],
    );
    const market = await crmMarketPrice({ code: String(product.id).slice(0, 64), name: product.name.slice(0, 160), brand: String(product.brand || '').slice(0, 60), quick: true });
    if (!market || !Array.isArray(market.offers)) return;
    await pool.query('UPDATE market_prices SET offers = $2::jsonb, checked_at = NOW() WHERE model_key = $1', [key, JSON.stringify(market.offers)]);
  };

  return {
    start: () => {
      const run = async () => {
        // Durante o deploy há dois servidores no ar: só um pesquisa
        const locked = await redis.set('market-prices:lock', String(Date.now()), { condition: 'NX', expiration: { type: 'EX', value: 55 } }).catch(() => null);
        if (!locked) return;
        await refreshNext().catch((error) => console.error('[precos-internet] Falha na rotina:', error.message));
      };
      setTimeout(() => {
        void run();
        setInterval(() => void run(), TICK_MS);
      }, 3 * 60 * 1000);
    },
  };
};
