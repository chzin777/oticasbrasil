import { SeoContent } from '../siteRoutes';
import { JsonLd } from './jsonLd';
import { fetchSeoProducts, siteUrl } from './seoServer';

/* Vitrine para buscadores: título, texto, marcas e links de todos os produtos da categoria no HTML do servidor,
   mais a lista (ItemList) em dados estruturados. A loja mostra o mesmo conteúdo depois de carregar. */
export async function CatalogSeo({ title, intro, path, categories }: { title: string; intro: string; path: string; categories?: string[] }) {
  const [base, all] = await Promise.all([siteUrl(), fetchSeoProducts()]);
  const products = categories ? all.filter((product) => categories.includes(product.category)) : all;
  const brands = [...new Set(products.map((product) => product.brand))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const url = `${base}${path}`;

  return (
    <>
      <JsonLd data={{
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        description: intro,
        url,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: products.length,
          itemListElement: products.slice(0, 100).map((product, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            url: `${base}${product.path}`,
            name: product.name,
          })),
        },
      }} />
      <JsonLd data={{
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Início', item: base },
          { '@type': 'ListItem', position: 2, name: title, item: url },
        ],
      }} />
      <SeoContent>
        <h1>{title}</h1>
        <p>{intro}</p>
        {brands.length > 0 && <p>Marcas: {brands.join(', ')}.</p>}
        <ul>
          {products.map((product) => (
            <li key={product.id}>
              <a href={product.path}>{product.name}</a> — {product.price.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
            </li>
          ))}
        </ul>
      </SeoContent>
    </>
  );
}
