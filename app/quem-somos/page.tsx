import type { Metadata } from 'next';
import { SiteRoute } from '../../src/siteRoutes';

export const metadata: Metadata = {
  title: 'Quem Somos | Óticas Brasil',
  description: 'Conheça a Óticas Brasil: lojas próprias, atendimento especializado e laboratório óptico.',
  alternates: { canonical: '/quem-somos' },
};

export default function Page() {
  return <SiteRoute name="about" />;
}
