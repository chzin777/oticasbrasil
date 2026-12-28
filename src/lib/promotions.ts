import { useEffect, useState, useSyncExternalStore } from 'react';
import type { EyewearProduct } from '../types';

/* Promoções do Marketing na loja: frete grátis, ofertas relâmpago e kits.
   As contas espelham server/promotions.js (o servidor confere tudo de novo no pedido). */

/* Tag já resolvida: produtos vinculados e regras por atributo */
export interface PromoTag {
  id: string;
  name: string;
  productIds: string[];
  rules: { attribute: 'brand' | 'category' | 'subcategory' | 'material' | 'shape'; value: string }[];
}

export interface PromoScope {
  productIds: string[];
  brands: string[];
  categories: string[];
  /** Só nas ofertas relâmpago */
  tagIds?: string[];
  /** Preenchido pelo servidor na leitura (não é gravado) */
  tags?: PromoTag[];
}

export interface FreeShippingConfig {
  enabled: boolean;
  minSubtotal: number;
  minItems: number;
  include: PromoScope;
  exclude: PromoScope;
  states: string[];
  /** Serviços dos Correios que ficam grátis (pac, sedex, sedex12, sedex10); vazio = a opção mais barata */
  services: string[];
}

export interface FlashOffer {
  id: string;
  name: string;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  scope: PromoScope;
  unitsPerProduct: number;
  showOnHome: boolean;
  /** Unidades vendidas por produto (só na configuração pública) */
  sold?: Record<string, number>;
}

export interface ProductKit {
  id: string;
  name: string;
  active: boolean;
  items: { productId: string; quantity: number }[];
  discountType: 'percentage' | 'fixed';
  discountValue: number;
}

export interface Promotions {
  freeShipping: FreeShippingConfig;
  flashOffers: FlashOffer[];
  kits: ProductKit[];
}

export const emptyScope = (): PromoScope => ({ productIds: [], brands: [], categories: [] });

export const DEFAULT_PROMOTIONS: Promotions = {
  freeShipping: { enabled: false, minSubtotal: 0, minItems: 1, include: emptyScope(), exclude: emptyScope(), states: [], services: [] },
  flashOffers: [],
  kits: [],
};

/* ---------- Regras (espelho do servidor) ---------- */

const scopeIsEmpty = (scope: PromoScope) => !scope.productIds.length && !scope.brands.length && !scope.categories.length && !scope.tagIds?.length;
const lower = (value: unknown) => String(value || '').trim().toLowerCase();
const round = (value: number) => Math.round(value * 100) / 100;

type ScopeProduct = Pick<EyewearProduct, 'id' | 'brand' | 'category'> & Partial<Pick<EyewearProduct, 'subcategory' | 'material' | 'shape'>>;

const matchesTag = (product: ScopeProduct, tag: PromoTag) => tag.productIds.includes(product.id)
  || tag.rules.some((rule) => !!lower(rule.value) && lower(product[rule.attribute]) === lower(rule.value));

export const matchesScope = (product: ScopeProduct | undefined, scope: PromoScope, emptyMatches: boolean) => {
  if (!product) return false;
  if (scopeIsEmpty(scope)) return emptyMatches;
  return scope.productIds.includes(product.id)
    || scope.brands.some((brand) => lower(brand) === lower(product.brand))
    || scope.categories.includes(product.category)
    || !!scope.tags?.some((tag) => matchesTag(product, tag));
};

export interface ProductFlashOffer {
  id: string;
  name: string;
  endsAt: string;
  remaining: number | null;
  units?: number;
  basePrice: number;
}

const offerRunning = (offer: FlashOffer, now: number) => offer.active
  && !!offer.startsAt && !!offer.endsAt
  && Date.parse(offer.startsAt) <= now && now < Date.parse(offer.endsAt);

export const flashOfferFor = (product: EyewearProduct, offers: FlashOffer[], now: number) => {
  for (const offer of offers) {
    if (!offerRunning(offer, now) || !matchesScope(product, offer.scope, false)) continue;
    const remaining = offer.unitsPerProduct > 0
      ? Math.max(0, offer.unitsPerProduct - (offer.sold?.[product.id] || 0))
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

export const withFlashOffer = (product: EyewearProduct, offers: FlashOffer[], now: number): EyewearProduct => {
  const match = flashOfferFor(product, offers, now);
  if (!match) return product;
  return {
    ...product,
    price: match.price,
    originalPrice: Math.max(Number(product.originalPrice) || 0, match.basePrice),
    flashOffer: { id: match.offer.id, name: match.offer.name, endsAt: match.offer.endsAt!, remaining: match.remaining, units: match.offer.unitsPerProduct > 0 ? match.offer.unitsPerProduct : undefined, basePrice: match.basePrice },
  };
};

export interface PromoLine {
  product: Pick<EyewearProduct, 'id' | 'brand' | 'category'>;
  quantity: number;
  unitPrice: number;
}

export const evaluateFreeShipping = (config: FreeShippingConfig, lines: PromoLine[], state: string | null = null) => {
  if (!config.enabled) return { enabled: false, applies: false, remaining: 0, missingItems: 0, regionOk: true, eligibleCount: 0 };
  const eligible = lines.filter((line) => matchesScope(line.product, config.include, true) && !matchesScope(line.product, config.exclude, false));
  const subtotal = eligible.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const quantity = eligible.reduce((sum, line) => sum + line.quantity, 0);
  const regionOk = !config.states.length || !state || config.states.includes(state.toUpperCase());
  return {
    enabled: true,
    applies: quantity > 0 && quantity >= config.minItems && subtotal >= config.minSubtotal && regionOk,
    remaining: round(Math.max(0, config.minSubtotal - subtotal)),
    missingItems: Math.max(0, config.minItems - quantity),
    regionOk,
    eligibleCount: eligible.length,
  };
};

export const evaluateKits = (kits: ProductKit[], lines: PromoLine[]) => {
  const available = new Map<string, number>();
  const prices = new Map<string, number>();
  for (const line of lines) {
    available.set(line.product.id, (available.get(line.product.id) || 0) + line.quantity);
    prices.set(line.product.id, line.unitPrice);
  }
  const candidates = kits
    .filter((kit) => kit.active && kit.items.length >= 2 && kit.items.every((item) => prices.has(item.productId)))
    .map((kit) => {
      const value = kit.items.reduce((sum, item) => sum + prices.get(item.productId)! * item.quantity, 0);
      const discount = kit.discountType === 'fixed' ? Math.min(value, kit.discountValue) : value * kit.discountValue / 100;
      return { kit, discount };
    })
    .sort((a, b) => b.discount - a.discount);
  let total = 0;
  const applied: { id: string; name: string; times: number; discount: number }[] = [];
  for (const { kit, discount } of candidates) {
    const times = Math.min(...kit.items.map((item) => Math.floor((available.get(item.productId) || 0) / item.quantity)));
    if (times < 1) continue;
    kit.items.forEach((item) => available.set(item.productId, available.get(item.productId)! - item.quantity * times));
    total += discount * times;
    applied.push({ id: kit.id, name: kit.name, times, discount: round(discount * times) });
  }
  return { discount: round(total), applied };
};

/* ---------- Configuração pública (carregada uma vez e atualizada a cada 2 minutos) ---------- */

let current: Promotions = DEFAULT_PROMOTIONS;
let clockOffset = 0;
let version = 0;
let started = false;
/* As ofertas já responderam (ou falharam): antes disso não dá para dizer que uma oferta não existe */
let settled = false;
let boundaryTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

const publish = () => {
  version++;
  listeners.forEach((listener) => listener());
};

/* Hora do servidor (o relógio do aparelho pode estar errado) */
export const promoNow = () => Date.now() + clockOffset;

/* Reavalia na hora exata em que uma oferta começa ou termina */
const scheduleBoundary = () => {
  if (boundaryTimer) clearTimeout(boundaryTimer);
  const now = promoNow();
  const next = current.flashOffers
    .flatMap((offer) => [offer.startsAt, offer.endsAt])
    .map((value) => (value ? Date.parse(value) : NaN))
    .filter((time) => Number.isFinite(time) && time > now)
    .sort((a, b) => a - b)[0];
  if (next === undefined) return;
  boundaryTimer = setTimeout(() => {
    current = { ...current };
    publish();
    scheduleBoundary();
  }, Math.min(next - now + 250, 2 ** 31 - 1));
};

const load = async () => {
  try {
    const response = await fetch('/api/store/offers', { cache: 'no-store' });
    if (!response.ok) throw new Error(`Falha HTTP ${response.status}`);
    const result = await response.json() as Promotions & { serverTime?: string };
    const serverTime = result.serverTime ? Date.parse(result.serverTime) : NaN;
    if (Number.isFinite(serverTime)) clockOffset = serverTime - Date.now();
    current = {
      freeShipping: result.freeShipping || DEFAULT_PROMOTIONS.freeShipping,
      flashOffers: Array.isArray(result.flashOffers) ? result.flashOffers : [],
      kits: Array.isArray(result.kits) ? result.kits : [],
    };
    settled = true;
    publish();
    scheduleBoundary();
  } catch (error) {
    console.error('Não foi possível carregar as promoções da loja.', error);
    if (!settled) {
      settled = true;
      publish();
    }
  }
};

const start = () => {
  if (started || typeof window === 'undefined') return;
  started = true;
  void load();
  setInterval(() => void load(), 2 * 60 * 1000);
};

export const subscribeOffers = (listener: () => void) => {
  start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getPromotions = () => current;
export const promotionsSettled = () => settled;

/* Listagem só com os produtos de uma oferta relâmpago */
export const flashOfferPath = (offerId: string) => `/todos-os-produtos?oferta=${encodeURIComponent(offerId)}`;

/* Preços das ofertas relâmpago aplicados a uma lista de produtos da loja */
export const applyFlashOffers = (products: EyewearProduct[]): EyewearProduct[] => {
  if (!current.flashOffers.length) return products;
  const now = promoNow();
  return products.map((product) => withFlashOffer(product, current.flashOffers, now));
};

export const withOffer = (product: EyewearProduct): EyewearProduct =>
  (current.flashOffers.length ? withFlashOffer(product, current.flashOffers, promoNow()) : product);

export const usePromotions = (): Promotions => {
  useSyncExternalStore(subscribeOffers, () => version, () => 0);
  return current;
};

/* Contagem regressiva até endsAt (atualiza a cada segundo) */
export const useCountdown = (endsAt: string | null | undefined) => {
  const [now, setNow] = useState(promoNow);
  useEffect(() => {
    if (!endsAt) return;
    const timer = setInterval(() => setNow(promoNow()), 1000);
    return () => clearInterval(timer);
  }, [endsAt]);
  const left = endsAt ? Math.max(0, Date.parse(endsAt) - now) : 0;
  const totalSeconds = Math.floor(left / 1000);
  return {
    done: left <= 0,
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
};
