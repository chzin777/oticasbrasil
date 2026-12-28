import React, { useEffect, useRef } from 'react';
import type { Fireworks } from 'fireworks-js';

/* Fogos de artifício de verdade (fireworks-js), sem rosa: dourado, laranja, verde-limão e azul.
   A biblioteca só baixa quando os fogos vão aparecer; param fora da tela e com a aba escondida.
   Não aparecem em aparelho fraco nem para quem desativou animações. */

const HUES = [[42, 48], [62, 68], [26, 34], [200, 212], [46, 52]];

export const fireworksAllowed = () => !document.documentElement.classList.contains('site-lite')
  && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const FireworksLayer: React.FC<{ className?: string; style?: React.CSSProperties; /** Show da tela toda: mais foguetes e explosões maiores */ big?: boolean }> = ({ className = '', style, big = false }) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = ref.current;
    if (!box || !fireworksAllowed()) return;
    let fireworks: Fireworks | null = null;
    let closed = false;
    let visible = false;
    let colors = 0;

    const sync = () => {
      if (!fireworks) return;
      if (visible && !document.hidden) fireworks.start();
      else fireworks.stop();
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }, { threshold: 0.05 });
    document.addEventListener('visibilitychange', sync);

    void import('fireworks-js').then(({ Fireworks: Show }) => {
      if (closed) return;
      const small = box.clientWidth < 480;
      fireworks = new Show(box, {
        opacity: 0.16,
        friction: big ? (small ? 0.955 : 0.968) : small ? 0.925 : 0.95,
        gravity: big ? 1.4 : small ? 0.6 : 0.9,
        particles: big ? (small ? 70 : 120) : small ? 45 : 75,
        explosion: big ? 7 : 5,
        intensity: big ? (small ? 55 : 75) : 24,
        traceLength: 3,
        traceSpeed: big ? 9 : 4,
        acceleration: 1.04,
        flickering: 35,
        rocketsPoint: { min: 10, max: 90 },
        lineWidth: { explosion: { min: 1, max: small ? 2 : 3 }, trace: { min: 1, max: 2 } },
        brightness: { min: 55, max: 85 },
        decay: { min: 0.012, max: 0.024 },
        hue: { min: 42, max: 48 },
        boundaries: { x: small ? 20 : 50, y: small ? 20 : 40 },
      });
      observer.observe(box);
    }).catch(() => { /* sem os fogos a página continua igual */ });

    // Cada foguete sai com uma das cores da lista
    const palette = window.setInterval(() => {
      colors += 1;
      const [min, max] = HUES[colors % HUES.length];
      fireworks?.updateOptions({ hue: { min, max } });
    }, 180);

    return () => {
      closed = true;
      window.clearInterval(palette);
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      fireworks?.stop(true);
    };
  }, [big]);

  return <div ref={ref} className={`pointer-events-none overflow-hidden ${className}`} style={style} aria-hidden="true" />;
};
