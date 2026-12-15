import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useNavigate } from '../lib/navigation';
import { CATALOG_PRODUCTS, useSiteData } from '../lib/siteStore';
import { photo } from '../lib/photo';
import { useToast } from './ToastContext';

const STORAGE_KEY = 'oticas-compare';
export const MAX_COMPARE = 4;

interface CompareContextValue {
  ids: string[];
  has: (id: string) => boolean;
  toggle: (id: string) => void;
  remove: (id: string) => void;
  clear: () => void;
}

const CompareContext = createContext<CompareContextValue | null>(null);

const load = (): string[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string').slice(0, MAX_COMPARE) : [];
  } catch {
    return [];
  }
};

export const CompareProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ids, setIds] = useState<string[]>(load);
  const toast = useToast();

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  }, [ids]);

  const has = useCallback((id: string) => ids.includes(id), [ids]);
  const toggle = useCallback((id: string) => {
    if (ids.includes(id)) {
      setIds((prev) => prev.filter((i) => i !== id));
      return;
    }
    if (ids.length >= MAX_COMPARE) {
      toast.error('Limite do comparador', `Compare até ${MAX_COMPARE} produtos por vez. Remova um para adicionar outro.`);
      return;
    }
    setIds((prev) => [...prev, id]);
    toast.success('Adicionado ao comparador');
  }, [ids, toast]);
  const remove = useCallback((id: string) => setIds((prev) => prev.filter((i) => i !== id)), []);
  const clear = useCallback(() => setIds([]), []);

  const value = useMemo(() => ({ ids, has, toggle, remove, clear }), [ids, has, toggle, remove, clear]);
  return <CompareContext.Provider value={value}>{children}</CompareContext.Provider>;
};

export const useCompare = (): CompareContextValue => {
  const ctx = useContext(CompareContext);
  if (!ctx) throw new Error('useCompare must be used within CompareProvider');
  return ctx;
};

/* Botão redondo dos cards de produto */
export const CompareButton: React.FC<{ productId: string; className?: string }> = ({ productId, className = '' }) => {
  const { has, toggle } = useCompare();
  const active = has(productId);
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={active ? 'Remover do comparador' : 'Comparar'}
      title={active ? 'Remover do comparador' : 'Comparar'}
      onClick={(e) => {
        e.stopPropagation();
        toggle(productId);
      }}
      className={`w-8 h-8 rounded-full shadow-md flex items-center justify-center transition-opacity z-10 cursor-pointer ${
        active ? 'bg-[#061748] text-white opacity-100' : 'bg-white text-[#4156b8] opacity-0 group-hover:opacity-100'
      } ${className}`}
    >
      <span className="material-symbols-outlined text-[16px]">compare_arrows</span>
    </button>
  );
};

/* Botão com texto da página do produto */
export const CompareToggle: React.FC<{ productId: string }> = ({ productId }) => {
  const { has, toggle } = useCompare();
  const active = has(productId);
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => toggle(productId)}
      className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4156b8]/40 ${
        active
          ? 'border-[#061748] bg-[#061748] text-white'
          : 'border-[#d9e0ed] bg-white text-[#061748] hover:border-[#4156b8] hover:bg-[#f4f6fb]'
      }`}
    >
      <span className="material-symbols-outlined text-[18px]">{active ? 'check_circle' : 'compare_arrows'}</span>
      {active ? 'No comparador' : 'Comparar produto'}
    </button>
  );
};

/* Barra flutuante com os produtos escolhidos (some na própria página do comparador) */
export const CompareBar: React.FC = () => {
  useSiteData();
  const { ids, remove, clear } = useCompare();
  const navigate = useNavigate();
  const pathname = usePathname();
  if (!ids.length || pathname === '/comparar' || pathname === '/checkout') return null;
  const products = ids.map((id) => CATALOG_PRODUCTS.find((p) => p.id === id)).filter((p): p is NonNullable<typeof p> => !!p);

  return (
    <div className={`fixed ${pathname.startsWith('/produto/') ? 'bottom-[9rem]' : 'bottom-16'} lg:bottom-6 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-xl bg-white border border-[#eceef0] rounded-2xl shadow-[0_8px_32px_rgba(6,23,72,0.18)] px-3 py-2.5 flex items-center gap-3`}>
      <div className="flex -space-x-2 shrink-0">
        {products.map((product) => (
          <button
            key={product.id}
            type="button"
            onClick={() => remove(product.id)}
            title={`Remover ${product.name}`}
            className="relative w-10 h-10 rounded-full border-2 border-white bg-[#eceef0] overflow-hidden cursor-pointer group/item"
          >
            <img src={photo(product.image, 160)} alt={product.name} className="w-full h-full object-cover" />
            <span className="absolute inset-0 bg-black/50 text-white hidden group-hover/item:flex items-center justify-center">
              <span className="material-symbols-outlined text-[16px]">close</span>
            </span>
          </button>
        ))}
      </div>
      <p className="flex-1 min-w-0 text-xs text-[#45464f] truncate">
        <strong className="text-[#061748]">{ids.length}</strong> de {MAX_COMPARE} para comparar
      </p>
      <button type="button" onClick={clear} className="text-[11px] font-bold text-[#767680] hover:text-[#061748] cursor-pointer">
        Limpar
      </button>
      <button
        type="button"
        onClick={() => navigate('/comparar')}
        disabled={ids.length < 2}
        className="shrink-0 bg-[#061748] text-white text-xs font-black px-4 py-2.5 rounded-xl disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
      >
        Comparar
      </button>
    </div>
  );
};
