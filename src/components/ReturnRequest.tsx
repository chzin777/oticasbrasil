'use client';

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useToast } from './ToastContext';
import type { CustomerOrder } from './ProfileOrders';
import { orderHeaders } from '../lib/guestOrders';
import { photo } from '../lib/photo';

/* Troca ou devolução pedida pelo cliente em Minhas compras, depois de receber a compra */

export interface CustomerReturn {
  id: string;
  orderId: string;
  kind: 'exchange' | 'refund';
  reason: string;
  details: string | null;
  items: { productId: string; name: string; quantity: number }[];
  status: 'requested' | 'approved' | 'rejected' | 'completed';
  storeNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export const RETURN_WINDOW_DAYS = 30;

const REASONS = [
  'Não serviu ou ficou desconfortável',
  'Chegou com defeito ou danificado',
  'Recebi um produto diferente do pedido',
  'Não gostei do modelo ou da cor',
  'Me arrependi da compra',
  'Outro motivo',
];

const STATUS: Record<CustomerReturn['status'], { label: string; text: string; icon: string; tone: string }> = {
  requested: { label: 'Em análise', text: 'Recebemos seu pedido e respondemos em até 2 dias úteis por e-mail.', icon: 'hourglass_top', tone: 'bg-amber-50 text-amber-800' },
  approved: { label: 'Aprovada', text: 'Siga as instruções da loja abaixo para enviar ou levar o produto.', icon: 'check_circle', tone: 'bg-emerald-50 text-emerald-800' },
  rejected: { label: 'Recusada', text: 'Veja o motivo abaixo. Se precisar, fale com a gente.', icon: 'block', tone: 'bg-red-50 text-red-800' },
  completed: { label: 'Concluída', text: 'Tudo certo com a sua solicitação.', icon: 'task_alt', tone: 'bg-[#f0f4ff] text-[#061748]' },
};

const daysLeft = (order: CustomerOrder) => {
  const since = Date.parse(order.updated_at || order.created_at);
  return RETURN_WINDOW_DAYS - Math.floor((Date.now() - since) / 86400000);
};

/* Situação da troca/devolução no detalhe da compra */
export const ReturnStatus: React.FC<{ request: CustomerReturn }> = ({ request }) => {
  const info = STATUS[request.status];
  return (
    <div className={`rounded-xl px-4 py-3 ${info.tone}`}>
      <p className="flex items-center gap-2 text-sm font-bold">
        <span className="material-symbols-outlined text-[18px]">{info.icon}</span>
        {request.kind === 'exchange' ? 'Troca' : 'Devolução'}: {info.label}
      </p>
      <p className="mt-0.5 text-xs">{info.text}</p>
      <p className="mt-2 text-xs break-words">
        <strong>Motivo:</strong> {request.reason}
        {' · '}
        {request.items.map((item) => `${item.quantity}x ${item.name}`).join(', ')}
      </p>
      {request.storeNote && (
        <p className="mt-2 text-xs break-words"><strong>Mensagem da loja:</strong> {request.storeNote}</p>
      )}
    </div>
  );
};

/* Botão + janela para pedir troca ou devolução */
export const ReturnRequestButton: React.FC<{ order: CustomerOrder; current?: CustomerReturn; onCreated: (request: CustomerReturn) => void }> = ({ order, current, onCreated }) => {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<CustomerReturn['kind']>('exchange');
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState('');
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);

  if (order.status !== 'completed') return null;
  if (current && ['requested', 'approved'].includes(current.status)) return null;
  const left = daysLeft(order);
  if (left <= 0) return null;

  const start = () => {
    setPicked(Object.fromEntries(order.items.length === 1 ? [[order.items[0].productId, order.items[0].quantity]] : []));
    setKind('exchange');
    setReason(REASONS[0]);
    setDetails('');
    setOpen(true);
  };

  const togglePick = (productId: string, quantity: number) => setPicked((value) => {
    const next = { ...value };
    if (next[productId]) delete next[productId];
    else next[productId] = quantity;
    return next;
  });

  const submit = async () => {
    const items = Object.entries(picked).map(([productId, quantity]) => ({ productId, quantity }));
    if (!items.length) {
      toast.error('Escolha o produto', 'Marque qual produto você quer trocar ou devolver.');
      return;
    }
    if (reason === 'Outro motivo' && details.trim().length < 5) {
      toast.error('Conte o motivo', 'Escreva rapidinho o que aconteceu.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(`/api/orders/${order.id}/returns`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...orderHeaders(order.id) },
        body: JSON.stringify({ kind, reason, details, items }),
      });
      const result = await response.json().catch(() => ({})) as { error?: string; return?: CustomerReturn };
      if (!response.ok || !result.return) {
        toast.error('Não foi possível enviar', result.error || 'Tente novamente.');
        return;
      }
      toast.success('Solicitação enviada', 'Respondemos em até 2 dias úteis por e-mail.');
      setOpen(false);
      onCreated(result.return);
    } finally {
      setBusy(false);
    }
  };

  const option = (active: boolean) => `flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[13px] transition-all cursor-pointer ${
    active ? 'border-[#4156b8] bg-[#f0f2ff] font-semibold text-[#061748] ring-1 ring-[#4156b8]' : 'border-[#e5e7eb] text-[#45464f] hover:border-[#c7cbe0] hover:bg-[#fafbff]'
  }`;

  return (
    <>
      <button
        type="button"
        onClick={start}
        className="flex w-full items-center justify-center gap-1.5 rounded-full border border-[#dfe3ea] bg-white px-4 py-2.5 text-xs font-bold text-[#4156b8] hover:bg-[#f0f2ff] cursor-pointer"
      >
        <span className="material-symbols-outlined text-[16px]">swap_horiz</span>
        Trocar ou devolver
      </button>

      {open && createPortal(
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-[#061748]/40 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => !busy && setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="return-order-title"
            className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3 px-6 pt-6">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#f0f2ff] text-[#4156b8]">
                <span className="material-symbols-outlined text-[24px]">swap_horiz</span>
              </span>
              <div className="min-w-0 flex-1">
                <h2 id="return-order-title" className="text-lg font-bold text-[#061748]">Trocar ou devolver</h2>
                <p className="mt-0.5 text-xs text-[#6b7280]">
                  Compra #{order.id.slice(0, 8).toUpperCase()} · você ainda tem {left} {left === 1 ? 'dia' : 'dias'} para pedir.
                </p>
              </div>
              <button type="button" onClick={() => setOpen(false)} disabled={busy} aria-label="Fechar" className="flex h-8 w-8 items-center justify-center rounded-full text-[#6b7280] hover:bg-[#f2f4f6] cursor-pointer">
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-5">
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#4b5563]">O que você prefere?</p>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Troca ou devolução">
                  {([['exchange', 'Trocar', 'sync'], ['refund', 'Devolver e receber o valor', 'currency_exchange']] as const).map(([value, label, icon]) => (
                    <button key={value} type="button" role="radio" aria-checked={kind === value} onClick={() => setKind(value)} className={option(kind === value)}>
                      <span className={`material-symbols-outlined text-[18px] ${kind === value ? 'text-[#4156b8]' : 'text-[#9ca3af]'}`}>{icon}</span>
                      <span className="flex-1 leading-snug">{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#4b5563]">Qual produto?</p>
                <div className="flex flex-col gap-2">
                  {order.items.map((line) => {
                    const active = !!picked[line.productId];
                    return (
                      <button key={line.productId} type="button" role="checkbox" aria-checked={active} onClick={() => togglePick(line.productId, line.quantity)} className={option(active)}>
                        {line.product?.image
                          ? <img src={photo(line.product.image, 160)} loading="lazy" alt="" className="h-10 w-10 shrink-0 rounded-lg border border-[#eceef0] bg-[#f7f9fb] object-contain p-0.5" />
                          : <span className="material-symbols-outlined text-[24px] text-[#c6c5d0]">eyeglasses</span>}
                        <span className="min-w-0 flex-1 break-words leading-snug">{line.product?.name || line.productId}</span>
                        <span className={`material-symbols-outlined text-[20px] ${active ? 'text-[#4156b8]' : 'text-[#c6c5d0]'}`}>
                          {active ? 'check_box' : 'check_box_outline_blank'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#4b5563]">Motivo</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Motivo">
                  {REASONS.map((item) => (
                    <button key={item} type="button" role="radio" aria-checked={reason === item} onClick={() => setReason(item)} className={option(reason === item)}>
                      <span className="flex-1 leading-snug">{item}</span>
                      {reason === item && <span className="material-symbols-outlined text-[18px] text-[#4156b8]">check_circle</span>}
                    </button>
                  ))}
                </div>
                <textarea
                  value={details}
                  onChange={(e) => setDetails(e.target.value.slice(0, 1000))}
                  rows={3}
                  placeholder={reason === 'Outro motivo' ? 'Conte o que aconteceu' : 'Quer contar mais alguma coisa? (opcional)'}
                  className="mt-3 w-full resize-none rounded-xl border border-[#e5e7eb] px-3 py-2.5 text-sm text-[#191c1e] placeholder:text-[#9ca3af] focus:border-[#4156b8] focus:outline-none focus:ring-2 focus:ring-[#4156b8]/20"
                />
              </div>

              <div className="flex gap-2.5 rounded-xl bg-[#f7f9fb] px-3.5 py-3">
                <span className="material-symbols-outlined text-[20px] text-[#4156b8]">info</span>
                <p className="text-xs leading-relaxed text-[#4b5563]">
                  Guarde o produto com a embalagem e os acessórios. Depois da análise, mandamos por e-mail como enviar pelos Correios ou levar a uma de nossas lojas.
                  Lentes feitas sob medida só são trocadas em caso de defeito.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-[#eef0f3] px-6 py-4">
              <button type="button" onClick={() => setOpen(false)} disabled={busy} className="rounded-full border border-[#dfe3ea] bg-white px-4 py-3 text-sm font-bold text-[#061748] hover:bg-[#f7f9fb] cursor-pointer disabled:opacity-60">
                Voltar
              </button>
              <button type="button" onClick={() => void submit()} disabled={busy} className="flex items-center justify-center gap-1.5 rounded-full bg-[#4156b8] px-4 py-3 text-sm font-bold text-white hover:bg-[#3344a0] cursor-pointer disabled:opacity-60">
                {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />}
                {busy ? 'Enviando...' : 'Enviar pedido'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
};
