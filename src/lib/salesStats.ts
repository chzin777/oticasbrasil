import { useEffect, useState, useSyncExternalStore } from 'react';
import type { EyewearProduct } from '../types';
import { CATALOG_PRODUCTS } from './siteStore';
import { variantKeyOf } from './variants';

/* Vendas pagas dos últimos 30 dias (todas as cores/tamanhos de um modelo somados), para os selos
   "Mais vendido" (top 10 com pelo menos 2 vendas) e "X vendidos no último mês" (a partir de 3). */

export const BEST_SELLER_TOP = 10;
export const BEST_SELLER_MIN = 2;
export const MONTH_SOLD_MIN = 3;

let stats: Map<string, number> | null = null;
let loading = false;
const listeners = new Set<() => void>();
let derived: { key: string; totals: Map<string, number>; best: Set<string> } | null = null;

const load = () => {
  if (stats || loading || typeof window === 'undefined') return;
  loading = true;
  fetch('/api/store/sales-stats')
    .then((response) => (response.ok ? response.json() : { products: [] }))
    .then((result: { products?: { id: string; sold: number }[] }) => {
      stats = new Map((result.products ?? []).map((item) => [item.id, Number(item.sold) || 0]));
    })
    .catch(() => { stats = new Map(); })
    .finally(() => {
      loading = false;
      derived = null;
      listeners.forEach((listener) => listener());
    });
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  load();
  return () => listeners.delete(listener);
};

const groupOf = (product: EyewearProduct) => variantKeyOf(product) ?? product.id;

/* Soma por modelo e ranking; refeito só quando as vendas chegam ou o catálogo muda */
const totals = () => {
  if (!stats) return null;
  const key = `${stats.size}:${CATALOG_PRODUCTS.length}`;
  if (derived?.key === key) return derived;
  const byId = new Map(CATALOG_PRODUCTS.map((product) => [product.id, product]));
  const sums = new Map<string, number>();
  stats.forEach((sold, id) => {
    const product = byId.get(id);
    const group = product ? groupOf(product) : id;
    sums.set(group, (sums.get(group) ?? 0) + sold);
  });
  const best = new Set(
    [...sums.entries()]
      .filter(([, sold]) => sold >= BEST_SELLER_MIN)
      .sort((a, b) => b[1] - a[1])
      .slice(0, BEST_SELLER_TOP)
      .map(([group]) => group),
  );
  derived = { key, totals: sums, best };
  return derived;
};

const getVersion = () => (stats ? stats.size + 1 : 0);

export const useSalesBadge = (product: EyewearProduct) => {
  useSyncExternalStore(subscribe, getVersion, () => 0);
  const data = totals();
  if (!data) return { monthSold: 0, bestSeller: false };
  const group = groupOf(product);
  return { monthSold: data.totals.get(group) ?? 0, bestSeller: data.best.has(group) };
};

/* "Quem comprou também comprou": ids dos produtos que saíram nos mesmos pedidos que este modelo */
export const useBoughtTogether = (ids: string[]) => {
  const [result, setResult] = useState<string[]>([]);
  const key = [...ids].sort().join(',');
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    fetch(`/api/store/bought-together?ids=${encodeURIComponent(key)}`)
      .then((response) => (response.ok ? response.json() : { productIds: [] }))
      .then((data: { productIds?: string[] }) => { if (!cancelled) setResult(data.productIds ?? []); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [key]);
  return result;
};

/* Vendas do último mês de um produto (modelo inteiro), para ordenar listas por "mais vendidos" */
export const useMonthSoldOf = () => {
  useSyncExternalStore(subscribe, getVersion, () => 0);
  const data = totals();
  return (product: EyewearProduct) => data?.totals.get(groupOf(product)) ?? 0;
};
