import { SiteRoute } from '../../src/siteRoutes';

export const metadata = { title: 'Minhas compras', robots: { index: false } };

export default function Page() {
  return <SiteRoute name="orders" />;
}
