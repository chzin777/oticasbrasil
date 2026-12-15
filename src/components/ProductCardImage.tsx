import React from 'react';
import type { EyewearProduct } from '../types';
import { FramedProductImage } from './FramedProductImage';
import { photo } from '../lib/photo';
import { useCanHover } from '../lib/useMedia';

/* Foto do card, padronizada (óculos inteiro, centralizado e do mesmo tamanho em todos os cards). Ao passar o mouse troca
   para a foto do produto no rosto (hoverImage), como no site antigo. O pai precisa ser `relative` e `overflow-hidden`, ter a
   classe `group` e a proporção `ratio`. `preview` = foto de outra cor do modelo (mouse sobre a bolinha da cor). */
export const ProductCardImage: React.FC<{ product: EyewearProduct; className?: string; preview?: string | null; ratio?: number }> = ({
  product,
  className = 'group-hover:scale-105 transition-transform duration-500',
  preview = null,
  ratio = 4 / 3,
}) => {
  // No toque não existe passar o mouse: a segunda foto nem é baixada
  const canHover = useCanHover();
  const hover = canHover && product.hoverImage && product.hoverImage !== product.image ? product.hoverImage : '';
  return (
    <>
      <FramedProductImage
        src={product.image}
        alt={product.name}
        ratio={ratio}
        className={hover ? `${className} transition-opacity duration-300 group-hover:opacity-0` : className}
      />
      {hover && (
        <img
          src={photo(hover, 800)}
          alt=""
          aria-hidden="true"
          loading="lazy"
          fetchPriority="low"
          decoding="async"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        />
      )}
      {preview && preview !== product.image && (
        <span className="pointer-events-none absolute inset-0 z-[1] overflow-hidden bg-white">
          <FramedProductImage src={preview} alt="" ratio={ratio} decorative />
        </span>
      )}
    </>
  );
};
