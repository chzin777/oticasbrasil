import { useSyncExternalStore } from 'react';

/* Tamanho da tela em JavaScript, para montar só a versão que aparece (celular ou computador) em vez de esconder a outra por CSS */
const mediaHook = (query: string) => {
  const subscribe = (onChange: () => void) => {
    const media = window.matchMedia(query);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  };
  return () => useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
};

/* Mesmo corte do "sm:" do Tailwind */
export const useIsWide = mediaHook('(min-width: 640px)');
/* Aparelho com mouse (no toque não existe "passar o mouse") */
export const useCanHover = mediaHook('(hover: hover)');
