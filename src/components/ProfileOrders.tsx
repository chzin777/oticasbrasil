import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from '../lib/navigation';
import { useToast } from './ToastContext';
import { ReviewStars } from './ProductReviews';
import { PaymentInstructions } from './PaymentInstructions';
import { useStoreSettings } from '../lib/storeSettings';
import { orderHeaders } from '../lib/guestOrders';
import { photo as resizedPhoto } from '../lib/photo';

export interface OrderLine {
  productId: string;
  product: { name?: string; image?: string; selectedOptions?: Record<string, string> } | null;
  quantity: number;
  unitPrice: string | number;
}

export interface CustomerOrder {
  id: string;
  status: string;
  delivery_method: string;
  payment_method: string;
  total: string | number;
  created_at: string;
  tracking_code: string | null;
  payment_status?: string;
  installments?: number;
  payment_url?: string | null;
  address: {
    pickupStore?: { label?: string; address?: string };
    cep?: string; street?: string; number?: string; complement?: string; neighborhood?: string; city?: string; state?: string;
  } | null;
  subtotal?: string | number;
  discount?: string | number;
  coupon_code?: string | null;
  updated_at?: string;
  canceled_at?: string | null;
  checked_at?: string | null;
  shipping_service?: string | null;
  shipping_cost?: string | number;
  shipping_days?: number | null;
  protection_cost?: string | number;
  protection_months?: number | null;
  free_shipping?: boolean;
  items: OrderLine[];
}

export interface MyReview {
  productId: string;
  rating: number;
  status: 'pending' | 'approved' | 'rejected';
}

const fmt = (v: string | number) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const STATUS_ORDER = ['awaiting_payment', 'payment_confirmed', 'processing', 'shipped', 'completed'];
export const REVIEWABLE = ['shipped', 'completed'];

const stepsFor = (pickup: boolean) => [
  { key: 'awaiting_payment', label: 'Pedido recebido', icon: 'receipt_long' },
  { key: 'payment_confirmed', label: 'Pagamento confirmado', icon: 'payments' },
  { key: 'processing', label: 'Em preparação', icon: 'inventory_2' },
  { key: 'shipped', label: pickup ? 'Pronto para retirada' : 'Enviado', icon: pickup ? 'storefront' : 'local_shipping' },
  { key: 'completed', label: pickup ? 'Retirado' : 'Entregue', icon: 'task_alt' },
];

/* Reduz a foto no navegador para caber no limite do servidor (JPEG até 1200px) */
const compressPhoto = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a foto.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de foto não suportado.'));
      img.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Não foi possível processar a foto.'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });

export const ReviewForm: React.FC<{ orderId: string; productId: string; onDone: (rating: number) => void; onCancel: () => void }> = ({
  orderId,
  productId,
  onDone,
  onCancel,
}) => {
  const toast = useToast();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPhoto(await compressPhoto(file));
    } catch (error) {
      toast.error('Foto inválida', error instanceof Error ? error.message : 'Tente outra foto.');
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!rating) {
      toast.error('Escolha as estrelas', 'Toque de 1 a 5 estrelas para avaliar.');
      return;
    }
    setSending(true);
    try {
      const response = await fetch('/api/reviews', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...orderHeaders(orderId) },
        body: JSON.stringify({ orderId, productId, rating, comment, photo }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(result.error || 'Não foi possível enviar sua avaliação.');
      }
      toast.success('Avaliação enviada', 'Obrigado! Ela aparece na loja depois de revisada.');
      onDone(rating);
    } catch (error) {
      toast.error('Erro ao avaliar', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-3 flex flex-col gap-3 rounded-xl border border-[#eceef0] bg-[#f9fafb] p-4">
      <div className="flex items-center gap-1" role="radiogroup" aria-label="Nota">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={rating === star}
            aria-label={`${star} ${star === 1 ? 'estrela' : 'estrelas'}`}
            onClick={() => setRating(star)}
            className="cursor-pointer"
          >
            <span
              className={`material-symbols-outlined text-[28px] ${rating >= star ? 'text-amber-500' : 'text-[#d1d5db]'}`}
              style={{ fontVariationSettings: `'FILL' ${rating >= star ? 1 : 0}` }}
            >
              star
            </span>
          </button>
        ))}
      </div>
      <textarea
        value={comment}
        onChange={(event) => setComment(event.target.value)}
        maxLength={1500}
        rows={3}
        placeholder="Conte como ficou: conforto, acabamento, se ficou bem no rosto..."
        className="w-full rounded-xl border border-[#e5e7eb] bg-white px-3 py-2.5 text-sm focus:outline-none focus:border-[#061748]"
      />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5 text-xs font-bold text-[#4156b8] cursor-pointer">
          <span className="material-symbols-outlined text-[18px]">add_a_photo</span>
          {photo ? 'Trocar foto' : 'Adicionar foto (opcional)'}
          <input type="file" accept="image/*" className="hidden" onChange={(event) => void pickPhoto(event.target.files?.[0])} />
        </label>
        {photo && (
          <span className="relative">
            <img src={photo} alt="Sua foto" className="w-14 h-14 rounded-lg object-cover" />
            <button
              type="button"
              onClick={() => setPhoto(null)}
              className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-white border border-[#eceef0] flex items-center justify-center cursor-pointer"
              aria-label="Remover foto"
            >
              <span className="material-symbols-outlined text-[14px]">close</span>
            </button>
          </span>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="px-4 py-2 rounded-lg text-xs font-bold text-[#4b5563] hover:bg-[#f3f4f6] cursor-pointer">
          Cancelar
        </button>
        <button
          type="submit"
          disabled={sending}
          className="px-5 py-2 rounded-lg text-xs font-bold bg-[#061748] text-white disabled:opacity-60 cursor-pointer"
        >
          {sending ? 'Enviando...' : 'Enviar avaliação'}
        </button>
      </div>
    </form>
  );
};

/* Pedido ainda não pago: mostra de novo o QR Code do Pix ou o boleto, aqui mesmo na loja */
export const PendingPayment: React.FC<{ order: CustomerOrder; defaultOpen?: boolean }> = ({ order, defaultOpen = false }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-[#f0f2ff] px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-[#4b5563] min-w-0 break-words">
          {order.payment_status === 'overdue'
            ? 'O pagamento venceu.'
            : order.payment_status === 'partially_paid'
              ? `Parcelamento em ${order.installments}x em andamento.`
              : 'Pagamento pendente.'}
        </span>
        {order.payment_method !== 'card' && (
          <button
            type="button"
            onClick={() => setOpen((current) => !current)}
            className="shrink-0 rounded-full bg-[#061748] px-4 py-2 text-xs font-bold text-white hover:brightness-125 cursor-pointer"
          >
            {open ? 'Ocultar' : order.payment_method === 'pix' ? 'Ver QR Code do Pix' : 'Ver boleto'}
          </button>
        )}
      </div>
      {open && <PaymentInstructions orderId={order.id} />}
    </div>
  );
};

const CANCEL_REASONS = [
  'Desisti da compra',
  'Comprei o produto errado',
  'Encontrei um preço melhor',
  'Vou comprar na loja física',
  'Demora no pagamento ou na entrega',
  'Outro motivo',
];

/* Cancelamento pelo cliente: até o pedido entrar em preparação. Cartão e Pix são estornados na hora. */
export const CancelOrder: React.FC<{ order: CustomerOrder; onCanceled: () => void }> = ({ order, onCanceled }) => {
  const toast = useToast();
  const whatsapp = useStoreSettings().store.whatsapp.replace(/\D/g, '');
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(CANCEL_REASONS[0]);
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const paid = ['paid', 'partially_paid'].includes(order.payment_status || '');

  // Cancela até a preparação; depois de enviado / pronto para retirada, só devolução
  if (!['awaiting_payment', 'payment_confirmed', 'processing'].includes(order.status)) {
    if (order.status !== 'shipped' || !whatsapp) return null;
    return (
      <a
        href={`https://wa.me/${whatsapp.length <= 11 ? `55${whatsapp}` : whatsapp}?text=${encodeURIComponent(`Olá! Preciso de ajuda com o pedido #${order.id.slice(0, 8).toUpperCase()}.`)}`}
        target="_blank"
        rel="noreferrer"
        className="flex w-full items-center justify-center gap-1.5 rounded-full border border-[#dfe3ea] bg-white px-4 py-2.5 text-xs font-bold text-[#4b5563] hover:bg-[#f7f9fb] hover:text-[#061748]"
      >
        <span className="material-symbols-outlined text-[16px]">swap_horiz</span>
        Trocar ou devolver
      </a>
    );
  }

  const refundText = !paid
    ? 'Nada foi cobrado: a cobrança em aberto é cancelada junto.'
    : order.payment_method === 'card'
      ? 'O valor é estornado no seu cartão. Dependendo do banco, aparece na fatura em até 2 faturas.'
      : order.payment_method === 'pix'
        ? 'O valor volta para a conta que fez o Pix, normalmente no mesmo dia.'
        : 'Boleto pago: nossa equipe entra em contato para devolver o valor na sua conta.';

  const confirm = async () => {
    setBusy(true);
    try {
      const response = await fetch(`/api/orders/${order.id}/cancel`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...orderHeaders(order.id) },
        body: JSON.stringify({ reason: finalReason }),
      });
      const result = await response.json().catch(() => ({})) as { error?: string; refund?: string | null };
      if (!response.ok) {
        toast.error('Não foi possível cancelar', result.error || 'Tente novamente.');
        return;
      }
      toast.success('Pedido cancelado', result.refund === 'manual'
        ? 'Nossa equipe vai devolver o valor e falar com você.'
        : result.refund ? 'O estorno já foi solicitado.' : 'A cobrança em aberto foi cancelada.');
      setOpen(false);
      onCanceled();
    } finally {
      setBusy(false);
    }
  };

  const icons: Record<string, string> = {
    'Desisti da compra': 'sentiment_dissatisfied',
    'Comprei o produto errado': 'swap_horiz',
    'Encontrei um preço melhor': 'sell',
    'Vou comprar na loja física': 'storefront',
    'Demora no pagamento ou na entrega': 'schedule',
    'Outro motivo': 'more_horiz',
  };
  const finalReason = reason === 'Outro motivo' && detail.trim() ? `Outro motivo: ${detail.trim()}` : reason;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-center gap-1.5 rounded-full border border-red-200 bg-white px-4 py-2.5 text-xs font-bold text-red-600 transition-colors hover:border-red-600 hover:bg-red-600 hover:text-white cursor-pointer"
      >
        <span className="material-symbols-outlined text-[16px]">cancel</span>
        Cancelar pedido
      </button>

      {open && createPortal(
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-[#061748]/40 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => !busy && setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-order-title"
            className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3 px-6 pt-6">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
                <span className="material-symbols-outlined text-[24px]">cancel</span>
              </span>
              <div className="min-w-0 flex-1">
                <h2 id="cancel-order-title" className="text-lg font-bold text-[#061748]">Cancelar pedido #{order.id.slice(0, 8).toUpperCase()}?</h2>
                <p className="mt-0.5 text-xs text-[#6b7280]">Conte o motivo. Isso ajuda a gente a melhorar.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} disabled={busy} aria-label="Fechar" className="flex h-8 w-8 items-center justify-center rounded-full text-[#6b7280] hover:bg-[#f2f4f6] cursor-pointer">
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Motivo do cancelamento">
                {CANCEL_REASONS.map((item) => {
                  const active = reason === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setReason(item)}
                      className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[13px] transition-all cursor-pointer ${active ? 'border-[#4156b8] bg-[#f0f2ff] font-semibold text-[#061748] ring-1 ring-[#4156b8]' : 'border-[#e5e7eb] text-[#45464f] hover:border-[#c7cbe0] hover:bg-[#fafbff]'}`}
                    >
                      <span className={`material-symbols-outlined text-[18px] ${active ? 'text-[#4156b8]' : 'text-[#9ca3af]'}`}>{icons[item] || 'radio_button_unchecked'}</span>
                      <span className="flex-1 leading-snug">{item}</span>
                      {active && <span className="material-symbols-outlined text-[18px] text-[#4156b8]">check_circle</span>}
                    </button>
                  );
                })}
              </div>
              {reason === 'Outro motivo' && (
                <textarea
                  value={detail}
                  onChange={(e) => setDetail(e.target.value.slice(0, 250))}
                  rows={3}
                  placeholder="Conte rapidinho o que aconteceu (opcional)"
                  className="mt-3 w-full resize-none rounded-xl border border-[#e5e7eb] px-3 py-2.5 text-sm text-[#191c1e] placeholder:text-[#9ca3af] focus:border-[#4156b8] focus:outline-none focus:ring-2 focus:ring-[#4156b8]/20"
                />
              )}

              <div className="mt-4 flex gap-2.5 rounded-xl bg-[#f7f9fb] px-3.5 py-3">
                <span className="material-symbols-outlined text-[20px] text-[#4156b8]">{paid ? 'currency_exchange' : 'info'}</span>
                <div>
                  <p className="text-xs font-bold text-[#061748]">{paid ? 'Devolução do valor' : 'Sem cobrança'}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#4b5563]">{refundText}</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-[#eef0f3] px-6 py-4">
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={busy}
                className="rounded-full border border-[#dfe3ea] bg-white px-4 py-3 text-sm font-bold text-[#061748] hover:bg-[#f7f9fb] cursor-pointer disabled:opacity-60"
              >
                Manter pedido
              </button>
              <button
                type="button"
                onClick={() => void confirm()}
                disabled={busy}
                className="flex items-center justify-center gap-1.5 rounded-full bg-red-600 px-4 py-3 text-sm font-bold text-white hover:bg-red-700 cursor-pointer disabled:opacity-60"
              >
                {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />}
                {busy ? 'Cancelando...' : 'Cancelar pedido'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
};

export const OrderTimeline: React.FC<{ order: CustomerOrder }> = ({ order }) => {
  if (order.status === 'canceled') {
    const refund = order.payment_status === 'refunded'
      ? (order.payment_method === 'pix' ? 'Valor devolvido no Pix.' : 'Valor estornado no cartão.')
      : order.payment_status === 'refund_pending'
        ? 'Devolução do valor em andamento: nossa equipe entra em contato.'
        : null;
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex items-center gap-2 text-xs font-bold text-red-700 bg-red-50 px-3 py-2 rounded-lg w-fit">
          <span className="material-symbols-outlined text-[16px]">cancel</span>
          Pedido cancelado
        </p>
        {refund && (
          <p className={`flex items-center gap-2 text-xs font-bold px-3 py-2 rounded-lg w-fit ${
            order.payment_status === 'refunded' ? 'text-emerald-700 bg-emerald-50' : 'text-amber-800 bg-amber-50'
          }`}>
            <span className="material-symbols-outlined text-[16px]">currency_exchange</span>
            {refund}
          </p>
        )}
      </div>
    );
  }
  const steps = stepsFor(order.delivery_method === 'boutique');
  const current = STATUS_ORDER.indexOf(order.status);
  return (
    <ol className="grid grid-cols-5 gap-1">
      {steps.map((step, index) => {
        const done = index <= current;
        return (
          <li key={step.key} className="flex flex-col items-center text-center gap-1 min-w-0">
            <span className="relative flex w-full items-center justify-center">
              {index > 0 && (
                <span className={`absolute right-1/2 top-1/2 h-0.5 w-full -translate-y-1/2 ${index <= current ? 'bg-[#4156b8]' : 'bg-[#e5e7eb]'}`} />
              )}
              <span
                className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center ${
                  done ? 'bg-[#4156b8] text-white' : 'bg-[#f3f4f6] text-[#9ca3af]'
                } ${index === current ? 'ring-4 ring-[#4156b8]/20' : ''}`}
              >
                <span className="material-symbols-outlined text-[16px]">{step.icon}</span>
              </span>
            </span>
            <span className={`text-[10px] leading-tight ${done ? 'font-bold text-[#061748]' : 'text-[#9ca3af]'}`}>{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
};

export const ProfileOrders: React.FC = () => {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<CustomerOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reviews, setReviews] = useState<Record<string, MyReview>>({});
  const [reviewing, setReviewing] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [ordersResponse, reviewsResponse] = await Promise.all([
        fetch('/api/orders', { credentials: 'same-origin' }),
        fetch('/api/reviews/mine', { credentials: 'same-origin' }),
      ]);
      if (!ordersResponse.ok) throw new Error('Não foi possível carregar seus pedidos.');
      const ordersResult = await ordersResponse.json() as { orders: CustomerOrder[] };
      const reviewsResult = reviewsResponse.ok ? await reviewsResponse.json() as { reviews: MyReview[] } : { reviews: [] };
      setOrders(ordersResult.orders);
      setReviews(Object.fromEntries(reviewsResult.reviews.map((review) => [review.productId, review])));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tente novamente.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!orders) return <p className="text-sm text-[#6b7280]">Carregando pedidos...</p>;
  if (!orders.length) {
    return (
      <div className="flex flex-col items-center text-center py-16 px-4">
        <div className="w-20 h-20 rounded-full bg-[#f3f4f6] flex items-center justify-center mb-6">
          <span className="material-symbols-outlined text-[#d1d5db] text-[40px]">receipt_long</span>
        </div>
        <h3 className="text-xl font-bold text-[#061748]">Você ainda não fez pedidos</h3>
        <p className="text-[#6b7280] mt-2 mb-8 max-w-xs">Quando comprar, acompanhe aqui cada etapa até a entrega ou retirada.</p>
        <button
          onClick={() => navigate('/todos-os-produtos')}
          className="px-8 py-3.5 bg-[#061748] text-white rounded-full text-sm font-bold cursor-pointer"
        >
          Ver produtos
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {orders.map((order) => {
        const pickup = order.delivery_method === 'boutique';
        const store = order.address?.pickupStore;
        const canReview = REVIEWABLE.includes(order.status);
        return (
          <article key={order.id} className="rounded-2xl border border-[#eceef0] p-5 sm:p-6 flex flex-col gap-5 min-w-0">
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-[#061748]">Pedido #{order.id.slice(0, 8).toUpperCase()}</p>
                <p className="text-xs text-[#6b7280] mt-0.5">
                  {new Date(order.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}
                  {' · '}{fmt(order.total)}
                </p>
              </div>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#4b5563] min-w-0">
                <span className="material-symbols-outlined text-[16px] text-[#4156b8]">{pickup ? 'storefront' : 'local_shipping'}</span>
                <span className="break-words">{pickup ? `Retirada${store?.label ? ` · ${store.label}` : ''}` : 'Entrega pelos Correios'}</span>
              </span>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('oticas:buy-again', {
                  detail: order.items.map((line) => ({ productId: line.productId, quantity: line.quantity, options: line.product?.selectedOptions })),
                }))}
                className="w-full sm:w-auto flex items-center justify-center gap-1.5 rounded-full border border-[#4156b8] px-4 py-2 text-xs font-bold text-[#4156b8] hover:bg-[#f0f2ff] cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">replay</span>
                Comprar de novo
              </button>
            </header>

            <OrderTimeline order={order} />

            {order.status !== 'canceled' && ['pending', 'partially_paid', 'overdue'].includes(order.payment_status || '') && (
              <PendingPayment order={order} />
            )}

            <CancelOrder order={order} onCanceled={() => void load()} />

            {pickup && store?.address && order.status !== 'canceled' && (
              <p className="text-xs text-[#4b5563] bg-[#f9fafb] rounded-lg px-3 py-2 break-words">
                <strong className="text-[#061748]">Endereço da loja:</strong> {store.address}
              </p>
            )}
            {!pickup && order.tracking_code && (
              <div className="flex flex-wrap items-center gap-2 text-xs bg-[#f0f4ff] rounded-lg px-3 py-2">
                <span className="text-[#4b5563]">Código de rastreio:</span>
                <strong className="font-mono text-[#061748]">{order.tracking_code}</strong>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard?.writeText(order.tracking_code || '')}
                  className="font-bold text-[#4156b8] hover:underline cursor-pointer"
                >
                  Copiar
                </button>
                <a
                  href="https://rastreamento.correios.com.br/app/index.php"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-[#4156b8] hover:underline"
                >
                  Rastrear nos Correios
                </a>
              </div>
            )}

            <ul className="flex flex-col divide-y divide-[#f3f4f6]">
              {order.items.map((line) => {
                const key = `${order.id}:${line.productId}`;
                const review = reviews[line.productId];
                return (
                  <li key={key} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center gap-3 min-w-0">
                      {line.product?.image && (
                        <img src={resizedPhoto(line.product.image, 160)} loading="lazy" alt="" className="w-14 h-14 rounded-xl object-cover bg-[#f3f4f6] shrink-0" />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-[#061748] break-words">{line.product?.name || line.productId}</p>
                        <p className="text-xs text-[#6b7280]">{line.quantity} × {fmt(line.unitPrice)}</p>
                      </div>
                      {canReview && line.productId !== 'accessory-zeiss-lens-care' && (
                        review ? (
                          <span className="shrink-0 flex flex-col items-end gap-0.5">
                            <ReviewStars value={review.rating} size={14} />
                            <span className="text-[10px] text-[#6b7280]">
                              {review.status === 'approved' ? 'Publicada' : review.status === 'rejected' ? 'Não publicada' : 'Em revisão'}
                            </span>
                          </span>
                        ) : reviewing !== key && (
                          <button
                            type="button"
                            onClick={() => setReviewing(key)}
                            className="shrink-0 flex items-center gap-1 px-3 py-2 rounded-full border border-[#061748]/20 text-xs font-bold text-[#061748] hover:bg-[#061748] hover:text-white transition-colors cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[16px]">star</span>
                            Avaliar
                          </button>
                        )
                      )}
                    </div>
                    {reviewing === key && (
                      <ReviewForm
                        orderId={order.id}
                        productId={line.productId}
                        onCancel={() => setReviewing(null)}
                        onDone={(rating) => {
                          setReviewing(null);
                          setReviews((current) => ({ ...current, [line.productId]: { productId: line.productId, rating, status: 'pending' } }));
                        }}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </article>
        );
      })}
    </div>
  );
};
