import type { Metadata } from 'next';
import { SiteRoute } from '../../src/siteRoutes';

export const metadata: Metadata = {
  title: 'Todos os Produtos | Óticas Brasil',
  description: 'Veja todos os óculos de sol e armações de grau disponíveis na loja online da Óticas Brasil.',
  alternates: { canonical: '/todos-os-produtos' },
};

export default function Page() {
  return <SiteRoute name="allProducts" />;
}
