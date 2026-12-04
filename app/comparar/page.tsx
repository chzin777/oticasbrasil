import type { Metadata } from 'next';
import { SiteRoute } from '../../src/siteRoutes';

export const metadata: Metadata = {
  title: 'Comparar produtos | Óticas Brasil',
  robots: { index: false },
};

export default function Page() {
  return <SiteRoute name="compare" />;
}
