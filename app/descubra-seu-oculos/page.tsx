import type { Metadata } from 'next';
import { SiteRoute } from '../../src/siteRoutes';

export const metadata: Metadata = {
  title: 'Descubra seu óculos | Óticas Brasil',
  description: 'Responda 4 perguntas rápidas e veja os óculos que combinam com o seu rosto, o seu estilo e o seu orçamento.',
  alternates: { canonical: '/descubra-seu-oculos' },
};

export default function Page() {
  return <SiteRoute name="quiz" />;
}
