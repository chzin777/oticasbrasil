import type { Metadata } from 'next';
import { SiteRoute } from '../../src/siteRoutes';

export const metadata: Metadata = {
  title: 'Trocas e Devoluções | Óticas Brasil',
  description: 'Troque ou devolva sua compra da loja online da Óticas Brasil em até 30 dias após o recebimento.',
  alternates: { canonical: '/trocas-e-devolucoes' },
};

export default function Page() {
  return <SiteRoute name="returnsPolicy" />;
}
