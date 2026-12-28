import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from '../lib/navigation';
import { usePromotions } from '../lib/promotions';
import { useStoreSettings } from '../lib/storeSettings';
import { FireworksLayer } from './FireworksLayer';
import { useNewYearCountdown } from './NewYearTheme';

/* Banners de Ano Novo em carrossel (arrasta para o lado ou passa sozinho a cada 5 s).
   Os textos mudam sozinhos depois da meia-noite do dia 31. */

interface Slide {
  id: string;
  eyebrow: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Mostra a contagem para a virada; no celular ela entra no lugar do texto de apoio */
  countdown?: boolean;
  cta: string;
  path: string;
  /** Cor do banner: a foto some nela na direção do texto */
  shade: string;
  background?: string;
  photo?: string;
  /** Ponto da foto que fica sempre visível (rosto/óculos), em CSS background-position */
  photoPosition?: string;
  image?: { src: string; className: string; alt: string };
  fireworks?: boolean;
  light?: boolean;
}

const brl = (value: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 });

/* Contagem para a virada em blocos: dias, horas, minutos e segundos */
const COUNT_LABELS: Record<string, string> = { d: 'dias', h: 'horas', min: 'min', s: 'seg' };
const Countdown: React.FC = () => {
  const { text } = useNewYearCountdown();
  if (!text) return null;
  return (
    <span className="flex items-center gap-1.5 sm:gap-2" aria-label={`Faltam ${text} para 2027`}>
      {text.split(' ').map((part) => {
        const unit = part.replace(/\d/g, '');
        return (
          <span key={unit} className="flex min-w-[42px] flex-col items-center rounded-lg border border-white/20 bg-white/10 px-1.5 py-1 sm:min-w-[54px] sm:py-1.5">
            <strong className="text-base font-extrabold leading-none tabular-nums text-white sm:text-xl">{part.replace(/\D/g, '')}</strong>
            <span className="mt-1 text-[9px] font-medium leading-none text-white/75 sm:text-[11px]">{COUNT_LABELS[unit]}</span>
          </span>
        );
      })}
    </span>
  );
};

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

  const installments = payment.card.enabled && payment.card.maxInstallments > 1 ? payment.card.maxInstallments : 0;
  const pixDiscount = payment.pix.enabled && payment.pix.discountPercent > 0 ? payment.pix.discountPercent : 0;

  const slides: Slide[] = [
    {
      id: 'virada',
      eyebrow: arrived ? 'Feliz 2027' : 'Contagem para 2027',
      title: arrived ? <>O ano é novo.<br />O olhar também.</> : 'Ano novo pede um novo olhar.',
      subtitle: arrived ? 'Comece 2027 com os óculos que você vinha adiando.' : 'Escolha hoje os óculos que vão com você o ano inteiro.',
      countdown: !arrived,
      cta: 'Escolher meus óculos',
      path: '/todos-os-produtos',
      shade: '#050b24',
      background: 'url("/assets/ano-novo/noite.webp") 100% 72% / cover no-repeat #050b24',
      fireworks: true,
      image: { src: '/assets/ano-novo/aviador.webp', className: 'left-1/2 top-[7%] w-[68%] -translate-x-1/2 sm:left-auto sm:right-[5%] sm:top-1/2 sm:w-[43%] sm:translate-x-0 sm:-translate-y-1/2', alt: 'Óculos de sol Ray-Ban Aviador dourado' },
    },
    {
      id: 'festa',
      eyebrow: arrived ? 'Para sair à noite' : 'Look da virada',
      title: arrived ? 'Toda noite merece uma boa entrada.' : 'A festa termina. O estilo fica.',
      subtitle: 'Ray-Ban original para chegar, brilhar e ver o sol nascer.',
      cta: 'Ver óculos de sol',
      path: '/oculos-de-sol',
      shade: '#140706',
      photo: '/assets/balada.webp',
      photoPosition: '50% 24%',
    },
    {
      id: 'ofertas',
      eyebrow: 'Ofertas de Ano Novo',
      title: maxDiscount >= 10 ? <>Óculos originais com até <span className="whitespace-nowrap text-[#dbee2c]">{maxDiscount}% OFF</span></> : 'Comece o ano com óculos originais.',
      subtitle: 'As marcas que você já conhece, com preço de fim de ano.',
      cta: 'Aproveitar as ofertas',
      path: '/todos-os-produtos?lista=ofertas',
      shade: '#10161c',
      photo: '/assets/carroussel/6.webp',
      photoPosition: '50% 30%',
    },
    {
      id: 'sol',
      eyebrow: 'Verão 2027',
      title: 'O primeiro sol do ano já tem par.',
      subtitle: 'Óculos de sol originais para a praia, a estrada e o resto do verão.',
      cta: 'Escolher óculos de sol',
      path: '/oculos-de-sol',
      shade: '#0c2b3a',
      photo: '/assets/women1.webp',
      photoPosition: '50% 30%',
    },
    {
      id: 'meta',
      eyebrow: 'Ray-Ban Meta',
      title: 'Uma Meta que você vai cumprir em 2027.',
      subtitle: 'Fotos, música e inteligência artificial, sem tirar o celular do bolso.',
      cta: 'Conhecer o Ray-Ban Meta',
      path: '/rayban-meta',
      shade: '#0b1526',
      photo: '/hero-bg.webp',
      photoPosition: '70% 40%',
    },
    {
      id: 'frete',
      eyebrow: freeFrom ? 'Entrega para todo o Brasil' : 'Entrega ou retirada',
      title: freeFrom ? 'Seus óculos chegam com frete grátis.' : 'Do nosso balcão para a sua casa.',
      subtitle: freeFrom ? <>Em compras acima de <strong className="whitespace-nowrap font-bold">R$&nbsp;{brl(freeFrom)}</strong>, com rastreio até a sua porta.</> : 'Entregamos em todo o Brasil, ou você retira na loja.',
      cta: 'Escolher óculos',
      path: '/todos-os-produtos',
      shade: '#dfe5ec',
      background: 'radial-gradient(60% 120% at 74% 45%, #ffffff 0%, #eef2f6 45%, #d3dbe4 100%)',
      image: { src: '/assets/glasses-rayban.webp', className: 'left-1/2 top-[5%] w-[62%] -translate-x-1/2 sm:left-auto sm:right-[8%] sm:top-1/2 sm:w-[38%] sm:translate-x-0 sm:-translate-y-1/2', alt: 'Óculos de sol Ray-Ban preto' },
      light: true,
    },
    {
      id: 'pagamento',
      eyebrow: 'Pague do seu jeito',
      title: installments ? <>Seus próximos óculos em até <span className="whitespace-nowrap">{installments}x sem juros</span></> : 'Seus próximos óculos, do jeito que cabe no bolso.',
      subtitle: pixDiscount ? <>{installments ? 'Ou pague' : 'Pague'} no Pix e ganhe <strong className="whitespace-nowrap font-bold">{brl(pixDiscount)}% de desconto</strong> na hora.</> : undefined,
      cta: 'Escolher armação',
      path: '/armacoes',
      shade: '#ecdfc4',
      background: 'radial-gradient(60% 120% at 74% 45%, #fffdf7 0%, #f6ecd6 45%, #e2d0a8 100%)',
      image: { src: '/assets/ano-novo/redondo.webp', className: 'left-1/2 top-[8%] w-[62%] -translate-x-1/2 sm:left-auto sm:right-[7%] sm:top-1/2 sm:w-[40%] sm:translate-x-0 sm:-translate-y-1/2', alt: 'Óculos Ray-Ban redondo dourado' },
      light: true,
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
            const { shade, light } = slide;
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => navigate(slide.path)}
                aria-hidden={index === slides.length ? true : undefined}
                tabIndex={index === slides.length ? -1 : undefined}
                aria-label={`Banner ${(index % slides.length) + 1} de ${slides.length}: ${slide.cta}`}
                className="group/slide relative aspect-[10/9] sm:aspect-[16/7] lg:aspect-[10/3] w-full shrink-0 snap-start overflow-hidden text-left cursor-pointer"
                style={{ background: slide.background ?? shade }}
              >
                {/* Foto: no celular em cima, sumindo no texto; no computador só a parte da direita (assim não corta o rosto) */}
                {slide.photo && (
                  <span
                    className="absolute inset-x-0 top-0 h-[72%] sm:inset-y-0 sm:left-auto sm:right-0 sm:h-full sm:w-[62%]"
                    style={{ backgroundImage: seen.has(index % slides.length) ? `url("${slide.photo}")` : undefined, backgroundSize: 'cover', backgroundPosition: slide.photoPosition }}
                    aria-hidden="true"
                  />
                )}
                {slide.fireworks && (
                  <FireworksLayer className="absolute inset-x-0 top-0 h-[70%] sm:inset-y-0 sm:left-auto sm:right-0 sm:h-full sm:w-[62%]" />
                )}
                {!light && (
                  <>
                    <span className="absolute inset-0 sm:hidden" style={{ background: `linear-gradient(0deg, ${shade} 0%, ${shade} 30%, ${shade}cc 48%, transparent 74%)` }} aria-hidden="true" />
                    <span className="absolute inset-0 hidden sm:block" style={{ background: slide.photo ? `linear-gradient(90deg, ${shade} 38%, ${shade}cc 48%, ${shade}40 62%, transparent 76%)` : `linear-gradient(90deg, ${shade}e6 0%, ${shade}99 40%, transparent 62%)` }} aria-hidden="true" />
                  </>
                )}
                {slide.image && (
                  <img src={slide.image.src} alt={slide.image.alt} loading={index === 0 ? 'eager' : 'lazy'} className={`pointer-events-none absolute transition-transform duration-500 ${light ? 'drop-shadow-[0_18px_16px_rgba(40,30,10,0.28)]' : 'drop-shadow-[0_14px_26px_rgba(0,0,0,0.55)]'} motion-safe:group-hover/slide:scale-[1.03] ${slide.image.className}`} />
                )}
                <span className={`relative flex h-full flex-col justify-end p-5 pb-5 sm:max-w-[50%] sm:justify-center sm:p-8 lg:pl-16 lg:pr-0 ${light ? 'text-[#061748]' : 'text-white'}`}>
                  <span className={`text-xs font-semibold sm:text-base ${light ? 'text-[#4a5671]' : 'text-[#ffe0a0]'}`}>{slide.eyebrow}</span>
                  <span className="mt-1 text-balance text-[25px] font-extrabold leading-[1.08] tracking-[-0.03em] sm:mt-2 sm:text-[32px] lg:text-[clamp(38px,3.8vw,52px)] lg:leading-[1.04]">{slide.title}</span>
                  {slide.subtitle && <span className={`mt-1.5 max-w-[44ch] text-pretty text-[13px] leading-snug sm:mt-3 sm:text-base lg:text-lg ${slide.countdown ? 'hidden xl:block' : 'sm:hidden lg:block'} ${light ? 'text-[#3b4763]' : 'text-white/85'}`}>{slide.subtitle}</span>}
                  <span className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3 sm:mt-5 lg:mt-6">
                    {slide.countdown && <Countdown />}
                    <span
                      className="inline-flex w-fit items-center gap-3 whitespace-nowrap rounded-full py-1.5 pl-5 pr-1.5 text-sm font-bold shadow-[0_8px_24px_rgba(0,0,0,0.25)] sm:pl-7 sm:text-base lg:text-lg"
                      style={light ? { background: '#061748', color: '#ffffff' } : { background: '#C4D600', color: '#061748' }}
                    >
                      {slide.cta}
                      <span
                        className="flex h-8 w-8 items-center justify-center rounded-full transition-transform group-hover/slide:translate-x-0.5 sm:h-10 sm:w-10"
                        style={light ? { background: '#C4D600', color: '#061748' } : { background: '#061748', color: '#ffffff' }}
                      >
                        <span className="material-symbols-outlined text-[18px] sm:text-[20px]">arrow_forward</span>
                      </span>
                    </span>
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
