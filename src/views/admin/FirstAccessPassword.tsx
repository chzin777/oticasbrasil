import React, { useState } from 'react';
import { changeAdminPassword } from '../../lib/siteStore';

interface FirstAccessPasswordProps {
  userName: string;
  /* Senha provisória digitada no login; sem ela, o formulário pede a senha atual */
  provisionalPassword?: string;
  onDone: () => void;
  onLogout: () => void;
}

const MIN_LENGTH = 12;

const inputCls =
  'h-11 w-full rounded-xl border border-[#051647]/15 bg-white pl-10 pr-12 text-sm text-[#051647] outline-none transition-all placeholder:text-[#051647]/35 focus:border-[#8c9a00] focus:ring-2 focus:ring-[#C4D600]/35';

export const FirstAccessPassword: React.FC<FirstAccessPasswordProps> = ({ userName, provisionalPassword, onDone, onLogout }) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const firstName = userName.split(/\s+/)[0] || userName;
  const longEnough = newPassword.length >= MIN_LENGTH;
  const matches = confirmPassword.length > 0 && newPassword === confirmPassword;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!longEnough) return setError(`A nova senha precisa ter pelo menos ${MIN_LENGTH} caracteres.`);
    if (!matches) return setError('As senhas não conferem. Digite a mesma senha nos dois campos.');
    setSubmitting(true);
    try {
      await changeAdminPassword(provisionalPassword ?? currentPassword, newPassword);
      onDone();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível salvar a nova senha. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const passwordField = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    autoComplete: string,
    autoFocus = false,
  ) => (
    <label className="block space-y-1.5 text-[13px] font-medium text-[#051647]/80">
      {label}
      <span className="relative block">
        <span aria-hidden="true" className="material-symbols-outlined pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[18px] text-[#051647]/40">lock</span>
        <input
          type={showPassword ? 'text' : 'password'}
          autoComplete={autoComplete}
          required
          autoFocus={autoFocus}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={inputCls}
        />
        <button
          type="button"
          aria-label={showPassword ? 'Ocultar senhas' : 'Mostrar senhas'}
          onClick={() => setShowPassword((visible) => !visible)}
          className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-[#051647]/40 transition-colors hover:bg-[#051647]/5 hover:text-[#051647]"
        >
          <span className="material-symbols-outlined text-[18px]">{showPassword ? 'visibility_off' : 'visibility'}</span>
        </button>
      </span>
    </label>
  );

  const rule = (ok: boolean, text: string) => (
    <li className={`flex items-center gap-1.5 ${ok ? 'text-[#5f6b00]' : 'text-[#051647]/50'}`}>
      <span className="material-symbols-outlined text-[16px]">{ok ? 'check_circle' : 'radio_button_unchecked'}</span>
      {text}
    </li>
  );

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#f4f5f8] p-4">
      <section className="w-full max-w-[420px] rounded-[28px] border border-[#051647]/10 bg-white p-7 shadow-2xl shadow-[#051647]/10 sm:p-8">
        <div className="mb-6 flex flex-col items-start gap-4">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#051647] text-[#C4D600]">
            <span className="material-symbols-outlined text-[26px]">key</span>
          </span>
          <div>
            <h1 className="text-[21px] font-semibold tracking-tight text-[#051647]">Olá, {firstName}! Crie sua senha</h1>
            <p className="mt-1 text-[13px] leading-relaxed text-[#051647]/60">
              Este é seu primeiro acesso. Por segurança, troque a senha provisória por uma senha só sua antes de usar o painel.
            </p>
          </div>
        </div>

        <form className="flex flex-col gap-5" onSubmit={handleSubmit}>
          {provisionalPassword === undefined && passwordField('Senha provisória', currentPassword, setCurrentPassword, 'current-password', true)}
          {passwordField('Nova senha', newPassword, setNewPassword, 'new-password', provisionalPassword !== undefined)}
          {passwordField('Confirmar nova senha', confirmPassword, setConfirmPassword, 'new-password')}

          <ul className="space-y-1 text-[12px]">
            {rule(longEnough, `Pelo menos ${MIN_LENGTH} caracteres`)}
            {rule(matches, 'As duas senhas são iguais')}
          </ul>

          {error && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C4D600] px-4 text-sm font-bold text-[#051647] shadow-[0_4px_0_0_rgb(142,156,0)] transition-all hover:brightness-105 active:translate-y-[2px] active:shadow-[0_2px_0_0_rgb(142,156,0)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting && <span aria-hidden="true" className="material-symbols-outlined animate-spin text-[18px]">progress_activity</span>}
            {submitting ? 'Salvando...' : 'Salvar senha e entrar'}
          </button>
        </form>

        <button
          type="button"
          onClick={onLogout}
          className="mt-5 w-full cursor-pointer text-center text-[12px] font-medium text-[#051647]/50 transition-colors hover:text-[#4156b8]"
        >
          Sair e entrar com outra conta
        </button>
      </section>
    </main>
  );
};
