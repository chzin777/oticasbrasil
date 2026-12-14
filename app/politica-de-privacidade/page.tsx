import type { Metadata } from 'next';
import { SeoContent, SiteRoute } from '../../src/siteRoutes';
import { PrivacyPolicyPage } from '../../src/views/PrivacyPolicyPage';

export const metadata: Metadata = {
  title: 'Política de Privacidade | Óticas Brasil',
  description: 'Como a Óticas Brasil coleta, usa e protege seus dados pessoais, conforme a LGPD.',
  alternates: { canonical: '/politica-de-privacidade' },
};

export default function Page() {
  // Texto completo no HTML do servidor: o Google (Merchant Center) lê a política sem rodar a loja
  return (
    <>
      <SeoContent>
        <PrivacyPolicyPage />
      </SeoContent>
      <SiteRoute name="privacy" />
    </>
  );
}
