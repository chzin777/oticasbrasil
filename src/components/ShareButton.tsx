'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useToast } from './ToastContext';

/* Compartilhar o produto: menu nativo do celular quando existe; senão WhatsApp, Facebook ou copiar o link */
export const ShareButton: React.FC<{ title: string; text?: string; path: string }> = ({ title, text, path }) => {
  const toast = useToast();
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

  const url = () => `${window.location.origin}${path}`;
  const message = () => `${text || title} ${url()}`;

  const copy = async () => {
    setOpen(false);
    try {
      await navigator.clipboard.writeText(url());
      toast.success('Link copiado', 'Agora é só colar onde quiser.');
    } catch {
      toast.error('Não foi possível copiar', url());
    }
  };

  const onClick = async () => {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    if (coarse && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text: text || title, url: url() });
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
        <div className="absolute right-0 top-12 z-30 w-52 overflow-hidden rounded-xl border border-[#eceef0] bg-white py-1 shadow-xl">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(message())}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className={item}
          >
            <span className="material-symbols-outlined text-[20px] text-[#25d366]">chat</span>
            WhatsApp
          </a>
          <a
            href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url())}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className={item}
          >
            <span className="material-symbols-outlined text-[20px] text-[#1877f2]">public</span>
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
