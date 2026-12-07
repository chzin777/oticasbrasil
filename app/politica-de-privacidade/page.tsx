import type { Metadata } from 'next';
import { SiteRoute } from '../../src/siteRoutes';

export const metadata: Metadata = {
  title: 'Política de Privacidade | Óticas Brasil',
  description: 'Como a Óticas Brasil coleta, usa e protege seus dados pessoais, conforme a LGPD.',
  alternates: { canonical: '/politica-de-privacidade' },
};

export default function Page() {
  return <SiteRoute name="privacy" />;
}
