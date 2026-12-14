import React from 'react';
import type { EyewearProduct } from '../types';

/* Foto do card: ao passar o mouse troca para a foto do produto no rosto (hoverImage), como no site antigo.
   O pai precisa ser `relative` e ter a classe `group`. `preview` = foto de outra cor do modelo (mouse sobre a bolinha da cor). */
export const ProductCardImage: React.FC<{ product: EyewearProduct; className?: string; preview?: string | null }> = ({
  product,
  className = 'w-full h-full object-cover group-hover:scale-105 transition-transform duration-500',
  preview = null,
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
      {preview && preview !== product.image && (
        <img
          src={preview}
          alt=""
          aria-hidden="true"
          decoding="async"
          className="pointer-events-none absolute inset-0 z-[1] h-full w-full bg-white object-cover"
        />
      )}
    </>
  );
};
