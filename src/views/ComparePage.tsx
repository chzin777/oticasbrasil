import React from 'react';
import { useNavigate } from '../lib/navigation';
import { CATALOG_PRODUCTS, useSiteData } from '../lib/siteStore';
import { useCompare } from '../components/CompareContext';
import { usePickupStores, storesWithStock } from '../components/StoreAvailability';
import type { EyewearProduct } from '../types';

const fmt = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;
const known = (value: string | undefined) => (value && value !== 'N/A' ? value : '—');

interface ComparePageProps {
  onBuy: (product: EyewearProduct) => void;
}

export const ComparePage: React.FC<ComparePageProps> = ({ onBuy }) => {
  useSiteData();
  const navigate = useNavigate();
  const { ids, remove, clear } = useCompare();
  const stores = usePickupStores();
  const products = ids
    .map((id) => CATALOG_PRODUCTS.find((p) => p.id === id && p.active === true))
    .filter((p): p is EyewearProduct => !!p);

  const availability = (product: EyewearProduct) => {
    if (!product.stockByStore) return 'Disponível';
    if ((product.stock ?? 0) <= 0) return 'Esgotado';
    const count = stores ? storesWithStock(stores, [{ product, quantity: 1 }]).length : 0;
    return count > 0 ? `Em estoque · retire em ${count} ${count === 1 ? 'loja' : 'lojas'}` : 'Em estoque';
  };

  const rows: { label: string; value: (p: EyewearProduct) => React.ReactNode }[] = [
    { label: 'Marca', value: (p) => p.brand },
    { label: 'Preço', value: (p) => <span className="font-black text-[#061748]">{fmt(p.price)}</span> },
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
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr>
                <th className="w-36 sm:w-44" />
                {products.map((product) => (
                  <th key={product.id} className="p-4 align-top text-left font-normal">
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => remove(product.id)}
                        className="absolute -top-1 -right-1 w-7 h-7 rounded-full bg-white border border-[#eceef0] flex items-center justify-center text-[#767680] hover:text-red-500 cursor-pointer"
                        aria-label={`Remover ${product.name}`}
                      >
                        <span className="material-symbols-outlined text-[16px]">close</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/produto/${product.id}`)}
                        className="block w-full aspect-[4/3] rounded-2xl overflow-hidden bg-[#eceef0] cursor-pointer"
                      >
                        <img src={product.image} alt={product.name} className="w-full h-full object-cover" />
                      </button>
                      <p className="mt-3 text-sm font-bold text-[#061748] leading-snug break-words">{product.name}</p>
                      <button
                        type="button"
                        onClick={() => onBuy(product)}
                        disabled={product.stockByStore !== undefined && (product.stock ?? 0) <= 0}
                        className="mt-3 w-full bg-[#061748] text-white text-xs font-bold py-2.5 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        Comprar
                      </button>
                    </div>
                  </th>
                ))}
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
