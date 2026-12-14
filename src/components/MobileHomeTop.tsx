import React from 'react';
import { useNavigate } from '../lib/navigation';
import { productPath } from '../lib/productUrl';
import { SITE_CONFIG, useSiteData } from '../lib/siteStore';
import { EyewearProduct } from '../types';
import { THEME_CONFIG, type HeroTheme } from './HeroCapa';
import { MobileProductRow as ProductRow } from './MobileProductRow';
import { MobileRowSkeleton } from './ProductSkeleton';
import { ChristmasBannerCarousel } from './ChristmasBannerCarousel';
import { usePromotions } from '../lib/promotions';
import { useStoreSettings } from '../lib/storeSettings';

const brl = (value: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 });

/* Faixa de vantagens logo abaixo do banner (valores vêm das configurações da loja) */
const BenefitsStrip: React.FC<{ pixDiscountPercent: number }> = ({ pixDiscountPercent }) => {
  const { freeShipping } = usePromotions();
  const { card } = useStoreSettings().payment;
  const items = [
    freeShipping.enabled && freeShipping.minSubtotal > 0
      ? { icon: 'local_shipping', title: 'Frete grátis', text: `acima de R$ ${brl(freeShipping.minSubtotal)}` }
      : null,
    pixDiscountPercent > 0 ? { icon: 'qr_code_2', title: `${pixDiscountPercent}% OFF`, text: 'pagando no Pix' } : null,
    card.enabled && card.maxInstallments > 1 ? { icon: 'credit_card', title: `Até ${card.maxInstallments}x`, text: 'sem juros' } : null,
    { icon: 'storefront', title: 'Retire grátis', text: 'em nossas lojas' },
  ].filter((item): item is { icon: string; title: string; text: string } => Boolean(item));
  return (
    <div
      className="mx-3 mt-3 sm:mx-0 sm:mt-4 sm:py-4 flex overflow-x-auto rounded-2xl py-3 shadow-[0_6px_18px_-8px_rgba(6,23,72,0.55)] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      // Fundo por style: o tema de Natal repinta elementos com classe de fundo azul
      style={{ background: 'linear-gradient(100deg, #061748 0%, #1b2f86 100%)' }}
    >
      {items.map((item, index) => (
        <div key={item.icon} className={`flex min-w-[46%] shrink-0 items-center gap-2.5 px-3 sm:min-w-0 sm:flex-1 sm:justify-center sm:gap-3 ${index ? 'border-l border-white/15' : ''}`}>
          <span className="flex h-9 w-9 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full" style={{ background: '#C4D600', color: '#061748' }}>
            <span className="material-symbols-outlined text-[20px] sm:text-[24px]">{item.icon}</span>
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-[13px] sm:text-base font-black text-white">{item.title}</span>
            <span className="text-[11px] sm:text-[13px] font-medium text-[#dbee2c]">{item.text}</span>
          </span>
        </div>
      ))}
    </div>
  );
};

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
  isLoggedIn: boolean;
  newestProducts: EyewearProduct[];
  loading?: boolean;
  /** Banner próprio do computador (banner personalizado do painel); sem ele usa o mesmo do celular */
  desktopBanner?: React.ReactNode;
  onGoToCheckoutWithProduct?: (product: EyewearProduct) => void;
}> = ({ theme, christmasEnabled, products, productsTitle, pixDiscountPercent, isLoggedIn, newestProducts, loading = false, desktopBanner, onGoToCheckoutWithProduct }) => {
  const navigate = useNavigate();
  useSiteData();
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
    <div className="bg-[#f2f4f6] pb-4 pt-16 sm:pb-10 sm:pt-[136px]">
      {desktopBanner && <div className="hidden sm:block">{desktopBanner}</div>}
      <div className="mx-auto max-w-[1440px] sm:px-8 md:px-12">
      {/* Banner: no Natal, carrossel com os banners de Natal; fora dele, o banner do tema */}
      <div className={desktopBanner ? 'sm:hidden' : ''}>
      {christmasEnabled ? (
        <ChristmasBannerCarousel maxDiscount={maxDiscount} />
      ) : (
      <div className="px-3 pt-3 sm:px-0 sm:pt-4">
        <button
          type="button"
          onClick={() => navigate(banner.path)}
          className="relative block aspect-[16/9] sm:aspect-[16/5] lg:aspect-[9/2] w-full overflow-hidden rounded-2xl text-left shadow-sm cursor-pointer"
          // Fundo por style: o tema de Natal repinta botões com classe de fundo azul
          style={{ backgroundColor: '#061748', ...(background ? { backgroundImage: `url("${background}")`, backgroundSize: 'cover', backgroundPosition: '70% center' } : {}) }}
        >
          <span className="absolute inset-0 bg-gradient-to-r from-[#061748]/90 via-[#061748]/60 to-transparent" aria-hidden="true" />
          <span className="relative flex h-full max-w-[70%] sm:max-w-[55%] flex-col justify-center gap-1.5 p-4 sm:gap-3 sm:p-12">
            <span className="text-[10px] sm:text-sm font-bold uppercase tracking-[0.16em] text-[#dbee2c]">{banner.eyebrow}</span>
            <span className="text-xl sm:text-4xl lg:text-5xl font-black leading-tight text-white">{banner.title}</span>
            <span className="mt-1 inline-flex w-fit items-center gap-1 rounded-full bg-[#C4D600] px-3 py-1.5 text-xs sm:px-6 sm:py-3 sm:text-base font-black text-[#061748]">
              {banner.cta}
              <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
            </span>
          </span>
        </button>
      </div>
      )}
      </div>

      <BenefitsStrip pixDiscountPercent={pixDiscountPercent} />

      {/* Atalhos em círculos */}
      <nav aria-label="Atalhos" className="mt-4 flex justify-between gap-2 overflow-x-auto px-3 sm:mt-5 sm:justify-center sm:gap-12 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {SHORTCUTS.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => navigate(item.path)}
            className="group flex w-[64px] sm:w-[104px] shrink-0 flex-col items-center gap-1.5 sm:gap-2 cursor-pointer"
          >
            <span className="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-full border border-[#e0e3e5] bg-white text-[#061748] shadow-sm active:scale-95 transition-all sm:group-hover:border-[#4156b8] sm:group-hover:text-[#4156b8] sm:group-hover:shadow-md">
              <span className="material-symbols-outlined text-[26px] sm:text-[30px]">{item.icon}</span>
            </span>
            <span className="text-center text-[11px] sm:text-sm font-semibold leading-tight text-[#45464f]">{item.label}</span>
          </button>
        ))}
      </nav>

      {/* Ofertas do dia */}
      {loading && products.length === 0 && <MobileRowSkeleton className="mt-5 sm:mt-8" />}
      <ProductRow title={productsTitle} products={products} morePath="/todos-os-produtos?lista=ofertas" pixDiscountPercent={pixDiscountPercent} className="mt-5 sm:mt-8" onGoToCheckoutWithProduct={onGoToCheckoutWithProduct} />

      {/* Convite para criar conta (só para quem não entrou) */}
      {!isLoggedIn && (
        <section className="mx-3 mt-4 overflow-hidden rounded-2xl border border-[#dfe4f3] bg-white p-4 shadow-[0_2px_8px_rgba(6,23,72,0.06)] sm:mx-0 sm:mt-8 sm:flex sm:items-center sm:justify-between sm:gap-8 sm:px-8 sm:py-6">
          <div className="flex items-start gap-3 sm:items-center sm:gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#eef1fb] text-[#4156b8]">
              <span className="material-symbols-outlined text-[24px]">person_add</span>
            </span>
            <div className="min-w-0">
              <h2 className="text-[15px] font-bold leading-snug text-[#061748]">Crie sua conta e compre com mais facilidade</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#45464f]">Acompanhe seus pedidos, salve favoritos e endereços e receba ofertas antes de todo mundo.</p>
            </div>
          </div>
          <div className="sm:w-80 sm:shrink-0">
          <div className="mt-3 flex gap-2 sm:mt-0">
            <button
              type="button"
              onClick={() => navigate('/login?modo=cadastro')}
              className="flex-1 rounded-full py-2.5 text-sm font-black cursor-pointer"
              style={{ background: '#C4D600', color: '#061748' }}
            >
              Criar conta
            </button>
          </div>
          <p className="mt-2 text-center text-[11px] text-[#767680]">Leva menos de 1 minuto, também com sua conta Google.</p>
          </div>
        </section>
      )}

      {/* Segunda fileira: novidades */}
      {loading && newestProducts.length === 0 && <MobileRowSkeleton className="mt-5 sm:mt-8" />}
      <ProductRow title="Chegaram agora" products={newestProducts} morePath="/todos-os-produtos?lista=novos" pixDiscountPercent={pixDiscountPercent} className="mt-5 sm:mt-8" onGoToCheckoutWithProduct={onGoToCheckoutWithProduct} />
      </div>
    </div>
  );
};
