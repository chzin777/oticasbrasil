import { useSyncExternalStore } from 'react';

/* Escolha do visitante sobre a medição de acessos. O cookie de login e o que a loja guarda para funcionar
   (sacola, favoritos, CEP) são essenciais e não dependem dela. Sem resposta, nada é medido. */

export type CookieChoice = 'accepted' | 'refused';

const STORAGE_KEY = 'oticas:cookies';
const listeners = new Set<() => void>();
// Cópia em memória: navegador que bloqueia o localStorage não vê o aviso de novo a cada página
let memory: CookieChoice | null = null;
let reopened = false;

export const cookieChoice = (): CookieChoice | null => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'accepted' || saved === 'refused') return saved;
  } catch {
    // sem localStorage: usa a memória
  }
  return memory;
};

const notify = () => listeners.forEach((listener) => listener());

export const saveCookieChoice = (choice: CookieChoice) => {
  memory = choice;
  reopened = false;
  try { localStorage.setItem(STORAGE_KEY, choice); } catch { /* fica só na memória */ }
  notify();
};

/* Link "Preferências de cookies": mostra o aviso de novo para mudar a escolha */
export const reopenCookieNotice = () => {
  reopened = true;
  notify();
};

export const onCookieChoice = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

const noticeVisible = () => reopened || cookieChoice() === null;

/* No servidor fica escondido: a escolha só existe no navegador */
export const useCookieNotice = () => useSyncExternalStore(onCookieChoice, noticeVisible, () => false);
