import React, { useState } from 'react';
import { CustomSelect } from '../../components/CustomSelect';
import { EyewearProduct } from '../../types';
import { updateProducts } from '../../lib/siteStore';
import { Field, ghostBtn, inputCls, Modal, Notice, primaryBtn, STORAGE_FULL_MSG } from './ui';

type PriceMode = 'set' | 'increase-pct' | 'decrease-pct' | 'increase-value' | 'decrease-value';
type TextMode = 'replace' | 'append' | 'prepend';
type OriginalMode = 'set' | 'current' | 'remove';

const PRICE_MODES: { value: PriceMode; label: string }[] = [
  { value: 'set', label: 'Definir novo preço' },
  { value: 'increase-pct', label: 'Aumentar em %' },
  { value: 'decrease-pct', label: 'Diminuir em %' },
  { value: 'increase-value', label: 'Aumentar em R$' },
  { value: 'decrease-value', label: 'Diminuir em R$' },
];

const ORIGINAL_MODES: { value: OriginalMode; label: string }[] = [
  { value: 'current', label: 'Usar o preço atual como "De"' },
  { value: 'set', label: 'Definir valor' },
  { value: 'remove', label: 'Remover preço "De"' },
];

const TEXT_MODES: { value: TextMode; label: string }[] = [
  { value: 'replace', label: 'Substituir' },
  { value: 'append', label: 'Adicionar no final' },
  { value: 'prepend', label: 'Adicionar no início' },
];

const CATEGORIES: { value: EyewearProduct['category']; label: string }[] = [
  { value: 'armacoes', label: 'Armações' },
  { value: 'oculos-de-sol', label: 'Óculos de Sol' },
  { value: 'lentes-de-grau', label: 'Lentes de Grau' },
  { value: 'rayban-meta', label: 'Ray-Ban Meta' },
];

type TextKey = 'description' | 'fullStory' | 'seoTitle' | 'seoDescription' | 'brand' | 'subcategory' | 'badge' | 'material' | 'shape' | 'warranty' | 'origin';

const TEXT_FIELDS: { key: TextKey; label: string; long?: boolean }[] = [
  { key: 'description', label: 'Descrição curta', long: true },
  { key: 'fullStory', label: 'História completa', long: true },
  { key: 'seoTitle', label: 'Título para buscadores' },
  { key: 'seoDescription', label: 'Descrição para buscadores', long: true },
  { key: 'brand', label: 'Marca' },
  { key: 'subcategory', label: 'Subcategoria' },
  { key: 'badge', label: 'Selo' },
  { key: 'material', label: 'Material' },
  { key: 'shape', label: 'Formato' },
  { key: 'warranty', label: 'Garantia' },
  { key: 'origin', label: 'Origem' },
];

const parseMoney = (v: string) => {
  const n = Number(v.replace(/\s|R\$/g, '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};
const round2 = (n: number) => Math.round(n * 100) / 100;

/* Troca {nome}, {marca}, {sku}, {categoria} pelo dado de cada produto */
const fillPlaceholders = (text: string, p: EyewearProduct) =>
  text
    .replace(/\{nome\}/gi, p.name)
    .replace(/\{marca\}/gi, p.brand || '')
    .replace(/\{sku\}/gi, p.sku || p.id)
    .replace(/\{categoria\}/gi, CATEGORIES.find((c) => c.value === p.category)?.label ?? p.category);

const getText = (p: EyewearProduct, key: TextKey): string => {
  if (key === 'warranty') return p.specs?.warranty ?? '';
  if (key === 'origin') return p.specs?.origin ?? '';
  return (p[key] as string | undefined) ?? '';
};

const setText = (p: EyewearProduct, key: TextKey, value: string): EyewearProduct => {
  if (key === 'warranty' || key === 'origin') return { ...p, specs: { ...p.specs, [key]: value } };
  return { ...p, [key]: value };
};

const Toggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string }> = ({ checked, onChange, label }) => (
  <label className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-[#142344]">
    <input type="checkbox" className="h-4 w-4 accent-[#4156b8] cursor-pointer" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    {label}
  </label>
);

export const BulkEditModal: React.FC<{
  products: EyewearProduct[];
  onClose: () => void;
  onDone: (count: number) => void;
}> = ({ products, onClose, onDone }) => {
  const [priceOn, setPriceOn] = useState(false);
  const [priceMode, setPriceMode] = useState<PriceMode>('set');
  const [priceValue, setPriceValue] = useState('');
  const [originalOn, setOriginalOn] = useState(false);
  const [originalMode, setOriginalMode] = useState<OriginalMode>('current');
  const [originalValue, setOriginalValue] = useState('');
  const [categoryOn, setCategoryOn] = useState(false);
  const [category, setCategory] = useState<EyewearProduct['category']>('armacoes');
  const [statusOn, setStatusOn] = useState(false);
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [texts, setTexts] = useState<Partial<Record<TextKey, { mode: TextMode; value: string }>>>({});
  const [error, setError] = useState<string | null>(null);

  const toggleText = (key: TextKey, on: boolean) =>
    setTexts((prev) => {
      const next = { ...prev };
      if (on) next[key] = { mode: 'replace', value: '' };
      else delete next[key];
      return next;
    });
  const patchText = (key: TextKey, patch: Partial<{ mode: TextMode; value: string }>) =>
    setTexts((prev) => ({ ...prev, [key]: { ...(prev[key] ?? { mode: 'replace', value: '' }), ...patch } }));

  const textKeys = Object.keys(texts) as TextKey[];
  const anyChange = priceOn || originalOn || categoryOn || statusOn || textKeys.length > 0;

  const apply = () => {
    setError(null);
    const priceNum = parseMoney(priceValue);
    if (priceOn && (!priceValue.trim() || !Number.isFinite(priceNum) || priceNum < 0)) {
      setError('Informe um valor válido para o preço.');
      return;
    }
    const originalNum = parseMoney(originalValue);
    if (originalOn && originalMode === 'set' && (!originalValue.trim() || !Number.isFinite(originalNum) || originalNum <= 0)) {
      setError('Informe um valor válido para o preço "De".');
      return;
    }

    const ok = updateProducts(products.map((p) => p.id), (p) => {
      let next = { ...p };
      if (priceOn) {
        const base = next.price;
        const price =
          priceMode === 'set' ? priceNum
          : priceMode === 'increase-pct' ? base * (1 + priceNum / 100)
          : priceMode === 'decrease-pct' ? base * (1 - priceNum / 100)
          : priceMode === 'increase-value' ? base + priceNum
          : base - priceNum;
        next.price = Math.max(0, round2(price));
      }
      if (originalOn) {
        if (originalMode === 'remove') delete next.originalPrice;
        else if (originalMode === 'set') next.originalPrice = round2(originalNum);
        else next.originalPrice = p.price;
        if (next.originalPrice !== undefined && next.originalPrice <= next.price) delete next.originalPrice;
      }
      if (categoryOn) next.category = category;
      if (statusOn) next.active = status === 'active';
      textKeys.forEach((key) => {
        const { mode, value } = texts[key]!;
        const filled = fillPlaceholders(value, p);
        const current = getText(next, key);
        const joined =
          mode === 'replace' ? filled
          : mode === 'append' ? (current ? `${current} ${filled}` : filled)
          : (current ? `${filled} ${current}` : filled);
        next = setText(next, key, joined);
      });
      return next;
    });
    if (!ok) {
      setError(STORAGE_FULL_MSG);
      return;
    }
    onDone(products.length);
  };

  const box = 'rounded-xl border border-[#e1e5ec] bg-white p-3 sm:p-4 space-y-3';

  return (
    <Modal title={`Editar ${products.length} ${products.length === 1 ? 'produto' : 'produtos'} de uma vez`} onClose={onClose} wide>
      <div className="space-y-4">
        <p className="text-xs text-[#596276]">
          Marque só o que quer alterar. O que ficar desmarcado continua como está em cada produto.
          Nos textos, use <b>{'{nome}'}</b>, <b>{'{marca}'}</b>, <b>{'{sku}'}</b> ou <b>{'{categoria}'}</b> para inserir o dado de cada produto.
        </p>

        <div className="grid gap-3 md:grid-cols-2">
          <div className={box}>
            <Toggle checked={priceOn} onChange={setPriceOn} label="Preço de venda" />
            {priceOn && (
              <div className="grid grid-cols-2 gap-2">
                <CustomSelect searchable className={inputCls} value={priceMode} onChange={setPriceMode} options={PRICE_MODES} />
                <input
                  className={inputCls}
                  inputMode="decimal"
                  placeholder={priceMode.endsWith('pct') ? 'Ex.: 10' : 'Ex.: 299,90'}
                  value={priceValue}
                  onChange={(e) => setPriceValue(e.target.value)}
                />
              </div>
            )}
          </div>

          <div className={box}>
            <Toggle checked={originalOn} onChange={setOriginalOn} label='Preço original ("De")' />
            {originalOn && (
              <div className="grid grid-cols-2 gap-2">
                <CustomSelect searchable className={inputCls} value={originalMode} onChange={setOriginalMode} options={ORIGINAL_MODES} />
                {originalMode === 'set' && (
                  <input className={inputCls} inputMode="decimal" placeholder="Ex.: 399,90" value={originalValue} onChange={(e) => setOriginalValue(e.target.value)} />
                )}
              </div>
            )}
          </div>

          <div className={box}>
            <Toggle checked={categoryOn} onChange={setCategoryOn} label="Categoria" />
            {categoryOn && <CustomSelect searchable className={inputCls} value={category} onChange={setCategory} options={CATEGORIES} />}
          </div>

          <div className={box}>
            <Toggle checked={statusOn} onChange={setStatusOn} label="Status na loja" />
            {statusOn && (
              <CustomSelect
                searchable
                className={inputCls}
                value={status}
                onChange={setStatus}
                options={[{ value: 'active', label: 'Ativo (aparece na loja)' }, { value: 'inactive', label: 'Inativo (oculto)' }] as const}
              />
            )}
          </div>

          {TEXT_FIELDS.map((f) => {
            const entry = texts[f.key];
            return (
              <div key={f.key} className={`${box} ${f.long ? 'md:col-span-2' : ''}`}>
                <Toggle checked={!!entry} onChange={(on) => toggleText(f.key, on)} label={f.label} />
                {entry && (
                  <div className="space-y-2">
                    <CustomSelect searchable className={inputCls} value={entry.mode} onChange={(mode) => patchText(f.key, { mode })} options={TEXT_MODES} />
                    <Field label={entry.mode === 'replace' ? 'Novo texto (vazio apaga)' : 'Texto a adicionar'}>
                      {f.long ? (
                        <textarea className={`${inputCls} min-h-[90px]`} value={entry.value} onChange={(e) => patchText(f.key, { value: e.target.value })} />
                      ) : (
                        <input className={inputCls} value={entry.value} onChange={(e) => patchText(f.key, { value: e.target.value })} />
                      )}
                    </Field>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {error && <Notice kind="error">{error}</Notice>}

        <div className="flex justify-end gap-2 border-t border-[#eef0f4] pt-4">
          <button type="button" className={ghostBtn} onClick={onClose}>Cancelar</button>
          <button type="button" className={primaryBtn} disabled={!anyChange} onClick={apply}>
            <span className="material-symbols-outlined text-[16px]">done_all</span>
            Aplicar em {products.length} {products.length === 1 ? 'produto' : 'produtos'}
          </button>
        </div>
      </div>
    </Modal>
  );
};
