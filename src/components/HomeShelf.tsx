import React, { useEffect, useRef, useState } from 'react';
import { EyewearProduct } from '../types';
import type { HomeProductList } from '../lib/siteStore';
import { useCardInstallmentPlan } from '../lib/storeSettings';

interface HomeShelfProps {
  list: HomeProductList;
  products: EyewearProduct[];
  pixDiscountPercent: number;
  onSelectProduct: (product: EyewearProduct) => void;
  onGoToCheckoutWithProduct: (product: EyewearProduct) => void;
  /** section = título grande centralizado; row = fileira dentro de uma seção (título pequeno à esquerda) */
  variant?: 'section' | 'row';
  /** Dentro de uma coluna que já tem margem (ex.: página Todos os produtos): sem padding lateral */
  flush?: boolean;
}

const brl = (value: number) => value.toFixed(2).replace('.', ',');

/* Vitrine da home: cada produto aparece uma única vez; com poucos itens a fileira fica centralizada
   (margens automáticas no primeiro/último card) e, se não couber na tela, rola na horizontal. */
export const HomeShelf: React.FC<HomeShelfProps> = ({
  list,
  products,
  pixDiscountPercent,
  onSelectProduct,
  onGoToCheckoutWithProduct,
  variant = 'section',
  flush = false,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const cardPlan = useCardInstallmentPlan();

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const measure = () => setOverflowing(track.scrollWidth > track.clientWidth + 4);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => observer.disconnect();
  }, [products.length]);

  const scroll = (direction: 'left' | 'right') => {
    const track = trackRef.current;
    if (!track) return;
    const card = track.firstElementChild as HTMLElement | null;
    const step = ((card?.getBoundingClientRect().width ?? 280) + 16) * 2;
    track.scrollBy({ left: direction === 'right' ? step : -step, behavior: 'smooth' });
  };

  if (products.length === 0) return null;
  const isRow = variant === 'row';

  return (
    // w-full: dentro da coluna flex da home, sem largura explícita a vitrine encolhia e os cards (em %) ficavam finos
    <div className={`relative z-10 w-full max-w-[1440px] mx-auto ${flush ? '' : 'px-4 sm:px-8 md:px-12'}`}>
      <div className={isRow ? 'mb-4 flex flex-wrap items-center justify-between gap-3' : 'mb-8 flex flex-col items-center text-center gap-2'}>
        {isRow ? (
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#061748] uppercase tracking-wide">{list.title}</h3>
            {list.subtitle && <p className="text-xs text-[#45464f] mt-1">{list.subtitle}</p>}
          </div>
        ) : (
          <>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#061748] tracking-tight">{list.title}</h2>
            {list.subtitle && <p className="text-xs text-[#45464f] max-w-2xl">{list.subtitle}</p>}
          </>
        )}
        {overflowing && (
          <div className={`flex items-center gap-1${isRow ? '' : ' mt-2'}`}>
            <button
              type="button"
              onClick={() => scroll('left')}
              className="w-8 h-8 rounded-full bg-[#f2f4f6] hover:bg-[#061748] hover:text-white text-[#061748] flex items-center justify-center transition-all cursor-pointer"
              aria-label="Rolar para esquerda"
            >
              <span className="material-symbols-outlined text-[18px]">chevron_left</span>
            </button>
            <button
              type="button"
              onClick={() => scroll('right')}
              className="w-8 h-8 rounded-full bg-[#f2f4f6] hover:bg-[#061748] hover:text-white text-[#061748] flex items-center justify-center transition-all cursor-pointer"
              aria-label="Rolar para direita"
            >
              <span className="material-symbols-outlined text-[18px]">chevron_right</span>
            </button>
          </div>
        )}
      </div>

      <div
        ref={trackRef}
        className="flex overflow-x-auto snap-x snap-mandatory gap-4 pb-4 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*:first-child]:ml-auto [&>*:last-child]:mr-auto"
      >
        {products.map((product) => {
          const original = product.originalPrice || product.price;
          const pixPrice = product.price * (1 - pixDiscountPercent / 100);
          const discountPct = original > product.price ? Math.round(((original - product.price) / original) * 100) : 0;
          return (
            <div
              key={product.id}
              className="group flex-none w-[min(86vw,300px)] sm:w-[calc(50%_-_0.5rem)] xl:w-[calc(33.333%_-_0.667rem)] 2xl:w-[calc(25%_-_0.75rem)] snap-start bg-white rounded-2xl overflow-hidden border border-[#eceef0] hover:border-[#C4D600]/40 hover:shadow-xl transition-all duration-300 flex flex-col"
            >
              <div className="aspect-[4/3] overflow-hidden bg-[#eceef0] relative cursor-pointer" onClick={() => onSelectProduct(product)}>
                {discountPct > 0 && (
                  <span className="absolute top-3 left-3 z-10 bg-[#C4D600] text-[#061748] text-[9px] font-black uppercase tracking-wider px-2 py-1 rounded-full shadow-md">
                    -{discountPct}%
                  </span>
                )}
                <img
                  src={product.image}
                  alt={product.name}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-contain p-2 group-hover:scale-105 transition-transform duration-500"
                />
              </div>
              <div className="p-5 flex flex-col flex-1">
                <p className="text-[10px] text-[#45464f] mb-1 uppercase tracking-wide">{product.brand}</p>
                <h3
                  className="text-base font-bold text-[#061748] mb-3 truncate cursor-pointer hover:text-[#4156b8] transition-colors"
                  onClick={() => onSelectProduct(product)}
                >
                  {product.name}
                </h3>
                <div className="mt-auto space-y-2">
                  {discountPct > 0 && (
                    <p className="text-xs text-[#8a8d96] line-through">De R$ {brl(original)}</p>
                  )}
                  <div className="flex items-baseline gap-2">
                    <span className="text-xl font-black text-[#061748]">R$ {brl(pixPrice)}</span>
                    <span className="text-[11px] text-[#45464f]">à vista no PIX</span>
                  </div>
                  {cardPlan(product.price) && (
                    <p className="text-xs text-[#4156b8] font-semibold">ou {cardPlan(product.price)?.count}x de R$ {cardPlan(product.price)?.value} sem juros</p>
                  )}
                  <div className="flex gap-2 pt-3">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onGoToCheckoutWithProduct(product); }}
                      className="flex-[2] bg-[#061748] text-white text-sm font-bold py-3 rounded-lg hover:bg-[#0a2060] active:scale-95 transition-all cursor-pointer"
                    >
                      Comprar Agora
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onSelectProduct(product); }}
                      aria-label={`Ver ${product.name}`}
                      className="flex items-center justify-center p-3 border border-[#061748] text-[#061748] rounded-lg hover:bg-[#061748] hover:text-white active:scale-95 transition-all cursor-pointer"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
