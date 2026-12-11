import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { adminRequest, errorMessage } from '../../lib/adminApi';

/* Conferência dos pedidos: bipa a etiqueta dos Correios (ou digita o número do pedido) e depois cada produto.
   O leitor de código de barras funciona como teclado: digita o código e aperta Enter. */

interface PackingItem {
  productId: string;
  name: string;
  image: string | null;
  variant: string;
  quantity: number;
  codes: string[];
}

interface PackingOrder {
  id: string;
  status: string;
  name: string;
  pickup: boolean;
  trackingCode: string | null;
  checkedAt: string | null;
  checkedBy: string | null;
  items: PackingItem[];
}

type Tone = 'info' | 'ok' | 'error' | 'done';

const shortId = (id: string) => id.slice(0, 8).toUpperCase();
const normalizeCode = (value: string) => {
  const code = value.trim().toUpperCase().replace(/\s+/g, '');
  return /^\d+$/.test(code) ? code.replace(/^0+(?=\d)/, '') : code;
};

/* Bipes curtos para quem está embalando sem olhar a tela */
const beep = (kind: 'ok' | 'error' | 'done') => {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const notes = kind === 'ok' ? [880] : kind === 'done' ? [660, 880, 1175] : [220, 180];
    notes.forEach((frequency, index) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = kind === 'error' ? 'square' : 'sine';
      oscillator.frequency.value = frequency;
      const start = ctx.currentTime + index * 0.13;
      gain.gain.setValueAtTime(0.18, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.13);
    });
    setTimeout(() => void ctx.close(), 1000);
  } catch {
    /* sem som no navegador: a tela continua mostrando o resultado */
  }
};

const TONES: Record<Tone, string> = {
  info: 'border-[#dfe4ec] bg-white text-[#4a5671]',
  ok: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  error: 'border-red-300 bg-red-50 text-red-800',
  done: 'border-emerald-300 bg-emerald-500 text-white',
};

export const PackingStation: React.FC<{ onClose: () => void; onChanged: () => void }> = ({ onClose, onChanged }) => {
  const [mounted, setMounted] = useState(false);
  const [order, setOrder] = useState<PackingOrder | null>(null);
  const [counts, setCounts] = useState<number[]>([]);
  const [scans, setScans] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: Tone; text: string }>({ tone: 'info', text: 'Bipe a etiqueta dos Correios do pedido ou digite o número do pedido.' });
  const [unknownCode, setUnknownCode] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resetTimer = useRef<number | null>(null);

  useEffect(() => setMounted(true), []);
  useEffect(() => () => { if (resetTimer.current) window.clearTimeout(resetTimer.current); }, []);

  const focusInput = useCallback(() => { window.setTimeout(() => inputRef.current?.focus(), 0); }, []);
  useEffect(() => { if (mounted && !unknownCode) focusInput(); }, [mounted, unknownCode, order, focusInput]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const startOver = useCallback((text = 'Bipe a etiqueta dos Correios do próximo pedido ou digite o número do pedido.') => {
    if (resetTimer.current) window.clearTimeout(resetTimer.current);
    setOrder(null);
    setCounts([]);
    setScans([]);
    setUnknownCode(null);
    setMessage({ tone: 'info', text });
    focusInput();
  }, [focusInput]);

  const lookupOrder = async (code: string) => {
    setBusy(true);
    try {
      const result = await adminRequest<{ order: PackingOrder }>(`/api/admin/packing/lookup?code=${encodeURIComponent(code)}`);
      setOrder(result.order);
      setCounts(result.order.items.map(() => 0));
      setScans([]);
      const total = result.order.items.reduce((sum, item) => sum + item.quantity, 0);
      setMessage({
        tone: 'info',
        text: result.order.checkedAt
          ? `Este pedido já foi conferido${result.order.checkedBy ? ` por ${result.order.checkedBy}` : ''}. Bipe os ${total} ${total === 1 ? 'produto' : 'produtos'} para conferir de novo.`
          : `Pedido de ${result.order.name}. Agora bipe ${total === 1 ? 'o produto' : `os ${total} produtos`}.`,
      });
    } catch (error) {
      beep('error');
      setMessage({ tone: 'error', text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const finish = async (current: PackingOrder, allScans: string[]) => {
    setBusy(true);
    try {
      await adminRequest(`/api/admin/orders/${current.id}/check`, { method: 'POST', body: { scans: allScans } });
      beep('done');
      setMessage({ tone: 'done', text: `Pedido #${shortId(current.id)} conferido! O cliente foi avisado por e-mail.` });
      onChanged();
      resetTimer.current = window.setTimeout(() => startOver(), 3500);
    } catch (error) {
      beep('error');
      setMessage({ tone: 'error', text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const countScan = (current: PackingOrder, index: number, code: string) => {
    const nextCounts = counts.map((count, i) => (i === index ? count + 1 : count));
    const nextScans = [...scans, code];
    setCounts(nextCounts);
    setScans(nextScans);
    const item = current.items[index];
    const left = current.items.reduce((sum, it, i) => sum + it.quantity - nextCounts[i], 0);
    if (left === 0) {
      void finish(current, nextScans);
    } else {
      beep('ok');
      setMessage({ tone: 'ok', text: `${item.name} conferido. Falta${left === 1 ? '' : 'm'} ${left} ${left === 1 ? 'produto' : 'produtos'}.` });
    }
  };

  const handleScan = (raw: string) => {
    const code = normalizeCode(raw);
    if (!code || busy) return;
    if (!order) {
      void lookupOrder(raw.trim());
      return;
    }
    const index = order.items.findIndex((item, i) => counts[i] < item.quantity && item.codes.includes(code));
    if (index >= 0) {
      countScan(order, index, code);
      return;
    }
    const complete = order.items.findIndex((item) => item.codes.includes(code));
    if (complete >= 0) {
      beep('error');
      setMessage({ tone: 'error', text: `${order.items[complete].name} já foi conferido na quantidade do pedido (${order.items[complete].quantity}). Tem produto a mais na caixa.` });
      return;
    }
    if (/^[A-Z]{2}\d{9}[A-Z]{2}$/.test(code)) {
      beep('error');
      setMessage({ tone: 'error', text: 'Isso é uma etiqueta de outro pedido. Termine este pedido ou clique em "Trocar pedido".' });
      return;
    }
    beep('error');
    setUnknownCode(code);
    setMessage({ tone: 'error', text: `Código ${code} não reconhecido neste pedido.` });
  };

  const linkUnknown = async (index: number) => {
    if (!order || !unknownCode) return;
    const item = order.items[index];
    setBusy(true);
    try {
      await adminRequest('/api/admin/packing/barcodes', { method: 'POST', body: { code: unknownCode, productId: item.productId } });
      const updated = { ...order, items: order.items.map((it, i) => (i === index ? { ...it, codes: [...it.codes, unknownCode] } : it)) };
      setOrder(updated);
      const code = unknownCode;
      setUnknownCode(null);
      countScan(updated, index, code);
    } catch (error) {
      setMessage({ tone: 'error', text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  if (!mounted) return null;

  const pendingItems = order ? order.items.map((item, index) => ({ item, index })).filter(({ item, index }) => counts[index] < item.quantity) : [];
  const total = order ? order.items.reduce((sum, item) => sum + item.quantity, 0) : 0;
  const done = counts.reduce((sum, count) => sum + count, 0);

  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col bg-[#f6f7fb]" onClick={() => { if (!unknownCode) focusInput(); }}>
      <header className="flex items-center justify-between gap-3 border-b border-[#e9edf3] bg-white px-6 py-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-xl font-black tracking-tight text-[#0b1736]">
            <span className="material-symbols-outlined text-[24px] text-[#4156b8]">barcode_scanner</span>
            Conferência de pedidos
          </h2>
          <p className="text-xs text-[#8a93a8]">Bipe a etiqueta e depois cada produto. Ao completar, o pedido é marcado como conferido e o cliente recebe o aviso.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#6b7280] hover:bg-[#f2f4f6] cursor-pointer">
          <span className="material-symbols-outlined text-[24px]">close</span>
        </button>
      </header>

      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 overflow-y-auto px-6 py-6">
        <form
          onSubmit={(event) => { event.preventDefault(); const value = input; setInput(''); handleScan(value); }}
          className="flex gap-2"
        >
          <input
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onBlur={() => { if (!unknownCode) focusInput(); }}
            disabled={busy && !order}
            autoComplete="off"
            spellCheck={false}
            placeholder={order ? 'Bipe o código do produto' : 'Bipe a etiqueta ou digite o número do pedido'}
            className="min-w-0 flex-1 rounded-2xl border-2 border-[#4156b8] bg-white px-5 py-4 font-mono text-lg tracking-wider text-[#0b1736] outline-none focus:ring-4 focus:ring-[#4156b8]/20"
          />
          <button type="submit" className="rounded-2xl bg-[#4156b8] px-5 text-sm font-bold text-white hover:bg-[#3344a0] cursor-pointer">OK</button>
        </form>

        <div className={`rounded-2xl border px-5 py-4 text-base font-bold ${TONES[message.tone]}`} role="status" aria-live="assertive">
          {message.text}
        </div>

        {unknownCode && order && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5">
            <p className="text-sm font-bold text-amber-900">Qual produto tem o código {unknownCode}?</p>
            <p className="mt-1 text-xs text-amber-800">Só escolha se tiver certeza: o código fica vinculado ao produto e passa a ser reconhecido nas próximas conferências.</p>
            <div className="mt-3 flex flex-col gap-2">
              {pendingItems.map(({ item, index }) => (
                <button
                  key={`${item.productId}-${index}`}
                  type="button"
                  disabled={busy}
                  onClick={() => void linkUnknown(index)}
                  className="flex items-center gap-3 rounded-xl border border-amber-200 bg-white px-3 py-2 text-left text-sm font-semibold text-[#0b1736] hover:border-[#4156b8] disabled:opacity-60 cursor-pointer"
                >
                  {item.image ? <img src={item.image} alt="" className="h-10 w-10 rounded-lg object-contain" /> : <span className="material-symbols-outlined text-[22px] text-[#c3c9d6]">eyeglasses</span>}
                  <span className="min-w-0 flex-1 break-words">{item.name}{item.variant ? <span className="block text-xs font-normal text-[#8a93a8]">{item.variant}</span> : null}</span>
                  <span className="text-xs font-bold text-[#4156b8]">É este</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => { setUnknownCode(null); setMessage({ tone: 'error', text: 'Produto errado: não pertence a este pedido. Tire da caixa e bipe o produto certo.' }); }}
                className="rounded-xl border border-red-200 bg-white px-3 py-2 text-sm font-bold text-red-700 hover:bg-red-50 cursor-pointer"
              >
                Não é nenhum destes (produto errado)
              </button>
            </div>
          </div>
        )}

        {order && (
          <section className="rounded-2xl border border-[#e9edf3] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-lg font-black text-[#0b1736]">Pedido #{shortId(order.id)}</p>
                <p className="text-xs text-[#8a93a8]">
                  {order.name}{order.trackingCode ? ` · Etiqueta ${order.trackingCode}` : ''}{order.pickup ? ' · Retirada na loja' : ''}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-black tabular-nums text-[#0b1736]">{done}/{total}</span>
                <button type="button" onClick={() => startOver()} className="rounded-xl border border-[#dfe4ec] px-3 py-2 text-xs font-bold text-[#4a5671] hover:border-[#4156b8] hover:text-[#4156b8] cursor-pointer">
                  Trocar pedido
                </button>
              </div>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#eef1f6]">
              <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
            </div>
            <ul className="mt-4 divide-y divide-[#f1f3f8]">
              {order.items.map((item, index) => {
                const ok = counts[index] >= item.quantity;
                return (
                  <li key={`${item.productId}-${index}`} className="flex items-center gap-3 py-3">
                    <span className={`flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border ${ok ? 'border-emerald-300 bg-emerald-50' : 'border-[#eef1f6] bg-[#f8f9fc]'}`}>
                      {item.image ? <img src={item.image} alt="" className="max-h-full max-w-full object-contain p-1" /> : <span className="material-symbols-outlined text-[22px] text-[#c3c9d6]">eyeglasses</span>}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#0b1736] break-words">{item.name}</p>
                      <p className="text-xs text-[#8a93a8]">{[item.variant, `Código ${item.productId}`].filter(Boolean).join(' · ')}</p>
                    </div>
                    <span className={`flex items-center gap-1 text-sm font-black tabular-nums ${ok ? 'text-emerald-600' : 'text-[#8a93a8]'}`}>
                      <span className="material-symbols-outlined text-[22px]">{ok ? 'check_circle' : 'radio_button_unchecked'}</span>
                      {counts[index]}/{item.quantity}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </div>,
    document.body,
  );
};
