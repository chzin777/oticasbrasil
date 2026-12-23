import React, { memo, useMemo, useState } from 'react';
import type { EyewearProduct } from '../../types';
import { internalNameOf, matchesProduct } from '../../lib/productNames';
import { inputCls } from './ui';

/* O catálogo do painel tem milhares de produtos: desenhar todos travava a tela a cada letra digitada no nome da tag */
const MAX_VISIBLE = 100;

interface TagProductPickerProps {
  products: EyewearProduct[];
  /** Muda quando o catálogo carrega (a lista é sempre o mesmo array) */
  productCount: number;
  selectedIds: string[];
  onChange: React.Dispatch<React.SetStateAction<string[]>>;
}

/* Escolha dos produtos da tag. Os já marcados que ficariam fora da lista curta aparecem no topo */
export const TagProductPicker = memo<TagProductPickerProps>(({ products, productCount, selectedIds, onChange }) => {
  const [search, setSearch] = useState('');
  const { visible, total } = useMemo(() => {
    const selected = new Set(selectedIds);
    const matching = products.filter((product) => matchesProduct(product, search));
    const hiddenSelected = matching.slice(MAX_VISIBLE).filter((product) => selected.has(product.id)).slice(0, MAX_VISIBLE);
    return { visible: [...hiddenSelected, ...matching.slice(0, MAX_VISIBLE)], total: matching.length };
  }, [products, productCount, search, selectedIds]);

  return (
    <div className="space-y-3">
      <div className="relative">
        <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#8a8d96] text-[18px]">search</span>
        <input
          className={`${inputCls} !pl-9 text-sm`}
          placeholder="Buscar por nome, SKU ou marca..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          // Enter na busca não envia o formulário da tag
          onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
        />
      </div>
      <div className="max-h-[360px] overflow-y-auto rounded-lg border border-[#e8ebf1] bg-white">
        {visible.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#8992a4]">
            {productCount === 0 ? 'Nenhum produto disponível.' : `Nenhum produto encontrado para "${search}".`}
          </p>
        ) : (
          <ul className="divide-y divide-[#eceef0]">
            {visible.map((product) => (
              <li key={product.id}>
                <label className="flex cursor-pointer items-center gap-3 px-4 py-3 transition hover:bg-[#f7f8fa]">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(product.id)}
                    onChange={(e) => {
                      const { checked } = e.target;
                      onChange((prev) => (checked ? [...prev, product.id] : prev.filter((id) => id !== product.id)));
                    }}
                    className="h-5 w-5 accent-[#4156b8]"
                  />
                  <img src={product.image} alt="" loading="lazy" className="h-10 w-12 rounded border border-[#eceef0] bg-white object-cover" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-[#34415e]">{internalNameOf(product)}</span>
                  <span className="shrink-0 text-xs text-[#8992a4]">{product.brand}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {total > visible.length && (
          <p className="border-t border-[#eceef0] px-4 py-3 text-center text-xs text-[#8992a4]">
            Mostrando {visible.length} de {total.toLocaleString('pt-BR')} produtos. Use a busca para achar os demais.
          </p>
        )}
      </div>
      {selectedIds.length > 0 && (
        <p className="text-sm font-semibold text-[#4156b8]">
          {selectedIds.length} {selectedIds.length === 1 ? 'produto selecionado' : 'produtos selecionados'}
        </p>
      )}
    </div>
  );
});
TagProductPicker.displayName = 'TagProductPicker';
