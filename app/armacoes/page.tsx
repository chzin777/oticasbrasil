import type { Metadata } from 'next';
import { SiteRoute } from '../../src/siteRoutes';

export const metadata: Metadata = {
  title: 'Armações de Grau | Óticas Brasil',
  description: 'Armações de grau das melhores marcas, com garantia e retirada em uma das lojas Óticas Brasil.',
  alternates: { canonical: '/armacoes' },
};

export default function Page() {
  return <SiteRoute name="frames" />;
}
