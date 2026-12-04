import React, { useState } from 'react';

/* Produto esgotado: o cliente deixa o e-mail e recebe um aviso quando voltar ao estoque */
export const StockAlertForm: React.FC<{ productId: string; defaultEmail?: string }> = ({ productId, defaultEmail = '' }) => {
  const [email, setEmail] = useState(defaultEmail);
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setState('sending');
    setError(null);
    try {
      const response = await fetch('/api/store/stock-alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, productId }),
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
    return (
      <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
        <span className="material-symbols-outlined text-[18px]">mark_email_read</span>
        <span>Pronto! Avisaremos em <strong>{email}</strong> assim que este produto chegar.</span>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 rounded-2xl border border-[#eceef0] bg-[#f7f9fb] p-4">
      <p className="flex items-center gap-2 text-sm font-bold text-[#061748]">
        <span className="material-symbols-outlined text-[18px] text-[#4156b8]">notifications_active</span>
        Esgotado no momento
      </p>
      <p className="text-xs text-[#45464f]">Deixe seu e-mail e avisamos quando chegar.</p>
      <div className="flex gap-2">
        <input
          type="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="seu@email.com"
          className="min-w-0 flex-1 rounded-xl border border-[#e0e3e5] bg-white px-3 py-2.5 text-sm focus:outline-none focus:border-[#061748]"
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
    </form>
  );
};
