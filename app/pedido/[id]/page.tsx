import type { Metadata } from 'next';
import { SiteRoute } from '../../../src/siteRoutes';

export const metadata: Metadata = { title: 'Seu pedido', robots: { index: false }, referrer: 'no-referrer' };

export default function Page() {
  return <SiteRoute name="guestOrder" />;
}
