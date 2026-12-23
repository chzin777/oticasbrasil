import React, { useState } from 'react';
import { useToast } from '../../components/ToastContext';
import { createProductTag, getProductTags, useSiteData } from '../../lib/siteStore';
import { ghostBtn, inputCls } from './ui';

/* Tags no cadastro do produto: marca as que já existem ou cria uma nova ali mesmo (a nova já fica marcada) */
export const ProductTagsField: React.FC<{ selectedIds: string[]; onChange: React.Dispatch<React.SetStateAction<string[]>>; allowCreate?: boolean }> = ({ selectedIds, onChange, allowCreate = true }) => {
  useSiteData();
  const toast = useToast();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const tags = getProductTags();
  const sameName = (value: string) => getProductTags()
    .find((tag) => tag.name.trim().toLocaleLowerCase('pt-BR') === value.toLocaleLowerCase('pt-BR'));
  const select = (id: string) => onChange((current) => (current.includes(id) ? current : [...current, id]));

  const add = async () => {
    const value = name.trim();
    if (!value || saving) return;
    if (!sameName(value)) {
      setSaving(true);
      const failure = await createProductTag({ id: '', name: value, color: '#4156b8', assignedProductIds: [], rules: [] });
      setSaving(false);
      if (failure) {
        toast.error('Não foi possível criar a tag', failure);
        return;
      }
    }
    const tag = sameName(value);
    if (tag) select(tag.id);
    setName('');
  };

  return (
    <div className="col-span-2 space-y-3 md:col-span-12">
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {tags.map((tag) => {
            const selected = selectedIds.includes(tag.id);
            return (
              <button
                key={tag.id}
                type="button"
                aria-pressed={selected}
                onClick={() => (selected ? onChange((current) => current.filter((id) => id !== tag.id)) : select(tag.id))}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition hover:cursor-pointer ${
                  selected ? 'border-transparent ring-2 ring-[#4156b8]/20' : 'border-[#e1e5ec] bg-white'
                }`}
                style={selected ? { backgroundColor: `${tag.color}1A`, color: tag.color } : undefined}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tag.color }} />
                {tag.name}
                {selected && <span className="material-symbols-outlined text-[14px]">check</span>}
              </button>
            );
          })}
        </div>
      )}
      {!allowCreate && tags.length === 0 && <p className="text-xs text-[#8992a4]">Nenhuma tag cadastrada.</p>}
      {allowCreate && <div className="flex gap-2">
        <input
          aria-label="Nova tag"
          className={inputCls}
          maxLength={32}
          placeholder="Nova tag. Ex.: Masculino"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault(); // não salva o produto
            void add();
          }}
        />
        <button type="button" onClick={() => void add()} disabled={saving || !name.trim()} className={`${ghostBtn} shrink-0 disabled:opacity-50`}>
          <span className="material-symbols-outlined text-[18px]">add</span>
          {saving ? 'Criando...' : 'Adicionar'}
        </button>
      </div>}
    </div>
  );
};
