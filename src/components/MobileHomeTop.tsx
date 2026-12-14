import React, { useState } from 'react';
import { useNavigate } from '../lib/navigation';
import { productPath } from '../lib/productUrl';
import { SITE_CONFIG, useSiteData } from '../lib/siteStore';
import { EyewearProduct } from '../types';
import { THEME_CONFIG, type HeroTheme } from './HeroCapa';
import { CompactProductCard } from './ProductCard';
import { ChristmasBannerCarousel } from './ChristmasBannerCarousel';

/* Topo da home no celular (estilo app de marketplace): banner no topo, atalhos em círculos e cards de produtos.
   No tablet/computador continua o hero grande (HeroCapa). */

const SHORTCUTS = [
  { label: 'Ofertas', icon: 'local_offer', path: '/todos-os-produtos?lista=ofertas' },
  { label: 'Óculos de sol', icon: 'wb_sunny', path: '/oculos-de-sol' },
  { label: 'Armações', icon: 'eyeglasses', path: '/armacoes' },
  { label: 'Mais vendidos', icon: 'trending_up', path: '/todos-os-produtos?lista=mais-vendidos' },
  { label: 'Novos', icon: 'new_releases', path: '/todos-os-produtos?lista=novos' },
];

export const MobileHomeTop: React.FC<{
  theme: HeroTheme;
  christmasEnabled: boolean;
  products: EyewearProduct[];
  productsTitle: string;
  pixDiscountPercent: number;
}> = ({ theme, christmasEnabled, products, productsTitle, pixDiscountPercent }) => {
  const navigate = useNavigate();
  useSiteData();
  // Lista que se arrasta para o lado: carrega mais 10 cards quando chega perto do fim
  const [visibleCount, setVisibleCount] = useState(10);
  const visibleProducts = products.slice(0, visibleCount);
  const config = { ...THEME_CONFIG[theme], ...SITE_CONFIG.hero[theme] };
  const maxDiscount = products.reduce((max, product) => (product.originalPrice && product.originalPrice > product.price
    ? Math.max(max, Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100))
    : max), 0);
  const background = christmasEnabled ? '/christmas-hero-bg.jpg' : SITE_CONFIG.images[theme].background;
  const banner = christmasEnabled
    ? { eyebrow: 'Natal 2026 · Óticas Brasil', title: 'Presenteie com um novo olhar.', cta: 'Encontrar meu presente', path: '/todos-os-produtos' }
    : theme === 'blackfriday'
      ? { eyebrow: config.brandBadge, title: `${config.headlineCom} ${config.headlinePercent} ${config.headlineOff}`, cta: config.primaryCta, path: '/todos-os-produtos?lista=ofertas' }
      : { eyebrow: config.brandBadge, title: `${config.headlineCom} ${config.headlinePercent} ${config.headlineOff}`, cta: config.primaryCta, path: '/rayban-meta' };

  return (
    <div className="bg-[#f2f4f6] pb-4 pt-16 sm:hidden">
      {/* Banner: no Natal, carrossel com 5 banners; fora dele, o banner do tema */}
      {christmasEnabled ? (
        <ChristmasBannerCarousel maxDiscount={maxDiscount} />
      ) : (
      <div className="px-3 pt-3">
        <button
          type="button"
          onClick={() => navigate(banner.path)}
          className="relative block aspect-[16/9] w-full overflow-hidden rounded-2xl text-left shadow-sm cursor-pointer"
          // Fundo por style: o tema de Natal repinta botões com classe de fundo azul
          style={{ backgroundColor: '#061748', ...(background ? { backgroundImage: `url("${background}")`, backgroundSize: 'cover', backgroundPosition: '70% center' } : {}) }}
        >
          <span className="absolute inset-0 bg-gradient-to-r from-[#061748]/90 via-[#061748]/60 to-transparent" aria-hidden="true" />
          <span className="relative flex h-full max-w-[70%] flex-col justify-center gap-1.5 p-4">
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#dbee2c]">{banner.eyebrow}</span>
            <span className="text-xl font-black leading-tight text-white">{banner.title}</span>
            <span className="mt-1 inline-flex w-fit items-center gap-1 rounded-full bg-[#C4D600] px-3 py-1.5 text-xs font-black text-[#061748]">
              {banner.cta}
              <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
            </span>
          </span>
        </button>
      </div>
      )}

      {/* Atalhos em círculos */}
      <nav aria-label="Atalhos" className="mt-4 flex justify-between gap-2 overflow-x-auto px-3 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {SHORTCUTS.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => navigate(item.path)}
            className="flex w-[64px] shrink-0 flex-col items-center gap-1.5 cursor-pointer"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full border border-[#e0e3e5] bg-white text-[#061748] shadow-sm active:scale-95 transition-transform">
              <span className="material-symbols-outlined text-[26px]">{item.icon}</span>
            </span>
            <span className="text-center text-[11px] font-semibold leading-tight text-[#45464f]">{item.label}</span>
          </button>
        ))}
      </nav>

      {/* Cards de produtos */}
      {products.length > 0 && (
        <section className="mt-5">
          <div className="flex items-center justify-between px-4 pb-2">
            <h2 className="text-base font-bold text-[#061748]">{productsTitle}</h2>
            <button type="button" onClick={() => navigate('/todos-os-produtos?lista=ofertas')} className="text-xs font-bold text-[#4156b8] cursor-pointer">
              Ver todas
            </button>
          </div>
          {/* 2 cards e meio na tela: o pedaço do terceiro mostra que dá para arrastar */}
          <div
            onScroll={(event) => {
              const row = event.currentTarget;
              if (visibleCount < products.length && row.scrollLeft + row.clientWidth > row.scrollWidth - row.clientWidth) {
                setVisibleCount((count) => Math.min(products.length, count + 10));
              }
            }}
            className="flex snap-x snap-mandatory scroll-px-3 gap-2.5 overflow-x-auto px-3 pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {visibleProducts.map((product) => (
              <div key={product.id} className="flex w-[38vw] max-w-[190px] shrink-0 snap-start">
                <CompactProductCard product={product} pixDiscountPercent={pixDiscountPercent} onSelectProduct={(item) => navigate(productPath(item))} />
              </div>
            ))}
            {visibleCount >= products.length && (
              <button
                type="button"
                onClick={() => navigate('/todos-os-produtos?lista=ofertas')}
                className="flex w-[38vw] max-w-[190px] shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#c6c9d2] bg-white text-sm font-bold text-[#4156b8] cursor-pointer"
              >
                <span className="material-symbols-outlined text-[28px]">arrow_forward</span>
                Ver todas
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
