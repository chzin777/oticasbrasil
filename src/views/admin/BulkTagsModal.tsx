import React, { useState } from 'react';
import { changeTagsOfProducts } from '../../lib/siteStore';
import { ProductTagsField } from './ProductTagsField';
import { ghostBtn, Modal, Notice, primaryBtn } from './ui';

const MODES = [
  { value: 'add', label: 'Adicionar tags' },
  { value: 'remove', label: 'Remover tags' },
] as const;

/* Põe ou tira tags de todos os produtos selecionados; as outras tags de cada produto não mudam */
export const BulkTagsModal: React.FC<{ productIds: string[]; onClose: () => void; onDone: (message: string) => void }> = ({ productIds, onClose, onDone }) => {
  const [mode, setMode] = useState<'add' | 'remove'>('add');
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const count = `${productIds.length.toLocaleString('pt-BR')} ${productIds.length === 1 ? 'produto' : 'produtos'}`;

  const apply = async () => {
    setSaving(true);
    setError('');
    const failure = await changeTagsOfProducts(mode, tagIds, productIds);
    setSaving(false);
    if (failure) setError(failure);
    else onDone(`${mode === 'add' ? 'Tags adicionadas a' : 'Tags removidas de'} ${count}.`);
  };

  return (
    <Modal title={`Tags de ${count}`} onClose={() => { if (!saving) onClose(); }}>
      <div className="space-y-5">
        <div role="group" aria-label="O que fazer" className="flex gap-2">
          {MODES.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={mode === item.value}
              onClick={() => { setMode(item.value); setError(''); }}
              className={`flex-1 rounded-lg border px-4 py-2.5 text-sm font-bold transition cursor-pointer ${mode === item.value ? 'border-[#4156b8] bg-[#eef0ff] text-[#4156b8]' : 'border-[#dfe5f4] bg-white text-[#566176] hover:bg-[#f8f9fc]'}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-[#596276]">
          {mode === 'add'
            ? 'Marque as tags ou crie uma nova. As que cada produto já tem continuam.'
            : 'Marque as tags que devem sair destes produtos. As outras continuam.'}
        </p>
        <ProductTagsField selectedIds={tagIds} onChange={setTagIds} allowCreate={mode === 'add'} />
        {error && <Notice kind="error">{error}</Notice>}
        <div className="flex justify-end gap-2 border-t border-[#eef0f4] pt-4">
          <button type="button" className={ghostBtn} disabled={saving} onClick={onClose}>Cancelar</button>
          <button type="button" className={primaryBtn} disabled={saving || !tagIds.length} onClick={() => void apply()}>
            <span className="material-symbols-outlined text-[16px]">done_all</span>
            {saving ? 'Salvando...' : `Aplicar em ${count}`}
          </button>
        </div>
      </div>
    </Modal>
  );
};
