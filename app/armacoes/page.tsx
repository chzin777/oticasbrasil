import type { Metadata } from 'next';
import { SiteRoute } from '../../src/siteRoutes';
import { CatalogSeo } from '../../src/lib/CatalogSeo';

const title = 'Armações de Óculos de Grau';
const description = 'Armações de óculos de grau originais das melhores marcas, em acetato e metal, com garantia. Compre online com entrega para todo o Brasil ou retire em uma das lojas Óticas Brasil.';

export const metadata: Metadata = {
  title: `${title} | Óticas Brasil`,
  description,
  alternates: { canonical: '/armacoes' },
  openGraph: { title: `${title} | Óticas Brasil`, description, url: '/armacoes', type: 'website', siteName: 'Óticas Brasil', locale: 'pt_BR' },
};

export default function Page() {
  return (
    <>
      <CatalogSeo title={title} intro={description} path="/armacoes" categories={['armacoes']} />
      <SiteRoute name="frames" />
    </>
  );
}
