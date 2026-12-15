import React, { useMemo } from 'react';
import { EyewearProduct, OrderItem } from '../types';
import { useCatalogProducts } from '../lib/siteStore';
import { photo } from '../lib/photo';

/* "Leve também": lenços ZEISS oferecidos na sacola e no checkout, com o total levando os dois.
   Some quando já estão na sacola, quando o produto é inativado no painel ou fica sem estoque. */
const ADD_ON_ID = '79375';

const formatBRL = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const useAddOn = (items: OrderItem[]): EyewearProduct | null => {
  const { products } = useCatalogProducts();
  return useMemo(() => {
    if (!items.length || items.some((item) => item.id === ADD_ON_ID)) return null;
    const product = products.find((candidate) => candidate.id === ADD_ON_ID);
    if (!product || !(product.price > 0)) return null;
    return product.stockByStore === undefined || (product.stock ?? 0) > 0 ? product : null;
  }, [products, items]);
};

export const AddOnOffer: React.FC<{
  product: EyewearProduct;
  items: OrderItem[];
  /** Total dos produtos da sacola hoje, já com os descontos */
  productsTotal: number;
  onAdd: (product: EyewearProduct) => void;
  /** Checkout com Pix escolhido: o total já sai com o desconto do Pix, como no resumo do pedido */
  pixPercent?: number;
  className?: string;
}> = ({ product, items, productsTotal, onAdd, pixPercent = 0, className = '' }) => {
  const total = (productsTotal + product.price) * (1 - pixPercent / 100);
  const units = items.reduce((sum, item) => sum + item.quantity, 0);
  const thumb = 'h-14 w-14 shrink-0 rounded-lg border border-[#e0e3e5] bg-white object-contain p-1';
  return (
    <section aria-label="Leve também" className={`rounded-2xl border border-[#cdd5f0] bg-[#f3f5fd] p-4 ${className}`}>
      <p className="text-sm font-bold text-[#061748]">Leve também por mais {formatBRL(product.price)}</p>
      <div className="mt-3 flex items-center gap-2">
        <img src={photo(items[0].image, 160)} alt={items[0].name} className={thumb} />
        <span className="material-symbols-outlined text-[18px] text-[#4156b8]" aria-hidden="true">add</span>
        <img src={photo(product.image, 160)} alt="" className={thumb} />
        <p className="ml-1 min-w-0 flex-1 text-xs font-semibold leading-snug text-[#24324b]">{product.name}</p>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-xs text-[#45464f]">
          {units === 1 ? 'Os dois por' : 'Tudo por'}
          <strong className="block text-lg font-extrabold leading-tight text-[#061748]">
            {formatBRL(total)}{pixPercent > 0 && <span className="text-xs font-semibold"> no Pix</span>}
          </strong>
        </p>
        <button
          type="button"
          onClick={() => onAdd(product)}
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#C4D600] px-4 py-2.5 text-xs font-extrabold text-[#061748] transition hover:brightness-95 active:scale-95 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[16px]">add</span>
          Adicionar
        </button>
      </div>
    </section>
  );
};
