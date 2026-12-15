import React, { useCallback, useEffect, useState } from 'react';
import { useToast } from '../../components/ToastContext';
import { adminRequest, errorMessage } from '../../lib/adminApi';

type ReturnStatus = 'requested' | 'approved' | 'rejected' | 'completed';

interface AdminReturn {
  id: string;
  orderId: string;
  kind: 'exchange' | 'refund';
  reason: string;
  details: string | null;
  items: { productId: string; name: string; quantity: number }[];
  status: ReturnStatus;
  storeNote: string | null;
  handledBy: string | null;
  createdAt: string;
  updatedAt: string;
  customerName: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  paymentMethod: string;
  orderTotal: number;
}

const FILTERS: { value: ReturnStatus; label: string }[] = [
  { value: 'requested', label: 'Em análise' },
  { value: 'approved', label: 'Aprovadas' },
  { value: 'completed', label: 'Concluídas' },
  { value: 'rejected', label: 'Recusadas' },
];

const PAYMENT: Record<string, string> = { pix: 'Pix', card: 'Cartão', boleto: 'Boleto' };
const money = (value: number) => `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/* Trocas e devoluções pedidas pelos clientes em Minhas compras; o cliente é avisado por e-mail a cada mudança */
export const ReturnsTab: React.FC = () => {
  const toast = useToast();
  const [status, setStatus] = useState<ReturnStatus>('requested');
  const [items, setItems] = useState<AdminReturn[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await adminRequest<{ returns: AdminReturn[]; pendingCount: number }>(`/api/admin/returns?status=${status}`);
      setItems(result.returns);
      setPendingCount(result.pendingCount);
      setNotes(Object.fromEntries(result.returns.map((item) => [item.id, item.storeNote || ''])));
    } catch (error) {
      toast.error('Falha ao carregar as solicitações', errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [status, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const update = async (request: AdminReturn, next: ReturnStatus) => {
    const note = (notes[request.id] || '').trim();
    if (next === 'rejected' && note.length < 3) {
      toast.error('Explique a recusa', 'Escreva a mensagem para o cliente antes de recusar.');
      return;
    }
    setBusy(request.id);
    try {
      await adminRequest(`/api/admin/returns/${request.id}`, { method: 'PATCH', body: { status: next, note } });
      setItems((current) => current.filter((item) => item.id !== request.id));
      if (request.status === 'requested') setPendingCount((count) => Math.max(0, count - 1));
      toast.success(
        next === 'approved' ? 'Solicitação aprovada' : next === 'rejected' ? 'Solicitação recusada' : 'Solicitação concluída',
        'O cliente foi avisado por e-mail.',
      );
    } catch (error) {
      toast.error('Não foi possível salvar', errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const action = (request: AdminReturn, next: ReturnStatus, label: string, tone: 'primary' | 'danger' | 'neutral') => (
    <button
      type="button"
      disabled={busy === request.id}
      onClick={() => void update(request, next)}
      className={`rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-60 ${
        tone === 'primary'
          ? 'bg-[#4156b8] text-white hover:bg-[#3344a0]'
          : tone === 'danger'
            ? 'border border-red-200 text-red-700 hover:bg-red-50'
            : 'border border-[#dfe4ec] text-[#47536a] hover:bg-[#f5f6ff]'
      }`}
    >
      {label}
    </button>
  );

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[#142344]">Trocas e devoluções</h1>
          <p className="mt-1 text-sm text-[#7b8495]">
            Pedidos feitos pelos clientes em Minhas compras, até 30 dias depois de receber. A mensagem da loja vai por e-mail.
          </p>
        </div>
        <div className="flex flex-wrap gap-1 rounded-xl border border-[#dfe4ec] bg-white p-1">
          {FILTERS.map((filter) => (
            <button
              key={filter.value}
              type="button"
              onClick={() => setStatus(filter.value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                status === filter.value ? 'bg-[#4156b8] text-white' : 'text-[#47536a] hover:bg-[#f5f6ff]'
              }`}
            >
              {filter.label}
              {filter.value === 'requested' && pendingCount > 0 && (
                <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] ${status === 'requested' ? 'bg-white/25' : 'bg-[#4156b8] text-white'}`}>
                  {pendingCount}
                </span>
              )}
            </button>
          ))}
        </div>
      </header>

      {loading ? (
        <div className="rounded-2xl border border-[#e7ebf1] bg-white p-8 text-center text-sm text-[#7b8495]">Carregando solicitações...</div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#cfd6e2] bg-white p-10 text-center">
          <span className="material-symbols-outlined text-4xl text-[#a2acbd]">swap_horiz</span>
          <p className="mt-2 font-bold text-[#142344]">Nenhuma solicitação aqui</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((request) => (
            <article key={request.id} className="flex flex-col gap-3 rounded-2xl border border-[#e7ebf1] bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-bold text-[#142344]">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] ${request.kind === 'exchange' ? 'bg-[#eef1ff] text-[#4156b8]' : 'bg-amber-50 text-amber-800'}`}>
                      {request.kind === 'exchange' ? 'Troca' : 'Devolução'}
                    </span>
                    Compra #{request.orderId.slice(0, 8).toUpperCase()}
                  </p>
                  <p className="mt-0.5 text-xs text-[#7b8495] break-words">
                    {request.customerName || 'Cliente'}
                    {request.customerEmail ? ` · ${request.customerEmail}` : ''}
                    {request.customerPhone ? ` · ${request.customerPhone}` : ''}
                    {' · '}{new Date(request.createdAt).toLocaleString('pt-BR')}
                  </p>
                </div>
                <p className="text-xs text-[#7b8495]">{PAYMENT[request.paymentMethod] || request.paymentMethod} · {money(request.orderTotal)}</p>
              </div>
              <ul className="text-sm text-[#142344]">
                {request.items.map((item) => (
                  <li key={item.productId} className="break-words">
                    {item.quantity}x{' '}
                    <a href={`/produto/${encodeURIComponent(item.productId)}`} target="_blank" rel="noreferrer" className="font-semibold hover:underline">{item.name}</a>
                  </li>
                ))}
              </ul>
              <p className="text-sm text-[#142344] break-words"><strong>Motivo:</strong> {request.reason}</p>
              {request.details && <p className="text-sm leading-6 text-[#47536a] break-words">{request.details}</p>}
              <textarea
                rows={2}
                value={notes[request.id] || ''}
                onChange={(e) => setNotes((current) => ({ ...current, [request.id]: e.target.value.slice(0, 1500) }))}
                placeholder="Mensagem para o cliente (ex.: como enviar o produto ou o motivo da recusa)"
                className="w-full rounded-xl border border-[#dfe4ec] bg-[#f8fafc] px-3 py-2 text-sm text-[#142344] focus:outline-none focus:ring-2 focus:ring-[#4156b8]/30"
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                {request.handledBy && (
                  <span className="mr-auto text-[11px] text-[#7b8495]">
                    Por {request.handledBy} em {new Date(request.updatedAt).toLocaleString('pt-BR')}
                  </span>
                )}
                {request.status === 'requested' && (
                  <>
                    {action(request, 'rejected', 'Recusar', 'danger')}
                    {action(request, 'approved', 'Aprovar', 'primary')}
                  </>
                )}
                {request.status === 'approved' && (
                  <>
                    {action(request, 'rejected', 'Recusar', 'danger')}
                    {action(request, 'completed', 'Marcar como concluída', 'primary')}
                  </>
                )}
                {(request.status === 'rejected' || request.status === 'completed') && action(request, 'requested', 'Reabrir', 'neutral')}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
