'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useNavigate } from '../lib/navigation';
import { useStoreSettings } from '../lib/storeSettings';
import { orderHeaders } from '../lib/guestOrders';
import { photo } from '../lib/photo';
import { ReviewStars } from '../components/ProductReviews';
import {
  CancelOrder,
  CustomerOrder,
  MyReview,
  OrderTimeline,
  PendingPayment,
  REVIEWABLE,
  ReviewForm,
} from '../components/ProfileOrders';
import { CustomerReturn, ReturnRequestButton, ReturnStatus } from '../components/ReturnRequest';

/* Minhas compras: lista por data com a situação em destaque e a página de detalhe de cada compra (como no ML) */

const money = (value: string | number | undefined) => `R$ ${Number(value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const shortId = (id: string) => id.slice(0, 8).toUpperCase();
const longDate = (value: string) => new Date(value).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
const methodName = (order: CustomerOrder) =>
  order.payment_method === 'pix'
    ? 'Pix'
    : order.payment_method === 'card'
      ? `Cartão de crédito${(order.installments || 1) > 1 ? ` em ${order.installments}x` : ' à vista'}`
      : `Boleto${(order.installments || 1) > 1 ? ` em ${order.installments}x` : ''}`;

type Tone = 'amber' | 'green' | 'blue' | 'red' | 'gray';
const TONES: Record<Tone, { text: string; dot: string }> = {
  amber: { text: 'text-amber-700', dot: 'bg-amber-500' },
  green: { text: 'text-emerald-700', dot: 'bg-emerald-500' },
  blue: { text: 'text-[#4156b8]', dot: 'bg-[#4156b8]' },
  red: { text: 'text-red-700', dot: 'bg-red-500' },
  gray: { text: 'text-[#4b5563]', dot: 'bg-[#9ca3af]' },
};

const needsPayment = (order: CustomerOrder) =>
  order.status === 'awaiting_payment' && ['pending', 'overdue'].includes(order.payment_status || '') && order.payment_method !== 'card';

/* Frase principal da compra, como "Chega amanhã" no ML */
const headlineFor = (order: CustomerOrder): { title: string; detail: string; tone: Tone } => {
  const pickup = order.delivery_method === 'boutique';
  const store = order.address?.pickupStore?.label;
  switch (order.status) {
    case 'awaiting_payment':
      if (order.payment_status === 'overdue') return { title: 'Pagamento vencido', detail: 'Gere um novo Pix ou boleto para continuar a compra.', tone: 'amber' };
      if (needsPayment(order)) {
        return {
          title: 'Pagamento pendente',
          detail: order.payment_method === 'pix' ? 'Pague com o QR Code do Pix para confirmarmos a compra.' : 'Pague o boleto para confirmarmos a compra.',
          tone: 'amber',
        };
      }
      return { title: 'Pagamento não concluído', detail: 'O pagamento não foi aprovado.', tone: 'gray' };
    case 'payment_confirmed':
      return { title: 'Pagamento aprovado', detail: 'Estamos preparando sua compra.', tone: 'green' };
    case 'processing':
      if (order.checked_at) {
        return { title: 'Conferido e embalado', detail: pickup ? 'Conferimos cada item. Avisamos quando estiver pronta para retirar.' : 'Conferimos cada item. Aguardando a coleta dos Correios.', tone: 'green' };
      }
      return { title: 'Em preparação', detail: pickup ? 'Avisamos quando estiver pronta para retirar.' : 'Avisamos quando sair para entrega.', tone: 'blue' };
    case 'shipped':
      return pickup
        ? { title: 'Pronta para retirada', detail: store ? `Retire na ${store}.` : 'Retire na loja escolhida.', tone: 'green' }
        : { title: 'A caminho', detail: order.tracking_code ? `Rastreio ${order.tracking_code}` : 'Sua compra saiu para entrega.', tone: 'blue' };
    case 'completed':
      return { title: pickup ? 'Retirada' : 'Entregue', detail: order.updated_at ? `Em ${longDate(order.updated_at)}` : 'Compra concluída.', tone: 'green' };
    case 'canceled':
      return {
        title: 'Compra cancelada',
        detail: order.payment_status === 'refunded'
          ? `Estorno feito no ${order.payment_method === 'pix' ? 'Pix' : 'cartão'}.`
          : order.payment_status === 'refund_pending' ? 'Devolução do valor em andamento.' : 'Nada foi cobrado.',
        tone: 'red',
      };
    default:
      return { title: 'Compra registrada', detail: '', tone: 'gray' };
  }
};

const FILTERS: { key: string; label: string; match: (order: CustomerOrder) => boolean }[] = [
  { key: 'todas', label: 'Todas', match: () => true },
  { key: 'pagar', label: 'Aguardando pagamento', match: (order) => order.status === 'awaiting_payment' },
  { key: 'andamento', label: 'Em andamento', match: (order) => ['payment_confirmed', 'processing', 'shipped'].includes(order.status) },
  { key: 'concluidas', label: 'Concluídas', match: (order) => order.status === 'completed' },
  { key: 'canceladas', label: 'Canceladas', match: (order) => order.status === 'canceled' },
];

const buyAgain = (order: CustomerOrder) => window.dispatchEvent(new CustomEvent('oticas:buy-again', {
  detail: order.items.map((line) => ({ productId: line.productId, quantity: line.quantity, options: line.product?.selectedOptions })),
}));

const ItemThumb: React.FC<{ src?: string; size?: string }> = ({ src, size = 'w-16 h-16' }) => (
  <div className={`${size} shrink-0 rounded-xl border border-[#eceef0] bg-[#f7f9fb] flex items-center justify-center overflow-hidden`}>
    {src
      ? <img src={photo(src, 160)} alt="" loading="lazy" className="max-w-full max-h-full object-contain p-1" />
      : <span className="material-symbols-outlined text-[24px] text-[#c6c5d0]">eyeglasses</span>}
  </div>
);

const secondaryBtn = 'flex items-center justify-center gap-1.5 rounded-full border border-[#dfe3ea] bg-white px-4 py-2.5 text-xs font-bold text-[#4156b8] hover:bg-[#f0f2ff] cursor-pointer';
const primaryBtn = 'flex items-center justify-center gap-1.5 rounded-full bg-[#4156b8] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#3344a0] cursor-pointer';

/* ---------- Lista ---------- */

const OrderCard: React.FC<{ order: CustomerOrder; onOpen: () => void }> = ({ order, onOpen }) => {
  const headline = headlineFor(order);
  const tone = TONES[headline.tone];
  const first = order.items[0];
  const extra = order.items.length - 1;
  return (
    <article className="bg-white rounded-2xl border border-[#eceef0] shadow-sm hover:shadow-md transition-shadow">
      <div className="flex flex-col sm:flex-row gap-4 p-4 sm:p-5">
        <button type="button" onClick={onOpen} className="flex flex-1 items-start gap-4 min-w-0 text-left cursor-pointer">
          <ItemThumb src={first?.product?.image} />
          <div className="min-w-0 flex-1">
            <p className={`flex items-center gap-2 text-sm font-bold ${tone.text}`}>
              <span className={`w-2 h-2 rounded-full ${tone.dot}`} />
              {headline.title}
            </p>
            {headline.detail && <p className="text-xs text-[#4b5563] mt-0.5 break-words">{headline.detail}</p>}
            <p className="text-sm text-[#191c1e] mt-2 line-clamp-2 break-words">
              {first?.product?.name || 'Produto'}
              {extra > 0 && <span className="text-[#6b7280]"> e mais {extra} {extra === 1 ? 'produto' : 'produtos'}</span>}
            </p>
            <p className="text-xs text-[#6b7280] mt-0.5">
              {order.items.reduce((sum, line) => sum + line.quantity, 0)} {order.items.length === 1 && first?.quantity === 1 ? 'unidade' : 'unidades'} · {money(order.total)}
            </p>
          </div>
        </button>
        <div className="flex sm:flex-col gap-2 sm:w-44 shrink-0">
          {needsPayment(order) ? (
            <button type="button" onClick={onOpen} className={`${primaryBtn} flex-1 sm:flex-none`}>
              {order.payment_method === 'pix' ? 'Pagar com Pix' : 'Ver boleto'}
            </button>
          ) : (
            <button type="button" onClick={onOpen} className={`${primaryBtn} flex-1 sm:flex-none`}>Ver compra</button>
          )}
          {needsPayment(order)
            ? <button type="button" onClick={onOpen} className={`${secondaryBtn} flex-1 sm:flex-none`}>Ver compra</button>
            : <button type="button" onClick={() => buyAgain(order)} className={`${secondaryBtn} flex-1 sm:flex-none`}>Comprar de novo</button>}
        </div>
      </div>
    </article>
  );
};

/* ---------- Detalhe ---------- */

const PAGE_SIZE = 10;

/* Números das páginas com reticências quando são muitas: 1 … 4 5 6 … 12 */
const pageNumbers = (current: number, total: number): (number | null)[] => {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const pages = new Set([1, total, current - 1, current, current + 1].filter((page) => page >= 1 && page <= total));
  const sorted = [...pages].sort((a, b) => a - b);
  const result: (number | null)[] = [];
  sorted.forEach((page, index) => {
    if (index > 0 && page - sorted[index - 1] > 1) result.push(null);
    result.push(page);
  });
  return result;
};

const Pager: React.FC<{ page: number; total: number; onChange: (page: number) => void }> = ({ page, total, onChange }) => {
  const arrow = 'flex h-9 w-9 items-center justify-center rounded-full border border-[#dfe3ea] bg-white text-[#061748] hover:border-[#4156b8] cursor-pointer disabled:opacity-40 disabled:cursor-default disabled:hover:border-[#dfe3ea]';
  return (
    <nav aria-label="Páginas" className="flex items-center justify-center gap-1.5 pt-2">
      <button type="button" aria-label="Página anterior" disabled={page <= 1} onClick={() => onChange(page - 1)} className={arrow}>
        <span className="material-symbols-outlined text-[20px]">chevron_left</span>
      </button>
      {pageNumbers(page, total).map((item, index) => item === null ? (
        <span key={`gap-${index}`} className="px-1 text-sm text-[#9ca3af]">…</span>
      ) : (
        <button
          key={item}
          type="button"
          aria-current={item === page ? 'page' : undefined}
          onClick={() => onChange(item)}
          className={`h-9 min-w-9 rounded-full px-3 text-sm font-bold cursor-pointer ${
            item === page ? 'bg-[#061748] text-white' : 'bg-white border border-[#dfe3ea] text-[#4b5563] hover:border-[#4156b8]'
          }`}
        >
          {item}
        </button>
      ))}
      <button type="button" aria-label="Próxima página" disabled={page >= total} onClick={() => onChange(page + 1)} className={arrow}>
        <span className="material-symbols-outlined text-[20px]">chevron_right</span>
      </button>
    </nav>
  );
};

const SHIPPING_NAMES: Record<string, string> = { pac: 'PAC', sedex: 'SEDEX', sedex12: 'SEDEX 12', sedex10: 'SEDEX 10' };

interface TrackingEvent { code: string; description: string; detail: string; date: string | null; place: string; destination: string }

/* Andamento da entrega lido dos Correios (atualizado a cada 30 minutos no servidor) */
const TrackingTimeline: React.FC<{ orderId: string }> = ({ orderId }) => {
  const [events, setEvents] = useState<TrackingEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    fetch(`/api/orders/${orderId}/tracking`, { credentials: 'same-origin', headers: orderHeaders(orderId) })
      .then(async (response) => {
        const result = await response.json().catch(() => ({})) as { tracking?: { events: TrackingEvent[]; message?: string | null } | null; error?: string };
        if (!response.ok) throw new Error(result.error || 'Não foi possível consultar o rastreio.');
        if (active) setEvents(result.tracking?.events ?? []);
      })
      .catch((err: unknown) => { if (active) setError(err instanceof Error ? err.message : 'Tente novamente.'); });
    return () => { active = false; };
  }, [orderId]);
  if (error) return <p className="mt-3 text-xs text-[#6b7280]">{error}</p>;
  if (!events) return <p className="mt-3 text-xs text-[#6b7280]">Consultando o rastreio...</p>;
  if (!events.length) return <p className="mt-3 text-xs text-[#6b7280]">Assim que o pedido for postado nos Correios, o andamento da entrega aparece aqui.</p>;
  return (
    <ol className="mt-4 flex flex-col">
      {events.map((event, index) => (
        <li key={`${event.code}-${event.date}-${index}`} className="relative flex gap-3 pb-4 last:pb-0">
          {index < events.length - 1 && <span className="absolute left-[7px] top-4 h-full w-0.5 bg-[#e5e7eb]" />}
          <span className={`relative mt-1 h-4 w-4 shrink-0 rounded-full border-2 ${index === 0 ? 'border-[#4156b8] bg-[#4156b8]' : 'border-[#c6c5d0] bg-white'}`} />
          <div className="min-w-0">
            <p className={`text-sm ${index === 0 ? 'font-bold text-[#061748]' : 'text-[#374151]'}`}>{event.description}</p>
            <p className="text-xs text-[#6b7280]">
              {event.date ? new Date(event.date).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}
              {event.place ? ` · ${event.place}` : ''}
              {event.destination ? ` → ${event.destination}` : ''}
            </p>
            {event.detail && <p className="text-xs text-[#6b7280]">{event.detail}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
};

const Box: React.FC<{ title?: string; children: React.ReactNode; className?: string }> = ({ title, children, className = '' }) => (
  <section className={`bg-white rounded-2xl border border-[#eceef0] shadow-sm p-5 sm:p-6 min-w-0 ${className}`}>
    {title && <h2 className="text-base font-bold text-[#061748] mb-4">{title}</h2>}
    {children}
  </section>
);

export const OrderDetail: React.FC<{
  /* Compra sem cadastro, aberta pelo link: sem o caminho de volta para a lista da conta */
  guest?: boolean;
  order: CustomerOrder;
  reviews: Record<string, MyReview>;
  returnRequest?: CustomerReturn;
  onReviewed: (productId: string, rating: number) => void;
  onReturnCreated: (request: CustomerReturn) => void;
  onBack: () => void;
  onChanged: () => void;
}> = ({ guest = false, order, reviews, returnRequest, onReviewed, onReturnCreated, onBack, onChanged }) => {
  const [reviewing, setReviewing] = useState<string | null>(null);
  const whatsapp = useStoreSettings().store.whatsapp.replace(/\D/g, '');
  const headline = headlineFor(order);
  const tone = TONES[headline.tone];
  const pickup = order.delivery_method === 'boutique';
  const store = order.address?.pickupStore;
  const address = order.address || {};
  const canReview = REVIEWABLE.includes(order.status);
  const subtotal = Number(order.subtotal ?? order.total);
  const discount = Number(order.discount || 0);
  const total = Number(order.total);
  const shippingCost = Number(order.shipping_cost || 0);
  const protectionCost = Number(order.protection_cost || 0);
  const pixDiscount = Math.max(0, Math.round((subtotal - discount + shippingCost + protectionCost - total) * 100) / 100);
  const shippingName = SHIPPING_NAMES[order.shipping_service || ''] || '';

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" onClick={onBack} className="flex items-center gap-1 font-semibold text-[#4156b8] hover:underline cursor-pointer">
          <span className="material-symbols-outlined text-[18px]">arrow_back</span>
          {guest ? 'Ir para a loja' : 'Minhas compras'}
        </button>
        <span className="text-[#9ca3af]">/</span>
        <span className="text-[#4b5563]">Compra #{shortId(order.id)}</span>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">
        <div className="flex flex-col gap-5 min-w-0">
          <Box>
            <p className="text-xs text-[#6b7280]">Compra feita em {longDate(order.created_at)} · #{shortId(order.id)}</p>
            <h1 className={`mt-1 text-2xl font-black tracking-tight ${tone.text}`}>{headline.title}</h1>
            {headline.detail && <p className="text-sm text-[#4b5563] mt-1 break-words">{headline.detail}</p>}
            <div className="mt-5">
              <OrderTimeline order={order} />
            </div>
            {order.status !== 'canceled' && ['pending', 'partially_paid', 'overdue'].includes(order.payment_status || '') && (
              <div className="mt-5">
                <PendingPayment order={order} defaultOpen />
              </div>
            )}
            {!pickup && order.tracking_code && (
              <div className="mt-6 rounded-2xl border border-[#e3e8f7] bg-[#f7f9ff] p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-[#061748]">
                    <span className="material-symbols-outlined text-[20px] text-[#4156b8]">local_shipping</span>
                    Rastreamento da entrega
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <strong className="font-mono text-[#061748]">{order.tracking_code}</strong>
                    <button type="button" onClick={() => void navigator.clipboard?.writeText(order.tracking_code || '')} className="font-bold text-[#4156b8] hover:underline cursor-pointer">
                      Copiar
                    </button>
                  </div>
                </div>
                {order.status === 'canceled' ? (
                  <div className="mt-4 flex items-start gap-3">
                    <span className="relative mt-1 h-4 w-4 shrink-0 rounded-full border-2 border-[#9ca3af] bg-[#9ca3af]" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#374151]">Entrega cancelada</p>
                      <p className="text-xs text-[#6b7280]">A compra foi cancelada, então este pedido não será enviado. O envio nos Correios também foi cancelado.</p>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="mt-1 text-xs text-[#6b7280]">Acompanhe aqui cada etapa da entrega, atualizada direto dos Correios.</p>
                    <TrackingTimeline orderId={order.id} />
                  </>
                )}
              </div>
            )}
            {returnRequest && (
              <div className="mt-5">
                <ReturnStatus request={returnRequest} />
              </div>
            )}
          </Box>

          <Box title={order.items.length === 1 ? 'Produto' : `Produtos (${order.items.length})`}>
            <ul className="flex flex-col divide-y divide-[#f2f4f6]">
              {order.items.map((line) => {
                const key = `${order.id}:${line.productId}`;
                const review = reviews[line.productId];
                const options = line.product?.selectedOptions || {};
                const variant = [options.color, options.size && options.size !== 'N/A' ? `Calibre ${options.size}` : ''].filter(Boolean).join(' · ');
                return (
                  <li key={key} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex items-start gap-4 min-w-0">
                      <ItemThumb src={line.product?.image} size="w-20 h-20" />
                      <div className="flex-1 min-w-0">
                        <a href={`/produto/${encodeURIComponent(line.productId)}`} className="text-sm font-bold text-[#061748] hover:underline break-words">
                          {line.product?.name || line.productId}
                        </a>
                        {variant && <p className="text-xs text-[#6b7280] mt-0.5">{variant}</p>}
                        <p className="text-xs text-[#4b5563] mt-1">{line.quantity} {line.quantity === 1 ? 'unidade' : 'unidades'} · {money(line.unitPrice)}</p>
                        {canReview && line.productId !== 'accessory-zeiss-lens-care' && (
                          <div className="mt-2">
                            {review ? (
                              <span className="flex items-center gap-2">
                                <ReviewStars value={review.rating} size={14} />
                                <span className="text-[11px] text-[#6b7280]">
                                  {review.status === 'approved' ? 'Avaliação publicada' : review.status === 'rejected' ? 'Avaliação não publicada' : 'Avaliação em revisão'}
                                </span>
                              </span>
                            ) : reviewing !== key && (
                              <button type="button" onClick={() => setReviewing(key)} className="flex items-center gap-1 text-xs font-bold text-[#4156b8] hover:underline cursor-pointer">
                                <span className="material-symbols-outlined text-[16px]">star</span>
                                Avaliar produto
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    {reviewing === key && (
                      <ReviewForm
                        orderId={order.id}
                        productId={line.productId}
                        onCancel={() => setReviewing(null)}
                        onDone={(rating) => {
                          setReviewing(null);
                          onReviewed(line.productId, rating);
                        }}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </Box>
        </div>

        <div className="flex flex-col gap-5 min-w-0 lg:sticky lg:top-28">
          <Box title="Detalhe do pagamento">
            <dl className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-[#4b5563]">Produtos</dt><dd className="text-[#191c1e]">{money(subtotal)}</dd></div>
              {discount > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-[#4b5563]">Desconto{order.coupon_code ? ` (${order.coupon_code})` : ''}</dt>
                  <dd className="text-emerald-700">- {money(discount)}</dd>
                </div>
              )}
              {pixDiscount > 0 && (
                <div className="flex justify-between gap-3"><dt className="text-[#4b5563]">Desconto no Pix</dt><dd className="text-emerald-700">- {money(pixDiscount)}</dd></div>
              )}
              {!pickup && (shippingName || shippingCost > 0) && (
                <div className="flex justify-between gap-3">
                  <dt className="text-[#4b5563]">Frete{shippingName ? ` ${shippingName}` : ''}</dt>
                  <dd className={shippingCost > 0 ? 'text-[#191c1e]' : 'text-emerald-700'}>{shippingCost > 0 ? money(shippingCost) : 'Grátis'}</dd>
                </div>
              )}
              {protectionCost > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-[#4b5563]">Proteção contra quebra{order.protection_months ? ` (${order.protection_months} meses)` : ''}</dt>
                  <dd className="text-[#191c1e]">{money(protectionCost)}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3 border-t border-[#eceef0] pt-3 mt-1 text-base font-bold">
                <dt className="text-[#061748]">Total</dt><dd className="text-[#061748]">{money(total)}</dd>
              </div>
            </dl>
            <p className="mt-3 flex items-center gap-2 text-xs text-[#4b5563]">
              <span className="material-symbols-outlined text-[18px] text-[#4156b8]">
                {order.payment_method === 'pix' ? 'qr_code_2' : order.payment_method === 'card' ? 'credit_card' : 'barcode'}
              </span>
              {methodName(order)}
              {order.payment_status === 'paid' && <span className="font-bold text-emerald-700">· Pago</span>}
            </p>
          </Box>

          <Box title={pickup ? 'Retirada na loja' : 'Endereço de entrega'}>
            {pickup ? (
              <div className="text-sm">
                <p className="font-bold text-[#061748] break-words">{store?.label || 'Loja escolhida'}</p>
                {store?.address && <p className="text-[#4b5563] mt-0.5 break-words">{store.address}</p>}
                <p className="text-xs text-[#6b7280] mt-2">Leve um documento com foto para retirar.</p>
              </div>
            ) : (
              <div className="text-sm text-[#4b5563] break-words">
                <p className="text-[#191c1e]">{address.street}, {address.number}{address.complement ? ` - ${address.complement}` : ''}</p>
                <p>{address.neighborhood}{address.neighborhood ? ' · ' : ''}{address.city}/{address.state}</p>
                {address.cep && <p>CEP {address.cep}</p>}
              </div>
            )}
          </Box>

          <Box>
            {/* Ações uma abaixo da outra, largura total e texto numa linha só */}
            <div className="flex flex-col gap-2.5 [&>*]:w-full [&>*]:whitespace-nowrap">
              <button type="button" onClick={() => buyAgain(order)} className={primaryBtn}>
                <span className="material-symbols-outlined text-[16px]">replay</span>
                Comprar de novo
              </button>
              {whatsapp && (
                <a
                  href={`https://wa.me/${whatsapp.length <= 11 ? `55${whatsapp}` : whatsapp}?text=${encodeURIComponent(`Olá! Preciso de ajuda com a compra #${shortId(order.id)}.`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className={secondaryBtn}
                >
                  <span className="material-symbols-outlined text-[16px]">support_agent</span>
                  Preciso de ajuda
                </a>
              )}
              <a href={`/comprovante/${order.id}`} target="_blank" rel="noreferrer" className={secondaryBtn}>
                <span className="material-symbols-outlined text-[16px]">receipt_long</span>
                Comprovante
              </a>
              <ReturnRequestButton order={order} current={returnRequest} onCreated={onReturnCreated} />
              <CancelOrder order={order} onCanceled={onChanged} />
            </div>
          </Box>
        </div>
      </div>
    </div>
  );
};

/* ---------- Página ---------- */

export const OrdersPage: React.FC = () => {
  const navigate = useNavigate();
  const params = useSearchParams();
  const selectedId = params.get('pedido');
  const [orders, setOrders] = useState<CustomerOrder[] | null>(null);
  const [reviews, setReviews] = useState<Record<string, MyReview>>({});
  const [returns, setReturns] = useState<Record<string, CustomerReturn>>({});
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('todas');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    try {
      const [ordersResponse, reviewsResponse, returnsResponse] = await Promise.all([
        fetch('/api/orders', { credentials: 'same-origin' }),
        fetch('/api/reviews/mine', { credentials: 'same-origin' }),
        fetch('/api/returns/mine', { credentials: 'same-origin' }),
      ]);
      if (!ordersResponse.ok) throw new Error('Não foi possível carregar suas compras.');
      const ordersResult = await ordersResponse.json() as { orders: CustomerOrder[] };
      const reviewsResult = reviewsResponse.ok ? await reviewsResponse.json() as { reviews: MyReview[] } : { reviews: [] };
      setOrders(ordersResult.orders);
      setReviews(Object.fromEntries(reviewsResult.reviews.map((review) => [review.productId, review])));
      const returnsResult = returnsResponse.ok ? await returnsResponse.json() as { returns: CustomerReturn[] } : { returns: [] };
      setReturns(Object.fromEntries(returnsResult.returns.map((request) => [request.orderId, request])));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tente novamente.');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [selectedId]);

  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((item) => [item.key, (orders || []).filter(item.match).length])),
    [orders],
  );

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    const active = FILTERS.find((item) => item.key === filter) || FILTERS[0];
    return (orders || []).filter((order) => active.match(order) && (!term
      || order.id.toLowerCase().startsWith(term.replace('#', ''))
      || order.items.some((line) => (line.product?.name || '').toLowerCase().includes(term))));
  }, [orders, filter, search]);

  // Filtro ou busca novos voltam para a primeira página
  useEffect(() => { setPage(1); }, [filter, search]);

  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  // Agrupa por dia (só os pedidos da página atual), como no ML
  const groups = useMemo(() => {
    const map = new Map<string, CustomerOrder[]>();
    for (const order of visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)) {
      const day = longDate(order.created_at);
      map.set(day, [...(map.get(day) || []), order]);
    }
    return [...map.entries()];
  }, [visible, currentPage]);

  const changePage = (next: number) => {
    setPage(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const selected = selectedId ? orders?.find((order) => order.id === selectedId) : null;

  return (
    <div className="bg-[#f5f6f8] min-h-[70vh]">
      <div className="max-w-[1100px] mx-auto px-4 sm:px-8 py-6 sm:py-10">
        {error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : !orders ? (
          <div className="flex flex-col gap-3">
            {[0, 1, 2].map((index) => <div key={index} className="h-28 rounded-2xl bg-white border border-[#eceef0] animate-pulse" />)}
          </div>
        ) : selectedId ? (
          selected ? (
            <OrderDetail
              order={selected}
              reviews={reviews}
              returnRequest={returns[selected.id]}
              onReturnCreated={(request) => setReturns((current) => ({ ...current, [request.orderId]: request }))}
              onReviewed={(productId, rating) => setReviews((current) => ({ ...current, [productId]: { productId, rating, status: 'pending' } }))}
              onBack={() => navigate('/minhas-compras')}
              onChanged={() => void load()}
            />
          ) : (
            <Box>
              <p className="text-sm text-[#4b5563]">Compra não encontrada.</p>
              <button type="button" onClick={() => navigate('/minhas-compras')} className="mt-3 text-sm font-bold text-[#4156b8] hover:underline cursor-pointer">
                Ver minhas compras
              </button>
            </Box>
          )
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[#061748]">Minhas compras</h1>
              <label className="relative sm:w-72">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[20px] text-[#9ca3af]">search</span>
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por produto ou nº da compra"
                  className="w-full rounded-full border border-[#dfe3ea] bg-white py-2.5 pl-10 pr-4 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#4156b8]/30"
                />
              </label>
            </div>

            {orders.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {FILTERS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setFilter(item.key)}
                    className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
                      filter === item.key ? 'bg-[#061748] text-white' : 'bg-white border border-[#dfe3ea] text-[#4b5563] hover:border-[#4156b8]'
                    }`}
                  >
                    {item.label}{counts[item.key] ? ` (${counts[item.key]})` : ''}
                  </button>
                ))}
              </div>
            )}

            {orders.length === 0 ? (
              <Box>
                <div className="flex flex-col items-center text-center py-10">
                  <span className="material-symbols-outlined text-[48px] text-[#c6c5d0]">shopping_bag</span>
                  <p className="mt-3 text-lg font-bold text-[#061748]">Você ainda não fez compras</p>
                  <p className="mt-1 text-sm text-[#6b7280] max-w-xs">Quando comprar, acompanhe aqui o pagamento, a entrega e a retirada.</p>
                  <button type="button" onClick={() => navigate('/todos-os-produtos')} className={`${primaryBtn} mt-6 px-8`}>Ver produtos</button>
                </div>
              </Box>
            ) : groups.length === 0 ? (
              <Box><p className="text-sm text-[#6b7280] text-center py-6">Nenhuma compra encontrada.</p></Box>
            ) : (
              <>
                {groups.map(([day, list]) => (
                  <section key={day} className="flex flex-col gap-3">
                    <h2 className="text-sm font-bold text-[#4b5563] px-1">{day}</h2>
                    {list.map((order) => (
                      <OrderCard key={order.id} order={order} onOpen={() => navigate(`/minhas-compras?pedido=${order.id}`)} />
                    ))}
                  </section>
                ))}
                {totalPages > 1 && <Pager page={currentPage} total={totalPages} onChange={changePage} />}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
