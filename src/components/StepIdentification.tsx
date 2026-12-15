import React from 'react';
import { CustomerData } from '../types';
import { formatCpf, formatPhone, isValidCpf } from '../lib/utils';

interface StepIdentificationProps {
  customer: CustomerData;
  onChange: (updated: Partial<CustomerData>) => void;
  /* Versão sem número de etapa, aberta pelo "Alterar" do cartão de dados */
  compact?: boolean;
  /* Compra sem cadastro: mostra o atalho para quem já tem conta */
  onLogin?: () => void;
  /* Enter no último campo */
  onSubmit?: () => void;
}

// text-base no celular: com fonte menor o iPhone dá zoom sozinho ao tocar no campo
const inputClass = 'w-full bg-[#f2f4f6] px-4 py-3 rounded-full text-base sm:text-sm text-[#191c1e] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#4156b8]/40 transition-all font-medium border border-transparent focus:border-[#4156b8]/30';

export const StepIdentification: React.FC<StepIdentificationProps> = ({ customer, onChange, compact = false, onLogin, onSubmit }) => {
  const cpfWrong = customer.cpf.replace(/\D/g, '').length === 11 && !isValidCpf(customer.cpf);
  return (
    <section className={`bg-white ${compact ? 'p-4 sm:p-6' : 'p-5 sm:p-6 md:p-8'} rounded-2xl shadow-sm border border-[#eceef0] flex flex-col gap-4`}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-center gap-3">
          {!compact && (
            <span className="w-8 h-8 rounded-full bg-[#061748] text-white text-xs flex items-center justify-center font-bold">
              1
            </span>
          )}
          <h2 className={`${compact ? 'text-base' : 'text-xl'} text-[#061748] font-semibold tracking-tight`}>
            Seus dados
          </h2>
        </div>
        {onLogin && (
          <p className="text-xs text-[#45464f]">
            Já tem conta?{' '}
            <button type="button" onClick={onLogin} className="font-bold text-[#4156b8] hover:underline cursor-pointer">Entrar</button>
          </p>
        )}
      </div>
      {onLogin && (
        <p className="-mt-1 text-sm text-[#45464f]">Não precisa criar conta para comprar.</p>
      )}

      {/* Inputs Grid (form: o navegador preenche tudo de uma vez e o Enter continua) */}
      <form
        className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1"
        noValidate
        onSubmit={(event) => { event.preventDefault(); onSubmit?.(); }}
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-[#45464f]">E-mail</span>
          <input
            type="email"
            name="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            value={customer.email}
            onChange={(e) => onChange({ email: e.target.value })}
            className={inputClass}
            placeholder="seu.email@exemplo.com"
          />
          {onLogin && <span className="pl-1 text-[11px] text-[#767680]">Enviamos o link do pedido e, se você parar no meio, um lembrete da sacola</span>}
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-[#45464f]">Nome completo</span>
          <input
            type="text"
            name="name"
            autoComplete="name"
            value={customer.name}
            onChange={(e) => onChange({ name: e.target.value })}
            className={inputClass}
            placeholder="Seu nome completo"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-[#45464f]">CPF (para a nota fiscal)</span>
          <input
            type="text"
            name="cpf"
            inputMode="numeric"
            value={formatCpf(customer.cpf)}
            onChange={(e) => onChange({ cpf: e.target.value.replace(/\D/g, '').slice(0, 11) })}
            aria-invalid={cpfWrong}
            className={`${inputClass} ${cpfWrong ? 'ring-2 ring-red-300' : ''}`}
            placeholder="000.000.000-00"
          />
          {cpfWrong && <span role="alert" className="pl-1 text-[11px] text-red-700">Confira os números do CPF</span>}
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-[#45464f]">Celular com DDD</span>
          <input
            type="tel"
            name="tel"
            autoComplete="tel-national"
            value={formatPhone(customer.phone)}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '');
              // O preenchimento automático costuma trazer o +55
              onChange({ phone: (digits.length > 11 && digits.startsWith('55') ? digits.slice(2) : digits).slice(0, 11) });
            }}
            className={inputClass}
            placeholder="(00) 00000-0000"
          />
        </label>
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1}>Continuar</button>
      </form>
    </section>
  );
};
