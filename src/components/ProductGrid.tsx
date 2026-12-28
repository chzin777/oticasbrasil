import React, { useEffect, useRef, useState } from 'react';
import type { EyewearProduct } from '../types';
import { ProductCard } from './ProductCard';

const STEP = 24;

/* Quantos cards cada listagem já tinha aberto: ao voltar da página do produto, a lista tem a mesma altura e a posição se mantém */
const opened = new Map<string, number>();
const listKey = () => window.location.pathname + window.location.search;

/* Grade das listagens: começa com 24 cards e abre mais 24 bem antes de a rolagem chegar ao fim */
export const ProductGrid: React.FC<{
  products: EyewearProduct[];
  pixDiscountPercent: number;
  onSelectProduct: (product: EyewearProduct) => void;
  onGoToCheckoutWithProduct: (product: EyewearProduct) => void;
}> = ({ products, pixDiscountPercent, onSelectProduct, onGoToCheckoutWithProduct }) => {
  const [key] = useState(listKey);
  const [count, setCount] = useState(() => opened.get(key) ?? STEP);
  const endRef = useRef<HTMLDivElement>(null);
  const hasMore = count < products.length;

  useEffect(() => { opened.set(key, count); }, [key, count]);

  // Refeito a cada leva: se o fim continuar perto da tela, abre a próxima
  useEffect(() => {
    const end = endRef.current;
    if (!hasMore || !end) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setCount((current) => current + STEP);
    }, { rootMargin: '1200px 0px' });
    observer.observe(end);
    return () => observer.disconnect();
  }, [hasMore, count]);

  return (
    <>
      <div className="-mx-2 grid grid-cols-2 sm:mx-0 xl:grid-cols-3 2xl:grid-cols-4 gap-2 sm:gap-4 xl:gap-5">
        {products.slice(0, count).map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            pixDiscountPercent={pixDiscountPercent}
            onSelectProduct={onSelectProduct}
            onGoToCheckoutWithProduct={onGoToCheckoutWithProduct}
            showListActions
          />
        ))}
      </div>
      {hasMore && <div ref={endRef} className="h-px" aria-hidden="true" />}
    </>
  );
};
