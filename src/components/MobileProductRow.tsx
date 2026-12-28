import React, { useRef, useState } from 'react';
import { useNavigate } from '../lib/navigation';
import { productPath } from '../lib/productUrl';
import { EyewearProduct } from '../types';
import { CompactProductCard, ProductCard } from './ProductCard';
import { Countdown } from './ProductPromotions';
import { useIsWide } from '../lib/useMedia';

/* Fileira que se arrasta para o lado: 1 card e meio na tela (o pedaço do segundo mostra que dá para arrastar);
   no computador usa o mesmo card (e tamanho) das outras vitrines da home, com troca de foto ao passar o mouse;
   carrega mais 10 quando chega perto do fim e termina com "Ver todas" */
export const MobileProductRow: React.FC<{ title: string; subtitle?: string; products: EyewearProduct[]; morePath?: string; pixDiscountPercent: number; className?: string; onGoToCheckoutWithProduct?: (product: EyewearProduct) => void; endsAt?: string | null; /** Sem cabeçalho (quem usa já tem título): no computador as setas ficam sobre as pontas da fileira */ bare?: boolean; /** Duas linhas de produtos, uma embaixo da outra (com poucos produtos continua uma só) */ twoRows?: boolean }> = ({
  title, subtitle, products, morePath, pixDiscountPercent, className = 'mt-5', onGoToCheckoutWithProduct, endsAt = null, bare = false, twoRows = false,
}) => {
  const openProduct = (item: EyewearProduct) => navigate(productPath(item));
  const navigate = useNavigate();
  const isWide = useIsWide();
  const [visibleCount, setVisibleCount] = useState(twoRows ? 20 : 10);
  // 7 produtos + "Ver todas" já fecham as duas linhas de 4 do computador
  const stacked = twoRows && products.length >= 7;
  const cardWidth = stacked ? '' : 'w-[62vw] max-w-[280px] sm:max-w-none sm:w-[calc(50%_-_0.5rem)] lg:w-[calc(33.333%_-_0.667rem)] xl:w-[calc(25%_-_0.75rem)]';
  const rowRef = useRef<HTMLDivElement>(null);
  // Computador: setas para passar a fileira (no celular é só arrastar)
  const slide = (direction: 1 | -1) => {
    const row = rowRef.current;
    if (row) row.scrollBy({ left: direction * row.clientWidth * 0.8, behavior: 'smooth' });
  };
  if (!products.length) return null;
  return (
    <section className={`${className} ${bare ? 'relative' : ''}`}>
      {!bare && (title || morePath) && (
        <div className="flex items-end justify-between gap-3 px-4 pb-2 sm:px-0 sm:pb-3">
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-x-3 gap-y-1 break-words text-base sm:text-2xl font-bold text-[#061748]">
              {title}
              {/* Prazo real da oferta relâmpago dos produtos da fileira (sem oferta com prazo, sem contador) */}
              {endsAt && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-[#d92d20] px-2 py-0.5 text-[11px] sm:text-sm font-bold text-white">
                  <span className="material-symbols-outlined text-[14px] sm:text-[16px]">timer</span>
                  Termina em <Countdown endsAt={endsAt} className="font-black" />
                </span>
              )}
            </h2>
            {subtitle && <p className="mt-0.5 line-clamp-2 break-words text-[11px] sm:text-sm text-[#45464f]">{subtitle}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {morePath && (
              <button type="button" onClick={() => navigate(morePath)} className="shrink-0 text-xs sm:text-sm font-bold text-[#4156b8] cursor-pointer sm:mr-2 sm:hover:underline">
                Ver todas
              </button>
            )}
            {[-1, 1].map((direction) => (
              <button
                key={direction}
                type="button"
                onClick={() => slide(direction as 1 | -1)}
                aria-label={direction < 0 ? 'Produtos anteriores' : 'Próximos produtos'}
                className="hidden h-9 w-9 items-center justify-center rounded-full border border-[#dfe3ea] bg-white text-[#061748] shadow-sm transition-colors hover:border-[#4156b8] hover:text-[#4156b8] sm:flex cursor-pointer"
              >
                <span className="material-symbols-outlined text-[22px]">{direction < 0 ? 'chevron_left' : 'chevron_right'}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div
        ref={rowRef}
        onScroll={(event) => {
          const row = event.currentTarget;
          if (visibleCount < products.length && row.scrollLeft + row.clientWidth > row.scrollWidth - row.clientWidth) {
            setVisibleCount((count) => Math.min(products.length, count + 10));
          }
        }}
        className={`${stacked ? 'grid grid-flow-col grid-rows-2 auto-cols-[min(62vw,280px)] sm:auto-cols-[calc(50%_-_0.5rem)] lg:auto-cols-[calc(33.333%_-_0.667rem)] xl:auto-cols-[calc(25%_-_0.75rem)]' : 'flex'} snap-x snap-mandatory scroll-px-3 gap-2.5 overflow-x-auto px-3 pb-2 sm:scroll-px-0 sm:gap-4 sm:px-0 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}
      >
        {products.slice(0, visibleCount).map((product) => (
          <div key={product.id} className={`flex min-w-0 ${cardWidth} shrink-0 snap-start`}>
            {isWide ? (
              <div className="w-full">
                <ProductCard product={product} pixDiscountPercent={pixDiscountPercent} onSelectProduct={openProduct} onGoToCheckoutWithProduct={onGoToCheckoutWithProduct ?? openProduct} className="h-full" />
              </div>
            ) : (
              <div className="flex w-full">
                <CompactProductCard product={product} pixDiscountPercent={pixDiscountPercent} onSelectProduct={openProduct} />
              </div>
            )}
          </div>
        ))}
        {morePath && visibleCount >= products.length && (
          <button
            type="button"
            onClick={() => navigate(morePath)}
            className={`flex ${cardWidth} ${stacked && products.length % 2 === 0 ? 'row-span-2' : ''} shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#c6c9d2] bg-white text-sm font-bold text-[#4156b8] cursor-pointer`}
          >
            <span className="material-symbols-outlined text-[28px]">arrow_forward</span>
            Ver todas
          </button>
        )}
      </div>
      {bare && isWide && products.length > 2 && [-1, 1].map((direction) => (
        <button
          key={direction}
          type="button"
          onClick={() => slide(direction as 1 | -1)}
          aria-label={direction < 0 ? 'Produtos anteriores' : 'Próximos produtos'}
          className={`absolute ${stacked ? 'top-1/2 -translate-y-1/2' : 'top-24'} z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#061748] shadow-lg ring-1 ring-[#061748]/10 transition-colors hover:bg-[#d6e82a] cursor-pointer ${direction < 0 ? '-left-4' : '-right-4'}`}
        >
          <span className="material-symbols-outlined text-[24px]">{direction < 0 ? 'chevron_left' : 'chevron_right'}</span>
        </button>
      ))}
    </section>
  );
};
