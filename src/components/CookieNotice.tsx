import React from 'react';
import Link from 'next/link';
import { saveCookieChoice, useCookieNotice } from '../lib/cookieConsent';

/* raised: páginas com barra de compra fixa no rodapé do celular; o aviso fica acima dela */
export const CookieNotice: React.FC<{ raised?: boolean }> = ({ raised }) => {
  const visible = useCookieNotice();
  if (!visible) return null;

  return (
    <section
      aria-label="Aviso de cookies"
      className={`fixed ${raised ? 'bottom-24 lg:bottom-4' : 'bottom-3 sm:bottom-4'} inset-x-3 sm:right-auto sm:left-4 sm:w-[400px] z-[60] rounded-2xl bg-white border border-[#eceef0] shadow-2xl p-4 sm:p-5 animate-fadeIn`}
    >
      <h2 className="text-sm font-bold text-[#061748]">Podemos usar cookies?</h2>
      <p className="mt-1 text-xs leading-relaxed text-[#45464f]">
        Os essenciais mantêm seu login e sua sacola. Com a sua permissão, também medimos os acessos e o resultado dos nossos anúncios.{' '}
        <Link href="/politica-de-privacidade" className="font-semibold text-[#4156b8] hover:underline">Política de Privacidade</Link>
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => saveCookieChoice('refused')}
          className="min-h-11 rounded-xl border border-[#061748] px-3 text-xs font-bold text-[#061748] hover:bg-[#f7f9fb] cursor-pointer"
        >
          Só os essenciais
        </button>
        <button
          type="button"
          onClick={() => saveCookieChoice('accepted')}
          className="min-h-11 rounded-xl bg-[#061748] px-3 text-xs font-bold text-white hover:bg-[#0a2366] cursor-pointer"
        >
          Aceitar
        </button>
      </div>
    </section>
  );
};
