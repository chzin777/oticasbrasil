import React, { useMemo } from 'react';
import type { EyewearProduct, OrderItem } from '../types';
import { useCatalogProducts } from '../lib/siteStore';
import { evaluateFreeShipping, evaluateKits, PromoLine, usePromotions } from '../lib/promotions';

const brl = (value: number) => `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/* Itens da sacola com marca e categoria do catálogo, para as regras de frete grátis e kits */
const useCartLines = (items: OrderItem[]): PromoLine[] => {
  const { products } = useCatalogProducts();
  return useMemo(() => {
    const byId = new Map(products.map((product) => [product.id, product]));
    return items.map((item) => ({
      product: byId.get(item.id) ?? ({ id: item.id, brand: '', category: '' } as unknown as EyewearProduct),
      quantity: item.quantity,
      unitPrice: item.price,
    }));
  }, [items, products]);
};

export const useCartPromotions = (items: OrderItem[], state: string | null = null) => {
  const promotions = usePromotions();
  const lines = useCartLines(items);
  return useMemo(() => ({
    freeShipping: evaluateFreeShipping(promotions.freeShipping, lines, state),
    kits: evaluateKits(promotions.kits, lines),
    config: promotions.freeShipping,
  }), [promotions, lines, state]);
};

/* "Faltam R$ X para frete grátis" com barra de progresso (sacola e checkout) */
export const FreeShippingBar: React.FC<{ items: OrderItem[]; state?: string | null; className?: string }> = ({ items, state = null, className = '' }) => {
  const { freeShipping, config } = useCartPromotions(items, state);
  if (!freeShipping.enabled || items.length === 0) return null;
  if (!freeShipping.regionOk) {
    return (
      <p className={`flex items-center gap-1.5 text-[11px] text-[#6b6e76] ${className}`}>
        <span className="material-symbols-outlined text-[16px]">local_shipping</span>
        Frete grátis não disponível para o seu estado.
      </p>
    );
  }
  if (freeShipping.eligibleCount === 0) return null;
  const progress = freeShipping.applies
    ? 100
    : config.minSubtotal > 0
      ? Math.min(99, Math.max(4, ((config.minSubtotal - freeShipping.remaining) / config.minSubtotal) * 100))
      : 50;
  const missing = [
    freeShipping.remaining > 0 ? brl(freeShipping.remaining) : '',
    freeShipping.missingItems > 0 ? `${freeShipping.missingItems} ${freeShipping.missingItems === 1 ? 'item' : 'itens'}` : '',
  ].filter(Boolean).join(' e ');
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <p className={`flex items-center gap-1.5 text-xs ${freeShipping.applies ? 'font-bold text-emerald-700' : 'text-[#061748]'}`}>
        <span className="material-symbols-outlined text-[18px]">{freeShipping.applies ? 'check_circle' : 'local_shipping'}</span>
        {freeShipping.applies
          ? 'Você ganhou frete grátis!'
          : <span>Faltam <strong>{missing}</strong> para ganhar <strong>frete grátis</strong></span>}
      </p>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#e0e3e5]">
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${freeShipping.applies ? 'bg-emerald-500' : 'bg-[#4156b8]'}`}
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
};
