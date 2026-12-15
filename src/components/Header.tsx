import React, { useEffect, useRef, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppPage } from '../types';
import { TextMarquee } from './TextMarquee';
import { useWishlist } from './WishlistContext';
import { NotificationBell } from './NotificationBell';
import { useNavigate } from '../lib/navigation';
import { SITE_CONFIG, useCatalogProducts, useSiteData } from '../lib/siteStore';
import { useStoreSettings } from '../lib/storeSettings';
import { ChristmasNavLights, ChristmasSurprise } from './ChristmasTheme';

type CatalogCategory = 'armacoes' | 'oculos-de-sol' | 'lentes-de-grau';

interface HeaderProps {
  currentPage: AppPage;
  onNavigate: (page: AppPage) => void;
  onOpenCatalog?: (category: CatalogCategory) => void;
  onOpenStores?: () => void;
  onOpenSearch?: () => void;
  cartCount: number;
  onOpenCart?: () => void;
  onOpenProfile?: () => void;
  onOpenWishlist?: () => void;
  activeCategory?: CatalogCategory | null;
  isStoresActive?: boolean;
  heroTheme?: 'default' | 'blackfriday';
  userName?: string | null;
  onLogout?: () => void;
}

const isHome = (page: AppPage) => page === 'home';

type NavKey = 'home' | 'produtos' | 'lojas' | 'quem-somos';

export const Header: React.FC<HeaderProps> = ({
  currentPage,
  onNavigate,
  onOpenCatalog,
  onOpenStores,
  onOpenSearch,
  cartCount,
  onOpenCart,
  onOpenProfile,
  onOpenWishlist,
  activeCategory,
  isStoresActive,
  heroTheme = 'default',
  userName,
  onLogout,
}) => {
  const navigate = useNavigate();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const [bannerRotationIndex, setBannerRotationIndex] = useState(0);
  const storeSettings = useStoreSettings();
  const christmasEnabled = storeSettings.seasonal.christmasEnabled;
  const referralEnabled = storeSettings.referral?.enabled === true;
  const isBannerRotation = SITE_CONFIG.activeBannerId === '__rotation__';
  const activeCustomBanner = SITE_CONFIG.customBanners.find((banner) => banner.id === SITE_CONFIG.activeBannerId)
    ?? (isBannerRotation ? SITE_CONFIG.customBanners[bannerRotationIndex % Math.max(1, SITE_CONFIG.customBanners.length)] : undefined);
  const isBlackFriday = !christmasEnabled && (activeCustomBanner
    ? activeCustomBanner.theme === 'blackfriday'
    : SITE_CONFIG.activeBannerId === 'blackfriday' || (SITE_CONFIG.activeBannerId === null && heroTheme === 'blackfriday'));
  const announcements = christmasEnabled
    ? ['PRESENTEIE COM UM NOVO OLHAR', 'ENCONTRE UM PRESENTE COM A SUA CARA', 'EMBRULHE MOMENTOS ESPECIAIS']
    : activeCustomBanner?.announcements ?? SITE_CONFIG.announcements[isBlackFriday ? 'blackfriday' : 'default'];
  const wishlistCount = useWishlist().ids.length;
  useSiteData();
  // Sem nenhuma armação ativa, "Armações" sai do menu (enquanto o catálogo carrega, continua aparecendo)
  const { products: activeProducts, loading: catalogLoading } = useCatalogProducts();
  const showFrames = catalogLoading || activeProducts.length === 0 || activeProducts.some((p) => p.category === 'armacoes');

  useEffect(() => {
    if (!isBannerRotation || SITE_CONFIG.customBanners.length < 2) return;
    const timer = window.setInterval(() => {
      setBannerRotationIndex((index) => (index + 1) % SITE_CONFIG.customBanners.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [isBannerRotation, SITE_CONFIG.customBanners.length]);

  const navRefs = useRef<Record<string, HTMLElement | null>>({});
  const [productsOpen, setProductsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);
  const [scrolledPastHero, setScrolledPastHero] = useState(false);
  const [hoveringTop, setHoveringTop] = useState(false);

  useEffect(() => {
    if (!userMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [userMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    // Com a gaveta aberta a página de trás não rola junto
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', closeOnEscape);
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileMenuOpen]);

  // A home não tem mais o hero de tela cheia (agora é banner em carrossel): o menu fica sempre visível, como nas outras páginas
  useLayoutEffect(() => {
    setScrolledPastHero(true);
  }, [currentPage]);

  /* Zona de hover no topo — revela a navbar quando o mouse entra nos primeiros 120px */
  const navVisible = scrolledPastHero || hoveringTop;

  const activeKey: NavKey | null =
    currentPage === 'home'
      ? 'home'
      : isStoresActive
        ? 'lojas'
        : currentPage === 'about'
          ? 'quem-somos'
          : activeCategory || currentPage === 'allProducts'
          ? 'produtos'
          : null;

  useLayoutEffect(() => {
    if (!activeKey) {
      setIndicator(null);
      return;
    }
    const el = navRefs.current[activeKey];
    if (!el) return;

    const updateIndicator = () => {
      setIndicator({ left: el.offsetLeft, width: el.offsetWidth });
    };
    updateIndicator();

    const resizeObserver = new ResizeObserver(updateIndicator);
    Object.values(navRefs.current).forEach((navItem) => {
      if (navItem) resizeObserver.observe(navItem);
    });

    return () => resizeObserver.disconnect();
  }, [activeKey]);

  const getNavClass = (isActive: boolean) =>
    `relative text-sm font-semibold whitespace-nowrap transition-colors py-1 cursor-pointer flex items-center gap-1.5 ${
      isActive
        ? 'text-[#061748]'
        : 'text-[#45464f] hover:text-[#061748]'
    } ${christmasEnabled ? 'christmas-nav-link' : ''}`;
  return (
    <>
      {/* Zona de hover invisível no topo — revela a navbar ao passar o mouse nos primeiros 120px */}
      {isHome(currentPage) && !scrolledPastHero && (
        <div
          className="fixed top-0 left-0 w-full h-[120px] z-40"
          onMouseEnter={() => setHoveringTop(true)}
          onMouseLeave={() => setHoveringTop(false)}
          aria-hidden="true"
        />
      )}
      <header
        className={`fixed top-0 left-0 w-full z-50 transition-none xl:transition-all duration-300 ${
          isHome(currentPage) && !navVisible
            ? 'opacity-100 translate-y-0 pointer-events-auto xl:opacity-0 xl:pointer-events-none xl:-translate-y-full'
            : 'opacity-100 translate-y-0 pointer-events-auto'
        } ${!isHome(currentPage) || scrolledPastHero ? 'bg-white' : ''}`}
        onMouseEnter={() => setHoveringTop(true)}
        onMouseLeave={() => setHoveringTop(false)}
      >
        {/* Top Bar Announcement */}
      <div className={`hidden sm:block text-[11px] font-bold tracking-wider uppercase py-2 px-4 sm:px-8 text-center select-none transition-colors duration-300 ${christmasEnabled ? 'christmas-announcement' : isBlackFriday ? 'bg-black text-[#C4D600]' : isHome(currentPage) ? 'bg-[#061748]/80 backdrop-blur-md text-white' : 'bg-[#061748] text-[#ffffff]'}`}>
        {christmasEnabled ? (
          <div className="christmas-announcement-content">
            <div className="christmas-announcement-copy">
              <span>{announcements[0]}</span>
              <span>{announcements[1]}</span>
              <span>{announcements[2]}</span>
            </div>
            <ChristmasSurprise enabled onOpenCatalog={() => onOpenCatalog?.('armacoes')} />
          </div>
        ) : (
          <TextMarquee
            items={announcements}
            speed={30}
            direction="left"
            separator="|"
            className="w-full"
          />
        )}
      </div>

      {/* Main Header Navigation Bar */}
      <div className={`h-16 sm:h-22 transition-all duration-300 ${christmasEnabled ? 'christmas-nav-shell' : isHome(currentPage) ? 'bg-white border-b border-[#eceef0]' : 'bg-white border-b border-[#c6c5d0]/30 shadow-[0_4px_12px_rgba(5,22,71,0.06)]'}`}>
        {christmasEnabled && <ChristmasNavLights />}
        <div className="relative z-[1] max-w-[1440px] h-full mx-auto px-3 sm:px-5 lg:px-8 xl:px-12 flex items-center justify-between gap-2 sm:gap-4 xl:gap-6">

          {/* Menu à esquerda no tablet; no celular ele fica à direita, junto da sacola (como no Mercado Livre) */}
          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((open) => !open)}
            className="hidden sm:flex xl:hidden shrink-0 w-10 h-10 -ml-1 rounded-full items-center justify-center text-[#061748] hover:bg-[#eceef0] cursor-pointer"
          >
            <span className="material-symbols-outlined text-[26px]">menu</span>
          </button>

          {/* Celular: só o símbolo da marca, pequeno, à esquerda */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            aria-label="Óticas Brasil - início"
            className="sm:hidden shrink-0 h-8 w-[52px] overflow-hidden cursor-pointer"
          >
            <img src="/logos/logo-no-text.png" alt="" className="h-full w-full object-cover" />
          </button>

          {/* Celular: barra de busca no centro */}
          <button
            type="button"
            onClick={onOpenSearch}
            className="sm:hidden flex min-w-0 flex-1 h-10 items-center gap-2 rounded-full border border-[#e0e3e5] bg-[#f2f4f6] px-3.5 text-left text-[13px] text-[#767680] cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px] text-[#45464f]">search</span>
            <span className="truncate">Buscar na Óticas Brasil</span>
          </button>

          {/* Logo completa a partir do tablet */}
          <div
            onClick={() => onNavigate('home')}
            className="hidden sm:flex min-w-0 flex-1 lg:flex-none lg:shrink-0 items-center cursor-pointer group"
          >
            <img
              alt="Óticas Brasil Logo"
              className="h-11 md:h-12 lg:h-9 2xl:h-12 w-auto object-contain transition-transform group-hover:scale-105"
              src="/logos/logo-blue.png"
            />
          </div>

          {/* Nav Links */}
          <nav className="hidden xl:flex shrink-0 items-center gap-4 2xl:gap-6 relative">
            <button
              ref={(el) => { navRefs.current['home'] = el; }}
              onClick={() => onNavigate('home')}
              className={getNavClass(currentPage === 'home')}
            >
              <span className="material-symbols-outlined text-[18px] max-2xl:!hidden">home</span>
              Início
            </button>
            <div
              ref={(el) => { navRefs.current['produtos'] = el; }}
              className="relative"
              onMouseEnter={() => setProductsOpen(true)}
              onMouseLeave={() => setProductsOpen(false)}
            >
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={productsOpen}
                onClick={() => setProductsOpen((o) => !o)}
                className={getNavClass(activeKey === 'produtos')}
              >
                <span className="material-symbols-outlined text-[18px] max-2xl:!hidden">storefront</span>
                Produtos
                <span className={`material-symbols-outlined text-[18px] transition-transform ${productsOpen ? 'rotate-180' : ''}`}>expand_more</span>
              </button>
              {productsOpen && (
                <div className="absolute left-1/2 -translate-x-1/2 top-full pt-3 z-50">
                  <div role="menu" className="min-w-[210px] bg-white border border-[#eceef0] rounded-2xl shadow-xl p-2 animate-fadeIn">
                    {[
                      { label: 'Todos os produtos', icon: 'grid_view', action: () => onNavigate('allProducts'), active: currentPage === 'allProducts' },
                      ...(showFrames ? [{ label: 'Armações', icon: 'eyeglasses', action: () => onOpenCatalog?.('armacoes'), active: activeCategory === 'armacoes' }] : []),
                      { label: 'Óculos de Sol', icon: 'sunny', action: () => onOpenCatalog?.('oculos-de-sol'), active: activeCategory === 'oculos-de-sol' },
                    ].map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        role="menuitem"
                        onClick={() => { setProductsOpen(false); item.action(); }}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold text-left transition-colors cursor-pointer ${
                          item.active ? 'bg-[#061748] text-white' : 'text-[#45464f] hover:bg-[#f2f4f6] hover:text-[#061748]'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[18px]">{item.icon}</span>
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <button
              ref={(el) => { navRefs.current['lojas'] = el; }}
              onClick={() => onOpenStores && onOpenStores()}
              className={getNavClass(!!isStoresActive)}
            >
              <span className="material-symbols-outlined text-[18px] max-2xl:!hidden">location_on</span>
              Lojas
            </button>
            <button
              ref={(el) => { navRefs.current['quem-somos'] = el; }}
              onClick={() => onNavigate('about')}
              className={getNavClass(currentPage === 'about')}
            >
              <span className="material-symbols-outlined text-[18px] max-2xl:!hidden">groups</span>
              Quem somos
            </button>
            {indicator && (
              <span
                className="absolute bottom-0 h-[2px] bg-[#061748] transition-all duration-300 ease-out"
                style={{ left: indicator.left, width: indicator.width }}
              />
            )}
          </nav>

          {/* Computador: barra de busca sempre aberta */}
          <button
            type="button"
            onClick={onOpenSearch}
            className="hidden lg:flex h-10 min-w-0 max-w-md flex-1 items-center gap-2 rounded-full border border-[#e0e3e5] bg-[#f2f4f6] px-4 text-left text-sm text-[#5d5f69] transition-colors hover:border-[#4156b8] hover:bg-white cursor-pointer"
          >
            <span className="material-symbols-outlined shrink-0 text-[20px] text-[#45464f]">search</span>
            <span className="truncate">Buscar óculos, marca ou modelo</span>
          </button>

          {/* Quick Actions */}
          <div className="flex shrink-0 items-center gap-0 sm:gap-1.5">
            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((open) => !open)}
              className="flex sm:hidden w-10 h-10 rounded-full items-center justify-center text-[#061748] hover:bg-[#eceef0] cursor-pointer"
            >
              <span className="material-symbols-outlined text-[26px]">menu</span>
            </button>
            <button
              onClick={onOpenSearch}
              aria-label="Buscar"
              className="hidden sm:flex lg:hidden w-10 h-10 rounded-full items-center justify-center text-[#45464f] hover:text-[#191c1e] hover:bg-[#eceef0] transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[22px]">search</span>
            </button>

            {userName ? (
              <>
                <button
                  aria-label="Lista de Desejos"
                  onClick={onOpenWishlist}
                  className="relative hidden sm:flex w-10 h-10 rounded-full items-center justify-center text-[#45464f] hover:text-[#191c1e] hover:bg-[#eceef0] transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[22px]">favorite</span>
                  <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[#061748] text-white text-[10px] leading-none flex items-center justify-center font-bold">
                    {wishlistCount}
                  </span>
                </button>

                <NotificationBell path={currentPage} />
              </>
            ) : null}

            {/* Sacola: aparece com ou sem login (dá para comprar sem conta) */}
            <button
              type="button"
              onClick={onOpenCart}
              aria-label="Sacola de Compras"
              className="relative w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-[#061748] sm:text-[#45464f] hover:text-[#191c1e] hover:bg-[#eceef0] transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[22px]">shopping_bag</span>
              <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[#dbee2c] text-[#061748] text-[11px] font-bold leading-none flex items-center justify-center shadow-sm">
                {cartCount}
              </span>
            </button>

            {!userName ? (
              <button
                type="button"
                onClick={() => window.location.href = '/login'}
                aria-label="Entrar ou cadastrar"
                className="flex sm:hidden w-10 h-10 rounded-full items-center justify-center text-[#061748] hover:bg-[#eceef0] cursor-pointer"
              >
                <span className="material-symbols-outlined text-[26px]">account_circle</span>
              </button>
            ) : null}

            {!userName ? (
              <button
                type="button"
                onClick={() => window.location.href = '/login'}
                className="hidden sm:inline-flex h-9 items-center gap-2 rounded-full bg-[#061748] px-4 text-xs font-bold text-white shadow-sm transition-all hover:bg-[#0a2060] active:scale-95 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">login</span>
                Entrar / Cadastrar
              </button>
            ) : null}

            <div ref={userMenuRef} className={`relative ${userName ? 'hidden sm:flex' : 'hidden'} items-center ml-1`}>
              <button
                type="button"
                onClick={() => setUserMenuOpen((open) => !open)}
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                aria-label="Menu do usuário"
                className="flex items-center gap-2 rounded-full py-1 pl-1 pr-3 hover:bg-[#f2f4f6] transition-colors cursor-pointer"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#061748] text-xs font-bold text-white select-none">
                  {userName ? userName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'U' : <span className="material-symbols-outlined text-[18px]">person</span>}
                </span>
                {userName && (
                  <span className="max-w-[120px] truncate text-sm font-semibold text-[#061748]">{userName}</span>
                )}
                <span className={`material-symbols-outlined text-[16px] text-[#68748a] transition-transform ${userMenuOpen ? 'rotate-180' : ''}`}>expand_more</span>
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 top-full mt-2 z-[60] min-w-[200px] origin-top-right animate-fadeIn">
                  <div role="menu" className="overflow-hidden rounded-xl border border-[#eceef0] bg-white shadow-xl">
                    {userName && (
                      <div className="border-b border-[#eceef0] px-4 py-3">
                        <p className="truncate text-sm font-bold text-[#061748]">{userName}</p>
                      </div>
                    )}
                    <div className="p-1">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => { setUserMenuOpen(false); onOpenProfile?.(); }}
                        className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-[#45464f] hover:bg-[#f2f4f6] hover:text-[#061748] transition-colors cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]">person</span>
                        Minha Conta
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => { setUserMenuOpen(false); navigate('/minhas-compras'); }}
                        className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-[#45464f] hover:bg-[#f2f4f6] hover:text-[#061748] transition-colors cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]">receipt_long</span>
                        Minhas compras
                      </button>
                      {referralEnabled && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => { setUserMenuOpen(false); navigate('/indique-e-ganhe'); }}
                          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-[#45464f] hover:bg-[#f2f4f6] hover:text-[#061748] transition-colors cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[18px]">card_giftcard</span>
                          Indique e ganhe
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => { setUserMenuOpen(false); onOpenWishlist?.(); }}
                        className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-[#45464f] hover:bg-[#f2f4f6] hover:text-[#061748] transition-colors cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]">favorite</span>
                        Lista de Desejos
                      </button>
                      {onLogout && (
                        <>
                          <div className="my-1 border-t border-[#eceef0]" />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => { setUserMenuOpen(false); onLogout(); }}
                            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-[#b91c1c] hover:bg-[#fef2f2] transition-colors cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[18px]">logout</span>
                            Sair
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

        </div>
      </div>
    </header>
    {/* Menu do celular: gaveta lateral no document.body (o header tem transform, que prenderia o "fixed") */}
    {typeof document !== 'undefined' && createPortal(
      <MobileMenu
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        userName={userName ?? null}
        cartCount={cartCount}
        wishlistCount={wishlistCount}
        showFrames={showFrames}
        currentPage={currentPage}
        activeCategory={activeCategory ?? null}
        isStoresActive={!!isStoresActive}
        onNavigate={onNavigate}
        onOpenCatalog={onOpenCatalog}
        onOpenStores={onOpenStores}
        onOpenSearch={onOpenSearch}
        onOpenCart={onOpenCart}
        onOpenProfile={onOpenProfile}
        onOpenWishlist={onOpenWishlist}
        onLogout={onLogout}
      />,
      document.body,
    )}
  </>
  );
};
interface MobileMenuProps {
  open: boolean;
  onClose: () => void;
  userName: string | null;
  cartCount: number;
  wishlistCount: number;
  showFrames: boolean;
  currentPage: AppPage;
  activeCategory: CatalogCategory | null;
  isStoresActive: boolean;
  onNavigate: (page: AppPage) => void;
  onOpenCatalog?: (category: CatalogCategory) => void;
  onOpenStores?: () => void;
  onOpenSearch?: () => void;
  onOpenCart?: () => void;
  onOpenProfile?: () => void;
  onOpenWishlist?: () => void;
  onLogout?: () => void;
}

/* Gaveta do menu no celular: logo grande, acesso à conta e navegação em itens grandes para o dedo */
const MobileMenu: React.FC<MobileMenuProps> = ({
  open, onClose, userName, cartCount, wishlistCount, showFrames, currentPage, activeCategory, isStoresActive,
  onNavigate, onOpenCatalog, onOpenStores, onOpenSearch, onOpenCart, onOpenProfile, onOpenWishlist, onLogout,
}) => {
  const navigate = useNavigate();
  const referralEnabled = useStoreSettings().referral?.enabled === true;
  const go = (action?: () => void) => () => { onClose(); action?.(); };
  const initials = userName ? userName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() : '';
  const firstName = userName ? userName.split(/\s+/)[0] : '';

  const navItems = [
    { label: 'Início', icon: 'home', action: () => onNavigate('home'), active: currentPage === 'home' },
    { label: 'Todos os produtos', icon: 'grid_view', action: () => onNavigate('allProducts'), active: currentPage === 'allProducts' },
    ...(showFrames ? [{ label: 'Armações', icon: 'eyeglasses', action: () => onOpenCatalog?.('armacoes'), active: activeCategory === 'armacoes' }] : []),
    { label: 'Óculos de Sol', icon: 'sunny', action: () => onOpenCatalog?.('oculos-de-sol'), active: activeCategory === 'oculos-de-sol' },
    { label: 'Descubra seu óculos', icon: 'auto_awesome', action: () => onNavigate('quiz'), active: currentPage === 'quiz' },
    { label: 'Nossas lojas', icon: 'location_on', action: () => onOpenStores?.(), active: isStoresActive },
    { label: 'Quem somos', icon: 'groups', action: () => onNavigate('about'), active: currentPage === 'about' },
  ];

  return (
    <div
      className={`fixed inset-0 z-[70] xl:hidden transition-[visibility] duration-300 ${open ? 'visible' : 'invisible pointer-events-none'}`}
      aria-hidden={!open}
    >
      <div
        className={`absolute inset-0 bg-[#061748]/50 backdrop-blur-[2px] transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`}
        onClick={onClose}
      />
      <nav
        aria-label="Menu principal"
        className={`absolute inset-y-0 left-0 flex w-[86vw] max-w-[360px] flex-col bg-white shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${open ? 'translate-x-0' : '-translate-x-full'}`}
      >
        {/* Topo com a logo em destaque */}
        <div className="flex items-center justify-between px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-4 border-b border-[#eceef0]">
          <button type="button" onClick={go(() => onNavigate('home'))} className="cursor-pointer" aria-label="Ir para o início">
            <img src="/logos/logo-blue.png" alt="Óticas Brasil" className="h-14 w-auto max-w-[200px] object-contain" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar menu"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#45464f] bg-[#f2f4f6] hover:bg-[#e6e8ea] cursor-pointer"
          >
            <span className="material-symbols-outlined text-[22px]">close</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4">
          {/* Busca (no celular a lupa saiu do header para a logo caber grande) */}
          <button
            type="button"
            onClick={go(onOpenSearch)}
            className="mb-4 w-full h-12 flex items-center gap-3 rounded-full border border-[#e0e3e5] bg-[#f7f9fb] px-4 text-left text-sm text-[#767680] cursor-pointer"
          >
            <span className="material-symbols-outlined text-[22px] text-[#45464f]">search</span>
            Buscar óculos, marcas...
          </button>

          {/* Conta */}
          {userName ? (
            <button
              type="button"
              onClick={go(onOpenProfile)}
              className="w-full flex items-center gap-3 rounded-2xl bg-[#061748] p-4 text-left text-white cursor-pointer"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#dbee2c] text-sm font-black text-[#061748]">
                {initials || 'U'}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-bold">Olá, {firstName}</span>
                <span className="block text-xs text-white/70">Ver minha conta e pedidos</span>
              </span>
              <span className="material-symbols-outlined text-[20px] text-white/70">chevron_right</span>
            </button>
          ) : (
            <div className="rounded-2xl bg-[#f2f4f6] p-4">
              <p className="text-sm font-bold text-[#061748]">Bem-vindo à Óticas Brasil</p>
              <p className="mt-0.5 text-xs text-[#45464f]">Entre para acompanhar pedidos e salvar favoritos.</p>
              <button
                type="button"
                onClick={go(() => { window.location.href = '/login'; })}
                className="mt-3 w-full h-11 rounded-full bg-[#061748] text-sm font-bold text-white flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
              >
                <span className="material-symbols-outlined text-[18px]">login</span>
                Entrar / Cadastrar
              </button>
            </div>
          )}

          {/* Navegação */}
          <p className="mt-6 mb-2 px-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#8a8c96]">Navegar</p>
          <ul className="flex flex-col gap-1">
            {navItems.map((item) => (
              <li key={item.label}>
                <button
                  type="button"
                  onClick={go(item.action)}
                  className={`w-full flex items-center gap-3 rounded-xl px-3 py-3.5 text-left text-[15px] font-semibold transition-colors cursor-pointer ${
                    item.active ? 'bg-[#eef1fb] text-[#061748]' : 'text-[#191c1e] hover:bg-[#f2f4f6]'
                  }`}
                >
                  <span className={`material-symbols-outlined text-[22px] ${item.active ? 'text-[#4156b8]' : 'text-[#45464f]'}`}>{item.icon}</span>
                  <span className="flex-1">{item.label}</span>
                  <span className="material-symbols-outlined text-[18px] text-[#c6c5d0]">chevron_right</span>
                </button>
              </li>
            ))}
          </ul>

          {/* Atalhos da conta */}
          {userName && (
            <>
              <p className="mt-6 mb-2 px-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#8a8c96]">Minhas compras</p>
              <button
                type="button"
                onClick={go(() => navigate('/minhas-compras'))}
                className="mb-2 flex w-full items-center gap-3 rounded-2xl border border-[#eceef0] p-3.5 text-left cursor-pointer hover:bg-[#f7f9fb]"
              >
                <span className="material-symbols-outlined text-[22px] text-[#4156b8]">receipt_long</span>
                <span className="flex-1 text-sm font-bold text-[#061748]">Meus pedidos</span>
                <span className="material-symbols-outlined text-[18px] text-[#c6c5d0]">chevron_right</span>
              </button>
              {referralEnabled && (
                <button
                  type="button"
                  onClick={go(() => navigate('/indique-e-ganhe'))}
                  className="mb-2 flex w-full items-center gap-3 rounded-2xl border border-[#eceef0] p-3.5 text-left cursor-pointer hover:bg-[#f7f9fb]"
                >
                  <span className="material-symbols-outlined text-[22px] text-[#4156b8]">card_giftcard</span>
                  <span className="flex-1 text-sm font-bold text-[#061748]">Indique e ganhe</span>
                  <span className="material-symbols-outlined text-[18px] text-[#c6c5d0]">chevron_right</span>
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={go(onOpenCart)} className="flex flex-col items-start gap-1 rounded-2xl border border-[#eceef0] p-3.5 text-left cursor-pointer hover:bg-[#f7f9fb]">
                  <span className="material-symbols-outlined text-[22px] text-[#4156b8]">shopping_bag</span>
                  <span className="text-sm font-bold text-[#061748]">Sacola</span>
                  <span className="text-xs text-[#45464f]">{cartCount} {cartCount === 1 ? 'item' : 'itens'}</span>
                </button>
                <button type="button" onClick={go(onOpenWishlist)} className="flex flex-col items-start gap-1 rounded-2xl border border-[#eceef0] p-3.5 text-left cursor-pointer hover:bg-[#f7f9fb]">
                  <span className="material-symbols-outlined text-[22px] text-[#4156b8]">favorite</span>
                  <span className="text-sm font-bold text-[#061748]">Favoritos</span>
                  <span className="text-xs text-[#45464f]">{wishlistCount} {wishlistCount === 1 ? 'salvo' : 'salvos'}</span>
                </button>
              </div>
            </>
          )}
        </div>

        {userName && onLogout && (
          <div className="border-t border-[#eceef0] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={go(onLogout)}
              className="w-full flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-[#b91c1c] hover:bg-[#fef2f2] cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">logout</span>
              Sair da conta
            </button>
          </div>
        )}
      </nav>
    </div>
  );
};
