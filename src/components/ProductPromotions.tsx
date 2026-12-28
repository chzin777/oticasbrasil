import React, { useMemo, useState } from 'react';
import type { EyewearProduct, OrderItem } from '../types';
import { useCatalogProducts } from '../lib/siteStore';
import { evaluateFreeShipping, flashOfferPath, FreeShippingConfig, matchesScope, useCountdown, usePromotions } from '../lib/promotions';
import { useNavigate } from '../lib/navigation';
import { ProductCardImage } from './ProductCardImage';

const brl = (value: number) => `R$ ${value.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}`;
const pad = (value: number) => String(value).padStart(2, '0');

/* Frete grátis só com este produto, ou a partir de qual valor (null = produto fora da regra) */
export const productFreeShipping = (config: FreeShippingConfig, product: EyewearProduct) => {
  if (!config.enabled) return null;
  if (!matchesScope(product, config.include, true) || matchesScope(product, config.exclude, false)) return null;
  const alone = evaluateFreeShipping(config, [{ product, quantity: 1, unitPrice: product.price }]);
  return { alone: alone.applies, minSubtotal: config.minSubtotal, minItems: config.minItems, states: config.states };
};

/* Selo "Frete grátis" dos cards */
export const useFreeShippingBadge = () => {
  const { freeShipping } = usePromotions();
  return (product: EyewearProduct) => productFreeShipping(freeShipping, product)?.alone === true;
};

/* Contagem regressiva no formato 02d 13:05:09 */
export const Countdown: React.FC<{ endsAt: string; className?: string }> = ({ endsAt, className = '' }) => {
  const left = useCountdown(endsAt);
  if (left.done) return <span className={className}>encerrada</span>;
  return (
    <span className={`tabular-nums ${className}`}>
      {left.days > 0 ? `${left.days}d ` : ''}{pad(left.hours)}:{pad(left.minutes)}:{pad(left.seconds)}
    </span>
  );
};

/* Barra "X% vendido" das ofertas relâmpago com limite de unidades */
export const FlashSoldBar: React.FC<{ offer: NonNullable<EyewearProduct['flashOffer']>; light?: boolean; className?: string }> = ({ offer, light = false, className = '' }) => {
  if (!offer.units || offer.remaining === null) return null;
  const percent = Math.min(100, Math.max(0, Math.round(((offer.units - offer.remaining) / offer.units) * 100)));
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div className={`h-2 flex-1 overflow-hidden rounded-full ${light ? 'bg-white/30' : 'bg-[#fde2df]'}`}>
        <div className={`h-full rounded-full ${light ? 'bg-white' : 'bg-gradient-to-r from-[#e8392f] to-[#f7915e]'}`} style={{ width: `${Math.max(percent, 4)}%` }} />
      </div>
      <span className={`shrink-0 text-[11px] font-bold ${light ? 'text-white' : 'text-[#e8392f]'}`}>{percent}% vendido</span>
    </div>
  );
};

/* Desconto total do produto em oferta: mesma conta do "% OFF" ao lado do preço antigo */
const offerPercent = (product: EyewearProduct) => (product.originalPrice && product.originalPrice > product.price
  ? Math.round((1 - product.price / product.originalPrice) * 100)
  : 0);

/* Faixa da oferta relâmpago no preço do produto */
export const FlashOfferBanner: React.FC<{ product: EyewearProduct }> = ({ product }) => {
  const offer = product.flashOffer;
  if (!offer) return null;
  const percent = offerPercent(product);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-gradient-to-r from-[#e8392f] to-[#f7915e] px-3 py-2 text-white">
      <span className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wide">
        <span className="material-symbols-outlined text-[18px]">bolt</span>
        {offer.name}
        {percent > 0 && <span className="shrink-0 rounded-md bg-white px-2 py-0.5 text-sm text-[#c9281f]">{percent}% OFF</span>}
      </span>
      <span className="flex items-center gap-2 text-xs font-bold">
        {offer.remaining !== null && <span className="rounded-full bg-white/20 px-2 py-0.5">Restam {offer.remaining}</span>}
        <span className="flex items-center gap-1">
          <span className="material-symbols-outlined text-[16px]">timer</span>
          Termina em <Countdown endsAt={offer.endsAt} className="font-black" />
        </span>
      </span>
      <FlashSoldBar offer={offer} light className="w-full" />
    </div>
  );
};

/* Linha de frete grátis perto do "Calcular frete" */
export const ProductFreeShippingNote: React.FC<{ product: EyewearProduct }> = ({ product }) => {
  const { freeShipping } = usePromotions();
  const rule = productFreeShipping(freeShipping, product);
  if (!rule) return null;
  const region = rule.states.length ? ` para ${rule.states.join(', ')}` : '';
  const condition = [
    rule.minSubtotal > 0 ? `acima de ${brl(rule.minSubtotal)}` : '',
    rule.minItems > 1 ? `a partir de ${rule.minItems} itens` : '',
  ].filter(Boolean).join(' e ');
  return (
    <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-700">
      <span className="material-symbols-outlined text-[18px]">local_shipping</span>
      {rule.alone ? `Frete grátis${region}` : `Frete grátis nas compras ${condition}${region}`}
    </p>
  );
};

/* Avise-me se baixar o preço: logado inscreve com o e-mail da conta; sem conta pede o e-mail */
export const PriceAlertButton: React.FC<{ productId: string }> = ({ productId }) => {
  const [state, setState] = useState<'idle' | 'ask' | 'sending' | 'done'>('idle');
  const [email, setEmail] = useState('');
  const [doneEmail, setDoneEmail] = useState('');
  const [error, setError] = useState<string | null>(null);

  const send = async (withEmail: string) => {
    setState('sending');
    setError(null);
    try {
      const response = await fetch('/api/store/price-alerts', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId, email: withEmail }),
      });
      const result = await response.json().catch(() => ({})) as { error?: string; email?: string; needsEmail?: boolean };
      if (result.needsEmail) {
        setState('ask');
        return;
      }
      if (!response.ok) throw new Error(result.error || 'Não foi possível registrar o aviso.');
      setDoneEmail(result.email || withEmail);
      setState('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tente novamente.');
      setState(withEmail ? 'ask' : 'idle');
    }
  };

  if (state === 'done') {
    return (
      <p className="flex items-center gap-1.5 text-[11px] text-emerald-700">
        <span className="material-symbols-outlined text-[16px]">mark_email_read</span>
        Avisaremos em <strong>{doneEmail}</strong> se o preço baixar.
      </p>
    );
  }

  if (state === 'ask') {
    return (
      <form
        onSubmit={(event) => { event.preventDefault(); void send(email.trim()); }}
        className="flex flex-col gap-1.5"
      >
        <div className="flex gap-2">
          <input
            type="email"
            required
            autoFocus
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Seu e-mail para o aviso"
            className="min-w-0 flex-1 rounded-lg border border-[#e0e3e5] bg-white px-3 py-2 text-xs focus:outline-none focus:border-[#061748]"
          />
          <button type="submit" className="shrink-0 rounded-lg bg-[#061748] px-3 py-2 text-[11px] font-black text-white hover:bg-[#0a2470] cursor-pointer">
            Avisar
          </button>
        </div>
        {error && <p className="text-[11px] text-red-600">{error}</p>}
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={state === 'sending'}
        onClick={() => void send('')}
        className="flex w-fit items-center gap-1 text-[11px] font-bold text-[#4156b8] hover:underline cursor-pointer disabled:opacity-60"
      >
        <span className="material-symbols-outlined text-[16px]">trending_down</span>
        {state === 'sending' ? 'Registrando...' : 'Avise-me se baixar o preço'}
      </button>
      {error && <p className="text-[11px] text-red-600">{error}</p>}
    </div>
  );
};

const isLensCleaner = (product: EyewearProduct) => /limpa[\s-]*lentes|lens wipes/i.test(product.name);

/* Compre junto: kits do painel que têm este produto, com o preço do kit e um botão para comprar tudo.
   Produto sem kit sugere o limpa lentes, sem desconto */
export const BuyTogether: React.FC<{
  product: EyewearProduct;
  pixDiscountPercent: number;
  onBuy: (items: OrderItem[]) => void;
  onSelectProduct?: (product: EyewearProduct) => void;
  style?: React.CSSProperties;
}> = ({ product, pixDiscountPercent, onBuy, onSelectProduct, style }) => {
  const { kits } = usePromotions();
  const { products } = useCatalogProducts();
  const options = useMemo(() => {
    const byId = new Map(products.map((item) => [item.id, item]));
    const inStock = (item: EyewearProduct) => item.stockByStore === undefined || (item.stock ?? 0) > 0;
    const fromKits = kits
      .filter((kit) => kit.active && kit.items.some((item) => item.productId === product.id))
      .map((kit) => {
        const lines = kit.items.map((item) => ({ product: item.productId === product.id ? product : byId.get(item.productId), quantity: item.quantity }));
        // Kit só aparece com todos os produtos à venda e com estoque
        if (lines.some((line) => !line.product || (line.product.stockByStore !== undefined && (line.product.stock ?? 0) < line.quantity))) return null;
        const full = lines.reduce((sum, line) => sum + line.product!.price * line.quantity, 0);
        const discount = kit.discountType === 'fixed' ? Math.min(full, kit.discountValue) : full * kit.discountValue / 100;
        return { id: kit.id, name: kit.name, lines: lines as { product: EyewearProduct; quantity: number }[], full, price: Math.max(0, full - discount) };
      })
      .filter((option): option is NonNullable<typeof option> => !!option);
    if (fromKits.length || isLensCleaner(product) || !inStock(product)) return fromKits;
    // Sem kit no painel: sugere o limpa lentes da loja, pelo preço normal
    const cleaner = products.filter((item) => isLensCleaner(item) && inStock(item)).sort((a, b) => a.price - b.price)[0];
    if (!cleaner) return [];
    const full = product.price + cleaner.price;
    return [{ id: 'limpa-lentes', name: 'Leve junto e cuide das lentes', lines: [{ product, quantity: 1 }, { product: cleaner, quantity: 1 }], full, price: full }];
  }, [kits, products, product]);

  if (!options.length) return null;

  const buy = (lines: { product: EyewearProduct; quantity: number }[]) => onBuy(lines.map(({ product: item, quantity }) => {
    const hasCalibre = !!item.calibre && item.calibre !== 'N/A';
    return {
      id: item.id,
      name: item.name,
      subtitle: hasCalibre ? `${item.colorName} • Calibre ${item.calibre}` : item.colorName,
      color: item.colorName,
      size: item.calibre,
      lensType: '',
      price: item.price,
      image: item.image,
      quantity,
    };
  }));

  return (
    <section style={style} className="mt-8 flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <span className="material-symbols-outlined text-[#4156b8] text-[20px]">redeem</span>
        <h2 className="text-lg font-bold text-[#061748]">Compre junto</h2>
      </div>
      {options.map(({ id, name, lines, full, price }) => (
        <div key={id} className="flex flex-col gap-4 rounded-2xl border border-[#eceef0] bg-white p-4 sm:p-5 lg:flex-row lg:items-center">
          <div className="flex flex-1 flex-wrap items-center gap-2 sm:gap-3">
            {lines.map(({ product: item, quantity }, index) => (
              <React.Fragment key={item.id}>
                {index > 0 && <span className="material-symbols-outlined text-[22px] text-[#9ca3af]">add</span>}
                <button
                  type="button"
                  onClick={() => item.id !== product.id && onSelectProduct?.(item)}
                  className={`flex w-[120px] flex-col gap-1.5 text-left ${item.id !== product.id ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  <span className="relative block aspect-[4/3] overflow-hidden rounded-xl border border-[#eceef0] bg-white">
                    <ProductCardImage product={item} />
                    {quantity > 1 && <span className="absolute right-1.5 top-1.5 rounded-full bg-[#061748] px-1.5 py-0.5 text-[10px] font-black text-white">{quantity}x</span>}
                  </span>
                  <span className="line-clamp-2 text-[11px] font-bold leading-tight text-[#061748]">{item.name}</span>
                  <span className="text-[11px] text-[#45464f]">{brl(item.price)}</span>
                </button>
              </React.Fragment>
            ))}
          </div>
          <div className="flex shrink-0 flex-col gap-1.5 lg:w-56">
            <p className="text-xs font-bold text-[#45464f]">{name}</p>
            {full > price && <p className="text-[11px] text-[#8a8d96] line-through">De {brl(full)}</p>}
            <p className="text-xl font-black text-[#061748]">
              {brl(price * (1 - pixDiscountPercent / 100))} <span className="text-[10px] font-bold text-[#45464f]">no Pix</span>
            </p>
            <p className="text-[11px] text-[#45464f]">ou {brl(price)} no cartão{full > price && ` · economize ${brl(full - price)}`}</p>
            <button
              type="button"
              onClick={() => buy(lines)}
              className="mt-1 w-full rounded-xl bg-[#061748] py-3 text-xs font-black text-white hover:bg-[#0a2470] active:scale-[0.98] transition-all cursor-pointer"
            >
              {full > price ? 'Comprar o kit' : 'Comprar os dois'}
            </button>
          </div>
        </div>
      ))}
    </section>
  );
};

/* Linhas extras dos cards: oferta relâmpago com contador e frete grátis */
export const CardPromoLines: React.FC<{ product: EyewearProduct; className?: string }> = ({ product, className = '' }) => {
  const freeShipping = useFreeShippingBadge()(product);
  if (!product.flashOffer && !freeShipping) return null;
  const percent = offerPercent(product);
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      {product.flashOffer && (
        <p className="flex flex-wrap items-center gap-1 text-[11px] font-bold text-[#e8392f]">
          <span className="material-symbols-outlined text-[15px]">bolt</span>
          {percent > 0 && <span className="rounded bg-[#c9281f] px-1.5 py-0.5 font-black text-white">{percent}% OFF</span>}
          Termina em <Countdown endsAt={product.flashOffer.endsAt} />
          {product.flashOffer.remaining !== null && <span className="font-semibold text-[#45464f]">· restam {product.flashOffer.remaining}</span>}
        </p>
      )}
      {product.flashOffer && <FlashSoldBar offer={product.flashOffer} />}
      {freeShipping && (
        <p className="flex items-center gap-1 text-[11px] font-bold text-[#00a650]">
          <span className="material-symbols-outlined text-[15px]">local_shipping</span>
          Frete grátis
        </p>
      )}
    </div>
  );
};

/* Home: uma faixa por oferta relâmpago valendo (marcada "mostrar na home"), com contador */
export const FlashOfferShelves: React.FC<{
  products: EyewearProduct[];
  renderShelf: (offerId: string, products: EyewearProduct[]) => React.ReactNode;
  /** No topo da home: a coluna já tem margem no computador */
  flush?: boolean;
}> = ({ products, renderShelf, flush = false }) => {
  const { flashOffers } = usePromotions();
  const navigate = useNavigate();
  const running = flashOffers
    .filter((offer) => offer.showOnHome)
    .map((offer) => ({ offer, items: products.filter((product) => product.flashOffer?.id === offer.id) }))
    .filter(({ items }) => items.length > 0);
  if (!running.length) return null;
  return (
    <div className={`flex flex-col ${flush ? 'mt-5 gap-6 sm:mt-8 sm:gap-10' : 'gap-12'}`}>
      {running.map(({ offer, items }) => (
        <div key={offer.id} className="flex flex-col gap-4">
          <div className={`max-w-[1440px] w-full mx-auto ${flush ? 'px-3 sm:px-0' : 'px-4 sm:px-8 md:px-12'}`}>
            {/* A faixa inteira abre a listagem só com os produtos da oferta */}
            <a
              href={flashOfferPath(offer.id)}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                navigate(flashOfferPath(offer.id));
              }}
              className="group flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-[#e8392f] to-[#f7915e] px-5 py-4 text-white shadow-lg shadow-[#e8392f]/20 transition-shadow hover:shadow-xl hover:shadow-[#e8392f]/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#061748]"
            >
              <h2 className="flex items-center gap-2 text-xl sm:text-2xl font-black tracking-tight">
                <span className="material-symbols-outlined text-[28px]">bolt</span>
                {offer.name}
                <span className="material-symbols-outlined text-[22px] transition-transform group-hover:translate-x-1">arrow_forward</span>
              </h2>
              {offer.endsAt && (
                <p className="flex items-center gap-2 text-sm font-bold">
                  <span className="material-symbols-outlined text-[20px]">timer</span>
                  Termina em
                  <Countdown endsAt={offer.endsAt} className="rounded-lg bg-white/20 px-2.5 py-1 text-base font-black" />
                </p>
              )}
            </a>
          </div>
          {renderShelf(offer.id, items)}
        </div>
      ))}
    </div>
  );
};
