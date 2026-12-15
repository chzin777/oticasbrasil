import type { SiteRouteName } from '../siteRoutes';

/* Páginas que a loja já sabe montar sozinha: o clique troca a tela na hora, sem esperar o servidor.
   As demais (login, conta, pedidos, políticas...) seguem pela navegação normal do Next.
   Os títulos repetem os de app/<rota>/page.tsx, que valem para o acesso direto e para os buscadores. */
const DEFAULT_TITLE = 'Óticas Brasil | Óculos de Sol e Armações de Grau Originais';

const CLIENT_ROUTES: Record<string, { name: SiteRouteName; title: string }> = {
  '/': { name: 'home', title: DEFAULT_TITLE },
  '/todos-os-produtos': { name: 'allProducts', title: 'Óculos de Sol e Armações de Grau | Óticas Brasil' },
  '/armacoes': { name: 'frames', title: 'Armações de Óculos de Grau | Óticas Brasil' },
  '/oculos-de-sol': { name: 'sunglasses', title: 'Óculos de Sol Originais | Óticas Brasil' },
  '/rayban-meta': { name: 'rayban', title: 'Óculos Ray-Ban Meta | Óticas Brasil' },
  '/quem-somos': { name: 'about', title: 'Quem Somos | Óticas Brasil' },
  '/descubra-seu-oculos': { name: 'quiz', title: 'Descubra seu óculos | Óticas Brasil' },
  '/comparar': { name: 'compare', title: 'Comparar produtos | Óticas Brasil' },
  '/lista-de-desejos': { name: 'wishlist', title: DEFAULT_TITLE },
  '/checkout': { name: 'checkout', title: DEFAULT_TITLE },
};

export const productSlugFromPath = (pathname: string): string => {
  const slug = pathname.split('/')[2] || '';
  try { return decodeURIComponent(slug); } catch { return slug; }
};

export const clientRouteName = (pathname: string): SiteRouteName | null =>
  (/^\/produto\/[^/]+$/.test(pathname) ? 'product' : CLIENT_ROUTES[pathname]?.name ?? null);

/* Título da aba; o do produto quem põe é a página dele */
export const clientRouteTitle = (pathname: string): string | null => CLIENT_ROUTES[pathname]?.title ?? null;
