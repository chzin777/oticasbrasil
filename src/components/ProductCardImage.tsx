import React from 'react';
import type { EyewearProduct } from '../types';

/* Foto do card: ao passar o mouse troca para a foto do produto no rosto (hoverImage), como no site antigo.
   O pai precisa ser `relative` e ter a classe `group`. */
export const ProductCardImage: React.FC<{ product: EyewearProduct; className?: string }> = ({
  product,
  className = 'w-full h-full object-cover group-hover:scale-105 transition-transform duration-500',
}) => {
  const hover = product.hoverImage && product.hoverImage !== product.image ? product.hoverImage : '';
  return (
    <>
      <img
        src={product.image}
        alt={product.name}
        loading="lazy"
        decoding="async"
        className={hover ? `${className} transition-opacity duration-300 group-hover:opacity-0` : className}
      />
      {hover && (
        <img
          src={hover}
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        />
      )}
    </>
  );
};
