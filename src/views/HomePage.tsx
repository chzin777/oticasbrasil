import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { FlashOfferShelves } from '../components/ProductPromotions';
import '../components/HomeShapes.css';
import { useCatalogProducts } from '../lib/siteStore';
import { MobileRowSkeleton } from '../components/ProductSkeleton';
import { collapseVariants } from '../lib/variants';
import { EyewearProduct } from '../types';
import { type HeroTheme } from '../components/themeConfig';
import CustomBannerHero from '../components/CustomBannerHero';
import SectionShapes from '../components/SectionShapes';
import { getHomeLists, getPageEditorConfig, SITE_CONFIG, useSiteData, type HomeListPlacement } from '../lib/siteStore';
import { buildHomeShelves } from '../lib/homeShelves';
import { usePromotions, flashOfferPath } from '../lib/promotions';
import { HomeShelf } from '../components/HomeShelf';
import { AccountInvite, MobileHomeTop } from '../components/MobileHomeTop';
import { getNativeSectionLayout } from '../lib/pageLayout';
import { PageBuilderBlocks } from '../components/PageBuilderBlocks';
import { useStoreSettings } from '../lib/storeSettings';
import { useNavigate } from '../lib/navigation';
import '../components/HeroCapa.css';

interface HomePageProps {
  /** Cliente logado: o celular não mostra o convite para criar conta */
  isLoggedIn?: boolean;
  heroTheme?: HeroTheme;
  onSetHeroTheme?: (theme: HeroTheme) => void;
  onSelectProduct: (product: EyewearProduct) => void;
  onGoToCheckoutWithProduct: (product: EyewearProduct) => void;
  onOpenLensGuide: () => void;
  onOpenStores: () => void;
  onOpenCatalog: (category: 'armacoes' | 'oculos-de-sol' | 'lentes-de-grau') => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  isLoggedIn = false,
  heroTheme: externalHeroTheme,
  onSetHeroTheme,
  onSelectProduct,
  onGoToCheckoutWithProduct,
  onOpenLensGuide,
  onOpenStores,
  onOpenCatalog
}) => {
  const navigate = useNavigate();
  useSiteData();
  /* Vitrine mostra apenas produtos ativados no painel */
  const { products: CATALOG_PRODUCTS, loading: catalogLoading, error: catalogError } = useCatalogProducts();
  const hasProducts = CATALOG_PRODUCTS.length > 0;
  /* Todos com desconto, do maior para o menor (o celular rola a lista inteira; o computador mostra os 8 primeiros) */
  const discountedProducts = useMemo(
    () => collapseVariants(CATALOG_PRODUCTS.filter((product) => product.originalPrice && product.originalPrice > product.price))
      .sort((a, b) => {
        const discountA = (1 - a.price / (a.originalPrice ?? a.price)) * 100;
        const discountB = (1 - b.price / (b.originalPrice ?? b.price)) * 100;
        return discountB - discountA;
      }),
    [CATALOG_PRODUCTS],
  );
  /* Ativados por último no painel primeiro */
  const newestFirst = useMemo(
    () => [...CATALOG_PRODUCTS].sort((a, b) => (b.activatedAt || '').localeCompare(a.activatedAt || '')),
    [CATALOG_PRODUCTS],
  );
  /* Vitrines configuradas no painel; listas vazias não aparecem */
  const homeLists = getHomeLists().filter((list) => list.active);
  /* A vitrine em destaque com todos os produtos é a de novidades: mostra os mais novos primeiro e substitui a fileira "Chegaram agora" */
  const isNewestList = (list: (typeof homeLists)[number]) => list.placement === 'featured' && list.source === 'all';
  const renderShowcaseState = () => {
    if (catalogLoading && !hasProducts) {
      return (
        <>
        <MobileRowSkeleton className="sm:hidden" />
        <div className="hidden sm:block max-w-[1440px] mx-auto px-4 sm:px-8 md:px-12 relative z-10" aria-busy="true" aria-label="Carregando produtos">
          <div className="flex gap-4 overflow-hidden">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={`skeleton-${i}`} className="flex-none w-[min(86vw,300px)] sm:w-[calc(50%_-_0.5rem)] lg:w-[calc(33.333%_-_0.667rem)] xl:w-[calc(25%_-_0.75rem)] rounded-2xl border border-[#eceef0] overflow-hidden animate-pulse">
                <div className="aspect-[4/3] bg-[#eceef0]" />
                <div className="p-4 space-y-3">
                  <div className="h-3 w-1/3 rounded bg-[#eceef0]" />
                  <div className="h-4 w-3/4 rounded bg-[#eceef0]" />
                  <div className="h-5 w-1/2 rounded bg-[#eceef0]" />
                </div>
              </div>
            ))}
          </div>
        </div>
        </>
      );
    }
    return (
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 md:px-12 relative z-10">
        <div className="mx-auto max-w-xl rounded-3xl border border-dashed border-[#c5c6d0] bg-[#f7f9fb] px-6 py-12 sm:py-14 text-center">
          <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#061748] text-[#C4D600]">
            <span className="material-symbols-outlined text-[28px]">{catalogError ? 'cloud_off' : 'eyeglasses'}</span>
          </span>
          <h3 className="text-lg font-bold text-[#061748]">
            {catalogError ? 'Não conseguimos carregar os produtos' : 'Nossa vitrine está sendo renovada'}
          </h3>
          <p className="mt-2 text-sm text-[#45464f]">
            {catalogError
              ? 'Tente recarregar a página em instantes. Se preferir, fale com uma de nossas lojas.'
              : 'Novos modelos chegam em breve por aqui. Enquanto isso, visite uma de nossas lojas e experimente pessoalmente.'}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {catalogError && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-full border border-[#061748] px-5 py-2.5 text-sm font-bold text-[#061748] hover:bg-[#061748] hover:text-white transition-all cursor-pointer"
              >
                Recarregar
              </button>
            )}
            <button
              type="button"
              onClick={onOpenStores}
              className="inline-flex items-center gap-2 rounded-full bg-[#C4D600] px-5 py-2.5 text-sm font-bold text-[#061748] hover:brightness-95 transition-all cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">storefront</span>
              Encontrar uma loja
            </button>
          </div>
        </div>
      </div>
    );
  };
  const storeSettings = useStoreSettings();
  const pageEditor = getPageEditorConfig();
  const pageLayout = getNativeSectionLayout(pageEditor.puck.home, 'home');
  const sectionOrder = (id: string) => pageLayout.order[id] ?? 0;
  const sectionHidden = (id: string) => pageLayout.isHidden(id);
  const hasNewestShelf = !sectionHidden('featured') && homeLists.some(isNewestList);
  const { flashOffers } = usePromotions();
  /* Cada produto aparece uma vez só na página; as vitrines escolhem na ordem em que aparecem */
  const visibleLists = homeLists
    .filter((list) => list.placement !== 'catalog' && !sectionHidden(list.placement))
    .sort((a, b) => sectionOrder(a.placement) - sectionOrder(b.placement));
  const home = buildHomeShelves({
    catalog: CATALOG_PRODUCTS,
    newestFirst,
    discounted: discountedProducts,
    lists: visibleLists,
    flashOfferIds: sectionHidden('featured') && sectionHidden('hero') ? [] : flashOffers.filter((offer) => offer.showOnHome).map((offer) => offer.id),
    isNewestList,
    showNewestRow: !hasNewestShelf,
  });
  /* "Mais vendidos" da vitrine principal sobe para logo abaixo das Ofertas do dia (com o topo escondido, fica no lugar dela) */
  const risesToTop = (list: (typeof homeLists)[number]) => list.placement === 'featured' && list.source === 'best-sellers' && !sectionHidden('hero');
  const topShelves = home.lists.filter(({ list }) => risesToTop(list));
  const shelvesFor = (placement: HomeListPlacement) => home.lists.filter(({ list }) => list.placement === placement && !risesToTop(list));
  /* Ofertas relâmpago valendo agora (Marketing > Ofertas relâmpago): primeiras vitrines da página, antes das Ofertas do dia */
  const renderFlashShelves = (flush: boolean) => (
    <FlashOfferShelves
      products={CATALOG_PRODUCTS}
      flush={flush}
      renderShelf={(offerId) => (
        <HomeShelf
          list={{ id: `flash-${offerId}`, title: '', subtitle: '', source: 'manual', productIds: [], limit: 40, active: true, placement: 'featured', rows: 1 }}
          products={home.flash.get(offerId) ?? []}
          variant="row"
          flush={flush}
          morePath={flashOfferPath(offerId)}
          pixDiscountPercent={storeSettings.payment.pix.discountPercent}
          onSelectProduct={onSelectProduct}
          onGoToCheckoutWithProduct={onGoToCheckoutWithProduct}
        />
      )}
    />
  );
  const [internalHeroTheme, setInternalHeroTheme] = useState<HeroTheme>('default');
  const setHeroTheme = onSetHeroTheme ?? setInternalHeroTheme;
  const selectedHeroTheme = externalHeroTheme ?? internalHeroTheme;
  const [rotationIndex, setRotationIndex] = useState(0);
  const activeBannerId = SITE_CONFIG.activeBannerId;
  const isBannerRotation = activeBannerId === '__rotation__';
  const activeCustomBanner = isBannerRotation
    ? SITE_CONFIG.customBanners[rotationIndex % Math.max(1, SITE_CONFIG.customBanners.length)]
    : SITE_CONFIG.customBanners.find((banner) => banner.id === activeBannerId);
  const heroTheme: HeroTheme = activeCustomBanner?.theme
    ?? (activeBannerId === 'default' || activeBannerId === 'blackfriday' ? activeBannerId : selectedHeroTheme);

  useEffect(() => {
    if (!isBannerRotation || SITE_CONFIG.customBanners.length < 2) return;
    const timer = window.setInterval(() => {
      setRotationIndex((index) => (index + 1) % SITE_CONFIG.customBanners.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [isBannerRotation, SITE_CONFIG.customBanners.length]);

  return (
    <div className="w-full flex flex-col bg-white">
      {/* Topo da home (celular e computador): banners passando, vantagens, atalhos em círculos e fileiras de produtos */}
      <div style={{ order: sectionOrder('hero') }} hidden={sectionHidden('hero')}>
        <MobileHomeTop
          theme={heroTheme}
          newYearEnabled={storeSettings.seasonal.newYearEnabled}
          products={home.top}
          productsTitle={home.topIsOffers ? 'Ofertas do dia' : 'Destaques'}
          pixDiscountPercent={storeSettings.payment.pix.discountPercent}
          flashShelves={hasProducts && renderFlashShelves(true)}
          bestSellers={topShelves}
          newestProducts={hasNewestShelf ? undefined : home.newest}
          loading={catalogLoading && !hasProducts}
          onGoToCheckoutWithProduct={onGoToCheckoutWithProduct}
          onOpenStores={onOpenStores}
          desktopBanner={activeCustomBanner && !storeSettings.seasonal.newYearEnabled ? <CustomBannerHero banner={activeCustomBanner} onOpenCatalog={onOpenCatalog} /> : undefined}
        />
      </div>

      {/* 2. VITRINES DA HOME — listas configuradas em /admin/produtos ("Vitrines da home") */}
      <section style={{ order: sectionOrder('featured') }} hidden={sectionHidden('featured')} className="home-shapes home-shapes-white bg-[#f2f4f6] py-6 sm:bg-white sm:py-20 relative z-0">

        {!hasProducts && (
          <>
            <div className={`max-w-[1440px] mx-auto px-4 sm:px-8 md:px-12 mb-10 text-center ${catalogLoading ? 'hidden sm:block' : ''}`}>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#061748] tracking-tight">{homeLists.find((list) => list.placement === 'featured')?.title || 'Os Mais Desejados do Momento'}</h2>
            </div>
            {renderShowcaseState()}
          </>
        )}

        {hasProducts && (
          <div className="flex flex-col gap-6 sm:gap-20">
            {sectionHidden('hero') && renderFlashShelves(false)}
            {shelvesFor('featured').map(({ list, items }) => (
              <HomeShelf
                key={list.id}
                list={list}
                products={items}
                pixDiscountPercent={storeSettings.payment.pix.discountPercent}
                onSelectProduct={onSelectProduct}
                onGoToCheckoutWithProduct={onGoToCheckoutWithProduct}
              />
            ))}
          </div>
        )}

        <div className="mt-6 text-center sm:mt-12">
          <button
            type="button"
            onClick={() => navigate('/todos-os-produtos')}
            className="inline-flex items-center gap-3 bg-[#061748] text-white text-sm font-black uppercase tracking-wider px-10 py-4 rounded-full hover:bg-[#C4D600] hover:text-[#061748] active:scale-95 transition-all shadow-lg hover:shadow-[0_8px_30px_rgba(196,214,0,0.4)] cursor-pointer"
          >
            <span>Explorar Coleção Completa</span>
            <span className="material-symbols-outlined text-[20px]">arrow_forward</span>
          </button>
        </div>
      </section>

      {/* Convite para criar conta, depois das novidades (mesma posição da seção de vitrines) */}
      {!isLoggedIn && (
        <div style={{ order: sectionOrder('featured') }} className="bg-[#f2f4f6] py-2 sm:bg-white sm:pb-14 sm:pt-0">
          <div className="mx-auto max-w-[1440px] sm:px-8 md:px-12">
            <AccountInvite />
          </div>
        </div>
      )}

      {/* 4. LINHA EXCLUSIVA — vitrines com lugar "Linha exclusiva" em /admin/produtos */}
      <section style={{ order: sectionOrder('exclusive') }} hidden={sectionHidden('exclusive') || shelvesFor('exclusive').length === 0} className="home-shapes home-shapes-white bg-[#f2f4f6] py-6 sm:bg-white sm:py-20 relative">
        <div className="flex flex-col gap-6 sm:gap-20">
          {shelvesFor('exclusive').map(({ list, items }) => (
            <HomeShelf
              key={list.id}
              list={list}
              products={items}
              pixDiscountPercent={storeSettings.payment.pix.discountPercent}
              onSelectProduct={onSelectProduct}
              onGoToCheckoutWithProduct={onGoToCheckoutWithProduct}
            />
          ))}
        </div>
      </section>

      {/* 3. BENEFÍCIOS / DIFERENCIAIS */}
      <section style={{ order: sectionOrder('benefits') }} hidden={sectionHidden('benefits')} className="w-full bg-[#061748] py-8 sm:py-14 relative overflow-clip">
        <SectionShapes variant="arcs" bg="navy" />
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 md:px-12 relative z-10">
          <div className="text-center max-w-2xl mx-auto mb-5 sm:mb-8">
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Por que escolher a gente?
            </h2>
            <p className="text-xs text-white/80 mt-2 font-medium">
              Mais do que óculos, entregamos uma experiência completa de compra com segurança e qualidade garantidas.
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
            {[
              {
                icon: 'verified',
                title: 'Autenticidade Garantida',
                desc: 'Todas as peças são originais, com certificado de autenticidade e nota fiscal.'
              },
              {
                icon: 'local_shipping',
                title: 'Entrega Rápida e Segura',
                desc: 'Envio para todo o Brasil com rastreamento em tempo real e embalagem premium.'
              },
              {
                icon: 'support_agent',
                title: 'Atendimento Especializado',
                desc: 'Ópticos e consultores de estilo disponíveis para ajudar na escolha ideal.'
              },
              {
                icon: 'autorenew',
                title: 'Troca Fácil em 30 Dias',
                desc: 'Não ficou perfeito? Troque ou devolva sem burocracia em até 30 dias.'
              }
            ].map((item) => (
              <div
                key={item.title}
                className="bg-white/10 rounded-2xl p-3.5 sm:p-5 border border-white/20 hover:bg-white hover:border-white/40 hover:-translate-y-1 transition-all duration-300 flex flex-col items-center text-center group cursor-default"
              >
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-[#C4D600] text-[#061748] flex items-center justify-center mb-2.5 sm:mb-3 group-hover:bg-[#061748] group-hover:text-[#C4D600] transition-colors duration-300">
                  <span className="material-symbols-outlined text-[22px] sm:text-[26px]">{item.icon}</span>
                </div>
                <h3 className="text-xs sm:text-sm font-bold text-white mb-1 sm:mb-2 uppercase tracking-wide group-hover:text-[#061748] transition-colors duration-300">
                  {item.title}
                </h3>
                <p className="text-xs text-white/80 leading-relaxed group-hover:text-[#45464f] transition-colors duration-300">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. MAIS PRODUTOS — Nova seção após newsletter */}
      <section style={{ order: sectionOrder('collection') }} hidden={sectionHidden('collection') || shelvesFor('collection').length === 0} className="bg-[#f2f4f6] py-6 sm:bg-white sm:py-20 relative">
        <SectionShapes variant="mixed" bg="white" className="hidden sm:block" />
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 md:px-12 mb-4 sm:mb-10 relative z-10">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#061748] tracking-tight">
              Explore Nossa Coleção Completa
            </h2>
            <p className="text-xs text-[#45464f] mt-2">
              Descubra mais modelos exclusivos com design premium e tecnologia avançada para todos os estilos.
            </p>
          </div>
        </div>

      {/* Fileiras = vitrines com lugar "Explore a coleção" em /admin/produtos */}
      <div className="flex flex-col gap-6 sm:gap-10">
        {shelvesFor('collection').map(({ list, items }) => (
          <HomeShelf
            key={list.id}
            variant="row"
            list={list}
            products={items}
            pixDiscountPercent={storeSettings.payment.pix.discountPercent}
            onSelectProduct={onSelectProduct}
            onGoToCheckoutWithProduct={onGoToCheckoutWithProduct}
          />
        ))}
      </div>

    </section>

      {/* 5. NEWSLETTER SECTION */}
      <section style={{ order: sectionOrder('newsletter') }} hidden={sectionHidden('newsletter')} className="w-full bg-[#061748] py-16 sm:py-20 relative overflow-clip">
        <SectionShapes variant="mixed" bg="navy" />
        {/* Decorative background element */}
        {/* Brilho em degradê: mesmo efeito do desfoque, sem o custo dele */}
        <div className="absolute -top-[120px] -right-[120px] w-[640px] h-[640px] pointer-events-none" style={{ background: 'radial-gradient(closest-side, rgba(196,214,0,0.09), rgba(196,214,0,0.05) 45%, transparent)' }} />
        <div className="absolute -bottom-[100px] -left-[100px] w-[500px] h-[500px] pointer-events-none" style={{ background: 'radial-gradient(closest-side, rgba(65,86,184,0.09), rgba(65,86,184,0.05) 45%, transparent)' }} />

        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 md:px-12 relative z-10">
          <div className="max-w-2xl mx-auto text-center flex flex-col items-center gap-6">
            <div className="flex flex-col gap-2">
              <h2 className="text-2xl sm:text-3xl md:text-4xl font-black text-white tracking-tight leading-tight">
                Fique por dentro das <span className="text-[#C4D600]">novidades</span>
              </h2>
              <p className="text-sm sm:text-base text-[#b6c4fe] leading-relaxed max-w-lg mx-auto">
                Receba em primeira mão lançamentos exclusivos, convites para eventos privados e dicas de especialistas em óptica.
              </p>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); }} className="w-full max-w-md flex flex-col sm:flex-row items-center gap-3">
              <input
                type="email"
                required
                placeholder="Seu melhor e-mail"
                className="w-full bg-white/10 border border-white/20 rounded-full px-6 py-3.5 text-white placeholder:text-white/50 text-sm focus:outline-none focus:border-[#C4D600] focus:bg-white/15 transition-all"
              />
              <button
                type="submit"
                className="w-full sm:w-auto bg-[#C4D600] text-[#061748] text-sm font-black px-8 py-3.5 rounded-full hover:brightness-110 active:scale-95 transition-all shadow-[0_4px_20px_rgba(196,214,0,0.3)] whitespace-nowrap cursor-pointer"
              >
                Inscrever-se
              </button>
            </form>

            <p className="text-[11px] text-white/40 mt-2">
              Respeitamos sua privacidade. Cancele quando quiser.
            </p>
          </div>
        </div>
      </section>

      <PageBuilderBlocks data={pageEditor.puck.home} interleave />

    </div>
  );
}