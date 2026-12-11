import type { Metadata } from 'next';
import { permanentRedirect } from 'next/navigation';
import { SeoContent, SiteRoute } from '../../../src/siteRoutes';
import { fetchSeoProduct, siteUrl, type SeoProduct } from '../../../src/lib/seoServer';
import { JsonLd } from '../../../src/lib/jsonLd';

type Props = { params: Promise<{ slug: string }> };

const CATEGORY_PAGE: Record<string, { path: string; name: string }> = {
  'oculos-de-sol': { path: '/oculos-de-sol', name: 'Óculos de Sol' },
  armacoes: { path: '/armacoes', name: 'Armações de Grau' },
  'rayban-meta': { path: '/rayban-meta', name: 'Ray-Ban Meta' },
};

const brl = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/* Título curto e com a marca: não repete a marca quando ela já está no nome */
const productTitle = (product: SeoProduct) => {
  if (product.seoTitle) return product.seoTitle;
  const hasBrand = product.name.toLowerCase().includes(product.brand.toLowerCase());
  return `${product.name}${hasBrand ? '' : ` ${product.brand}`} | Óticas Brasil`;
};

const metaDescription = (product: SeoProduct) => {
  const price = `Por ${brl(product.price)}${product.originalPrice ? ` (de ${brl(product.originalPrice)})` : ''}. `;
  const text = `${price}${product.description}`;
  return text.length > 300 ? `${text.slice(0, 297).replace(/\s+\S*$/, '')}...` : text;
};

const slugOf = async (params: Props['params']) => {
  const { slug } = await params;
  try { return decodeURIComponent(slug); } catch { return slug; }
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [product, base] = await Promise.all([fetchSeoProduct(await slugOf(params)), siteUrl()]);
  if (!product) return { title: 'Produto não encontrado | Óticas Brasil', robots: { index: false } };
  const title = productTitle(product);
  const description = metaDescription(product);
  const url = `${base}${product.path}`;
  const images = product.images.map((image) => ({ url: image, alt: product.name }));
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: 'website', images, siteName: 'Óticas Brasil', locale: 'pt_BR' },
    twitter: { card: 'summary_large_image', title, description, images: product.images.slice(0, 1) },
    other: {
      'product:price:amount': product.price.toFixed(2),
      'product:price:currency': 'BRL',
      'product:availability': product.inStock ? 'in stock' : 'out of stock',
      'product:brand': product.brand,
    },
  };
}

export default async function Page({ params }: Props) {
  const slug = await slugOf(params);
  const [product, base] = await Promise.all([fetchSeoProduct(slug), siteUrl()]);
  // Link antigo (só o código) ou nome desatualizado: manda para o link oficial com o nome do produto
  if (product && /^\d+$/.test(product.id) && `/produto/${slug}` !== product.path) permanentRedirect(product.path);
  if (!product) return <SiteRoute name="product" />;

  const url = `${base}${product.path}`;
  const category = CATEGORY_PAGE[product.category];
  const productData = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${url}#produto`,
    name: product.name,
    description: product.description,
    sku: product.sku,
    mpn: product.sku,
    url,
    ...(product.images.length ? { image: product.images } : {}),
    brand: { '@type': 'Brand', name: product.brand },
    ...(product.categoryLabel ? { category: product.categoryLabel } : {}),
    ...(product.color ? { color: product.color } : {}),
    ...(product.material ? { material: product.material } : {}),
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'BRL',
      price: product.price.toFixed(2),
      ...(product.priceValidUntil ? { priceValidUntil: product.priceValidUntil.slice(0, 10) } : {}),
      availability: product.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@type': 'Organization', name: 'Óticas Brasil', url: base },
    },
    ...(product.rating && product.reviewCount > 0 ? {
      aggregateRating: { '@type': 'AggregateRating', ratingValue: product.rating, reviewCount: product.reviewCount },
    } : {}),
  };
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Início', item: base },
      ...(category ? [{ '@type': 'ListItem', position: 2, name: category.name, item: `${base}${category.path}` }] : []),
      { '@type': 'ListItem', position: category ? 3 : 2, name: product.name, item: url },
    ],
  };

  return (
    <>
      <JsonLd data={productData} />
      <JsonLd data={breadcrumb} />
      <SeoContent>
        <nav aria-label="Navegação">
          <a href="/">Início</a>
          {category && <> › <a href={category.path}>{category.name}</a></>}
        </nav>
        <article>
          <h1>{product.name}</h1>
          <p>Marca: {product.brand}</p>
          <p>
            {product.originalPrice ? <>De {brl(product.originalPrice)} por </> : null}
            {brl(product.price)} — {product.inStock ? 'em estoque' : 'indisponível no momento'}
          </p>
          <p>{product.description}</p>
          {product.images[0] && <img src={product.images[0]} alt={product.name} />}
        </article>
      </SeoContent>
      <SiteRoute name="product" />
    </>
  );
}
