import React, { useEffect, useMemo, useState } from 'react';
import { FreeShippingBar, useCartPromotions } from './CartPromotions';
import { AddOnOffer, useAddOn } from './AddOnOffer';
import { EyewearProduct, OrderItem } from '../types';
import { useCatalogProducts } from '../lib/siteStore';
import { photo } from '../lib/photo';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: OrderItem[];
  onUpdateQuantity: (id: string, delta: number) => void;
  onAddSuggestion: (product: EyewearProduct) => void;
  onOpenProduct: (product: EyewearProduct) => void;
  onCheckout: () => void;
}

/* Ranking de vendas buscado uma vez por visita */
let bestSellersCache: string[] | null = null;
const loadBestSellers = async (): Promise<string[]> => {
  if (bestSellersCache) return bestSellersCache;
  try {
    const response = await fetch('/api/store/best-sellers');
    if (!response.ok) return [];
    const data = await response.json() as { products?: { id: string }[] };
    bestSellersCache = (data.products ?? []).map((p) => p.id);
    return bestSellersCache;
  } catch {
    return [];
  }
};

const isInStock = (p: EyewearProduct) => p.stockByStore === undefined || (p.stock ?? 0) > 0;

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  items,
  onUpdateQuantity,
  onAddSuggestion,
  onOpenProduct,
  onCheckout
}) => {
  const total = items.reduce((acc, i) => acc + i.price * i.quantity, 0);
  const { products } = useCatalogProducts();
  const addOn = useAddOn(items);
  const { kits } = useCartPromotions(items);
  const [bestSellers, setBestSellers] = useState<string[]>(bestSellersCache ?? []);

  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    void loadBestSellers().then((ids) => { if (alive) setBestSellers(ids); });
    return () => { alive = false; };
  }, [isOpen]);

  // Só sugere produto ativo, com estoque e que ainda não está na sacola
  const { suggestion, suggestionIsBestSeller } = useMemo(() => {
    const inCart = new Set(items.map((i) => i.id));
    const candidates = products.filter((p) => !inCart.has(p.id) && isInStock(p) && p.price > 0);
    const byId = new Map(candidates.map((p) => [p.id, p]));
    const bestSeller = bestSellers.map((id) => byId.get(id)).find(Boolean);
    if (bestSeller) return { suggestion: bestSeller, suggestionIsBestSeller: true };
    const newest = [...candidates]
      .filter((p) => p.activatedAt)
      .sort((a, b) => (b.activatedAt ?? '').localeCompare(a.activatedAt ?? ''))[0];
    // Produtos ativados antes de a data ser registrada: usa o último do catálogo
    return { suggestion: newest ?? candidates[candidates.length - 1] ?? null, suggestionIsBestSeller: false };
  }, [products, items, bestSellers]);

  return (
    <div
      // A visibilidade espera os 300ms da animação: antes ficava invisível na hora e a sacola sumia sem deslizar
      className={`fixed inset-0 z-50 overflow-hidden transition-[visibility] duration-300 ${
        isOpen ? 'visible' : 'invisible pointer-events-none'
      }`}
    >
      <div
        className={`absolute inset-0 bg-black/60 backdrop-blur-xs will-change-opacity transition-opacity duration-300 ease-out ${
          isOpen ? 'opacity-100' : 'opacity-0'
        }`}
        onClick={onClose}
      />
      <div className="fixed inset-y-0 right-0 max-w-full flex pl-4 sm:pl-10">
        <div
          className={`w-screen max-w-md bg-white shadow-2xl flex flex-col will-change-transform transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
            isOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
          style={{ transform: isOpen ? 'translate3d(0,0,0)' : 'translate3d(100%,0,0)' }}
        >
          {/* Header */}
          <div className="p-6 bg-[#061748] text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[24px]">shopping_bag</span>
              <h3 className="text-base font-bold">Sacola de Compras</h3>
              <span className="bg-[#dbee2c] text-[#061748] text-[11px] font-bold px-2 py-0.5 rounded-full ml-1">
                {items.reduce((acc, i) => acc + i.quantity, 0)}
              </span>
            </div>
            <button onClick={onClose} aria-label="Fechar sacola" className="text-white hover:opacity-80 cursor-pointer">✕</button>
          </div>

          {/* Items list */}
          <div className="p-4 sm:p-6 overflow-y-auto flex-1 flex flex-col gap-4">
            {items.length === 0 && (
              <div className="flex flex-col items-center text-center gap-2 py-10 text-[#45464f]">
                <span className="material-symbols-outlined text-[40px] text-[#c6c5d0]">shopping_bag</span>
                <p className="text-sm font-bold text-[#061748]">Sua sacola está vazia</p>
                <p className="text-xs">Escolha um produto para continuar.</p>
              </div>
            )}
            {items.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 p-3 bg-[#f2f4f6] rounded-2xl border border-[#e0e3e5]"
              >
                <img
                  src={photo(item.image, 160)}
                  alt={item.name}
                  className="w-16 h-16 object-contain bg-white rounded-xl p-1 shadow-xs border border-[#c6c5d0]/30"
                />
                <div className="flex-1 min-w-0">
                  <h4 className="text-xs font-bold text-[#061748] truncate">{item.name}</h4>
                  <span className="text-[11px] text-[#45464f] block">{item.subtitle}</span>
                  {item.lensType && (
                    <span className="text-[11px] text-[#4156b8] block truncate font-medium">{item.lensType}</span>
                  )}
                  <span className="text-xs font-bold text-[#061748] block mt-1">
                    R$ {(item.price * item.quantity).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}
                  </span>
                </div>
                <div className="flex flex-col items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onUpdateQuantity(item.id, -item.quantity)}
                    aria-label="Remover da sacola"
                    title="Remover da sacola"
                    className="w-7 h-7 flex items-center justify-center rounded-full text-[#6b6e76] hover:text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">delete</span>
                  </button>
                  <div className="flex items-center border border-[#c6c5d0] rounded-full bg-white text-xs">
                    <button
                      onClick={() => onUpdateQuantity(item.id, -1)}
                      className="w-6 h-6 flex items-center justify-center font-bold text-[#45464f] hover:text-black cursor-pointer"
                    >
                      -
                    </button>
                    <span className="px-1 text-[11px] font-bold">{item.quantity}</span>
                    <button
                      onClick={() => onUpdateQuantity(item.id, 1)}
                      className="w-6 h-6 flex items-center justify-center font-bold text-[#45464f] hover:text-black cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {/* Sugestão: o mais vendido da loja; sem vendas, o produto ativado mais recentemente */}
            {addOn && <AddOnOffer product={addOn} items={items} productsTotal={Math.max(0, total - kits.discount)} onAdd={onAddSuggestion} />}
            {!addOn && suggestion && (
              <div className="mt-4 pt-4 border-t border-[#eceef0]">
                <div className="flex items-center gap-2 mb-2">
                  <span className="material-symbols-outlined text-[#C4D600] text-[14px]">lightbulb</span>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#45464f]">
                    {suggestionIsBestSeller ? 'Mais vendido da loja' : 'Novidade na loja'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 p-3 bg-white rounded-xl border border-[#e0e3e5] shadow-sm">
                  <button
                    type="button"
                    onClick={() => { onClose(); onOpenProduct(suggestion); }}
                    className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                  >
                    <img
                      src={photo(suggestion.image, 160)}
                      loading="lazy"
                      alt={suggestion.name}
                      className="w-12 h-12 shrink-0 object-contain bg-white rounded-lg p-0.5 border border-[#c6c5d0]/30"
                    />
                    <div className="min-w-0">
                      <h5 className="text-xs font-bold text-[#061748] truncate">{suggestion.name}</h5>
                      <span className="block text-[11px] text-[#45464f] truncate">{suggestion.brand}</span>
                      <span className="block text-[11px] font-bold text-[#061748] mt-0.5">
                        R$ {suggestion.price.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddSuggestion(suggestion)}
                    className="shrink-0 bg-[#C4D600] text-[#061748] text-[11px] font-bold px-3 py-1.5 rounded-full hover:bg-[#b3c200] transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-[14px]">add</span>
                    Adicionar
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="p-6 bg-[#f2f4f6] border-t border-[#e0e3e5] flex flex-col gap-3">
            <FreeShippingBar items={items} />
            {kits.discount > 0 && (
              <div className="flex justify-between items-center text-xs font-bold text-emerald-700">
                <span className="flex items-center gap-1">
                  <span className="material-symbols-outlined text-[16px]">redeem</span>
                  Desconto do kit
                </span>
                <span>- R$ {kits.discount.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}</span>
              </div>
            )}
            <div className="flex justify-between items-center text-sm font-bold text-[#061748]">
              <span>Subtotal:</span>
              <span className="text-xl">R$ {Math.max(0, total - kits.discount).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}</span>
            </div>
            <button
              onClick={() => {
                onClose();
                onCheckout();
              }}
              disabled={items.length === 0}
              className="w-full bg-[#dbee2c] text-[#061748] text-sm font-extrabold py-3.5 rounded-full hover:brightness-95 transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <span>Finalizar Compra</span>
              <span className="material-symbols-outlined text-[20px]">arrow_forward</span>
            </button>
            {/* Fecha a sacola e deixa o cliente na página em que estava, para adicionar mais produtos */}
            <button
              type="button"
              onClick={onClose}
              className="w-full border border-[#061748] text-[#061748] text-sm font-bold py-3 rounded-full hover:bg-[#061748] hover:text-white transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">shopping_bag</span>
              <span>Continuar comprando</span>
            </button>
            <p className="text-[10px] text-center text-[#6b6e76] leading-relaxed">
              Pagamento seguro · Entrega garantida
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
