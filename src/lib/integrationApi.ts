import type { EyewearProduct } from '../types';

const API_BASE = '/api/integration';

interface OracleProduct {
  CATEGORIA: string;
  SUBCATEGORIA: string;
  MARCA: string;
  SKU: string;
  PRODUTO: string;
  LOJA: string;
  UNEM_NOME: string;
  PRC_VENDA_ATUAL: number;
  /** Preço Oferta do VM7: só para exibir no painel, nunca como preço de venda */
  PRC_OFERTA?: number | null;
  CUSTO_ULT_ENT: number;
  CUSTO_MD: number;
  MARKUP: number;
  MARKUP_CAD: number;
  QTDE_EST: number;
  QTDE_EST_DISP: number;
  /** Loja inativa: QTDE_EST_DISP vem zerado e a quantidade parada nela fica aqui, só para o painel */
  LOJA_INATIVA?: boolean;
  QTDE_LOJA_INATIVA?: number;
  UNIDADE_EMPRESARIAL_ID: string;
  SUBCATEGORIA_PRODUTO_ID: string;
  RN: number;
}

interface ProductsResponse {
  data: OracleProduct[];
  limit: number;
  offset: number;
}

function mapCategory(categoria: string): EyewearProduct['category'] {
  const cat = categoria.toUpperCase().trim();
  if (cat.includes('SOL') || cat.includes('OCULOS DE SOL')) return 'oculos-de-sol';
  if (cat.includes('LENTE')) return 'lentes-de-grau';
  if (cat.includes('RAYBAN META') || cat.includes('META')) return 'rayban-meta';
  return 'armacoes';
}

function extractColorFromName(produto: string): { name: string; hex: string } {
  const match = produto.match(/(\d{4,})\s*$/);
  const colorCode = match ? match[1] : '';
  return {
    name: colorCode || 'Padrão',
    hex: '#333333',
  };
}

function resolveProductImage(sku: string, brand: string, produto: string): string {
  const cleanBrand = brand.trim().replace(/\s+/g, '+');
  // Extrai referência do modelo (ex: "GU2876_54052", "GM50032")
  const refMatch = produto.match(/REF[-_\s]*([A-Z0-9][-_A-Z0-9]+)/i);
  const modelCode = refMatch ? refMatch[1].replace(/_/g, '-') : '';

  // Estratégia 1: Busca por Marca + Modelo no Unsplash (mais provável de achar óculos reais)
  if (modelCode) {
    return `https://images.unsplash.com/photo-1572635196237-14b3f281503f?auto=format&fit=crop&w=600&q=80`;
    // Nota: Unsplash não suporta busca dinâmica via URL pública de forma confiável sem API key.
    // Usaremos um placeholder estilizado com a marca/modelo como fallback visual elegante.
  }

  // Estratégia 2: Placeholder visualmente rico com Brand + SKU
  const bg = encodeURIComponent('1e293b'); // Slate 800
  const fg = encodeURIComponent('f8fafc'); // Slate 50
  const text = encodeURIComponent(`${brand}\n${sku}`);
  return `https://placehold.co/600x600/${bg}/${fg}?text=${text}&font=montserrat`;
}

function mapOracleToEyewear(item: OracleProduct): EyewearProduct {
  const colorInfo = extractColorFromName(item.PRODUTO);
  const category = mapCategory(item.CATEGORIA);
  const sku = item.SKU.trim();
  const brand = item.MARCA.trim();
  const imageUrl = resolveProductImage(sku, brand, item.PRODUTO);

  return {
    id: sku,
    sku,
    name: item.PRODUTO.trim(),
    erpName: item.PRODUTO.trim(),
    category,
    subcategory: item.SUBCATEGORIA?.trim() || undefined,
    brand,
    price: Number(item.PRC_VENDA_ATUAL) || 0,
    erpOfferPrice: Number(item.PRC_OFERTA) > 0 ? Number(item.PRC_OFERTA) : undefined,
    cost: Number(item.CUSTO_ULT_ENT) || undefined,
    stock: Number(item.QTDE_EST_DISP) || 0,
    originalPrice: undefined,
    rating: 0,
    reviewCount: 0,
    // Todo produto do ERP chega inativo; só aparece na loja depois de ativado no painel
    active: false,
    image: imageUrl,
    gallery: [imageUrl],
    colorName: colorInfo.name,
    colorHex: colorInfo.hex,
    availableColors: [{ name: colorInfo.name, hex: colorInfo.hex }],
    material: 'N/A',
    shape: 'N/A',
    calibre: 'N/A',
    availableCalibres: [],
    description: `${item.PRODUTO.trim()} - ${brand}`,
    specs: {
      lensWidth: 'N/A',
      bridgeWidth: 'N/A',
      templeLength: 'N/A',
      weight: 'N/A',
      hingeType: 'N/A',
      origin: 'Brasil',
    },
  };
}

/* scope 'active' = só os produtos ativos (loja, leve); 'all' = catálogo completo do VM7 (painel) */
export async function fetchProducts(scope: 'active' | 'all' = 'all'): Promise<EyewearProduct[]> {
  try {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 30000);
    const url = scope === 'active' ? '/api/store/products?scope=active' : `${API_BASE}/products/all`;
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
    });
    clearTimeout(tid);

    if (!res.ok) throw new Error(`API error: ${res.status}`);
    const json: { data?: OracleProduct[]; total?: number; products?: EyewearProduct[] } = await res.json();
    if (scope === 'active') {
      if (!Array.isArray(json.products)) throw new Error('Resposta inválida da API de produtos da loja.');
      return json.products;
    }

    const items = json.data ?? [];
    if (items.length === 0) return [];

    // O ERP devolve uma linha por SKU em cada loja: agrupa por SKU somando o estoque e guardando o de cada loja
    const bySku = new Map<string, EyewearProduct>();
    for (const item of items) {
      const sku = item.SKU.trim();
      const storeStock = {
        store: String(item.LOJA ?? '').trim(),
        storeName: String(item.UNEM_NOME ?? '').trim(),
        stock: Number(item.QTDE_EST_DISP) || 0,
        ...(item.LOJA_INATIVA ? { inactiveStock: Number(item.QTDE_LOJA_INATIVA) || 0 } : {}),
      };
      const existing = bySku.get(sku);
      if (!existing) {
        bySku.set(sku, { ...mapOracleToEyewear(item), stockByStore: [storeStock] });
        continue;
      }
      const stores = existing.stockByStore ?? [];
      const sameStore = stores.find((s) => s.store === storeStock.store);
      if (sameStore) sameStore.stock += storeStock.stock;
      else stores.push(storeStock);
      existing.stockByStore = stores;
      existing.stock = stores.reduce((sum, s) => sum + s.stock, 0);
    }
    for (const product of bySku.values()) {
      product.stockByStore?.sort((a, b) => Number(a.store) - Number(b.store) || a.store.localeCompare(b.store));
    }
    return [...bySku.values()];
  } catch (error) {
    console.error('[integrationApi] Falha ao buscar produtos da API:', error);
    return [];
  }
}

export async function fetchProductBySku(sku: string): Promise<EyewearProduct | null> {
  try {
    const products = await fetchProducts();
    return products.find((p) => p.id === sku) || null;
  } catch {
    return null;
  }
}