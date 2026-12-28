import React, { memo, useCallback, useLayoutEffect, useRef } from 'react';
import type { EyewearProduct } from '../types';

/* O catálogo é remontado a cada atualização da loja: o mesmo produto chega como outro objeto. Compara o conteúdo. */
const sameProduct = (a: EyewearProduct, b: EyewearProduct) => a === b || (a.id === b.id && JSON.stringify(a) === JSON.stringify(b));

interface CardActions {
  product: EyewearProduct;
  onSelectProduct: (product: EyewearProduct) => void;
  onGoToCheckoutWithProduct?: (product: EyewearProduct) => void;
}

/* Card que só se redesenha quando algo que ele mostra muda. As ações chegam novas a cada desenho da página;
   aqui viram funções fixas que chamam sempre a versão mais recente. */
export const memoCard = <P extends CardActions>(Card: React.ComponentType<P>): React.FC<P> => {
  const Memoized = memo(Card, (previous, next) => {
    const keys = new Set([...Object.keys(previous), ...Object.keys(next)]) as Set<keyof P>;
    for (const key of keys) {
      if (key === 'product' ? !sameProduct(previous.product, next.product) : !Object.is(previous[key], next[key])) return false;
    }
    return true;
  }) as unknown as React.ComponentType<P>;

  return function StableCard(props: P) {
    const latest = useRef(props);
    useLayoutEffect(() => { latest.current = props; });
    const select = useCallback((product: EyewearProduct) => latest.current.onSelectProduct(product), []);
    const checkout = useCallback((product: EyewearProduct) => latest.current.onGoToCheckoutWithProduct?.(product), []);
    return <Memoized {...props} onSelectProduct={select} onGoToCheckoutWithProduct={checkout} />;
  };
};
