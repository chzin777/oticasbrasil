import type { Metadata } from 'next';
import { SiteRoute } from '../../src/siteRoutes';

export const metadata: Metadata = {
  title: 'Óculos de Sol | Óticas Brasil',
  description: 'Óculos de sol originais das melhores marcas, com proteção UV, garantia e retirada em loja.',
  alternates: { canonical: '/oculos-de-sol' },
};

export default function Page() {
  return <SiteRoute name="sunglasses" />;
}
