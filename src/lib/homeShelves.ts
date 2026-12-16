import type { EyewearProduct } from '../types';
import { resolveHomeList, type HomeProductList } from './siteStore';
import { collapseVariants, isSoldOut, variantKeyOf } from './variants';

/* Home sem produto repetido: cada óculos entra em uma vitrine só. Conta como o mesmo: o produto, outra cor do mesmo
   modelo (mesmo com nome, preço e código diferentes), a mesma foto ou o mesmo nome (para quem olha a página, são iguais).
   Esgotado não ocupa lugar na home. */


const text = (value?: string) => String(value || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt-BR');

const marksOf = (product: EyewearProduct): string[] => {
  const group = variantKeyOf(product);
  return [
    `id:${product.id}`,
    ...(group ? [`grupo:${group}`] : []),
    ...(product.modelKey ? [`modelo:${product.modelKey}`] : []),
    ...(product.image && !product.image.includes('placehold.co') ? [`foto:${product.image}`] : []),
    ...(text(product.name) ? [`nome:${text(product.name)}`] : []),
  ];
};

const createPicker = () => {
  const used = new Set<string>();
  return (products: EyewearProduct[], limit: number): EyewearProduct[] => {
    const picked: EyewearProduct[] = [];
    for (const product of products) {
      if (picked.length >= limit) break;
      const marks = marksOf(product);
      if (marks.some((mark) => used.has(mark))) continue;
      marks.forEach((mark) => used.add(mark));
      picked.push(product);
    }
    return picked;
  };
};

const TOP_LIMIT = 20;
/* Com outra vitrine de ofertas mais abaixo, o topo fica com os maiores descontos e deixa o resto para ela */
const TOP_LIMIT_SHARED = 8;

export interface HomeShelves {
  top: EyewearProduct[];
  topIsOffers: boolean;
  newest: EyewearProduct[];
  flash: Map<string, EyewearProduct[]>;
  lists: { list: HomeProductList; items: EyewearProduct[] }[];
}

export const buildHomeShelves = ({ catalog: allProducts, newestFirst: allNewest, discounted: allDiscounted, lists, flashOfferIds, isNewestList, showNewestRow }: {
  catalog: EyewearProduct[];
  newestFirst: EyewearProduct[];
  /** Já ordenados do maior para o menor desconto */
  discounted: EyewearProduct[];
  /** Vitrines visíveis, na ordem em que aparecem na página */
  lists: HomeProductList[];
  /** Ofertas relâmpago com faixa própria na home */
  flashOfferIds: string[];
  isNewestList: (list: HomeProductList) => boolean;
  showNewestRow: boolean;
}): HomeShelves => {
  const [catalog, newestFirst, discounted] = [allProducts, allNewest, allDiscounted].map((products) => products.filter((product) => !isSoldOut(product)));
  const pick = createPicker();
  const items = new Map<string, EyewearProduct[]>();

  const flash = new Map(flashOfferIds.map((id) => [id, pick(collapseVariants(catalog.filter((product) => product.flashOffer?.id === id)), Infinity)]));
  // Escolhidos a dedo pela equipe têm preferência sobre as vitrines automáticas
  lists.filter((list) => list.source === 'manual').forEach((list) => items.set(list.id, pick(collapseVariants(resolveHomeList(list, catalog)), list.limit)));
  const byId = new Map(catalog.map((product) => [product.id, product]));
  const pinned = new Map(lists.filter((list) => list.source !== 'manual').map((list) => [list.id, new Set(pick(
    [...(list.pins ?? [])].sort((a, b) => a.position - b.position).flatMap((pin) => byId.get(pin.productId) ?? []), list.limit,
  ).map((product) => product.id))]));

  const bestSellers = lists.filter((list) => list.source === 'best-sellers');
  const hasOffersList = lists.some((list) => list.source === 'discounted');
  const fill = (list: HomeProductList) => {
    const pins = pinned.get(list.id) ?? new Set<string>();
    const automatic = resolveHomeList({ ...list, pins: [], limit: Infinity }, isNewestList(list) ? newestFirst : catalog);
    const result = pick(automatic, list.limit - pins.size);
    [...(list.pins ?? [])].sort((a, b) => a.position - b.position).filter((pin) => pins.has(pin.productId)).forEach((pin) => {
      result.splice(Math.min(pin.position - 1, result.length), 0, collapseVariants([byId.get(pin.productId)!])[0]);
    });
    items.set(list.id, result);
  };
  bestSellers.forEach(fill);
  const offers = pick(discounted, hasOffersList ? TOP_LIMIT_SHARED : TOP_LIMIT);
  const topIsOffers = offers.length >= 2;

  // As de oferta escolhem antes: têm poucos produtos e as de "todos" levariam os delas
  lists.filter((list) => list.source === 'discounted').forEach(fill);
  // Sem ofertas, o topo mostra destaques
  const top = topIsOffers ? offers : [...offers, ...pick(collapseVariants(catalog), TOP_LIMIT - offers.length)];
  const newest = showNewestRow ? pick(collapseVariants(newestFirst), TOP_LIMIT) : [];
  // Vitrines com regra própria escolhem antes das de "todos", que levariam os produtos delas
  const automatic = lists.filter((list) => !['manual', 'discounted', 'best-sellers'].includes(list.source));
  automatic.filter((list) => list.source === 'launches').forEach(fill);
  automatic.filter((list) => isNewestList(list)).forEach(fill);
  automatic.filter((list) => list.source === 'this-week').forEach(fill);
  automatic.filter((list) => !items.has(list.id)).forEach(fill);

  return { top, topIsOffers, newest, flash, lists: lists.map((list) => ({ list, items: items.get(list.id) ?? [] })).filter((shelf) => shelf.items.length > 0) };
};
