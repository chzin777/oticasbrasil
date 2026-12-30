import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FireworksLayer, fireworksAllowed } from './FireworksLayer';
import './NewYearTheme.css';

/* Fogos da compra: aparecem ao montar e somem sozinhos, sem bloquear cliques.
   Com texto (pagamento aprovado) escurece a tela; sem texto deixa o QR Code e o boleto legíveis. */

const SHOW_MS = 4500;
const FADE_MS = 700;

export const PurchaseFireworks: React.FC<{ text?: string }> = ({ text }) => {
  const [stage, setStage] = useState<'show' | 'leaving' | 'done'>(() => (fireworksAllowed() ? 'show' : 'done'));

  useEffect(() => {
    const fade = window.setTimeout(() => setStage((current) => (current === 'show' ? 'leaving' : current)), SHOW_MS);
    const end = window.setTimeout(() => setStage('done'), SHOW_MS + FADE_MS);
    return () => { window.clearTimeout(fade); window.clearTimeout(end); };
  }, []);

  if (stage === 'done') return null;
  return createPortal(
    <div className="ny-show" style={{ opacity: stage === 'leaving' ? 0 : undefined, background: text ? undefined : 'none' }} aria-hidden="true">
      <FireworksLayer big className="absolute inset-0" />
      {text && <p className="ny-show-text">{text}</p>}
    </div>,
    document.body,
  );
};
