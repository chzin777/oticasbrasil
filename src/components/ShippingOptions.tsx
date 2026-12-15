import React, { useEffect, useState } from 'react';
import { cepDigits, formatCep } from '../lib/cep';
import { deliveryDateLabel } from '../lib/deliveryDate';

/* Frete dos Correios calculado no servidor (preço e prazo do contrato, já com a regra de frete grátis) */

export interface ShippingOption {
  service: string;
  name: string;
  price: number;
  days: number;
  free?: boolean;
  originalPrice?: number;
}

export interface ShippingState {
  /** false = frete ainda não configurado no painel (não é cobrado) */
  configured: boolean;
  option: ShippingOption | null;
}

export const EMPTY_SHIPPING: ShippingState = { configured: false, option: null };

const brl = (value: number) => `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const shippingDaysLabel = (days: number) => `${days} ${days === 1 ? 'dia útil' : 'dias úteis'}`;

export const fetchShippingQuote = async (cep: string, items: { productId: string; quantity: number }[], state?: string) => {
  const response = await fetch('/api/store/shipping/quote', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cep: cepDigits(cep), items, state }),
  });
  const result = await response.json().catch(() => ({})) as { configured?: boolean; options?: ShippingOption[]; error?: string };
  if (!response.ok) throw new Error(result.error || 'Não foi possível calcular o frete.');
  return { configured: result.configured === true, options: Array.isArray(result.options) ? result.options : [] };
};

const OptionPrice: React.FC<{ option: ShippingOption }> = ({ option }) => (
  option.free
    ? (
      <span className="flex flex-col items-end leading-tight">
        {option.originalPrice ? <span className="text-[10px] text-[#8a8d96] line-through">{brl(option.originalPrice)}</span> : null}
        <span className="text-sm font-black text-emerald-700">Grátis</span>
      </span>
    )
    : <span className="text-sm font-black text-[#061748]">{brl(option.price)}</span>
);

/* Checkout: opções para o endereço escolhido; a primeira (mais barata) já vem marcada */
export const ShippingOptions: React.FC<{
  cep: string;
  state: string;
  items: { id: string; quantity: number }[];
  value: ShippingState;
  onChange: (next: ShippingState) => void;
}> = ({ cep, state, items, value, onChange }) => {
  const [options, setOptions] = useState<ShippingOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const itemsKey = items.map((item) => `${item.id}:${item.quantity}`).join(',');

  useEffect(() => {
    if (cepDigits(cep).length !== 8 || !items.length) return;
    let active = true;
    setLoading(true);
    setError(null);
    fetchShippingQuote(cep, items.map((item) => ({ productId: item.id, quantity: item.quantity })), state)
      .then((result) => {
        if (!active) return;
        setOptions(result.options);
        try { localStorage.setItem('oticas-last-cep', cepDigits(cep)); } catch { /* sem armazenamento */ }
        // Mantém o serviço já escolhido (com o preço novo) ou marca o mais barato
        const kept = result.options.find((option) => option.service === value.option?.service);
        onChange({ configured: result.configured, option: result.configured ? kept || result.options[0] || null : null });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setOptions([]);
        setError(err instanceof Error ? err.message : 'Não foi possível calcular o frete.');
        onChange({ configured: true, option: null });
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cep, state, itemsKey]);

  if (cepDigits(cep).length !== 8) return null;
  if (loading) {
    return (
      <p className="flex items-center gap-2 text-xs font-semibold text-[#4156b8]">
        <span className="material-symbols-outlined animate-spin text-[18px]">progress_activity</span>
        Calculando o frete...
      </p>
    );
  }
  if (error) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
        <span className="material-symbols-outlined text-[18px]">error</span>
        <span>{error}</span>
      </div>
    );
  }
  if (!value.configured || !options.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-bold text-[#061748]">Escolha o frete para CEP {formatCep(cep)}</p>
      {options.map((option) => {
        const selected = value.option?.service === option.service;
        return (
          <label
            key={option.service}
            className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition-all ${
              selected ? 'border-[#4156b8]/50 bg-[#f2f4f6] ring-1 ring-[#4156b8]/20' : 'border-[#eceef0] bg-white hover:bg-[#f7f9fb]'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <input
                type="radio"
                name="shipping-service"
                checked={selected}
                onChange={() => onChange({ configured: true, option })}
                className="h-4 w-4 accent-[#4156b8] cursor-pointer"
              />
              <span className="flex flex-col leading-tight">
                <span className="text-sm font-bold text-[#061748]">{option.name}</span>
                <span className="text-[12px] font-semibold text-[#191c1e]">Chega até {deliveryDateLabel(option.days)}</span>
                <span className="text-[11px] text-[#45464f]">Pagando hoje · {shippingDaysLabel(option.days)} após a confirmação</span>
              </span>
            </span>
            <OptionPrice option={option} />
          </label>
        );
      })}
    </div>
  );
};

/* Página do produto: "Calcular frete e prazo" com o CEP digitado */
export const ProductShippingQuote: React.FC<{ productId: string; onClose?: () => void }> = ({ productId, onClose }) => {
  const [cep, setCep] = useState(() => {
    try { return localStorage.getItem('oticas-last-cep') || ''; } catch { return ''; }
  });
  const [options, setOptions] = useState<ShippingOption[] | null>(null);
  const [configured, setConfigured] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const calculate = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (cepDigits(cep).length !== 8) {
      setError('Digite um CEP com 8 números.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await fetchShippingQuote(cep, [{ productId, quantity: 1 }]);
      setConfigured(result.configured);
      setOptions(result.options);
      try { localStorage.setItem('oticas-last-cep', cepDigits(cep)); } catch { /* sem armazenamento */ }
    } catch (err) {
      setOptions(null);
      setError(err instanceof Error ? err.message : 'Não foi possível calcular o frete.');
    } finally {
      setLoading(false);
    }
  };

  // CEP já informado antes: mostra o prazo direto, sem pedir outro clique
  useEffect(() => {
    if (cepDigits(cep).length === 8) void calculate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId]);

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[#d9e0ed] bg-[#f7f9fb] p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#e8edfa] text-[#4156b8]">
            <span className="material-symbols-outlined text-[21px]">local_shipping</span>
          </span>
          <div>
            <h3 className="text-sm font-bold text-[#061748]">Calcule a entrega</h3>
            <p className="mt-0.5 text-xs leading-relaxed text-[#647084]">Digite seu CEP para consultar preço e prazo.</p>
          </div>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Fechar cálculo de frete" className="flex size-8 shrink-0 items-center justify-center rounded-lg text-[#767680] transition-colors hover:bg-white hover:text-[#061748] cursor-pointer">
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        )}
      </div>
      <form onSubmit={calculate} className="flex flex-col gap-2 sm:flex-row">
        <input
          value={formatCep(cep)}
          onChange={(event) => setCep(cepDigits(event.target.value).slice(0, 8))}
          placeholder="Seu CEP"
          aria-label="CEP de entrega"
          inputMode="numeric"
          autoComplete="postal-code"
          className="h-12 min-w-0 shrink-0 sm:shrink sm:flex-1 rounded-xl border border-[#d9e0ed] bg-white px-4 text-sm text-[#061748] placeholder:text-[#8993a5] focus:outline-none focus:border-[#4156b8] focus:ring-2 focus:ring-[#4156b8]/15"
        />
        <button type="submit" disabled={loading} className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#061748] px-5 text-sm font-bold text-white transition-colors hover:bg-[#0a2470] disabled:cursor-wait disabled:opacity-60 cursor-pointer">
          <span className="material-symbols-outlined text-[18px]">{loading ? 'progress_activity' : 'calculate'}</span>
          {loading ? 'Calculando...' : 'Calcular frete'}
        </button>
      </form>
      <a href="https://buscacepinter.correios.com.br/app/endereco/index.php" target="_blank" rel="noopener noreferrer" className="w-fit text-xs font-semibold text-[#4156b8] hover:underline">
        Não sei meu CEP
      </a>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error}</p>}
      {options && !configured && <p className="rounded-lg bg-white px-3 py-2 text-xs text-[#45464f]">O valor do frete aparece no checkout.</p>}
      {options && configured && (
        <ul className="flex flex-col divide-y divide-[#e4e9f1] overflow-hidden rounded-xl border border-[#e4e9f1] bg-white px-3">
          {options.map((option) => (
            <li key={option.service} className="flex items-center justify-between gap-3 py-2">
              <span className="flex flex-col leading-tight">
                <span className="text-xs font-bold text-[#061748]">{option.name}</span>
                <span className="text-[12px] font-semibold text-[#191c1e]">Chega até {deliveryDateLabel(option.days)}</span>
                <span className="text-[11px] text-[#45464f]">Pagando hoje · {shippingDaysLabel(option.days)} após a confirmação</span>
              </span>
              <OptionPrice option={option} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
