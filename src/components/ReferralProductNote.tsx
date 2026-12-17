'use client';

import React from 'react';
import { useNavigate } from '../lib/navigation';
import { fillShareText, useProductReferral, withReferralCode } from '../lib/referral';
import type { EyewearProduct } from '../types';
import { useToast } from './ToastContext';

/* Convite do Indique e ganhe na página do produto, com os valores que valem para ele.
   Só aparece com o programa ligado e a opção marcada no painel (Marketing > Indique e ganhe) */
export const ReferralProductNote: React.FC<{ product: EyewearProduct; path: string }> = ({ product, path }) => {
  const toast = useToast();
  const navigate = useNavigate();
  const referral = useProductReferral(product);
  if (!referral?.loaded || !referral.settings.showOnProduct) return null;
  const { friend, reward, code, settings } = referral;

  const share = async () => {
    if (!code) {
      navigate(`/login?from=${encodeURIComponent(path)}`);
      return;
    }
    const link = withReferralCode(`${window.location.origin}${path}`, code);
    const text = friend ? fillShareText(settings.productShareText, { product: product.name, discount: friend, link }) : `${product.brand} ${product.name} ${link}`;
    if (window.matchMedia?.('(pointer: coarse)').matches && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: product.name, text });
      } catch {
        /* cliente fechou o menu */
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Convite copiado', 'Cole na conversa com o seu amigo.');
    } catch {
      toast.error('Não foi possível copiar', link);
    }
  };

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-[#e3e8c0] bg-[#f9fbe9] px-4 py-3">
      <span className="material-symbols-outlined shrink-0 text-[22px] text-[#061748]">card_giftcard</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-[#061748]">{reward ? `Indique e ganhe ${reward}` : 'Indique para um amigo'}</p>
        <p className="text-xs leading-relaxed text-[#45464f]">
          {friend
            ? `Seu amigo ganha ${friend}${settings.firstPurchaseOnly ? ' na primeira compra' : ''}${reward ? ' e você ganha o crédito quando ele comprar' : ''}.`
            : 'Quando o seu amigo comprar pelo seu link, o crédito é seu.'}
        </p>
      </div>
      <button type="button" onClick={() => void share()} className="shrink-0 rounded-full border border-[#061748] px-3.5 py-2 text-xs font-bold text-[#061748] transition-colors hover:bg-[#061748] hover:text-white cursor-pointer">
        {code ? 'Indicar' : 'Entrar e indicar'}
      </button>
    </div>
  );
};
