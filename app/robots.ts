import type { MetadataRoute } from 'next';
import { siteUrl } from '../src/lib/seoServer';

export const dynamic = 'force-dynamic';

export default async function robots(): Promise<MetadataRoute.Robots> {
  const base = await siteUrl();
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin', '/checkout', '/minha-conta', '/minhas-compras', '/pedido/', '/login', '/lista-de-desejos', '/comparar', '/api/'],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
