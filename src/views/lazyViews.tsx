'use client';

import dynamic from 'next/dynamic';
import { useState, type ComponentType } from 'react';

/* Cada página e janela da loja baixa o próprio código só quando é aberta; o resto chega com o aparelho ocioso (preloadViews). */

const RETRY_KEY = 'oticas-chunk-reload';

/* Deploy novo enquanto a aba estava aberta: o arquivo antigo não existe mais. Recarrega uma vez para pegar a versão atual. */
const load = <T,>(importer: () => Promise<T>) => async (): Promise<T> => {
  try {
    return await importer();
  } catch (error) {
    let reloadedAt = Date.now();
    try {
      reloadedAt = Number(sessionStorage.getItem(RETRY_KEY)) || 0;
      sessionStorage.setItem(RETRY_KEY, String(Date.now()));
    } catch { /* navegador sem storage: não arrisca ficar recarregando */ }
    if (Date.now() - reloadedAt > 60_000) {
      window.location.reload();
      return new Promise<T>(() => {});
    }
    throw error;
  }
};

const loaders = {
  home: load(() => import('./HomePage').then((m) => m.HomePage)),
  product: load(() => import('./ProductPage').then((m) => m.ProductPage)),
  frames: load(() => import('./FramesPage').then((m) => m.FramesPage)),
  sunglasses: load(() => import('./SunglassesPage').then((m) => m.SunglassesPage)),
  checkout: load(() => import('./CheckoutPage').then((m) => m.CheckoutPage)),
  search: load(() => import('../components/SearchModal').then((m) => m.SearchModal)),
};

export const HomePage = dynamic(loaders.home, { ssr: false });
export const ProductPage = dynamic(loaders.product, { ssr: false });
export const FramesPage = dynamic(loaders.frames, { ssr: false });
export const SunglassesPage = dynamic(loaders.sunglasses, { ssr: false });
export const CheckoutPage = dynamic(loaders.checkout, { ssr: false });
export const QuizPage = dynamic(load(() => import('./QuizPage').then((m) => m.QuizPage)), { ssr: false });
export const NotFoundPage = dynamic(load(() => import('./NotFoundPage').then((m) => m.NotFoundPage)), { ssr: false });
export const TaxasAsaasPage = dynamic(load(() => import('./TaxasAsaasPage').then((m) => m.TaxasAsaasPage)), { ssr: false });
export const PrivacyPolicyPage = dynamic(load(() => import('./PrivacyPolicyPage').then((m) => m.PrivacyPolicyPage)), { ssr: false });
export const ReturnsPolicyPage = dynamic(load(() => import('./ReturnsPolicyPage').then((m) => m.ReturnsPolicyPage)), { ssr: false });
export const ReferralPage = dynamic(load(() => import('./ReferralPage').then((m) => m.ReferralPage)), { ssr: false });
export const RayBanMetaPage = dynamic(load(() => import('./RayBanMetaPage').then((m) => m.RayBanMetaPage)), { ssr: false });
export const LensesPage = dynamic(load(() => import('./LensesPage').then((m) => m.LensesPage)), { ssr: false });
export const WishlistPage = dynamic(load(() => import('./WishlistPage').then((m) => m.WishlistPage)), { ssr: false });
export const ProfilePage = dynamic(load(() => import('./ProfilePage').then((m) => m.ProfilePage)), { ssr: false });
export const OrdersPage = dynamic(load(() => import('./OrdersPage').then((m) => m.OrdersPage)), { ssr: false });
export const GuestOrderPage = dynamic(load(() => import('./GuestOrderPage').then((m) => m.GuestOrderPage)), { ssr: false });
export const AboutPage = dynamic(load(() => import('./AboutPage').then((m) => m.AboutPage)), { ssr: false });
export const LoginPage = dynamic(load(() => import('./LoginPage').then((m) => m.LoginPage)), { ssr: false });
export const ComparePage = dynamic(load(() => import('./ComparePage').then((m) => m.ComparePage)), { ssr: false });

export const TryOnModal = dynamic(load(() => import('../components/TryOnModal').then((m) => m.TryOnModal)), { ssr: false });

/* Janela que só entra na página na primeira vez que é aberta (depois fica montada e guarda o que a pessoa digitou) */
const onFirstOpen = <P extends { isOpen: boolean }>(Modal: ComponentType<P>): ComponentType<P> => function LazyModal(props: P) {
  const [opened, setOpened] = useState(props.isOpen);
  if (props.isOpen && !opened) setOpened(true);
  return opened || props.isOpen ? <Modal {...props} /> : null;
};

export const SearchModal = onFirstOpen(dynamic(loaders.search, { ssr: false }));
export const CatalogModal = onFirstOpen(dynamic(load(() => import('../components/CatalogModal').then((m) => m.CatalogModal)), { ssr: false }));
export const StoresModal = onFirstOpen(dynamic(load(() => import('../components/StoresModal').then((m) => m.StoresModal)), { ssr: false }));
export const LensGuideModal = onFirstOpen(dynamic(load(() => import('../components/LensGuideModal').then((m) => m.LensGuideModal)), { ssr: false }));
export const CepModal = onFirstOpen(dynamic(load(() => import('../components/CepModal').then((m) => m.CepModal)), { ssr: false }));
export const SupportModal = onFirstOpen(dynamic(load(() => import('../components/SupportModal').then((m) => m.SupportModal)), { ssr: false }));
export const SpecialistChat = onFirstOpen(dynamic(load(() => import('../components/SpecialistChat').then((m) => m.SpecialistChat)), { ssr: false }));

/* Com a página pronta e o aparelho ocioso, adianta as telas mais prováveis: o próximo clique abre na hora */
export const preloadViews = () => {
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return () => {};
  const queue = [loaders.product, loaders.frames, loaders.search, loaders.checkout];
  let cancelled = false;
  const idle = (task: () => void) => (window.requestIdleCallback ? window.requestIdleCallback(task, { timeout: 4000 }) : window.setTimeout(task, 300));
  const next = () => {
    const loader = queue.shift();
    if (cancelled || !loader) return;
    void loader().catch(() => {}).then(() => idle(next));
  };
  const timer = window.setTimeout(() => idle(next), 1200);
  return () => {
    cancelled = true;
    window.clearTimeout(timer);
  };
};
