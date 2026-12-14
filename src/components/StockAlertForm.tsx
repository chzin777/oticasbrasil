import React, { useState } from 'react';

/* Celular no formato (62) 99999-9999 enquanto digita */
const maskPhone = (value: string) => {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 2) return digits ? `(${digits}` : '';
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
};

/* Produto esgotado: o cliente deixa o WhatsApp e/ou o e-mail e recebe um aviso quando voltar ao estoque */
export const StockAlertForm: React.FC<{ productId: string; defaultEmail?: string }> = ({ productId, defaultEmail = '' }) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(defaultEmail);
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const digits = phone.replace(/\D/g, '');
    if (!digits && !email.trim()) {
      setError('Informe seu WhatsApp ou e-mail.');
      return;
    }
    if (digits && digits.length < 10) {
      setError('Informe o celular com DDD.');
      return;
    }
    setState('sending');
    setError(null);
    try {
      const response = await fetch('/api/store/stock-alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId, name: name.trim(), phone: digits, email: email.trim() }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(result.error || 'Não foi possível registrar o aviso.');
      }
      setState('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tente novamente.');
      setState('idle');
    }
  };

  if (state === 'done') {
    const where = [phone && `no WhatsApp ${phone}`, email.trim() && `em ${email.trim()}`].filter(Boolean).join(' e ');
    return (
      <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
        <span className="material-symbols-outlined text-[18px]">notifications_active</span>
        <span>Pronto! Avisaremos <strong>{where}</strong> assim que este produto chegar.</span>
      </div>
    );
  }

  const input = 'min-w-0 w-full rounded-xl border border-[#e0e3e5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:border-[#061748]';
  return (
    <form onSubmit={submit} className="flex flex-col gap-2 rounded-2xl border border-[#eceef0] bg-[#f7f9fb] p-4">
      <p className="flex items-center gap-2 text-sm font-bold text-[#061748]">
        <span className="material-symbols-outlined text-[18px] text-[#4156b8]">notifications_active</span>
        Esgotado no momento
      </p>
      <p className="text-xs text-[#45464f]">Deixe seu WhatsApp ou e-mail e avisamos assim que chegar.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          type="text"
          autoComplete="given-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Seu nome"
          className={input}
        />
        <input
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          value={phone}
          onChange={(event) => setPhone(maskPhone(event.target.value))}
          placeholder="WhatsApp com DDD"
          className={input}
        />
      </div>
      <div className="flex gap-2">
        <input
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="E-mail (opcional)"
          className={`${input} flex-1`}
        />
        <button
          type="submit"
          disabled={state === 'sending'}
          className="shrink-0 rounded-xl bg-[#061748] px-4 py-2.5 text-xs font-black text-white hover:bg-[#0a2470] disabled:opacity-60 cursor-pointer"
        >
          {state === 'sending' ? 'Enviando...' : 'Avise-me'}
        </button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <p className="text-[10.5px] text-[#767680]">Um aviso único quando o produto voltar. Você pode responder SAIR no WhatsApp a qualquer momento.</p>
    </form>
  );
};
