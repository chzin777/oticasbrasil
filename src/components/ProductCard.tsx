import React, { useState } from 'react';
import { CardPromoLines } from './ProductPromotions';
import { EyewearProduct } from '../types';
import { useCardInstallmentPlan } from '../lib/storeSettings';
import { useSalesBadge } from '../lib/salesStats';
import { ProductCardImage } from './ProductCardImage';
import { WishlistButton } from './WishlistContext';
import { CompareButton } from './CompareContext';
import { photo } from '../lib/photo';
import { isSoldOut } from '../lib/variants';
import { useIsWide } from '../lib/useMedia';
import { useProductImpression } from '../lib/track';

/* Círculos das cores disponíveis do modelo + "N cores disponíveis" (só com 2 cores ou mais).
   Mouse sobre a bolinha mostra a foto daquela cor no card (onPreview). */
export const VariantSwatches: React.FC<{ product: EyewearProduct; className?: string; onPreview?: (image: string | null) => void }> = ({ product, className = '', onPreview }) => {
  if ((product.variantSwatches?.length ?? 0) < 2) return null;
  return (
          <div className={`flex items-center gap-2 ${className}`} title={product.variantSwatches!.map((s) => s.name).join(', ')} onMouseLeave={() => onPreview?.(null)}>
            <div className="flex -space-x-1">
              {product.variantSwatches!.slice(0, 5).map((swatch) => (
                <span
                  key={swatch.name}
                  onMouseEnter={() => onPreview?.(swatch.image || null)}
                  className="h-4 w-4 rounded-full border-2 border-white ring-1 ring-[#d5d9e2] transition-transform hover:z-10 hover:scale-125"
                  style={swatch.hex
                    ? { backgroundColor: swatch.hex }
                    : { backgroundImage: `url("${photo(swatch.image, 160)}")`, backgroundSize: 'cover', backgroundPosition: 'center' }}
                />
              ))}
            </div>
            <span className="text-[11px] font-semibold text-[#4156b8]">
              {product.variantSwatches!.length} {product.variantSwatches!.length === 1 ? 'cor disponível' : 'cores disponíveis'}
            </span>
          </div>
  );
};

const brl = (value: number) => value.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.');

/* Card de produto da loja (home e listagens): foto com troca no mouse, selo do Pix, preço antigo com % de desconto,
   preço atual, preço no Pix em verde, parcelamento e os botões "Comprar Agora" e sacola (adiciona sem sair da página). A largura vem de className. */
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
  const isWide = useIsWide();
  const original = product.originalPrice && product.originalPrice > product.price ? product.originalPrice : product.price;
  const pixPrice = product.price * (1 - pixDiscountPercent / 100);
  const discountPct = original > product.price ? Math.round(((original - product.price) / original) * 100) : 0;
  const plan = cardPlan(product.price);
  const parts = { product, original, pixPrice, pixDiscountPercent, discountPct, plan, onSelectProduct, onGoToCheckoutWithProduct };
  if (showListActions) {
    // Listagens: no celular a linha horizontal (estilo Mercado Livre); do tablet para cima, o card normal
    return isWide
      ? <GridCard {...parts} showListActions={showListActions} className={`offscreen-card flex ${className}`} />
      : <MobileListRow {...parts} />;
  }
  return <GridCard {...parts} showListActions={showListActions} className={`flex ${className}`} />;
};

type CardPlan = ReturnType<ReturnType<typeof useCardInstallmentPlan>>;
interface CardParts {
  product: EyewearProduct;
  original: number;
  pixPrice: number;
  pixDiscountPercent: number;
  discountPct: number;
  plan: CardPlan;
  onSelectProduct: (product: EyewearProduct) => void;
  onGoToCheckoutWithProduct: (product: EyewearProduct) => void;
}

/* Botão da sacola no card: a loja (App) ouve o evento, coloca o produto na sacola e abre a sacola */
export const ADD_TO_BAG_EVENT = 'oticas:add-to-bag';
const addToBag = (product: EyewearProduct) => {
  window.dispatchEvent(new CustomEvent<EyewearProduct>(ADD_TO_BAG_EVENT, { detail: product }));
};

/* Selo "Mais vendido" (top 10 do último mês, todas as cores do modelo somadas) */
const BestSellerBadge: React.FC<{ product: EyewearProduct }> = ({ product }) => {
  const { bestSeller } = useSalesBadge(product);
  return bestSeller
    ? <span className="self-start rounded-md bg-[#F7915E] px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-white">Mais vendido</span>
    : null;
};

/* Selo "+5% OFF PIX" acima do nome */
const PixBadge: React.FC<{ percent: number }> = ({ percent }) => (
  percent > 0
    ? <span className="self-start rounded-md bg-[#00a650] px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-white">+{percent}% OFF PIX</span>
    : null
);

/* Selo do estoque atual do ERP: "Esgotado" ou "Últimas unidades" (entre 1 e 3; o servidor marca lowStock) */
const LowStockBadge: React.FC<{ product: EyewearProduct; small?: boolean }> = ({ product, small = false }) => (
  isSoldOut(product)
    ? <span className="self-start rounded-md bg-[#eceef0] px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-[#45464f]">Esgotado</span>
    : product.lowStock
    ? <span className={`self-start rounded-md bg-[#4156b8] font-black uppercase tracking-wide text-white ${small ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'}`}>Últimas unidades</span>
    : null
);

/* Estrelas das avaliações: só aparecem quando o produto já tem avaliação */
const CardStars: React.FC<{ value: number; count: number }> = ({ value, count }) => (count > 0 ? (
  <span className="flex items-center" aria-label={`${value.toFixed(1)} de 5 estrelas`}>
    {[1, 2, 3, 4, 5].map((star) => (
      <span
        key={star}
        aria-hidden="true"
        className="material-symbols-outlined text-[#f5b301]"
        style={{ fontSize: 17, fontVariationSettings: `'FILL' ${value >= star - 0.5 ? 1 : 0}` }}
      >
        star
      </span>
    ))}
  </span>
) : null);

/* Preços: antigo riscado + % de desconto, preço atual, preço no Pix em verde e parcelamento */
const CardPrices: React.FC<Pick<CardParts, 'product' | 'original' | 'pixPrice' | 'pixDiscountPercent' | 'discountPct' | 'plan'>> = ({
  product, original, pixPrice, pixDiscountPercent, discountPct, plan,
}) => (
  <div className="flex flex-col gap-1.5">
    {discountPct > 0 && (
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-[#8a8d96] line-through">R$ {brl(original)}</span>
        <span className="min-w-[56px] rounded-md bg-[#C4D600] px-2 py-0.5 text-center text-xs font-black text-[#061748]">{discountPct}%</span>
      </div>
    )}
    <span className="text-[22px] font-black leading-tight text-[#061748]">R$ {brl(product.price)}</span>
    {pixDiscountPercent > 0 && (
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md border border-[#00a650]/40 bg-[#e8f8ee] px-2 py-0.5 text-sm font-black text-[#00a650]">R$ {brl(pixPrice)}</span>
        <span className="text-sm text-[#45464f]">no Pix ({pixDiscountPercent}%)</span>
      </div>
    )}
    {plan && (
      <p className="text-sm text-[#45464f]">ou <strong className="text-[#061748]">{plan.count}x de R$ {plan.value}</strong> no crédito</p>
    )}
  </div>
);

/* Linha horizontal do celular: foto à esquerda, informações à direita */
const MobileListRow: React.FC<CardParts> = (parts) => {
  const { product, onSelectProduct } = parts;
  const colors = product.variantSwatches?.length ?? 0;
  const cardRef = useProductImpression<HTMLDivElement>(product.id);
  return (
    <div ref={cardRef} data-product-card={product.id} className="offscreen-card group flex gap-3 border-b border-[#eceef0] bg-white px-3 py-4 sm:hidden" onClick={() => onSelectProduct(product)}>
      <div className="relative w-[52%] shrink-0 self-start">
        <div className="relative aspect-square overflow-hidden rounded-lg bg-white">
          <ProductCardImage product={product} className="" ratio={1} />
        </div>
        <WishlistButton productId={product.id} className="absolute right-1 top-1 !opacity-100 !shadow-none !bg-white/80" />
        {colors > 1 && (
          <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-full bg-white/95 px-1.5 py-0.5 text-[11px] font-semibold text-[#45464f] shadow-sm">
            <span className="h-3 w-3 rounded-full" style={{ background: 'conic-gradient(#e53935, #fdd835, #43a047, #1e88e5, #8e24aa, #e53935)' }} />
            {colors}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap gap-1.5 empty:hidden">
          <BestSellerBadge product={product} />
          <PixBadge percent={parts.pixDiscountPercent} />
          <LowStockBadge product={product} />
        </div>
        {product.badge && (
          <span className="self-start rounded bg-[#4156b8] px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">{product.badge}</span>
        )}
        <h3 className="line-clamp-2 text-[15px] font-bold leading-snug text-[#061748]">{product.name}</h3>
        <CardStars value={product.rating || 0} count={product.reviewCount || 0} />
        <CardPrices {...parts} />
        <CardPromoLines product={product} />
        <div className="mt-1.5 flex gap-2">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onSelectProduct(product); }}
            className={`flex-1 rounded-lg py-2 text-xs font-bold active:scale-95 transition-all cursor-pointer ${isSoldOut(product) ? 'border border-[#061748] text-[#061748]' : 'bg-[#061748] text-white'}`}
          >
            {isSoldOut(product) ? 'Avise-me quando chegar' : 'Comprar Agora'}
          </button>
          {!isSoldOut(product) && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); addToBag(product); }}
            aria-label={`Adicionar ${product.name} à sacola`}
            title="Adicionar à sacola"
            className="flex items-center justify-center rounded-lg border border-[#061748] px-3 text-[#061748] active:scale-95 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">shopping_bag</span>
          </button>
          )}
        </div>
      </div>
    </div>
  );
};

/* Card vertical (home e listagens a partir do tablet) */
const GridCard: React.FC<CardParts & { showListActions: boolean; className: string }> = (props) => {
  const { product, onSelectProduct, showListActions, className } = props;
  const [preview, setPreview] = useState<string | null>(null);
  const cardRef = useProductImpression<HTMLDivElement>(product.id);
  return (
    <div ref={cardRef} data-product-card={product.id} className={`group bg-white rounded-2xl overflow-hidden border border-[#eceef0] hover:border-[#C4D600]/40 hover:shadow-xl transition-all duration-300 flex-col ${className}`}>
      <div className="aspect-[4/3] overflow-hidden bg-white relative cursor-pointer" onClick={() => onSelectProduct(product)}>
        <ProductCardImage product={product} preview={preview} />
        <WishlistButton productId={product.id} className="absolute top-2 right-2 z-[2]" />
        {showListActions && <CompareButton productId={product.id} className="absolute bottom-2 right-2 z-[2]" />}
      </div>
      <div className="px-5 pb-5 pt-3 flex flex-col flex-1 gap-2">
        <div className="flex flex-wrap gap-1.5 empty:hidden">
          <BestSellerBadge product={product} />
          <PixBadge percent={props.pixDiscountPercent} />
          <LowStockBadge product={product} />
        </div>
        {product.badge && (
          <span className="self-start bg-[#061748] text-white text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full">
            {product.badge}
          </span>
        )}
        <h3
          className="text-[15px] font-bold leading-snug text-[#061748] line-clamp-2 cursor-pointer hover:text-[#4156b8] transition-colors"
          onClick={() => onSelectProduct(product)}
        >
          {product.name}
        </h3>
        <CardStars value={product.rating || 0} count={product.reviewCount || 0} />
        <VariantSwatches product={product} onPreview={setPreview} />
        {/* Preço logo abaixo das cores; a sobra de altura (cards da mesma fileira) fica acima dos botões */}
        <div className="flex flex-col gap-2 pt-1">
          <CardPrices {...props} />
          <CardPromoLines product={product} />
        </div>
        <div className="mt-auto flex flex-col pt-2">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onSelectProduct(product); }}
              className={`flex-[2] text-sm font-bold py-3 rounded-lg active:scale-95 transition-all cursor-pointer ${isSoldOut(product) ? 'border border-[#061748] text-[#061748] hover:bg-[#f4f6fb]' : 'bg-[#061748] text-white hover:bg-[#0a2060]'}`}
            >
              {isSoldOut(product) ? 'Avise-me quando chegar' : 'Comprar Agora'}
            </button>
            {!isSoldOut(product) && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); addToBag(product); }}
              aria-label={`Adicionar ${product.name} à sacola`}
              title="Adicionar à sacola"
              className="flex items-center justify-center p-3 border border-[#061748] text-[#061748] rounded-lg hover:bg-[#061748] hover:text-white active:scale-95 transition-all cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">shopping_bag</span>
            </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* Card compacto (2 por linha no celular, home): mesmo visual do card do computador em tamanho menor —
   contorno, selos, estrelas, preço antigo com %, preço, preço no Pix, parcelas e os botões de compra */
export const CompactProductCard: React.FC<{
  product: EyewearProduct;
  pixDiscountPercent: number;
  onSelectProduct: (product: EyewearProduct) => void;
}> = ({ product, pixDiscountPercent, onSelectProduct }) => {
  const cardPlan = useCardInstallmentPlan();
  const original = product.originalPrice && product.originalPrice > product.price ? product.originalPrice : product.price;
  const discountPct = original > product.price ? Math.round(((original - product.price) / original) * 100) : 0;
  const pixPrice = product.price * (1 - pixDiscountPercent / 100);
  const plan = cardPlan(product.price);
  const cardRef = useProductImpression<HTMLDivElement>(product.id);
  return (
    <div
      ref={cardRef}
      data-product-card={product.id}
      className="flex w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-[#e3e6ea] bg-white shadow-[0_2px_8px_rgba(6,23,72,0.06)] cursor-pointer"
      onClick={() => onSelectProduct(product)}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-[#f0f1f3] bg-white">
        <ProductCardImage product={product} className="" />
        <WishlistButton productId={product.id} className="absolute right-1 top-1 !opacity-100 !shadow-none !bg-white/80" />
        {discountPct > 0 && (
          <span className="absolute left-1.5 top-1.5 rounded-md bg-[#C4D600] px-1.5 py-0.5 text-[10px] font-black text-[#061748]">-{discountPct}%</span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-2.5">
        <div className="flex flex-wrap gap-1 empty:hidden">
          <BestSellerBadge product={product} />
          {pixDiscountPercent > 0 && (
            <span className="self-start rounded bg-[#00a650] px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-white">+{pixDiscountPercent}% OFF PIX</span>
          )}
          <LowStockBadge product={product} small />
        </div>
        <h3 className="line-clamp-2 min-h-[2.1rem] break-words text-[13px] font-bold leading-tight text-[#061748]">{product.name}</h3>
        {(product.reviewCount || 0) > 0 && (
        <span className="flex items-center">
          {[1, 2, 3, 4, 5].map((star) => (
            <span
              key={star}
              aria-hidden="true"
              className="material-symbols-outlined text-[#f5b301]"
              style={{ fontSize: 13, fontVariationSettings: `'FILL' ${(product.rating || 0) >= star - 0.5 ? 1 : 0}` }}
            >
              star
            </span>
          ))}
        </span>
        )}
        <div className="flex flex-col gap-0.5 pt-1">
          {discountPct > 0 && <span className="text-[11px] text-[#8a8d96] line-through">R$ {brl(original)}</span>}
          <span className="text-[17px] font-black leading-tight text-[#061748]">R$ {brl(product.price)}</span>
          {pixDiscountPercent > 0 && (
            <span className="flex flex-wrap items-center gap-1">
              <span className="rounded border border-[#00a650]/40 bg-[#e8f8ee] px-1.5 py-px text-[12px] font-black text-[#00a650]">R$ {brl(pixPrice)}</span>
              <span className="text-[10px] text-[#45464f]">no Pix</span>
            </span>
          )}
          {plan && <span className="text-[10.5px] leading-tight text-[#45464f]">ou <strong className="text-[#061748]">{plan.count}x de R$ {plan.value}</strong></span>}
        </div>
        <div className="mt-auto flex gap-1.5 pt-1.5">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onSelectProduct(product); }}
            className="flex-1 rounded-lg bg-[#061748] py-2 text-[12px] font-bold text-white active:scale-95 transition-all cursor-pointer"
          >
            Comprar
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); addToBag(product); }}
            aria-label={`Adicionar ${product.name} à sacola`}
            className="flex items-center justify-center rounded-lg border border-[#061748] px-2 text-[#061748] active:scale-95 transition-all cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px]">shopping_bag</span>
          </button>
        </div>
      </div>
    </div>
  );
};
