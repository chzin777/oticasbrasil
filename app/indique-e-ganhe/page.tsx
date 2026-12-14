import type { Metadata } from 'next';
import { SiteRoute } from '../../src/siteRoutes';

export const metadata: Metadata = {
  title: 'Indique e ganhe | Óticas Brasil',
  description: 'Indique amigos para a Óticas Brasil: eles ganham desconto na primeira compra e você ganha crédito para usar no site.',
  alternates: { canonical: '/indique-e-ganhe' },
};

export default function Page() {
  return <SiteRoute name="referral" />;
}
