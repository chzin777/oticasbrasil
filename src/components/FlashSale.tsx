import React, { useRef, useState } from 'react';
import type { EyewearProduct } from '../types';
import { useNavigate } from '../lib/navigation';
import { photo } from '../lib/photo';
import { flashOfferPath, useCountdown, usePromotions, type FlashOffer } from '../lib/promotions';
import { MobileProductRow } from './MobileProductRow';
import './FlashSale.css';

const pad = (value: number) => String(value).padStart(2, '0');
const money = (value: number) => value.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.');

/* Nome curto da aba: "Saldão de Ofertas 50% OFF Prada& Miumiu (peças selecionadas)" vira "Prada & Miu Miu" */
const shortName = (name: string) => name
  .replace(/\([^)]*\)/g, ' ')
  .replace(/\d+\s*%(\s*off)?/gi, ' ')
  .replace(/sald[ãa]o|ofertas?|rel[âa]mpago/gi, ' ')
  .replace(/\s*&\s*/g, ' & ')
  .replace(/\brayban\b/gi, 'Ray-Ban')
  .replace(/\bmiumiu\b/gi, 'Miu Miu')
  .replace(/^[\s–-]*(d[eao]s?\s+)?[\s–-]*|[\s–-]+$/gi, '')
  .replace(/\s+/g, ' ')
  .trim();

const TimeBoxes: React.FC<{ endsAt: string }> = ({ endsAt }) => {
  const left = useCountdown(endsAt);
  if (left.done) return <span className="text-sm font-bold text-white/80">Oferta encerrada</span>;
  const parts: [string, string][] = [[String(left.days), left.days === 1 ? 'dia' : 'dias'], [pad(left.hours), 'horas'], [pad(left.minutes), 'min'], [pad(left.seconds), 'seg']];
  return (
    <div className="flex items-center gap-2.5 sm:gap-3">
      <span className="text-xs font-semibold leading-tight text-white/75 sm:text-sm">Termina<br className="sm:hidden" /> em</span>
      <div className="flex gap-1.5" role="timer">
        {parts.filter((_, index) => index > 0 || left.days > 0).map(([value, unit]) => (
          <span key={unit} className="flex min-w-[42px] flex-col items-center rounded-lg bg-white px-1.5 py-1 sm:min-w-[50px] sm:py-1.5">
            <span className="text-base font-black leading-none tabular-nums text-[#061748] sm:text-xl">{value}</span>
            <span className="mt-0.5 text-[10px] font-semibold leading-none text-[#45464f]">{unit}</span>
          </span>
        ))}
      </div>
    </div>
  );
};

/* Home: as ofertas relâmpago valendo (marcadas "mostrar na home") em um painel só. Cada oferta é uma aba;
   o título e o botão do rodapé abrem a listagem com todos os produtos da oferta escolhida. */
export const FlashSale: React.FC<{
  /** Produtos de cada oferta, por código da oferta */
  shelves: Map<string, EyewearProduct[]>;
  pixDiscountPercent: number;
  onGoToCheckoutWithProduct: (product: EyewearProduct) => void;
  /** No topo da home: a coluna já tem margem no computador */
  flush?: boolean;
}> = ({ shelves, pixDiscountPercent, onGoToCheckoutWithProduct, flush = false }) => {
  const { flashOffers } = usePromotions();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState<string | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);

  const running = flashOffers
    .map((offer) => ({ offer, items: shelves.get(offer.id) ?? [] }))
    .filter(({ items }) => items.length > 0);
  if (!running.length) return null;
  const active = running.find(({ offer }) => offer.id === chosen) ?? running[0];
  const single = running.length === 1;

  const shorts = running.map(({ offer }) => shortName(offer.name));
  const usable = shorts.every(Boolean) && new Set(shorts).size === shorts.length;
  const labelOf = (index: number) => (usable ? shorts[index] : running[index].offer.name);
  const samePercent = running.every(({ offer }) => offer.discountType === 'percentage' && offer.discountValue === running[0].offer.discountValue);
  const isSaldao = running.every(({ offer }) => /sald[ãa]o/i.test(offer.name));

  const openLink = (offer: FlashOffer) => ({
    href: flashOfferPath(offer.id),
    onClick: (event: React.MouseEvent) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(flashOfferPath(offer.id));
    },
  });

  // Setas do teclado passam de uma aba para a outra
  const onTabKey = (event: React.KeyboardEvent, index: number) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + running.length) % running.length;
    setChosen(running[next].offer.id);
    tabsRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <section aria-label="Ofertas relâmpago" className={`mx-auto w-full max-w-[1440px] ${flush ? 'mt-5 sm:mt-8' : 'sm:px-8 md:px-12'}`}>
      <div className="flash-sale overflow-hidden py-5 sm:rounded-3xl sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 sm:px-0">
          <a {...openLink(active.offer)} className="group min-w-0 text-white">
            <h2 className="flex flex-wrap items-baseline gap-x-2.5 text-[26px] font-black leading-none tracking-tight sm:text-4xl">
              {single ? active.offer.name : (
                <>
                  {isSaldao ? 'Saldão' : 'Ofertas relâmpago'}
                  {samePercent && <span className="text-[#d6e82a]">{running[0].offer.discountValue}% OFF</span>}
                </>
              )}
            </h2>
          </a>
          {active.offer.endsAt && <TimeBoxes endsAt={active.offer.endsAt} />}
        </div>

        {!single && (
          <div ref={tabsRef} role="tablist" aria-label="Escolha a oferta" className="mt-4 flex gap-2 overflow-x-auto px-4 pb-0.5 sm:mt-6 sm:gap-3 sm:px-0 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {running.map(({ offer, items }, index) => {
              const selected = offer.id === active.offer.id;
              return (
                <button
                  key={offer.id}
                  type="button"
                  role="tab"
                  id={`flash-tab-${offer.id}`}
                  aria-selected={selected}
                  aria-controls="flash-panel"
                  tabIndex={selected ? 0 : -1}
                  onKeyDown={(event) => onTabKey(event, index)}
                  onClick={(event) => {
                    setChosen(offer.id);
                    event.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
                  }}
                  className={`flex shrink-0 items-center gap-3 rounded-2xl p-2 pr-4 text-left transition-colors cursor-pointer sm:min-w-0 sm:flex-1 sm:shrink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${selected ? 'bg-[#d6e82a] text-[#061748]' : 'bg-white/10 text-white hover:bg-white/20'}`}
                >
                  <span className="flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white sm:h-14 sm:w-20">
                    <img src={photo(items[0].image, 160)} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-black sm:text-lg">{labelOf(index)}</span>
                    <span className={`block whitespace-nowrap text-[11px] font-semibold sm:text-sm ${selected ? 'text-[#061748]/80' : 'text-white/75'}`}>a partir de R$ {money(Math.min(...items.map((item) => item.price)))}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div id="flash-panel" role={single ? undefined : 'tabpanel'} aria-labelledby={single ? undefined : `flash-tab-${active.offer.id}`} key={active.offer.id} className="flash-sale-row mt-4 sm:mt-5">
          <MobileProductRow bare title="" products={active.items} morePath={flashOfferPath(active.offer.id)} pixDiscountPercent={pixDiscountPercent} className="" onGoToCheckoutWithProduct={onGoToCheckoutWithProduct} />
        </div>

        <div className="mt-3 px-4 text-center sm:mt-5 sm:px-0">
          <a {...openLink(active.offer)} className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-7 py-3 text-sm font-black text-[#061748] transition-colors hover:bg-[#d6e82a] sm:w-auto">
            {`Ver todas as ofertas${single ? '' : ` ${labelOf(running.indexOf(active))}`}`}
            <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
          </a>
        </div>
      </div>
    </section>
  );
};
