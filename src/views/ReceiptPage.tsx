'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { orderHeaders } from '../lib/guestOrders';

interface ReceiptItem {
  productId: string;
  name: string | null;
  brand: string | null;
  color: string | null;
  quantity: number;
  unitPrice: number;
}

interface Receipt {
  orderId: string;
  status: string;
  paymentStatus: string;
  paymentMethod: 'pix' | 'card' | 'boleto';
  deliveryMethod: string;
  address: { street?: string; number?: string; complement?: string; neighborhood?: string; city?: string; state?: string; cep?: string; pickupStore?: { label?: string; address?: string } } | null;
  couponCode: string | null;
  subtotal: number;
  discount: number;
  shippingCost?: number;
  shippingService?: string | null;
  protectionCost?: number;
  protectionMonths?: number | null;
  total: number;
  installments: number;
  createdAt: string;
  canceledAt: string | null;
  paidAt: string | null;
  items: ReceiptItem[];
  customer: { name: string; email: string; cpf: string };
  store: { name: string; legalName: string; cnpj: string; phone: string; email: string; address: string };
  transaction: {
    paymentId: string;
    transactionNumber: string | null;
    status: string | null;
    confirmedAt: string | null;
    cardBrand: string | null;
    cardLast4: string | null;
    officialReceiptUrl: string | null;
  } | null;
}

const brl = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dateOnly = (value: string) => {
  const [y, m, d] = value.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};
const methodLabel = { pix: 'Pix', card: 'Cartão de crédito', boleto: 'Boleto bancário' } as const;
const PAID = ['paid', 'received', 'confirmed'];

const statusOf = (receipt: Receipt) => {
  if (receipt.canceledAt || receipt.status === 'canceled') return { label: 'Cancelado', tone: 'bg-red-50 text-red-700 ring-red-200', icon: 'cancel' };
  if (receipt.paymentStatus === 'refunded') return { label: 'Estornado', tone: 'bg-amber-50 text-amber-800 ring-amber-200', icon: 'undo' };
  if (PAID.includes(receipt.paymentStatus)) return { label: 'Pagamento aprovado', tone: 'bg-emerald-50 text-emerald-700 ring-emerald-200', icon: 'verified' };
  return { label: 'Aguardando pagamento', tone: 'bg-amber-50 text-amber-800 ring-amber-200', icon: 'schedule' };
};

/* Linha "rótulo ........ valor" do recibo */
const Row: React.FC<{ label: string; value: React.ReactNode; strong?: boolean; mono?: boolean }> = ({ label, value, strong, mono }) => (
  <div className="flex items-baseline gap-2 py-1 text-[13px]">
    <span className={strong ? 'font-bold text-[#061748]' : 'text-[#5b6170]'}>{label}</span>
    <span className="flex-1 translate-y-[-3px] border-b border-dotted border-[#c9ccd4]" />
    <span className={`text-right ${strong ? 'text-base font-black text-[#061748]' : 'font-semibold text-[#191c1e]'} ${mono ? 'font-mono tracking-wide' : ''}`}>{value}</span>
  </div>
);

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="border-t border-dashed border-[#c9ccd4] px-6 py-4 sm:px-8">
    <h2 className="mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[#8a8f9c]">{title}</h2>
    {children}
  </section>
);

/* Comprovante do pedido: recibo para imprimir ou salvar em PDF (em /comprovante/:id) */
export const ReceiptPage: React.FC = () => {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    // Aberto pelo painel (/admin/pedidos): usa a rota do painel, que vê o comprovante de qualquer pedido
    const fromAdmin = new URLSearchParams(window.location.search).get('painel') === '1';
    const url = fromAdmin ? `/api/admin/orders/${encodeURIComponent(id)}/receipt` : `/api/orders/${encodeURIComponent(id)}/receipt`;
    fetch(url, { credentials: 'same-origin', headers: orderHeaders(id) })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (response.status === 401) {
          window.location.href = fromAdmin ? '/admin' : `/login?redirect=${encodeURIComponent(`/comprovante/${id}`)}`;
          return;
        }
        if (!response.ok || !result.receipt) throw new Error(result.error || 'Não foi possível carregar o comprovante.');
        setReceipt(result.receipt);
        document.title = `Comprovante #${String(result.receipt.orderId).slice(0, 8).toUpperCase()} | ${result.receipt.store?.name || 'Óticas Brasil'}`;
      })
      .catch((err: Error) => setError(err.message));
  }, [id]);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#eef0f4] p-6">
        <div className="max-w-sm rounded-2xl bg-white p-8 text-center shadow">
          <span className="material-symbols-outlined text-[40px] text-[#c4c9d4]">receipt_long</span>
          <p className="mt-3 text-sm text-[#45464f]">{error}</p>
          <a href="/minhas-compras" className="mt-5 inline-block rounded-full bg-[#061748] px-6 py-2.5 text-xs font-bold text-white">Ir para Minhas compras</a>
        </div>
      </div>
    );
  }

  if (!receipt) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#eef0f4]">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-[#4156b8] border-t-transparent" />
      </div>
    );
  }

  const status = statusOf(receipt);
  const number = receipt.orderId.slice(0, 8).toUpperCase();
  const paid = PAID.includes(receipt.paymentStatus) && !receipt.canceledAt;
  const tx = receipt.transaction;
  const installmentValue = receipt.installments > 1 ? receipt.total / receipt.installments : 0;
  const itemsCount = receipt.items.reduce((sum, item) => sum + item.quantity, 0);
  const pickup = receipt.deliveryMethod === 'pickup' || !!receipt.address?.pickupStore;
  const addr = receipt.address || {};
  const store = receipt.store;

  return (
    <div className="min-h-screen bg-[#eef0f4] px-3 py-6 sm:py-10 print:bg-white print:p-0">
      {/* Ações (somem na impressão) */}
      <div className="mx-auto mb-4 flex max-w-[520px] flex-wrap items-center justify-between gap-2 print:hidden">
        <a href="/minhas-compras" className="inline-flex items-center gap-1 text-xs font-bold text-[#4156b8] hover:underline">
          <span className="material-symbols-outlined text-[18px]">arrow_back</span>
          Minhas compras
        </a>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#061748] px-5 py-2.5 text-xs font-bold text-white shadow hover:brightness-125 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px]">print</span>
          Imprimir ou salvar PDF
        </button>
      </div>

      <article className="receipt-paper relative mx-auto max-w-[520px] overflow-hidden rounded-t-2xl bg-white shadow-[0_10px_40px_rgba(6,23,72,0.12)] print:max-w-none print:rounded-none print:shadow-none">
        {/* Cabeçalho */}
        <header className="bg-[#061748] px-6 pb-6 pt-7 text-center text-white sm:px-8 print:bg-white print:text-[#061748]">
          <img src="/logos/logo-blue.png" alt={store.name} className="mx-auto h-10 w-auto rounded bg-white px-2 py-1" />
          <p className="mt-3 text-[11px] uppercase tracking-[0.2em] text-white/70 print:text-[#5b6170]">
            {paid ? 'Comprovante de pagamento' : 'Comprovante de pedido'}
          </p>
          <p className="mt-1 text-3xl font-black tracking-tight">{brl(receipt.total)}</p>
          <span className={`mt-3 inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ring-1 ${status.tone}`}>
            <span className="material-symbols-outlined text-[16px]">{status.icon}</span>
            {status.label}
          </span>
        </header>

        <div className="px-6 py-4 sm:px-8">
          <Row label="Pedido" value={`#${number}`} mono />
          <Row label="Data da compra" value={dateTime(receipt.createdAt)} />
          {paid && (receipt.paidAt || tx?.confirmedAt) && (
            <Row label="Pagamento confirmado em" value={receipt.paidAt ? dateTime(receipt.paidAt) : dateOnly(tx!.confirmedAt!)} />
          )}
          {receipt.canceledAt && <Row label="Cancelado em" value={dateTime(receipt.canceledAt)} />}
        </div>

        <Section title="Pagamento">
          <Row label="Forma" value={methodLabel[receipt.paymentMethod] || receipt.paymentMethod} />
          {receipt.paymentMethod === 'card' && (tx?.cardBrand || tx?.cardLast4) && (
            <Row label="Cartão" value={`${tx?.cardBrand ? `${tx.cardBrand} ` : ''}•••• ${tx?.cardLast4 || '----'}`} mono />
          )}
          <Row
            label="Parcelamento"
            value={receipt.installments > 1 ? `${receipt.installments}x de ${brl(installmentValue)} sem juros` : 'À vista'}
          />
          {tx?.transactionNumber && <Row label="Nº da transação" value={tx.transactionNumber} mono />}
          {tx?.paymentId && <Row label="Cód. de autenticação" value={tx.paymentId.replace(/^pay_/, '').toUpperCase()} mono />}
          <Row label="Processado por" value="Asaas Gestão Financeira" />
        </Section>

        <Section title={`Itens (${itemsCount})`}>
          <div className="space-y-2.5">
            {receipt.items.map((item) => (
              <div key={item.productId} className="flex gap-3 text-[13px]">
                <span className="w-7 shrink-0 font-mono font-bold text-[#4156b8]">{item.quantity}x</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-snug text-[#191c1e]">{item.name || item.productId}</p>
                  <p className="text-[11px] text-[#8a8f9c]">
                    Cód. {item.productId}{item.color ? ` · ${item.color}` : ''}{item.quantity > 1 ? ` · ${brl(item.unitPrice)} cada` : ''}
                  </p>
                </div>
                <span className="shrink-0 font-semibold text-[#191c1e]">{brl(item.unitPrice * item.quantity)}</span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Resumo">
          <Row label="Subtotal" value={brl(receipt.subtotal)} />
          {receipt.discount > 0 && (
            <Row label={`Descontos${receipt.couponCode ? ` (cupom ${receipt.couponCode})` : ''}`} value={<span className="text-emerald-700">− {brl(receipt.discount)}</span>} />
          )}
          {(receipt.shippingCost ?? 0) > 0 && (
            <Row label={`Frete${receipt.shippingService ? ` ${({ pac: 'PAC', sedex: 'SEDEX', sedex12: 'SEDEX 12', sedex10: 'SEDEX 10' } as Record<string, string>)[receipt.shippingService] || ''}` : ''}`} value={brl(receipt.shippingCost ?? 0)} />
          )}
          {(receipt.protectionCost ?? 0) > 0 && (
            <Row label={`Proteção contra quebra${receipt.protectionMonths ? ` (${receipt.protectionMonths} meses)` : ''}`} value={brl(receipt.protectionCost ?? 0)} />
          )}
          <div className="mt-1 border-t border-[#e6e8ee] pt-1">
            <Row label="Total" value={brl(receipt.total)} strong />
          </div>
        </Section>

        <Section title="Cliente">
          <p className="text-[13px] font-semibold text-[#191c1e]">{receipt.customer.name}</p>
          <p className="text-[12px] text-[#5b6170]">
            {receipt.customer.cpf && <>CPF {receipt.customer.cpf} · </>}{receipt.customer.email}
          </p>
        </Section>

        <Section title={pickup ? 'Retirada na loja' : 'Entrega'}>
          <p className="text-[12px] leading-relaxed text-[#45464f]">
            {pickup
              ? <>{addr.pickupStore?.label || 'Loja escolhida no pedido'}{addr.pickupStore?.address && <><br />{addr.pickupStore.address}</>}</>
              : <>
                {addr.street}, {addr.number}{addr.complement ? ` - ${addr.complement}` : ''}<br />
                {addr.neighborhood}{addr.neighborhood ? ' · ' : ''}{addr.city}/{addr.state}{addr.cep ? ` · CEP ${addr.cep}` : ''}
              </>}
          </p>
        </Section>

        <footer className="border-t border-dashed border-[#c9ccd4] px-6 py-5 text-center sm:px-8">
          <p className="text-[13px] font-bold text-[#061748]">{store.legalName || store.name}</p>
          {store.cnpj && <p className="text-[11px] text-[#5b6170]">CNPJ {store.cnpj}</p>}
          {store.address && <p className="text-[11px] text-[#5b6170]">{store.address}</p>}
          {(store.phone || store.email) && <p className="text-[11px] text-[#5b6170]">{[store.phone, store.email].filter(Boolean).join(' · ')}</p>}
          <p className="mt-3 text-[10px] leading-relaxed text-[#8a8f9c]">
            Este comprovante não substitui a nota fiscal, enviada separadamente.
            <br />
            Emitido em {dateTime(new Date().toISOString())}
          </p>
          {tx?.officialReceiptUrl && paid && (
            <a href={tx.officialReceiptUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-[11px] font-bold text-[#4156b8] hover:underline print:hidden">
              <span className="material-symbols-outlined text-[14px]">open_in_new</span>
              Ver também o comprovante do processador (Asaas)
            </a>
          )}
        </footer>

        {/* Borda serrilhada de recibo */}
        <div
          aria-hidden="true"
          className="h-3 w-full print:hidden"
          style={{ background: 'radial-gradient(circle at 8px 0, transparent 7px, white 7.5px) 0 0 / 16px 12px repeat-x', transform: 'rotate(180deg)' }}
        />
      </article>
    </div>
  );
};

export default ReceiptPage;
