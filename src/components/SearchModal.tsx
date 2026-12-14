import React, { useEffect, useState } from 'react';
import { CATALOG_PRODUCTS } from '../lib/siteStore';
import { EyewearProduct } from '../types';

// Busca sem acento/maiúscula, também por marca e código; a lista é limitada na tela para não travar com o catálogo inteiro
const normalize = (value?: string) => (value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const searchCatalog = (query: string) => {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  return CATALOG_PRODUCTS.filter((p) => {
    if (p.active !== true) return false;
    const haystack = normalize([p.name, p.brand, p.id, p.material, p.shape, p.colorName].join(' '));
    return terms.every((term) => haystack.includes(term));
  });
};

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectProduct: (product: EyewearProduct) => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({ isOpen, onClose, onSelectProduct }) => {
  const [query, setQuery] = useState('');

  // Esc fecha a busca
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  // Registra a busca (termo e quantos resultados) depois que a pessoa para de digitar: alimenta o relatório do painel
  useEffect(() => {
    const term = query.trim();
    if (!isOpen || term.length < 2) return;
    const timer = window.setTimeout(() => {
      const results = searchCatalog(term).length;
      void fetch('/api/store/searches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: term, results }),
        keepalive: true,
      }).catch(() => undefined);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [isOpen, query]);

  if (!isOpen) return null;

  const filtered = searchCatalog(query).slice(0, 50);
  const describe = (p: EyewearProduct) => [p.brand, p.material, p.shape]
    .filter((v) => v && v.toUpperCase() !== 'N/A').join(' • ');

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[max(1rem,env(safe-area-inset-top))] sm:pt-20 p-2 sm:p-4 bg-black/60 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-xl rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden border border-[#c6c5d0]/30 flex flex-col max-h-[calc(100dvh-2rem)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="p-3 sm:p-4 border-b border-[#e0e3e5] flex items-center gap-2 sm:gap-3 bg-[#f2f4f6]">
          <span className="material-symbols-outlined text-[20px] sm:text-[24px] text-[#4156b8]">search</span>
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar armações, titânio, acetato, polarizados..."
            className="flex-1 bg-transparent text-base sm:text-sm font-medium text-[#191c1e] focus:outline-none"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="text-xs text-[#45464f] hover:text-[#191c1e] font-bold"
            >
              Limpar
            </button>
          )}
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-[#eceef0] flex items-center justify-center text-xs text-[#45464f] hover:bg-[#c6c5d0] cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Results */}
        <div className="p-3 sm:p-4 max-h-[min(20rem,calc(100dvh-8rem))] overflow-y-auto flex flex-col gap-2">
          {filtered.length === 0 ? (
            <div className="text-center py-8 text-xs text-[#45464f]">
              {query.trim() ? <>Nenhum produto encontrado para &ldquo;{query}&rdquo;.</> : 'Nenhum produto disponível no momento.'}
            </div>
          ) : (
            filtered.map((prod) => (
              <div
                key={prod.id}
                onClick={() => {
                  onSelectProduct(prod);
                  onClose();
                }}
                className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-[#f2f4f6] transition-colors cursor-pointer border border-transparent hover:border-[#e0e3e5]"
              >
                <img
                  src={prod.image}
                  alt={prod.name}
                  className="w-12 h-12 object-contain bg-[#f2f4f6] rounded-lg p-1 border border-[#c6c5d0]/30"
                />
                <div className="flex-1 min-w-0">
                  <h4 className="text-xs font-bold text-[#061748] truncate">{prod.name}</h4>
                  <span className="text-[11px] text-[#45464f] block truncate">
                    {describe(prod)}
                  </span>
                </div>
                <span className="text-xs font-bold text-[#061748]">
                  R$ {prod.price.toFixed(2).replace('.', ',')}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
