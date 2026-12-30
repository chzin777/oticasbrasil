'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { cookieChoice, onCookieChoice } from '../lib/cookieConsent';

/* Google Tag Manager da agência de marketing. Só carrega depois que a pessoa aceita no aviso de cookies e com a
   página já pronta. Não abre no painel nem nas páginas de pedido e comprovante, que têm dados de cliente no endereço. */
const CONTAINER_ID = 'GTM-WC55PQQX';
const PRIVATE_PATHS = /^\/(admin|pedido|comprovante)(\/|$)/;
const TAG_COOKIES = /^(_ga|_gid|_gat|_gcl|_fbp|_fbc)/;

let loaded = false;

const load = () => {
  // Volta do login com Google: o código de acesso ainda está no endereço
  const hasLoginCode = new URLSearchParams(window.location.search).has('code');
  if (loaded || cookieChoice() !== 'accepted' || PRIVATE_PATHS.test(window.location.pathname) || hasLoginCode) return;
  loaded = true;
  const target = window as Window & { dataLayer?: unknown[] };
  target.dataLayer = target.dataLayer || [];
  target.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtm.js?id=${CONTAINER_ID}`;
  document.head.appendChild(script);
};

/* Os cookies das ferramentas ficam no domínio principal ou no endereço exato: apaga nos dois */
const clearTagCookies = () => {
  const { hostname } = window.location;
  const domains = ['', `; domain=${hostname}`, `; domain=.${hostname.replace(/^www\./, '')}`];
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.split('=')[0].trim();
    if (!TAG_COOKIES.test(name)) continue;
    for (const domain of domains) document.cookie = `${name}=; path=/; max-age=0${domain}`;
  }
};

export function TagManager() {
  const pathname = usePathname();

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    // Entrou no painel vindo da loja: recarrega para o painel abrir sem scripts de terceiros
    if (loaded && pathname?.startsWith('/admin')) {
      window.location.reload();
      return;
    }
    if (document.readyState === 'complete') load();
    else window.addEventListener('load', load, { once: true });
    return () => window.removeEventListener('load', load);
  }, [pathname]);

  useEffect(() => onCookieChoice(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (cookieChoice() === 'accepted') load();
    else if (loaded) {
      // Mudou de ideia: só recarregando a página os scripts param
      clearTagCookies();
      window.location.reload();
    }
  }), []);

  return null;
}
