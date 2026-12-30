import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { promoNow } from '../lib/promotions';
import { FireworksLayer, fireworksAllowed } from './FireworksLayer';
import { NEW_YEAR_MIDNIGHT } from './NewYearTheme';

/* Fogos na tela ao entrar no site (uma vez por navegador) e um show maior para quem está com ele aberto na virada.
   Passa por cima da página sem bloquear cliques. */

const SEEN_KEY = 'oticas-fogos-2027';
const ENTRY_MS = 4500;
const MIDNIGHT_MS = 10000;
const FADE_MS = 700;

export const NewYearFireworksShow: React.FC<{ paused?: boolean }> = ({ paused = false }) => {
  const [show, setShow] = useState<{ duration: number; text: string } | null>(null);
  const [leaving, setLeaving] = useState(false);

  // Entrada: espera a página aparecer; fica guardado no navegador para não repetir em outra aba nem em outra visita
  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => {
      try {
        if (localStorage.getItem(SEEN_KEY)) return;
        localStorage.setItem(SEEN_KEY, '1');
      } catch { return; }
      if (!fireworksAllowed()) return;
      setShow({ duration: ENTRY_MS, text: promoNow() >= Date.parse(NEW_YEAR_MIDNIGHT) ? 'Feliz 2027!' : '2027 vem aí!' });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [paused]);

  // Virada: só para quem já estava com o site aberto (o relógio é o do servidor)
  useEffect(() => {
    if (paused) return;
    let before = false;
    const timer = window.setInterval(() => {
      const left = Date.parse(NEW_YEAR_MIDNIGHT) - promoNow();
      if (left > 0) {
        before = left < 60000;
        return;
      }
      window.clearInterval(timer);
      // Aba que ficou parada em segundo plano não comemora atrasada
      if (before && left > -5000 && !document.hidden && fireworksAllowed()) setShow({ duration: MIDNIGHT_MS, text: 'Feliz 2027!' });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [paused]);

  useEffect(() => {
    if (!show) return;
    setLeaving(false);
    const fade = window.setTimeout(() => setLeaving(true), show.duration);
    const end = window.setTimeout(() => setShow(null), show.duration + FADE_MS);
    return () => { window.clearTimeout(fade); window.clearTimeout(end); };
  }, [show]);

  if (!show || paused) return null;
  return createPortal(
    <div className="ny-show" style={{ opacity: leaving ? 0 : undefined }} aria-hidden="true">
      <FireworksLayer big className="absolute inset-0" />
      <p className="ny-show-text">{show.text}</p>
    </div>,
    document.body,
  );
};
