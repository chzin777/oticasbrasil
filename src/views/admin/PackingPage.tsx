import React, { useCallback, useEffect, useRef, useState } from 'react';
import { adminRequest, errorMessage, PACKING_OPEN_EVENT, PACKING_OPEN_KEY } from '../../lib/adminApi';

/* Página de Conferência: 1) escolher o pedido (lista ou bipando a etiqueta/número), 2) conferir cada produto
   (leitor de código de barras ou botão "Conferi" olhando a foto), 3) imprimir e colar a etiqueta e marcar o envio.
   O leitor funciona como teclado: digita o código e aperta Enter. */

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

interface QueueOrder {
  id: string;
  name: string;
  createdAt: string;
  pickup: boolean;
  pickupStore: string | null;
  city: string | null;
  shippingService: string | null;
  trackingCode: string | null;
  hasLabel: boolean;
  labelError: string | null;
  checkedAt: string | null;
  checkedBy: string | null;
  items: { name: string; image: string | null; quantity: number }[];
}

type Tone = 'info' | 'ok' | 'error' | 'done';
type Step = 1 | 2 | 3;

const shortId = (id: string) => id.slice(0, 8).toUpperCase();
const normalizeCode = (value: string) => {
  const code = value.trim().toUpperCase().replace(/\s+/g, '');
  return /^\d+$/.test(code) ? code.replace(/^0+(?=\d)/, '') : code;
};
const SERVICE_NAMES: Record<string, string> = { pac: 'PAC', sedex: 'SEDEX', sedex12: 'SEDEX 12', sedex10: 'SEDEX 10' };
const since = (iso: string) => {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `há ${hours} h` : `há ${Math.round(hours / 24)} dias`;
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

const STEPS: { step: Step; title: string; hint: string; icon: string }[] = [
  { step: 1, title: 'Escolha o pedido', hint: 'Clique na lista ou bipe a etiqueta / número', icon: 'receipt_long' },
  { step: 2, title: 'Confira os produtos', hint: 'Bipe cada produto ou clique em "Conferi"', icon: 'barcode_scanner' },
  { step: 3, title: 'Etiqueta e envio', hint: 'Imprima, cole na caixa e marque o envio', icon: 'local_shipping' },
];

const Thumb: React.FC<{ src: string | null; size?: string; ok?: boolean }> = ({ src, size = 'h-14 w-14', ok }) => (
  <span className={`flex ${size} shrink-0 items-center justify-center overflow-hidden rounded-xl border ${ok ? 'border-emerald-300 bg-emerald-50' : 'border-[#eef1f6] bg-[#f8f9fc]'}`}>
    {src ? <img src={src} alt="" className="max-h-full max-w-full object-contain p-1" /> : <span className="material-symbols-outlined text-[22px] text-[#c3c9d6]">eyeglasses</span>}
  </span>
);

export const PackingPage: React.FC = () => {
  const [step, setStep] = useState<Step>(1);
  const [queue, setQueue] = useState<{ toCheck: QueueOrder[]; ready: QueueOrder[] } | null>(null);
  const [queueError, setQueueError] = useState('');
  const [order, setOrder] = useState<PackingOrder | null>(null);
  const [counts, setCounts] = useState<number[]>([]);
  const [scans, setScans] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: Tone; text: string }>({ tone: 'info', text: 'Escolha um pedido da lista ou bipe a etiqueta / digite o número do pedido.' });
  const [unknownCode, setUnknownCode] = useState<string | null>(null);
  const [finished, setFinished] = useState<QueueOrder | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const focusInput = useCallback(() => { window.setTimeout(() => inputRef.current?.focus(), 0); }, []);

  const loadQueue = useCallback(async () => {
    try {
      const result = await adminRequest<{ toCheck: QueueOrder[]; ready: QueueOrder[] }>('/api/admin/packing/queue');
      setQueue(result);
      setQueueError('');
      return result;
    } catch (error) {
      setQueueError(errorMessage(error));
      return null;
    }
  }, []);

  useEffect(() => { void loadQueue(); }, [loadQueue]);
  // Lista sempre atualizada enquanto ninguém está no meio de uma conferência
  useEffect(() => {
    if (step !== 1) return;
    const timer = window.setInterval(() => void loadQueue(), 30000);
    return () => window.clearInterval(timer);
  }, [step, loadQueue]);
  useEffect(() => { if (step !== 3 && !unknownCode) focusInput(); }, [step, unknownCode, order, focusInput]);

  const backToList = useCallback((text = 'Escolha o próximo pedido da lista ou bipe a etiqueta / digite o número.') => {
    setStep(1);
    setOrder(null);
    setCounts([]);
    setScans([]);
    setUnknownCode(null);
    setFinished(null);
    setMessage({ tone: 'info', text });
    void loadQueue();
    focusInput();
  }, [focusInput, loadQueue]);

  const openOrder = async (code: string) => {
    setBusy(true);
    try {
      const result = await adminRequest<{ order: PackingOrder }>(`/api/admin/packing/lookup?code=${encodeURIComponent(code)}`);
      setOrder(result.order);
      setCounts(result.order.items.map(() => 0));
      setScans([]);
      setUnknownCode(null);
      setStep(2);
      const total = result.order.items.reduce((sum, item) => sum + item.quantity, 0);
      setMessage({
        tone: 'info',
        text: result.order.checkedAt
          ? `Este pedido já foi conferido${result.order.checkedBy ? ` por ${result.order.checkedBy}` : ''}. Confira de novo ${total === 1 ? 'o produto' : `os ${total} produtos`}.`
          : `Pedido de ${result.order.name}. Pegue ${total === 1 ? 'o produto' : `os ${total} produtos`} e bipe um por um (ou clique em "Conferi").`,
      });
    } catch (error) {
      beep('error');
      setMessage({ tone: 'error', text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  /* Pedidos › "Iniciar separação" abre a Conferência já com o pedido escolhido */
  const openOrderRef = useRef(openOrder);
  openOrderRef.current = openOrder;
  useEffect(() => {
    const takePending = () => {
      const id = sessionStorage.getItem(PACKING_OPEN_KEY);
      if (!id) return;
      sessionStorage.removeItem(PACKING_OPEN_KEY);
      void openOrderRef.current(id);
    };
    takePending();
    window.addEventListener(PACKING_OPEN_EVENT, takePending);
    return () => window.removeEventListener(PACKING_OPEN_EVENT, takePending);
  }, []);

  const finish = async (current: PackingOrder, allScans: string[]) => {
    setBusy(true);
    try {
      await adminRequest(`/api/admin/orders/${current.id}/check`, { method: 'POST', body: { scans: allScans } });
      beep('done');
      const fresh = await loadQueue();
      setFinished(fresh?.ready.find((item) => item.id === current.id) ?? null);
      setStep(3);
      setMessage({ tone: 'done', text: `Pedido #${shortId(current.id)} conferido! Agora a etiqueta.` });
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
    if (step === 1 || !order) {
      void openOrder(raw.trim());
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
      setMessage({ tone: 'error', text: 'Isso é uma etiqueta de outro pedido. Termine este pedido ou clique em "Voltar para a lista".' });
      return;
    }
    beep('error');
    setUnknownCode(code);
    setMessage({ tone: 'error', text: `Código ${code} não reconhecido neste pedido.` });
  };

  // Sem leitor: a pessoa olha a foto e confirma; conta como o código do próprio produto
  const confirmByHand = (index: number) => {
    if (!order || busy || counts[index] >= order.items[index].quantity) return;
    countScan(order, index, normalizeCode(order.items[index].productId));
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

  const generateLabel = async (target: QueueOrder) => {
    setBusy(true);
    try {
      await adminRequest(`/api/admin/orders/${target.id}/label`, { method: 'POST' });
      const fresh = await loadQueue();
      const updated = fresh?.ready.find((item) => item.id === target.id) ?? fresh?.toCheck.find((item) => item.id === target.id);
      if (finished?.id === target.id && updated) setFinished(updated);
      setMessage({ tone: 'ok', text: 'Etiqueta gerada. Clique em "Imprimir etiqueta".' });
    } catch (error) {
      setMessage({ tone: 'error', text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const printLabel = (target: QueueOrder) => {
    window.open(`/api/admin/orders/${target.id}/label`, '_blank', 'noopener');
  };

  // Delivery: etiqueta colada e caixa pronta para os Correios; retirada: separado na loja. Avisa o cliente.
  const markShipped = async (target: QueueOrder) => {
    setBusy(true);
    try {
      await adminRequest(`/api/admin/orders/${target.id}`, { method: 'PATCH', body: { status: 'shipped' } });
      beep('done');
      backToList(target.pickup
        ? `Pedido #${shortId(target.id)} pronto para retirada. O cliente foi avisado.`
        : `Pedido #${shortId(target.id)} marcado como enviado. O cliente recebe o rastreio.`);
    } catch (error) {
      setMessage({ tone: 'error', text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const pendingItems = order ? order.items.map((item, index) => ({ item, index })).filter(({ item, index }) => counts[index] < item.quantity) : [];
  const total = order ? order.items.reduce((sum, item) => sum + item.quantity, 0) : 0;
  const done = counts.reduce((sum, count) => sum + count, 0);

  /* Ações de etiqueta e envio (usadas no passo 3 e na lista de conferidos) */
  const shippingActions = (target: QueueOrder, big = false) => {
    const btn = big ? 'px-5 py-3.5 text-sm' : 'px-3 py-2 text-xs';
    return (
      <div className={`flex flex-wrap gap-2 ${big ? 'mt-4' : ''}`}>
        {!target.pickup && (target.hasLabel ? (
          <button type="button" onClick={() => printLabel(target)} className={`inline-flex items-center gap-1.5 rounded-xl bg-[#4156b8] font-bold text-white hover:bg-[#3344a0] cursor-pointer ${btn}`}>
            <span className="material-symbols-outlined text-[18px]">print</span>
            Imprimir etiqueta
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => void generateLabel(target)} className={`inline-flex items-center gap-1.5 rounded-xl bg-[#4156b8] font-bold text-white hover:bg-[#3344a0] disabled:opacity-60 cursor-pointer ${btn}`}>
            <span className="material-symbols-outlined text-[18px]">add_notes</span>
            Gerar etiqueta
          </button>
        ))}
        <button
          type="button"
          disabled={busy || (!target.pickup && !target.hasLabel)}
          onClick={() => void markShipped(target)}
          title={!target.pickup && !target.hasLabel ? 'Gere e cole a etiqueta primeiro' : undefined}
          className={`inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer ${btn}`}
        >
          <span className="material-symbols-outlined text-[18px]">{target.pickup ? 'storefront' : 'local_shipping'}</span>
          {target.pickup ? 'Pronto para retirada (avisar cliente)' : 'Etiqueta colada: marcar como enviado'}
        </button>
      </div>
    );
  };

  const orderLine = (item: QueueOrder) => (
    <p className="text-xs text-[#8a93a8]">
      {item.name} · {since(item.createdAt)} · {item.pickup
        ? `Retirada: ${item.pickupStore || 'loja'}`
        : `${SERVICE_NAMES[item.shippingService || ''] || 'Correios'}${item.city ? ` para ${item.city}` : ''}`}
    </p>
  );

  return (
    <div className="flex w-full flex-col gap-5" onClick={() => { if (step !== 3 && !unknownCode) focusInput(); }}>
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-black tracking-tight text-[#0b1736]">
          <span className="material-symbols-outlined text-[28px] text-[#4156b8]">barcode_scanner</span>
          Conferência
        </h1>
        <p className="mt-1 text-sm text-[#4a5671]">Confira os produtos de cada pedido antes de colar a etiqueta. Funciona com leitor de código de barras ou só clicando.</p>
      </header>

      {/* Passo a passo */}
      <ol className="grid gap-2 sm:grid-cols-3">
        {STEPS.map((item) => {
          const state = item.step < step ? 'done' : item.step === step ? 'now' : 'next';
          return (
            <li key={item.step} className={`flex items-center gap-3 rounded-2xl border p-3 ${state === 'now' ? 'border-[#4156b8] bg-[#eef1fc]' : state === 'done' ? 'border-emerald-200 bg-emerald-50' : 'border-[#e9edf3] bg-white opacity-70'}`}>
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-black ${state === 'now' ? 'bg-[#4156b8] text-white' : state === 'done' ? 'bg-emerald-500 text-white' : 'bg-[#f1f3f8] text-[#8a93a8]'}`}>
                {state === 'done' ? <span className="material-symbols-outlined text-[20px]">check</span> : item.step}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold text-[#0b1736]">{item.title}</span>
                <span className="block text-xs text-[#8a93a8]">{item.hint}</span>
              </span>
            </li>
          );
        })}
      </ol>

      {step !== 3 && (
        <form onSubmit={(event) => { event.preventDefault(); const value = input; setInput(''); handleScan(value); }} className="flex gap-2">
          <input
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            disabled={busy && step === 1}
            autoComplete="off"
            spellCheck={false}
            placeholder={step === 2 ? 'Bipe o código do produto' : 'Bipe a etiqueta ou digite o número do pedido'}
            className="min-w-0 flex-1 rounded-2xl border-2 border-[#4156b8] bg-white px-5 py-4 font-mono text-lg tracking-wider text-[#0b1736] outline-none focus:ring-4 focus:ring-[#4156b8]/20"
          />
          <button type="submit" className="rounded-2xl bg-[#4156b8] px-6 text-sm font-bold text-white hover:bg-[#3344a0] cursor-pointer">OK</button>
        </form>
      )}

      <div className={`rounded-2xl border px-5 py-4 text-base font-bold ${TONES[message.tone]}`} role="status" aria-live="assertive">
        {message.text}
      </div>

      {/* Passo 1: filas */}
      {step === 1 && (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <section className="rounded-2xl border border-[#e9edf3] bg-white p-5">
            <h2 className="flex items-center gap-2 text-base font-black text-[#0b1736]">
              <span className="material-symbols-outlined text-[20px] text-amber-500">pending_actions</span>
              A conferir {queue ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">{queue.toCheck.length}</span> : null}
            </h2>
            <p className="mt-0.5 text-xs text-[#8a93a8]">Pedidos pagos, do mais antigo para o mais novo.</p>
            {queueError && <p className="mt-3 text-sm text-red-700">{queueError}</p>}
            {queue && queue.toCheck.length === 0 && <p className="mt-6 text-center text-sm text-[#8a93a8]">Nenhum pedido esperando conferência.</p>}
            <ul className="mt-3 flex flex-col gap-2">
              {queue?.toCheck.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={(event) => { event.stopPropagation(); void openOrder(item.id); }}
                    className="flex w-full items-center gap-3 rounded-xl border border-[#eef0f4] bg-[#fafbfd] p-3 text-left transition hover:border-[#4156b8] hover:bg-white disabled:opacity-60 cursor-pointer"
                  >
                    <span className="flex -space-x-3">
                      {item.items.slice(0, 3).map((product, index) => <Thumb key={index} src={product.image} size="h-11 w-11" />)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-[#0b1736]">#{shortId(item.id)} · {item.items.reduce((sum, product) => sum + product.quantity, 0)} {item.items.reduce((sum, product) => sum + product.quantity, 0) === 1 ? 'produto' : 'produtos'}</span>
                      {orderLine(item)}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-xl bg-[#4156b8] px-3 py-2 text-xs font-bold text-white">
                      Conferir
                      <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl border border-[#e9edf3] bg-white p-5">
            <h2 className="flex items-center gap-2 text-base font-black text-[#0b1736]">
              <span className="material-symbols-outlined text-[20px] text-emerald-600">inventory</span>
              Conferidos, falta etiqueta / envio {queue ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">{queue.ready.length}</span> : null}
            </h2>
            <p className="mt-0.5 text-xs text-[#8a93a8]">Já conferidos. Imprima a etiqueta, cole na caixa e marque o envio.</p>
            {queue && queue.ready.length === 0 && <p className="mt-6 text-center text-sm text-[#8a93a8]">Nada pendente aqui.</p>}
            <ul className="mt-3 flex flex-col gap-2">
              {queue?.ready.map((item) => (
                <li key={item.id} className="rounded-xl border border-[#eef0f4] bg-[#fafbfd] p-3" onClick={(event) => event.stopPropagation()}>
                  <p className="text-sm font-bold text-[#0b1736]">#{shortId(item.id)}{item.checkedBy ? <span className="font-normal text-[#8a93a8]"> · conferido por {item.checkedBy}</span> : null}</p>
                  {orderLine(item)}
                  {item.labelError && !item.hasLabel && <p className="mt-1 text-xs text-red-700">Etiqueta: {item.labelError}</p>}
                  {shippingActions(item)}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {/* Passo 2: produtos */}
      {step === 2 && order && (
        <>
          {unknownCode && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5" onClick={(event) => event.stopPropagation()}>
              <p className="text-sm font-bold text-amber-900">Qual produto tem o código {unknownCode}?</p>
              <p className="mt-1 text-xs text-amber-800">Só escolha se tiver certeza: o código fica vinculado ao produto e passa a ser reconhecido nas próximas conferências.</p>
              <div className="mt-3 flex flex-col gap-2">
                {pendingItems.map(({ item, index }) => (
                  <button key={`${item.productId}-${index}`} type="button" disabled={busy} onClick={() => void linkUnknown(index)} className="flex items-center gap-3 rounded-xl border border-amber-200 bg-white px-3 py-2 text-left text-sm font-semibold text-[#0b1736] hover:border-[#4156b8] disabled:opacity-60 cursor-pointer">
                    <Thumb src={item.image} size="h-10 w-10" />
                    <span className="min-w-0 flex-1 break-words">{item.name}{item.variant ? <span className="block text-xs font-normal text-[#8a93a8]">{item.variant}</span> : null}</span>
                    <span className="text-xs font-bold text-[#4156b8]">É este</span>
                  </button>
                ))}
                <button type="button" onClick={() => { setUnknownCode(null); setMessage({ tone: 'error', text: 'Produto errado: não pertence a este pedido. Tire da caixa e pegue o produto certo.' }); }} className="rounded-xl border border-red-200 bg-white px-3 py-2 text-sm font-bold text-red-700 hover:bg-red-50 cursor-pointer">
                  Não é nenhum destes (produto errado)
                </button>
              </div>
            </div>
          )}

          <section className="rounded-2xl border border-[#e9edf3] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-lg font-black text-[#0b1736]">Pedido #{shortId(order.id)}</p>
                <p className="text-xs text-[#8a93a8]">{order.name}{order.pickup ? ' · Retirada na loja' : ''}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-lg font-black tabular-nums text-[#0b1736]">{done}/{total}</span>
                <button type="button" onClick={(event) => { event.stopPropagation(); backToList(); }} className="rounded-xl border border-[#dfe4ec] px-3 py-2 text-xs font-bold text-[#4a5671] hover:border-[#4156b8] hover:text-[#4156b8] cursor-pointer">
                  Voltar para a lista
                </button>
              </div>
            </div>
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-[#eef1f6]">
              <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
            </div>
            <ul className="mt-4 flex flex-col gap-3">
              {order.items.map((item, index) => {
                const ok = counts[index] >= item.quantity;
                return (
                  <li key={`${item.productId}-${index}`} className={`flex flex-wrap items-center gap-4 rounded-2xl border p-3 sm:flex-nowrap ${ok ? 'border-emerald-200 bg-emerald-50/60' : 'border-[#eef0f4]'}`}>
                    <Thumb src={item.image} size="h-24 w-24" ok={ok} />
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-bold text-[#0b1736] break-words">{item.name}</p>
                      <p className="text-xs text-[#8a93a8]">{[item.variant, `Código ${item.productId}`].filter(Boolean).join(' · ')}</p>
                      <p className={`mt-1 flex items-center gap-1 text-sm font-black tabular-nums ${ok ? 'text-emerald-600' : 'text-[#8a93a8]'}`}>
                        <span className="material-symbols-outlined text-[20px]">{ok ? 'check_circle' : 'radio_button_unchecked'}</span>
                        {counts[index]} de {item.quantity} conferido{item.quantity > 1 ? 's' : ''}
                      </p>
                    </div>
                    {!ok && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={(event) => { event.stopPropagation(); confirmByHand(index); }}
                        className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#4156b8] px-4 py-2.5 text-sm font-bold text-[#4156b8] hover:bg-[#eef1fc] disabled:opacity-60 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]">touch_app</span>
                        Conferi este (sem leitor)
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}

      {/* Passo 3: etiqueta e envio */}
      {step === 3 && (
        <section className="rounded-2xl border border-[#e9edf3] bg-white p-6">
          {finished ? (
            <>
              <p className="text-lg font-black text-[#0b1736]">Pedido #{shortId(finished.id)}</p>
              {orderLine(finished)}
              {finished.pickup ? (
                <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm text-[#24324b]">
                  <li>Embale e identifique a caixa com o nome <strong>{finished.name}</strong> e o pedido <strong>#{shortId(finished.id)}</strong>.</li>
                  <li>Separe para retirada em <strong>{finished.pickupStore || 'loja escolhida'}</strong>.</li>
                  <li>Clique no botão verde para avisar o cliente que está pronto.</li>
                </ol>
              ) : (
                <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm text-[#24324b]">
                  <li>{finished.hasLabel ? 'Clique em "Imprimir etiqueta".' : 'Clique em "Gerar etiqueta" e depois em "Imprimir etiqueta".'}</li>
                  <li>Feche a caixa e cole a etiqueta por fora.</li>
                  <li>Clique no botão verde: o cliente recebe o código de rastreio.</li>
                </ol>
              )}
              {finished.labelError && !finished.hasLabel && <p className="mt-3 text-sm text-red-700">Etiqueta: {finished.labelError}</p>}
              {shippingActions(finished, true)}
            </>
          ) : (
            <p className="text-sm text-[#4a5671]">Pedido conferido. Ele está na lista "Conferidos, falta etiqueta / envio".</p>
          )}
          <button type="button" onClick={() => backToList()} className="mt-5 inline-flex items-center gap-1.5 rounded-xl border border-[#dfe4ec] px-4 py-2.5 text-sm font-bold text-[#4a5671] hover:border-[#4156b8] hover:text-[#4156b8] cursor-pointer">
            <span className="material-symbols-outlined text-[18px]">arrow_back</span>
            Fazer a etiqueta depois e conferir o próximo
          </button>
        </section>
      )}
    </div>
  );
};
