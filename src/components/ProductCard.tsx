import React from 'react';
import { CardPromoLines } from './ProductPromotions';
import { EyewearProduct } from '../types';
import { useCardInstallmentPlan } from '../lib/storeSettings';
import { ProductCardImage } from './ProductCardImage';
import { WishlistButton } from './WishlistContext';
import { CompareButton } from './CompareContext';

/* Círculos das cores disponíveis do modelo + "N cores disponíveis" (em todo card) */
export const VariantSwatches: React.FC<{ product: EyewearProduct; className?: string }> = ({ product, className = '' }) => {
  if (!product.variantSwatches?.length) return null;
  return (
          <div className={`flex items-center gap-2 ${className}`} title={product.variantSwatches!.map((s) => s.name).join(', ')}>
            <div className="flex -space-x-1">
              {product.variantSwatches!.slice(0, 5).map((swatch) => (
                <span
                  key={swatch.name}
                  className="h-4 w-4 rounded-full border-2 border-white ring-1 ring-[#d5d9e2]"
                  style={swatch.hex
                    ? { backgroundColor: swatch.hex }
                    : { backgroundImage: `url("${swatch.image}")`, backgroundSize: 'cover', backgroundPosition: 'center' }}
                />
              ))}
            </div>
            <span className="text-[11px] font-semibold text-[#4156b8]">
              {product.variantSwatches!.length} {product.variantSwatches!.length === 1 ? 'cor disponível' : 'cores disponíveis'}
            </span>
          </div>
  );
};

const brl = (value: number) => value.toFixed(2).replace('.', ',');

/* Card de produto da loja (home e listagens): foto com troca no mouse, desconto em destaque, preço no PIX,
   parcelamento, "Comprar Agora" e carrinho. A largura vem de className (fileira da home ou grade da listagem). */
export const ProductCard: React.FC<{
  product: EyewearProduct;
  pixDiscountPercent: number;
  onSelectProduct: (product: EyewearProduct) => void;
  onGoToCheckoutWithProduct: (product: EyewearProduct) => void;
  className?: string;
  /** Favoritar e comparar sobre a foto (listagens) */
  showListActions?: boolean;
}> = ({ product, pixDiscountPercent, onSelectProduct, onGoToCheckoutWithProduct, className = '', showListActions = false }) => {
  const cardPlan = useCardInstallmentPlan();
  const original = product.originalPrice || product.price;
  const pixPrice = product.price * (1 - pixDiscountPercent / 100);
  const discountPct = original > product.price ? Math.round(((original - product.price) / original) * 100) : 0;
  const plan = cardPlan(product.price);
  if (showListActions) {
    // Listagens: no celular a linha horizontal (estilo Mercado Livre); do tablet para cima, o card normal
    return (
      <>
        <MobileListRow
          product={product}
          original={original}
          pixPrice={pixPrice}
          plan={plan}
          onSelectProduct={onSelectProduct}
          onGoToCheckoutWithProduct={onGoToCheckoutWithProduct}
        />
        <GridCard {...{ product, original, pixPrice, discountPct, plan, onSelectProduct, onGoToCheckoutWithProduct, showListActions }} className={`hidden sm:flex ${className}`} />
      </>
    );
  }
  return <GridCard {...{ product, original, pixPrice, discountPct, plan, onSelectProduct, onGoToCheckoutWithProduct, showListActions }} className={`flex ${className}`} />;
};

type CardPlan = ReturnType<ReturnType<typeof useCardInstallmentPlan>>;
interface CardParts {
  product: EyewearProduct;
  original: number;
  pixPrice: number;
  plan: CardPlan;
  onSelectProduct: (product: EyewearProduct) => void;
  onGoToCheckoutWithProduct: (product: EyewearProduct) => void;
}

/* Preço com centavos sobrescritos, como no Mercado Livre: R$ 314⁹⁹ */
const PriceSplit: React.FC<{ value: number }> = ({ value }) => {
  const [reais, cents] = brl(value).split(',');
  return (
    <span className="text-[22px] font-normal leading-none text-[#191c1e]">
      R$ {reais}<sup className="ml-0.5 text-[11px] align-[0.6em]">{cents}</sup>
    </span>
  );
};

/* Linha horizontal do celular: foto à esquerda, informações à direita */
const MobileListRow: React.FC<CardParts> = ({ product, original, pixPrice, plan, onSelectProduct, onGoToCheckoutWithProduct }) => {
  const pixOff = original > pixPrice ? Math.round(((original - pixPrice) / original) * 100) : 0;
  const colors = product.variantSwatches?.length ?? 0;
  return (
    <div className="group flex gap-3 border-b border-[#eceef0] bg-white px-3 py-4 sm:hidden" onClick={() => onSelectProduct(product)}>
      <div className="relative w-[42%] shrink-0 self-start">
        <div className="relative aspect-square overflow-hidden rounded-lg bg-white">
          <ProductCardImage product={product} className="h-full w-full object-contain" />
        </div>
        <WishlistButton productId={product.id} className="absolute right-1 top-1 !opacity-100 !shadow-none !bg-white/80" />
        {colors > 1 && (
          <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-full bg-white/95 px-1.5 py-0.5 text-[11px] font-semibold text-[#45464f] shadow-sm">
            <span className="h-3 w-3 rounded-full" style={{ background: 'conic-gradient(#e53935, #fdd835, #43a047, #1e88e5, #8e24aa, #e53935)' }} />
            {colors}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        {product.badge && (
          <span className="mb-1.5 self-start rounded bg-[#4156b8] px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">{product.badge}</span>
        )}
        <h3 className="line-clamp-2 text-[15px] leading-snug text-[#191c1e]">{product.name}</h3>
        <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-[#45464f]">{product.brand}</p>
        {original > pixPrice && <p className="mt-2 text-xs text-[#8a8d96] line-through">R$ {brl(original)}</p>}
        <div className={`${original > pixPrice ? 'mt-0.5' : 'mt-2'} flex flex-wrap items-center gap-x-1.5 gap-y-1`}>
          <PriceSplit value={pixPrice} />
          {pixOff > 0 && <span className="rounded bg-[#00a650] px-1 py-0.5 text-[11px] font-bold leading-none text-white">{pixOff}% OFF</span>}
          <span className="text-[12px] font-semibold text-[#00a650]">no Pix</span>
        </div>
        {plan && (
          <p className="mt-1 text-[12px] leading-snug text-[#45464f]">
            ou R$ {brl(product.price)} em <span className="text-[#00a650]">{plan.count}x R$ {plan.value} sem juros</span>
          </p>
        )}
        <CardPromoLines product={product} className="mt-1.5" />
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onGoToCheckoutWithProduct(product); }}
            className="flex-1 rounded-lg bg-[#061748] py-2 text-xs font-bold text-white active:scale-95 transition-all cursor-pointer"
          >
            Comprar Agora
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onSelectProduct(product); }}
            aria-label={`Ver ${product.name}`}
            className="flex items-center justify-center rounded-lg border border-[#061748] px-3 text-[#061748] active:scale-95 cursor-pointer"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg>
          </button>
        </div>
      </div>
    </div>
  );
};

/* Card vertical (home e listagens a partir do tablet) */
const GridCard: React.FC<CardParts & { discountPct: number; showListActions: boolean; className: string }> = ({
  product, original, pixPrice, discountPct, plan, onSelectProduct, onGoToCheckoutWithProduct, showListActions, className,
}) => {
  return (
    <div className={`group bg-white rounded-2xl overflow-hidden border border-[#eceef0] hover:border-[#C4D600]/40 hover:shadow-xl transition-all duration-300 flex-col ${className}`}>
      <div className="aspect-[4/3] overflow-hidden bg-[#eceef0] relative cursor-pointer" onClick={() => onSelectProduct(product)}>
        {discountPct > 0 && (
          <span className="absolute top-3 left-3 z-10 flex items-baseline gap-1 rounded-lg bg-[#C4D600] px-2.5 py-1 text-[#061748] shadow-md ring-2 ring-white">
            <span className="text-[15px] font-black leading-none">-{discountPct}%</span>
            <span className="text-[9px] font-black uppercase tracking-wider leading-none">OFF</span>
          </span>
        )}
        {product.badge && (
          <span className={`absolute ${discountPct > 0 ? 'top-12' : 'top-3'} left-3 z-10 bg-[#061748] text-white text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full shadow-md`}>
            {product.badge}
          </span>
        )}
        <ProductCardImage product={product} />
        {showListActions && (
          <>
            <WishlistButton productId={product.id} className="absolute bottom-2 right-2" />
            <CompareButton productId={product.id} className="absolute bottom-2 right-12" />
          </>
        )}
      </div>
      <div className="p-5 flex flex-col flex-1">
        <p className="text-[10px] text-[#45464f] mb-1 uppercase tracking-wide">{product.brand}</p>
        <h3
          className="text-base font-bold text-[#061748] mb-3 truncate cursor-pointer hover:text-[#4156b8] transition-colors"
          onClick={() => onSelectProduct(product)}
        >
          {product.name}
        </h3>
        <VariantSwatches product={product} className="-mt-1 mb-3" />
        <div className="mt-auto space-y-2">
          {discountPct > 0 && (
            <p className="text-xs text-[#8a8d96] line-through">De R$ {brl(original)}</p>
          )}
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-black text-[#061748]">R$ {brl(pixPrice)}</span>
            <span className="text-[11px] text-[#45464f]">à vista no PIX</span>
          </div>
          {plan && (
            <p className="text-xs text-[#4156b8] font-semibold">ou {plan.count}x de R$ {plan.value} sem juros</p>
          )}
          <CardPromoLines product={product} />
          <div className="flex gap-2 pt-3">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onGoToCheckoutWithProduct(product); }}
              className="flex-[2] bg-[#061748] text-white text-sm font-bold py-3 rounded-lg hover:bg-[#0a2060] active:scale-95 transition-all cursor-pointer"
            >
              Comprar Agora
            </button>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onSelectProduct(product); }}
              aria-label={`Ver ${product.name}`}
              className="flex items-center justify-center p-3 border border-[#061748] text-[#061748] rounded-lg hover:bg-[#061748] hover:text-white active:scale-95 transition-all cursor-pointer"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
