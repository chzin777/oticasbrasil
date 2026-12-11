import type { Metadata } from 'next';
import { SiteRoute } from '../../src/siteRoutes';
import { CatalogSeo } from '../../src/lib/CatalogSeo';

const title = 'Óculos Ray-Ban Meta';
const description = 'Óculos inteligentes Ray-Ban Meta com câmera, áudio e assistente, na Óticas Brasil. Compre online com garantia ou experimente em uma de nossas lojas.';

export const metadata: Metadata = {
  title: `${title} | Óticas Brasil`,
  description,
  alternates: { canonical: '/rayban-meta' },
  openGraph: { title: `${title} | Óticas Brasil`, description, url: '/rayban-meta', type: 'website', siteName: 'Óticas Brasil', locale: 'pt_BR' },
};

export default function Page() {
  return (
    <>
      <CatalogSeo title={title} intro={description} path="/rayban-meta" categories={['rayban-meta']} />
      <SiteRoute name="rayban" />
    </>
  );
}
