'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { waitForPendingAdminSaves } from '../lib/siteStore';

/* Commit deste build (vem do deploy); em desenvolvimento fica "dev" e nada acontece */
const BUILD_COMMIT = process.env.NEXT_PUBLIC_GIT_COMMIT || 'dev';
const CHECK_INTERVAL_MS = 90_000;
const IDLE_BEFORE_RELOAD_MS = 15_000;
const RELOAD_GUARD_KEY = 'oticas-version-reload';

const fetchLiveCommit = async (): Promise<string | null> => {
  try {
    const response = await fetch('/api/health', { cache: 'no-store' });
    if (!response.ok) return null;
    const result = await response.json() as { commit?: unknown };
    return typeof result.commit === 'string' && result.commit !== 'dev' ? result.commit : null;
  } catch {
    return null;
  }
};

/* Não recarrega duas vezes para a mesma versão (evita laço se o HTML ainda vier antigo) */
const alreadyReloadedFor = (commit: string) => {
  try {
    return sessionStorage.getItem(RELOAD_GUARD_KEY) === commit;
  } catch {
    return false;
  }
};

const reloadFor = (commit: string) => {
  try {
    sessionStorage.setItem(RELOAD_GUARD_KEY, commit);
  } catch {
    /* sem sessionStorage: recarrega mesmo assim */
  }
  window.location.reload();
};

/* Painel: só recarrega sem campo em edição, sem janela aberta e após alguns segundos parado */
const adminIsBusy = () => {
  const active = document.activeElement as HTMLElement | null;
  const editing = !!active && (
    active.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)
  );
  const dialogOpen = !!document.querySelector('[role="dialog"], [aria-modal="true"], dialog[open]');
  return editing || dialogOpen;
};

export function VersionWatcher() {
  const pathname = usePathname();
  const [pendingCommit, setPendingCommit] = useState<string | null>(null);
  const lastActivity = useRef(Date.now());
  const firstPath = useRef(pathname);
  const isAdmin = pathname?.startsWith('/admin') ?? false;

  /* Confere a versão no ar de tempos em tempos e quando a aba volta a ficar visível */
  useEffect(() => {
    if (BUILD_COMMIT === 'dev') return;
    let cancelled = false;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      const live = await fetchLiveCommit();
      if (!cancelled && live && live !== BUILD_COMMIT && !alreadyReloadedFor(live)) setPendingCommit(live);
    };
    const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
    const timer = window.setInterval(check, CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  /* Loja: atualiza na próxima troca de página, sem interromper quem está navegando */
  useEffect(() => {
    if (!pendingCommit || isAdmin) return;
    if (pathname !== firstPath.current) reloadFor(pendingCommit);
  }, [pathname, pendingCommit, isAdmin]);

  useEffect(() => {
    if (pathname !== firstPath.current && !pendingCommit) firstPath.current = pathname;
  }, [pathname, pendingCommit]);

  /* Painel: espera os salvamentos terminarem e a pessoa parar de editar, então recarrega */
  useEffect(() => {
    if (!pendingCommit || !isAdmin) return;
    const markActivity = () => { lastActivity.current = Date.now(); };
    const events = ['keydown', 'input', 'pointerdown'] as const;
    events.forEach((name) => window.addEventListener(name, markActivity, true));
    let reloading = false;
    const timer = window.setInterval(async () => {
      if (reloading || adminIsBusy() || Date.now() - lastActivity.current < IDLE_BEFORE_RELOAD_MS) return;
      reloading = true;
      await waitForPendingAdminSaves();
      if (adminIsBusy()) {
        reloading = false;
        return;
      }
      reloadFor(pendingCommit);
    }, 2_000);
    return () => {
      window.clearInterval(timer);
      events.forEach((name) => window.removeEventListener(name, markActivity, true));
    };
  }, [pendingCommit, isAdmin]);

  if (!pendingCommit || !isAdmin) return null;
  return (
    <div className="fixed bottom-4 left-1/2 z-[100] flex max-w-[calc(100%-32px)] -translate-x-1/2 items-center gap-2 rounded-full bg-[#00327d] px-4 py-2 text-sm font-medium text-white shadow-lg">
      <span className="material-symbols-outlined shrink-0 animate-spin text-[18px]">progress_activity</span>
      <span>Nova versão disponível. O painel será atualizado assim que você terminar a edição atual.</span>
    </div>
  );
}
