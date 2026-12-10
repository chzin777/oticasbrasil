'use client';

import { createContext, useContext, type ReactNode } from 'react';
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
  | 'taxas'
  | 'privacy'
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

// A loja usa localStorage, canvas e animações no carregamento: renderiza só no navegador.
export const ClientApp = dynamic(() => import('./AppRoot'), { ssr: false });
export const AdminRoute = dynamic(() => import('./views/AdminPage'), { ssr: false });
