/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { withOffer } from './lib/promotions';
import { trackCart, trackOrder, trackPage } from './lib/track';
import { useCartPromotions } from './components/CartPromotions';
import { EMPTY_SHIPPING, type ShippingState } from './components/ShippingOptions';
import { usePathname } from 'next/navigation';
import { useNavigate } from './lib/navigation';
import { clientRouteName, clientRouteTitle, productSlugFromPath } from './lib/clientRoutes';
import { SiteRoutesContext, type SiteRouteName } from './siteRoutes';
import { Header } from './components/Header';
import {
  AboutPage,
  CatalogModal,
  CepModal,
  CheckoutPage,
  ComparePage,
  FramesPage,
  GuestOrderPage,
  HomePage,
  LensesPage,
  LensGuideModal,
  LoginPage,
  NotFoundPage,
  OrdersPage,
  preloadViews,
  PrivacyPolicyPage,
  ProductPage,
  ProfilePage,
  QuizPage,
  RayBanMetaPage,
  ReferralPage,
  ReturnsPolicyPage,
  SearchModal,
  SpecialistChat,
  StoresModal,
  SunglassesPage,
  SupportModal,
  TaxasAsaasPage,
  WishlistPage,
} from './views/lazyViews';
import { REFERRAL_CODE_KEY, REFERRAL_PARAM, resetMyReferralCode } from './lib/referral';
import { GuestOrderLookup } from './components/GuestOrderLookup';
import { clearGuestOrders, orderPath, saveGuestOrder } from './lib/guestOrders';
import { OrderSuccessModal } from './components/OrderSuccessModal';
import { CartDrawer } from './components/CartDrawer';
import { ADD_TO_BAG_EVENT } from './components/ProductCard';
import { ProductPageSkeleton } from './components/ProductSkeleton';
import { DEFAULT_SETTINGS, maxInstallmentsFor, protectionCostFor, useStoreSettings } from './lib/storeSettings';
import { productIdCandidates, productPath, productSlug } from './lib/productUrl';
import type { PaymentInfo } from './components/PaymentInstructions';
import { readJsonResponse } from './lib/utils';
import { CardFormData, EMPTY_CARD, validateCardForm } from './components/StepPayment';
import { getDiscountPolicies, getCustomerStatus, invalidateCustomerStatus, useCatalogProducts, validateCoupon } from './lib/siteStore';
import { LENS_OPTIONS } from './data/mockData';
import { Footer } from './components/Footer';
import { MaintenancePage } from './components/MaintenancePage';
import { PENDING_COUPON_KEY } from './components/NewYearTheme';
import { NewYearFireworksShow } from './components/NewYearFireworksShow';
import { useToast } from './components/ToastContext';
import { CheckoutAccount, type AccountUser } from './components/CheckoutAccount';
import { CompareBar } from './components/CompareContext';
import { usePickupStores } from './components/StoreAvailability';
import { PendingPaymentBanner } from './components/PendingPaymentBanner';
import { CookieNotice } from './components/CookieNotice';

import { CATALOG_PRODUCTS } from './lib/siteStore';
import {
  CustomerData,
  AddressData,
  OrderItem,
  PaymentMethod,
  DeliveryMethod,
  EyewearProduct,
  AppPage
} from './types';

// Helper to derive current page type from pathname for Header styling/logic
const getPageFromPath = (pathname: string): AppPage => {
  if (pathname.startsWith('/produto/')) return 'product';
  if (pathname === '/armacoes') return 'frames';
  if (pathname === '/oculos-de-sol') return 'sunglasses';
  if (pathname === '/lentes-de-grau') return 'lenses';
  if (pathname === '/lista-de-desejos') return 'wishlist';
  if (pathname === '/todos-os-produtos') return 'allProducts';
  if (pathname === '/quem-somos') return 'about';
  if (pathname === '/minha-conta') return 'profile';
  if (pathname === '/minhas-compras' || pathname.startsWith('/pedido/')) return 'orders';
  if (pathname === '/checkout') return 'checkout';
  if (pathname === '/taxas') return 'taxas';
  if (pathname === '/politica-de-privacidade') return 'privacy';
  if (pathname === '/trocas-e-devolucoes') return 'returnsPolicy';
  if (pathname === '/indique-e-ganhe') return 'referral';
  // Sem estas, a página caía como 'home' e a navbar ficava escondida (ela só some na home)
  if (pathname === '/comparar') return 'compare';
  if (pathname === '/rayban-meta') return 'raybanMeta';
  if (pathname === '/descubra-seu-oculos') return 'quiz';
  return 'home';
};

const ACCOUNT_HINT_KEY = 'oticas-account-name';
const CHECKOUT_STATE_KEY = 'oticas-checkout';
// Dados digitados por quem compra sem cadastro: sobrevivem a uma recarga, mas somem ao fechar a aba
const GUEST_FORM_KEY = 'oticas-checkout-dados';
const bagLines = (items: OrderItem[]) => items.map((item) => ({
  productId: item.id,
  quantity: item.quantity,
  options: { color: item.color, size: item.size, lensType: item.lensType },
}));
// Páginas em que a sessão é conferida antes de mostrar (o checkout abre também sem conta)
const ACCOUNT_PATHS = ['/checkout', '/minha-conta', '/minhas-compras'];

/* Uma tentativa de compra: a chave vale enquanto o que será cobrado não muda */
interface CheckoutAttempt { key: string; fingerprint: string }
interface SavedCheckout {
  items: OrderItem[];
  deliveryMethod: DeliveryMethod;
  pickupStoreId: string | null;
  paymentMethod: PaymentMethod;
  installments: number;
  attempt: CheckoutAttempt | null;
  savedAt: number;
}
const newAttemptKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto
  ? crypto.randomUUID()
  : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`);

const EMPTY_ADDRESS: AddressData = {
  cep: '',
  street: '',
  number: '',
  complement: '',
  neighborhood: '',
  city: '',
  state: '',
};

// Wrapper component to handle product slug lookup
function ProductPageRoute({
  onGoToCheckout,
  onOpenLensGuide,
  onOpenCepModal,
  onSelectProduct,
  onGoToCheckoutWithProduct,
  onAddToCart
}: {
  onGoToCheckout: (item: OrderItem | OrderItem[]) => void;
  onOpenLensGuide: () => void;
  onOpenCepModal: () => void;
  onSelectProduct?: (product: EyewearProduct) => void;
  onGoToCheckoutWithProduct?: (product: EyewearProduct) => void;
  onAddToCart: (item: OrderItem) => void;
}) {
  const rawSlug = productSlugFromPath(usePathname());
  // Assina o catálogo: no acesso direto ao link o produto só existe depois que a API responde
  const { products, loading, error } = useCatalogProducts();
  // Link com nome (/produto/nome-do-produto-123) ou só o código (/produto/123)
  const candidates = [rawSlug, ...productIdCandidates(rawSlug)];
  const product = candidates.map((id) => products.find(p => p.id === id)).find(Boolean)
    || (() => {
      const fallback = candidates.map((id) => CATALOG_PRODUCTS.find(p => p.id === id && p.active === true)).find(Boolean);
      return fallback ? withOffer(fallback) : undefined;
    })();

  // Título da aba (mesma regra de app/produto/[slug]/page.tsx)
  const tabTitle = product && (product.seoTitle?.trim()
    || `${product.name}${product.name.toLowerCase().includes(product.brand.toLowerCase()) ? '' : ` ${product.brand}`} | Óticas Brasil`);
  useEffect(() => {
    if (tabTitle) document.title = tabTitle;
  }, [tabTitle]);

  if (!product) {
    if (loading || (products.length === 0 && !error)) {
      return <ProductPageSkeleton />;
    }
    return <div className="py-32 text-center text-xl text-[#061748]">Produto não encontrado.</div>;
  }

  return (
    <ProductPage
      key={product.id}
      product={product}
      onGoToCheckout={onGoToCheckout}
      onOpenLensGuide={onOpenLensGuide}
      onOpenCepModal={onOpenCepModal}
      onSelectProduct={onSelectProduct}
      onGoToCheckoutWithProduct={onGoToCheckoutWithProduct}
      onAddToCart={onAddToCart}
    />
  );
}

/* Página que a loja monta sozinha (clientRoutes) é escolhida pelo endereço e aparece na hora do clique;
   a versão do servidor (children) fica montada sem exibir nada. Nas outras rotas vale a do servidor. */
const HIDDEN_ROUTES: Partial<Record<SiteRouteName, React.ReactNode>> = { notFound: null };
function ActiveRoute({ name, children }: { name: SiteRouteName | null; children: React.ReactNode }) {
  const routes = React.useContext(SiteRoutesContext);
  return (
    <>
      {name && <React.Fragment key={name}>{routes[name]}</React.Fragment>}
      <SiteRoutesContext.Provider value={name ? HIDDEN_ROUTES : routes}>{children}</SiteRoutesContext.Provider>
    </>
  );
}

export default function App({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const settings = useStoreSettings();
  // Painel e comprovante (página de impressão) não usam o cabeçalho/rodapé da loja
  if (pathname.startsWith('/admin') || pathname.startsWith('/comprovante')) return <>{children}</>;
  if (settings.maintenance.enabled) {
    return <MaintenancePage storeName={settings.store.name} message={settings.maintenance.message} />;
  }
  return <SiteApp>{children}</SiteApp>;
}

function SiteApp({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const location = { pathname: usePathname() };
  const toast = useToast();
  useEffect(preloadViews, []);
  // A página do produto se registra sozinha, com o código do produto
  useEffect(() => {
    if (!location.pathname.startsWith('/produto/')) trackPage(location.pathname);
  }, [location.pathname]);

  // Indique e ganhe: quem chega pelo link (?indicacao=CODIGO) guarda o código; ele entra sozinho como cupom na sacola
  useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get(REFERRAL_PARAM)?.trim().toUpperCase();
    if (!code) return;
    url.searchParams.delete(REFERRAL_PARAM);
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    fetch(`/api/store/referral/${encodeURIComponent(code)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        const invite = result?.invite as { code: string; name: string; discount: boolean; firstPurchaseOnly: boolean } | null;
        if (!invite) return;
        try { localStorage.setItem(REFERRAL_CODE_KEY, invite.code); } catch { /* navegador sem storage */ }
        toast.success(
          invite.name ? `${invite.name} te indicou!` : 'Você foi indicado!',
          invite.discount
            ? `O seu desconto entra sozinho na sacola${invite.firstPurchaseOnly ? ', na sua primeira compra' : ''}.`
            : 'A indicação entra sozinha na sua sacola.',
        );
      })
      .catch(() => undefined);
  }, [toast]);

  // Link do aviso com cupom (?cupom=CODIGO): o código já aparece preenchido no resumo do pedido
  useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get('cupom')?.trim().toUpperCase();
    if (!code) return;
    url.searchParams.delete('cupom');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    if (!/^[A-Z0-9_-]{3,40}$/.test(code)) return;
    try { sessionStorage.setItem(PENDING_COUPON_KEY, code); } catch { return; }
    toast.success(`Cupom ${code} guardado`, 'Ele aparece preenchido no resumo do pedido. É só aplicar.');
  }, [toast]);
  const settings = useStoreSettings();
  const currentPage = getPageFromPath(location.pathname);

  // Vai para o topo só depois que a página nova abriu (antes rolava a página atual para o topo e só então trocava).
  // No voltar/avançar do navegador a posição anterior é mantida.
  const poppedRef = React.useRef(false);
  useEffect(() => {
    const onPop = () => { poppedRef.current = true; };
    // Na captura: precisa rodar antes do Next trocar a página, senão a marca sobrava para o próximo clique (que abria no meio da tela)
    window.addEventListener('popstate', onPop, true);
    return () => window.removeEventListener('popstate', onPop, true);
  }, []);
  useEffect(() => {
    if (poppedRef.current) {
      poppedRef.current = false;
      return;
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [location.pathname]);
  useEffect(() => {
    const title = clientRouteTitle(location.pathname);
    if (title) document.title = title;
  }, [location.pathname]);

  const [customer, setCustomer] = useState<CustomerData>({ name: '', cpf: '', email: '', phone: '' });
  const [account, setAccount] = useState<AccountUser | null>(null);
  const requiresAccount = ACCOUNT_PATHS.includes(location.pathname);
  const [authLoading, setAuthLoading] = useState(requiresAccount);
  /* Nome da última conta logada neste navegador: a navbar já abre "logada" enquanto o servidor confirma a sessão,
     em vez de piscar "Entrar / Cadastrar" a cada página carregada do zero */
  const [accountHint, setAccountHint] = useState<string | null>(() => {
    try { return localStorage.getItem(ACCOUNT_HINT_KEY); } catch { return null; }
  });
  const [sessionChecked, setSessionChecked] = useState(false);
  const [cartReadyFor, setCartReadyFor] = useState<string | null>(null);
  const [address, setAddress] = useState<AddressData>(EMPTY_ADDRESS);
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('sedex');
  const [pickupStoreId, setPickupStoreId] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pix');
  const [installments, setInstallments] = useState(1);
  const [protection, setProtection] = useState(false);
  const [paymentInfo, setPaymentInfo] = useState<PaymentInfo | null>(null);
  const [cardData, setCardData] = useState<CardFormData>(EMPTY_CARD);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [shipping, setShipping] = useState<ShippingState>(EMPTY_SHIPPING);
  const pickupStores = usePickupStores();

  // Preço da sacola acompanha o catálogo: oferta relâmpago que começa ou acaba muda o valor do item
  const { products: storeProducts } = useCatalogProducts();
  useEffect(() => {
    if (!storeProducts.length) return;
    const byId = new Map(storeProducts.map((product) => [product.id, product]));
    setItems((prev) => {
      let changed = false;
      const next = prev.map((item) => {
        const product = byId.get(item.id);
        if (!product) return item;
        const lensExtra = LENS_OPTIONS.find((lens) => lens.name === item.lensType)?.includedPrice ?? 0;
        const price = Math.round((Number(product.price) + lensExtra) * 100) / 100;
        if (Math.abs(price - item.price) < 0.005) return item;
        changed = true;
        return { ...item, price };
      });
      return changed ? next : prev;
    });
  }, [storeProducts]);
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false);

  /* Sacola e escolhas do checkout sobrevivem a recarga (ligação, app do banco, bateria). Cartão nunca é guardado.
     checkoutKey identifica a tentativa de compra: se a resposta se perder e a pessoa tentar de novo, o servidor
     devolve o mesmo pedido em vez de cobrar duas vezes. */
  const [checkoutAttempt, setCheckoutAttempt] = useState<CheckoutAttempt | null>(null);
  const [checkoutRestored, setCheckoutRestored] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CHECKOUT_STATE_KEY) || 'null') as SavedCheckout | null;
      if (saved && Array.isArray(saved.items) && Date.now() - (saved.savedAt || 0) < 7 * 24 * 60 * 60 * 1000) {
        if (saved.items.length) setItems(saved.items);
        if (saved.deliveryMethod === 'sedex' || saved.deliveryMethod === 'boutique') setDeliveryMethod(saved.deliveryMethod);
        if (saved.pickupStoreId) setPickupStoreId(saved.pickupStoreId);
        if (saved.paymentMethod === 'pix' || saved.paymentMethod === 'card' || saved.paymentMethod === 'boleto') setPaymentMethod(saved.paymentMethod);
        if (saved.installments) setInstallments(saved.installments);
        if (saved.attempt?.key) setCheckoutAttempt(saved.attempt);
      }
    } catch {
      // sem localStorage ou dado antigo: começa do zero
    }
    try {
      const form = JSON.parse(sessionStorage.getItem(GUEST_FORM_KEY) || 'null') as { customer?: CustomerData; address?: AddressData } | null;
      // Se a conta carregou antes, os dados dela ficam
      if (form?.customer) setCustomer((current) => (current.email ? current : { ...current, ...form.customer }));
      if (form?.address) setAddress((current) => (current.cep ? current : { ...EMPTY_ADDRESS, ...form.address }));
    } catch {
      // sem sessionStorage: a pessoa digita de novo
    }
    setCheckoutRestored(true);
  }, []);
  useEffect(() => {
    if (!checkoutRestored || account || authLoading || location.pathname !== '/checkout' || isSuccessModalOpen) return;
    try {
      sessionStorage.setItem(GUEST_FORM_KEY, JSON.stringify({ customer, address }));
    } catch {
      // armazenamento bloqueado: segue sem salvar
    }
  }, [checkoutRestored, account, authLoading, location.pathname, isSuccessModalOpen, customer, address]);
  useEffect(() => {
    if (!checkoutRestored) return;
    try {
      // Pedido feito: a sacola não volta numa recarga (o pagamento pendente fica em Meus pedidos)
      if (!items.length || isSuccessModalOpen) {
        localStorage.removeItem(CHECKOUT_STATE_KEY);
        return;
      }
      const state: SavedCheckout = { items, deliveryMethod, pickupStoreId, paymentMethod, installments, attempt: checkoutAttempt, savedAt: Date.now() };
      localStorage.setItem(CHECKOUT_STATE_KEY, JSON.stringify(state));
    } catch {
      // armazenamento cheio ou bloqueado: segue sem salvar
    }
  }, [checkoutRestored, items, deliveryMethod, pickupStoreId, paymentMethod, installments, checkoutAttempt, isSuccessModalOpen]);

  // Mantém a seleção válida quando a loja desativa uma forma de pagamento ou entrega
  useEffect(() => {
    const { pix, card, boleto } = settings.payment;
    const enabledPayments: PaymentMethod[] = [];
    if (pix.enabled) enabledPayments.push('pix');
    if (card.enabled) enabledPayments.push('card');
    if (boleto.enabled) enabledPayments.push('boleto');
    if (enabledPayments.length && !enabledPayments.includes(paymentMethod)) setPaymentMethod(enabledPayments[0]);
    const { homeEnabled, pickupEnabled } = settings.delivery;
    if (deliveryMethod === 'sedex' && !homeEnabled && pickupEnabled) setDeliveryMethod('boutique');
    if (deliveryMethod === 'boutique' && !pickupEnabled && homeEnabled) setDeliveryMethod('sedex');
  }, [settings, paymentMethod, deliveryMethod]);

  // Coupon state
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [couponDiscount, setCouponDiscount] = useState<number>(0);

  // Automatic discounts (policies) state
  const [policyDiscount, setPolicyDiscount] = useState<number>(0);
  const [appliedPolicyId, setAppliedPolicyId] = useState<string | null>(null);

  // Submission state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [isGuestOrder, setIsGuestOrder] = useState(false);
  // Modals
  const [isCatalogOpen, setIsCatalogOpen] = useState(false);
  const [catalogCategory, setCatalogCategory] = useState<'armacoes' | 'oculos-de-sol' | 'lentes-de-grau'>('armacoes');
  const [isStoresOpen, setIsStoresOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isLensGuideOpen, setIsLensGuideOpen] = useState(false);
  const [isCepOpen, setIsCepOpen] = useState(false);
  const [isSupportOpen, setIsSupportOpen] = useState(false);
  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);
  const specialistWhatsappDigits = settings.store.whatsapp.replace(/\D/g, '');
  const specialistWhatsappNumber = specialistWhatsappDigits
    ? (specialistWhatsappDigits.startsWith('55') ? specialistWhatsappDigits : `55${specialistWhatsappDigits}`)
    : '5562993747027';
  const [isSpecialistChatOpen, setIsSpecialistChatOpen] = useState(false);
  
  // Hero theme state (shared between HomePage and Header)
  const [heroTheme, setHeroTheme] = useState<'default' | 'blackfriday'>('default');

  // Busca sessão em rotas públicas para o Header; respondida uma vez, não repete a cada página (entrar e sair já atualizam a conta)
  const sessionAnswered = React.useRef(false);
  useEffect(() => {
    if (ACCOUNT_PATHS.includes(location.pathname)) return;
    if (account || sessionAnswered.current) return;
    let active = true;
    fetch('/api/auth/session', { credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json() as Promise<{ user: AccountUser | null }>;
      })
      .then((data) => {
        if (!active) return;
        setSessionChecked(true);
        if (data) sessionAnswered.current = true;
        if (data?.user) setAccount(data.user);
        else if (data) setAccountHint(null); // servidor respondeu que não há sessão
      })
      .catch(() => { if (active) setSessionChecked(true); });
    return () => { active = false; };
  }, [location.pathname, account]);

  // Guarda/limpa o nome usado pela navbar enquanto a sessão é conferida
  useEffect(() => {
    try {
      if (account?.name) {
        localStorage.setItem(ACCOUNT_HINT_KEY, account.name);
        setAccountHint(account.name);
      } else if (sessionChecked && !accountHint) {
        localStorage.removeItem(ACCOUNT_HINT_KEY);
      }
    } catch {
      // Navegador sem localStorage: navbar só espera o servidor
    }
  }, [account, sessionChecked, accountHint]);

  useEffect(() => {
    if (!ACCOUNT_PATHS.includes(location.pathname)) return;
    let active = true;
    setAuthLoading(true);
    fetch('/api/auth/session', { credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Não foi possível verificar sua conta.');
        return response.json() as Promise<{ user: AccountUser | null }>;
      })
      .then(({ user }) => {
        if (!active) return;
        setSessionChecked(true);
        sessionAnswered.current = true;
        if (!user) { setAccountHint(null); return; }
        setAccount(user);
        setCustomer((current) => ({
          ...current,
          name: user.name,
          email: user.email,
          cpf: user.cpf || current.cpf,
          phone: user.phone || current.phone,
        }));
        if (user.address) setAddress({ ...EMPTY_ADDRESS, ...user.address });
      })
      .catch((error: unknown) => {
        if (!active) return;
        toast.error(
          'Não foi possível verificar sua conta',
          error instanceof Error ? error.message : 'Tente recarregar a página.',
        );
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, [location.pathname, toast]);

  useEffect(() => {
    if (!account) {
      setCartReadyFor(null);
      return;
    }
    let active = true;
    const loadCart = async () => {
      const response = await fetch('/api/cart', { credentials: 'same-origin' });
      const cartResult = await response.json() as {
        items?: Array<{ productId: string; quantity: number; options?: Record<string, string> }>;
        error?: string;
      };
      if (!response.ok) throw new Error(cartResult.error || 'Não foi possível carregar sua sacola.');
      if (!Array.isArray(cartResult.items) || cartResult.items.length === 0) {
        if (active) setCartReadyFor(account.id);
        return;
      }

      const productResponse = await fetch('/api/store/products');
      const productResult = await productResponse.json() as { products?: EyewearProduct[] };
      if (!productResponse.ok || !Array.isArray(productResult.products)) {
        throw new Error('Não foi possível carregar os produtos da sacola.');
      }
      const products = new Map(productResult.products.map((product) => [product.id, product]));
      const restoredItems = cartResult.items.flatMap((cartItem) => {
        const product = products.get(cartItem.productId);
        if (!product) return [];
        const color = cartItem.options?.color || product.colorName || 'Padrão';
        const size = cartItem.options?.size || product.calibre || 'Único';
        const lensType = cartItem.options?.lensType || '';
        const lensExtra = LENS_OPTIONS.find((lens) => lens.name === lensType)?.includedPrice ?? 0;
        return [{
          id: product.id,
          name: product.name,
          subtitle: size && size !== 'N/A' ? `${color} • Calibre ${size}` : color,
          color,
          size,
          lensType,
          price: Number(product.price) + lensExtra,
          image: product.image,
          quantity: cartItem.quantity,
        }];
      });
      if (!active) return;
      // Sacola montada antes de entrar (sem login) se junta à sacola salva na conta; o mesmo produto fica com a maior quantidade
      setItems((guestItems) => {
        const merged = [...restoredItems];
        for (const guest of guestItems) {
          const index = merged.findIndex((item) => item.id === guest.id);
          if (index === -1) merged.push(guest);
          else merged[index] = { ...merged[index], quantity: Math.max(merged[index].quantity, guest.quantity) };
        }
        return merged;
      });
      setCartReadyFor(account.id);
    };

    loadCart().catch((error: unknown) => {
      if (!active) return;
      toast.error(
        'Não foi possível carregar sua sacola',
        error instanceof Error ? error.message : 'Tente novamente.',
      );
      setCartReadyFor(account.id);
    });
    return () => {
      active = false;
    };
  }, [account, toast]);

  useEffect(() => {
    if (!account || cartReadyFor !== account.id) return;
    fetch('/api/cart', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: items.map((item) => ({
          productId: item.id,
          quantity: item.quantity,
          options: { color: item.color, size: item.size, lensType: item.lensType },
        })),
      }),
    }).then(async (response) => {
      if (!response.ok) {
        const result = await response.json() as { error?: string };
        throw new Error(result.error || 'Não foi possível salvar sua sacola.');
      }
    }).catch((error: unknown) => {
      toast.error(
        'Não foi possível salvar sua sacola',
        error instanceof Error ? error.message : 'Tente novamente.',
      );
    });
  }, [account, cartReadyFor, items, toast]);

  // Navigation helper with scroll to top
  // productId: trecho do link do produto (productSlug: nome + código)
  const navigateTo = (page: AppPage, productId?: string) => {
    let path = '/';
    switch (page) {
      case 'home': path = '/'; break;
      case 'product': path = `/produto/${productId}`; break;
      case 'frames': path = '/armacoes'; break;
      case 'lenses': path = '/lentes-de-grau'; break;
      case 'allProducts': path = '/todos-os-produtos'; break;
      case 'about': path = '/quem-somos'; break;
      case 'quiz': path = '/descubra-seu-oculos'; break;
      case 'checkout': path = '/checkout'; break;
      case 'taxas': path = '/taxas'; break;
      case 'privacy': path = '/politica-de-privacidade'; break;
      case 'returnsPolicy': path = '/trocas-e-devolucoes'; break;
    }
    navigate(path);
  };

  // Automatic policy discount calculation
  useEffect(() => {
    let cancelled = false;

    const evaluate = async () => {
      const policies = getDiscountPolicies();
      if (!policies.length || !items.length) {
        if (!cancelled) {
          setPolicyDiscount(0);
          setAppliedPolicyId(null);
        }
        return;
      }

      const currentSubtotal = items.reduce((acc, item) => acc + item.price * item.quantity, 0);
      const totalItems = items.reduce((acc, item) => acc + item.quantity, 0);
      const productIds = new Set(items.map((i) => i.id));

      // Fetch real customer status for client-based triggers
      const customerStatus = account ? await getCustomerStatus() : null;

      // Find best applicable policy (highest discount wins)
      let bestDiscount = 0;
      let bestPolicyId: string | null = null;

      for (const policy of policies) {
        if (!policy.active) continue;

        // Check expiration
        if (policy.duration) {
          const durationMs = policy.duration.value * (policy.duration.unit === 'hours' ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000);
          if (Date.now() > new Date(policy.createdAt).getTime() + durationMs) continue;
        }

        // Check product scope
        if (!policy.allProducts && policy.productIds?.length) {
          const hasMatchingProduct = policy.productIds.some((pid: string) => productIds.has(pid));
          if (!hasMatchingProduct) continue;
        }

        let applicable = false;

        switch (policy.trigger) {
          case 'cart_value': {
            const op = policy.valueOperator || 'minimum';
            if (op === 'minimum' && currentSubtotal >= (policy.minCartValue || 0)) applicable = true;
            else if (op === 'maximum' && currentSubtotal <= (policy.maxCartValue || Infinity)) applicable = true;
            else if (op === 'between' && currentSubtotal >= (policy.minCartValue || 0) && currentSubtotal <= (policy.maxCartValue || Infinity)) applicable = true;
            break;
          }
          case 'item_quantity': {
            const op = policy.quantityOperator || 'minimum';
            if (op === 'minimum' && totalItems >= (policy.minItems || 0)) applicable = true;
            else if (op === 'maximum' && totalItems <= (policy.maxItems || Infinity)) applicable = true;
            else if (op === 'between' && totalItems >= (policy.minItems || 0) && totalItems <= (policy.maxItems || Infinity)) applicable = true;
            break;
          }
          case 'first_purchase':
          case 'new_customer':
            // Only apply if customer is logged in and has NO previous orders
            applicable = Boolean(customerStatus?.isFirstPurchase);
            break;
          case 'returning_customer':
            // Only apply if customer has more than one previous order
            applicable = Boolean(customerStatus?.isReturningCustomer);
            break;
          default:
            // birthday, abandoned_cart, progressive_time require additional backend/session data
            break;
        }

        if (applicable) {
          const discountAmount = policy.discountType === 'percentage'
            ? (currentSubtotal * policy.discountValue) / 100
            : policy.discountValue;

          if (discountAmount > bestDiscount) {
            bestDiscount = discountAmount;
            bestPolicyId = policy.id;
          }
        }
      }

      if (!cancelled) {
        setPolicyDiscount(Math.min(bestDiscount, currentSubtotal));
        setAppliedPolicyId(bestPolicyId);
      }
    };

    evaluate();
    return () => { cancelled = true; };
  }, [items, account]);

  // Calculations
  const subtotal = items.reduce((acc, item) => acc + item.price * item.quantity, 0);
  // Kits (compre junto) completos na sacola: mesmo desconto que o servidor aplica
  const { kits: kitPromo } = useCartPromotions(items, deliveryMethod === 'sedex' ? address.state || null : null);
  const kitDiscount = Math.min(Math.max(0, subtotal - policyDiscount), kitPromo.discount);
  const totalAutomaticDiscount = couponDiscount + policyDiscount + kitDiscount;
  const baseSubtotalAfterDiscounts = Math.max(0, subtotal - totalAutomaticDiscount);
  const pixDiscountAmount = paymentMethod === 'pix' ? baseSubtotalAfterDiscounts * (settings.payment.pix.discountPercent / 100) : 0;
  // Frete dos Correios depois dos descontos (o desconto do Pix não vale no frete)
  const shippingCost = deliveryMethod === 'sedex' ? shipping.option?.price ?? 0 : 0;
  // Proteção contra quebra (opcional): % dos produtos, sem desconto do Pix
  const protectionCost = protection ? protectionCostFor(subtotal, settings.protection) : 0;
  const totalAmount = baseSubtotalAfterDiscounts - pixDiscountAmount + shippingCost + protectionCost;
  // Parcelas válidas para a forma e o valor atuais (o servidor confere de novo)
  const allowedInstallments = paymentMethod === 'pix' ? 1 : maxInstallmentsFor(baseSubtotalAfterDiscounts + shippingCost + protectionCost, settings.payment[paymentMethod]);
  const chosenInstallments = Math.min(Math.max(1, installments), allowedInstallments);

  // Handlers
  const handleUpdateCustomer = (updated: Partial<CustomerData>) => {
    setCustomer((prev) => ({ ...prev, ...updated }));
  };

  const handleApplyCoupon = (code: string | null, discountAmount: number) => {
    setAppliedCoupon(code);
    setCouponDiscount(discountAmount);
  };

  // Mudou a quantidade ou os produtos: recalcula o cupom, senão o total mostrado ficava diferente do cobrado
  useEffect(() => {
    if (!appliedCoupon || subtotal <= 0) return;
    let active = true;
    const timer = window.setTimeout(() => {
      validateCoupon(appliedCoupon, subtotal, paymentMethod, items)
        .then((result) => { if (active) setCouponDiscount(Math.min(result.discount, subtotal)); })
        .catch((error: unknown) => {
          // Sem conexão: mantém como está (o servidor confere ao finalizar)
          if (!active || error instanceof TypeError) return;
          setAppliedCoupon(null);
          setCouponDiscount(0);
          toast.error('Cupom removido', error instanceof Error ? error.message : 'Ele não vale para a sacola atual.');
        });
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [appliedCoupon, subtotal, paymentMethod, items, toast]);

  // Entrou ou saiu da conta: o código de indicação dos links de produto é de outra pessoa
  useEffect(resetMyReferralCode, [account?.email]);

  const handleCheckout = async () => {
    if (!items.length) {
      toast.error('Sua sacola está vazia', 'Adicione um produto antes de finalizar a compra.');
      return;
    }
    if (deliveryMethod === 'sedex' && shipping.configured && !shipping.option) {
      toast.error('Escolha o frete', 'Selecione uma opção de entrega dos Correios.');
      return;
    }
    if (paymentMethod === 'card' && settings.payment.card.enabled) {
      const cardError = validateCardForm(cardData, address);
      if (cardError) {
        toast.error('Confira os dados do cartão', cardError);
        return;
      }
    }
    setIsSubmitting(true);
    try {
      if (account) {
        const profileResponse = await fetch('/api/auth/profile', {
          method: 'PATCH',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(customer),
        });
        const profileResult = await readJsonResponse<{ user?: AccountUser }>(profileResponse);
        if (!profileResponse.ok || !profileResult.user) {
          throw new Error(profileResult.error || 'Não foi possível salvar seus dados.');
        }
        setAccount(profileResult.user);
      }
      // Mesma sacola, entrega e pagamento = mesma tentativa (o servidor não cobra duas vezes)
      const fingerprint = JSON.stringify([
        items.map((item) => [item.id, item.quantity, item.lensType]),
        deliveryMethod, deliveryMethod === 'boutique' ? pickupStoreId : address.cep,
        paymentMethod, chosenInstallments, appliedCoupon, protectionCost > 0,
      ]);
      const attempt = checkoutAttempt?.fingerprint === fingerprint ? checkoutAttempt : { key: newAttemptKey(), fingerprint };
      if (attempt !== checkoutAttempt) {
        setCheckoutAttempt(attempt);
        try {
          const saved = JSON.parse(localStorage.getItem(CHECKOUT_STATE_KEY) || 'null') as SavedCheckout | null;
          if (saved) localStorage.setItem(CHECKOUT_STATE_KEY, JSON.stringify({ ...saved, attempt }));
        } catch {
          // sem localStorage
        }
      }
      // Compra sem cadastro: o servidor guarda só os dados de contato deste pedido
      if (!account) {
        const guestResponse = await fetch('/api/checkout/guest', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...customer, idempotencyKey: attempt.key, items: bagLines(items) }),
        });
        const guestResult = await readJsonResponse<{ ok?: boolean }>(guestResponse);
        if (!guestResponse.ok) throw new Error(guestResult.error || 'Não foi possível salvar seus dados.');
      }
      const orderResponse = await fetch('/api/orders', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: items.map((item) => ({
            productId: item.id,
            quantity: item.quantity,
            options: { color: item.color, size: item.size, lensType: item.lensType },
          })),
          address,
          deliveryMethod,
          shippingService: deliveryMethod === 'sedex' ? shipping.option?.service ?? null : null,
          pickupStoreId: deliveryMethod === 'boutique' ? pickupStoreId : null,
          paymentMethod,
          installments: chosenInstallments,
          protection: protectionCost > 0,
          idempotencyKey: attempt.key,
          savedCardId: paymentMethod === 'card' && cardData.savedCardId ? cardData.savedCardId : undefined,
          saveCard: paymentMethod === 'card' && !cardData.savedCardId && cardData.saveCard,
          card: paymentMethod === 'card' && !cardData.savedCardId ? {
            number: cardData.number,
            holderName: cardData.holderName,
            expiryMonth: cardData.expiry.slice(0, 2),
            expiryYear: cardData.expiry.slice(3),
            ccv: cardData.ccv,
            postalCode: cardData.postalCode || address.cep,
            addressNumber: cardData.addressNumber || address.number,
          } : undefined,
          couponCode: appliedCoupon,
          couponDiscount,
          policyId: appliedPolicyId,
          policyDiscount,
          subtotal,
          totalAmount,
        }),
      });
      const orderResult = await readJsonResponse<{
        order?: PaymentInfo & { id: string; paymentDemo?: boolean; cardSaved?: boolean; accessToken?: string };
      }>(orderResponse);
      if (!orderResponse.ok || !orderResult.order) {
        throw new Error(orderResult.error || 'Não foi possível registrar o pedido.');
      }

      invalidateCustomerStatus();
      // Os dados do cartão saem da memória assim que a cobrança termina
      if (paymentMethod === 'card' && !cardData.savedCardId && cardData.saveCard && !orderResult.order.cardSaved) {
        toast.error('Cartão não foi salvo', 'O pagamento foi aprovado, mas não foi possível salvar o cartão para as próximas compras.');
      }
      setCardData(EMPTY_CARD);
      setCheckoutAttempt(null);
      trackOrder();
      // Código que abre este pedido sem login (o mesmo do link do e-mail)
      if (orderResult.order.accessToken) saveGuestOrder(orderResult.order.id, orderResult.order.accessToken);
      setIsGuestOrder(!account);
      try { sessionStorage.removeItem(GUEST_FORM_KEY); } catch { /* navegador sem storage */ }
      setPaymentInfo(orderResult.order.paymentDemo ? null : orderResult.order);
      setOrderId(orderResult.order.id);
      // Código de indicação vale só na primeira compra: depois dela não entra mais sozinho
      try { localStorage.removeItem(REFERRAL_CODE_KEY); } catch { /* navegador sem storage */ }
      setIsSubmitting(false);
      setIsSuccessModalOpen(true);
    } catch (error) {
      toast.error(
        'Não foi possível finalizar o pedido',
        error instanceof Error ? error.message : 'Tente novamente.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSelectProduct = (product: EyewearProduct) => {
    navigateTo('product', productSlug(product));
  };

  const redirectToLoginWithTransition = (returnPath: string = location.pathname) => {
    navigate(`/login?from=${encodeURIComponent(returnPath)}`);
  };

  // O site não vende lentes: o item vai sem tipo de lente
  const handleGoToCheckoutWithProduct = (product: EyewearProduct, lensType = '') => {
    // Mesmo acréscimo da lente cobrado pelo servidor (antes o valor da lente era ignorado aqui)
    const lensExtra = LENS_OPTIONS.find((lens) => lens.name === lensType)?.includedPrice ?? 0;
    const hasCalibre = !!product.calibre && product.calibre !== 'N/A';
    const newItem: OrderItem = {
      id: product.id,
      name: product.name,
      subtitle: hasCalibre ? `${product.colorName} • Calibre ${product.calibre}` : product.colorName,
      color: product.colorName,
      size: product.calibre,
      lensType: lensType,
      price: product.price + lensExtra,
      image: product.image,
      quantity: 1
    };
    mergeIntoBag([newItem]);
    navigateTo('checkout');
  };

  // Comprar leva ao checkout sem esvaziar a sacola; o mesmo produto fica com a maior quantidade, não dobra a cada clique
  const mergeIntoBag = (nextItems: OrderItem[]) => {
    trackCart(nextItems.map((item) => item.id));
    const others = items.filter((item) => !nextItems.some((next) => next.id === item.id));
    setItems((prev) => {
      const added = nextItems.map((next) => {
        const current = prev.find((item) => item.id === next.id);
        return current ? { ...next, quantity: Math.max(current.quantity, next.quantity) } : next;
      });
      return [...added, ...prev.filter((item) => !added.some((next) => next.id === item.id))];
    });
    if (others.length) {
      toast.success('Sua sacola foi mantida', 'O que já estava nela entrou junto nesta compra. Você pode remover itens no resumo.');
    }
  };

  // Link do lembrete "seus óculos ainda estão na sacola" (compra sem cadastro): monta a sacola de novo neste aparelho
  useEffect(() => {
    if (!checkoutRestored || !storeProducts.length) return;
    const token = new URLSearchParams(window.location.hash.slice(1)).get('sacola');
    if (!token) return;
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    fetch(`/api/checkout/bag/${encodeURIComponent(token)}`)
      .then(async (response) => {
        const result = await readJsonResponse<{ items?: Array<{ productId: string; quantity: number; options?: Record<string, string> }> }>(response);
        if (!response.ok) throw new Error(result.error || 'Esta sacola não está mais disponível.');
        window.dispatchEvent(new CustomEvent('oticas:buy-again', { detail: result.items || [] }));
      })
      .catch((error: unknown) => {
        toast.error('Não foi possível abrir sua sacola', error instanceof Error ? error.message : 'Tente novamente.');
      });
  }, [checkoutRestored, storeProducts, toast]);

  // Compra sem cadastro: guarda contato e sacola ao sair da etapa "Seus dados", para o lembrete por e-mail
  const saveGuestBag = () => {
    if (account) return;
    fetch('/api/checkout/guest', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...customer, items: bagLines(items) }),
    }).catch(() => { /* só o lembrete depende disto: a compra confere tudo de novo no final */ });
  };

  // "Comprar de novo" em Meus pedidos: refaz a sacola com os itens ainda à venda, no preço atual
  useEffect(() => {
    const onBuyAgain = (event: Event) => {
      const lines = (event as CustomEvent<Array<{ productId: string; quantity: number; options?: Record<string, string> }>>).detail || [];
      const nextItems: OrderItem[] = [];
      for (const line of lines) {
        const found = CATALOG_PRODUCTS.find((item) => item.id === line.productId && item.active === true);
        if (!found) continue;
        const product = withOffer(found);
        const lensType = line.options?.lensType || '';
        const lensExtra = LENS_OPTIONS.find((lens) => lens.name === lensType)?.includedPrice ?? 0;
        const hasCalibre = !!product.calibre && product.calibre !== 'N/A';
        nextItems.push({
          id: product.id,
          name: product.name,
          subtitle: hasCalibre ? `${product.colorName} • Calibre ${product.calibre}` : product.colorName,
          color: line.options?.color || product.colorName,
          size: line.options?.size || product.calibre,
          lensType,
          price: product.price + lensExtra,
          image: product.image,
          quantity: Math.max(1, Math.min(99, Number(line.quantity) || 1)),
        });
      }
      if (!nextItems.length) {
        toast.error('Produtos indisponíveis', 'Os itens deste pedido não estão mais à venda.');
        return;
      }
      if (nextItems.length < lines.length) toast.error('Alguns itens não estão mais à venda', 'Colocamos na sacola só os disponíveis.');
      mergeIntoBag(nextItems);
      navigateTo('checkout');
    };
    window.addEventListener('oticas:buy-again', onBuyAgain);
    return () => window.removeEventListener('oticas:buy-again', onBuyAgain);
  });

  const handleLogout = () => {
    fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' })
      .catch(() => {})
      .finally(() => {
        setAccount(null);
        setAccountHint(null);
        // O checkout abre sem conta: os dados de quem saiu não podem ficar preenchidos para o próximo
        setCustomer({ name: '', cpf: '', email: '', phone: '' });
        setAddress(EMPTY_ADDRESS);
        try {
          localStorage.removeItem(ACCOUNT_HINT_KEY);
          sessionStorage.removeItem(GUEST_FORM_KEY);
        } catch { /* navegador sem storage */ }
        navigate('/');
      });
  };

  // Um item (Comprar Agora) ou vários (kit do Compre junto)
  const handleGoToCheckoutFromProductPage = (orderItem: OrderItem | OrderItem[]) => {
    mergeIntoBag(Array.isArray(orderItem) ? orderItem : [orderItem]);
    navigateTo('checkout');
  };

  // "Adicionar à sacola" na página do produto: soma à sacola (mesmo produto aumenta a quantidade) e abre a sacola
  const handleAddToCartFromProductPage = (orderItem: OrderItem) => {
    trackCart([orderItem.id]);
    setItems((prev) => prev.some((item) => item.id === orderItem.id)
      ? prev.map((item) => item.id === orderItem.id ? { ...item, quantity: item.quantity + orderItem.quantity } : item)
      : [...prev, orderItem]);
    setIsCartDrawerOpen(true);
  };

  // Botão da sacola nos cards de produto (home e listagens): adiciona sem abrir a página do produto
  useEffect(() => {
    const onAddToBag = (event: Event) => {
      const product = (event as CustomEvent<EyewearProduct>).detail;
      if (!product?.id) return;
      handleAddSuggestion(product);
      setIsCartDrawerOpen(true);
    };
    window.addEventListener(ADD_TO_BAG_EVENT, onAddToBag);
    return () => window.removeEventListener(ADD_TO_BAG_EVENT, onAddToBag);
  });

  const handleUpdateItemQuantity = (id: string, delta: number) => {
    const index = items.findIndex((item) => item.id === id);
    const removed = items[index];
    if (removed && removed.quantity + delta <= 0) {
      toast.success('Produto removido da sacola', removed.name, {
        label: 'Desfazer',
        // Volta para a mesma posição e quantidade
        onClick: () => setItems((prev) => (prev.some((item) => item.id === id) ? prev : [...prev.slice(0, index), removed, ...prev.slice(index)])),
      });
    }
    setItems((prev) =>
      prev
        .map((item) => {
          if (item.id === id) {
            const newQty = Math.min(99, item.quantity + delta);
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as OrderItem[]
    );
  };

  // Sugestão da sacola (mais vendido ou ativado mais recente) entra como item normal
  const handleAddSuggestion = (product: EyewearProduct) => {
    trackCart([product.id]);
    const hasCalibre = !!product.calibre && product.calibre !== 'N/A';
    const suggestionItem: OrderItem = {
      id: product.id,
      name: product.name,
      subtitle: hasCalibre ? `${product.colorName} • Calibre ${product.calibre}` : product.colorName,
      color: product.colorName,
      size: product.calibre,
      lensType: '',
      price: product.price,
      image: product.image,
      quantity: 1
    };
    // Clicar de novo soma a quantidade em vez de duplicar a linha na sacola
    setItems((prev) => prev.some((item) => item.id === suggestionItem.id)
      ? prev.map((item) => item.id === suggestionItem.id ? { ...item, quantity: item.quantity + 1 } : item)
      : [...prev, suggestionItem]);
  };

  return (
    <div className={`bg-[#f7f9fb] min-h-screen font-sans text-[#191c1e] flex flex-col selection:bg-[#dbee2c] selection:text-[#061748] ${settings.seasonal.newYearEnabled ? 'ny-site' : ''}`}>
      {/* Fogos de Ano Novo ao entrar no site (só depois de ler o painel; nunca por cima do pagamento) */}
      {settings !== DEFAULT_SETTINGS && settings.seasonal.newYearEnabled && <NewYearFireworksShow paused={location.pathname.startsWith('/checkout')} />}
      {/* Top Announcement Bar, Navigation & Screen Switcher */}
      {location.pathname !== '/login' && (
      <Header
        currentPage={currentPage}
        activeCategory={isCatalogOpen ? catalogCategory : currentPage === 'frames' ? 'armacoes' : currentPage === 'sunglasses' ? 'oculos-de-sol' : currentPage === 'lenses' ? 'lentes-de-grau' : null}
        isStoresActive={isStoresOpen}
        heroTheme={heroTheme}
        onNavigate={(page) => navigateTo(page)}
        onOpenCatalog={(category) => {
          if (category === 'armacoes') {
            navigateTo('frames');
          } else if (category === 'oculos-de-sol') {
            navigate('/oculos-de-sol');
          } else if (category === 'lentes-de-grau') {
            navigate('/lentes-de-grau');
          }
        }}
        onOpenStores={() => setIsStoresOpen(true)}
        onOpenSearch={() => setIsSearchOpen(true)}
        cartCount={items.reduce((acc, i) => acc + i.quantity, 0)}
        onOpenCart={() => setIsCartDrawerOpen(true)}
        onOpenWishlist={() => navigate('/lista-de-desejos')}
        onOpenProfile={() => navigate('/minha-conta')}
        userName={account?.name ?? (sessionChecked ? null : accountHint)}
        onLogout={handleLogout}
      />
      )}

      {/* Main Content Area based on Current Page */}
      <main className={`w-full min-w-0 min-h-screen ${currentPage === 'home' ? '' : 'pt-20 sm:pt-36 bg-[#f7f9fb]'}`}>
        <SiteRoutesContext.Provider value={{
          home: (
            <HomePage
              isLoggedIn={Boolean(account ?? (sessionChecked ? null : accountHint))}
              heroTheme={heroTheme}
              onSetHeroTheme={setHeroTheme}
              onSelectProduct={handleSelectProduct}
              onGoToCheckoutWithProduct={handleGoToCheckoutWithProduct}
              onOpenLensGuide={() => setIsLensGuideOpen(true)}
              onOpenStores={() => setIsStoresOpen(true)}
              onOpenCatalog={(category) => {
                if (category === 'armacoes') {
                  navigateTo('frames');
                } else {
                  setCatalogCategory(category);
                  setIsCatalogOpen(true);
                }
              }}
            />
          ),

          product: (
            <ProductPageRoute
              onGoToCheckout={handleGoToCheckoutFromProductPage}
              onOpenLensGuide={() => setIsLensGuideOpen(true)}
              onOpenCepModal={() => setIsCepOpen(true)}
              onSelectProduct={handleSelectProduct}
              onGoToCheckoutWithProduct={handleGoToCheckoutWithProduct}
              onAddToCart={handleAddToCartFromProductPage}
            />
          ),

          frames: (
            <FramesPage
              onSelectProductForCheckout={handleGoToCheckoutWithProduct}
              onNavigateHome={() => navigateTo('home')}
            />
          ),

          allProducts: (
            <FramesPage
              showAll
              onSelectProductForCheckout={handleGoToCheckoutWithProduct}
              onNavigateHome={() => navigateTo('home')}
            />
          ),
          about: <AboutPage onOpenStores={() => setIsStoresOpen(true)} />,
          rayban: (
            <RayBanMetaPage
              onSelectProductForCheckout={handleGoToCheckoutWithProduct}
              onNavigateHome={() => navigateTo('home')}
            />
          ),
          sunglasses: (
            <SunglassesPage
              onSelectProductForCheckout={handleGoToCheckoutWithProduct}
              onNavigateHome={() => navigateTo('home')}
            />
          ),
          lenses: (
            <LensesPage
              onSelectProductForCheckout={handleGoToCheckoutWithProduct}
              onNavigateHome={() => navigateTo('home')}
            />
          ),
          wishlist: <WishlistPage />,
          profile: (
            account ? (
              <ProfilePage
                customer={customer}
                address={address}
                cartItems={items}
                onUpdateCustomer={handleUpdateCustomer}
                onUpdateAddress={setAddress}
                onOpenCart={() => setIsCartDrawerOpen(true)}
                onUpdateCartQuantity={handleUpdateItemQuantity}
                onCheckout={() => navigateTo('checkout')}
                onLogout={handleLogout}
              />
            ) : authLoading ? (
              <div className="mx-auto flex min-h-[55vh] items-center justify-center text-sm font-semibold text-[#4156b8]">
                Verificando sua conta...
              </div>
            ) : (
              <CheckoutAccount
                onAuthenticated={(user) => {
                  setAccount(user);
                  setCustomer((current) => ({
                    ...current,
                    name: user.name,
                    email: user.email,
                    cpf: user.cpf || current.cpf,
                    phone: user.phone || current.phone,
                  }));
                  if (user.address) setAddress({ ...EMPTY_ADDRESS, ...user.address });
                }}
              />
            )
          ),

          orders: (
            account ? (
              <Suspense fallback={null}>
                <OrdersPage />
              </Suspense>
            ) : authLoading ? (
              <div className="mx-auto flex min-h-[55vh] items-center justify-center text-sm font-semibold text-[#4156b8]">
                Verificando sua conta...
              </div>
            ) : (
              <div className="mx-auto flex w-full max-w-[1440px] flex-col items-center gap-4 px-4 py-8 sm:py-12">
                {/* Quem comprou sem cadastro costuma cair aqui: o caminho dele vem primeiro */}
                <GuestOrderLookup />
                <CheckoutAccount
                  onAuthenticated={(user) => {
                    setAccount(user);
                    setCustomer((current) => ({
                      ...current,
                      name: user.name,
                      email: user.email,
                      cpf: user.cpf || current.cpf,
                      phone: user.phone || current.phone,
                    }));
                    if (user.address) setAddress({ ...EMPTY_ADDRESS, ...user.address });
                  }}
                />
              </div>
            )
          ),

          guestOrder: location.pathname.startsWith('/pedido/') ? (
            <GuestOrderPage
              orderId={location.pathname.split('/')[2] || ''}
              loggedIn={!!account}
              sessionChecked={sessionChecked}
            />
          ) : null,

          quiz: <QuizPage onSelectProductForCheckout={handleGoToCheckoutWithProduct} />,
          compare: (
            <ComparePage
              onBuy={(product) => handleGoToCheckoutWithProduct(product)}
              onAddToCart={(product) => {
                handleAddSuggestion(product);
                setIsCartDrawerOpen(true);
              }}
            />
          ),
          taxas: <TaxasAsaasPage />,
          privacy: <PrivacyPolicyPage />,
          returnsPolicy: <ReturnsPolicyPage />,
          referral: <ReferralPage isLoggedIn={Boolean(account ?? (sessionChecked ? null : accountHint))} />,
          login: <LoginPage />,

          notFound: <NotFoundPage />,
          checkout: (
            <CheckoutPage
              customer={customer}
              onUpdateCustomer={handleUpdateCustomer}
              address={address}
              onUpdateAddress={setAddress}
              deliveryMethod={deliveryMethod}
              onSelectDeliveryMethod={setDeliveryMethod}
              pickupStoreId={pickupStoreId}
              onSelectPickupStore={setPickupStoreId}
              paymentMethod={paymentMethod}
              onSelectPaymentMethod={setPaymentMethod}
              installments={installments}
              onSelectInstallments={setInstallments}
              cardData={cardData}
              onUpdateCardData={setCardData}
              items={items}
              appliedCoupon={appliedCoupon}
              onApplyCoupon={handleApplyCoupon}
              couponDiscount={couponDiscount}
              policyDiscount={policyDiscount}
              shipping={shipping}
              onChangeShipping={setShipping}
              protection={protection}
              onToggleProtection={setProtection}
              onCheckout={handleCheckout}
              onIdentified={saveGuestBag}
              onUpdateQuantity={handleUpdateItemQuantity}
              onAddItem={handleAddSuggestion}
              isSubmitting={isSubmitting}
              account={account}
              authLoading={authLoading}
              onLogin={() => redirectToLoginWithTransition('/checkout')}
              onOpenCepModal={() => setIsCepOpen(true)}
              onOpenSupportModal={() => setIsSupportOpen(true)}
              onOpenLensCustomizer={() => {
                setCatalogCategory('lentes-de-grau');
                setIsCatalogOpen(true);
              }}
              onGoBackToProduct={() => navigate(-1)}
            />
          ),
        }}>
          <ActiveRoute name={clientRouteName(location.pathname)}>{children}</ActiveRoute>
        </SiteRoutesContext.Provider>
      </main>

      {/* Global Brand Footer */}
      {location.pathname !== '/login' && <Footer
        onOpenCatalog={(category) => {
          if (category === 'armacoes') {
            navigateTo('frames');
          } else if (category === 'oculos-de-sol') {
            navigate('/oculos-de-sol');
          } else if (category === 'lentes-de-grau') {
            navigate('/lentes-de-grau');
          }
        }}
        onOpenStores={() => setIsStoresOpen(true)}
        onOpenLensGuide={() => setIsLensGuideOpen(true)}
        onOpenFaq={() => setIsLensGuideOpen(true)}
      />}

      {/* Supporting Interactive Modals */}
      <OrderSuccessModal
        isOpen={isSuccessModalOpen}
        onClose={() => {
          const placedId = orderId;
          setIsSuccessModalOpen(false);
          setOrderId(null);
          setPaymentInfo(null);
          setItems([]);
          // Checkout vazio não faz sentido depois da compra: abre a página da compra, onde fica o pagamento pendente
          navigate(placedId ? orderPath(placedId) : '/minhas-compras');
        }}
        guest={isGuestOrder}
        onAccountCreated={(user) => {
          // O pedido passou para a conta: daqui em diante ele abre por Minhas compras
          clearGuestOrders();
          setAccount(user);
        }}
        orderId={orderId}
        payment={paymentInfo}
        installments={chosenInstallments}
        customer={customer}
        address={address}
        items={items}
        paymentMethod={paymentMethod}
        totalAmount={totalAmount}
        pickup={deliveryMethod === 'boutique'}
        pickupLabel={pickupStores?.find((store) => store.id === pickupStoreId)?.label ?? null}
      />

      <CatalogModal
        isOpen={isCatalogOpen}
        onClose={() => setIsCatalogOpen(false)}
        initialCategory={catalogCategory}
        onSelectProductForCheckout={(prod, lens) => {
          handleGoToCheckoutWithProduct(prod, lens);
        }}
      />

      <StoresModal
        isOpen={isStoresOpen}
        onClose={() => setIsStoresOpen(false)}
      />

      <SearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        onSelectProduct={(prod) => {
          navigateTo('product', productSlug(prod));
        }}
      />

      <LensGuideModal
        isOpen={isLensGuideOpen}
        onClose={() => setIsLensGuideOpen(false)}
      />

      <CepModal
        isOpen={isCepOpen}
        onClose={() => setIsCepOpen(false)}
        onApplyAddress={(newAddr) => {
          setAddress((prev) => ({ ...prev, ...newAddr }));
        }}
      />

      <SupportModal
        isOpen={isSupportOpen}
        onClose={() => setIsSupportOpen(false)}
        whatsappNumber={specialistWhatsappNumber}
      />

      <CartDrawer
        isOpen={isCartDrawerOpen}
        onClose={() => setIsCartDrawerOpen(false)}
        items={items}
        onUpdateQuantity={handleUpdateItemQuantity}
        onAddSuggestion={handleAddSuggestion}
        onOpenProduct={(product) => navigate(productPath(product))}
        onCheckout={() => {
          setIsCartDrawerOpen(false);
          navigateTo('checkout');
        }}
      />

      <CompareBar />
      <PendingPaymentBanner loggedIn={!!account} hidden={isSuccessModalOpen} path={location.pathname} />
      <CookieNotice raised={currentPage === 'product' || currentPage === 'checkout'} />

      {/* Specialist Chat Widget — cada opção abre o WhatsApp com o assunto já digitado */}
      <SpecialistChat
        isOpen={isSpecialistChatOpen}
        onClose={() => setIsSpecialistChatOpen(false)}
        whatsappNumber={specialistWhatsappNumber}
      />

      {/* Floating Trigger Button */}
      {/* Some com sacola ou janelas abertas: ficava por cima de "Finalizar compra" e do "Fechar" das lojas */}
      {location.pathname !== '/login' && !isSpecialistChatOpen && !isSuccessModalOpen && !isCartDrawerOpen && !isStoresOpen && !isCatalogOpen && !isLensGuideOpen && !isCepOpen && !isSupportOpen && (
        <button
          onClick={() => setIsSpecialistChatOpen(true)}
          className={`fixed ${currentPage === 'product' || currentPage === 'checkout' ? 'bottom-24 lg:bottom-6' : 'bottom-3 sm:bottom-6'} right-3 sm:right-2 z-50 flex h-11 w-11 items-center justify-center bg-[#061748] hover:bg-[#0a2366] text-white rounded-full shadow-lg transition-all duration-300 hover:scale-105 cursor-pointer group`}
          aria-label="Falar com um especialista"
          title="Falar com um especialista"
        >
          <span className="material-symbols-outlined text-[22px] text-[#dbee2c] group-hover:animate-pulse">support_agent</span>
        </button>
      )}
    </div>
  );
}