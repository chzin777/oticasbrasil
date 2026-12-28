import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from '../lib/navigation';
import { usePromotions } from '../lib/promotions';
import { useStoreSettings } from '../lib/storeSettings';
import { FireworksLayer } from './FireworksLayer';
import { NewYearGlasses, useNewYearCountdown } from './NewYearTheme';

/* Banners de Ano Novo em carrossel (arrasta para o lado ou passa sozinho a cada 5 s).
   Os textos mudam sozinhos depois da meia-noite do dia 31. */

interface Slide {
  id: string;
  eyebrow: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  cta: string;
  path: string;
  background: string;
  image?: { src: string; className: string; alt: string };
  photo?: string;
  /** Ponto da foto que fica sempre visível (rosto/óculos), em CSS background-position */
  photoPosition?: string;
  art?: React.ReactNode;
  /** Escurece a foto da esquerda para a direita nesta cor (padrão: azul da marca) */
  shade?: string;
  dark?: boolean;
}

const brl = (value: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 });

const Countdown: React.FC = () => {
  const { text } = useNewYearCountdown();
  if (!text) return null;
  return <span className="tabular-nums">Faltam <strong className="text-[#ffd34d]">{text}</strong></span>;
};

/* Festa: feixes de luz neon vindos do alto e confetes brilhando */
const Party: React.FC = () => (
  <span className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
    {([['58%', '#ff2bd6', -24], ['74%', '#22e4ff', 8], ['90%', '#c4ff3a', 30]] as const).map(([left, color, angle]) => (
      <span
        key={left}
        className="absolute top-[-20%] h-[150%] w-[22%] origin-top"
        style={{ left, transform: `translateX(-50%) rotate(${angle}deg)`, background: `linear-gradient(180deg, ${color}66 0%, ${color}22 45%, transparent 85%)`, clipPath: 'polygon(46% 0, 54% 0, 100% 100%, 0 100%)' }}
      />
    ))}
  </span>
);

/* Primeiro nascer do sol do ano, com reflexo no mar */
const Sunrise: React.FC = () => (
  <svg viewBox="0 0 900 200" preserveAspectRatio="xMaxYMid slice" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
    <circle cx="795" cy="128" r="92" fill="#ffe9a8" opacity="0.3" />
    <circle cx="795" cy="128" r="60" fill="#fff3c9" />
    <rect y="128" width="900" height="72" fill="#0d4f7c" />
    {[[136, 120], [148, 88], [160, 108], [172, 66], [184, 82]].map(([y, width]) => (
      <rect key={y} x={795 - width / 2} y={y} width={width} height="5" rx="2.5" fill="#ffe9a8" opacity="0.65" />
    ))}
  </svg>
);

/* Bolhas de champanhe subindo */
const Bubbles: React.FC = () => (
  <span className="pointer-events-none absolute inset-0" aria-hidden="true">
    {[['56%', '20%', 10], ['62%', '70%', 16], ['70%', '12%', 8], ['78%', '34%', 12], ['88%', '14%', 18], ['94%', '58%', 10], ['52%', '84%', 7], ['84%', '86%', 9]].map(([left, top, size]) => (
      <span key={`${left}-${top}`} className="absolute rounded-full" style={{ left, top, width: size, height: size, border: '1.5px solid #d4a63a', background: 'rgba(255,255,255,0.6)' }} />
    ))}
  </span>
);

export const NewYearBannerCarousel: React.FC<{ maxDiscount: number }> = ({ maxDiscount }) => {
  const navigate = useNavigate();
  const { payment } = useStoreSettings();
  const { freeShipping } = usePromotions();
  const { arrived } = useNewYearCountdown();
  const rowRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const pausedUntil = useRef(0);
  const settleTimer = useRef(0);
  const freeFrom = freeShipping.enabled && freeShipping.minSubtotal > 0 ? freeShipping.minSubtotal : 0;

  const slides: Slide[] = [
    {
      id: 'virada',
      eyebrow: arrived ? 'Feliz Ano Novo' : 'Contagem para a virada',
      title: <>Veja <span className="text-[#dbee2c]">2027</span> com um novo olhar</>,
      subtitle: arrived ? 'O ano começou. Comece pelos óculos.' : <Countdown />,
      cta: 'Escolher meus óculos',
      path: '/todos-os-produtos',
      background: 'linear-gradient(120deg, #061748 0%, #1a1450 55%, #3a1d6e 100%)',
      art: (
        <>
          {/* Some aos poucos na direção do texto, para não atrapalhar a leitura */}
          <FireworksLayer className="absolute inset-y-0 right-0 w-[62%]" style={{ maskImage: 'linear-gradient(90deg, transparent, #000 28%)', WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 28%)' }} />
          <NewYearGlasses className="pointer-events-none absolute right-[3%] top-1/2 w-[42%] -translate-y-1/2 rotate-[-5deg] sm:right-[7%] sm:w-[36%]" />
        </>
      ),
      dark: true,
    },
    {
      id: 'festa',
      eyebrow: arrived ? 'O ano é seu' : 'Look da virada',
      title: <>Brilhe {arrived ? 'em 2027' : 'na virada'} com <span className="whitespace-nowrap text-[#ff8fe9]">Ray-Ban</span></>,
      subtitle: 'Modelos originais para curtir a noite toda.',
      cta: 'Ver óculos de sol',
      path: '/oculos-de-sol',
      background: '#1a0633',
      photo: '/assets/balada.webp',
      photoPosition: '50% 24%',
      shade: '#1a0633',
      art: <Party />,
      dark: true,
    },
    {
      id: 'ofertas',
      eyebrow: 'Ofertas de Ano Novo',
      title: maxDiscount >= 10 ? <>Comece 2027 com até <span className="whitespace-nowrap text-[#ffd34d]">{maxDiscount}% OFF</span></> : <>Comece 2027 com <span className="text-[#ffd34d]">óculos originais</span></>,
      cta: 'Ver ofertas',
      path: '/todos-os-produtos?lista=ofertas',
      background: '#16358f',
      photo: '/assets/carroussel/6.webp',
      photoPosition: '50% 30%',
      shade: '#16358f',
      dark: true,
    },
    {
      id: 'sol',
      eyebrow: 'Verão 2027',
      title: <>Pronto para o <span className="text-[#ffe28a]">primeiro sol</span> do ano?</>,
      cta: 'Ver óculos de sol',
      path: '/oculos-de-sol',
      background: 'linear-gradient(100deg, #5a1f5e 0%, #c2415a 48%, #f59a4a 100%)',
      art: <Sunrise />,
      image: { src: '/assets/glasses-rayban.webp', className: 'right-[-4%] bottom-[14%] w-[52%] sm:w-[30%] rotate-[-6deg]', alt: 'Óculos de sol Ray-Ban' },
      dark: true,
    },
    {
      id: 'meta',
      eyebrow: 'Resolução de Ano Novo',
      title: <>Sua <span className="text-[#dbee2c]">Meta</span> de 2027 já tem nome: Ray-Ban Meta</>,
      cta: 'Conhecer',
      path: '/rayban-meta',
      background: '#061748',
      photo: '/hero-bg.webp',
      photoPosition: '70% 40%',
      dark: true,
    },
    {
      id: 'frete',
      eyebrow: 'Ano novo, óculos novos',
      title: freeFrom
        ? <>Frete grátis acima de <span className="whitespace-nowrap text-[#dbee2c]">R$&nbsp;{brl(freeFrom)}</span></>
        : <>Entrega para <span className="text-[#dbee2c]">todo o Brasil</span> ou retire na loja</>,
      subtitle: freeFrom ? 'Para todo o Brasil, com rastreio.' : undefined,
      cta: 'Escolher óculos',
      path: '/todos-os-produtos',
      background: '#061748',
      photo: '/assets/women1.webp',
      photoPosition: '50% 30%',
      dark: true,
    },
    {
      id: 'pagamento',
      eyebrow: 'Um brinde ao seu bolso',
      title: <>{payment.card.enabled && payment.card.maxInstallments > 1 ? `Até ${payment.card.maxInstallments}x sem juros` : 'Pague como preferir'}{payment.pix.enabled && payment.pix.discountPercent > 0 ? <> ou <span className="text-[#8a5a00]">{brl(payment.pix.discountPercent)}% OFF no Pix</span></> : null}</>,
      cta: 'Comprar agora',
      path: '/armacoes',
      background: 'linear-gradient(135deg, #fffaf0 0%, #f6e3ae 100%)',
      art: <Bubbles />,
      image: { src: '/assets/glasses1.webp', className: 'right-[-4%] bottom-[6%] w-[46%] sm:w-[22%] rotate-[-4deg]', alt: 'Óculos' },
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
          {[...slides, { ...slides[0], id: `${slides[0].id}-loop` }].map((slide, index) => {
            const shade = slide.shade ?? '#061748';
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => navigate(slide.path)}
                aria-hidden={index === slides.length ? true : undefined}
                tabIndex={index === slides.length ? -1 : undefined}
                aria-label={`Banner ${(index % slides.length) + 1} de ${slides.length}: ${slide.cta}`}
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
                    <span className="absolute inset-0 sm:hidden" style={{ background: `linear-gradient(90deg, ${shade}e6 0%, ${shade}99 45%, transparent 100%)` }} aria-hidden="true" />
                    <span className="absolute inset-0 hidden sm:block" style={{ background: `linear-gradient(90deg, ${shade} 0%, ${shade} 38%, ${shade}b3 50%, transparent 70%)` }} aria-hidden="true" />
                  </>
                )}
                {slide.art}
                {slide.image && (
                  <img src={slide.image.src} alt={slide.image.alt} loading="lazy" className={`pointer-events-none absolute drop-shadow-[0_10px_18px_rgba(0,0,0,0.35)] ${slide.image.className} sm:!right-[8%]`} />
                )}
                <span className="relative flex h-full max-w-[60%] sm:max-w-[52%] flex-col justify-center gap-1.5 p-4 sm:gap-2.5 sm:p-10 lg:px-16">
                  <span className={`text-[10px] sm:text-sm font-bold uppercase tracking-[0.14em] ${slide.dark ? 'text-[#ffe28a]' : 'text-[#8a5a00]'}`}>{slide.eyebrow}</span>
                  <span className={`text-lg sm:text-4xl lg:text-[44px] font-black leading-tight ${slide.dark ? 'text-white' : 'text-[#061748]'}`}>{slide.title}</span>
                  {slide.subtitle && <span className="text-[11px] sm:text-base text-white/90">{slide.subtitle}</span>}
                  <span
                    className="mt-1 inline-flex w-fit items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-black sm:mt-2 sm:px-6 sm:py-3 sm:text-base"
                    style={slide.dark ? { background: '#C4D600', color: '#061748' } : { background: '#061748', color: '#ffffff' }}
                  >
                    {slide.cta}
                    <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                  </span>
                </span>
              </button>
            );
          })}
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
