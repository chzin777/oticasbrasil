import { useEffect, useRef } from 'react';
import { cookieChoice, onCookieChoice } from './cookieConsent';

/* Medição anônima de acessos (Relatórios do painel): páginas, produtos exibidos e clicados, sacola e pedidos.
   Junta tudo e envia de tempos em tempos, sem atrasar a navegação.
   Só grava o código do visitante e envia depois que a pessoa aceita no aviso de cookies. */

const VISITOR_KEY = 'oticas_visitor_id';
const SESSION_KEY = 'oticas_visit';
const STAFF_KEY = 'oticas_staff';
const SESSION_GAP = 30 * 60_000;
const FLUSH_EVERY = 4_000;
const HEARTBEAT_EVERY = 45_000;
/* O clique no card só vale se a página do produto abrir logo em seguida (favoritar e comparar não contam) */
const CLICK_WINDOW = 10_000;

type Event = { kind: 'page' | 'click' | 'cart' | 'order'; path?: string; productId?: string };

const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto
  ? crypto.randomUUID()
  : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

/* null sem a permissão do visitante */
export const visitorId = () => {
  if (cookieChoice() !== 'accepted') return null;
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id || !/^[a-z0-9-]{16,64}$/i.test(id)) {
      id = newId();
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
};

/* Quem usa o painel neste navegador é da equipe: as visitas dele à loja não entram nos números */
export const markStaff = () => {
  try { localStorage.setItem(STAFF_KEY, '1'); } catch { /* navegador sem storage */ }
};
const isStaff = () => {
  try { return localStorage.getItem(STAFF_KEY) === '1'; } catch { return false; }
};

/* Origem lida na chegada, antes de a loja limpar o endereço */
const arrival = (() => {
  if (typeof window === 'undefined') return {};
  const params = new URLSearchParams(window.location.search);
  let ref = '';
  try { ref = document.referrer ? new URL(document.referrer).hostname : ''; } catch { /* referência inválida */ }
  return {
    ref,
    utm: params.get('utm_source') || '',
    ad: params.has('gclid') || params.has('gbraid') || params.has('wbraid') ? 'google' : params.has('fbclid') ? 'meta' : '',
  };
})();

/* Visita: continua a mesma até 30 minutos sem uso, mesmo em outra aba */
const sessionId = (now: number) => {
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') as { id?: string; at?: number } | null;
    const id = saved?.id && now - (saved.at || 0) < SESSION_GAP ? saved.id : newId();
    localStorage.setItem(SESSION_KEY, JSON.stringify({ id, at: now }));
    return id;
  } catch {
    return null;
  }
};

let queue: Event[] = [];
let impressions = new Set<string>();
/* Produtos já contados na página atual: rolar para cima e para baixo não conta de novo */
let seenOnPage = new Set<string>();
let lastClick: { id: string; at: number } | null = null;
let lastActivity = 0;
let started = false;
let enabled = false;

const flush = (heartbeat = false) => {
  if (!enabled || (!heartbeat && !queue.length && !impressions.size)) return;
  const choice = cookieChoice();
  if (choice !== 'accepted') {
    // Ainda sem resposta: guarda só na memória desta aba o começo da visita; recusou: descarta
    queue = choice === 'refused' ? [] : queue.slice(0, 60);
    if (choice === 'refused') impressions.clear();
    return;
  }
  const visitor = visitorId();
  const session = sessionId(Date.now());
  if (!visitor || !session) return;
  const events = queue.splice(0, 60);
  const seen = [...impressions].slice(0, 200);
  seen.forEach((id) => impressions.delete(id));
  const body = JSON.stringify({ visitorId: visitor, sessionId: session, source: arrival, events, impressions: seen });
  void fetch('/api/store/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
};

/* Recusou ou mudou de ideia: apaga os códigos guardados neste navegador */
const forgetVisitor = () => {
  try {
    localStorage.removeItem(VISITOR_KEY);
    localStorage.removeItem(SESSION_KEY);
  } catch { /* navegador sem storage */ }
};

const start = () => {
  if (started || typeof window === 'undefined') return;
  started = true;
  enabled = !isStaff() && !navigator.webdriver;
  if (!enabled) return;
  onCookieChoice(() => {
    if (cookieChoice() === 'refused') forgetVisitor();
    flush();
  });
  lastActivity = Date.now();
  const active = () => { lastActivity = Date.now(); };
  for (const name of ['pointerdown', 'keydown', 'scroll', 'touchstart']) window.addEventListener(name, active, { passive: true, capture: true });
  document.addEventListener('click', (event) => {
    const card = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-product-card]') : null;
    lastClick = card?.dataset.productCard ? { id: card.dataset.productCard, at: Date.now() } : null;
  }, true);
  setInterval(() => flush(), FLUSH_EVERY);
  // Aba aberta e em uso: mantém "no site agora" e o tempo da visita; aba esquecida não conta
  setInterval(() => {
    if (document.visibilityState === 'visible' && Date.now() - lastActivity < HEARTBEAT_EVERY * 2) flush(true);
  }, HEARTBEAT_EVERY);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', () => flush());
};

export const trackPage = (path: string, productId?: string) => {
  start();
  if (!enabled) return;
  if (productId && lastClick && Date.now() - lastClick.at < CLICK_WINDOW) queue.push({ kind: 'click', productId: lastClick.id });
  lastClick = null;
  seenOnPage = new Set();
  queue.push({ kind: 'page', path, productId });
};

export const trackCart = (productIds: string[]) => {
  if (enabled) queue.push(...productIds.map((productId): Event => ({ kind: 'cart', productId })));
};

export const trackOrder = () => {
  if (!enabled) return;
  queue.push({ kind: 'order' });
  flush();
};

/* Card na tela (metade visível por meio segundo) = uma exibição do produto nesta página */
const waiting = new Map<Element, ReturnType<typeof setTimeout>>();
let observer: IntersectionObserver | null = null;
const observerOf = () => {
  observer ??= new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      clearTimeout(waiting.get(target));
      waiting.delete(target);
      if (!isIntersecting) continue;
      waiting.set(target, setTimeout(() => {
        waiting.delete(target);
        const id = (target as HTMLElement).dataset.productCard;
        if (!enabled || !id || seenOnPage.has(id)) return;
        seenOnPage.add(id);
        impressions.add(id);
      }, 500));
    }
  }, { threshold: 0.5 });
  return observer;
};

/* Colocar no card junto com data-product-card={id} */
export const useProductImpression = <T extends HTMLElement>(productId: string) => {
  const ref = useRef<T>(null);
  useEffect(() => {
    const card = ref.current;
    if (!card || typeof IntersectionObserver === 'undefined') return;
    const watch = observerOf();
    watch.observe(card);
    return () => {
      watch.unobserve(card);
      clearTimeout(waiting.get(card));
      waiting.delete(card);
    };
  }, [productId]);
  return ref;
};
