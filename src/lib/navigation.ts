'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';

// Navegação do Next com a mesma assinatura usada pelas páginas: navigate('/rota') ou navigate(-1).
export function useNavigate() {
  const router = useRouter();
  return useCallback((to: string | number, options?: { replace?: boolean }) => {
    if (typeof to === 'number') {
      router.back();
      return;
    }
    if (options?.replace) router.replace(to);
    else router.push(to);
  }, [router]);
}
