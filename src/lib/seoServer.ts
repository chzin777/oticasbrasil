import { cache } from 'react';
import { headers } from 'next/headers';

/* Dados de SEO lidos pelo servidor do Next na API da própria loja (Express no mesmo processo em produção) */

export interface SeoProduct {
  id: string;
  /** Link com o nome do produto (/produto/nome-do-produto-123) */
  path: string;
  name: string;
  brand: string;
  category: string;
  categoryLabel: string;
  price: number;
  originalPrice: number | null;
  priceValidUntil: string | null;
  image: string | null;
  images: string[];
  description: string;
  seoTitle: string | null;
  sku: string;
  color: string;
  material: string;
  shape: string;
  inStock: boolean;
  rating: number | null;
  reviewCount: number;
}

const apiBase = () => (process.env.API_PROXY_TARGET || `http://127.0.0.1:${process.env.PORT || 3000}`).replace(/\/$/, '');

const getJson = async <T>(path: string): Promise<T | null> => {
  try {
    const response = await fetch(`${apiBase()}${path}`, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    return await response.json() as T;
  } catch {
    return null;
  }
};

/* Uma consulta por página: metadados e conteúdo do produto reaproveitam a mesma resposta */
export const fetchSeoProduct = cache(async (id: string) =>
  (await getJson<{ product: SeoProduct }>(`/api/seo/products/${encodeURIComponent(id)}`))?.product ?? null);

export const fetchSeoProducts = async () =>
  (await getJson<{ products: SeoProduct[] }>('/api/seo/products'))?.products ?? [];

/* Endereço público do site: SITE_URL ou o host da própria requisição */
export const siteUrl = async () => {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, '');
  const list = await headers();
  const host = list.get('x-forwarded-host') || list.get('host') || 'oticasbrasil.com.br';
  const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(host);
  const proto = list.get('x-forwarded-proto') || (local ? 'http' : 'https');
  return `${proto.split(',')[0].trim()}://${host}`;
};
