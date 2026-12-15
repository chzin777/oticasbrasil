import React, { useState } from 'react';
import type { AccountUser } from './CheckoutAccount';
import type { CustomerData } from '../types';

/* Depois da compra sem cadastro: só falta a senha para virar conta (os dados são os do pedido).
   O código enviado por e-mail confirma que o endereço é da pessoa; aí o pedido passa para a conta. */
export const GuestAccountOffer: React.FC<{ customer: CustomerData; onCreated: (user: AccountUser) => void }> = ({ customer, onCreated }) => {
  const [step, setStep] = useState<'password' | 'code' | 'done'>('password');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasAccount, setHasAccount] = useState(false);

  const send = async (path: string, body: Record<string, string>) => {
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({})) as { user?: AccountUser; error?: string };
    if (!response.ok) {
      setHasAccount(response.status === 409);
      throw new Error(result.error || 'Não foi possível criar a conta agora. Tente de novo.');
    }
    return result;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const data = { name: customer.name, email: customer.email, cpf: customer.cpf, phone: customer.phone, password };
    try {
      if (step === 'password') {
        await send('/api/auth/register/send-otp', data);
        setStep('code');
      } else {
        const { user } = await send('/api/auth/register/verify-otp', { ...data, code });
        setPassword('');
        setStep('done');
        if (user) onCreated(user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tente de novo.');
    } finally {
      setBusy(false);
    }
  };

  if (step === 'done') {
    return (
      <div role="status" className="flex items-center gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800">
        <span className="material-symbols-outlined text-[24px]">verified</span>
        <span><strong>Conta criada!</strong> Este pedido já está em Minhas compras.</span>
      </div>
    );
  }

  const field = 'min-w-0 flex-1 rounded-xl border border-[#c6c5d0] bg-white px-4 py-2.5 text-base sm:text-sm text-[#191c1e] focus:outline-none focus:ring-2 focus:ring-[#4156b8]/40';

  return (
    <form onSubmit={submit} className="rounded-2xl border border-[#e0e3e5] bg-white p-4">
      <p className="text-sm font-bold text-[#061748]">
        {step === 'password' ? 'Quer facilitar a próxima compra?' : 'Confirme seu e-mail'}
      </p>
      <p className="mt-0.5 text-xs leading-5 text-[#45464f] break-words">
        {step === 'password'
          ? 'Crie só uma senha. Seus dados já estão aqui, e este pedido entra na sua conta.'
          : <>Digite o código de 6 números que enviamos para <strong className="text-[#061748]">{customer.email}</strong>.</>}
      </p>
      {hasAccount ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-[#45464f]">
          <span className="min-w-0 flex-1">{error} Ao entrar, este pedido aparece em Minhas compras se o e-mail for o mesmo.</span>
          <a href="/login?from=/minhas-compras" className="rounded-full bg-[#4156b8] px-5 py-2.5 font-bold text-white hover:bg-[#3344a0]">Entrar</a>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          {step === 'password' ? (
            <input
              key="password"
              required
              type="password"
              autoComplete="new-password"
              aria-label="Senha"
              minLength={10}
              maxLength={256}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Senha (mínimo 10 caracteres)"
              className={field}
            />
          ) : (
            <input
              key="code"
              required
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label="Código recebido por e-mail"
              pattern="\d{6}"
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              className={`${field} tracking-[0.3em]`}
            />
          )}
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-[#4156b8] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#3344a0] disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Aguarde...' : step === 'password' ? 'Criar conta' : 'Confirmar'}
          </button>
        </div>
      )}
      {error && !hasAccount && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
      {step === 'code' && !hasAccount && (
        <button
          type="button"
          onClick={() => { setStep('password'); setCode(''); setError(null); }}
          className="mt-2 text-xs font-bold text-[#4156b8] hover:underline cursor-pointer"
        >
          Não recebi o código
        </button>
      )}
    </form>
  );
};
