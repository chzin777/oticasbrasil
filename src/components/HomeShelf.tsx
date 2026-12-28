import React, { useEffect, useRef, useState } from 'react';
import { EyewearProduct } from '../types';
import type { HomeProductList } from '../lib/siteStore';
import { ProductCard } from './ProductCard';
import { MobileProductRow } from './MobileProductRow';
import { useIsWide } from '../lib/useMedia';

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
  /** Destino do "Ver todas"; sem ele vale a página da origem da vitrine */
  morePath?: string;
}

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
  morePath: ownMorePath,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const [visibleCount, setVisibleCount] = useState(8);
  const isWide = useIsWide();

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const measure = () => setOverflowing(track.scrollWidth > track.clientWidth + 4);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => observer.disconnect();
  }, [products.length, isWide]);

  const scroll = (direction: 'left' | 'right') => {
    const track = trackRef.current;
    if (!track) return;
    const card = track.firstElementChild as HTMLElement | null;
    const step = ((card?.getBoundingClientRect().width ?? 280) + 16) * 2;
    track.scrollBy({ left: direction === 'right' ? step : -step, behavior: 'smooth' });
  };

  if (products.length === 0) return null;
  const isRow = variant === 'row';
  const rows = Math.min(3, Math.max(1, list.rows ?? 1));
  const morePath = ownMorePath ?? MORE_PATHS[list.source] ?? '/todos-os-produtos';

  /* Celular: fileira de cards compactos que se arrasta para o lado (igual às Ofertas do dia do topo) */
  if (!isWide) {
    return (
      <div className="offscreen-shelf relative z-10 w-full">
        <MobileProductRow title={list.title} subtitle={list.subtitle} products={products} morePath={morePath} pixDiscountPercent={pixDiscountPercent} className="" />
      </div>
    );
  }

  return (
    <>
    {/* w-full: dentro da coluna flex da home, sem largura explícita a vitrine encolhia e os cards (em %) ficavam finos */}
    <div className={`offscreen-shelf relative z-10 w-full max-w-[1440px] mx-auto ${flush ? '' : 'px-4 sm:px-8 md:px-12'}`}>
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
        {rows === 1 && overflowing && (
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

      {rows > 1 ? (
        /* Grade de 2 ou 3 linhas: mostra só o que cabe nas linhas em cada largura de tela (2, 3 ou 4 por linha) */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {products.slice(0, rows * 4).map((product, index) => (
            <div key={product.id} className={gridCellClass(index, rows)}>
              <ProductCard
                product={product}
                pixDiscountPercent={pixDiscountPercent}
                onSelectProduct={onSelectProduct}
                onGoToCheckoutWithProduct={onGoToCheckoutWithProduct}
                className="h-full"
              />
            </div>
          ))}
        </div>
      ) : (
      <div
        ref={trackRef}
        // Monta mais 8 cards quando chega perto do fim (a fileira pode ter a loja inteira)
        onScroll={(event) => {
          const track = event.currentTarget;
          if (visibleCount < products.length && track.scrollLeft + track.clientWidth > track.scrollWidth - track.clientWidth) {
            setVisibleCount((count) => Math.min(products.length, count + 8));
          }
        }}
        className="flex overflow-x-auto snap-x snap-mandatory gap-4 pb-4 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*:first-child]:ml-auto [&>*:last-child]:mr-auto"
      >
        {products.slice(0, visibleCount).map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            pixDiscountPercent={pixDiscountPercent}
            onSelectProduct={onSelectProduct}
            onGoToCheckoutWithProduct={onGoToCheckoutWithProduct}
            className="flex-none w-[94vw] sm:w-[calc(50%_-_0.5rem)] lg:w-[calc(33.333%_-_0.667rem)] xl:w-[calc(25%_-_0.75rem)] snap-start"
          />
        ))}
      </div>
      )}
    </div>
    </>
  );
};

/* "Ver todas" da fileira do celular conforme a origem da vitrine */
const MORE_PATHS: Partial<Record<HomeProductList['source'], string>> = {
  discounted: '/todos-os-produtos?lista=ofertas',
  'best-sellers': '/todos-os-produtos?lista=mais-vendidos',
  launches: '/todos-os-produtos?lista=novos',
  'this-week': '/todos-os-produtos?lista=novos',
  armacoes: '/armacoes',
  'oculos-de-sol': '/oculos-de-sol',
  'lentes-de-grau': '/lentes-de-grau',
  'rayban-meta': '/rayban-meta',
};

/* Visível se o card cabe nas linhas: 1 por linha (celular), 2 (tablet), 3 (xl), 4 (2xl). Classes literais para o Tailwind. */
const gridCellClass = (index: number, rows: number) =>
  [
    index < rows ? 'block' : 'hidden',
    index < rows * 2 ? 'sm:block' : 'sm:hidden',
    index < rows * 3 ? 'lg:block' : 'lg:hidden',
    index < rows * 4 ? 'xl:block' : 'xl:hidden',
  ].join(' ');
