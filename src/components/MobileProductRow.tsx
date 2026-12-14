import React, { useState } from 'react';
import { useNavigate } from '../lib/navigation';
import { productPath } from '../lib/productUrl';
import { EyewearProduct } from '../types';
import { CompactProductCard } from './ProductCard';

/* Fileira que se arrasta para o lado: 2 cards e meio na tela (o pedaço do terceiro mostra que dá para arrastar);
   carrega mais 10 quando chega perto do fim e termina com "Ver todas" */
export const MobileProductRow: React.FC<{ title: string; subtitle?: string; products: EyewearProduct[]; morePath?: string; pixDiscountPercent: number; className?: string }> = ({
  title, subtitle, products, morePath, pixDiscountPercent, className = 'mt-5',
}) => {
  const navigate = useNavigate();
  const [visibleCount, setVisibleCount] = useState(10);
  if (!products.length) return null;
  return (
    <section className={className}>
      {(title || morePath) && (
        <div className="flex items-end justify-between gap-3 px-4 pb-2">
          <div className="min-w-0">
            <h2 className="break-words text-base font-bold text-[#061748]">{title}</h2>
            {subtitle && <p className="mt-0.5 line-clamp-2 break-words text-[11px] text-[#45464f]">{subtitle}</p>}
          </div>
          {morePath && (
            <button type="button" onClick={() => navigate(morePath)} className="shrink-0 text-xs font-bold text-[#4156b8] cursor-pointer">
              Ver todas
            </button>
          )}
        </div>
      )}
      <div
        onScroll={(event) => {
          const row = event.currentTarget;
          if (visibleCount < products.length && row.scrollLeft + row.clientWidth > row.scrollWidth - row.clientWidth) {
            setVisibleCount((count) => Math.min(products.length, count + 10));
          }
        }}
        className="flex snap-x snap-mandatory scroll-px-3 gap-2.5 overflow-x-auto px-3 pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {products.slice(0, visibleCount).map((product) => (
          <div key={product.id} className="flex w-[38vw] max-w-[190px] shrink-0 snap-start">
            <CompactProductCard product={product} pixDiscountPercent={pixDiscountPercent} onSelectProduct={(item) => navigate(productPath(item))} />
          </div>
        ))}
        {morePath && visibleCount >= products.length && (
          <button
            type="button"
            onClick={() => navigate(morePath)}
            className="flex w-[38vw] max-w-[190px] shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#c6c9d2] bg-white text-sm font-bold text-[#4156b8] cursor-pointer"
          >
            <span className="material-symbols-outlined text-[28px]">arrow_forward</span>
            Ver todas
          </button>
        )}
      </div>
    </section>
  );
};
