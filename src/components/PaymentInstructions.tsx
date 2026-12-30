import React, { useEffect, useState } from 'react';
import { orderHeaders } from '../lib/guestOrders';
import { PurchaseFireworks } from './PurchaseFireworks';

export interface PaymentInfo {
  paymentStatus: string;
  paymentMethod: string;
  installments?: number;
  pix?: { image: string; payload: string; expiresAt: string | null };
  boleto?: { line: string; pdfUrl: string | null };
}

interface PaymentInstructionsProps {
  orderId: string;
  initial?: PaymentInfo | null;
  onPaid?: () => void;
}

const PENDING = ['pending', 'partially_paid', 'overdue'];

/* "2026-12-09 23:59:59" (horário de Brasília) -> Date */
const parseAsaasDate = (value: string) => {
  const date = new Date(`${value.trim().replace(' ', 'T')}-03:00`);
  return Number.isNaN(date.getTime()) ? null : date;
};

const countdown = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
};

/* Pagamento dentro do checkout da loja: QR Code do Pix (com confirmação automática) ou linha digitável do boleto */
export const PaymentInstructions: React.FC<PaymentInstructionsProps> = ({ orderId, initial, onPaid }) => {
  const [info, setInfo] = useState<PaymentInfo | null>(initial || null);
  const [copied, setCopied] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  // O pagamento caiu com a pessoa olhando esta tela (reabrir um pedido já pago não solta fogos)
  const [justPaid, setJustPaid] = useState(false);

  // Sem dados iniciais (ex.: "Meus pedidos"), busca o QR Code ou o boleto de novo
  useEffect(() => {
    if (initial) return;
    let cancelled = false;
    fetch(`/api/orders/${orderId}/payment?details=1`, { credentials: 'same-origin', headers: orderHeaders(orderId) })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((result: { payment: PaymentInfo }) => { if (!cancelled) setInfo(result.payment); })
      .catch(() => { if (!cancelled) setLoadFailed(true); });
    return () => { cancelled = true; };
  }, [orderId, initial]);

  // Pix: confere a cada 5 segundos se o pagamento caiu
  const waitingPix = info?.paymentMethod === 'pix' && info.paymentStatus === 'pending';
  useEffect(() => {
    if (!waitingPix) return;
    const timer = window.setInterval(async () => {
      try {
        const response = await fetch(`/api/orders/${orderId}/payment`, { credentials: 'same-origin', headers: orderHeaders(orderId) });
        if (!response.ok) return;
        const result = await response.json() as { payment: PaymentInfo };
        if (!PENDING.includes(result.payment.paymentStatus)) {
          setInfo((current) => (current ? { ...current, paymentStatus: result.payment.paymentStatus } : result.payment));
          if (result.payment.paymentStatus === 'paid') setJustPaid(true);
          onPaid?.();
        }
      } catch {
        // tenta de novo no próximo ciclo
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [waitingPix, orderId, onPaid]);

  // Prazo do QR Code (o Asaas manda no horário de Brasília): relógio de 1 em 1 segundo
  const pixExpiresAt = info?.pix?.expiresAt ? parseAsaasDate(info.pix.expiresAt) : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!pixExpiresAt || info?.paymentStatus === 'paid') return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [pixExpiresAt?.getTime(), info?.paymentStatus]);
  const remainingMs = pixExpiresAt ? pixExpiresAt.getTime() - now : Infinity;
  const pixExpired = (!!pixExpiresAt && remainingMs <= 0) || info?.paymentStatus === 'overdue';
  const [renewing, setRenewing] = useState(false);
  const renewPix = async () => {
    setRenewing(true);
    try {
      const response = await fetch(`/api/orders/${orderId}/payment/renew`, { method: 'POST', credentials: 'same-origin', headers: orderHeaders(orderId) });
      const result = await response.json().catch(() => ({})) as { payment?: PaymentInfo; error?: string };
      if (response.ok && result.payment) setInfo(result.payment);
      else window.alert(result.error || 'Não foi possível gerar um novo Pix agora.');
    } finally {
      setRenewing(false);
    }
  };

  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  };

  if (loadFailed) {
    return <p className="text-xs text-red-700">Não foi possível carregar os dados de pagamento. Tente novamente em instantes.</p>;
  }
  if (!info) {
    return <p className="text-xs text-[#45464f]">Carregando dados de pagamento...</p>;
  }

  if (info.paymentStatus === 'paid') {
    return (
      <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 flex items-center gap-3">
        {justPaid && <PurchaseFireworks text="Pagamento aprovado!" />}
        <span className="material-symbols-outlined text-emerald-700 text-[28px]">verified</span>
        <div className="text-xs leading-5 text-[#45464f] min-w-0">
          <p className="font-bold text-emerald-800 text-sm">
            {info.paymentMethod === 'card' ? 'Pagamento aprovado!' : 'Pagamento confirmado!'}
          </p>
          <p>
            {info.paymentMethod === 'card' && (info.installments || 1) > 1 ? `Cartão em ${info.installments}x. ` : ''}
            Seu pedido já seguiu para a preparação.
          </p>
        </div>
      </div>
    );
  }

  if ((info.pix && pixExpired) || (info.paymentMethod === 'pix' && info.paymentStatus === 'overdue')) {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-start gap-3 flex-1 min-w-0 text-xs text-[#45464f]">
          <span className="material-symbols-outlined text-amber-700">timer_off</span>
          <div>
            <p className="text-sm font-bold text-[#061748]">Este Pix venceu</p>
            <p>Gere um novo QR Code para pagar. O pedido continua reservado.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void renewPix()}
          disabled={renewing}
          className="shrink-0 bg-[#061748] text-white text-xs font-bold px-5 py-2.5 rounded-full hover:brightness-125 cursor-pointer disabled:opacity-60"
        >
          {renewing ? 'Gerando...' : 'Gerar novo Pix'}
        </button>
      </div>
    );
  }

  if (info.pix) {
    return (
      <div className="rounded-2xl border border-[#4156b8]/30 bg-[#f0f2ff] p-4 flex flex-col sm:flex-row items-center gap-4">
        <img
          src={`data:image/png;base64,${info.pix.image}`}
          alt="QR Code do Pix"
          className="w-44 h-44 bg-white rounded-xl p-2 border border-[#e0e3e5] shrink-0"
        />
        <div className="flex flex-col gap-2 min-w-0 w-full text-center sm:text-left">
          <p className="text-sm font-bold text-[#061748]">Pague com Pix</p>
          <p className="text-xs text-[#45464f] leading-relaxed">
            Abra o app do seu banco, escolha Pix e leia o QR Code ou use o código Copia e Cola.
          </p>
          <code className="block text-[10px] text-[#45464f] bg-white border border-[#e0e3e5] rounded-lg px-2 py-1.5 break-all max-h-16 overflow-y-auto">
            {info.pix.payload}
          </code>
          <button
            type="button"
            onClick={() => copy(info.pix!.payload)}
            className="self-center sm:self-start bg-[#061748] text-white text-xs font-bold px-4 py-2 rounded-full hover:brightness-125 cursor-pointer flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[16px]">{copied ? 'check' : 'content_copy'}</span>
            {copied ? 'Código copiado!' : 'Copiar código Pix'}
          </button>
          <p className="flex items-center justify-center sm:justify-start gap-1.5 text-xs font-semibold text-[#4156b8]">
            <span className="w-3 h-3 rounded-full border-2 border-[#4156b8] border-t-transparent animate-spin" />
            Aguardando pagamento: a confirmação aparece aqui automaticamente.
          </p>
          {pixExpiresAt && (
            <p className="flex items-center justify-center sm:justify-start gap-1.5 text-xs text-[#45464f]">
              <span className="material-symbols-outlined text-[16px] text-[#F7915E]">timer</span>
              {remainingMs < 60 * 60 * 1000
                ? <>Expira em <strong className="text-[#061748] tabular-nums">{countdown(remainingMs)}</strong></>
                : <>Válido até <strong className="text-[#061748]">{pixExpiresAt.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</strong></>}
            </p>
          )}
        </div>
      </div>
    );
  }

  if (info.boleto) {
    return (
      <div className="rounded-2xl border border-[#4156b8]/30 bg-[#f0f2ff] p-4 flex flex-col gap-2">
        <p className="text-sm font-bold text-[#061748] flex items-center gap-1.5">
          <span className="material-symbols-outlined text-[20px]">barcode</span>
          {(info.installments || 1) > 1 ? `Boleto da 1ª de ${info.installments} parcelas` : 'Boleto bancário'}
        </p>
        <code className="block text-xs font-semibold text-[#061748] bg-white border border-[#e0e3e5] rounded-lg px-3 py-2 break-all">
          {info.boleto.line}
        </code>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => copy(info.boleto!.line)}
            className="bg-[#061748] text-white text-xs font-bold px-4 py-2 rounded-full hover:brightness-125 cursor-pointer flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[16px]">{copied ? 'check' : 'content_copy'}</span>
            {copied ? 'Linha copiada!' : 'Copiar linha digitável'}
          </button>
          {info.boleto.pdfUrl && (
            <a
              href={info.boleto.pdfUrl}
              target="_blank"
              rel="noreferrer"
              className="bg-white border border-[#c6c5d0] text-[#061748] text-xs font-bold px-4 py-2 rounded-full hover:bg-[#eceef0] flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[16px]">download</span>
              Baixar boleto (PDF)
            </a>
          )}
        </div>
        <p className="text-[11px] text-[#45464f]">
          A compensação leva até 2 dias úteis.{(info.installments || 1) > 1 ? ' As próximas parcelas chegam por e-mail.' : ''}
        </p>
      </div>
    );
  }

  return (
    <p className="text-xs text-[#45464f]">
      Pagamento {info.paymentStatus === 'overdue' ? 'vencido' : 'pendente'}. Fale com a gente pelo WhatsApp para regularizar.
    </p>
  );
};
