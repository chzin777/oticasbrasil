'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { waitForPendingAdminSaves } from '../lib/siteStore';

/* Commit deste build (vem do deploy); em desenvolvimento fica "dev" e nada acontece */
const BUILD_COMMIT = process.env.NEXT_PUBLIC_GIT_COMMIT || 'dev';
const CHECK_INTERVAL_MS = 90_000;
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

export function VersionWatcher() {
  const pathname = usePathname();
  const [pendingCommit, setPendingCommit] = useState<string | null>(null);
  const [dismissedCommit, setDismissedCommit] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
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

  /* Painel: nunca recarrega sozinho (apagava o que a pessoa estava fazendo); ela escolhe a hora */
  const updateNow = async () => {
    if (!pendingCommit) return;
    if (document.querySelector('[role="dialog"], [aria-modal="true"], dialog[open]')) {
      setBlocked(true);
      return;
    }
    await waitForPendingAdminSaves();
    reloadFor(pendingCommit);
  };

  if (!pendingCommit || !isAdmin || dismissedCommit === pendingCommit) return null;
  return (
    <div role="status" className="fixed bottom-4 left-1/2 z-[100] flex w-max max-w-[calc(100%-32px)] -translate-x-1/2 items-center gap-3 rounded-2xl bg-[#051647] py-2.5 pl-4 pr-2.5 text-sm text-white shadow-lg">
      <span className="min-w-0">{blocked ? 'Salve ou feche a janela aberta antes de atualizar.' : 'Nova versão do painel. Atualize quando terminar o que está fazendo.'}</span>
      <button type="button" onClick={() => void updateNow()} className="shrink-0 cursor-pointer rounded-lg bg-[#C4D600] px-3 py-1.5 text-xs font-bold text-[#051647]">Atualizar</button>
      <button type="button" onClick={() => { setDismissedCommit(pendingCommit); setBlocked(false); }} className="shrink-0 cursor-pointer rounded-lg px-2 py-1.5 text-xs font-bold text-white/80 hover:text-white">Depois</button>
    </div>
  );
}
