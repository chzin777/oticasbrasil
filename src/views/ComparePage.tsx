import React from 'react';
import { usePromotions, withOffer } from '../lib/promotions';
import { useNavigate } from '../lib/navigation';
import { CATALOG_PRODUCTS, useSiteData } from '../lib/siteStore';
import { productPath } from '../lib/productUrl';
import { useCompare } from '../components/CompareContext';
import { FramedProductImage } from '../components/FramedProductImage';
import { usePickupStores, storesWithStock } from '../components/StoreAvailability';
import type { EyewearProduct } from '../types';

const fmt = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const known = (value: string | undefined) => (value && value !== 'N/A' ? value : '—');

interface ComparePageProps {
  onBuy: (product: EyewearProduct) => void;
  onAddToCart: (product: EyewearProduct) => void;
}

export const ComparePage: React.FC<ComparePageProps> = ({ onBuy, onAddToCart }) => {
  useSiteData();
  const navigate = useNavigate();
  const { ids, remove, clear } = useCompare();
  const stores = usePickupStores();
  usePromotions();
  const products = ids
    .map((id) => CATALOG_PRODUCTS.find((p) => p.id === id && p.active === true))
    .filter((p): p is EyewearProduct => !!p)
    .map(withOffer);

  const availability = (product: EyewearProduct) => {
    if (!product.stockByStore) return 'Disponível';
    if ((product.stock ?? 0) <= 0) return 'Esgotado';
    const count = stores ? storesWithStock(stores, [{ product, quantity: 1 }]).length : 0;
    return count > 0 ? `Em estoque · retire em ${count} ${count === 1 ? 'loja' : 'lojas'}` : 'Em estoque';
  };

  const rows: { label: string; value: (p: EyewearProduct) => React.ReactNode }[] = [
    { label: 'Marca', value: (p) => p.brand },
    {
      label: 'Preço',
      value: (p) => (
        <div>
          {p.originalPrice && p.originalPrice > p.price && <p className="text-xs text-[#8a8d96] line-through">{fmt(p.originalPrice)}</p>}
          <span className="text-base font-black text-[#061748]">{fmt(p.price)}</span>
        </div>
      ),
    },
    { label: 'Disponibilidade', value: availability },
    { label: 'Cor', value: (p) => known(p.colorName) },
    { label: 'Material', value: (p) => known(p.material) },
    { label: 'Formato', value: (p) => known(p.shape) },
    { label: 'Calibre', value: (p) => known(p.calibre) },
    { label: 'Largura da lente', value: (p) => known(p.specs.lensWidth) },
    { label: 'Ponte', value: (p) => known(p.specs.bridgeWidth) },
    { label: 'Haste', value: (p) => known(p.specs.templeLength) },
    { label: 'Peso', value: (p) => known(p.specs.weight) },
    { label: 'Dobradiça', value: (p) => known(p.specs.hingeType) },
  ];

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-8 py-8 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-[#061748] tracking-tight">Comparar produtos</h1>
          <p className="text-sm text-[#45464f] mt-1">Veja lado a lado medidas, material e preço de até 4 produtos.</p>
        </div>
        {products.length > 0 && (
          <button type="button" onClick={clear} className="text-xs font-bold text-[#767680] hover:text-[#061748] cursor-pointer">
            Limpar comparação
          </button>
        )}
      </div>

      {products.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#eceef0] flex flex-col items-center text-center py-16 px-4">
          <span className="material-symbols-outlined text-[#d1d5db] text-[48px]">compare_arrows</span>
          <h2 className="text-xl font-bold text-[#061748] mt-4">Nenhum produto para comparar</h2>
          <p className="text-[#6b7280] mt-2 mb-8 max-w-sm text-sm">
            Toque em <strong>Comparar</strong> nos produtos que você gostou para vê-los lado a lado aqui.
          </p>
          <button
            type="button"
            onClick={() => navigate('/oculos-de-sol')}
            className="px-8 py-3.5 bg-[#061748] text-white rounded-full text-sm font-bold cursor-pointer"
          >
            Ver óculos de sol
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-[#eceef0] overflow-x-auto">
          {/* Colunas de largura igual: todas as fotos ficam do mesmo tamanho */}
          <table className="w-full table-fixed text-sm" style={{ minWidth: 160 + products.length * 230 }}>
            <colgroup>
              <col className="w-40" />
              {products.map((product) => <col key={product.id} />)}
            </colgroup>
            <thead>
              <tr>
                <th />
                {products.map((product) => {
                  const soldOut = product.stockByStore !== undefined && (product.stock ?? 0) <= 0;
                  const discount = product.originalPrice && product.originalPrice > product.price
                    ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
                    : 0;
                  return (
                    <th key={product.id} className="p-4 align-top text-left font-normal">
                      <div className="group relative flex h-full flex-col">
                        <button
                          type="button"
                          onClick={() => remove(product.id)}
                          className="absolute right-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-[#eceef0] bg-white/90 text-[#767680] shadow-sm hover:text-red-500 cursor-pointer"
                          aria-label={`Remover ${product.name}`}
                        >
                          <span className="material-symbols-outlined text-[18px]">close</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(productPath(product))}
                          className="relative block aspect-[4/3] w-full overflow-hidden rounded-2xl border border-[#eceef0] bg-white cursor-pointer"
                        >
                          {discount > 0 && (
                            <span className="absolute left-2 top-2 z-10 rounded-lg bg-[#C4D600] px-2 py-1 text-xs font-black text-[#061748] shadow">-{discount}%</span>
                          )}
                          <FramedProductImage src={product.image} alt={product.name} className="transition-transform duration-500 group-hover:scale-105" />
                        </button>
                        <p className="mt-3 text-[10px] uppercase tracking-wide text-[#45464f]">{product.brand}</p>
                        <button
                          type="button"
                          onClick={() => navigate(productPath(product))}
                          className="mt-0.5 line-clamp-2 min-h-[2.5rem] text-left text-sm font-bold leading-snug text-[#061748] hover:text-[#4156b8] cursor-pointer"
                        >
                          {product.name}
                        </button>
                        <div className="mt-3 flex gap-2">
                          <button
                            type="button"
                            onClick={() => onBuy(product)}
                            disabled={soldOut}
                            className="flex-1 rounded-lg bg-[#061748] py-2.5 text-xs font-bold text-white transition hover:bg-[#0a2060] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                          >
                            {soldOut ? 'Esgotado' : 'Comprar agora'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddToCart(product)}
                            disabled={soldOut}
                            aria-label={`Adicionar ${product.name} à sacola`}
                            title="Adicionar à sacola"
                            className="flex items-center justify-center rounded-lg border border-[#061748] px-3 text-[#061748] transition hover:bg-[#061748] hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[18px]">shopping_bag</span>
                          </button>
                        </div>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.label} className={index % 2 === 0 ? 'bg-[#f7f9fb]' : ''}>
                  <th scope="row" className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-[#767680]">
                    {row.label}
                  </th>
                  {products.map((product) => (
                    <td key={product.id} className="px-4 py-3 text-[#191c1e] break-words">{row.value(product)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
