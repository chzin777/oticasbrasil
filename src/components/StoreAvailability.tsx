import React, { useEffect, useState } from 'react';
import type { EyewearProduct } from '../types';

export interface PickupStore {
  id: string;
  /** Código da loja no ERP (o mesmo de `stockByStore[].store`) */
  code: string;
  label: string;
  address: string;
  city: string;
}

interface StoreRow {
  id: string;
  name: string;
  address: string | null;
  address_number: string | null;
  city: string | null;
  state: string | null;
  neighborhoods: string[] | null;
}

/* "LJ 29 ..." ou "OPTICA BRASIL LTDA LJ 05 (BAIXADA)" -> "29" / "5" */
const storeCodeOf = (name: string) => name.match(/\bLJ\s*0*(\d+)/i)?.[1] ?? null;

let storesPromise: Promise<PickupStore[]> | null = null;
const loadPickupStores = () => {
  storesPromise ??= fetch('/api/stores')
    .then((response) => (response.ok ? response.json() : { stores: [] }))
    .then(({ stores }: { stores: StoreRow[] }) =>
      (stores || []).flatMap((store) => {
        const code = storeCodeOf(store.name);
        if (!code) return [];
        const neighborhood = store.neighborhoods?.[0] || '';
        return [{
          id: store.id,
          code,
          label: `Loja ${code}${store.city ? ` · ${store.city}` : ''}`,
          address: [store.address, store.address_number, neighborhood].filter(Boolean).join(', '),
          city: store.city || '',
        }];
      }))
    .catch(() => {
      storesPromise = null;
      return [];
    });
  return storesPromise;
};

export const usePickupStores = () => {
  const [stores, setStores] = useState<PickupStore[] | null>(null);
  useEffect(() => {
    let active = true;
    void loadPickupStores().then((list) => active && setStores(list));
    return () => { active = false; };
  }, []);
  return stores;
};

/* Lojas com estoque para todos os itens (quantidade de cada um). Produto sem estoque por loja não restringe. */
export const storesWithStock = (
  stores: PickupStore[],
  items: { product: EyewearProduct | undefined; quantity: number }[],
) => stores.filter((store) => items.every(({ product, quantity }) => {
  if (!product?.stockByStore) return true;
  return (product.stockByStore.find((entry) => entry.store === store.code)?.stock ?? 0) >= quantity;
}));

/* Página do produto: onde dá para retirar hoje */
export const StoreAvailability: React.FC<{ product: EyewearProduct }> = ({ product }) => {
  const stores = usePickupStores();
  const [open, setOpen] = useState(false);
  if (!product.stockByStore || !stores) return null;
  const available = storesWithStock(stores, [{ product, quantity: 1 }]);
  if (!available.length) return null;

  return (
    <div className="rounded-2xl border border-[#eceef0] bg-[#f7f9fb] px-4 py-3">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2 text-xs font-bold text-[#061748]">
          <span className="material-symbols-outlined text-[18px] text-emerald-600">storefront</span>
          Retire em {available.length} {available.length === 1 ? 'loja' : 'lojas'} — sem frete
        </span>
        <span className={`material-symbols-outlined text-[18px] text-[#45464f] transition-transform ${open ? 'rotate-180' : ''}`}>expand_more</span>
      </button>
      {open && (
        <ul className="mt-3 flex flex-col gap-2 max-h-56 overflow-y-auto pr-1">
          {available.map((store) => (
            <li key={store.id} className="text-[11px] leading-snug">
              <span className="font-bold text-[#061748]">{store.label}</span>
              {store.address && <span className="block text-[#767680] break-words">{store.address}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
