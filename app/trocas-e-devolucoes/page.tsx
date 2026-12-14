import type { Metadata } from 'next';
import { SeoContent, SiteRoute } from '../../src/siteRoutes';
import { ReturnsPolicyPage } from '../../src/views/ReturnsPolicyPage';

export const metadata: Metadata = {
  title: 'Trocas e Devoluções | Óticas Brasil',
  description: 'Troque ou devolva sua compra da loja online da Óticas Brasil em até 30 dias após o recebimento.',
  alternates: { canonical: '/trocas-e-devolucoes' },
};

export default function Page() {
  // Texto completo no HTML do servidor: o Google (Merchant Center) lê a política sem rodar a loja
  return (
    <>
      <SeoContent>
        <ReturnsPolicyPage />
      </SeoContent>
      <SiteRoute name="returnsPolicy" />
    </>
  );
}
