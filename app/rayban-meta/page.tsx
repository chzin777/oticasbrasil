import type { Metadata } from 'next';
import { SiteRoute } from '../../src/siteRoutes';

export const metadata: Metadata = {
  title: 'Ray-Ban Meta | Óticas Brasil',
  description: 'Óculos inteligentes Ray-Ban Meta com câmera, áudio e assistente, na Óticas Brasil.',
  alternates: { canonical: '/rayban-meta' },
};

export default function Page() {
  return <SiteRoute name="rayban" />;
}
