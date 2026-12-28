import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CustomSelect } from '../../components/CustomSelect';
import { useToast } from '../../components/ToastContext';
import { adminRequest, errorMessage, PACKING_OPEN_EVENT, PACKING_OPEN_KEY } from '../../lib/adminApi';
import { getAdminUser } from '../../lib/siteStore';
import { ConfirmDialog } from './controls';
import { Pagination } from './ui';

interface OrderRecord {
  id: string;
  status: string;
  payment_status: string;
  payment_method: string;
  delivery_method: string;
  address: Record<string, string>;
  subtotal: string;
  discount: string;
  total: string;
  coupon_code: string | null;
  free_shipping?: boolean;
  shipping_service?: string | null;
  shipping_cost?: string | number;
  protection_cost?: string | number;
  protection_months?: number | null;
  tracking_code: string | null;
  label_id?: string | null;
  label_error?: string | null;
  label_canceled_at?: string | null;
  checked_at?: string | null;
  checked_by?: string | null;
  created_at: string;
  installments?: number;
  payment_url?: string | null;
  /* Envio ao VM7: retry, sending, sent, error ou check (conferir lá antes de reenviar) */
  vm7_status?: string | null;
  vm7_order_number?: string | null;
  vm7_store?: string | null;
  vm7_error?: string | null;
  /* Conferência no banco do VM7: true = igual ao da loja, false = diferente (vm7_issues), null = ainda não conferido */
  vm7_verified?: boolean | null;
  vm7_issues?: string | null;
  vm7_order_status?: string | null;
  /* NFe no VM7: sending, done, error (recusada) ou check (conferir lá antes de tentar de novo) */
  vm7_nfe_status?: string | null;
  vm7_nfe_number?: string | null;
  vm7_nfe_series?: string | null;
  vm7_nfe_error?: string | null;
  vm7_nfe_at?: string | null;
  vm7_nfe_by?: string | null;
  email: string;
  name: string;
  phone: string | null;
  items: Array<{
    productId: string;
    sku?: string;
    /* Referência do fabricante, tirada do nome do produto no VM7 */
    reference?: string;
    /* Nome usado só no painel; product.name é o nome que o cliente viu na compra */
    internalName?: string;
    product: { name?: string; image?: string; selectedOptions?: { color?: string; size?: string } };
    quantity: number;
    unitPrice: string;
  }>;
}

/* ---------- Textos e estilos ---------- */

const currency = (value: string | number) =>
  Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const shortId = (id: string) => id.slice(0, 8).toUpperCase();

export const STATUS: Record<string, { label: string; dot: string; pill: string; icon: string }> = {
  awaiting_payment: { label: 'Aguardando pagamento', dot: 'bg-amber-500', pill: 'bg-amber-50 text-amber-800 ring-amber-200', icon: 'hourglass_top' },
  payment_confirmed: { label: 'Pagamento confirmado', dot: 'bg-sky-500', pill: 'bg-sky-50 text-sky-800 ring-sky-200', icon: 'verified' },
  processing: { label: 'Em preparação', dot: 'bg-indigo-500', pill: 'bg-indigo-50 text-indigo-800 ring-indigo-200', icon: 'inventory_2' },
  shipped: { label: 'Enviado', dot: 'bg-violet-500', pill: 'bg-violet-50 text-violet-800 ring-violet-200', icon: 'local_shipping' },
  completed: { label: 'Concluído', dot: 'bg-emerald-500', pill: 'bg-emerald-50 text-emerald-800 ring-emerald-200', icon: 'task_alt' },
  canceled: { label: 'Cancelado', dot: 'bg-slate-400', pill: 'bg-slate-100 text-slate-600 ring-slate-200', icon: 'block' },
};

export const PAYMENT: Record<string, { label: string; tone: string }> = {
  demo_unpaid: { label: 'Demonstrativo (não cobrado)', tone: 'text-slate-500' },
  pending: { label: 'Aguardando pagamento', tone: 'text-amber-700' },
  partially_paid: { label: 'Pago parcialmente', tone: 'text-amber-700' },
  paid: { label: 'Pago', tone: 'text-emerald-700' },
  overdue: { label: 'Vencido', tone: 'text-red-700' },
  refunded: { label: 'Reembolsado', tone: 'text-slate-500' },
  refund_pending: { label: 'Devolver ao cliente (estorno não feito)', tone: 'text-red-700' },
  canceled: { label: 'Cobrança cancelada', tone: 'text-slate-500' },
};

export const METHOD: Record<string, { label: string; icon: string }> = {
  pix: { label: 'Pix', icon: 'qr_code_2' },
  card: { label: 'Cartão', icon: 'credit_card' },
  boleto: { label: 'Boleto', icon: 'barcode' },
};

export const SHIPPING_NAMES: Record<string, string> = { pac: 'PAC', sedex: 'SEDEX', sedex12: 'SEDEX 12', sedex10: 'SEDEX 10' };

const statusOptions = Object.entries(STATUS).map(([value, s]) => ({ value, label: s.label }));
const paymentOptions = Object.entries(PAYMENT).map(([value, p]) => ({ value, label: p.label }));

/* Etapas do pedido (para o andamento e o botão "próximo passo") */
const FLOW = ['awaiting_payment', 'payment_confirmed', 'processing', 'shipped', 'completed'];

const TABS: { key: string; label: string; match: (o: OrderRecord) => boolean }[] = [
  { key: 'all', label: 'Todos', match: () => true },
  { key: 'pay', label: 'A pagar', match: (o) => o.status === 'awaiting_payment' },
  { key: 'prepare', label: 'Para preparar', match: (o) => ['payment_confirmed', 'processing'].includes(o.status) },
  { key: 'shipped', label: 'Enviados', match: (o) => o.status === 'shipped' },
  { key: 'done', label: 'Concluídos', match: (o) => o.status === 'completed' },
  { key: 'canceled', label: 'Cancelados', match: (o) => o.status === 'canceled' },
];

const pickupStoreOf = (order: OrderRecord) =>
  (order.address as unknown as { pickupStore?: { label?: string; address?: string } } | null)?.pickupStore;
const isPickup = (order: OrderRecord) => order.delivery_method === 'boutique';
const deliveryLabel = (order: OrderRecord) => {
  if (isPickup(order)) return pickupStoreOf(order)?.label ? `Retirada · ${pickupStoreOf(order)?.label}` : 'Retirada na loja';
  const service = order.shipping_service ? SHIPPING_NAMES[order.shipping_service] || order.shipping_service : '';
  return service ? `Correios · ${service}` : 'Entrega';
};

/* Integração com o VM7: foi gravado lá e está igual ao da loja? */
type Vm7Key = 'ok' | 'checking' | 'mismatch' | 'failed' | 'queued' | 'none';
const VM7: Record<Vm7Key, { label: string; icon: string; tone: string }> = {
  ok: { label: 'Integrado e conferido', icon: 'check_circle', tone: 'text-emerald-700' },
  checking: { label: 'Integrado, conferindo', icon: 'hourglass_top', tone: 'text-sky-700' },
  mismatch: { label: 'Integrado com diferença', icon: 'warning', tone: 'text-amber-700' },
  failed: { label: 'Falhou', icon: 'error', tone: 'text-red-700' },
  queued: { label: 'Enviando', icon: 'sync', tone: 'text-sky-700' },
  none: { label: 'Não integrado', icon: 'cloud_off', tone: 'text-[#8a93a8]' },
};
const vm7KeyOf = (order: OrderRecord): Vm7Key => {
  switch (order.vm7_status) {
    case 'sent': return order.vm7_verified === true ? 'ok' : order.vm7_verified === false ? 'mismatch' : 'checking';
    case 'error': case 'check': return 'failed';
    case 'retry': case 'sending': return 'queued';
    default: return 'none';
  }
};
const Vm7Badge: React.FC<{ order: OrderRecord }> = ({ order }) => {
  const state = VM7[vm7KeyOf(order)];
  const reason = order.vm7_error || order.vm7_issues || '';
  return (
    <span title={reason || undefined} className={`inline-flex items-center gap-1 text-[11px] font-semibold ${state.tone}`}>
      <span className="material-symbols-outlined text-[16px]">{state.icon}</span>
      {state.label}
    </span>
  );
};

/* Número do pedido no VM7: clicar copia, sem abrir o pedido */
const Vm7Number: React.FC<{ number: string }> = ({ number }) => {
  const toast = useToast();
  const copy = async (event: React.MouseEvent) => {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(number);
      toast.success('Número do VM7 copiado', number);
    } catch {
      toast.error('Não foi possível copiar', `Número do VM7: ${number}`);
    }
  };
  return (
    <button
      type="button"
      onClick={(event) => void copy(event)}
      aria-label={`Copiar número do VM7 ${number}`}
      title="Clique para copiar"
      className="inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-semibold tabular-nums text-[#4156b8] transition hover:text-[#1f2f78] cursor-pointer"
    >
      {number}
      <span className="material-symbols-outlined text-[14px]">content_copy</span>
    </button>
  );
};

/* Próximo passo sugerido para a equipe ("packing" abre a Conferência com o pedido) */
const nextStep = (order: OrderRecord): { status: string; label: string; icon: string; hint?: string } | null => {
  switch (order.status) {
    case 'payment_confirmed': return { status: 'packing', label: 'Iniciar separação', icon: 'barcode_scanner', hint: 'Abre a Conferência com este pedido para bipar os produtos.' };
    case 'processing': if (!order.checked_at) return { status: 'packing', label: 'Conferir pedido', icon: 'barcode_scanner', hint: 'Abre a Conferência com este pedido para bipar os produtos.' };
      return isPickup(order)
      ? { status: 'shipped', label: 'Pronto para retirada', icon: 'storefront' }
      : { status: 'shipped', label: 'Marcar como enviado', icon: 'local_shipping' };
    case 'shipped': return { status: 'completed', label: isPickup(order) ? 'Cliente retirou' : 'Marcar como entregue', icon: 'task_alt' };
    default: return null;
  }
};

export const StatusPill: React.FC<{ status: string }> = ({ status }) => {
  const s = STATUS[status] || { label: status, pill: 'bg-slate-100 text-slate-600 ring-slate-200', dot: 'bg-slate-400' };
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset ${s.pill}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
};

const Thumbs: React.FC<{ items: OrderRecord['items'] }> = ({ items }) => (
  <div className="flex items-center">
    {items.slice(0, 3).map((item, index) => (
      <span
        key={`${item.productId}-${index}`}
        className="-ml-2 first:ml-0 flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl border-2 border-white bg-[#f4f6f9] shadow-sm"
        style={{ zIndex: 3 - index }}
      >
        {item.product.image
          ? <img src={item.product.image} alt="" className="max-h-full max-w-full object-contain p-0.5" />
          : <span className="material-symbols-outlined text-[18px] text-[#b4bccb]">eyeglasses</span>}
      </span>
    ))}
    {items.length > 3 && (
      <span className="-ml-2 flex h-10 w-10 items-center justify-center rounded-xl border-2 border-white bg-[#eef1fc] text-[11px] font-bold text-[#4156b8]">
        +{items.length - 3}
      </span>
    )}
  </div>
);

/* ---------- Painel do pedido ---------- */

export const Section: React.FC<{ title: string; icon: string; children: React.ReactNode; action?: React.ReactNode }> = ({ title, icon, children, action }) => (
  <section className="rounded-2xl border border-[#e9edf3] bg-white p-4 shadow-[0_1px_2px_rgba(11,23,54,0.04)] sm:p-5">
    <header className="mb-3.5 flex items-center justify-between gap-2">
      <h3 className="flex min-w-0 items-center gap-2.5 text-[13px] font-bold text-[#0b1736]">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#eef1fc]">
          <span className="material-symbols-outlined text-[18px] text-[#4156b8]">{icon}</span>
        </span>
        {title}
      </h3>
      {action}
    </header>
    {children}
  </section>
);

const Progress: React.FC<{ order: OrderRecord }> = ({ order }) => {
  if (order.status === 'canceled') {
    return (
      <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
        <span className="material-symbols-outlined text-[20px]">block</span>
        Pedido cancelado{order.payment_status === 'refunded' ? ' e valor reembolsado' : ''}.
      </div>
    );
  }
  const current = FLOW.indexOf(order.status);
  const labels = ['Pedido', 'Pago', 'Preparação', isPickup(order) ? 'Pronto' : 'Enviado', isPickup(order) ? 'Retirado' : 'Entregue'];
  return (
    <ol className="flex items-start">
      {FLOW.map((step, index) => {
        const done = index <= current;
        return (
          <li key={step} className="relative flex flex-1 flex-col items-center gap-1.5">
            {index > 0 && (
              <span className={`absolute right-1/2 top-[13px] h-0.5 w-full ${index <= current ? 'bg-[#4156b8]' : 'bg-[#e5e8ef]'}`} />
            )}
            <span
              className={`relative z-[1] flex h-7 w-7 items-center justify-center rounded-full border-2 ${
                done ? 'border-[#4156b8] bg-[#4156b8] text-white' : 'border-[#dfe3ea] bg-white text-[#b4bccb]'
              } ${index === current ? 'ring-4 ring-[#4156b8]/15' : ''}`}
            >
              <span className="material-symbols-outlined text-[15px]">{done ? 'check' : STATUS[step].icon}</span>
            </span>
            <span className={`text-center text-[11px] ${index === current ? 'font-bold text-[#0b1736]' : done ? 'text-[#4a5671]' : 'text-[#a3abbd]'}`}>
              {labels[index]}
            </span>
          </li>
        );
      })}
    </ol>
  );
};

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

interface TrackingEvent { code: string; description: string; detail: string; date: string | null; place: string; destination: string }

/* Andamento da entrega lido dos Correios (o mesmo que o cliente vê em Minhas compras) */
export const TrackingTimeline: React.FC<{ orderId: string; code: string }> = ({ orderId, code }) => {
  const [events, setEvents] = useState<TrackingEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    let active = true;
    setEvents(null);
    setError(null);
    adminRequest<{ tracking?: { events: TrackingEvent[] } | null }>(`/api/admin/orders/${orderId}/tracking`)
      .then((result) => { if (active) setEvents(result.tracking?.events ?? []); })
      .catch((err: unknown) => { if (active) setError(errorMessage(err, 'Não foi possível consultar o rastreio.')); });
    return () => { active = false; };
  }, [orderId, code]);
  if (error) return <p className="text-[13px] text-red-700">{error}</p>;
  if (!events) {
    return (
      <p className="flex items-center gap-2 text-[13px] text-[#8a93a8]">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#4156b8] border-t-transparent" />
        Consultando os Correios...
      </p>
    );
  }
  if (!events.length) {
    return <p className="text-[13px] text-[#8a93a8]">Ainda sem movimentação. Assim que o pedido for postado, o andamento aparece aqui.</p>;
  }
  const visible = showAll ? events : events.slice(0, 4);
  return (
    <>
      <ol className="flex flex-col">
        {visible.map((event, index) => (
          <li key={`${event.code}-${event.date}-${index}`} className="relative flex gap-3 pb-4 last:pb-0">
            {index < visible.length - 1 && <span className="absolute left-[7px] top-4 h-full w-0.5 bg-[#e5e8ef]" />}
            <span className={`relative mt-1 h-4 w-4 shrink-0 rounded-full border-2 ${index === 0 ? 'border-[#4156b8] bg-[#4156b8] ring-4 ring-[#4156b8]/15' : 'border-[#cfd5e1] bg-white'}`} />
            <div className="min-w-0">
              <p className={`text-[13px] break-words ${index === 0 ? 'font-bold text-[#0b1736]' : 'text-[#4a5671]'}`}>{event.description}</p>
              <p className="text-[11px] text-[#8a93a8] break-words">
                {event.date ? new Date(event.date).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}
                {event.place ? ` · ${event.place}` : ''}
                {event.destination ? ` → ${event.destination}` : ''}
              </p>
              {event.detail && <p className="text-[11px] text-[#8a93a8] break-words">{event.detail}</p>}
            </div>
          </li>
        ))}
      </ol>
      {events.length > 4 && (
        <button type="button" onClick={() => setShowAll((value) => !value)} className="mt-3 text-xs font-bold text-[#4156b8] hover:underline cursor-pointer">
          {showAll ? 'Mostrar menos' : `Ver todas as ${events.length} movimentações`}
        </button>
      )}
    </>
  );
};

const OrderDrawer: React.FC<{ order: OrderRecord; vm7Enabled: boolean; onClose: () => void; onChanged: () => Promise<void> }> = ({ order, vm7Enabled, onClose, onChanged }) => {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [pendingCancel, setPendingCancel] = useState(false);
  const [pendingVm7, setPendingVm7] = useState(false);
  const [tracking, setTracking] = useState(order.tracking_code ?? '');
  const [trackingState, setTrackingState] = useState<SaveState>('idle');
  const [mounted, setMounted] = useState(false);
  const savedTracking = useRef(order.tracking_code ?? '');

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    setTracking(order.tracking_code ?? '');
    savedTracking.current = order.tracking_code ?? '';
    setTrackingState('idle');
  }, [order.id, order.tracking_code]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !pendingCancel && !pendingVm7) onClose(); };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose, pendingCancel, pendingVm7]);

  const update = async (body: Record<string, string>, success: string) => {
    setBusy(true);
    try {
      await adminRequest(`/api/admin/orders/${order.id}`, { method: 'PATCH', body });
      toast.success(success);
      await onChanged();
      return true;
    } catch (error) {
      toast.error('Não foi possível atualizar o pedido', errorMessage(error));
      return false;
    } finally {
      setBusy(false);
      setPendingCancel(false);
    }
  };

  const changeStatus = (status: string) => {
    if (status === order.status) return;
    if (status === 'canceled') setPendingCancel(true);
    else void update({ status }, `Pedido: ${STATUS[status]?.label.toLowerCase() || status}`);
  };

  /* Rastreio salva sozinho ao sair do campo ou apertar Enter */
  const saveTracking = async () => {
    const value = tracking.trim();
    if (value === savedTracking.current) return;
    setTrackingState('saving');
    try {
      await adminRequest(`/api/admin/orders/${order.id}`, { method: 'PATCH', body: { trackingCode: value } });
      savedTracking.current = value;
      setTrackingState('saved');
      void onChanged();
    } catch (error) {
      setTrackingState('error');
      toast.error('Não foi possível salvar o rastreio', errorMessage(error));
    }
  };

  /* Etiqueta dos Correios: abre o PDF numa aba nova (aberta antes do download para não ser bloqueada) */
  const [labelBusy, setLabelBusy] = useState(false);
  const openLabel = async () => {
    const tab = window.open('', '_blank');
    setLabelBusy(true);
    try {
      const response = await fetch(`/api/admin/orders/${order.id}/label`, { credentials: 'same-origin' });
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(result.error || 'Não foi possível baixar a etiqueta.');
      }
      const url = URL.createObjectURL(await response.blob());
      if (tab) tab.location.href = url;
      else window.location.href = url;
    } catch (error) {
      tab?.close();
      toast.error('Etiqueta indisponível', errorMessage(error));
    } finally {
      setLabelBusy(false);
    }
  };
  const retryLabel = async () => {
    setLabelBusy(true);
    try {
      await adminRequest(`/api/admin/orders/${order.id}/label`, { method: 'POST' });
      toast.success('Etiqueta gerada nos Correios');
      await onChanged();
    } catch (error) {
      toast.error('Os Correios recusaram a etiqueta', errorMessage(error));
      await onChanged();
    } finally {
      setLabelBusy(false);
    }
  };

  /* Pedido no VM7 */
  const [vm7Busy, setVm7Busy] = useState(false);
  const sendToVm7 = async () => {
    setVm7Busy(true);
    try {
      await adminRequest(`/api/admin/orders/${order.id}/vm7`, { method: 'POST' });
      toast.success('Pedido gravado no VM7');
    } catch (error) {
      toast.error('O pedido não foi gravado no VM7', errorMessage(error));
    } finally {
      await onChanged();
      setVm7Busy(false);
      setPendingVm7(false);
    }
  };
  /* NFe do pedido no VM7 */
  const [nfeBusy, setNfeBusy] = useState(false);
  const [pendingNfe, setPendingNfe] = useState(false);
  const issueNfe = async () => {
    setNfeBusy(true);
    try {
      const result = await adminRequest<{ number: string | null }>(`/api/admin/orders/${order.id}/nfe`, {
        method: 'POST',
        body: { confirmed: order.vm7_nfe_status === 'check' },
      });
      toast.success(result.number ? `NFe nº ${result.number} gerada` : 'Pedido já faturado no VM7');
    } catch (error) {
      toast.error('A NFe não foi confirmada', errorMessage(error));
    } finally {
      await onChanged();
      setNfeBusy(false);
      setPendingNfe(false);
    }
  };
  const nfeAllowed = vm7Enabled && Boolean(getAdminUser()?.permissions.includes('integration_send')) && order.vm7_status === 'sent'
    && order.payment_status === 'paid' && order.status !== 'canceled' && !['sending', 'done'].includes(order.vm7_nfe_status || '');
  const vm7Sendable = vm7Enabled && Boolean(getAdminUser()?.permissions.includes('integration_send')) && order.payment_status === 'paid' && order.status !== 'canceled' && order.vm7_status !== 'sent' && order.vm7_status !== 'sending';

  const awaitingLabel = !isPickup(order) && !order.label_id && !order.tracking_code
    && (order.status === 'payment_confirmed' || order.status === 'processing');

  const step = nextStep(order);
  const subtotal = Number(order.subtotal);
  const discount = Number(order.discount || 0);
  const shippingCost = Number(order.shipping_cost || 0);
  const protectionCost = Number(order.protection_cost || 0);
  const total = Number(order.total);
  const pixDiscount = Math.max(0, Math.round((subtotal - discount + shippingCost + protectionCost - total) * 100) / 100);
  const phone = (order.phone || '').replace(/\D/g, '');
  const method = METHOD[order.payment_method] || { label: order.payment_method, icon: 'payments' };
  const payment = PAYMENT[order.payment_status] || { label: order.payment_status, tone: 'text-slate-600' };
  const pickup = pickupStoreOf(order);
  const address = order.address || {};
  const needsTracking = step?.status === 'shipped' && !isPickup(order);
  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const initials = order.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?';

  /* Abre a Conferência já com este pedido carregado */
  const goToPacking = () => {
    sessionStorage.setItem(PACKING_OPEN_KEY, order.id);
    onClose();
    window.dispatchEvent(new CustomEvent('admin:open-tab', { detail: 'packing' }));
    window.dispatchEvent(new Event(PACKING_OPEN_EVENT));
  };

  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[55] flex justify-end">
      <div className="absolute inset-0 bg-[#061748]/30 backdrop-blur-[2px] animate-[fadeIn_.15s_ease-out]" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Pedido #${shortId(order.id)}`}
        className="relative flex h-full w-full max-w-[620px] flex-col bg-[#f4f6fa] shadow-2xl animate-[slideIn_.2s_ease-out] sm:rounded-l-3xl sm:overflow-hidden"
      >
        <style>{'@keyframes slideIn{from{transform:translateX(24px);opacity:.6}to{transform:none;opacity:1}}@keyframes fadeIn{from{opacity:0}to{opacity:1}}'}</style>

        {/* Cabeçalho */}
        <header className="relative overflow-hidden border-b border-[#e9edf3] bg-white">
          <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-br from-[#4156b8] via-[#3a4fae] to-[#1f2f78]" />
          <div className="relative px-6 pt-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 text-white">
                <p className="flex items-center gap-1.5 text-xs text-white/70">
                  <span className="material-symbols-outlined text-[15px]">calendar_today</span>
                  {new Date(order.created_at).toLocaleString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </p>
                <h2 className="mt-1 flex items-center gap-2 text-2xl font-black tracking-tight">
                  Pedido #{shortId(order.id)}
                  <button
                    type="button"
                    onClick={() => { void navigator.clipboard?.writeText(shortId(order.id)); toast.success('Número do pedido copiado'); }}
                    aria-label="Copiar número do pedido"
                    title="Copiar número"
                    className="flex h-7 w-7 items-center justify-center rounded-full text-white/70 transition hover:bg-white/15 hover:text-white cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">content_copy</span>
                  </button>
                </h2>
              </div>
              <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/80 transition hover:bg-white/15 hover:text-white cursor-pointer">
                <span className="material-symbols-outlined text-[22px]">close</span>
              </button>
            </div>

            {/* Resumo rápido */}
            <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-[#e9edf3] bg-white p-1.5 shadow-[0_8px_24px_-12px_rgba(11,23,54,0.25)]">
              <div className="min-w-0 rounded-xl px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8a93a8]">Total</p>
                <p className="mt-0.5 truncate text-[15px] font-black tabular-nums text-[#0b1736]">{currency(total)}</p>
                <p className="truncate text-[11px] text-[#8a93a8]">{itemCount} {itemCount === 1 ? 'item' : 'itens'}</p>
              </div>
              <div className="min-w-0 rounded-xl border-x border-[#f0f2f6] px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8a93a8]">Pagamento</p>
                <p className="mt-0.5 flex items-center gap-1 truncate text-[13px] font-bold text-[#0b1736]">
                  <span className="material-symbols-outlined text-[16px] text-[#4156b8]">{method.icon}</span>
                  <span className="truncate">{method.label}{(order.installments || 1) > 1 ? ` ${order.installments}x` : ''}</span>
                </p>
                <p className={`truncate text-[11px] font-semibold ${payment.tone}`}>{payment.label}</p>
              </div>
              <div className="min-w-0 rounded-xl px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8a93a8]">Entrega</p>
                <p className="mt-0.5 flex items-center gap-1 truncate text-[13px] font-bold text-[#0b1736]">
                  <span className="material-symbols-outlined text-[16px] text-[#4156b8]">{isPickup(order) ? 'storefront' : 'local_shipping'}</span>
                  <span className="truncate">{isPickup(order) ? 'Retirada' : (order.shipping_service ? SHIPPING_NAMES[order.shipping_service] || order.shipping_service : 'Correios')}</span>
                </p>
                <p className="truncate text-[11px] text-[#8a93a8]">{isPickup(order) ? pickup?.label || 'Na loja' : [address.city, address.state].filter(Boolean).join('/') || '—'}</p>
              </div>
            </div>
          </div>
          <div className="relative px-6 pb-5 pt-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#8a93a8]">Andamento</span>
              <StatusPill status={order.status} />
            </div>
            <Progress order={order} />
          </div>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-6 py-5">
          {order.payment_status === 'refund_pending' && (
            <div className="flex gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <span className="material-symbols-outlined text-[20px]">currency_exchange</span>
              <p><strong>Devolver o valor ao cliente.</strong> O estorno automático não foi feito; depois de devolver, mude o pagamento para "Reembolsado".</p>
            </div>
          )}

          {order.checked_at && (
            <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              <span className="material-symbols-outlined text-[20px]">barcode_scanner</span>
              <p>
                <strong>Conferido</strong>
                {order.checked_by ? ` por ${order.checked_by}` : ''} em {new Date(order.checked_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
          )}

          {/* Ações */}
          {order.status !== 'canceled' && order.status !== 'completed' && (
            <Section title="Próximo passo" icon="bolt">
              {needsTracking && (
                <TrackingField
                  value={tracking}
                  state={trackingState}
                  onChange={(value) => { setTracking(value); setTrackingState('idle'); }}
                  onSave={() => void saveTracking()}
                  className="mb-3"
                />
              )}
              {step ? (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => (step.status === 'packing'
                      ? goToPacking()
                      : void update({ status: step.status }, `Pedido: ${STATUS[step.status].label.toLowerCase()}`))}
                    className="group flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#4156b8] to-[#3344a0] px-4 py-3.5 text-sm font-bold text-white shadow-[0_8px_20px_-8px_rgba(65,86,184,0.7)] transition hover:brightness-110 disabled:opacity-60 cursor-pointer"
                  >
                    {busy
                      ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                      : <span className="material-symbols-outlined text-[19px]">{step.icon}</span>}
                    {step.label}
                    {step.status === 'packing' && <span className="material-symbols-outlined text-[18px] transition-transform group-hover:translate-x-0.5">arrow_forward</span>}
                  </button>
                  {step.hint && <p className="mt-2 text-center text-[11px] text-[#8a93a8]">{step.hint}</p>}
                </>
              ) : (
                <p className="flex items-center gap-2 text-sm text-[#4a5671]">
                  <span className="material-symbols-outlined text-[18px] text-amber-600">hourglass_top</span>
                  Esperando o cliente pagar. O pedido avança sozinho quando o pagamento é confirmado.
                </p>
              )}
            </Section>
          )}

          {/* Cliente */}
          {/* Rastreamento dos Correios */}
          {!isPickup(order) && order.tracking_code && (
            <Section
              title="Rastreamento da entrega"
              icon="travel_explore"
              action={(
                <div className="flex items-center gap-1.5">
                  <span className="rounded-lg bg-[#f1f3fb] px-2 py-1 font-mono text-[11px] font-bold tracking-wider text-[#0b1736]">{order.tracking_code}</span>
                  <button
                    type="button"
                    onClick={() => { void navigator.clipboard?.writeText(order.tracking_code || ''); toast.success('Código de rastreio copiado'); }}
                    aria-label="Copiar código de rastreio"
                    title="Copiar"
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-[#4156b8] transition hover:bg-[#eef1fc] cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">content_copy</span>
                  </button>
                </div>
              )}
            >
              {order.status === 'canceled'
                ? <p className="text-[13px] text-[#8a93a8]">Pedido cancelado: o envio nos Correios também foi cancelado.</p>
                : <TrackingTimeline orderId={order.id} code={order.tracking_code} />}
            </Section>
          )}

          <Section title="Cliente" icon="person">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#eef1fc] to-[#dfe5fa] text-sm font-black text-[#4156b8]">{initials}</span>
              <p className="min-w-0 font-semibold text-[#0b1736] break-words">{order.name}</p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={`mailto:${order.email}`} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[#e1e6f0] px-3 py-1.5 text-xs text-[#4a5671] hover:border-[#4156b8] hover:text-[#4156b8]">
                <span className="material-symbols-outlined text-[15px]">mail</span>
                <span className="truncate">{order.email}</span>
              </a>
              {phone && (
                <a
                  href={`https://wa.me/${phone.length <= 11 ? `55${phone}` : phone}?text=${encodeURIComponent(`Olá, ${order.name.split(' ')[0]}! Aqui é da Óticas Brasil, sobre o seu pedido #${shortId(order.id)}.`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#e1e6f0] px-3 py-1.5 text-xs text-[#4a5671] hover:border-emerald-500 hover:text-emerald-700"
                >
                  <span className="material-symbols-outlined text-[15px]">chat</span>
                  {order.phone}
                </a>
              )}
            </div>
          </Section>

          {/* Itens e valores */}
          <Section title={`Itens (${order.items.reduce((sum, item) => sum + item.quantity, 0)})`} icon="shopping_bag">
            <ul className="divide-y divide-[#f1f3f8]">
              {order.items.map((item, index) => {
                const options = item.product.selectedOptions || {};
                const variant = [options.color, options.size && options.size !== 'N/A' ? `Calibre ${options.size}` : ''].filter(Boolean).join(' · ');
                return (
                  <li key={`${item.productId}-${index}`} className="flex items-center gap-3 py-3 first:pt-0">
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#eef1f6] bg-[#f8f9fc]">
                      {item.product.image
                        ? <img src={item.product.image} alt="" className="max-h-full max-w-full object-contain p-1" />
                        : <span className="material-symbols-outlined text-[22px] text-[#c3c9d6]">eyeglasses</span>}
                    </span>
                    <div className="min-w-0 flex-1">
                      <a href={`/produto/${encodeURIComponent(item.productId)}`} target="_blank" rel="noreferrer" className="block text-[13px] font-semibold text-[#0b1736] hover:underline break-words">
                        {item.internalName || item.product.name || item.productId}
                      </a>
                      {item.internalName && item.product.name && item.internalName !== item.product.name.replace(/\s+/g, ' ').trim() && (
                        <p className="text-[11px] text-[#4a5671] break-words">Na loja: {item.product.name}</p>
                      )}
                      <p className="text-[11px] text-[#8a93a8]">{[variant, `${item.quantity} × ${currency(item.unitPrice)}`].filter(Boolean).join(' · ')}</p>
                      <p className="mt-0.5 flex flex-wrap gap-x-3 text-[11px] text-[#8a93a8]">
                        <span>SKU <span className="select-all font-mono font-semibold text-[#34415a]">{item.sku || item.productId}</span></span>
                        {item.reference && (
                          <span>Ref. <span className="select-all font-mono font-semibold text-[#34415a]">{item.reference}</span></span>
                        )}
                      </p>
                    </div>
                    <span className="shrink-0 text-[13px] font-bold tabular-nums text-[#0b1736]">{currency(Number(item.unitPrice) * item.quantity)}</span>
                  </li>
                );
              })}
            </ul>
            <dl className="mt-3 space-y-1.5 border-t border-[#f1f3f8] pt-3 text-[13px]">
              <div className="flex justify-between"><dt className="text-[#4a5671]">Produtos</dt><dd className="tabular-nums text-[#0b1736]">{currency(subtotal)}</dd></div>
              {discount > 0 && (
                <div className="flex justify-between"><dt className="text-[#4a5671]">Desconto{order.coupon_code ? ` (${order.coupon_code})` : ''}</dt><dd className="tabular-nums text-emerald-700">− {currency(discount)}</dd></div>
              )}
              {pixDiscount > 0 && (
                <div className="flex justify-between"><dt className="text-[#4a5671]">Desconto no Pix</dt><dd className="tabular-nums text-emerald-700">− {currency(pixDiscount)}</dd></div>
              )}
              {!isPickup(order) && (
                <div className="flex justify-between">
                  <dt className="text-[#4a5671]">Frete{order.shipping_service ? ` ${SHIPPING_NAMES[order.shipping_service] || order.shipping_service}` : ''}</dt>
                  <dd className={`tabular-nums ${shippingCost > 0 ? 'text-[#0b1736]' : 'text-emerald-700'}`}>{shippingCost > 0 ? currency(shippingCost) : 'Grátis'}</dd>
                </div>
              )}
              {protectionCost > 0 && (
                <div className="flex justify-between">
                  <dt className="text-[#4a5671]">Proteção contra quebra{order.protection_months ? ` (${order.protection_months} meses)` : ''}</dt>
                  <dd className="tabular-nums text-[#0b1736]">{currency(protectionCost)}</dd>
                </div>
              )}
              <div className="flex justify-between pt-1.5 text-base font-black"><dt className="text-[#0b1736]">Total</dt><dd className="tabular-nums text-[#0b1736]">{currency(total)}</dd></div>
            </dl>
          </Section>

          {/* Pagamento */}
          <Section
            title="Pagamento"
            icon={method.icon}
            action={(
              <span className="flex items-center gap-3">
                <a href={`/comprovante/${order.id}?painel=1`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs font-bold text-[#4156b8] hover:underline">
                  <span className="material-symbols-outlined text-[15px]">receipt_long</span>
                  Comprovante
                </a>
                {order.payment_url && (
                  <a href={order.payment_url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs font-bold text-[#4156b8] hover:underline">
                    Ver no Asaas
                    <span className="material-symbols-outlined text-[15px]">open_in_new</span>
                  </a>
                )}
              </span>
            )}
          >
            <p className="text-[13px] text-[#4a5671]">
              {method.label}{(order.installments || 1) > 1 ? ` em ${order.installments}x` : order.payment_method === 'card' ? ' à vista' : ''}
              {' · '}<span className={`font-semibold ${payment.tone}`}>{payment.label}</span>
            </p>
          </Section>

          {/* Entrega */}
          <Section title={isPickup(order) ? 'Retirada na loja' : 'Entrega'} icon={isPickup(order) ? 'storefront' : 'local_shipping'}>
            {isPickup(order) ? (
              <div className="text-[13px]">
                <p className="font-semibold text-[#0b1736]">{pickup?.label || 'Loja escolhida'}</p>
                {pickup?.address && <p className="mt-0.5 text-[#4a5671] break-words">{pickup.address}</p>}
              </div>
            ) : (
              <>
                <div className="text-[13px] text-[#4a5671] break-words">
                  <p className="text-[#0b1736]">{[address.street, address.number].filter(Boolean).join(', ')}{address.complement ? ` - ${address.complement}` : ''}</p>
                  <p>{[address.neighborhood, [address.city, address.state].filter(Boolean).join('/')].filter(Boolean).join(' · ')}</p>
                  {address.cep && <p>CEP {address.cep}</p>}
                </div>
                {order.label_id && order.status === 'canceled' && (
                  <p className={`mt-4 flex items-start gap-2 rounded-xl border px-4 py-3 text-[13px] ${order.label_canceled_at ? 'border-[#e1e6f0] bg-white text-[#4a5671]' : order.label_error ? 'border-red-200 bg-red-50 text-red-800' : 'border-[#e1e6f0] bg-white text-[#4a5671]'}`}>
                    <span className="material-symbols-outlined text-[18px]">{order.label_canceled_at ? 'block' : order.label_error ? 'error' : 'hourglass_top'}</span>
                    <span className="min-w-0 break-words">
                      {order.label_canceled_at
                        ? 'Etiqueta cancelada nos Correios junto com o pedido.'
                        : order.label_error || 'Cancelando a etiqueta nos Correios (até 2 minutos).'}
                    </span>
                  </p>
                )}
                {order.label_id && order.status !== 'canceled' && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e1e6f0] bg-white px-4 py-3">
                    <p className="min-w-0 text-[13px] text-[#4a5671]">
                      Etiqueta dos Correios gerada
                      {order.tracking_code && <span className="block font-bold tracking-wider text-[#0b1736]">{order.tracking_code}</span>}
                    </p>
                    <button
                      type="button"
                      disabled={labelBusy}
                      onClick={() => void openLabel()}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#4156b8] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#3344a0] disabled:opacity-60 cursor-pointer"
                    >
                      {labelBusy
                        ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                        : <span className="material-symbols-outlined text-[18px]">print</span>}
                      Imprimir etiqueta
                    </button>
                  </div>
                )}
                {awaitingLabel && (order.label_error ? (
                  <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800">
                    <p className="font-bold">Os Correios recusaram a etiqueta</p>
                    <p className="mt-0.5 break-words">{order.label_error}</p>
                    <button
                      type="button"
                      disabled={labelBusy}
                      onClick={() => void retryLabel()}
                      className="mt-3 inline-flex items-center gap-2 rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white transition hover:bg-red-800 disabled:opacity-60 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]">refresh</span>
                      Gerar etiqueta de novo
                    </button>
                  </div>
                ) : (
                  <p className="mt-4 flex items-center gap-2 text-[13px] text-[#4a5671]">
                    <span className="material-symbols-outlined text-[18px] text-[#4156b8]">hourglass_top</span>
                    Gerando a etiqueta nos Correios. Fica pronta em até 2 minutos depois do pagamento.
                  </p>
                ))}
                {!needsTracking && (
                  <TrackingField
                    value={tracking}
                    state={trackingState}
                    onChange={(value) => { setTracking(value); setTrackingState('idle'); }}
                    onSave={() => void saveTracking()}
                    className="mt-4"
                  />
                )}
              </>
            )}
          </Section>

          {/* VM7 */}
          {(order.vm7_status || vm7Sendable) && (
            <Section title="VM7" icon="inventory_2">
              {order.vm7_status === 'sent' ? (
                <p className="text-[13px] text-[#4a5671]">
                  {order.vm7_order_number && <span className="mb-1.5 block"><Vm7Number number={order.vm7_order_number} /></span>}
                  Pedido gravado{order.vm7_store ? ` na loja ${order.vm7_store}` : ''}
                  {order.vm7_order_status && <> · {order.vm7_order_status}</>}
                  <span className="mt-1.5 block"><Vm7Badge order={order} /></span>
                  {order.vm7_issues && <span className="mt-1 block break-words text-amber-800">{order.vm7_issues}</span>}
                </p>
              ) : order.vm7_status === 'sending' ? (
                <p className="text-[13px] text-[#4a5671]">Enviando o pedido ao VM7.</p>
              ) : (
                <>
                  <p className={`text-[13px] break-words ${order.vm7_error ? 'text-red-800' : 'text-[#4a5671]'}`}>
                    {order.vm7_error || 'Este pedido ainda não foi enviado ao VM7.'}
                    {order.vm7_status === 'retry' && ' Uma nova tentativa é feita sozinha.'}
                    {order.vm7_status === 'check' && ' Confira no VM7 se ele já existe antes de enviar de novo.'}
                  </p>
                  {vm7Sendable && (
                    <button
                      type="button"
                      disabled={vm7Busy}
                      onClick={() => setPendingVm7(true)}
                      className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#4156b8] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#3344a0] disabled:opacity-60 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]">refresh</span>
                      Enviar ao VM7
                    </button>
                  )}
                </>
              )}
            </Section>
          )}

          {/* Nota fiscal */}
          {(order.vm7_nfe_status || nfeAllowed) && (
            <Section title="Nota fiscal" icon="description">
              {order.vm7_nfe_status === 'done' ? (
                <p className="text-[13px] text-[#4a5671]">
                  <span className="block text-sm font-bold text-emerald-700">
                    {order.vm7_nfe_number ? `NFe nº ${order.vm7_nfe_number}${order.vm7_nfe_series ? ` · série ${order.vm7_nfe_series}` : ''}` : 'Pedido faturado no VM7'}
                  </span>
                  {order.vm7_nfe_at && <span className="mt-1 block">Gerada em {new Date(order.vm7_nfe_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}{order.vm7_nfe_by ? ` por ${order.vm7_nfe_by}` : ''}</span>}
                  <span className="mt-1 block text-xs text-[#68748a]">A autorização na SEFAZ e o arquivo da nota ficam no VM7.</span>
                </p>
              ) : order.vm7_nfe_status === 'sending' ? (
                <p className="text-[13px] text-[#4a5671]">Gerando a NFe no VM7.</p>
              ) : (
                <>
                  <p className={`break-words text-[13px] ${order.vm7_nfe_error ? 'text-red-800' : 'text-[#4a5671]'}`}>
                    {order.vm7_nfe_error || 'Este pedido ainda não foi faturado.'}
                    {order.vm7_nfe_status === 'check' && ' Confira no VM7 se a nota existe antes de tentar de novo.'}
                  </p>
                  {nfeAllowed && (
                    <button
                      type="button"
                      disabled={nfeBusy}
                      onClick={() => setPendingNfe(true)}
                      className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#4156b8] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#3344a0] disabled:opacity-60 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]">description</span>
                      {order.vm7_nfe_status ? 'Tentar de novo' : 'Faturar e gerar NFe'}
                    </button>
                  )}
                </>
              )}
            </Section>
          )}

          {/* Ajustes manuais */}
          <Section title="Ajustes manuais" icon="tune">
            <p className="mb-3 text-xs text-[#8a93a8]">As mudanças valem na hora. Use quando precisar corrigir algo fora do fluxo normal.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-[#8a93a8]">Situação do pedido</span>
                <CustomSelect value={order.status} options={statusOptions} onChange={changeStatus} aria-label="Situação do pedido" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-[#8a93a8]">Situação do pagamento</span>
                <CustomSelect
                  value={order.payment_status}
                  options={paymentOptions}
                  onChange={(value) => value !== order.payment_status && void update({ paymentStatus: value }, 'Pagamento atualizado')}
                  aria-label="Situação do pagamento"
                />
              </label>
            </div>
          </Section>
        </div>

        {/* Rodapé */}
        {order.status !== 'canceled' && (
          <footer className="flex items-center justify-between gap-3 border-t border-[#e9edf3] bg-white px-6 py-3.5">
            <a href={`/comprovante/${order.id}?painel=1`} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-xs font-bold text-[#4a5671] hover:text-[#4156b8]">
              <span className="material-symbols-outlined text-[17px]">receipt_long</span>
              Comprovante
            </a>
            <button
              type="button"
              onClick={() => setPendingCancel(true)}
              disabled={busy}
              className="flex items-center gap-1.5 rounded-full border border-red-200 px-4 py-2 text-xs font-bold text-red-600 transition hover:bg-red-600 hover:text-white disabled:opacity-60 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">cancel</span>
              Cancelar pedido
            </button>
          </footer>
        )}
      </aside>

      {pendingCancel && (
        <ConfirmDialog
          title="Cancelar pedido?"
          heading="O pedido será marcado como cancelado"
          message={`A cobrança em aberto é cancelada e, se já foi pago no cartão ou Pix, o valor é estornado. O cliente verá o pedido como cancelado.${['done', 'check', 'sending'].includes(order.vm7_nfe_status || '') ? ' Este pedido pode ter NFe: ela não é cancelada por aqui, cancele a nota no VM7.' : ''}`}
          subjectLabel="Pedido selecionado"
          subject={`#${shortId(order.id)} · ${order.name}`}
          confirmLabel="Cancelar pedido"
          cancelLabel="Voltar"
          icon="cancel"
          danger
          busy={busy}
          onConfirm={() => void update({ status: 'canceled' }, 'Pedido cancelado')}
          onClose={() => setPendingCancel(false)}
        />
      )}
      {pendingNfe && (
        <ConfirmDialog
          title="Faturar e gerar NFe?"
          heading={order.vm7_nfe_status === 'check' ? 'Só continue se a nota não existir no VM7' : 'A nota fiscal é gerada agora no VM7'}
          message={order.vm7_nfe_status === 'check'
            ? 'A tentativa anterior ficou sem confirmação. Se a nota já existir lá, tentar de novo pode gerar uma segunda.'
            : 'O pedido é faturado com os dados gravados no VM7. Depois de gerada, a nota só pode ser cancelada por lá.'}
          subjectLabel="Pedido selecionado"
          subject={`#${shortId(order.id)} · ${order.name} · ${currency(order.total)}`}
          confirmLabel="Gerar NFe"
          cancelLabel="Voltar"
          icon="description"
          danger={order.vm7_nfe_status === 'check'}
          busy={nfeBusy}
          onConfirm={() => void issueNfe()}
          onClose={() => setPendingNfe(false)}
        />
      )}
      {pendingVm7 && (
        <ConfirmDialog
          title="Enviar ao VM7?"
          heading="Confira antes se o pedido já existe no VM7"
          message="O VM7 não reconhece pedido repetido: se ele já foi lançado lá, enviar de novo cria uma segunda venda."
          subjectLabel="Pedido selecionado"
          subject={`#${shortId(order.id)} · ${order.name}`}
          confirmLabel="Enviar ao VM7"
          cancelLabel="Voltar"
          icon="inventory_2"
          danger={false}
          busy={vm7Busy}
          onConfirm={() => void sendToVm7()}
          onClose={() => setPendingVm7(false)}
        />
      )}
    </div>,
    document.body,
  );
};

const TrackingField: React.FC<{ value: string; state: SaveState; onChange: (value: string) => void; onSave: () => void; className?: string }> = ({ value, state, onChange, onSave, className = '' }) => (
  <label className={`block ${className}`}>
    <span className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#8a93a8]">
      Código de rastreio
      <span className="flex items-center gap-1 normal-case tracking-normal font-semibold">
        {state === 'saving' && <><span className="h-3 w-3 animate-spin rounded-full border-2 border-[#4156b8] border-t-transparent" /><span className="text-[#8a93a8]">Salvando...</span></>}
        {state === 'saved' && <><span className="material-symbols-outlined text-[15px] text-emerald-600">check_circle</span><span className="text-emerald-700">Salvo</span></>}
        {state === 'error' && <span className="text-red-600">Não salvou</span>}
      </span>
    </span>
    <div className="relative">
      <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-[#a3abbd]">qr_code_scanner</span>
      <input
        value={value}
        maxLength={60}
        onChange={(event) => onChange(event.target.value.toUpperCase())}
        onBlur={onSave}
        onKeyDown={(event) => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); }}
        placeholder="Ex.: AB123456789BR"
        aria-label="Código de rastreio"
        className="w-full rounded-xl border border-[#dfe4ec] bg-white py-2.5 pl-10 pr-3 font-mono text-sm tracking-wide text-[#0b1736] placeholder:font-sans placeholder:tracking-normal placeholder:text-[#a3abbd] focus:border-[#4156b8] focus:outline-none focus:ring-2 focus:ring-[#4156b8]/20"
      />
    </div>
    <span className="mt-1 block text-[11px] text-[#a3abbd]">Salva sozinho ao sair do campo ou apertar Enter.</span>
  </label>
);

/* ---------- Tela ---------- */

export const OrdersTab: React.FC = () => {
  const toast = useToast();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [vm7, setVm7] = useState('all');
  const [vm7Enabled, setVm7Enabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');
  const [method, setMethod] = useState('all');
  const [delivery, setDelivery] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [openId, setOpenId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/admin/orders', { credentials: 'same-origin', cache: 'no-store' });
      const result = await response.json() as { orders?: OrderRecord[]; vm7Enabled?: boolean; error?: string };
      if (!response.ok || !Array.isArray(result.orders)) {
        throw new Error(result.error || 'Não foi possível carregar os pedidos.');
      }
      setOrders(result.orders);
      setVm7Enabled(result.vm7Enabled === true);
      setLoadedAt(new Date());
    } catch (error) {
      toast.error('Falha ao carregar pedidos', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.key, orders.filter(t.match).length])), [orders]);
  const refundPending = orders.filter((o) => o.payment_status === 'refund_pending').length;

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase().replace(/^#/, '');
    const digits = term.replace(/\D/g, '');
    const active = TABS.find((t) => t.key === tab) || TABS[0];
    return orders.filter((o) => active.match(o)
      && (method === 'all' || o.payment_method === method)
      && (delivery === 'all' || (delivery === 'pickup' ? isPickup(o) : !isPickup(o)))
      && (vm7 === 'all' || (vm7 === 'problem' ? ['mismatch', 'failed'].includes(vm7KeyOf(o)) : vm7KeyOf(o) === vm7))
      && (!term
        || o.id.toLowerCase().startsWith(term)
        || o.name.toLowerCase().includes(term)
        || o.email.toLowerCase().includes(term)
        || (digits.length >= 4 && (o.phone || '').replace(/\D/g, '').includes(digits))
        || (o.tracking_code || '').toLowerCase().includes(term)
        || (o.vm7_order_number || '') === term
        || o.items.some((item) => [item.product.name, item.internalName, item.reference, item.sku]
          .some((value) => (value || '').toLowerCase().includes(term)))));
  }, [orders, tab, query, method, delivery, vm7]);

  useEffect(() => { setPage(1); }, [tab, query, method, delivery, vm7]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const openOrder = openId ? orders.find((o) => o.id === openId) || null : null;
  const hasFilters = !!query || method !== 'all' || delivery !== 'all' || vm7 !== 'all';

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[#142344]">Pedidos</h1>
          <p className="mt-1 text-sm text-[#7b8495]">Clique em um pedido para ver os detalhes, avançar a etapa ou informar o rastreio.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            // Conferência tem página própria no painel (Vendas › Conferência)
            window.dispatchEvent(new CustomEvent('admin:open-tab', { detail: 'packing' }));
          }}
          className="flex items-center gap-1.5 rounded-xl bg-[#4156b8] px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#3344a0] cursor-pointer"
        >
          <span className="material-symbols-outlined text-[17px]">barcode_scanner</span>
          Conferir pedidos
        </button>
        <button
          type="button"
          onClick={() => void loadOrders()}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-xl border border-[#dfe4ec] bg-white px-3.5 py-2 text-xs font-bold text-[#4a5671] transition hover:border-[#4156b8] hover:text-[#4156b8] disabled:opacity-60 cursor-pointer"
        >
          <span className={`material-symbols-outlined text-[17px] ${loading ? 'animate-spin' : ''}`}>refresh</span>
          {loadedAt ? `Atualizado às ${loadedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Atualizar'}
        </button>
        </div>
      </header>

      {refundPending > 0 && (
        <button
          type="button"
          onClick={() => { setTab('all'); setQuery(''); setOpenId(orders.find((o) => o.payment_status === 'refund_pending')?.id || null); }}
          className="flex w-full items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-left text-sm text-red-800 hover:bg-red-100 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[20px]">currency_exchange</span>
          <span className="flex-1"><strong>{refundPending} {refundPending === 1 ? 'pedido precisa' : 'pedidos precisam'} de devolução do valor.</strong> O estorno automático não foi feito.</span>
          <span className="material-symbols-outlined text-[18px]">chevron_right</span>
        </button>
      )}

      <div className="overflow-hidden rounded-2xl border border-[#e7ebf1] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        {/* Abas por situação */}
        <div className="flex gap-1 overflow-x-auto border-b border-[#eef0f4] px-3 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`relative flex shrink-0 items-center gap-2 px-3 pb-3 pt-2 text-[13px] font-semibold transition-colors cursor-pointer ${
                tab === t.key ? 'text-[#0b1736]' : 'text-[#7b8495] hover:text-[#0b1736]'
              }`}
            >
              {t.label}
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${tab === t.key ? 'bg-[#0b1736] text-white' : 'bg-[#f1f3f8] text-[#7b8495]'}`}>
                {counts[t.key] || 0}
              </span>
              {tab === t.key && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-[#4156b8]" />}
            </button>
          ))}
        </div>

        {/* Busca e filtros */}
        <div className="flex flex-col gap-2 border-b border-[#eef0f4] p-3 sm:flex-row sm:items-center">
          <label className="relative flex-1">
            <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[19px] text-[#a3abbd]">search</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar por nº do pedido, cliente, e-mail, telefone, produto ou rastreio"
              className="w-full rounded-xl border border-[#e1e6f0] bg-[#fafbfd] py-2.5 pl-10 pr-3 text-sm text-[#0b1736] placeholder:text-[#a3abbd] focus:border-[#4156b8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4156b8]/15"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <div className="w-48">
              <CustomSelect
                value={vm7}
                onChange={setVm7}
                aria-label="Integração com o VM7"
                options={[{ value: 'all', label: 'VM7: todos' }, { value: 'ok', label: 'Integrados e conferidos' }, { value: 'problem', label: 'Com problema no VM7' }, { value: 'queued', label: 'Enviando ao VM7' }, { value: 'none', label: 'Não integrados' }]}
              />
            </div>
            <div className="w-48">
              <CustomSelect
                value={method}
                onChange={setMethod}
                aria-label="Forma de pagamento"
                options={[{ value: 'all', label: 'Todos os pagamentos' }, { value: 'pix', label: 'Pix' }, { value: 'card', label: 'Cartão' }, { value: 'boleto', label: 'Boleto' }]}
              />
            </div>
            <div className="w-48">
              <CustomSelect
                value={delivery}
                onChange={setDelivery}
                aria-label="Entrega"
                options={[{ value: 'all', label: 'Todas as entregas' }, { value: 'ship', label: 'Correios' }, { value: 'pickup', label: 'Retirada na loja' }]}
              />
            </div>
          </div>
        </div>

        {loading && orders.length === 0 ? (
          <div className="divide-y divide-[#f1f3f8]">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex animate-pulse items-center gap-4 px-5 py-4">
                <div className="h-10 w-24 rounded-lg bg-[#f1f3f8]" />
                <div className="h-10 flex-1 rounded-lg bg-[#f1f3f8]" />
                <div className="h-6 w-28 rounded-full bg-[#f1f3f8]" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#f3f5f9]">
              <span className="material-symbols-outlined text-[24px] text-[#a3abbd]">{orders.length ? 'search_off' : 'receipt_long'}</span>
            </span>
            <p className="mt-3 font-bold text-[#142344]">{orders.length ? 'Nenhum pedido encontrado' : 'Nenhum pedido ainda'}</p>
            <p className="mt-1 text-sm text-[#7b8495]">{orders.length ? 'Mude a aba ou os filtros.' : 'Os pedidos feitos na loja aparecem aqui.'}</p>
            {hasFilters && (
              <button type="button" onClick={() => { setQuery(''); setMethod('all'); setDelivery('all'); setVm7('all'); }} className="mt-4 text-sm font-bold text-[#4156b8] hover:underline cursor-pointer">
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Tabela (computador) */}
            <table className="hidden w-full text-[13px] lg:table">
              <thead>
                <tr className="border-b border-[#eef0f4] bg-[#fafbfd] text-left text-[11px] font-semibold uppercase tracking-wider text-[#8a93a8]">
                  <th className="px-5 py-2.5 font-semibold">Pedido</th>
                  <th className="px-3 py-2.5 font-semibold">Cliente</th>
                  <th className="px-3 py-2.5 font-semibold">Itens</th>
                  <th className="px-3 py-2.5 font-semibold">Pagamento</th>
                  <th className="px-3 py-2.5 font-semibold">Entrega</th>
                  <th className="px-3 py-2.5 font-semibold">Situação</th>
                  <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Nº VM7</th>
                  <th className="px-3 py-2.5 font-semibold">VM7</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f1f3f8]">
                {visible.map((order) => {
                  const m = METHOD[order.payment_method] || { label: order.payment_method, icon: 'payments' };
                  const p = PAYMENT[order.payment_status] || { label: order.payment_status, tone: 'text-slate-500' };
                  return (
                    <tr
                      key={order.id}
                      onClick={() => setOpenId(order.id)}
                      className={`group cursor-pointer transition-colors hover:bg-[#f8f9fd] ${openId === order.id ? 'bg-[#f3f5fd]' : ''}`}
                    >
                      <td className="px-5 py-3.5">
                        <span className="block font-mono text-xs font-bold text-[#0b1736] group-hover:text-[#4156b8]">#{shortId(order.id)}</span>
                        <span className="block text-[11px] text-[#8a93a8]">
                          {new Date(order.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </td>
                      <td className="max-w-[220px] px-3 py-3.5">
                        <span className="block truncate font-semibold text-[#0b1736]">{order.name}</span>
                        <span className="block truncate text-[11px] text-[#8a93a8]">{order.email}</span>
                      </td>
                      <td className="px-3 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <Thumbs items={order.items} />
                          <span className="text-[11px] text-[#8a93a8]">{order.items.reduce((s, i) => s + i.quantity, 0)} {order.items.reduce((s, i) => s + i.quantity, 0) === 1 ? 'item' : 'itens'}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3.5">
                        <span className="flex items-center gap-1.5 text-[#0b1736]">
                          <span className="material-symbols-outlined text-[16px] text-[#8a93a8]">{m.icon}</span>
                          {m.label}{(order.installments || 1) > 1 ? ` ${order.installments}x` : ''}
                        </span>
                        <span className={`block text-[11px] font-semibold ${p.tone}`}>{p.label}</span>
                      </td>
                      <td className="max-w-[180px] px-3 py-3.5">
                        <span className="block truncate text-[#4a5671]">{deliveryLabel(order)}</span>
                        {order.tracking_code && <span className="block font-mono text-[11px] text-[#8a93a8]">{order.tracking_code}</span>}
                      </td>
                      <td className="px-3 py-3.5"><StatusPill status={order.status} /></td>
                      <td className="px-3 py-3.5">
                        {order.vm7_order_number ? <Vm7Number number={order.vm7_order_number} /> : <span className="text-[#8a93a8]">—</span>}
                      </td>
                      <td className="px-3 py-3.5">
                        <Vm7Badge order={order} />
                        {order.vm7_order_number && order.vm7_store && <span className="block text-[11px] text-[#8a93a8]">loja {order.vm7_store}</span>}
                        {order.vm7_nfe_number && <span className="block text-[11px] font-semibold text-emerald-700">NFe {order.vm7_nfe_number}</span>}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <span className="font-bold tabular-nums text-[#0b1736]">{currency(order.total)}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Cartões (celular e telas menores) */}
            <ul className="divide-y divide-[#f1f3f8] lg:hidden">
              {visible.map((order) => {
                const p = PAYMENT[order.payment_status] || { label: order.payment_status, tone: 'text-slate-500' };
                return (
                  <li key={order.id}>
                    <button type="button" onClick={() => setOpenId(order.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-[#f8f9fd] cursor-pointer">
                      <Thumbs items={order.items.slice(0, 1)} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[13px] font-semibold text-[#0b1736]">{order.name}</span>
                          <span className="shrink-0 text-[13px] font-bold tabular-nums text-[#0b1736]">{currency(order.total)}</span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-[#8a93a8]">
                          #{shortId(order.id)} · {new Date(order.created_at).toLocaleDateString('pt-BR')} · <span className={p.tone}>{p.label}</span>
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1"><StatusPill status={order.status} /><Vm7Badge order={order} /></div>
                      </div>
                      <span className="material-symbols-outlined text-[20px] text-[#c3c9d6]">chevron_right</span>
                    </button>
                    {order.vm7_order_number && (
                      <div className="flex items-center gap-2 px-4 pb-3.5">
                        <span className="text-[11px] font-semibold text-[#8a93a8]">Nº VM7</span>
                        <Vm7Number number={order.vm7_order_number} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="px-4 pb-3">
              <Pagination
                page={currentPage}
                pageSize={pageSize}
                total={filtered.length}
                onPageChange={setPage}
                onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
              />
            </div>
          </>
        )}
      </div>

      {openOrder && <OrderDrawer order={openOrder} vm7Enabled={vm7Enabled} onClose={() => setOpenId(null)} onChanged={loadOrders} />}
    </section>
  );
};
