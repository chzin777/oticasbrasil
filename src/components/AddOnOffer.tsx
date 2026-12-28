import React, { useMemo } from 'react';
import { EyewearProduct, OrderItem } from '../types';
import { useCatalogProducts } from '../lib/siteStore';
import { photo } from '../lib/photo';

/* "Leve também": lenços ZEISS oferecidos na sacola e no checkout, com o total da compra se entrarem.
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

/* Só o produto sugerido aparece, com o preço dele (como no Mercado Livre): mostrar junto o óculos
   dava a entender que a pessoa levaria mais um óculos */
export const AddOnOffer: React.FC<{
  product: EyewearProduct;
  /** Total dos produtos da sacola hoje, já com os descontos */
  productsTotal: number;
  onAdd: (product: EyewearProduct) => void;
  /** Checkout com Pix escolhido: o total já sai com o desconto do Pix, como no resumo do pedido */
  pixPercent?: number;
  className?: string;
}> = ({ product, productsTotal, onAdd, pixPercent = 0, className = '' }) => {
  const total = (productsTotal + product.price) * (1 - pixPercent / 100);
  const [reais, cents] = product.price.toFixed(2).split('.');
  return (
    <section aria-label="Leve também" className={`overflow-hidden rounded-xl border border-[#e0e3e5] bg-white ${className}`}>
      <h4 className="border-b border-[#eceef0] px-4 py-2.5 text-sm font-bold text-[#061748]">Leve também</h4>
      <div className="flex items-start gap-3 p-4">
        <img src={photo(product.image, 160)} loading="lazy" alt="" className="h-20 w-20 shrink-0 object-contain" />
        <div className="min-w-0 flex-1">
          <p className="text-xs leading-snug text-[#45464f]">{product.name}</p>
          <p aria-label={formatBRL(product.price)} className="mt-1 flex items-start text-2xl font-medium leading-none tracking-tight text-[#191c1e]">
            <span aria-hidden="true">R$ {Number(reais).toLocaleString('pt-BR')}</span>
            <span aria-hidden="true" className="ml-0.5 text-xs leading-tight">{cents}</span>
          </p>
          <button
            type="button"
            onClick={() => onAdd(product)}
            className="mt-3 w-full rounded-lg bg-[#e8ecfa] px-3 py-2.5 text-xs font-bold text-[#4156b8] transition hover:bg-[#dbe2f7] active:scale-[0.99] cursor-pointer"
          >
            Adicionar à compra
          </button>
        </div>
      </div>
      <p className="flex items-center justify-between gap-3 bg-[#f7f9fb] px-4 py-2.5 text-xs text-[#45464f]">
        Total da compra com ele
        <strong className="whitespace-nowrap text-sm text-[#061748]">{formatBRL(total)}{pixPercent > 0 && <span className="text-xs font-semibold"> no Pix</span>}</strong>
      </p>
    </section>
  );
};
