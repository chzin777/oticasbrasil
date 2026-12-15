import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from '../lib/navigation';
import { usePromotions } from '../lib/promotions';
import { useStoreSettings } from '../lib/storeSettings';

/* Banners de Natal do celular em carrossel (arrasta para o lado ou passa sozinho a cada 5 s).
   Fundos por style: o tema de Natal repinta botões que usam classe de fundo azul. */

interface Slide {
  id: string;
  eyebrow: string;
  title: React.ReactNode;
  subtitle?: string;
  cta: string;
  path: string;
  background: string;
  image?: { src: string; className: string; alt: string };
  photo?: string;
  /** Ponto da foto que fica sempre visível (rosto/óculos), em CSS background-position */
  photoPosition?: string;
  decoration?: 'snow' | 'ribbon' | 'lights' | 'stars' | 'gifts' | 'party';
  /** Escurece a foto da esquerda para a direita nesta cor (padrão: azul da marca) */
  shade?: string;
  dark?: boolean;
}

const brl = (value: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 });

const Snow: React.FC = () => (
  <span className="pointer-events-none absolute inset-0" aria-hidden="true">
    {[
      ['8%', '14%', 14, 0.35], ['22%', '70%', 10, 0.25], ['44%', '30%', 18, 0.2], ['58%', '82%', 12, 0.3],
      ['70%', '12%', 10, 0.3], ['84%', '52%', 16, 0.25], ['92%', '24%', 9, 0.35], ['35%', '88%', 9, 0.3],
    ].map(([left, top, size, opacity]) => (
      <span
        key={`${left}-${top}`}
        className="material-symbols-outlined absolute text-white"
        style={{ left: left as string, top: top as string, fontSize: size as number, opacity: opacity as number }}
      >
        ac_unit
      </span>
    ))}
  </span>
);

const Ribbon: React.FC = () => (
  <span className="pointer-events-none absolute inset-0" aria-hidden="true">
    <span className="absolute inset-y-0 right-[22%] w-5" style={{ background: 'linear-gradient(90deg, #d4a63a, #f6dc8b 50%, #d4a63a)', opacity: 0.85 }} />
    <span className="absolute left-[66%] right-0 top-[30%] h-5" style={{ background: 'linear-gradient(180deg, #d4a63a, #f6dc8b 50%, #d4a63a)', opacity: 0.85 }} />
  </span>
);

const Lights: React.FC = () => (
  <span className="pointer-events-none absolute inset-x-0 top-0 flex justify-around px-2" aria-hidden="true">
    {['#ff5a5a', '#ffd34d', '#5ee07a', '#5ab8ff', '#ff5a5a', '#ffd34d', '#5ee07a', '#5ab8ff', '#ff5a5a'].map((color, index) => (
      <span
        key={index}
        className="mt-1 h-2.5 w-2 rounded-b-full"
        style={{ background: color, boxShadow: `0 0 8px 2px ${color}`, marginTop: index % 2 ? 8 : 3 }}
      />
    ))}
  </span>
);

/* Balada: feixes de luz neon vindos do alto e confetes brilhando */
const Party: React.FC = () => (
  <span className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
    {[['58%', '#ff2bd6', -24], ['74%', '#22e4ff', 8], ['90%', '#c4ff3a', 30]].map(([left, color, angle]) => (
      <span
        key={left as string}
        className="absolute top-[-20%] h-[150%] w-[22%] origin-top blur-[2px]"
        style={{ left: left as string, transform: `translateX(-50%) rotate(${angle}deg)`, background: `linear-gradient(180deg, ${color}aa 0%, ${color}33 45%, transparent 85%)`, clipPath: 'polygon(46% 0, 54% 0, 100% 100%, 0 100%)' }}
      />
    ))}
    {[['8%', '18%', '#ff2bd6'], ['20%', '82%', '#22e4ff'], ['36%', '12%', '#c4ff3a'], ['48%', '70%', '#ffd34d'], ['62%', '88%', '#ff2bd6'], ['70%', '20%', '#ffffff'], ['84%', '64%', '#22e4ff'], ['94%', '30%', '#ffd34d'], ['54%', '40%', '#ffffff']].map(([left, top, color]) => (
      <span key={`${left}-${top}`} className="absolute h-1.5 w-1.5 rounded-full sm:h-2 sm:w-2" style={{ left, top, background: color, boxShadow: `0 0 8px 2px ${color}` }} />
    ))}
  </span>
);

const Gifts: React.FC = () => (
  <span className="pointer-events-none absolute inset-0" aria-hidden="true">
    {[['70%', '10%', 30, 'redeem'], ['86%', '58%', 24, 'favorite'], ['62%', '66%', 16, 'favorite'], ['90%', '18%', 14, 'favorite']].map(([left, top, size, icon]) => (
      <span
        key={`${left}-${top}`}
        className="material-symbols-outlined absolute text-[#ffd34d]"
        style={{ left: left as string, top: top as string, fontSize: size as number, fontVariationSettings: "'FILL' 1", filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.35))' }}
      >
        {icon}
      </span>
    ))}
  </span>
);

const Stars: React.FC = () => (
  <span className="pointer-events-none absolute inset-0" aria-hidden="true">
    {[['62%', '14%', 22], ['86%', '64%', 16], ['74%', '40%', 12], ['54%', '76%', 10]].map(([left, top, size]) => (
      <span
        key={`${left}-${top}`}
        className="material-symbols-outlined absolute text-[#d4a63a]"
        style={{ left: left as string, top: top as string, fontSize: size as number, fontVariationSettings: "'FILL' 1" }}
      >
        star
      </span>
    ))}
  </span>
);

export const ChristmasBannerCarousel: React.FC<{ maxDiscount: number }> = ({ maxDiscount }) => {
  const navigate = useNavigate();
  const { payment } = useStoreSettings();
  const { freeShipping } = usePromotions();
  const rowRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const pausedUntil = useRef(0);
  const settleTimer = useRef(0);

  const slides: Slide[] = [
    {
      id: 'presente',
      eyebrow: 'Natal 2026 · Óticas Brasil',
      title: <>Presenteie com um <span className="text-[#dbee2c]">novo olhar.</span></>,
      cta: 'Encontrar meu presente',
      path: '/todos-os-produtos',
      background: '#061748',
      photo: '/christmas-hero-bg.jpg',
      photoPosition: '80% 22%',
      dark: true,
    },
    {
      id: 'amor',
      eyebrow: 'Natal em boas mãos',
      title: <>Presenteie <span className="text-[#ffd34d]">quem você ama</span></>,
      subtitle: 'Óculos originais para todos os estilos.',
      cta: 'Escolher o presente',
      path: '/todos-os-produtos',
      background: '#5c0a1d',
      photo: '/hero-bg.jpg',
      photoPosition: '70% 40%',
      shade: '#5c0a1d',
      decoration: 'gifts',
      dark: true,
    },
    {
      id: 'ofertas',
      eyebrow: 'Ofertas de Natal',
      title: maxDiscount >= 10 ? <>Até <span className="text-[#ffd34d]">{maxDiscount}% OFF</span> em óculos originais</> : <>Ofertas de Natal em <span className="text-[#ffd34d]">óculos originais</span></>,
      cta: 'Ver ofertas',
      path: '/todos-os-produtos?lista=ofertas',
      background: '#8f0f1b',
      photo: '/assets/carroussel/6.jpg',
      photoPosition: '50% 30%',
      shade: '#8f0f1b',
      dark: true,
    },
    {
      id: 'balada',
      eyebrow: 'Réveillon na balada',
      title: <>Brilhe na virada com <span className="whitespace-nowrap text-[#ff5ce1]">Ray-Ban</span></>,
      subtitle: 'Modelos originais para curtir a noite toda.',
      cta: 'Ver óculos de sol',
      path: '/oculos-de-sol',
      background: '#1a0633',
      photo: '/assets/balada.jpg',
      photoPosition: '50% 24%',
      shade: '#1a0633',
      dark: true,
    },
    {
      id: 'sol',
      eyebrow: 'Verão chegando',
      title: <>Óculos de sol para o <span className="text-[#dbee2c]">Natal e o Réveillon</span></>,
      cta: 'Ver óculos de sol',
      path: '/oculos-de-sol',
      background: 'linear-gradient(135deg, #0b3d2a 0%, #0f5c3c 60%, #187a4f 100%)',
      image: { src: '/assets/glasses-rayban.png', className: 'right-[-8%] bottom-[10%] w-[58%] rotate-[-6deg]', alt: 'Óculos de sol Ray-Ban' },
      decoration: 'snow',
      dark: true,
    },
    freeShipping.enabled && freeShipping.minSubtotal > 0
      ? {
        id: 'frete',
        eyebrow: 'Chega antes da ceia',
        title: <>Frete grátis acima de <span className="whitespace-nowrap text-[#dbee2c]">R$&nbsp;{brl(freeShipping.minSubtotal)}</span></>,
        subtitle: 'Para todo o Brasil, com rastreio.',
        cta: 'Escolher presente',
        path: '/todos-os-produtos',
        background: '#061748',
        photo: '/assets/women1.jpg',
        photoPosition: '50% 30%',
        decoration: 'lights',
        dark: true,
      }
      : {
        id: 'frete',
        eyebrow: 'Chega antes da ceia',
        title: <>Entrega para <span className="text-[#dbee2c]">todo o Brasil</span> ou retire na loja</>,
        cta: 'Escolher presente',
        path: '/todos-os-produtos',
        background: '#061748',
        photo: '/assets/women1.jpg',
        photoPosition: '50% 30%',
        decoration: 'lights',
        dark: true,
      },
    {
      id: 'pagamento',
      eyebrow: 'Presente sem aperto',
      title: <>{payment.card.enabled && payment.card.maxInstallments > 1 ? `Até ${payment.card.maxInstallments}x sem juros` : 'Pague como preferir'}{payment.pix.enabled && payment.pix.discountPercent > 0 ? <> ou <span className="text-[#b3121f]">{brl(payment.pix.discountPercent)}% OFF no Pix</span></> : null}</>,
      cta: 'Comprar agora',
      path: '/armacoes',
      background: 'linear-gradient(135deg, #fff8e6 0%, #f8e7b8 100%)',
      image: { src: '/assets/glasses1.png', className: 'right-[-4%] bottom-[6%] w-[46%] rotate-[-4deg]', alt: 'Óculos' },
      decoration: 'stars',
    },
  ];

  // Só baixa a foto do banner atual e dos vizinhos (os outros entram conforme o carrossel anda)
  const seenRef = useRef(new Set<number>());
  const [nearby, setNearby] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setNearby(true), 2000);
    return () => window.clearTimeout(timer);
  }, []);
  const seen = seenRef.current;
  (nearby ? [active - 1, active, active + 1] : [active]).forEach((index) => seen.add((index + slides.length) % slides.length));

  const goTo = useCallback((index: number) => {
    const row = rowRef.current;
    if (!row) return;
    row.scrollTo({ left: index * row.clientWidth, behavior: 'smooth' });
  }, []);

  // Passa sozinho a cada 5 s; para por 8 s depois que a pessoa arrasta
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (Date.now() < pausedUntil.current || document.hidden) return;
      const row = rowRef.current;
      if (!row) return;
      // Sempre para a frente: depois do último vem a cópia do primeiro, e ao parar nela o carrossel pula (sem animação) para o primeiro de verdade
      const current = Math.round(row.scrollLeft / Math.max(1, row.clientWidth));
      goTo(Math.min(current + 1, slides.length));
    }, 5000);
    return () => window.clearInterval(timer);
  }, [goTo, slides.length]);

  return (
    <div className="px-3 pt-3 sm:px-0 sm:pt-4">
      <div className="group/carousel relative">
      <div
        ref={rowRef}
        onScroll={(event) => {
          const row = event.currentTarget;
          const index = Math.round(row.scrollLeft / Math.max(1, row.clientWidth));
          setActive(index % slides.length);
          window.clearTimeout(settleTimer.current);
          settleTimer.current = window.setTimeout(() => {
            if (Math.round(row.scrollLeft / Math.max(1, row.clientWidth)) >= slides.length) {
              row.style.scrollSnapType = 'none';
              row.scrollTo({ left: 0, behavior: 'instant' as ScrollBehavior });
              row.style.scrollSnapType = '';
            }
          }, 150);
        }}
        onTouchStart={() => { pausedUntil.current = Date.now() + 8000; }}
        className="flex snap-x snap-mandatory overflow-x-auto rounded-2xl shadow-sm [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        aria-roledescription="carrossel"
      >
        {[...slides, { ...slides[0], id: `${slides[0].id}-loop` }].map((slide, index) => (
          <button
            key={slide.id}
            type="button"
            onClick={() => navigate(slide.path)}
            aria-hidden={index === slides.length ? true : undefined}
            tabIndex={index === slides.length ? -1 : undefined}
            aria-label={`Banner ${(index % slides.length) + 1} de ${slides.length}`}
            className="relative aspect-[16/9] sm:aspect-[16/5] lg:aspect-[9/2] w-full shrink-0 snap-start overflow-hidden text-left cursor-pointer"
            style={{ background: slide.background }}
          >
            {/* Foto: no celular ocupa o banner todo; no computador só a parte da direita (assim não corta o rosto) */}
            {slide.photo && (
              <>
                <span
                  className="absolute inset-y-0 right-0 w-full sm:w-[62%]"
                  style={{ backgroundImage: seen.has(index % slides.length) ? `url("${slide.photo}")` : undefined, backgroundSize: 'cover', backgroundPosition: slide.photoPosition ?? '70% center' }}
                  aria-hidden="true"
                />
                <span
                  className="absolute inset-0 sm:hidden"
                  style={{ background: `linear-gradient(90deg, ${slide.shade ?? '#061748'}e6 0%, ${slide.shade ?? '#061748'}99 45%, transparent 100%)` }}
                  aria-hidden="true"
                />
                <span
                  className="absolute inset-0 hidden sm:block"
                  style={{ background: `linear-gradient(90deg, ${slide.shade ?? '#061748'} 0%, ${slide.shade ?? '#061748'} 38%, ${slide.shade ?? '#061748'}b3 50%, transparent 70%)` }}
                  aria-hidden="true"
                />
              </>
            )}
            {slide.decoration === 'snow' && <Snow />}
            {slide.decoration === 'ribbon' && <Ribbon />}
            {slide.decoration === 'lights' && <Lights />}
            {slide.decoration === 'stars' && <Stars />}
            {slide.decoration === 'gifts' && <Gifts />}
            {slide.decoration === 'party' && <Party />}
            {slide.image && (
              <img src={slide.image.src} alt={slide.image.alt} loading={index === 0 ? 'eager' : 'lazy'} className={`pointer-events-none absolute drop-shadow-[0_10px_18px_rgba(0,0,0,0.35)] ${slide.image.className} sm:!right-[8%] sm:!w-[30%]`} />
            )}
            <span className="relative flex h-full max-w-[64%] sm:max-w-[55%] flex-col justify-center gap-1.5 p-4 sm:gap-2.5 sm:p-10 lg:px-16">
              <span className={`text-[10px] sm:text-sm font-bold uppercase tracking-[0.16em] ${slide.dark ? 'text-[#dbee2c]' : 'text-[#b3121f]'}`}>{slide.eyebrow}</span>
              <span className={`text-lg sm:text-4xl lg:text-[44px] font-black leading-tight ${slide.dark ? 'text-white' : 'text-[#061748]'}`}>{slide.title}</span>
              {slide.subtitle && <span className="text-[11px] sm:text-base text-white/80">{slide.subtitle}</span>}
              <span
                className="mt-1 inline-flex w-fit items-center gap-1 rounded-full px-3 py-1.5 text-xs font-black sm:mt-2 sm:px-6 sm:py-3 sm:text-base"
                style={slide.dark ? { background: '#C4D600', color: '#061748' } : { background: '#061748', color: '#ffffff' }}
              >
                {slide.cta}
                <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
              </span>
            </span>
          </button>
        ))}
      </div>
      {/* Computador: setas sobre o banner */}
      {[-1, 1].map((direction) => (
        <button
          key={direction}
          type="button"
          aria-label={direction < 0 ? 'Banner anterior' : 'Próximo banner'}
          onClick={() => {
            pausedUntil.current = Date.now() + 8000;
            const row = rowRef.current;
            if (!row) return;
            const current = Math.round(row.scrollLeft / Math.max(1, row.clientWidth)) % slides.length;
            goTo(direction < 0 ? (current - 1 + slides.length) % slides.length : current + 1);
          }}
          className={`absolute top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-[#061748] opacity-0 shadow-md transition-opacity group-hover/carousel:opacity-100 sm:flex cursor-pointer ${direction < 0 ? 'left-4' : 'right-4'}`}
          style={{ background: 'rgba(255,255,255,0.92)' }}
        >
          <span className="material-symbols-outlined text-[26px]">{direction < 0 ? 'chevron_left' : 'chevron_right'}</span>
        </button>
      ))}
      </div>
      <div className="mt-2 flex justify-center gap-1.5 sm:mt-3">
        {slides.map((slide, index) => (
          <button
            key={slide.id}
            type="button"
            aria-label={`Ir para o banner ${index + 1}`}
            onClick={() => { pausedUntil.current = Date.now() + 8000; goTo(index); }}
            className="h-1.5 rounded-full transition-all cursor-pointer"
            style={{ width: index === active ? 18 : 6, background: index === active ? '#061748' : '#c6c9d2' }}
          />
        ))}
      </div>
    </div>
  );
};
