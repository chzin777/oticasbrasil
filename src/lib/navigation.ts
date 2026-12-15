'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { clientRouteName } from './clientRoutes';

/* Da loja para uma página que ela mesma monta: só troca o endereço (o Next atualiza usePathname) e a tela muda na hora.
   Antes cada clique esperava a resposta do servidor. Painel e comprovante ficam de fora. */
const canSwapInPlace = (to: string): boolean => {
  const { pathname } = window.location;
  return !pathname.startsWith('/admin') && !pathname.startsWith('/comprovante')
    && clientRouteName(new URL(to, window.location.href).pathname) !== null;
};

// Navegação do Next com a mesma assinatura usada pelas páginas: navigate('/rota') ou navigate(-1).
export function useNavigate() {
  const router = useRouter();
  return useCallback((to: string | number, options?: { replace?: boolean }) => {
    if (typeof to === 'number') {
      router.back();
      return;
    }
    if (canSwapInPlace(to)) {
      if (options?.replace) window.history.replaceState(null, '', to);
      else window.history.pushState(null, '', to);
      return;
    }
    if (options?.replace) router.replace(to);
    else router.push(to);
  }, [router]);
}
