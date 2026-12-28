import React, { useMemo, useRef } from 'react';
import { useNavigate } from '../lib/navigation';
import { productPath } from '../lib/productUrl';
import { SITE_CONFIG, useCatalogProducts, usePromotionsData, useSiteData } from '../lib/siteStore';
import type { HomeShelves } from '../lib/homeShelves';
import { EyewearProduct } from '../types';
import { THEME_CONFIG, type HeroTheme } from './themeConfig';
import { MobileProductRow as ProductRow } from './MobileProductRow';
import { FramedProductImage } from './FramedProductImage';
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

const SHORTCUTS: { label: string; icon: string; path?: string }[] = [
  { label: 'Ofertas', icon: 'local_offer', path: '/todos-os-produtos?lista=ofertas' },
  { label: 'Presentes', icon: 'redeem', path: '/todos-os-produtos?lista=presentes' },
  { label: 'Óculos de sol', icon: 'wb_sunny', path: '/oculos-de-sol' },
  { label: 'Armações', icon: 'eyeglasses', path: '/armacoes' },
  { label: 'Até R$ 299', icon: 'savings', path: '/todos-os-produtos?ate=299' },
  { label: 'Mais vendidos', icon: 'trending_up', path: '/todos-os-produtos?lista=mais-vendidos' },
  { label: 'Novos', icon: 'new_releases', path: '/todos-os-produtos?lista=novos' },
  { label: 'Ray-Ban Meta', icon: 'photo_camera', path: '/rayban-meta' },
  { label: 'Masculino', icon: 'man', path: '/todos-os-produtos?genero=masculino' },
  { label: 'Feminino', icon: 'woman', path: '/todos-os-produtos?genero=feminino' },
  // Sem endereço: abre a lista de lojas
  { label: 'Lojas', icon: 'storefront' },
];

const titleCase = (text: string) => text.toLowerCase().replace(/(^|\s|-)(\S)/g, (_, space: string, letter: string) => space + letter.toUpperCase());

/* Uma bolinha por marca do catálogo (com a foto de um óculos dela), da marca com mais modelos para a com menos */
const BrandsRow: React.FC = () => {
  const navigate = useNavigate();
  const { products } = useCatalogProducts();
  const rowRef = useRef<HTMLDivElement>(null);
  const brands = useMemo(() => {
    const byBrand = new Map<string, { brand: string; count: number; image: string }>();
    products.forEach((product) => {
      const brand = product.brand.trim();
      // Ray-Ban Meta e Oakley Meta já têm atalho próprio
      if (!brand || / META$/i.test(brand)) return;
      const key = brand.toUpperCase();
      const entry = byBrand.get(key);
      if (entry) entry.count += 1;
      else byBrand.set(key, { brand, count: 1, image: product.image });
    });
    return [...byBrand.values()].sort((a, b) => b.count - a.count || a.brand.localeCompare(b.brand));
  }, [products]);
  if (brands.length < 2) return null;
  const slide = (direction: 1 | -1) => rowRef.current?.scrollBy({ left: direction * rowRef.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <section className="mt-5 sm:mt-8">
      <div className="flex items-end justify-between gap-3 px-4 pb-2 sm:px-0 sm:pb-3">
        <h2 className="text-base font-bold text-[#061748] sm:text-2xl">Compre por marca</h2>
        <div className="hidden items-center gap-2 sm:flex">
          {[-1, 1].map((direction) => (
            <button
              key={direction}
              type="button"
              onClick={() => slide(direction as 1 | -1)}
              aria-label={direction < 0 ? 'Marcas anteriores' : 'Próximas marcas'}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#dfe3ea] bg-white text-[#061748] shadow-sm transition-colors hover:border-[#4156b8] hover:text-[#4156b8] cursor-pointer"
            >
              <span className="material-symbols-outlined text-[22px]">{direction < 0 ? 'chevron_left' : 'chevron_right'}</span>
            </button>
          ))}
        </div>
      </div>
      <div ref={rowRef} className="flex gap-3 overflow-x-auto px-3 pb-2 pt-1 sm:gap-5 sm:px-0 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {brands.map(({ brand, image }) => (
          <button
            key={brand}
            type="button"
            onClick={() => navigate(`/todos-os-produtos?marca=${encodeURIComponent(brand)}`)}
            className="group flex w-[72px] shrink-0 flex-col items-center gap-1.5 sm:w-[104px] sm:gap-2 cursor-pointer"
          >
            <span className="relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-[#e0e3e5] bg-white shadow-sm transition-all duration-300 ease-out active:scale-95 group-hover:-translate-y-1 group-hover:border-[#4156b8] group-hover:shadow-[0_10px_20px_-8px_rgba(6,23,72,0.45)] sm:h-20 sm:w-20">
              <FramedProductImage src={image} alt="" ratio={1} width={400} className="transition-transform duration-300 group-hover:scale-110" />
            </span>
            <span className="line-clamp-2 text-center text-[11px] font-semibold leading-tight text-[#45464f] transition-colors group-hover:text-[#061748] sm:text-sm">{titleCase(brand)}</span>
          </button>
        ))}
      </div>
    </section>
  );
};

export const MobileHomeTop: React.FC<{
  theme: HeroTheme;
  christmasEnabled: boolean;
  products: EyewearProduct[];
  productsTitle: string;
  pixDiscountPercent: number;
  /** Vitrines de mais vendidos do painel, logo abaixo das ofertas */
  bestSellers?: HomeShelves['lists'];
  newestProducts?: EyewearProduct[];
  loading?: boolean;
  /** Banner próprio do computador (banner personalizado do painel); sem ele usa o mesmo do celular */
  desktopBanner?: React.ReactNode;
  onGoToCheckoutWithProduct?: (product: EyewearProduct) => void;
  onOpenStores?: () => void;
}> = ({ theme, christmasEnabled, products, productsTitle, pixDiscountPercent, bestSellers = [], newestProducts, loading = false, desktopBanner, onGoToCheckoutWithProduct, onOpenStores }) => {
  const navigate = useNavigate();
  useSiteData();
  const config = { ...THEME_CONFIG[theme], ...SITE_CONFIG.hero[theme] };
  const maxDiscount = products.reduce((max, product) => (product.originalPrice && product.originalPrice > product.price
    ? Math.max(max, Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100))
    : max), 0);
  // Contador das Ofertas do dia: só com oferta relâmpago de verdade na fileira (o fim mais próximo que ainda não passou)
  const offersEndAt = products
    .map((product) => product.flashOffer?.endsAt)
    .filter((endsAt): endsAt is string => !!endsAt && Date.parse(endsAt) > Date.now())
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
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
      <nav aria-label="Atalhos" className="mt-4 flex justify-start gap-2 overflow-x-auto px-3 pt-1 sm:mt-5 sm:gap-4 sm:px-0 xl:justify-center [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {SHORTCUTS.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => (item.path ? navigate(item.path) : onOpenStores?.())}
            className="group flex w-[64px] sm:w-[92px] shrink-0 flex-col items-center gap-1.5 sm:gap-2 cursor-pointer"
          >
            {/* Ao passar o mouse: o círculo sobe, fica azul com anel verde-limão e o ícone gira de leve (só em aparelhos com mouse) */}
            <span className="relative flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center overflow-hidden rounded-full border border-[#e0e3e5] bg-white text-[#061748] shadow-sm ring-[#C4D600] ring-offset-[#f2f4f6] group-hover:ring-offset-2 group-focus-visible:ring-offset-2 transition-all duration-300 ease-out active:scale-95 group-hover:-translate-y-1 group-hover:border-transparent group-hover:text-[#C4D600] group-hover:shadow-[0_10px_20px_-8px_rgba(6,23,72,0.6)] group-hover:ring-2 group-focus-visible:ring-2">
              <span className="absolute inset-0 scale-0 rounded-full transition-transform duration-300 ease-out group-hover:scale-100" style={{ background: '#061748' }} aria-hidden="true" />
              <span className="material-symbols-outlined relative text-[26px] sm:text-[30px] transition-transform duration-300 ease-out group-hover:scale-110 group-hover:-rotate-12">{item.icon}</span>
            </span>
            <span className="text-center text-[11px] sm:text-sm font-semibold leading-tight text-[#45464f] transition-colors duration-300 group-hover:text-[#061748]">{item.label}</span>
          </button>
        ))}
      </nav>

      {/* Ofertas do dia */}
      {loading && products.length === 0 && <MobileRowSkeleton className="mt-5 sm:mt-8" />}
      <ProductRow title={productsTitle} products={products} endsAt={offersEndAt} morePath="/todos-os-produtos?lista=ofertas" pixDiscountPercent={pixDiscountPercent} className="mt-5 sm:mt-8" onGoToCheckoutWithProduct={onGoToCheckoutWithProduct} />

      {bestSellers.map(({ list, items }) => (
        <ProductRow key={list.id} title={list.title} subtitle={list.subtitle} products={items} morePath="/todos-os-produtos?lista=mais-vendidos" pixDiscountPercent={pixDiscountPercent} className="mt-5 sm:mt-8" onGoToCheckoutWithProduct={onGoToCheckoutWithProduct} />
      ))}

      <BrandsRow />

      {/* Segunda fileira: novidades (só quando a vitrine de novidades do painel não está na home) */}
      {newestProducts && (
        <>
          {loading && newestProducts.length === 0 && <MobileRowSkeleton className="mt-5 sm:mt-8" />}
          <ProductRow title="Chegaram agora" products={newestProducts} morePath="/todos-os-produtos?lista=novos" pixDiscountPercent={pixDiscountPercent} className="mt-5 sm:mt-8" onGoToCheckoutWithProduct={onGoToCheckoutWithProduct} />
        </>
      )}
      </div>
    </div>
  );
};

/* Convite para criar conta (só para quem não entrou), no meio da home */
export const AccountInvite: React.FC = () => {
  const navigate = useNavigate();
  // Desconto automático de primeira compra ativo no painel, para todos os produtos: anunciado com o valor de verdade
  const welcome = usePromotionsData().policies
    .filter((policy) => policy.active && policy.allProducts && ['first_purchase', 'new_customer'].includes(policy.trigger))
    .sort((a, b) => b.discountValue - a.discountValue)[0];
  const welcomeText = welcome && (welcome.discountType === 'percentage' ? `${brl(welcome.discountValue)}% OFF` : `R$ ${brl(welcome.discountValue)} OFF`);
  return (
        <>
        {welcomeText && (
          <p className="mx-3 mb-3 flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-center text-sm font-black sm:mx-0 sm:text-lg" style={{ background: '#C4D600', color: '#061748' }}>
            <span className="material-symbols-outlined text-[22px]">sell</span>
            {welcomeText} na primeira compra: crie sua conta e o desconto entra sozinho na sacola
          </p>
        )}
        {/* Computador: faixa grande em azul com as vantagens da conta */}
        <section
          className="relative hidden overflow-hidden rounded-3xl px-12 py-10 text-white shadow-[0_18px_40px_-20px_rgba(6,23,72,0.7)] sm:flex sm:items-center sm:justify-between sm:gap-10"
          // Fundo por style: o tema de Natal repinta elementos com classe de fundo azul
          style={{ background: 'linear-gradient(120deg, #061748 0%, #13276e 55%, #2a3fa0 100%)' }}
        >
          <span className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full opacity-20" style={{ background: '#C4D600' }} aria-hidden="true" />
          <span className="pointer-events-none absolute -bottom-28 right-56 h-56 w-56 rounded-full opacity-10" style={{ background: '#ffffff' }} aria-hidden="true" />
          <div className="relative min-w-0 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-[0.14em]" style={{ background: 'rgba(196,214,0,0.15)', color: '#dbee2c' }}>
              <span className="material-symbols-outlined text-[16px]">person_add</span>
              Cadastro grátis
            </span>
            <h2 className="mt-4 text-3xl font-black leading-tight lg:text-4xl">
              Crie sua conta e compre com <span className="text-[#dbee2c]">mais facilidade</span>
            </h2>
            <ul className="mt-6 grid grid-cols-1 gap-3 text-sm lg:grid-cols-3">
              {[
                ['local_shipping', 'Acompanhe seus pedidos'],
                ['favorite', 'Salve favoritos e endereços'],
                ['sell', 'Ofertas antes de todo mundo'],
              ].map(([icon, text]) => (
                <li key={icon} className="flex items-center gap-2.5 font-semibold text-white/90">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: 'rgba(255,255,255,0.1)', color: '#dbee2c' }}>
                    <span className="material-symbols-outlined text-[20px]">{icon}</span>
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          </div>
          <div className="relative flex w-80 shrink-0 flex-col items-stretch gap-3">
            <button
              type="button"
              onClick={() => navigate('/login?modo=cadastro')}
              className="group/cta flex items-center justify-center gap-2 rounded-full py-4 text-base font-black shadow-[0_10px_24px_-10px_rgba(196,214,0,0.8)] transition-transform hover:-translate-y-0.5 cursor-pointer"
              style={{ background: '#C4D600', color: '#061748' }}
            >
              Criar minha conta
              <span className="material-symbols-outlined text-[20px] transition-transform group-hover/cta:translate-x-1">arrow_forward</span>
            </button>
            <p className="text-center text-xs text-white/70">Leva menos de 1 minuto, também com sua conta Google.</p>
            <button type="button" onClick={() => navigate('/login')} className="text-center text-sm font-bold text-white underline-offset-4 hover:underline cursor-pointer">
              Já tenho conta · Entrar
            </button>
          </div>
        </section>

        <section className="sm:hidden mx-3 overflow-hidden rounded-2xl border border-[#dfe4f3] bg-white p-4 shadow-[0_2px_8px_rgba(6,23,72,0.06)] sm:mx-0 sm:mt-8 sm:flex sm:items-center sm:justify-between sm:gap-8 sm:px-8 sm:py-6">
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
        </>
  );
};
