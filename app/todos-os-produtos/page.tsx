import type { Metadata } from 'next';
import { SiteRoute } from '../../src/siteRoutes';
import { CatalogSeo } from '../../src/lib/CatalogSeo';

const title = 'Óculos de Sol e Armações de Grau';
const description = 'Todos os óculos de sol e armações de grau originais da Óticas Brasil em um só lugar, com garantia, parcelamento e entrega para todo o Brasil.';

export const metadata: Metadata = {
  title: `${title} | Óticas Brasil`,
  description,
  alternates: { canonical: '/todos-os-produtos' },
  openGraph: { title: `${title} | Óticas Brasil`, description, url: '/todos-os-produtos', type: 'website', siteName: 'Óticas Brasil', locale: 'pt_BR' },
};

export default function Page() {
  return (
    <>
      <CatalogSeo title={title} intro={description} path="/todos-os-produtos" />
      <SiteRoute name="allProducts" />
    </>
  );
}
