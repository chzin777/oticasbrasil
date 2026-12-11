import type { Metadata } from 'next';
import { SiteRoute } from '../../src/siteRoutes';
import { CatalogSeo } from '../../src/lib/CatalogSeo';

const title = 'Óculos de Sol Originais';
const description = 'Óculos de sol originais Ray-Ban, Oakley, Vogue, Versace, Dolce & Gabbana e outras grandes marcas, com proteção UV e garantia. Compre online com entrega para todo o Brasil ou retire na loja.';

export const metadata: Metadata = {
  title: `${title} | Óticas Brasil`,
  description,
  alternates: { canonical: '/oculos-de-sol' },
  openGraph: { title: `${title} | Óticas Brasil`, description, url: '/oculos-de-sol', type: 'website', siteName: 'Óticas Brasil', locale: 'pt_BR' },
};

export default function Page() {
  return (
    <>
      <CatalogSeo title={title} intro={description} path="/oculos-de-sol" categories={['oculos-de-sol']} />
      <SiteRoute name="sunglasses" />
    </>
  );
}
