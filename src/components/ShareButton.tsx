'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useToast } from './ToastContext';
import { useNavigate } from '../lib/navigation';
import { fillShareText, useProductReferral, withReferralCode } from '../lib/referral';
import type { EyewearProduct } from '../types';

/* Compartilhar o produto: menu nativo do celular quando existe; senão WhatsApp, Facebook ou copiar o link.
   Com o Indique e ganhe ligado e o cliente na conta dele, o link leva o código de indicação */
export const ShareButton: React.FC<{ title: string; text?: string; path: string; product: EyewearProduct }> = ({ title, text, path, product }) => {
  const toast = useToast();
  const navigate = useNavigate();
  const referral = useProductReferral(product);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const url = () => {
    const plain = `${window.location.origin}${path}`;
    return referral?.code ? withReferralCode(plain, referral.code) : plain;
  };
  // Convite com o desconto só quando há código no link e o amigo ganha alguma coisa
  const inviteText = () => (referral?.code && referral.friend
    ? fillShareText(referral.settings.productShareText, { product: title, discount: referral.friend, link: url() })
    : null);
  const message = () => inviteText() ?? `${text || title} ${url()}`;

  const copy = async () => {
    setOpen(false);
    try {
      await navigator.clipboard.writeText(url());
      toast.success(
        'Link copiado',
        referral?.code && referral.reward ? `É o seu link de indicação: se um amigo comprar por ele, você ganha ${referral.reward}.` : 'Agora é só colar onde quiser.',
      );
    } catch {
      toast.error('Não foi possível copiar', url());
    }
  };

  const onClick = async () => {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    if (coarse && typeof navigator.share === 'function') {
      try {
        const invite = inviteText();
        // O convite já traz o link no texto: mandar a url junto repetiria o endereço
        await navigator.share(invite ? { title, text: invite } : { title, text: text || title, url: url() });
      } catch {
        /* cliente fechou o menu */
      }
      return;
    }
    setOpen((value) => !value);
  };

  const item = 'flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-[#191c1e] hover:bg-[#f0f2ff] cursor-pointer';

  return (
    <div ref={boxRef} className="relative shrink-0">
      <button
        type="button"
        aria-label="Compartilhar produto"
        title="Compartilhar"
        aria-expanded={open}
        onClick={() => void onClick()}
        className="w-11 h-11 rounded-full border bg-white border-[#c6c5d0] text-[#45464f] hover:text-[#4156b8] hover:border-[#4156b8] flex items-center justify-center transition-colors cursor-pointer"
      >
        <span className="material-symbols-outlined text-[22px]">share</span>
      </button>
      {open && (
        <div className={`absolute right-0 top-12 z-30 overflow-hidden rounded-xl border border-[#eceef0] bg-white py-1 shadow-xl ${referral ? 'w-64' : 'w-52'}`}>
          {referral && (
            <div className="border-b border-[#eceef0] px-4 py-2.5 text-xs leading-relaxed text-[#45464f]">
              {referral.code ? (
                <p>
                  Este é o seu link de indicação.
                  {referral.friend && <> Seu amigo ganha <strong className="text-[#061748]">{referral.friend}</strong>.</>}
                  {referral.reward && <> Você ganha <strong className="text-[#061748]">{referral.reward}</strong> quando ele comprar.</>}
                </p>
              ) : (
                <button type="button" onClick={() => navigate(`/login?from=${encodeURIComponent(path)}`)} className="text-left font-semibold text-[#4156b8] hover:underline cursor-pointer">
                  {referral.reward ? `Entre na sua conta e ganhe ${referral.reward} ao indicar` : 'Entre na sua conta para dar desconto ao amigo'}
                </button>
              )}
            </div>
          )}
          <a
            href={`https://wa.me/?text=${encodeURIComponent(message())}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className={item}
          >
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="#25d366" className="shrink-0">
              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
            </svg>
            WhatsApp
          </a>
          <a
            href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url())}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className={item}
          >
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="#1877f2" className="shrink-0">
              <path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.413c0-3.026 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.971h-1.513c-1.491 0-1.956.931-1.956 1.886v2.264h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z" />
            </svg>
            Facebook
          </a>
          <button type="button" onClick={() => void copy()} className={item}>
            <span className="material-symbols-outlined text-[20px] text-[#4156b8]">link</span>
            Copiar link
          </button>
        </div>
      )}
    </div>
  );
};
