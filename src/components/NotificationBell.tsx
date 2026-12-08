import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from '../lib/navigation';

/* Sino da navbar: situação dos pedidos e respostas às perguntas do cliente */

interface SiteNotification {
  id: string;
  icon: string;
  title: string;
  text: string;
  url: string;
  at: string;
  unread: boolean;
}

const timeAgo = (value: string) => {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'ontem' : `há ${days} dias`;
};

export const NotificationBell: React.FC<{ path: string }> = ({ path }) => {
  const navigate = useNavigate();
  const [items, setItems] = useState<SiteNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    fetch('/api/account/notifications', { credentials: 'same-origin' })
      .then((response) => (response.ok ? response.json() : null))
      .then((result: { notifications: SiteNotification[]; unread: number } | null) => {
        if (!result) return;
        setItems(result.notifications);
        setUnread(result.unread);
      })
      .catch(() => {});
  }, []);

  // Atualiza ao trocar de página, ao voltar para a aba e a cada 2 minutos
  useEffect(() => { load(); }, [load, path]);
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(load, 120000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && unread > 0) {
      setUnread(0);
      void fetch('/api/account/notifications/read', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={unread ? `Notificações (${unread} novas)` : 'Notificações'}
        aria-expanded={open}
        className="relative w-10 h-10 rounded-full flex items-center justify-center text-[#061748] sm:text-[#45464f] hover:text-[#191c1e] hover:bg-[#eceef0] transition-colors cursor-pointer"
      >
        <span className="material-symbols-outlined text-[22px]">notifications</span>
        {unread > 0 && (
          <span className="absolute top-1 right-1 min-w-4 h-4 px-1 rounded-full bg-[#e11d48] text-white text-[10px] leading-none flex items-center justify-center font-bold">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute inset-x-3 sm:inset-x-auto top-16 sm:top-full sm:right-0 sm:mt-2 z-[60] sm:w-[360px] animate-fadeIn">
          <div className="overflow-hidden rounded-2xl border border-[#eceef0] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#eceef0] px-4 py-3">
              <p className="text-sm font-bold text-[#061748]">Notificações</p>
              <button
                type="button"
                onClick={() => { setOpen(false); navigate('/minha-conta?aba=pedidos'); }}
                className="text-xs font-bold text-[#4156b8] hover:underline cursor-pointer"
              >
                Minhas compras
              </button>
            </div>
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <span className="material-symbols-outlined text-[32px] text-[#c6c5d0]">notifications_off</span>
                <p className="mt-1 text-sm text-[#6b7280]">Nenhuma notificação por enquanto.</p>
              </div>
            ) : (
              <ul className="max-h-[60vh] overflow-y-auto divide-y divide-[#f2f4f6]">
                {items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => { setOpen(false); navigate(item.url); }}
                      className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-[#f7f9fb] cursor-pointer ${item.unread ? 'bg-[#f5f6ff]' : ''}`}
                    >
                      <span className="material-symbols-outlined text-[20px] text-[#4156b8] mt-0.5">{item.icon}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-[#061748] break-words">{item.title}</span>
                        <span className="block text-xs text-[#45464f] break-words">{item.text}</span>
                        <span className="block text-[11px] text-[#9ca3af] mt-0.5">{timeAgo(item.at)}</span>
                      </span>
                      {item.unread && <span className="mt-2 w-2 h-2 shrink-0 rounded-full bg-[#4156b8]" />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
