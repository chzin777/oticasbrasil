import type { Metadata } from 'next';
import { SiteRoute } from '../../../src/siteRoutes';
import { fetchSeoProduct, siteUrl } from '../../../src/lib/seoServer';

type Props = { params: Promise<{ slug: string }> };

const productDescription = (product: { name: string; brand: string; description: string }) =>
  (product.description && product.description !== `${product.name} - ${product.brand}`
    ? product.description
    : `${product.name} da ${product.brand} na Óticas Brasil. Compre online com garantia ou retire em uma de nossas lojas.`
  ).slice(0, 300);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const id = decodeURIComponent(slug);
  const [product, base] = await Promise.all([fetchSeoProduct(id), siteUrl()]);
  if (!product) return { title: 'Produto | Óticas Brasil' };
  const title = product.seoTitle || `${product.name} | ${product.brand} | Óticas Brasil`;
  const description = productDescription(product);
  const url = `${base}/produto/${encodeURIComponent(product.id)}`;
  const images = product.image ? [{ url: product.image, alt: product.name }] : undefined;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: 'website', images, siteName: 'Óticas Brasil', locale: 'pt_BR' },
    twitter: { card: 'summary_large_image', title, description, images: product.image ? [product.image] : undefined },
  };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const id = decodeURIComponent(slug);
  const [product, base] = await Promise.all([fetchSeoProduct(id), siteUrl()]);
  const url = product ? `${base}/produto/${encodeURIComponent(product.id)}` : '';
  const structuredData = product ? {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: productDescription(product),
    sku: product.id,
    ...(product.image ? { image: [product.image] } : {}),
    brand: { '@type': 'Brand', name: product.brand },
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'BRL',
      price: product.price.toFixed(2),
      availability: product.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
    },
    ...(product.rating && product.reviewCount > 0 ? {
      aggregateRating: { '@type': 'AggregateRating', ratingValue: product.rating, reviewCount: product.reviewCount },
    } : {}),
  } : null;

  return (
    <>
      {structuredData && (
        <script
          type="application/ld+json"
          // Escapa "<" para o JSON não fechar a tag <script>
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
        />
      )}
      <SiteRoute name="product" />
    </>
  );
}
