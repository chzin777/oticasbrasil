import React, { useState } from 'react';

/* "Comprou sem conta?": manda o link da compra para o e-mail usado no pedido */
export const GuestOrderLookup: React.FC<{ title?: string; className?: string }> = ({ title = 'Comprou sem criar conta?', className = '' }) => {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSending(true);
    setError(null);
    try {
      const response = await fetch('/api/orders/lookup', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Não foi possível enviar agora. Tente de novo.');
      setSentTo(email.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar agora. Tente de novo.');
    } finally {
      setSending(false);
    }
  };

  return (
    <section className={`w-full max-w-lg rounded-3xl border border-[#e0e3e5] bg-white p-6 shadow-sm sm:p-8 ${className}`}>
      <h2 className="text-lg font-bold tracking-tight text-[#061748]">{title}</h2>
      {sentTo ? (
        <p role="status" className="mt-2 flex items-start gap-2 text-sm leading-6 text-[#45464f]">
          <span className="material-symbols-outlined text-[20px] text-emerald-600">mark_email_read</span>
          <span className="min-w-0 break-words">
            Se houver compras com o e-mail <strong className="text-[#061748]">{sentTo}</strong>, o link chega em instantes. Confira também a caixa de spam.
          </span>
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm leading-6 text-[#767680]">Informe o e-mail da compra e mandamos o link para você acompanhar, sem senha.</p>
          <form onSubmit={submit} className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              required
              type="email"
              inputMode="email"
              autoComplete="email"
              aria-label="E-mail usado na compra"
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="voce@exemplo.com"
              className="min-w-0 flex-1 rounded-xl border border-[#d7dbe3] bg-[#f8f9fb] px-4 py-3 text-base text-[#191c1e] outline-none transition focus:border-[#4156b8] focus:bg-white focus:ring-2 focus:ring-[#4156b8]/20 sm:text-sm"
            />
            <button
              type="submit"
              disabled={sending}
              className="rounded-xl bg-[#4156b8] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#3344a0] disabled:cursor-wait disabled:opacity-60 cursor-pointer"
            >
              {sending ? 'Enviando...' : 'Receber link'}
            </button>
          </form>
          {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
        </>
      )}
    </section>
  );
};
