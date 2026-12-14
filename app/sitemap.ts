import type { MetadataRoute } from 'next';
import { fetchSeoProducts, siteUrl } from '../src/lib/seoServer';

// Gerado a cada pedido: o catálogo ativo muda pelo painel, sem novo build
export const dynamic = 'force-dynamic';

const STATIC_PAGES: { path: string; priority: number; changeFrequency: 'daily' | 'weekly' | 'monthly' }[] = [
  { path: '', priority: 1, changeFrequency: 'daily' },
  { path: '/oculos-de-sol', priority: 0.9, changeFrequency: 'daily' },
  { path: '/armacoes', priority: 0.9, changeFrequency: 'daily' },
  { path: '/todos-os-produtos', priority: 0.8, changeFrequency: 'daily' },
  { path: '/rayban-meta', priority: 0.7, changeFrequency: 'weekly' },
  { path: '/descubra-seu-oculos', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/quem-somos', priority: 0.4, changeFrequency: 'monthly' },
  { path: '/indique-e-ganhe', priority: 0.4, changeFrequency: 'monthly' },
  { path: '/politica-de-privacidade', priority: 0.2, changeFrequency: 'monthly' },
  { path: '/trocas-e-devolucoes', priority: 0.2, changeFrequency: 'monthly' },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [base, products] = await Promise.all([siteUrl(), fetchSeoProducts()]);
  return [
    ...STATIC_PAGES.map((page) => ({
      url: `${base}${page.path}`,
      changeFrequency: page.changeFrequency,
      priority: page.priority,
    })),
    ...products.map((product) => ({
      url: `${base}${product.path}`,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
      ...(product.images.length ? { images: product.images } : {}),
    })),
  ];
}
