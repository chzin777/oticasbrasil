import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useToast } from '../../components/ToastContext';
import { adminRequest, errorMessage } from '../../lib/adminApi';
import { useCatalogProducts, usePromotionsData } from '../../lib/siteStore';
import { DEFAULT_PROMOTIONS, emptyScope, FlashOffer, matchesScope, ProductKit, PromoScope, Promotions } from '../../lib/promotions';
import { Countdown } from '../../components/ProductPromotions';
import type { EyewearProduct } from '../../types';
import { internalNameOf, matchesProduct } from '../../lib/productNames';
import { photo } from '../../lib/photo';
import { Field, fmtBRL, ghostBtn, inputCls, Modal, primaryBtn } from './ui';
import { ConfirmDialog, Toggle } from './controls';

/* Marketing: Frete grátis, Ofertas relâmpago e Kits (compre junto). Cada tela salva só a sua parte. */

const CATEGORIES = [
  { value: 'armacoes', label: 'Armações' },
  { value: 'oculos-de-sol', label: 'Óculos de sol' },
  { value: 'rayban-meta', label: 'Ray-Ban Meta' },
  { value: 'lentes-de-grau', label: 'Lentes de grau' },
];
const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

export const newId = () => `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/* ISO <-> campo datetime-local (horário do navegador) */
const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  // Ano sempre com 4 dígitos: enquanto se digita ele passa por "0002", e sem os zeros o campo se apagava
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const fromLocalInput = (value: string) => {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
};

/* Carrega as promoções e salva só a seção da tela (relendo o resto do servidor para não apagar o que outra tela salvou) */
const usePromotionsSection = <K extends keyof Promotions>(key: K) => {
  const toast = useToast();
  const [value, setValue] = useState<Promotions[K] | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    let active = true;
    adminRequest<{ promotions: Promotions }>('/api/admin/promotions')
      .then((result) => { if (active) setValue(result.promotions[key]); })
      .catch((error: unknown) => toast.error('Não foi possível carregar', errorMessage(error)));
    return () => { active = false; };
  }, [key, toast]);

  const update = useCallback((next: Promotions[K]) => {
    setValue(next);
    setDirty(true);
  }, []);

  /* Salva a seção; com `next`, salva esse valor direto (usado pelas listas, que gravam na hora) */
  const save = async (next?: Promotions[K], message = 'As alterações já valem para a loja.') => {
    const payload = next ?? value;
    if (payload === null) return false;
    setSaving(true);
    try {
      const { promotions } = await adminRequest<{ promotions: Promotions }>('/api/admin/promotions');
      const result = await adminRequest<{ promotions: Promotions }>('/api/admin/promotions', { method: 'PUT', body: { ...DEFAULT_PROMOTIONS, ...promotions, [key]: payload } });
      setValue(result.promotions[key]);
      setDirty(false);
      toast.success('Salvo', message);
      return true;
    } catch (error) {
      toast.error('Não foi possível salvar', errorMessage(error));
      return false;
    } finally {
      setSaving(false);
    }
  };

  return { value, update, save, saving, dirty };
};

export const SaveBar: React.FC<{ dirty: boolean; saving: boolean; onSave: () => void }> = ({ dirty, saving, onSave }) => (
  <div className="sticky bottom-0 z-10 -mx-1 flex items-center justify-end gap-3 border-t border-[#e8ebf1] bg-[#f6f7fb]/95 px-1 py-3 backdrop-blur">
    {dirty && <span className="text-xs text-amber-700">Alterações não salvas</span>}
    <button type="button" onClick={onSave} disabled={saving || !dirty} className={primaryBtn}>
      <span className="material-symbols-outlined text-[18px]">save</span>
      {saving ? 'Salvando...' : 'Salvar'}
    </button>
  </div>
);

const Chip: React.FC<{ label: string; onRemove: () => void }> = ({ label, onRemove }) => (
  <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-[#eef1fb] py-1 pl-3 pr-1 text-xs font-semibold text-[#24324b]">
    <span className="truncate">{label}</span>
    <button type="button" onClick={onRemove} aria-label={`Remover ${label}`} className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full hover:bg-white cursor-pointer">
      <span className="material-symbols-outlined text-[14px]">close</span>
    </button>
  </span>
);

/* Busca de produto por nome ou código */
const ProductSearch: React.FC<{ products: EyewearProduct[]; exclude: string[]; onPick: (product: EyewearProduct) => void; placeholder?: string }> = ({
  products, exclude, onPick, placeholder = 'Buscar produto por nome ou código',
}) => {
  const [query, setQuery] = useState('');
  // A digitação tem prioridade; a lista acompanha logo em seguida
  const q = useDeferredValue(query).trim().toLowerCase();
  const excludeKey = exclude.join('|');
  // Ativos primeiro: o catálogo do ERP tem milhares de inativos, que ocupavam todas as vagas da lista
  const matches = useMemo(() => {
    if (!q) return [];
    const excluded = new Set(excludeKey.split('|'));
    return products
      .filter((product) => !excluded.has(product.id) && matchesProduct(product, q))
      .sort((a, b) => Number(b.active === true) - Number(a.active === true))
      .slice(0, 20);
  }, [products, excludeKey, q]);
  const results = query.trim() ? matches : [];
  return (
    <div className="relative">
      <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-[#9aa1b0]">search</span>
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={placeholder} className={`${inputCls} pl-9`} />
      {results.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-xl border border-[#e8ebf1] bg-white p-1 shadow-xl">
          {results.map((product) => (
            <button
              key={product.id}
              type="button"
              onClick={() => { onPick(product); setQuery(''); }}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-[#f2f4f6] cursor-pointer"
            >
              <img src={photo(product.image, 160)} alt="" loading="lazy" decoding="async" className="h-9 w-9 shrink-0 rounded-md bg-[#eceef0] object-cover" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-[#24324b]">{internalNameOf(product)}</span>
                <span className="block text-[11px] text-[#7b8497]">{product.brand} · {fmtBRL(product.price)}{product.active !== true ? ' · inativo' : ''}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/* Produtos, marcas e categorias de uma regra */
export const ScopeEditor: React.FC<{
  scope: PromoScope;
  onChange: (scope: PromoScope) => void;
  products: EyewearProduct[];
  emptyHint: string;
  /** Mostra a escolha por tags (só onde o servidor aceita: ofertas relâmpago) */
  withTags?: boolean;
}> = ({ scope, onChange, products, emptyHint, withTags = false }) => {
  const { tags } = usePromotionsData();
  const tagIds = scope.tagIds ?? [];
  /* Leva junto os produtos e regras da tag, para a contagem de produtos já sair certa antes de salvar */
  const setTagIds = (ids: string[]) => onChange({
    ...scope,
    tagIds: ids,
    tags: ids.flatMap((id) => {
      const tag = tags.find((item) => item.id === id);
      if (tag) return [{ id, name: tag.name, productIds: tag.assignedProductIds ?? [], rules: tag.rules ?? [] }];
      return scope.tags?.filter((item) => item.id === id) ?? [];
    }),
  });
  const byId = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const brands = useMemo(
    () => [...new Set(products.map((product) => product.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [products],
  );
  const empty = !scope.productIds.length && !scope.brands.length && !scope.categories.length && !tagIds.length;
  return (
    <div className="flex flex-col gap-3">
      <Field label="Categorias">
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((category) => {
            const on = scope.categories.includes(category.value);
            return (
              <button
                key={category.value}
                type="button"
                onClick={() => onChange({ ...scope, categories: on ? scope.categories.filter((value) => value !== category.value) : [...scope.categories, category.value] })}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold cursor-pointer ${on ? 'border-[#061748] bg-[#061748] text-white' : 'border-[#c6c5d0] bg-white text-[#45464f] hover:border-[#4156b8]'}`}
              >
                {category.label}
              </button>
            );
          })}
        </div>
      </Field>
      <Field label="Marcas">
        <select
          value=""
          onChange={(event) => event.target.value && onChange({ ...scope, brands: [...scope.brands, event.target.value] })}
          className={inputCls}
        >
          <option value="">Adicionar marca...</option>
          {brands.filter((brand) => !scope.brands.includes(brand)).map((brand) => <option key={brand} value={brand}>{brand}</option>)}
        </select>
        {scope.brands.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {scope.brands.map((brand) => <Chip key={brand} label={brand} onRemove={() => onChange({ ...scope, brands: scope.brands.filter((value) => value !== brand) })} />)}
          </div>
        )}
      </Field>
      {withTags && (
        <Field label="Tags" hint={tags.length ? 'Produtos que entrarem na tag depois também recebem o desconto.' : 'Nenhuma tag cadastrada. Crie em Catálogo › Tags.'}>
          <select
            value=""
            disabled={!tags.length}
            onChange={(event) => event.target.value && setTagIds([...tagIds, event.target.value])}
            className={inputCls}
          >
            <option value="">Adicionar tag...</option>
            {tags.filter((tag) => !tagIds.includes(tag.id)).map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
          </select>
          {tagIds.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {tagIds.map((id) => (
                <Chip
                  key={id}
                  label={tags.find((tag) => tag.id === id)?.name ?? scope.tags?.find((tag) => tag.id === id)?.name ?? 'Tag excluída'}
                  onRemove={() => setTagIds(tagIds.filter((value) => value !== id))}
                />
              ))}
            </div>
          )}
        </Field>
      )}
      <Field label="Produtos">
        <ProductSearch products={products} exclude={scope.productIds} onPick={(product) => onChange({ ...scope, productIds: [...scope.productIds, product.id] })} />
        {scope.productIds.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {scope.productIds.map((id) => (
              <Chip key={id} label={byId.get(id)?.name || id} onRemove={() => onChange({ ...scope, productIds: scope.productIds.filter((value) => value !== id) })} />
            ))}
          </div>
        )}
      </Field>
      {empty && <p className="text-xs text-[#7b8497]">{emptyHint}</p>}
    </div>
  );
};

export const Loading = () => (
  <div className="flex items-center justify-center gap-2 py-16 text-sm text-[#68748a]">
    <span className="material-symbols-outlined animate-spin text-[18px]">progress_activity</span>
    Carregando...
  </div>
);

/* ---------- Peças compartilhadas ---------- */

export const PageHeader: React.FC<{ title: string; subtitle: string; action?: React.ReactNode }> = ({ title, subtitle, action }) => (
  <header className="flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 className="text-2xl font-black tracking-tight text-[#142344]">{title}</h1>
      <p className="mt-1 max-w-2xl text-sm text-[#7b8495]">{subtitle}</p>
    </div>
    {action}
  </header>
);

export const Panel: React.FC<{ title?: string; subtitle?: string; icon?: string; action?: React.ReactNode; className?: string; children: React.ReactNode }> = ({ title, subtitle, icon, action, className = '', children }) => (
  <section className={`min-w-0 rounded-2xl border border-[#e9edf3] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:p-6 ${className}`}>
    {(title || action) && (
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          {icon && (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#eef1fc] text-[#4156b8]">
              <span className="material-symbols-outlined text-[19px]">{icon}</span>
            </span>
          )}
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-bold text-[#0b1736]">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs leading-relaxed text-[#8a93a8]">{subtitle}</p>}
          </div>
        </div>
        {action}
      </header>
    )}
    {children}
  </section>
);

export const Switch: React.FC<{ checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }> = ({ checked, onChange, label, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    title={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 cursor-pointer ${checked ? 'bg-emerald-500' : 'bg-[#d5d9e2]'}`}
  >
    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
  </button>
);

export const Segmented: React.FC<{ value: string; options: { value: string; label: string }[]; onChange: (value: string) => void }> = ({ value, options, onChange }) => (
  <div className="inline-flex rounded-xl border border-[#e1e6f0] bg-[#f6f7fb] p-1">
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        onClick={() => onChange(option.value)}
        className={`rounded-lg px-4 py-1.5 text-xs font-bold transition cursor-pointer ${value === option.value ? 'bg-white text-[#0b1736] shadow-sm' : 'text-[#7b8495] hover:text-[#0b1736]'}`}
      >
        {option.label}
      </button>
    ))}
  </div>
);

export const IconAction: React.FC<{ icon: string; label: string; onClick: () => void; danger?: boolean }> = ({ icon, label, onClick, danger }) => (
  <button
    type="button"
    onClick={onClick}
    title={label}
    aria-label={label}
    className={`flex h-8 w-8 items-center justify-center rounded-lg transition cursor-pointer ${danger ? 'text-[#8a93a8] hover:bg-red-50 hover:text-red-600' : 'text-[#8a93a8] hover:bg-[#eef1fc] hover:text-[#4156b8]'}`}
  >
    <span className="material-symbols-outlined text-[18px]">{icon}</span>
  </button>
);

const EmptyState: React.FC<{ icon: string; title: string; text: string; action: React.ReactNode }> = ({ icon, title, text, action }) => (
  <div className="flex flex-col items-center rounded-2xl border border-dashed border-[#cfd6e2] bg-white px-6 py-14 text-center">
    <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#eef1fc] text-[#4156b8]">
      <span className="material-symbols-outlined text-[28px]">{icon}</span>
    </span>
    <p className="mt-4 text-base font-bold text-[#142344]">{title}</p>
    <p className="mt-1 max-w-sm text-sm text-[#7b8495]">{text}</p>
    <div className="mt-5">{action}</div>
  </div>
);

/* Resumo em texto de uma regra de produtos */
export const describeScope = (scope: PromoScope, byId: Map<string, EyewearProduct>) => {
  const parts: string[] = [];
  if (scope.categories.length) parts.push(scope.categories.map((value) => CATEGORIES.find((c) => c.value === value)?.label || value).join(', '));
  if (scope.brands.length) parts.push(scope.brands.length <= 2 ? scope.brands.join(', ') : `${scope.brands.length} marcas`);
  if (scope.tagIds?.length) parts.push(scope.tagIds.length <= 2 ? scope.tagIds.map((id) => `Tag ${scope.tags?.find((tag) => tag.id === id)?.name ?? 'excluída'}`).join(', ') : `${scope.tagIds.length} tags`);
  if (scope.productIds.length) parts.push(scope.productIds.length === 1 ? (byId.get(scope.productIds[0])?.name || '1 produto') : `${scope.productIds.length} produtos`);
  return parts.join(' · ');
};

/* Modal em etapas */
interface StepDef { key: string; label: string; icon: string }

const StepperModal: React.FC<{
  title: string;
  steps: StepDef[];
  step: number;
  onStep: (index: number) => void;
  canAdvance: boolean;
  blockReason?: string;
  saving: boolean;
  saveLabel: string;
  onSave: () => void;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, steps, step, onStep, canAdvance, blockReason, saving, saveLabel, onSave, onClose, children }) => {
  const last = step === steps.length - 1;
  return (
    <Modal title={title} onClose={onClose} wide fixedHeight>
      <div className="flex min-h-0 flex-1 flex-col">
        <ol className="mb-6 flex items-start">
          {steps.map((item, index) => {
            const done = index < step;
            const current = index === step;
            return (
              <li key={item.key} className="relative flex flex-1 flex-col items-center gap-1.5">
                {index > 0 && <span className={`absolute right-1/2 top-[15px] h-0.5 w-full ${index <= step ? 'bg-[#4156b8]' : 'bg-[#e5e8ef]'}`} />}
                <button
                  type="button"
                  onClick={() => index < step && onStep(index)}
                  disabled={index > step}
                  className={`relative z-[1] flex h-8 w-8 items-center justify-center rounded-full border-2 transition ${
                    done ? 'border-[#4156b8] bg-[#4156b8] text-white cursor-pointer' : current ? 'border-[#4156b8] bg-white text-[#4156b8] ring-4 ring-[#4156b8]/15' : 'border-[#dfe3ea] bg-white text-[#b4bccb]'
                  }`}
                  aria-current={current ? 'step' : undefined}
                >
                  <span className="material-symbols-outlined text-[16px]">{done ? 'check' : item.icon}</span>
                </button>
                <span className={`hidden text-center text-[11px] sm:block ${current ? 'font-bold text-[#0b1736]' : done ? 'text-[#4a5671]' : 'text-[#a3abbd]'}`}>{item.label}</span>
              </li>
            );
          })}
        </ol>
        <div className="min-h-0 flex-1">{children}</div>
        <footer className="mt-6 flex items-center justify-between gap-3 border-t border-[#eef0f4] pt-4">
          <button type="button" onClick={() => (step === 0 ? onClose() : onStep(step - 1))} className={ghostBtn}>
            {step === 0 ? 'Cancelar' : 'Voltar'}
          </button>
          <div className="flex items-center gap-3">
            {!canAdvance && blockReason && <span className="hidden text-xs text-amber-700 sm:inline">{blockReason}</span>}
            {last ? (
              <button type="button" onClick={onSave} disabled={saving || !canAdvance} className={primaryBtn}>
                <span className="material-symbols-outlined text-[18px]">{saving ? 'progress_activity' : 'check'}</span>
                {saving ? 'Salvando...' : saveLabel}
              </button>
            ) : (
              <button type="button" onClick={() => onStep(step + 1)} disabled={!canAdvance} className={primaryBtn}>
                Próximo
                <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
              </button>
            )}
          </div>
        </footer>
      </div>
    </Modal>
  );
};

const ReviewRow: React.FC<{ label: string; value: React.ReactNode; onEdit?: () => void }> = ({ label, value, onEdit }) => (
  <div className="flex items-start justify-between gap-4 py-3">
    <dt className="w-32 shrink-0 text-xs font-semibold uppercase tracking-wider text-[#8a93a8]">{label}</dt>
    <dd className="min-w-0 flex-1 text-sm text-[#0b1736] break-words">{value}</dd>
    {onEdit && <button type="button" onClick={onEdit} className="shrink-0 text-xs font-bold text-[#4156b8] hover:underline cursor-pointer">Alterar</button>}
  </div>
);

/* ---------- Frete grátis ---------- */

const REGIONS: { label: string; ufs: string[] }[] = [
  { label: 'Norte', ufs: ['AC', 'AM', 'AP', 'PA', 'RO', 'RR', 'TO'] },
  { label: 'Nordeste', ufs: ['AL', 'BA', 'CE', 'MA', 'PB', 'PE', 'PI', 'RN', 'SE'] },
  { label: 'Centro-Oeste', ufs: ['DF', 'GO', 'MS', 'MT'] },
  { label: 'Sudeste', ufs: ['ES', 'MG', 'RJ', 'SP'] },
  { label: 'Sul', ufs: ['PR', 'RS', 'SC'] },
];

const FREE_SHIPPING_SERVICES = [
  { key: 'pac', label: 'PAC' },
  { key: 'sedex', label: 'SEDEX' },
  { key: 'sedex12', label: 'SEDEX 12' },
  { key: 'sedex10', label: 'SEDEX 10' },
];

export const FreeShippingTab: React.FC = () => {
  const { value, update, save, saving, dirty } = usePromotionsSection('freeShipping');
  const { products } = useCatalogProducts({ includeInactive: true });
  const byId = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  if (!value) return <Loading />;
  const set = (patch: Partial<typeof value>) => update({ ...value, ...patch });
  const include = describeScope(value.include, byId);
  const exclude = describeScope(value.exclude, byId);
  const services = value.services ?? [];
  const serviceNames = FREE_SHIPPING_SERVICES.filter((service) => services.includes(service.key)).map((service) => service.label);
  const toggleUfs = (ufs: string[]) => {
    const all = ufs.every((uf) => value.states.includes(uf));
    set({ states: all ? value.states.filter((uf) => !ufs.includes(uf)) : [...new Set([...value.states, ...ufs])] });
  };
  const sentence = [
    value.minSubtotal > 0 ? `em compras a partir de ${fmtBRL(value.minSubtotal)}` : 'em qualquer valor de compra',
    value.minItems > 1 ? `com pelo menos ${value.minItems} itens` : '',
    include ? `para ${include}` : 'para todos os produtos',
    exclude ? `(exceto ${exclude})` : '',
    value.states.length ? `entregues em ${value.states.length <= 4 ? value.states.join(', ') : `${value.states.length} estados`}` : 'em todo o Brasil',
    serviceNames.length ? `no ${serviceNames.join(' e ')}` : 'na opção de entrega mais barata',
  ].filter(Boolean).join(' ');

  return (
    <div className="flex w-full flex-col gap-5">
      <PageHeader title="Frete grátis" subtitle="A sacola mostra quanto falta para ganhar frete grátis, e os produtos e pedidos que se enquadram ganham o selo. Escolha abaixo quais serviços dos Correios ficam grátis." />

      {/* Resumo da regra */}
      <section className={`relative overflow-hidden rounded-2xl border p-6 ${value.enabled ? 'border-[#c9d3f5] bg-gradient-to-br from-[#eef1fc] via-white to-white' : 'border-[#e9edf3] bg-white'}`}>
        <div className="flex flex-wrap items-center gap-5">
          <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${value.enabled ? 'bg-[#4156b8] text-white shadow-lg shadow-[#4156b8]/25' : 'bg-[#f1f3f8] text-[#a3abbd]'}`}>
            <span className="material-symbols-outlined text-[30px]">local_shipping</span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-sm font-bold text-[#0b1736]">
              {value.enabled ? 'Frete grátis ligado' : 'Frete grátis desligado'}
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${value.enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-[#f1f3f8] text-[#8a93a8]'}`}>
                {value.enabled ? 'Na loja' : 'Fora do ar'}
              </span>
            </p>
            <p className="mt-1 text-sm leading-relaxed text-[#4a5671]">
              {value.enabled ? <>Frete grátis {sentence}.</> : 'Ligue para oferecer frete grátis na loja. Nada aparece para o cliente enquanto estiver desligado.'}
            </p>
          </div>
          <Switch checked={value.enabled} onChange={(enabled) => set({ enabled })} label="Frete grátis ativo" />
        </div>
      </section>

      <div className={`grid items-start gap-5 xl:grid-cols-3 ${value.enabled ? '' : 'opacity-60'}`}>
        <Panel title="Condições" subtitle="O que a sacola precisa ter" icon="rule">
          <div className="space-y-4">
            <Field label="Valor mínimo da compra" hint="Soma dos produtos que participam. 0 = qualquer valor.">
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-[#8a93a8]">R$</span>
                <input type="number" min={0} step="0.01" value={value.minSubtotal} onChange={(event) => set({ minSubtotal: Number(event.target.value) || 0 })} className={`${inputCls} pl-10`} />
              </div>
            </Field>
            <Field label="Quantidade mínima de itens" hint="Itens que participam, somados.">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => set({ minItems: Math.max(1, value.minItems - 1) })} className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#dfe4ec] text-[#4a5671] hover:border-[#4156b8] cursor-pointer" aria-label="Menos">
                  <span className="material-symbols-outlined text-[18px]">remove</span>
                </button>
                <div className="w-20"><input type="number" min={1} step={1} value={value.minItems} onChange={(event) => set({ minItems: Math.max(1, Math.round(Number(event.target.value) || 1)) })} className={`${inputCls} text-center`} /></div>
                <button type="button" onClick={() => set({ minItems: value.minItems + 1 })} className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#dfe4ec] text-[#4a5671] hover:border-[#4156b8] cursor-pointer" aria-label="Mais">
                  <span className="material-symbols-outlined text-[18px]">add</span>
                </button>
              </div>
            </Field>
          </div>
        </Panel>

        <Panel title="Onde vale" subtitle="Nada escolhido: todos os produtos participam" icon="check_circle">
          <ScopeEditor scope={value.include} onChange={(next) => set({ include: next })} products={products} emptyHint="Todos os produtos participam." />
        </Panel>

        <Panel title="Exceções" subtitle="Nunca contam para o frete grátis, mesmo dentro de uma marca ou categoria que participa" icon="block">
          <ScopeEditor scope={value.exclude} onChange={(next) => set({ exclude: next })} products={products} emptyHint="Sem exceções." />
        </Panel>
      </div>

      <Panel
        className={value.enabled ? '' : 'opacity-60'}
        title="Estados atendidos"
        subtitle={value.states.length ? `${value.states.length} ${value.states.length === 1 ? 'estado marcado' : 'estados marcados'}` : 'Nenhum marcado: vale para todo o Brasil'}
        icon="map"
        action={value.states.length > 0 ? <button type="button" onClick={() => set({ states: [] })} className="text-xs font-bold text-[#4156b8] hover:underline cursor-pointer">Todo o Brasil</button> : undefined}
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {REGIONS.map((region) => {
            const all = region.ufs.every((uf) => value.states.includes(uf));
            return (
              <div key={region.label} className="rounded-xl border border-[#eef0f4] bg-[#fafbfd] p-3">
                <button type="button" onClick={() => toggleUfs(region.ufs)} className="mb-2.5 flex w-full items-center justify-between text-xs font-bold text-[#24324b] hover:text-[#4156b8] cursor-pointer">
                  {region.label}
                  <span className="text-[11px] font-semibold text-[#4156b8]">{all ? 'Desmarcar' : 'Marcar todos'}</span>
                </button>
                <div className="flex flex-wrap gap-1.5">
                  {region.ufs.map((uf) => {
                    const on = value.states.includes(uf);
                    return (
                      <button
                        key={uf}
                        type="button"
                        onClick={() => set({ states: on ? value.states.filter((item) => item !== uf) : [...value.states, uf] })}
                        className={`w-11 rounded-lg border py-1.5 text-xs font-bold transition cursor-pointer ${on ? 'border-[#4156b8] bg-[#4156b8] text-white' : 'border-[#dfe3ea] bg-white text-[#4a5671] hover:border-[#4156b8]'}`}
                      >
                        {uf}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </Panel>

      <Panel
        className={value.enabled ? '' : 'opacity-60'}
        title="Serviços com frete grátis"
        subtitle={services.length ? 'Só os marcados ficam grátis; os outros seguem pagos' : 'Nenhum marcado: fica grátis a opção mais barata do CEP'}
        icon="local_shipping"
        action={services.length > 0 ? <button type="button" onClick={() => set({ services: [] })} className="text-xs font-bold text-[#4156b8] hover:underline cursor-pointer">Mais barata</button> : undefined}
      >
        <div className="flex flex-wrap gap-2">
          {FREE_SHIPPING_SERVICES.map((service) => {
            const on = services.includes(service.key);
            return (
              <button
                key={service.key}
                type="button"
                onClick={() => set({ services: on ? services.filter((item) => item !== service.key) : [...services, service.key] })}
                className={`rounded-xl border px-4 py-2 text-sm font-bold transition cursor-pointer ${on ? 'border-[#4156b8] bg-[#4156b8] text-white' : 'border-[#dfe3ea] bg-white text-[#4a5671] hover:border-[#4156b8]'}`}
              >
                {service.label}
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-[#8a93a8]">O serviço também precisa estar ligado em Configurações › Entrega.</p>
      </Panel>

      <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} />
    </div>
  );
};

/* ---------- Ofertas relâmpago ---------- */

const offerStatus = (offer: FlashOffer) => {
  const now = Date.now();
  if (!offer.active) return { key: 'paused', label: 'Pausada', cls: 'bg-slate-100 text-slate-600 ring-slate-200', dot: 'bg-slate-400' };
  if (!offer.startsAt || !offer.endsAt) return { key: 'draft', label: 'Sem datas', cls: 'bg-amber-50 text-amber-800 ring-amber-200', dot: 'bg-amber-500' };
  if (now < Date.parse(offer.startsAt)) return { key: 'scheduled', label: 'Agendada', cls: 'bg-sky-50 text-sky-800 ring-sky-200', dot: 'bg-sky-500' };
  if (now >= Date.parse(offer.endsAt)) return { key: 'ended', label: 'Encerrada', cls: 'bg-slate-100 text-slate-600 ring-slate-200', dot: 'bg-slate-400' };
  return { key: 'live', label: 'No ar', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200', dot: 'bg-emerald-500 animate-pulse' };
};

const discountText = (type: 'percentage' | 'fixed', amount: number) => (type === 'percentage' ? `${amount.toLocaleString('pt-BR')}% OFF` : `${fmtBRL(amount)} OFF`);
const periodText = (startsAt: string | null, endsAt: string | null) => {
  if (!startsAt || !endsAt) return 'Sem período definido';
  const fmt = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  return `${fmt(startsAt)} → ${fmt(endsAt)}`;
};

const blankOffer = (): FlashOffer => {
  const start = new Date();
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() + 1);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return {
    id: newId(), name: '', active: true, startsAt: start.toISOString(), endsAt: end.toISOString(),
    discountType: 'percentage', discountValue: 15, scope: emptyScope(), unitsPerProduct: 0, showOnHome: true,
  };
};

const OFFER_STEPS: StepDef[] = [
  { key: 'basics', label: 'Oferta', icon: 'bolt' },
  { key: 'discount', label: 'Desconto', icon: 'sell' },
  { key: 'products', label: 'Produtos', icon: 'inventory_2' },
  { key: 'period', label: 'Período', icon: 'schedule' },
  { key: 'review', label: 'Revisão', icon: 'fact_check' },
];

const OfferWizard: React.FC<{
  initial: FlashOffer;
  isNew: boolean;
  products: EyewearProduct[];
  saving: boolean;
  onSave: (offer: FlashOffer) => void;
  onClose: () => void;
}> = ({ initial, isNew, products, saving, onSave, onClose }) => {
  const [offer, setOffer] = useState<FlashOffer>(initial);
  const [step, setStep] = useState(0);
  const set = (patch: Partial<FlashOffer>) => setOffer((current) => ({ ...current, ...patch }));
  const byId = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const matched = useMemo(() => products.filter((product) => product.active === true && matchesScope(product, offer.scope, false)), [products, offer.scope]);
  const sample = matched[0] || products.find((product) => product.active === true);
  const samplePrice = sample ? Number(sample.price) || 0 : 500;
  const samplePromo = offer.discountType === 'fixed' ? Math.max(0.01, samplePrice - offer.discountValue) : samplePrice * (1 - offer.discountValue / 100);

  const checks = [
    { ok: offer.name.trim().length >= 3, reason: 'Dê um nome para a oferta.' },
    { ok: offer.discountValue > 0 && (offer.discountType === 'fixed' || offer.discountValue < 100), reason: 'Informe um desconto válido.' },
    { ok: offer.scope.productIds.length + offer.scope.brands.length + offer.scope.categories.length + (offer.scope.tagIds?.length ?? 0) > 0, reason: 'Escolha pelo menos uma categoria, marca, tag ou produto.' },
    { ok: !!offer.startsAt && !!offer.endsAt && Date.parse(offer.endsAt) > Date.parse(offer.startsAt), reason: 'O fim precisa ser depois do início.' },
    { ok: true, reason: '' },
  ];
  const canAdvance = checks.slice(0, step + 1).every((check) => check.ok);
  const blockReason = checks.slice(0, step + 1).find((check) => !check.ok)?.reason;

  const preset = (hours: number | 'weekend') => {
    const start = new Date();
    start.setSeconds(0, 0);
    if (hours === 'weekend') {
      const friday = new Date(start);
      friday.setDate(start.getDate() + ((5 - start.getDay() + 7) % 7));
      friday.setHours(18, 0, 0, 0);
      const sunday = new Date(friday);
      sunday.setDate(friday.getDate() + 2);
      sunday.setHours(23, 59, 0, 0);
      set({ startsAt: (friday < start ? start : friday).toISOString(), endsAt: sunday.toISOString() });
      return;
    }
    set({ startsAt: start.toISOString(), endsAt: new Date(start.getTime() + hours * 3600_000).toISOString() });
  };

  return (
    <StepperModal
      title={isNew ? 'Nova oferta relâmpago' : `Editar: ${initial.name || 'oferta'}`}
      steps={OFFER_STEPS}
      step={step}
      onStep={setStep}
      canAdvance={canAdvance}
      blockReason={blockReason}
      saving={saving}
      saveLabel={isNew ? 'Criar oferta' : 'Salvar oferta'}
      onSave={() => onSave({ ...offer, name: offer.name.trim() })}
      onClose={onClose}
    >
      {step === 0 && (
        <div className="space-y-5">
          <Field label="Nome da oferta" hint="Aparece na faixa da home e na página do produto. Ex.: Semana do Óculos de Sol">
            <input autoFocus value={offer.name} maxLength={60} onChange={(event) => set({ name: event.target.value })} className={`${inputCls} text-base font-semibold`} placeholder="Ex.: Black Friday Ray-Ban" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Toggle checked={offer.active} onChange={(active) => set({ active })} label="Ativa" description="Pausada, não vale mesmo dentro do período." />
            <Toggle checked={offer.showOnHome} onChange={(showOnHome) => set({ showOnHome })} label="Mostrar na home" description="Faixa com contador no topo da home." />
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
          <div className="space-y-5">
            <Field label="Tipo de desconto">
              <Segmented value={offer.discountType} onChange={(type) => set({ discountType: type as FlashOffer['discountType'] })} options={[{ value: 'percentage', label: 'Porcentagem (%)' }, { value: 'fixed', label: 'Valor fixo (R$)' }]} />
            </Field>
            <Field label={offer.discountType === 'percentage' ? 'Desconto (%)' : 'Desconto em reais por produto'}>
              <div className="flex flex-wrap items-center gap-2">
                <input type="number" min={0} step={offer.discountType === 'percentage' ? 1 : 0.01} value={offer.discountValue} onChange={(event) => set({ discountValue: Number(event.target.value) || 0 })} className={`${inputCls} w-32 text-lg font-bold`} />
                {offer.discountType === 'percentage' && [10, 15, 20, 30, 40].map((pct) => (
                  <button key={pct} type="button" onClick={() => set({ discountValue: pct })} className={`rounded-full border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${offer.discountValue === pct ? 'border-[#4156b8] bg-[#4156b8] text-white' : 'border-[#dfe3ea] text-[#4a5671] hover:border-[#4156b8]'}`}>
                    {pct}%
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Limite de unidades por produto" hint="Quando vender esse tanto, o produto volta ao preço normal. 0 = sem limite (aparece a barra “% vendido” quando há limite).">
              <input type="number" min={0} step={1} value={offer.unitsPerProduct} onChange={(event) => set({ unitsPerProduct: Math.max(0, Math.round(Number(event.target.value) || 0)) })} className={`${inputCls} w-32`} />
            </Field>
          </div>
          <div className="rounded-2xl bg-gradient-to-br from-[#e8392f] to-[#f7915e] p-5 text-white shadow-lg shadow-[#e8392f]/20">
            <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider"><span className="material-symbols-outlined text-[16px]">bolt</span>Prévia</p>
            <p className="mt-3 text-3xl font-black">{discountText(offer.discountType, offer.discountValue || 0)}</p>
            <p className="mt-3 truncate text-xs text-white/80">{sample?.name || 'Produto de exemplo'}</p>
            <p className="text-sm text-white/80 line-through">{fmtBRL(samplePrice)}</p>
            <p className="text-2xl font-black">{fmtBRL(Math.max(0, samplePromo))}</p>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <ScopeEditor scope={offer.scope} onChange={(scope) => set({ scope })} products={products} withTags emptyHint="Escolha pelo menos uma categoria, marca, tag ou produto." />
          <div className="flex items-center gap-2 rounded-xl bg-[#f6f7fb] px-4 py-3 text-sm text-[#4a5671]">
            <span className="material-symbols-outlined text-[18px] text-[#4156b8]">inventory_2</span>
            <span><strong className="text-[#0b1736]">{matched.length.toLocaleString('pt-BR')}</strong> {matched.length === 1 ? 'produto ativo entra' : 'produtos ativos entram'} nesta oferta.</span>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            <span className="self-center text-xs font-semibold text-[#8a93a8]">Atalhos:</span>
            {[['Próximas 24h', 24], ['48 horas', 48], ['7 dias', 168], ['Fim de semana', 'weekend']].map(([label, hours]) => (
              <button key={String(label)} type="button" onClick={() => preset(hours as number | 'weekend')} className="rounded-full border border-[#dfe3ea] px-3 py-1.5 text-xs font-bold text-[#4a5671] transition hover:border-[#4156b8] hover:text-[#4156b8] cursor-pointer">
                {label}
              </button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Começa em">
              <input type="datetime-local" value={toLocalInput(offer.startsAt)} onChange={(event) => set({ startsAt: fromLocalInput(event.target.value) })} className={inputCls} />
            </Field>
            <Field label="Termina em">
              <input type="datetime-local" value={toLocalInput(offer.endsAt)} onChange={(event) => set({ endsAt: fromLocalInput(event.target.value) })} className={inputCls} />
            </Field>
          </div>
          {offer.startsAt && offer.endsAt && Date.parse(offer.endsAt) > Date.parse(offer.startsAt) && (
            <p className="flex items-center gap-2 text-sm text-[#4a5671]">
              <span className="material-symbols-outlined text-[18px] text-[#4156b8]">timer</span>
              Duração: <strong className="text-[#0b1736]">{(() => {
                const hours = Math.round((Date.parse(offer.endsAt) - Date.parse(offer.startsAt)) / 3600_000);
                return hours >= 48 ? `${Math.round(hours / 24)} dias` : `${hours} horas`;
              })()}</strong>
            </p>
          )}
        </div>
      )}

      {step === 4 && (
        <dl className="divide-y divide-[#f1f3f8] rounded-2xl border border-[#eef0f4] px-5">
          <ReviewRow label="Nome" value={offer.name} onEdit={() => setStep(0)} />
          <ReviewRow label="Situação" value={`${offer.active ? 'Ativa' : 'Pausada'}${offer.showOnHome ? ' · aparece na home' : ''}`} onEdit={() => setStep(0)} />
          <ReviewRow label="Desconto" value={`${discountText(offer.discountType, offer.discountValue)}${offer.unitsPerProduct ? ` · até ${offer.unitsPerProduct} un. por produto` : ' · sem limite de unidades'}`} onEdit={() => setStep(1)} />
          <ReviewRow label="Produtos" value={`${describeScope(offer.scope, byId)} (${matched.length} ativos)`} onEdit={() => setStep(2)} />
          <ReviewRow label="Período" value={periodText(offer.startsAt, offer.endsAt)} onEdit={() => setStep(3)} />
        </dl>
      )}
    </StepperModal>
  );
};

export const FlashOffersTab: React.FC = () => {
  const { value, save, saving } = usePromotionsSection('flashOffers');
  const { products } = useCatalogProducts({ includeInactive: true });
  const byId = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const [editing, setEditing] = useState<{ offer: FlashOffer; isNew: boolean } | null>(null);
  const [removing, setRemoving] = useState<FlashOffer | null>(null);
  const [filter, setFilter] = useState('all');
  if (!value) return <Loading />;

  const counts = value.reduce<Record<string, number>>((acc, offer) => { const key = offerStatus(offer).key; acc[key] = (acc[key] || 0) + 1; return acc; }, {});
  const visible = value.filter((offer) => filter === 'all' || offerStatus(offer).key === filter);
  const persist = async (next: FlashOffer[], message: string) => save(next, message);

  return (
    <div className="flex w-full flex-col gap-5">
      <PageHeader
        title="Ofertas relâmpago"
        subtitle="Preço especial por tempo limitado, com contador na loja. Se um produto estiver em mais de uma oferta, vale a primeira da lista."
        action={(
          <button type="button" onClick={() => setEditing({ offer: blankOffer(), isNew: true })} className={primaryBtn}>
            <span className="material-symbols-outlined text-[18px]">add</span>
            Nova oferta
          </button>
        )}
      />

      {value.length === 0 ? (
        <EmptyState
          icon="bolt"
          title="Nenhuma oferta criada"
          text="Crie uma oferta com desconto e prazo. Ela aparece com contador na home e nas páginas dos produtos."
          action={<button type="button" onClick={() => setEditing({ offer: blankOffer(), isNew: true })} className={primaryBtn}><span className="material-symbols-outlined text-[18px]">add</span>Criar primeira oferta</button>}
        />
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {[['all', 'Todas', value.length], ['live', 'No ar', counts.live || 0], ['scheduled', 'Agendadas', counts.scheduled || 0], ['paused', 'Pausadas', counts.paused || 0], ['ended', 'Encerradas', counts.ended || 0]].map(([key, label, count]) => (
              <button
                key={String(key)}
                type="button"
                onClick={() => setFilter(String(key))}
                className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${filter === key ? 'border-[#0b1736] bg-[#0b1736] text-white' : 'border-[#e1e6f0] bg-white text-[#4a5671] hover:border-[#4156b8]'}`}
              >
                {label}
                <span className={`rounded-full px-1.5 text-[10px] tabular-nums ${filter === key ? 'bg-white/20' : 'bg-[#f1f3f8]'}`}>{count}</span>
              </button>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
            {visible.map((offer) => {
              const status = offerStatus(offer);
              const start = offer.startsAt ? Date.parse(offer.startsAt) : 0;
              const end = offer.endsAt ? Date.parse(offer.endsAt) : 0;
              const elapsed = end > start ? Math.min(100, Math.max(0, ((Date.now() - start) / (end - start)) * 100)) : 0;
              const matched = products.filter((product) => product.active === true && matchesScope(product, offer.scope, false)).length;
              return (
                <article key={offer.id} className="group flex flex-col overflow-hidden rounded-2xl border border-[#e9edf3] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition hover:shadow-[0_10px_28px_-14px_rgba(16,24,40,0.25)]">
                  <div className={`flex items-center justify-between gap-3 px-5 py-4 ${status.key === 'live' ? 'bg-gradient-to-r from-[#e8392f] to-[#f7915e] text-white' : 'bg-[#f6f7fb] text-[#0b1736]'}`}>
                    <p className="text-2xl font-black tracking-tight">{discountText(offer.discountType, offer.discountValue)}</p>
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset ${status.key === 'live' ? 'bg-white/20 text-white ring-white/30' : status.cls}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${status.key === 'live' ? 'bg-white animate-pulse' : status.dot}`} />
                      {status.label}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col gap-3 p-5">
                    <div>
                      <h3 className="truncate text-base font-bold text-[#0b1736]">{offer.name}</h3>
                      <p className="mt-0.5 truncate text-xs text-[#8a93a8]">{describeScope(offer.scope, byId) || 'Sem produtos'}{products.length > 0 && ` · ${matched} ${matched === 1 ? 'produto ativo' : 'produtos ativos'}`}</p>
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-[11px] text-[#8a93a8]">
                        <span className="flex items-center gap-1"><span className="material-symbols-outlined text-[14px]">schedule</span>{periodText(offer.startsAt, offer.endsAt)}</span>
                        {status.key === 'live' && offer.endsAt && <span className="font-bold text-[#e8392f]">termina em <Countdown endsAt={offer.endsAt} /></span>}
                      </div>
                      {status.key === 'live' && (
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#fde2df]">
                          <div className="h-full rounded-full bg-gradient-to-r from-[#e8392f] to-[#f7915e]" style={{ width: `${elapsed}%` }} />
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {offer.showOnHome && <span className="rounded-full bg-[#eef1fc] px-2 py-0.5 text-[10px] font-bold text-[#4156b8]">Na home</span>}
                      <span className="rounded-full bg-[#f1f3f8] px-2 py-0.5 text-[10px] font-bold text-[#4a5671]">{offer.unitsPerProduct ? `Até ${offer.unitsPerProduct} un. por produto` : 'Sem limite de unidades'}</span>
                    </div>
                  </div>
                  <footer className="flex items-center justify-between gap-2 border-t border-[#f1f3f8] px-4 py-2.5">
                    <label className="flex items-center gap-2 text-xs font-semibold text-[#4a5671]">
                      <Switch checked={offer.active} disabled={saving} label={offer.active ? 'Pausar oferta' : 'Ativar oferta'} onChange={(active) => void persist(value.map((item) => (item.id === offer.id ? { ...item, active } : item)), active ? 'Oferta ativada.' : 'Oferta pausada.')} />
                      {offer.active ? 'Ativa' : 'Pausada'}
                    </label>
                    <div className="flex items-center gap-0.5">
                      <IconAction icon="edit" label="Editar" onClick={() => setEditing({ offer, isNew: false })} />
                      <IconAction icon="content_copy" label="Duplicar" onClick={() => setEditing({ offer: { ...offer, id: newId(), name: `${offer.name} (cópia)` }, isNew: true })} />
                      <IconAction icon="delete" label="Excluir" danger onClick={() => setRemoving(offer)} />
                    </div>
                  </footer>
                </article>
              );
            })}
          </div>
          {visible.length === 0 && <p className="py-8 text-center text-sm text-[#7b8495]">Nenhuma oferta nesta situação.</p>}
        </>
      )}

      {editing && (
        <OfferWizard
          initial={editing.offer}
          isNew={editing.isNew}
          products={products}
          saving={saving}
          onClose={() => setEditing(null)}
          onSave={(offer) => {
            const next = editing.isNew ? [offer, ...value] : value.map((item) => (item.id === offer.id ? offer : item));
            void persist(next, editing.isNew ? 'Oferta criada.' : 'Oferta atualizada.').then((ok) => ok && setEditing(null));
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title="Excluir oferta?"
          heading="A oferta sai da loja na hora"
          message="Os produtos voltam ao preço normal. Pedidos já feitos não mudam."
          subjectLabel="Oferta"
          subject={removing.name}
          confirmLabel="Excluir oferta"
          cancelLabel="Voltar"
          icon="delete"
          danger
          busy={saving}
          onConfirm={() => void persist(value.filter((item) => item.id !== removing.id), 'Oferta excluída.').then((ok) => ok && setRemoving(null))}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
};

/* ---------- Kits (compre junto) ---------- */

const kitPrices = (kit: ProductKit, byId: Map<string, EyewearProduct>) => {
  const full = kit.items.reduce((sum, item) => sum + (Number(byId.get(item.productId)?.price) || 0) * item.quantity, 0);
  const discount = kit.discountType === 'fixed' ? Math.min(full, kit.discountValue) : (full * kit.discountValue) / 100;
  return { full, discount, final: Math.max(0, full - discount) };
};

const KIT_STEPS: StepDef[] = [
  { key: 'basics', label: 'Kit', icon: 'redeem' },
  { key: 'products', label: 'Produtos', icon: 'inventory_2' },
  { key: 'discount', label: 'Desconto', icon: 'sell' },
  { key: 'review', label: 'Revisão', icon: 'fact_check' },
];

const ProductThumb: React.FC<{ product?: EyewearProduct; size?: string }> = ({ product, size = 'h-12 w-12' }) => (
  <span className={`flex ${size} shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#eef1f6] bg-white`}>
    {product?.image
      ? <img src={photo(product.image, 160)} alt="" loading="lazy" decoding="async" className="max-h-full max-w-full object-contain p-0.5" />
      : <span className="material-symbols-outlined text-[20px] text-[#c3c9d6]">eyeglasses</span>}
  </span>
);

const KitWizard: React.FC<{
  initial: ProductKit;
  isNew: boolean;
  products: EyewearProduct[];
  saving: boolean;
  onSave: (kit: ProductKit) => void;
  onClose: () => void;
}> = ({ initial, isNew, products, saving, onSave, onClose }) => {
  const [kit, setKit] = useState<ProductKit>(initial);
  const [step, setStep] = useState(0);
  const set = (patch: Partial<ProductKit>) => setKit((current) => ({ ...current, ...patch }));
  const byId = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const prices = kitPrices(kit, byId);
  const inactive = kit.items.filter((item) => byId.get(item.productId)?.active !== true);

  const checks = [
    { ok: kit.name.trim().length >= 3, reason: 'Dê um nome para o kit.' },
    { ok: kit.items.length >= 2, reason: 'Escolha pelo menos 2 produtos.' },
    { ok: kit.discountValue > 0 && (kit.discountType === 'fixed' || kit.discountValue < 100), reason: 'Informe um desconto válido.' },
    { ok: true, reason: '' },
  ];
  const canAdvance = checks.slice(0, step + 1).every((check) => check.ok);
  const blockReason = checks.slice(0, step + 1).find((check) => !check.ok)?.reason;

  return (
    <StepperModal
      title={isNew ? 'Novo kit' : `Editar: ${initial.name || 'kit'}`}
      steps={KIT_STEPS}
      step={step}
      onStep={setStep}
      canAdvance={canAdvance}
      blockReason={blockReason}
      saving={saving}
      saveLabel={isNew ? 'Criar kit' : 'Salvar kit'}
      onSave={() => onSave({ ...kit, name: kit.name.trim() })}
      onClose={onClose}
    >
      {step === 0 && (
        <div className="space-y-5">
          <Field label="Nome do kit" hint="Aparece na página de cada produto do kit, no bloco “Compre junto”.">
            <input autoFocus value={kit.name} maxLength={60} onChange={(event) => set({ name: event.target.value })} className={`${inputCls} text-base font-semibold`} placeholder="Ex.: Óculos + kit de limpeza" />
          </Field>
          <Toggle checked={kit.active} onChange={(active) => set({ active })} label="Ativo" description="Desligado, o kit não aparece na loja." />
        </div>
      )}

      {step === 1 && (
        <div className="space-y-4">
          {kit.items.length < 6 ? (
            <ProductSearch
              products={products}
              exclude={kit.items.map((item) => item.productId)}
              onPick={(product) => set({ items: [...kit.items, { productId: product.id, quantity: 1 }] })}
              placeholder="Buscar produto por nome, marca ou código para adicionar"
            />
          ) : <p className="text-xs text-[#8a93a8]">Limite de 6 produtos por kit.</p>}
          {kit.items.length === 0 ? (
            <div className="flex flex-col items-center rounded-2xl border border-dashed border-[#d5d9e2] py-10 text-center">
              <span className="material-symbols-outlined text-[32px] text-[#c3c9d6]">add_shopping_cart</span>
              <p className="mt-2 text-sm text-[#8a93a8]">Busque e adicione de 2 a 6 produtos.</p>
            </div>
          ) : (
            <ul className="divide-y divide-[#f1f3f8] rounded-2xl border border-[#eef0f4]">
              {kit.items.map((item) => {
                const product = byId.get(item.productId);
                return (
                  <li key={item.productId} className="flex items-center gap-3 px-4 py-3">
                    <ProductThumb product={product} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#0b1736]">{product?.name || item.productId}</p>
                      <p className="text-xs text-[#8a93a8]">
                        {product ? fmtBRL(product.price) : 'Produto não encontrado'}
                        {product && product.active !== true && <span className="ml-1 font-semibold text-amber-700">· inativo</span>}
                      </p>
                    </div>
                    <div className="flex items-center rounded-lg border border-[#dfe4ec]">
                      <button type="button" aria-label="Menos" onClick={() => set({ items: kit.items.map((other) => (other.productId === item.productId ? { ...other, quantity: Math.max(1, other.quantity - 1) } : other)) })} className="flex h-8 w-8 items-center justify-center text-[#4a5671] hover:text-[#4156b8] cursor-pointer">
                        <span className="material-symbols-outlined text-[16px]">remove</span>
                      </button>
                      <span className="w-6 text-center text-sm font-bold tabular-nums">{item.quantity}</span>
                      <button type="button" aria-label="Mais" onClick={() => set({ items: kit.items.map((other) => (other.productId === item.productId ? { ...other, quantity: Math.min(10, other.quantity + 1) } : other)) })} className="flex h-8 w-8 items-center justify-center text-[#4a5671] hover:text-[#4156b8] cursor-pointer">
                        <span className="material-symbols-outlined text-[16px]">add</span>
                      </button>
                    </div>
                    <IconAction icon="close" label="Remover do kit" danger onClick={() => set({ items: kit.items.filter((other) => other.productId !== item.productId) })} />
                  </li>
                );
              })}
            </ul>
          )}
          {inactive.length > 0 && <p className="text-xs text-amber-700">Há produto inativo no kit: ele só aparece na loja com todos os produtos ativos e com estoque.</p>}
        </div>
      )}

      {step === 2 && (
        <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
          <div className="space-y-5">
            <Field label="Tipo de desconto">
              <Segmented value={kit.discountType} onChange={(type) => set({ discountType: type as ProductKit['discountType'] })} options={[{ value: 'percentage', label: 'Porcentagem (%)' }, { value: 'fixed', label: 'Valor fixo (R$)' }]} />
            </Field>
            <Field label={kit.discountType === 'percentage' ? 'Desconto sobre o kit (%)' : 'Desconto em reais sobre o kit'}>
              <div className="flex flex-wrap items-center gap-2">
                <input type="number" min={0} step={kit.discountType === 'percentage' ? 1 : 0.01} value={kit.discountValue} onChange={(event) => set({ discountValue: Number(event.target.value) || 0 })} className={`${inputCls} w-32 text-lg font-bold`} />
                {kit.discountType === 'percentage' && [5, 10, 15, 20].map((pct) => (
                  <button key={pct} type="button" onClick={() => set({ discountValue: pct })} className={`rounded-full border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${kit.discountValue === pct ? 'border-[#4156b8] bg-[#4156b8] text-white' : 'border-[#dfe3ea] text-[#4a5671] hover:border-[#4156b8]'}`}>
                    {pct}%
                  </button>
                ))}
              </div>
            </Field>
          </div>
          <div className="rounded-2xl border border-[#e9edf3] bg-[#f6f7fb] p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#8a93a8]">Na loja</p>
            <p className="mt-3 text-sm text-[#8a93a8]">Separados <span className="line-through">{fmtBRL(prices.full)}</span></p>
            <p className="text-2xl font-black text-[#0b1736]">{fmtBRL(prices.final)}</p>
            <p className="mt-1 inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">Economia de {fmtBRL(prices.discount)}</p>
          </div>
        </div>
      )}

      {step === 3 && (
        <dl className="divide-y divide-[#f1f3f8] rounded-2xl border border-[#eef0f4] px-5">
          <ReviewRow label="Nome" value={`${kit.name}${kit.active ? '' : ' (desativado)'}`} onEdit={() => setStep(0)} />
          <ReviewRow
            label="Produtos"
            onEdit={() => setStep(1)}
            value={<ul className="space-y-1">{kit.items.map((item) => <li key={item.productId}>{item.quantity}× {byId.get(item.productId)?.name || item.productId}</li>)}</ul>}
          />
          <ReviewRow label="Desconto" value={`${discountText(kit.discountType, kit.discountValue)} · de ${fmtBRL(prices.full)} por ${fmtBRL(prices.final)}`} onEdit={() => setStep(2)} />
        </dl>
      )}
    </StepperModal>
  );
};

export const KitsTab: React.FC = () => {
  const { value, save, saving } = usePromotionsSection('kits');
  const { products } = useCatalogProducts({ includeInactive: true });
  const byId = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const [editing, setEditing] = useState<{ kit: ProductKit; isNew: boolean } | null>(null);
  const [removing, setRemoving] = useState<ProductKit | null>(null);
  if (!value) return <Loading />;
  const blank = (): ProductKit => ({ id: newId(), name: '', active: true, items: [], discountType: 'percentage', discountValue: 10 });
  const persist = async (next: ProductKit[], message: string) => save(next, message);

  return (
    <div className="flex w-full flex-col gap-5">
      <PageHeader
        title="Kits (compre junto)"
        subtitle="Aparecem na página de cada produto do kit. O desconto vale quando todos os produtos estão na sacola."
        action={(
          <button type="button" onClick={() => setEditing({ kit: blank(), isNew: true })} className={primaryBtn}>
            <span className="material-symbols-outlined text-[18px]">add</span>
            Novo kit
          </button>
        )}
      />

      {value.length === 0 ? (
        <EmptyState
          icon="redeem"
          title="Nenhum kit criado"
          text="Junte produtos que combinam, como óculos e estojo, e dê um desconto para quem levar tudo."
          action={<button type="button" onClick={() => setEditing({ kit: blank(), isNew: true })} className={primaryBtn}><span className="material-symbols-outlined text-[18px]">add</span>Criar primeiro kit</button>}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {value.map((kit) => {
            const prices = kitPrices(kit, byId);
            const loaded = products.length > 0;
            const unavailable = loaded && kit.items.some((item) => byId.get(item.productId)?.active !== true);
            return (
              <article key={kit.id} className={`flex flex-col overflow-hidden rounded-2xl border bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition hover:shadow-[0_10px_28px_-14px_rgba(16,24,40,0.25)] ${unavailable && kit.active ? 'border-amber-200' : 'border-[#e9edf3]'}`}>
                <div className="flex items-center gap-2 bg-[#f6f7fb] px-5 py-4">
                  {kit.items.slice(0, 4).map((item, index) => (
                    <React.Fragment key={item.productId}>
                      {index > 0 && <span className="material-symbols-outlined text-[16px] text-[#a3abbd]">add</span>}
                      <ProductThumb product={byId.get(item.productId)} size="h-14 w-14" />
                    </React.Fragment>
                  ))}
                  {kit.items.length > 4 && <span className="text-xs font-bold text-[#8a93a8]">+{kit.items.length - 4}</span>}
                </div>
                <div className="flex flex-1 flex-col gap-2 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="min-w-0 truncate text-base font-bold text-[#0b1736]">{kit.name}</h3>
                    <span className="shrink-0 rounded-full bg-[#C4D600] px-2 py-0.5 text-[11px] font-black text-[#061748]">{discountText(kit.discountType, kit.discountValue)}</span>
                  </div>
                  <p className="text-xs text-[#8a93a8]">{kit.items.length} {kit.items.length === 1 ? 'produto' : 'produtos'}</p>
                  {loaded && <div className="mt-auto flex items-baseline gap-2 pt-2">
                    <span className="text-xl font-black tabular-nums text-[#0b1736]">{fmtBRL(prices.final)}</span>
                    <span className="text-sm tabular-nums text-[#a3abbd] line-through">{fmtBRL(prices.full)}</span>
                  </div>}
                  {unavailable && (
                    <p className="flex items-center gap-1.5 text-xs text-amber-700">
                      <span className="material-symbols-outlined text-[15px]">warning</span>
                      Tem produto inativo: o kit não aparece na loja.
                    </p>
                  )}
                </div>
                <footer className="flex items-center justify-between gap-2 border-t border-[#f1f3f8] px-4 py-2.5">
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#4a5671]">
                    <Switch checked={kit.active} disabled={saving} label={kit.active ? 'Desativar kit' : 'Ativar kit'} onChange={(active) => void persist(value.map((item) => (item.id === kit.id ? { ...item, active } : item)), active ? 'Kit ativado.' : 'Kit desativado.')} />
                    {kit.active ? 'Ativo' : 'Desativado'}
                  </label>
                  <div className="flex items-center gap-0.5">
                    <IconAction icon="edit" label="Editar" onClick={() => setEditing({ kit, isNew: false })} />
                    <IconAction icon="content_copy" label="Duplicar" onClick={() => setEditing({ kit: { ...kit, id: newId(), name: `${kit.name} (cópia)` }, isNew: true })} />
                    <IconAction icon="delete" label="Excluir" danger onClick={() => setRemoving(kit)} />
                  </div>
                </footer>
              </article>
            );
          })}
        </div>
      )}

      {editing && (
        <KitWizard
          initial={editing.kit}
          isNew={editing.isNew}
          products={products}
          saving={saving}
          onClose={() => setEditing(null)}
          onSave={(kit) => {
            const next = editing.isNew ? [kit, ...value] : value.map((item) => (item.id === kit.id ? kit : item));
            void persist(next, editing.isNew ? 'Kit criado.' : 'Kit atualizado.').then((ok) => ok && setEditing(null));
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title="Excluir kit?"
          heading="O kit sai da loja na hora"
          message="O bloco “Compre junto” deixa de aparecer nos produtos deste kit."
          subjectLabel="Kit"
          subject={removing.name}
          confirmLabel="Excluir kit"
          cancelLabel="Voltar"
          icon="delete"
          danger
          busy={saving}
          onConfirm={() => void persist(value.filter((item) => item.id !== removing.id), 'Kit excluído.').then((ok) => ok && setRemoving(null))}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
};
