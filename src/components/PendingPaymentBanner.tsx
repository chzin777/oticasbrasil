import React, { useEffect, useState } from 'react';
import { useNavigate } from '../lib/navigation';
import { guestOrders, orderHeaders, orderPath } from '../lib/guestOrders';

/* Aviso de Pix/boleto em aberto quando a pessoa volta ao site (fechou o QR Code, ligação, bateria...) */

interface PendingOrder {
  id: string;
  status: string;
  payment_method: string;
  payment_status?: string;
  total: string | number;
  created_at: string;
}

const DISMISS_KEY = 'oticas-pending-payment-dismissed';

export const PendingPaymentBanner: React.FC<{ loggedIn: boolean; hidden?: boolean; path: string }> = ({ loggedIn, hidden, path }) => {
  const navigate = useNavigate();
  const [order, setOrder] = useState<PendingOrder | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);

  useEffect(() => {
    try { setDismissed(sessionStorage.getItem(DISMISS_KEY)); } catch { /* sem sessionStorage */ }
  }, []);

  // Busca de novo ao trocar de página: some assim que o pagamento cai
  useEffect(() => {
    const limit = Date.now() - 7 * 24 * 60 * 60 * 1000;
    // Comprou sem cadastro neste navegador: confere os últimos pedidos pelo código de cada um
    const guest = loggedIn ? [] : guestOrders().filter((item) => item.savedAt > limit).slice(0, 2);
    if (!loggedIn && !guest.length) {
      setOrder(null);
      return;
    }
    let cancelled = false;
    const load: Promise<PendingOrder[]> = loggedIn
      ? fetch('/api/orders', { credentials: 'same-origin' })
        .then((response) => (response.ok ? response.json() : { orders: [] }))
        .then((result: { orders?: PendingOrder[] }) => result.orders || [])
      : Promise.all(guest.map((item) => fetch(`/api/orders/${item.id}`, { credentials: 'same-origin', headers: orderHeaders(item.id) })
        .then((response) => (response.ok ? response.json() : {}))
        .then((result: { order?: PendingOrder }) => (result.order ? [result.order] : []))))
        .then((lists) => lists.flat());
    load
      .then((orders) => {
        if (cancelled) return;
        const pending = orders.find((item) => item.status === 'awaiting_payment'
          && (item.payment_method === 'pix' || item.payment_method === 'boleto')
          && ['pending', 'overdue'].includes(item.payment_status || '')
          && new Date(item.created_at).getTime() > limit);
        setOrder(pending || null);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [loggedIn, path]);

  if (hidden || !order || dismissed === order.id || path.startsWith('/minha-conta') || path.startsWith('/minhas-compras') || path.startsWith('/pedido/') || path.startsWith('/checkout')) return null;

  const dismiss = () => {
    setDismissed(order.id);
    try { sessionStorage.setItem(DISMISS_KEY, order.id); } catch { /* sem sessionStorage */ }
  };

  return (
    <div className="fixed bottom-3 inset-x-3 sm:left-auto sm:right-4 sm:bottom-4 sm:w-[380px] z-40 rounded-2xl bg-[#061748] text-white shadow-2xl p-4 flex items-start gap-3 animate-fadeIn">
      <span className="material-symbols-outlined text-[#dbee2c] text-[26px]">{order.payment_method === 'pix' ? 'qr_code_2' : 'receipt_long'}</span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold">Seu pedido está esperando o pagamento</p>
        <p className="text-xs text-[#b6c4fe] mt-0.5 break-words">
          Pedido #{order.id.slice(0, 8).toUpperCase()} · R$ {Number(order.total).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} no {order.payment_method === 'pix' ? 'Pix' : 'boleto'}
        </p>
        <button
          type="button"
          onClick={() => { dismiss(); navigate(orderPath(order.id)); }}
          className="mt-2.5 bg-[#dbee2c] text-[#061748] text-xs font-bold px-4 py-2 rounded-full hover:brightness-95 cursor-pointer"
        >
          {order.payment_method === 'pix' ? 'Pagar com Pix' : 'Ver boleto'}
        </button>
      </div>
      <button type="button" onClick={dismiss} aria-label="Fechar aviso" className="shrink-0 w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer">
        <span className="material-symbols-outlined text-[18px]">close</span>
      </button>
    </div>
  );
};
