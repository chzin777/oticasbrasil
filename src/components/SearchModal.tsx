import React, { useEffect, useMemo, useState } from 'react';
import { CATALOG_PRODUCTS } from '../lib/siteStore';
import { photo } from '../lib/photo';
import { useDebounced } from '../lib/useDebounced';
import { collapseVariants } from '../lib/variants';
import { EyewearProduct } from '../types';

// Busca sem acento/maiúscula, também por marca e código; a lista é limitada na tela para não travar com o catálogo inteiro
const normalize = (value?: string) => (value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const searchCatalog = (query: string) => {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  return CATALOG_PRODUCTS.filter((p) => {
    if (p.active !== true) return false;
    const haystack = normalize([p.name, p.brand, p.id, p.reference ?? '', p.material, p.shape, p.colorName, CATEGORY_WORDS[p.category] ?? ''].join(' '));
    return terms.every((term) => haystack.includes(term));
  });
};

/* Palavras que o cliente usa para cada categoria ("sol", "grau", "armação") */
const CATEGORY_WORDS: Record<string, string> = {
  'oculos-de-sol': 'oculos de sol solar',
  armacoes: 'armacao armacoes oculos de grau receituario',
  'lentes-de-grau': 'lentes de grau lente',
  'rayban-meta': 'ray-ban meta oculos inteligente smart',
};

/* Buscas recentes deste navegador (até 6) e atalhos quando o campo está vazio */
const RECENT_KEY = 'oticas_recent_searches';
const readRecent = (): string[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
};
const saveRecent = (term: string) => {
  const clean = term.trim().slice(0, 60);
  if (clean.length < 2) return;
  try {
    const next = [clean, ...readRecent().filter((item) => normalize(item) !== normalize(clean))].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* navegador sem armazenamento: segue sem histórico */
  }
};
const SHORTCUTS = ['Óculos de sol', 'Armação', 'Ray Ban', 'Prada', 'Oakley', 'Polaroid'];

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectProduct: (product: EyewearProduct) => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({ isOpen, onClose, onSelectProduct }) => {
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  // Filtra quando a pessoa para de digitar; até a primeira resposta ficam as sugestões
  const term = useDebounced(query).trim();
  useEffect(() => {
    if (isOpen) setRecent(readRecent());
  }, [isOpen]);

  // Esc fecha a busca
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  // Registra a busca (termo e quantos resultados) depois que a pessoa para de digitar: alimenta o relatório do painel
  useEffect(() => {
    const typed = query.trim();
    if (!isOpen || typed.length < 2) return;
    const timer = window.setTimeout(() => {
      const results = searchCatalog(typed).length;
      void fetch('/api/store/searches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: typed, results }),
        keepalive: true,
      }).catch(() => undefined);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [isOpen, query]);

  // Uma linha por modelo (as cores do mesmo modelo ficam na página do produto)
  const filtered = useMemo(() => (isOpen && term ? collapseVariants(searchCatalog(term)).slice(0, 50) : []), [isOpen, term]);
  const total = filtered.length;

  if (!isOpen) return null;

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
        <div className="p-3 sm:p-4 max-h-[calc(100dvh-8rem)] sm:max-h-[min(26rem,calc(100dvh-8rem))] overflow-y-auto flex flex-col gap-2">
          {!term ? (
            <div className="flex flex-col gap-4 py-1">
              {recent.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-[#45464f]">Buscas recentes</p>
                    <button
                      type="button"
                      onClick={() => { try { localStorage.removeItem(RECENT_KEY); } catch { /* sem armazenamento */ } setRecent([]); }}
                      className="text-[11px] font-bold text-[#4156b8] cursor-pointer"
                    >
                      Limpar
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {recent.map((term) => (
                      <button key={term} type="button" onClick={() => setQuery(term)} className="inline-flex items-center gap-1 rounded-full border border-[#e0e3e5] bg-white px-3 py-1.5 text-xs font-semibold text-[#061748] hover:border-[#4156b8] cursor-pointer">
                        <span className="material-symbols-outlined text-[15px] text-[#767680]">history</span>
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[#45464f]">Sugestões</p>
                <div className="flex flex-wrap gap-2">
                  {SHORTCUTS.map((term) => (
                    <button key={term} type="button" onClick={() => setQuery(term)} className="rounded-full bg-[#f2f4f6] px-3 py-1.5 text-xs font-semibold text-[#061748] hover:bg-[#e3e7ee] cursor-pointer">
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-8 text-xs text-[#45464f]">
              Nenhum produto encontrado para &ldquo;{term}&rdquo;.
            </div>
          ) : (
            <>
            <p className="px-1 text-[11px] font-semibold text-[#45464f]">{total === 50 ? 'Mais de 50 modelos' : `${total} ${total === 1 ? 'modelo encontrado' : 'modelos encontrados'}`}</p>
            {filtered.map((prod) => (
              <div
                key={prod.id}
                onClick={() => {
                  saveRecent(query);
                  onSelectProduct(prod);
                  onClose();
                }}
                className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-[#f2f4f6] transition-colors cursor-pointer border border-transparent hover:border-[#e0e3e5]"
              >
                <img
                  src={photo(prod.image, 160)}
                  loading="lazy"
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
                  R$ {prod.price.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
