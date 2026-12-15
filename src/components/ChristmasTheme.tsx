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
    // Guarda o resultado por card para não reler o texto de centenas de cards a cada mudança no DOM
    const seen = new WeakMap<HTMLElement, string>();
    const mark = () => {
      frame = 0;
      document.querySelectorAll<HTMLElement>(PRODUCT_CARD_SELECTOR).forEach((card) => {
        const key = card.querySelector('h3')?.textContent || '';
        if (key && seen.get(card) === key) return;
        seen.set(card, key);
        const value = lightsFor((card.textContent || '').trim().slice(0, 160));
        if (value) {
          if (card.dataset.christmasLights !== value) card.dataset.christmasLights = value;
        } else if (card.dataset.christmasLights) {
          delete card.dataset.christmasLights;
        }
      });
    };
    // Agrupa rajadas de mudanças no DOM numa única varredura
    const schedule = () => {
      if (!frame) frame = window.setTimeout(mark, 250);
    };
    mark();
    const observer = new MutationObserver(schedule);
    observer.observe(document.querySelector('main') || document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (frame) window.clearTimeout(frame);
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
  /** Bolas do hero: posição em fração da altura da tela (0 = topo da página), no lugar de `y` */
  vh?: number;
  /** Inclinação fixa em graus; sem ela, a bola sorteia uma */
  tilt?: number;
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

/* Inclinações possíveis das bolas (graus); cada bola sorteia uma ao abrir a página */
const TILTS = [-90, -45, -30, -10, 10, 30, 45, 90];

export function ChristmasOrnaments({ enabled }: { enabled: boolean }) {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const pushRefs = useRef<(HTMLDivElement | null)[]>([]);
  /* Posição vertical atual de cada bola na tela (atualizada pelo parallax), usada pela reação ao mouse */
  const tops = useRef<number[]>([]);
  // Sorteio só no navegador (depois de montar) para não divergir da renderização do servidor
  const [tilts, setTilts] = useState<number[] | null>(null);
  useEffect(() => {
    setTilts(ORNAMENTS.map((ornament) => ornament.tilt ?? TILTS[Math.floor(Math.random() * TILTS.length)]));
  }, []);

  /* Celular: a rolagem por toque anda fora do ritmo do script e a barra do navegador muda a altura da tela,
     então o parallax tremia. Lá as bolas ficam presas na página e rolam junto com ela, sem script na rolagem. */
  const [touch, setTouch] = useState(false);
  const layerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    setTouch(window.matchMedia('(pointer: coarse)').matches);
  }, []);

  useEffect(() => {
    if (!enabled || !touch) return;
    const layer = layerRef.current;
    const page = layer?.parentElement;
    if (!layer || !page) return;
    // Altura da tela fixa (a do carregamento): a barra do navegador aparecendo não move as bolas do topo
    const screenHeight = window.innerHeight;
    let lastHeight = -1;
    const place = () => {
      const pageHeight = Math.max(page.offsetHeight, screenHeight);
      if (pageHeight === lastHeight) return;
      lastHeight = pageHeight;
      layer.style.height = `${pageHeight}px`;
      ORNAMENTS.forEach((ornament, index) => {
        const element = refs.current[index];
        if (!element) return;
        const anchor = ornament.vh !== undefined ? ornament.vh * screenHeight : ornament.y * pageHeight;
        element.style.transform = `translate3d(0, ${Math.round(anchor - ornament.size / 2)}px, 0)`;
        element.style.visibility = 'visible';
      });
    };
    place();
    const resizeObserver = new ResizeObserver(place);
    resizeObserver.observe(page);
    return () => resizeObserver.disconnect();
  }, [enabled, touch]);

  useEffect(() => {
    if (!enabled || touch) return;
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
        const anchor = ornament.vh !== undefined ? ornament.vh * window.innerHeight : ornament.y * pageHeight;
        const top = half + (anchor - scrollY - half) * ornament.depth;
        tops.current[index] = top;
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
  }, [enabled, touch]);

  /* Mouse por perto empurra a bola levemente para o lado oposto; ela volta sozinha quando o mouse se afasta */
  useEffect(() => {
    if (!enabled) return;
    if (!window.matchMedia('(pointer: fine)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const RADIUS = 170;
    const MAX_PUSH = 14;
    let frame = 0;
    let mouseX = -9999;
    let mouseY = -9999;

    const apply = () => {
      frame = 0;
      ORNAMENTS.forEach((ornament, index) => {
        const element = pushRefs.current[index];
        if (!element) return;
        const centerX = (ornament.x / 100) * window.innerWidth;
        const centerY = (tops.current[index] ?? -9999) + ornament.size / 2;
        const dx = centerX - mouseX;
        const dy = centerY - mouseY;
        const distance = Math.hypot(dx, dy);
        let x = 0;
        let y = 0;
        if (distance < RADIUS && distance > 0.5) {
          const strength = (1 - distance / RADIUS) * MAX_PUSH;
          x = (dx / distance) * strength;
          y = (dy / distance) * strength;
        }
        const next = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        if (element.style.transform !== next) element.style.transform = next;
      });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onMove = (event: PointerEvent) => {
      mouseX = event.clientX;
      mouseY = event.clientY;
      schedule();
    };
    const onLeave = () => {
      mouseX = -9999;
      mouseY = -9999;
      schedule();
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('scroll', schedule, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('scroll', schedule);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div ref={layerRef} className={`christmas-ornaments${touch ? ' christmas-ornaments--page' : ''}`} aria-hidden="true">
      {ORNAMENTS.map((ornament, index) => (
        <div
          key={index}
          ref={(element) => { refs.current[index] = element; }}
          className="christmas-ornament-track"
          style={{ left: `${ornament.x}%`, visibility: 'hidden' }}
        >
          <div ref={(element) => { pushRefs.current[index] = element; }} className="christmas-ornament-push">
          <div
            className={`christmas-ornament christmas-ornament--${ornament.color}${ornament.falling ? ' christmas-ornament--falling' : ''}`}
            style={{
              ['--ornament-tilt' as string]: `${tilts?.[index] ?? 0}deg`,
              width: ornament.size,
              height: ornament.size,
              // Sem filter: blur em elemento animado obriga o navegador a redesenhar a bola a cada quadro
              opacity: ornament.blur ? 0.75 : undefined,
              animationDelay: `${-index * 1.3}s`,
            }}
          >
            <span className="christmas-ornament-cap" />
          </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* Pisca-pisca no topo da navbar: fio em ondas com lâmpadas penduradas.
   As lâmpadas são elementos HTML (não esticam com a largura) e piscam só pela opacidade. */
const NAV_BULB_COLORS = ['#e0414b', '#f1c75b', '#C4D600', '#5b8cff', '#fff1c2'];
const navBulbs = (scallops: number) => Array.from({ length: scallops * 2 }, (_, i) => {
  const scallop = Math.floor(i / 2);
  const t = i % 2 === 0 ? 0.3 : 0.7;
  // Mesma curva do fio (quadrática de 2 a 16 a 2 no viewBox de 24 de altura)
  const y = 2 + 28 * t * (1 - t);
  return {
    left: ((scallop + t) / scallops) * 100,
    top: (y / 24) * 100,
    color: NAV_BULB_COLORS[i % NAV_BULB_COLORS.length],
    tilt: i % 2 === 0 ? -14 : 14,
    late: i % 2 === 1,
  };
});
const navWire = (scallops: number) => `M0 2 ${Array.from({ length: scallops }, (_, k) => `Q${k * 100 + 50} 16 ${(k + 1) * 100} 2`).join(' ')}`;

/* Computador: 10 ondas; celular: 4 ondas, para cada onda ter o mesmo tamanho e as mesmas 2 lâmpadas do computador */
export function ChristmasNavLights() {
  return (
    <>
      <NavLightsString scallops={10} className="christmas-nav-lights christmas-nav-lights--desktop" />
      <NavLightsString scallops={4} className="christmas-nav-lights christmas-nav-lights--mobile" />
    </>
  );
}

function NavLightsString({ scallops, className }: { scallops: number; className: string }) {
  return (
    <div className={className} aria-hidden="true">
      <svg className="christmas-nav-lights-wire" viewBox={`0 0 ${scallops * 100} 24`} preserveAspectRatio="none">
        <path d={navWire(scallops)} fill="none" stroke="#101a33" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      </svg>
      {navBulbs(scallops).map((bulb, index) => (
        <span
          key={index}
          className={`christmas-nav-bulb${bulb.late ? ' christmas-nav-bulb--late' : ''}`}
          style={{
            left: `${bulb.left}%`,
            top: `${bulb.top}%`,
            ['--bulb-color' as string]: bulb.color,
            ['--bulb-tilt' as string]: `${bulb.tilt}deg`,
          }}
        />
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
    </div>
  );
}

type ChristmasCoupon = {
  code: string;
  discountPercent: number;
  discountAmount: number;
  minSubtotal: number;
  expiresAt: string | null;
};

/* Código guardado ao clicar em "Usar agora"; o resumo do pedido preenche o campo de cupom com ele */
export const PENDING_COUPON_KEY = 'oticas-pending-coupon';

export function ChristmasSurprise({
  enabled,
  onOpenCatalog,
}: {
  enabled: boolean;
  onOpenCatalog: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [coupon, setCoupon] = useState<ChristmasCoupon | null>(null);

  // Só existe surpresa se o cupom configurado estiver ativo no painel
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    fetch('/api/store/christmas-coupon')
      .then((response) => (response.ok ? response.json() : null))
      .then((result: { coupon?: ChristmasCoupon | null } | null) => {
        if (active) setCoupon(result?.coupon ?? null);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [enabled]);

  if (!enabled || !coupon) return null;

  const brl = (value: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const discountLabel = coupon.discountPercent > 0
    ? `${coupon.discountPercent.toString().replace('.', ',')}% OFF`
    : `R$ ${brl(coupon.discountAmount)} OFF`;
  const conditions = [
    coupon.minSubtotal > 0 ? `Compras a partir de R$ ${brl(coupon.minSubtotal)}` : '',
    coupon.expiresAt ? `Válido até ${coupon.expiresAt.split('-').reverse().join('/')}` : '',
  ].filter(Boolean).join(' · ');

  const copy = () => {
    void navigator.clipboard?.writeText(coupon.code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const useNow = () => {
    // O checkout preenche o campo de cupom com este código
    try { sessionStorage.setItem(PENDING_COUPON_KEY, coupon.code); } catch { /* navegador sem storage */ }
    setOpen(false);
    onOpenCatalog();
  };

  return (
    <div className="christmas-bar-easter-egg">
      <button
        type="button"
        className="christmas-bar-easter-egg-trigger"
        aria-label={open ? 'Fechar cupom de Natal' : 'Descobrir cupom de Natal'}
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
          <span className="christmas-coupon-eyebrow">Cupom de Natal liberado</span>
          <strong className="christmas-coupon-value">{discountLabel}</strong>
          <div className="christmas-coupon-code">
            <span>{coupon.code}</span>
            <button type="button" onClick={copy}>{copied ? 'Copiado!' : 'Copiar'}</button>
          </div>
          {conditions && <p className="christmas-coupon-terms">{conditions}</p>}
          <button type="button" className="christmas-coupon-cta" onClick={useNow}>
            Usar agora
          </button>
        </div>
      )}
    </div>
  );
}
