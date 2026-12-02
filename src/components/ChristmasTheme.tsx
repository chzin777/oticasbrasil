import { useEffect, useRef, useState } from 'react';
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import './ChristmasTheme.css';

gsap.registerPlugin(ScrollTrigger);

const PRODUCT_CARD_SELECTOR = "main .group.bg-white.rounded-2xl.overflow-hidden[class*='border']";

// Sorteio estável por produto: o mesmo card sempre recebe (ou não) o pisca-pisca, sem depender da posição na lista.
const lightsFor = (text: string): 'on' | 'late' | null => {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const roll = (hash >>> 0) % 100;
  if (roll >= 30) return null;
  return roll % 2 ? 'late' : 'on';
};

export function ChristmasCardLights({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const mark = () => {
      frame = 0;
      document.querySelectorAll<HTMLElement>(PRODUCT_CARD_SELECTOR).forEach((card) => {
        const value = lightsFor((card.textContent || '').trim().slice(0, 160));
        if (value) {
          if (card.dataset.christmasLights !== value) card.dataset.christmasLights = value;
        } else if (card.dataset.christmasLights) {
          delete card.dataset.christmasLights;
        }
      });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(mark);
    };
    mark();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      document.querySelectorAll<HTMLElement>('[data-christmas-lights]').forEach((card) => {
        delete card.dataset.christmasLights;
      });
    };
  }, [enabled]);

  return null;
}

type Ornament = {
  /** posição horizontal em % da tela */
  x: number;
  /** ponto da página (0 = topo, 1 = fim) onde a bola cruza o meio da tela */
  y: number;
  size: number;
  /** velocidade relativa à rolagem: < 1 fica "longe", > 1 passa "perto" */
  depth: number;
  blur: number;
  color: 'red' | 'gold' | 'blue' | 'lime' | 'silver';
  falling?: boolean;
};

const ORNAMENTS: Ornament[] = [
  { x: 2.5, y: 0.06, size: 46, depth: 0.55, blur: 0, color: 'red' },
  { x: 95, y: 0.1, size: 64, depth: 1.35, blur: 5, color: 'gold', falling: true },
  { x: 97, y: 0.2, size: 38, depth: 0.7, blur: 0, color: 'blue' },
  { x: 1.5, y: 0.27, size: 72, depth: 1.5, blur: 7, color: 'lime', falling: true },
  { x: 3, y: 0.36, size: 34, depth: 0.6, blur: 0, color: 'gold' },
  { x: 97.5, y: 0.42, size: 52, depth: 0.85, blur: 0, color: 'red' },
  { x: 48, y: 0.48, size: 58, depth: 1.6, blur: 9, color: 'silver', falling: true },
  { x: 2, y: 0.56, size: 54, depth: 1.25, blur: 4, color: 'blue', falling: true },
  { x: 96.5, y: 0.63, size: 40, depth: 0.6, blur: 0, color: 'lime' },
  { x: 2.5, y: 0.72, size: 42, depth: 0.75, blur: 0, color: 'red' },
  { x: 97, y: 0.8, size: 70, depth: 1.45, blur: 6, color: 'red', falling: true },
  { x: 3.5, y: 0.88, size: 36, depth: 0.65, blur: 0, color: 'gold' },
  { x: 97, y: 0.95, size: 46, depth: 0.9, blur: 0, color: 'silver' },
];

export function ChristmasOrnaments({ enabled }: { enabled: boolean }) {
  const refs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    let pageHeight = 0;

    const update = () => {
      frame = 0;
      const scrollY = window.scrollY;
      const half = window.innerHeight / 2;
      ORNAMENTS.forEach((ornament, index) => {
        const element = refs.current[index];
        if (!element) return;
        // Cada bola cruza o meio da tela no seu ponto da página, mas anda numa velocidade própria (parallax).
        const anchor = ornament.y * pageHeight;
        const top = half + (anchor - scrollY - half) * ornament.depth;
        const visible = top > -ornament.size * 3 && top < window.innerHeight + ornament.size * 3;
        element.style.visibility = visible ? 'visible' : 'hidden';
        if (visible) element.style.transform = `translate3d(0, ${top.toFixed(1)}px, 0)`;
      });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const measure = () => {
      pageHeight = Math.max(document.documentElement.scrollHeight, window.innerHeight);
      schedule();
    };

    measure();
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(document.body);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', measure);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div className="christmas-ornaments" aria-hidden="true">
      {ORNAMENTS.map((ornament, index) => (
        <div
          key={index}
          ref={(element) => { refs.current[index] = element; }}
          className="christmas-ornament-track"
          style={{ left: `${ornament.x}%`, visibility: 'hidden' }}
        >
          <div
            className={`christmas-ornament christmas-ornament--${ornament.color}${ornament.falling ? ' christmas-ornament--falling' : ''}`}
            style={{
              width: ornament.size,
              height: ornament.size,
              filter: ornament.blur ? `blur(${ornament.blur}px)` : undefined,
              animationDelay: `${-index * 1.3}s`,
            }}
          >
            <span className="christmas-ornament-cap" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ChristmasHeroDecorations({ enabled }: { enabled: boolean }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const scene = root.current;
    if (!enabled || !scene || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const section = scene.parentElement;
    if (!section) return;

    scene.querySelectorAll<HTMLElement>('[data-christmas-parallax]').forEach((element) => {
      gsap.to(element, {
        yPercent: Number(element.dataset.christmasParallax),
        ease: 'none',
        scrollTrigger: {
          trigger: section,
          start: 'top top',
          end: 'bottom top',
          scrub: true,
        },
      });
    });
  }, { dependencies: [enabled], revertOnUpdate: true });

  if (!enabled) return null;

  return (
    <div ref={root} className="christmas-hero-effects" aria-hidden="true">
      <div className="christmas-snow-layer christmas-snow-layer-back" data-christmas-parallax="18" />
      <div className="christmas-snow-layer christmas-snow-layer-front" data-christmas-parallax="42" />
      <svg className="christmas-hero-bough" viewBox="0 0 640 190" preserveAspectRatio="none" data-christmas-parallax="58">
        <path d="M642 8C508 100 380 36 228 121 152 163 73 154 0 111" fill="none" stroke="#C4D600" strokeWidth="17" />
        <path d="M600 25 576 0m-16 36 1-30m-21 45-18-29m-12 44 7-30m-39 49-20-26m-10 42 13-27m-42 45-23-23m-6 39 16-25m-46 39-24-19m-4 36 18-21m-47 32-24-15m-4 30 18-17m-45 27-22-12m-5 25 17-13m-45 20-20-8m-6 20 17-9" fill="none" stroke="#C4D600" strokeWidth="8" strokeLinecap="round" />
        <circle cx="522" cy="68" r="5" fill="#e7c56e" />
        <circle cx="405" cy="102" r="5" fill="#b8323c" />
        <circle cx="278" cy="132" r="5" fill="#e7c56e" />
      </svg>
    </div>
  );
}

export function ChristmasSurprise({
  enabled,
  onOpenCatalog,
}: {
  enabled: boolean;
  onOpenCatalog: () => void;
}) {
  const [open, setOpen] = useState(false);

  if (!enabled) return null;

  return (
    <div className="christmas-bar-easter-egg">
      <button
        type="button"
        className="christmas-bar-easter-egg-trigger"
        aria-label={open ? 'Fechar surpresa de Natal' : 'Descobrir surpresa de Natal'}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 2.8 14.3 8l5.7.7-4.2 3.9 1.1 5.6-4.9-2.8-4.9 2.8 1.1-5.6L4 8.7 9.7 8 12 2.8Z" fill="currentColor" />
          <path d="m18.7 16.8.8 1.7 1.7.2-1.3 1.2.3 1.7-1.5-.8-1.5.8.3-1.7-1.3-1.2 1.7-.2.8-1.7Z" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div className="christmas-bar-easter-egg-note" role="status">
          <p>Você encontrou um brilho escondido. Que seu Natal venha cheio de bons olhares.</p>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenCatalog();
            }}
          >
            Descobrir armações
          </button>
        </div>
      )}
    </div>
  );
}
