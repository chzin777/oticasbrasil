import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '../../components/ToastContext';
import { adminRequest, errorMessage } from '../../lib/adminApi';
import { METHOD, PAYMENT, Section, SHIPPING_NAMES, STATUS, StatusPill, TrackingTimeline } from './OrdersTab';
import { fmtBRL, ghostBtn, inputCls, Modal, Pagination, primaryBtn } from './ui';

type ReturnStatus = 'requested' | 'approved' | 'rejected' | 'completed';

interface ReturnItem {
  productId: string;
  name: string;
  quantity: number;
  image: string | null;
  sku: string | null;
  color: string | null;
  size: string | null;
  unitPrice: number | null;
}

interface AdminReturn {
  id: string;
  orderId: string;
  kind: 'exchange' | 'refund';
  reason: string;
  details: string | null;
  items: ReturnItem[];
  status: ReturnStatus;
  storeNote: string | null;
  handledBy: string | null;
  createdAt: string;
  updatedAt: string;
  customerName: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  paymentMethod: string;
  paymentStatus: string;
  orderStatus: string;
  orderTotal: number;
}

interface ReturnDetail {
  order: {
    id: string; status: string; paymentStatus: string; paymentMethod: string; installments: number | null; paymentUrl: string | null;
    subtotal: number; discount: number; shippingCost: number; protectionCost: number; total: number; couponCode: string | null;
    deliveryMethod: string; shippingService: string | null; trackingCode: string | null; labelCanceled: boolean;
    address: Record<string, string> & { pickupStore?: { label?: string; address?: string } };
    createdAt: string; paidAt: string | null;
  };
  customer: { orders: number; returns: number; since: string | null };
  history: { event: string; by: string | null; status: string | null; at: string }[];
}

const RETURN_STATUS: Record<ReturnStatus, { label: string; plural: string; pill: string; dot: string }> = {
  requested: { label: 'Em análise', plural: 'Em análise', pill: 'bg-amber-50 text-amber-800 ring-amber-200', dot: 'bg-amber-500' },
  approved: { label: 'Aprovada', plural: 'Aprovadas', pill: 'bg-sky-50 text-sky-800 ring-sky-200', dot: 'bg-sky-500' },
  completed: { label: 'Concluída', plural: 'Concluídas', pill: 'bg-emerald-50 text-emerald-800 ring-emerald-200', dot: 'bg-emerald-500' },
  rejected: { label: 'Recusada', plural: 'Recusadas', pill: 'bg-slate-100 text-slate-600 ring-slate-200', dot: 'bg-slate-400' },
};
const FILTERS: (ReturnStatus | 'all')[] = ['requested', 'approved', 'completed', 'rejected', 'all'];

const shortId = (id: string) => id.slice(0, 8).toUpperCase();
const kindLabel = (request: AdminReturn) => (request.kind === 'exchange' ? 'Troca' : 'Devolução');
const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const plain = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const phoneLabel = (value: string) => {
  const digits = value.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  return digits.length >= 10 ? `(${digits.slice(0, 2)}) ${digits.slice(2, -4)}-${digits.slice(-4)}` : value;
};
const waiting = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days < 1 ? 'Aberta nas últimas 24 horas' : `Esperando há ${days} ${days === 1 ? 'dia' : 'dias'}`;
};

const historyText = ({ event, status }: ReturnDetail['history'][number]) => {
  if (event === 'order.created') return 'Compra feita';
  if (event === 'order.paid') return 'Pagamento confirmado';
  if (event === 'order.check') return 'Produtos conferidos';
  if (event === 'order.customer_canceled') return 'Compra cancelada pelo cliente';
  if (event === 'return.created') return 'Solicitação aberta pelo cliente';
  if (event.startsWith('return.')) {
    const next = event.slice('return.'.length) as ReturnStatus;
    return next === 'requested' ? 'Solicitação reaberta' : `Solicitação ${(RETURN_STATUS[next]?.label || next).toLowerCase()}`;
  }
  return `Pedido alterado para ${STATUS[status || '']?.label || status}`;
};

const KindBadge: React.FC<{ request: AdminReturn }> = ({ request }) => (
  <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold ${request.kind === 'exchange' ? 'bg-[#eef1ff] text-[#4156b8]' : 'bg-amber-50 text-amber-800'}`}>
    <span className="material-symbols-outlined text-[14px]">{request.kind === 'exchange' ? 'swap_horiz' : 'assignment_return'}</span>
    {kindLabel(request)}
  </span>
);

const ReturnPill: React.FC<{ status: ReturnStatus }> = ({ status }) => (
  <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset ${RETURN_STATUS[status].pill}`}>
    <span className={`h-1.5 w-1.5 rounded-full ${RETURN_STATUS[status].dot}`} />
    {RETURN_STATUS[status].label}
  </span>
);

const Photo: React.FC<{ item?: ReturnItem; className: string }> = ({ item, className }) => (
  <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#f4f6f9] ${className}`}>
    {item?.image
      ? <img src={item.image} alt="" loading="lazy" className="max-h-full max-w-full object-contain p-1" />
      : <span className="material-symbols-outlined text-[20px] text-[#b4bccb]">eyeglasses</span>}
  </span>
);

/* Dinheiro já devolvido (ou a devolver) muda a decisão da equipe: aparece na lista e no topo do modal */
const moneyAlert = (request: AdminReturn) => {
  if (request.paymentStatus === 'refunded') return 'Valor já devolvido';
  if (request.paymentStatus === 'refund_pending') return 'Estorno pendente';
  return request.orderStatus === 'canceled' ? 'Pedido cancelado' : null;
};

const Row: React.FC<{ label: string; children: React.ReactNode; strong?: boolean }> = ({ label, children, strong }) => (
  <div className={`flex items-start justify-between gap-4 ${strong ? 'border-t border-[#eef0f4] pt-2 text-sm font-bold text-[#0b1736]' : 'text-[13px] text-[#0b1736]'}`}>
    <dt className={strong ? '' : 'shrink-0 text-[#5b6680]'}>{label}</dt>
    <dd className="min-w-0 break-words text-right">{children}</dd>
  </div>
);

const ReturnModal: React.FC<{ request: AdminReturn; onClose: () => void; onSaved: () => Promise<void> }> = ({ request, onClose, onSaved }) => {
  const toast = useToast();
  const [detail, setDetail] = useState<ReturnDetail | null>(null);
  const [failed, setFailed] = useState('');
  const [note, setNote] = useState(request.storeNote || '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    adminRequest<ReturnDetail>(`/api/admin/returns/${request.id}`)
      .then((result) => { if (active) setDetail(result); })
      .catch((error: unknown) => { if (active) setFailed(errorMessage(error, 'Não foi possível carregar os dados da compra.')); });
    return () => { active = false; };
  }, [request.id]);

  const update = async (next: ReturnStatus) => {
    if (next === 'rejected' && note.trim().length < 3) {
      toast.error('Explique a recusa', 'Escreva a mensagem para o cliente antes de recusar.');
      return;
    }
    setBusy(true);
    try {
      await adminRequest(`/api/admin/returns/${request.id}`, { method: 'PATCH', body: { status: next, note: note.trim() } });
      toast.success(
        next === 'requested' ? 'Solicitação reaberta' : `Solicitação ${RETURN_STATUS[next].label.toLowerCase()}`,
        request.customerEmail ? 'O cliente será avisado por e-mail.' : undefined,
      );
      onClose();
      await onSaved();
    } catch (error) {
      toast.error('Não foi possível salvar', errorMessage(error));
      setBusy(false);
    }
  };

  const order = detail?.order;
  const address = order?.address;
  const pickup = order?.deliveryMethod === 'boutique';
  const payment = PAYMENT[request.paymentStatus] || { label: request.paymentStatus, tone: 'text-slate-600' };
  const phone = (request.customerPhone || '').replace(/\D/g, '');
  const pixDiscount = order ? Math.round((order.subtotal - order.discount + order.shippingCost + order.protectionCost - order.total) * 100) / 100 : 0;
  const refunded = request.paymentStatus === 'refunded';
  const alert = moneyAlert(request);
  const canceledBy = detail?.history.find((entry) => entry.event === 'order.update' && entry.status === 'canceled');
  const closed = request.status === 'rejected' || request.status === 'completed';
  const loading = !detail && !failed && <div className="h-24 animate-pulse rounded-xl bg-[#f1f3f8]" />;

  return (
    <Modal title={`${kindLabel(request)} da compra #${shortId(request.orderId)}`} onClose={onClose} wide flush>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-[#f4f6fa] p-4 sm:p-6">
        {failed && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{failed}</p>}
        {alert && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-900">
            <span className="material-symbols-outlined text-[20px]">warning</span>
            <p className="min-w-0 break-words">
              <strong>{alert}.</strong>{' '}
              {refunded && `Os ${fmtBRL(request.orderTotal)} desta compra já foram devolvidos ao cliente. `}
              {request.paymentStatus === 'refund_pending' && 'O estorno automático não foi feito: a devolução do dinheiro depende da equipe. '}
              {canceledBy && `Pedido cancelado por ${canceledBy.by || 'equipe'} em ${when(canceledBy.at)}. `}
              Confirme se o produto voltou antes de seguir.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5b6680]">
          <KindBadge request={request} />
          <ReturnPill status={request.status} />
          <span>Aberta em {when(request.createdAt)}</span>
          {request.handledBy && <span>· Última resposta por {request.handledBy} em {when(request.updatedAt)}</span>}
        </div>

        <div className="grid items-start gap-4 md:grid-cols-2">
          <div className="min-w-0 space-y-4">
            <Section title="Produto e motivo" icon="eyeglasses">
              <ul className="space-y-3">
                {request.items.map((item) => (
                  <li key={item.productId} className="flex gap-3">
                    <Photo item={item} className="h-16 w-16" />
                    <div className="min-w-0 flex-1 text-[13px]">
                      <a href={`/produto/${encodeURIComponent(item.productId)}`} target="_blank" rel="noreferrer" className="break-words font-semibold text-[#0b1736] hover:underline">{item.name}</a>
                      <p className="mt-0.5 text-xs text-[#5b6680]">
                        {[item.color, item.size && `Tam. ${item.size}`, `Código ${item.sku || item.productId}`].filter(Boolean).join(' · ')}
                      </p>
                      <p className="mt-0.5 text-xs text-[#5b6680]">{item.quantity} un.{item.unitPrice !== null && ` · ${fmtBRL(item.unitPrice)}`}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-4 rounded-xl bg-[#f7f8fb] px-4 py-3">
                <p className="break-words text-[13px] font-semibold text-[#0b1736]">{request.reason}</p>
                <p className="mt-1 whitespace-pre-line break-words text-[13px] text-[#5b6680]">{request.details || 'O cliente não escreveu observação.'}</p>
              </div>
            </Section>

            <Section title="Cliente" icon="person">
              <p className="break-words text-sm font-semibold text-[#0b1736]">{request.customerName || 'Cliente'}</p>
              {request.customerEmail && <a href={`mailto:${request.customerEmail}`} className="mt-1 block break-all text-[13px] text-[#4156b8] hover:underline">{request.customerEmail}</a>}
              {request.customerPhone && <p className="mt-1 text-[13px] text-[#5b6680]">{phoneLabel(request.customerPhone)}</p>}
              {detail && (
                <p className="mt-1 text-xs text-[#5b6680]">
                  {detail.customer.orders} {detail.customer.orders === 1 ? 'compra' : 'compras'} na loja · {detail.customer.returns} {detail.customer.returns === 1 ? 'solicitação' : 'solicitações'} de troca ou devolução
                </p>
              )}
              {phone.length >= 10 && (
                <a
                  href={`https://wa.me/${phone.length <= 11 ? `55${phone}` : phone}?text=${encodeURIComponent(`Olá, ${(request.customerName || '').split(' ')[0]}! Aqui é da Óticas Brasil, sobre a ${kindLabel(request).toLowerCase()} da compra #${shortId(request.orderId)}.`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className={`${ghostBtn} mt-3`}
                >
                  <span className="material-symbols-outlined text-[17px]">chat</span>
                  Chamar no WhatsApp
                </a>
              )}
            </Section>
          </div>

          <div className="min-w-0 space-y-4">
            <Section title="Pagamento" icon="payments" action={<span className={`text-right text-xs font-bold ${payment.tone}`}>{payment.label}</span>}>
              {loading}
              {order && (
                <dl className="space-y-2">
                  <Row label="Forma">{METHOD[order.paymentMethod]?.label || order.paymentMethod}{(order.installments || 1) > 1 ? ` em ${order.installments}x` : ' à vista'}</Row>
                  {order.paidAt && <Row label="Pago em">{when(order.paidAt)}</Row>}
                  <Row label="Produtos">{fmtBRL(order.subtotal)}</Row>
                  {order.discount > 0 && <Row label={order.couponCode ? `Desconto (${order.couponCode})` : 'Desconto'}>- {fmtBRL(order.discount)}</Row>}
                  {pixDiscount > 0 && <Row label="Desconto do pagamento">- {fmtBRL(pixDiscount)}</Row>}
                  {order.protectionCost > 0 && <Row label="Proteção contra quebra">{fmtBRL(order.protectionCost)}</Row>}
                  <Row label="Frete">{order.shippingCost > 0 ? fmtBRL(order.shippingCost) : 'Grátis'}</Row>
                  <Row label="Total" strong>{fmtBRL(order.total)}</Row>
                </dl>
              )}
              {order?.paymentUrl && (
                <a href={order.paymentUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#4156b8] hover:underline">
                  <span className="material-symbols-outlined text-[15px]">open_in_new</span>
                  Ver cobrança no Asaas
                </a>
              )}
            </Section>

            <Section title="Entrega" icon={pickup ? 'storefront' : 'local_shipping'} action={<StatusPill status={request.orderStatus} />}>
              {loading}
              {order && address && (
                <div className="space-y-1 text-[13px] text-[#5b6680]">
                  {pickup ? (
                    <>
                      <p className="font-semibold text-[#0b1736]">Retirada: {address.pickupStore?.label || 'na loja'}</p>
                      {address.pickupStore?.address && <p className="break-words">{address.pickupStore.address}</p>}
                    </>
                  ) : (
                    <>
                      <p className="font-semibold text-[#0b1736]">{order.shippingService ? `Correios · ${SHIPPING_NAMES[order.shippingService] || order.shippingService}` : 'Entrega'}</p>
                      <p className="break-words">{[address.street, address.number].filter(Boolean).join(', ')}{address.complement ? ` - ${address.complement}` : ''}</p>
                      <p className="break-words">{[address.neighborhood, [address.city, address.state].filter(Boolean).join('/')].filter(Boolean).join(' · ')}</p>
                      {address.cep && <p>CEP {address.cep}</p>}
                    </>
                  )}
                  {order.labelCanceled ? (
                    <p className="pt-1 text-amber-800">A etiqueta dos Correios foi cancelada: a compra não seguiu por este rastreio.</p>
                  ) : order.trackingCode && (
                    <div className="pt-2">
                      <p className="mb-3">Rastreio <span className="select-all font-mono font-bold text-[#0b1736]">{order.trackingCode}</span></p>
                      <TrackingTimeline orderId={order.id} code={order.trackingCode} />
                    </div>
                  )}
                </div>
              )}
            </Section>
          </div>
        </div>

        <Section title="Histórico" icon="history">
          {loading}
          {detail && (
            <ol className="space-y-2.5">
              {detail.history.map((entry, index) => (
                <li key={`${entry.event}-${entry.at}-${index}`} className="flex flex-col gap-x-4 text-[13px] sm:flex-row">
                  <time className="shrink-0 tabular-nums text-[#5b6680] sm:w-36">{when(entry.at)}</time>
                  <span className="min-w-0 break-words text-[#0b1736]">{historyText(entry)}{entry.by && <span className="text-[#5b6680]"> por {entry.by}</span>}</span>
                </li>
              ))}
            </ol>
          )}
        </Section>
      </div>

      <footer className="shrink-0 space-y-3 border-t border-[#eceef0] bg-white px-4 py-3 sm:px-6 sm:py-4">
        {closed ? (
          request.storeNote && <p className="max-h-20 overflow-y-auto break-words text-[13px] text-[#5b6680]"><strong className="text-[#0b1736]">Mensagem enviada:</strong> {request.storeNote}</p>
        ) : (
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#47536a]">Mensagem para o cliente (vai no e-mail; obrigatória para recusar)</span>
            <textarea
              rows={2}
              value={note}
              maxLength={1500}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Ex.: como enviar o produto ou o motivo da recusa"
              className={inputCls}
            />
          </label>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {!closed && !refunded && <p className="mr-auto text-xs text-[#5b6680]">Aprovar ou concluir aqui não devolve o dinheiro.</p>}
          {closed ? (
            <button type="button" disabled={busy} onClick={() => void update('requested')} className={ghostBtn}>Reabrir solicitação</button>
          ) : (
            <>
              <button type="button" disabled={busy} onClick={() => void update('rejected')} className="inline-flex items-center justify-center rounded-lg border border-red-200 px-4 py-2 text-[13px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer">Recusar</button>
              <button type="button" disabled={busy} onClick={() => void update(request.status === 'requested' ? 'approved' : 'completed')} className={primaryBtn}>
                {busy ? 'Salvando...' : request.status === 'requested' ? 'Aprovar' : 'Marcar como concluída'}
              </button>
            </>
          )}
        </div>
      </footer>
    </Modal>
  );
};

/* Trocas e devoluções pedidas pelos clientes em Minhas compras; o cliente é avisado por e-mail a cada mudança */
export const ReturnsTab: React.FC = () => {
  const [filter, setFilter] = useState<ReturnStatus | 'all'>('requested');
  const [items, setItems] = useState<AdminReturn[] | null>(null);
  const [counts, setCounts] = useState<Partial<Record<ReturnStatus, number>>>({});
  const [failed, setFailed] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await adminRequest<{ returns: AdminReturn[]; counts: Partial<Record<ReturnStatus, number>> }>('/api/admin/returns');
      setItems(result.returns);
      setCounts(result.counts);
      setFailed('');
    } catch (error) {
      setFailed(errorMessage(error, 'Não foi possível carregar as solicitações.'));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setPage(1); }, [filter, query]);

  const visible = useMemo(() => {
    const term = plain(query.trim().replace(/^#/, ''));
    return (items || []).filter((request) => (filter === 'all' || request.status === filter)
      && (!term || plain([
        shortId(request.orderId), request.customerName, request.customerEmail, request.customerPhone, request.reason,
        ...request.items.flatMap((item) => [item.name, item.sku, item.productId]),
      ].filter(Boolean).join(' ')).includes(term)));
  }, [items, filter, query]);

  const current = Math.min(page, Math.max(1, Math.ceil(visible.length / pageSize)));
  const total = Object.values(counts).reduce((sum, count) => sum + (count || 0), 0);
  const open = items?.find((request) => request.id === openId);
  const close = useCallback(() => setOpenId(null), []);

  return (
    <section className="space-y-5">
      <header>
        <h1 className="text-2xl font-black tracking-tight text-[#142344]">Trocas e devoluções</h1>
        <p className="mt-1 text-sm text-[#68748a]">Pedidos feitos pelos clientes em Minhas compras, até 30 dias depois de receber.</p>
      </header>

      <div className="rounded-2xl border border-[#e8ebf1] bg-white p-4 shadow-[0_1px_3px_rgba(20,35,68,0.04)] sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1">
            {FILTERS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className={`rounded-lg px-3 py-2 text-[13px] font-semibold transition-colors cursor-pointer ${filter === value ? 'bg-[#061748] text-white' : 'text-[#47536a] hover:bg-[#f2f4f6]'}`}
              >
                {value === 'all' ? 'Todas' : RETURN_STATUS[value].plural}
                <span className="ml-1.5 tabular-nums opacity-70">{value === 'all' ? total : counts[value] || 0}</span>
              </button>
            ))}
          </div>
          <div className="relative lg:w-80">
            <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-[#8a93a8]">search</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Buscar solicitação"
              placeholder="Cliente, compra ou produto"
              className={`${inputCls} !pl-9`}
            />
          </div>
        </div>

        {failed && (
          <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {failed}
            <button type="button" onClick={() => void load()} className={ghostBtn}>Tentar de novo</button>
          </div>
        )}

        {!items ? (
          !failed && <div className="mt-4 space-y-2">{[0, 1, 2].map((key) => <div key={key} className="h-20 animate-pulse rounded-xl bg-[#f1f3f8]" />)}</div>
        ) : visible.length === 0 ? (
          <div className="py-14 text-center">
            <span className="material-symbols-outlined text-4xl text-[#a2acbd]">{query ? 'search_off' : 'swap_horiz'}</span>
            <p className="mt-2 font-bold text-[#142344]">{query ? 'Nenhuma solicitação encontrada' : filter === 'requested' ? 'Nenhuma solicitação esperando resposta' : 'Nenhuma solicitação aqui'}</p>
          </div>
        ) : (
          <>
            <ul className="mt-4 divide-y divide-[#eef0f4] border-t border-[#eef0f4]">
              {visible.slice((current - 1) * pageSize, current * pageSize).map((request) => {
                const alert = moneyAlert(request);
                return (
                  <li key={request.id}>
                    <button
                      type="button"
                      onClick={() => setOpenId(request.id)}
                      className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-xl px-2 py-3.5 text-left transition-colors hover:bg-[#f7f8fb] cursor-pointer lg:grid-cols-[auto_minmax(0,1.5fr)_minmax(0,1fr)_9.5rem_11rem_auto]"
                    >
                      <Photo item={request.items[0]} className="h-14 w-14" />
                      <span className="min-w-0">
                        <span className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2">
                          <KindBadge request={request} />
                          <span className="max-w-full truncate text-[13px] font-semibold text-[#0b1736]">
                            {request.items[0]?.name || 'Produto'}{request.items.length > 1 && ` e mais ${request.items.length - 1}`}
                          </span>
                        </span>
                        <span className="mt-1 block truncate text-xs text-[#5b6680]">{request.reason}</span>
                      </span>
                      <span className="col-span-2 col-start-2 row-start-2 min-w-0 lg:col-span-1 lg:col-start-3 lg:row-start-1">
                        <span className="block truncate text-[13px] text-[#0b1736]">{request.customerName || 'Cliente'}</span>
                        <span className="block text-xs text-[#5b6680]">Compra #{shortId(request.orderId)}</span>
                      </span>
                      <span className="col-start-2 row-start-3 min-w-0 lg:col-start-4 lg:row-start-1">
                        <span className="block text-[13px] font-semibold tabular-nums text-[#0b1736]">{fmtBRL(request.orderTotal)}</span>
                        <span className={`block text-xs ${alert ? 'font-bold text-red-700' : 'text-[#5b6680]'}`}>{alert || METHOD[request.paymentMethod]?.label || request.paymentMethod}</span>
                      </span>
                      <span className="col-start-2 row-start-4 min-w-0 lg:col-start-5 lg:row-start-1">
                        <ReturnPill status={request.status} />
                        <span className="mt-1 block text-xs text-[#5b6680]">{request.status === 'requested' ? waiting(request.createdAt) : when(request.updatedAt)}</span>
                      </span>
                      <span className="material-symbols-outlined col-start-3 row-start-1 text-[20px] text-[#8a93a8] lg:col-start-6">chevron_right</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <Pagination page={current} pageSize={pageSize} total={visible.length} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
          </>
        )}
      </div>

      {open && <ReturnModal key={open.id} request={open} onClose={close} onSaved={load} />}
    </section>
  );
};
