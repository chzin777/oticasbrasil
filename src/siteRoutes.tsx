'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';

export type SiteRouteName =
  | 'home'
  | 'product'
  | 'frames'
  | 'allProducts'
  | 'about'
  | 'rayban'
  | 'sunglasses'
  | 'lenses'
  | 'wishlist'
  | 'profile'
  | 'orders'
  | 'guestOrder'
  | 'taxas'
  | 'privacy'
  | 'returnsPolicy'
  | 'referral'
  | 'login'
  | 'checkout'
  | 'compare'
  | 'quiz'
  | 'notFound';

// O estado da loja (carrinho, conta, modais) vive no layout; cada rota do Next só escolhe o que exibir.
export const SiteRoutesContext = createContext<Partial<Record<SiteRouteName, ReactNode>>>({});

export function SiteRoute({ name }: { name: SiteRouteName }) {
  const routes = useContext(SiteRoutesContext);
  return <>{routes[name] ?? null}</>;
}

/* Texto da página para buscadores (título, descrição, links): vai no HTML do servidor e some quando a loja monta,
   que então mostra o mesmo conteúdo com o visual completo */
export function SeoContent({ children }: { children: ReactNode }) {
  const routes = useContext(SiteRoutesContext);
  if (Object.keys(routes).length > 0) return null;
  return <div className="sr-only">{children}</div>;
}

// A loja usa localStorage, canvas e animações no carregamento: renderiza só no navegador.
const LazyAppRoot = dynamic(() => import('./AppRoot'), { ssr: false });

if (typeof window !== 'undefined') {
  // Aparelho fraco ou economia de dados: enfeites parados (regras .site-lite em index.css)
  const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if ((device.deviceMemory ?? 8) <= 2 || (device.hardwareConcurrency || 8) <= 2 || device.connection?.saveData) {
    document.documentElement.classList.add('site-lite');
  }
  // Baixa o código da página de entrada junto com o da loja, em vez de um depois do outro
  const { pathname } = window.location;
  if (!pathname.startsWith('/admin') && !pathname.startsWith('/comprovante')) void import('./AppRoot').catch(() => {});
  if (pathname === '/') void import('./views/HomePage').catch(() => {});
  else if (pathname.startsWith('/produto/')) void import('./views/ProductPage').catch(() => {});
  else if (['/todos-os-produtos', '/armacoes'].includes(pathname)) void import('./views/FramesPage').catch(() => {});
}

/* No servidor (e até o navegador montar) só o conteúdo da rota vai para o HTML: dados estruturados e SeoContent,
   que os buscadores leem sem rodar a loja. Depois a loja assume com o mesmo conteúdo da rota. */
export function ClientApp({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? <LazyAppRoot>{children}</LazyAppRoot> : <>{children}</>;
}
export const AdminRoute = dynamic(() => import('./views/AdminPage'), { ssr: false });
