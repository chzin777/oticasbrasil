import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CustomSelect } from '../../components/CustomSelect';
import { useToast } from '../../components/ToastContext';
import { EyewearProduct } from '../../types';
import {
  createProduct,
  deleteProduct,
  fileToDataUrl,
  uploadProductImage,
  getProductTags,
  getRemovedProducts,
  isCustomProduct,
  restoreProduct,
  saveProduct,
  saveTagsOfProduct,
  setProductsActive,
  updateProducts,
  useCatalogProducts,
  useSiteData,
} from '../../lib/siteStore';
import { storeFriendlyLabel, useStores } from '../../lib/stores';
import { internalNameOf, matchesProduct, referenceOf } from '../../lib/productNames';
import { BulkEditModal } from './BulkEditModal';
import { BulkTagsModal } from './BulkTagsModal';
import { ProductTagsField } from './ProductTagsField';
import { autoVariantKey, groupByVariant, isColorCode, variantColorOf, variantHexOf, variantKeyOf, variantLabelOf, variantSizeOf, variantsOf } from '../../lib/variants';
import { youtubeVideoOf } from '../../lib/youtube';
import { Card, Field, fmtBRL, ghostBtn, inputCls, Modal, Notice, Pagination, primaryBtn, STORAGE_FULL_MSG } from './ui';

const CATEGORIES: { value: EyewearProduct['category']; label: string }[] = [
  { value: 'armacoes', label: 'Armações' },
  { value: 'oculos-de-sol', label: 'Óculos de Sol' },
  { value: 'lentes-de-grau', label: 'Lentes de Grau' },
  { value: 'rayban-meta', label: 'Ray-Ban Meta' },
];

const PRODUCT_STEPS = [
  { id: 'basics', label: 'Informações', icon: 'edit_note', description: 'Nome, categoria e preço' },
  { id: 'photos', label: 'Fotos', icon: 'photo_library', description: 'Adicione e organize as imagens' },
  { id: 'details', label: 'Detalhes', icon: 'tune', description: 'Características e descrição' },
  { id: 'specs', label: 'Especificações', icon: 'straighten', description: 'Medidas e informações técnicas' },
  { id: 'seo', label: 'SEO', icon: 'travel_explore', description: 'Como o produto aparece nas buscas' },
] as const;

const categoryLabel = (c: string) => CATEGORIES.find((x) => x.value === c)?.label ?? c;

const formatPriceInput = (value: number) =>
  value > 0
    ? value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '';

const priceFromDigits = (digits: string) => Number(digits || '0') / 100;

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const blankProduct = (): EyewearProduct => ({
  id: '',
  name: '',
  category: 'armacoes',
  brand: 'Óticas Brasil Atelier',
  price: 0,
  rating: 5,
  reviewCount: 0,
  image: '',
  gallery: [],
  colorName: 'Preto',
  colorHex: '#1e1e1e',
  availableColors: [{ name: 'Preto', hex: '#1e1e1e' }],
  material: '',
  shape: '',
  calibre: 'M (50mm)',
  availableCalibres: ['P (48mm)', 'M (50mm)', 'G (52mm)'],
  description: '',
  fullStory: '',
  seoTitle: '',
  seoDescription: '',
  specs: { lensWidth: '', bridgeWidth: '', templeLength: '', weight: '', hingeType: '', origin: '', warranty: '' },
});

type SortKey = 'sku' | 'cost' | 'stock' | 'status' | 'price' | 'margin';

/* Margem bruta sobre o preço de venda (null sem custo) */
const marginOf = (p: EyewearProduct) => (p.cost != null && p.cost > 0 && p.price > 0 ? ((p.price - p.cost) / p.price) * 100 : null);
const LOW_MARGIN = 35;

type HealthKey = 'all' | 'activeNoStock' | 'inactiveStock' | 'noPhoto' | 'noDescription' | 'lowMargin';

/* Nome da loja no padrão do CRM ("Loja 18 · Setor Bueno"), a partir do código da unidade no ERP */
const useStoreLabel = () => {
  const { stores } = useStores();
  return (code: string) => storeFriendlyLabel(stores, code);
};

/* Só tem peça em loja inativa: o servidor tira o produto da loja sozinho */
const onlyInInactiveStores = (product: EyewearProduct) =>
  (product.stock ?? 0) <= 0 && Boolean(product.stockByStore?.some((s) => (s.inactiveStock ?? 0) > 0));

/* Lista do estoque disponível em cada loja (dados do ERP) */
const StoreStockList: React.FC<{ product: EyewearProduct }> = ({ product }) => {
  const storeLabel = useStoreLabel();
  const stores = product.stockByStore ?? [];
  if (!stores.length) {
    return <p className="text-sm text-[#767680]">Sem estoque por loja informado pelo ERP para este produto.</p>;
  }
  return (
    <div className="overflow-hidden rounded-xl border border-[#e8ebf1]">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-[#fafbfc] text-left text-[11px] uppercase tracking-wider text-[#767680]">
            <th className="px-3 py-2 font-bold">Loja</th>
            <th className="px-3 py-2 text-right font-bold">Disponível</th>
          </tr>
        </thead>
        <tbody>
          {stores.map((s) => (
            <tr key={s.store} className="border-t border-[#eceef0]">
              <td className="px-3 py-2.5">
                <p className={`font-semibold ${s.inactiveStock === undefined ? 'text-[#24324b]' : 'text-[#8992a4]'}`}>{storeLabel(s.store)}</p>
                {s.inactiveStock !== undefined && <p className="text-[11px] text-[#8992a4]">Loja inativa: não conta para o cliente</p>}
              </td>
              <td className={`px-3 py-2.5 text-right font-bold ${s.inactiveStock !== undefined ? 'text-[#8992a4]' : s.stock > 0 ? 'text-emerald-600' : 'text-red-500'}`}>{s.inactiveStock ?? s.stock}</td>
            </tr>
          ))}
          <tr className="border-t border-[#e1e5ec] bg-[#fafbfc]">
            <td className="px-3 py-2.5 text-xs font-bold uppercase tracking-wider text-[#566176]">Total à venda</td>
            <td className="px-3 py-2.5 text-right font-bold text-[#142344]">{stores.reduce((sum, s) => sum + s.stock, 0)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
};

/* Bloco do formulário do produto: campos do mesmo assunto juntos, com título */
const FormSection: React.FC<{ icon: string; title: string; hint?: string; children: React.ReactNode }> = ({ icon, title, hint, children }) => (
  <section className="rounded-xl border border-[#e6eaf1] p-4 sm:p-5">
    <header className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className="material-symbols-outlined text-[18px] text-[#4156b8]">{icon}</span>
      <h5 className="text-[13px] font-bold text-[#142344]">{title}</h5>
      {hint && <span className="text-[11px] text-[#767680]">{hint}</span>}
    </header>
    <div className="grid grid-cols-2 items-start gap-4 md:grid-cols-12">{children}</div>
  </section>
);

export const ProductForm: React.FC<{ initial: EyewearProduct; isNew: boolean; onClose: () => void; onSaved: (isNew: boolean, name: string) => void; onDelete?: () => void; /* Sem modal próprio: ocupa a aba de um modal já aberto */ embedded?: boolean }> = ({ initial, isNew, onClose, onSaved, onDelete, embedded }) => {
  useSiteData();
  const { products: catalogProducts } = useCatalogProducts({ includeInactive: true });
  const toast = useToast();
  // Nome interno e referência já vêm preenchidos com o que está no VM7
  const [p, setP] = useState<EyewearProduct>(() => ({ ...initial, internalName: internalNameOf(initial), reference: referenceOf(initial) }));
  // O campo Preço mostra o preço cheio (VM7); com desconto, o preço de venda é o preço cheio menos o desconto
  const [priceInput, setPriceInput] = useState(() => {
    const base = initial.originalPrice && initial.originalPrice > initial.price ? initial.originalPrice : initial.price;
    return base > 0 ? formatPriceInput(base) : '0,00';
  });
  const [invalidFields, setInvalidFields] = useState<{ name: boolean; price: boolean; photos: boolean }>({
    name: false,
    price: false,
    photos: false,
  });
  const [selectedTagIds, setSelectedTagIds] = useState(() => getProductTags()
    .filter((tag) => tag.assignedProductIds?.includes(initial.id))
    .map((tag) => tag.id));
  const [urlInput, setUrlInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof EyewearProduct>(key: K, value: EyewearProduct[K]) => setP((prev) => ({ ...prev, [key]: value }));
  const setSpec = (key: keyof EyewearProduct['specs'], value: string) =>
    setP((prev) => ({ ...prev, specs: { ...prev.specs, [key]: value } }));

  const gallery = p.gallery.length ? p.gallery : p.image ? [p.image] : [];

  const setGallery = (next: string[]) => setP((prev) => ({ ...prev, gallery: next, image: next[0] ?? '' }));

  const clearInvalidField = (field: keyof typeof invalidFields) => {
    setInvalidFields((current) => current[field] ? { ...current, [field]: false } : current);
  };

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      const urls = await Promise.all(Array.from(files).map((file) => fileToDataUrl(file)));
      setGallery([...gallery, ...urls]);
      clearInvalidField('photos');
    } catch (e) {
      toast.error('Não foi possível adicionar as imagens', e instanceof Error ? e.message : 'Falha ao processar a imagem');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const addUrl = () => {
    const url = urlInput.trim();
    if (!url) return;
    setGallery([...gallery, url]);
    clearInvalidField('photos');
    setUrlInput('');
  };

  const moveFoto = (from: number, to: number) => {
    if (from === to || to < 0 || to >= gallery.length) return;
    const next = [...gallery];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setGallery(next);
  };
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading) return;
    if (isNew && step !== PRODUCT_STEPS.length - 1) {
      if (step === 0) {
        const missingName = !p.name.trim();
        const missingPrice = !(p.price > 0);
        setInvalidFields((current) => ({ ...current, name: missingName, price: missingPrice }));
        if (missingName || missingPrice) {
          const missing = [
            ...(missingName ? ['nome'] : []),
            ...(missingPrice ? ['preço'] : []),
          ];
          toast.error('Revise os campos obrigatórios', `Preencha ${missing.join(' e ')} para continuar.`);
          return;
        }
      }
      if (step === 1 && !gallery.length) {
        setInvalidFields((current) => ({ ...current, photos: true }));
        toast.error('Foto obrigatória', 'Adicione ao menos uma foto para continuar.');
        return;
      }
      if (step === 1) clearInvalidField('photos');
      setStep((current) => Math.min(current + 1, PRODUCT_STEPS.length - 1));
      return;
    }
    const missingName = !p.name.trim();
    const missingPrice = !(p.price > 0);
    const missingPhotos = !gallery.length;
    setInvalidFields({ name: missingName, price: missingPrice, photos: missingPhotos });
    if (missingName || missingPrice || missingPhotos) {
      const missing = [
        ...(missingName ? ['nome'] : []),
        ...(missingPrice ? ['preço'] : []),
        ...(missingPhotos ? ['ao menos uma foto'] : []),
      ];
      toast.error('Revise os campos obrigatórios', `Preencha ${missing.join(', ')} antes de salvar.`);
      return;
    }

    if (p.videoUrl?.trim() && !youtubeVideoOf(p.videoUrl)) {
      toast.error('Link do vídeo inválido', 'Cole o link de um vídeo ou Shorts do YouTube, ou deixe em branco.');
      return;
    }

    const next: EyewearProduct = {
      ...p,
      name: p.name.trim(),
      videoUrl: p.videoUrl?.trim() || undefined,
      // Igual ao do VM7 não é gravado: continua acompanhando o cadastro de lá
      internalName: p.internalName?.trim() && p.internalName.trim() !== internalNameOf({ ...p, internalName: undefined }) ? p.internalName.trim() : undefined,
      reference: p.reference?.trim() || undefined,
      image: gallery[0],
      gallery,
      originalPrice: p.originalPrice && p.originalPrice > p.price ? p.originalPrice : undefined,
      badge: p.badge?.trim() || undefined,
      // A cor principal editada substitui a anterior (renomear "00151" para "Dourado" não deixa o código como outra cor)
      availableColors: [
        { name: p.colorName, hex: p.colorHex },
        ...p.availableColors.filter((c) => c.name !== p.colorName && c.name !== initial.colorName && !isColorCode(c.name)),
      ],
    };

    if (isNew) {
      let id = slugify(next.name) || `produto-${Date.now()}`;
      if (catalogProducts.some((x) => x.id === id)) id = `${id}-${Date.now().toString(36)}`;
      next.id = id;
    }

    if (gallery.some((src) => src.startsWith('data:image/'))) {
      setUploading(true);
      try {
        next.gallery = await Promise.all(gallery.map((src) => src.startsWith('data:image/') ? uploadProductImage(src) : src));
        next.image = next.gallery[0] ?? '';
      } catch (error) {
        toast.error('Não foi possível enviar as imagens', error instanceof Error ? error.message : 'Falha ao enviar a imagem ao servidor.');
        return;
      } finally {
        setUploading(false);
      }
    }

    const ok = isNew ? createProduct(next, selectedTagIds) : saveProduct(next, selectedTagIds);
    if (!ok) {
      toast.error('Não foi possível salvar o produto', STORAGE_FULL_MSG);
      return;
    }
    void saveTagsOfProduct(next.id, selectedTagIds).then((saved) => {
      if (!saved) toast.error('As tags do produto não foram salvas', 'Abra o produto e tente marcar as tags de novo.');
    });
    onSaved(isNew, next.name);
    onClose();
  };

  const num = (v: string) => (v === '' ? 0 : Number(v));
  const basePrice = p.originalPrice && p.originalPrice > p.price ? p.originalPrice : p.price;
  const exactDiscount = p.originalPrice && p.originalPrice > p.price && p.originalPrice > 0 ? (1 - p.price / p.originalPrice) * 100 : 0;
  const discountPct = Math.round(exactDiscount * 100) / 100;
  const applyPercent = (pct: number) => {
    if (!(basePrice > 0)) return;
    if (!(pct > 0)) return setP((prev) => ({ ...prev, price: basePrice, originalPrice: undefined }));
    const safe = Math.min(pct, 95);
    setP((prev) => ({ ...prev, originalPrice: basePrice, price: Math.round(basePrice * (1 - safe / 100) * 100) / 100 }));
  };
  /* Novo preço cheio: mantém o mesmo desconto em % */
  const setBasePrice = (base: number) => setP((prev) => {
    const prevBase = prev.originalPrice && prev.originalPrice > prev.price ? prev.originalPrice : prev.price;
    const pct = prev.originalPrice && prev.originalPrice > prev.price && prevBase > 0 ? 1 - prev.price / prevBase : 0;
    if (!(pct > 0) || !(base > 0)) return { ...prev, price: base, originalPrice: undefined };
    return { ...prev, originalPrice: base, price: Math.round(base * (1 - pct) * 100) / 100 };
  });
  const [step, setStep] = useState(0);
  const [editTab, setEditTab] = useState<(typeof PRODUCT_STEPS)[number]['id']>('basics');
  const activeStep = PRODUCT_STEPS[step];
  const stepCls = (id: string) => {
    if (!isNew) return editTab === id ? 'admin-tab-enter' : 'hidden';
    return activeStep.id === id ? 'admin-tab-enter' : 'hidden';
  };
  const goToStep = (index: number) => {
    if (index < step) {
      setStep(index);
    }
  };

  const sectionInfo = isNew ? activeStep : PRODUCT_STEPS.find((item) => item.id === editTab);

  /* Largura e altura do modal são fixas: trocar de aba só muda o conteúdo rolável do meio */
  const form = (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-[#edf0f5] px-4 py-3 sm:px-6">
      {isNew && <div className="px-1 py-1">
        <div className="relative">
          <div className="absolute left-[10%] right-[10%] top-4 h-0.5 rounded-full bg-[#e5e9f0] sm:top-[18px]">
            <div
              className="h-full rounded-full bg-[#4156b8] transition-[width] duration-300 ease-out"
              style={{ width: `${(step / (PRODUCT_STEPS.length - 1)) * 100}%` }}
            />
          </div>
        <ol className="relative flex items-start">
          {PRODUCT_STEPS.map((item, index) => {
            const completed = index < step;
            const current = index === step;
            const state = current ? 'current' : completed ? 'completed' : 'upcoming';
            return (
              <li key={item.id} data-step-state={state} className="flex min-w-0 flex-1 flex-col items-center">
                <button
                  type="button"
                  onClick={() => goToStep(index)}
                  disabled={!completed}
                  aria-current={current ? 'step' : undefined}
                  aria-label={`${item.label}: ${current ? 'etapa atual' : completed ? 'concluída' : 'pendente'}`}
                  className={`relative z-[2] flex h-8 w-8 items-center justify-center rounded-full border text-xs font-semibold transition-all duration-300 sm:h-9 sm:w-9 ${
                    current
                      ? 'scale-110 border-[#071a45] bg-[#071a45] text-white ring-4 ring-[#eef1fb]'
                      : completed
                        ? 'border-[#4156b8] bg-[#4156b8] text-white hover:cursor-pointer'
                        : 'border-[#dfe3ea] bg-white text-[#929bad]'
                  } disabled:cursor-default`}
                >
                  <span className="material-symbols-outlined text-[17px]">{completed ? 'check' : item.icon}</span>
                </button>
                <span className={`mt-2 max-w-full truncate text-center text-[10px] font-medium sm:text-xs ${current ? 'text-[#142344]' : completed ? 'text-[#4156b8]' : 'text-[#929bad]'}`}>
                  {item.label}
                </span>
                <span className={`mt-0.5 text-[9px] font-semibold sm:text-[10px] ${current ? 'text-[#4156b8]' : completed ? 'text-[#7a86b5]' : 'text-transparent'}`}>
                  {current ? 'Atual' : completed ? 'Concluída' : 'Pendente'}
                </span>
              </li>
            );
          })}
        </ol>
        </div>
      </div>}

      {!isNew && (
        <nav aria-label="Seções do produto" className="flex gap-1 overflow-x-auto rounded-xl bg-[#f7f8fa] p-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {PRODUCT_STEPS.map((item) => {
            const active = editTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setEditTab(item.id)}
                className={`inline-flex min-w-max items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors hover:cursor-pointer sm:px-4 ${
                  active ? 'bg-white text-[#344da8] shadow-sm ring-1 ring-[#e1e5ec]' : 'text-[#737d91] hover:bg-white/70 hover:text-[#34415e]'
                }`}
              >
                <span className="material-symbols-outlined text-[17px]">{item.icon}</span>
                {item.label}
              </button>
            );
          })}
        </nav>
      )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
        <div className="mb-4">
          <h4 className="text-base font-semibold text-[#142344]">{sectionInfo?.label}</h4>
          <p className="mt-1 text-xs text-[#7b8497]">{sectionInfo?.description}</p>
        </div>
        <div className={stepCls('basics')}>
          <div className="space-y-4">
            <label className={`flex cursor-pointer select-none items-center justify-between gap-3 rounded-xl border px-4 py-3 ${p.active === true ? 'border-emerald-200 bg-emerald-50' : 'border-[#e6eaf1] bg-[#fafbfd]'}`}>
              <span>
                <span className={`block text-sm font-bold ${p.active === true ? 'text-emerald-700' : 'text-[#24324b]'}`}>
                  {p.active === true ? 'Produto ativo na loja' : 'Produto inativo'}
                </span>
                <span className="block text-[11px] text-[#767680]">
                  {p.active === true ? 'O cliente vê e pode comprar.' : 'Não aparece na loja. Ligue para publicar.'}
                </span>
              </span>
              <input
                type="checkbox"
                className="peer sr-only"
                checked={p.active === true}
                onChange={(e) => set('active', e.target.checked)}
              />
              <div className="relative h-6 w-11 shrink-0 rounded-full bg-slate-300 transition peer-checked:bg-emerald-500 peer-focus:ring-2 peer-focus:ring-emerald-300">
                <div className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition ${p.active === true ? 'translate-x-5' : 'translate-x-0'}`} />
              </div>
            </label>

            <FormSection icon="badge" title="Identificação">
            <Field label="Nome na loja" hint="O cliente vê este nome" required className="col-span-2 md:col-span-6">
              <input
                autoFocus
                aria-invalid={invalidFields.name}
                className={`${inputCls} ${invalidFields.name ? '!border-red-500 !ring-2 !ring-red-200' : ''}`}
                placeholder="Ex.: Aura Titanium Round"
                value={p.name}
                onChange={(e) => {
                  set('name', e.target.value);
                  if (e.target.value.trim()) clearInvalidField('name');
                }}
              />
            </Field>
            <Field label="Nome interno" hint="Só aparece no painel" className="col-span-2 md:col-span-6">
              <input className={inputCls} placeholder="Vazio = mesmo nome do VM7" value={p.internalName ?? ''} onChange={(e) => set('internalName', e.target.value)} />
            </Field>
            <Field label="SKU" className="col-span-1 md:col-span-4">
              <input className={inputCls} placeholder="Código SKU" value={p.sku ?? ''} onChange={(e) => set('sku', e.target.value)} />
            </Field>
            <Field label="Referência" className="col-span-1 md:col-span-4">
              <input className={inputCls} placeholder="Ex.: RB4578" value={p.reference ?? ''} onChange={(e) => set('reference', e.target.value)} />
            </Field>
            <Field label="Marca" className="col-span-2 md:col-span-4">
              <input className={inputCls} placeholder="Marca do produto" value={p.brand} onChange={(e) => set('brand', e.target.value)} />
            </Field>
            </FormSection>

            <FormSection icon="category" title="Classificação">
            <Field label="Categoria" className="col-span-1 md:col-span-4">
              <CustomSelect
                searchable
                className={inputCls}
                value={p.category}
                onChange={(value) => set('category', value)}
                options={CATEGORIES}
              />
            </Field>
            <Field label="Subcategoria" className="col-span-1 md:col-span-4">
              <input className={inputCls} placeholder="Ex.: ARM ACETATO" value={p.subcategory ?? ''} onChange={(e) => set('subcategory', e.target.value)} />
            </Field>
            <Field label="Selo" className="col-span-2 md:col-span-4">
              <input className={inputCls} placeholder="Ex.: Mais Vendido (opcional)" value={p.badge ?? ''} onChange={(e) => set('badge', e.target.value)} />
            </Field>
            </FormSection>

            <FormSection icon="label" title="Tags do produto" hint="Marque as que valem para este produto ou crie uma nova">
              <ProductTagsField selectedIds={selectedTagIds} onChange={setSelectedTagIds} />
            </FormSection>

            <FormSection icon="sell" title="Preço">
            <Field label="Preço (R$)" hint="Preço cheio, antes do desconto" required className="col-span-1 md:col-span-4">
              <input
                type="text"
                inputMode="decimal"
                aria-invalid={invalidFields.price}
                className={`${inputCls} ${invalidFields.price ? '!border-red-500 !ring-2 !ring-red-200' : ''}`}
                placeholder="0,00"
                value={priceInput}
                onKeyDown={(e) => {
                  if (e.ctrlKey || e.metaKey || e.altKey) return;
                  const input = e.currentTarget;
                  const selectedAll = input.selectionStart === 0 && input.selectionEnd === input.value.length;
                  const currentDigits = selectedAll ? '0' : String(Math.round(basePrice * 100));

                  if (/^\d$/.test(e.key)) {
                    e.preventDefault();
                    if (currentDigits.length >= 14) return;
                    const price = priceFromDigits(`${currentDigits}${e.key}`);
                    setPriceInput(formatPriceInput(price) || '0,00');
                    setBasePrice(price);
                    if (price > 0) clearInvalidField('price');
                    requestAnimationFrame(() => input.setSelectionRange(input.value.length, input.value.length));
                    return;
                  }

                  if (e.key === 'Backspace' || e.key === 'Delete') {
                    e.preventDefault();
                    const digits = selectedAll ? '0' : currentDigits.slice(0, -1) || '0';
                    const price = priceFromDigits(digits);
                    setPriceInput(formatPriceInput(price) || '0,00');
                    setBasePrice(price);
                    if (price > 0) clearInvalidField('price');
                    requestAnimationFrame(() => input.setSelectionRange(input.value.length, input.value.length));
                  }
                }}
                onPaste={(e) => {
                  e.preventDefault();
                  const pasted = e.clipboardData.getData('text').trim();
                  const digits = pasted.replace(/\D/g, '');
                  if (!digits) return;
                  const hasDecimalSeparator = /[,.]/.test(pasted);
                  const price = hasDecimalSeparator
                    ? Number(pasted.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.'))
                    : priceFromDigits(digits);
                  if (!Number.isFinite(price) || price < 0) return;
                  setPriceInput(formatPriceInput(price) || '0,00');
                  setBasePrice(price);
                  if (price > 0) clearInvalidField('price');
                }}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '');
                  const price = priceFromDigits(digits);
                  setPriceInput(formatPriceInput(price) || '0,00');
                  setBasePrice(price);
                  if (price > 0) clearInvalidField('price');
                }}
              />
            </Field>
            <Field label="Desconto (%)" className="col-span-1 md:col-span-4">
              <input
                type="number"
                min={0}
                max={95}
                step="0.01"
                placeholder="0"
                className={inputCls}
                value={discountPct || ''}
                onChange={(e) => applyPercent(e.target.value === '' ? 0 : Number(e.target.value))}
              />
            </Field>
            <Field label="Preço final (R$)" hint="É o que o cliente paga" className="col-span-2 md:col-span-4">
              <input className={`${inputCls} font-bold`} disabled value={fmtBRL(p.price)} />
            </Field>
            <Field label="Custo (R$)" className="col-span-1 md:col-span-4">
              <input type="number" min={0} step="0.01" className={inputCls} placeholder="Custo unitário" value={p.cost ?? ''} onChange={(e) => set('cost', e.target.value === '' ? undefined : num(e.target.value))} />
            </Field>
            {p.erpOfferPrice != null && p.erpOfferPrice > 0 && (
              <Field label="Preço Oferta VM7" hint="Só consulta, não é usado na loja" className="col-span-1 md:col-span-4">
                <input className={inputCls} disabled value={fmtBRL(p.erpOfferPrice)} />
              </Field>
            )}
            </FormSection>

            <FormSection icon="inventory_2" title="Estoque">
            <Field label="Quantidade" className="col-span-2 md:col-span-4">
              <input type="number" min={0} step="1" className={inputCls} placeholder="Qtd. disponível" value={p.stock ?? ''} onChange={(e) => set('stock', e.target.value === '' ? undefined : num(e.target.value))} />
            </Field>
            {(p.stockByStore?.length ?? 0) > 0 && (
              <div className="col-span-2 md:col-span-8">
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#596276]">Por loja (VM7)</p>
                <div className="max-h-64 overflow-y-auto"><StoreStockList product={p} /></div>
              </div>
            )}
            </FormSection>

            {!isNew && (() => {
              const siblings = variantsOf(p, catalogProducts).filter((v) => v.id !== p.id);
              const manual = !!p.variantGroup && p.variantGroup !== 'none';
              return (
                <div className="rounded-xl border border-[#e6eaf1] p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-2 text-[13px] font-bold text-[#142344]"><span className="material-symbols-outlined text-[18px] text-[#4156b8]">palette</span>Variações no site</p>
                    <span className="text-[11px] text-[#767680]">
                      {p.variantGroup === 'none' ? 'Separado: aparece sozinho na loja'
                        : siblings.length === 0 ? 'Sem outras cores/tamanhos do mesmo modelo'
                        : `${siblings.length + 1} opções ${manual ? '(agrupadas à mão)' : '(agrupadas pelo modelo)'}`}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#767680]">O pedido e a nota sempre saem com o código do VM7 desta variação ({p.sku || p.id}).</p>
                  {siblings.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {siblings.map((v) => (
                        <span key={v.id} className={`rounded-full border px-2 py-0.5 text-[11px] ${v.active ? 'border-[#cbd3e5] bg-white text-[#24324b]' : 'border-dashed border-[#d5d9e2] text-[#8992a4]'}`} title={v.name}>
                          {variantLabelOf(v)} · {v.sku || v.id}{v.active ? '' : ' (inativo)'}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    <div className="grid grid-cols-[1fr_auto_90px] items-end gap-2">
                      <Field label="Cor" hint={`Vazio usa "${variantColorOf({ ...p, variantLabel: '' })}"`}>
                        <input className={inputCls} placeholder="Ex.: Preto Fosco" value={p.variantLabel ?? ''} onChange={(e) => set('variantLabel', e.target.value)} />
                      </Field>
                      <Field label="Círculo">
                        <input
                          type="color"
                          aria-label="Cor do círculo"
                          className="h-[38px] w-12 cursor-pointer rounded-lg border border-[#c6c5d0] bg-white p-1"
                          value={variantHexOf(p)}
                          onChange={(e) => set('variantColorHex', e.target.value)}
                        />
                      </Field>
                      <Field label="Tamanho">
                        <input className={inputCls} placeholder={variantSizeOf({ ...p, variantSize: '' }) || 'Ex.: 53'} value={p.variantSize ?? ''} onChange={(e) => set('variantSize', e.target.value)} />
                      </Field>
                    </div>
                    <div className="flex flex-col justify-end gap-2">
                      <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[#24324b]">
                        <input type="checkbox" className="h-4 w-4 accent-[#4156b8]" checked={p.variantPrimary === true} disabled={p.variantGroup === 'none'} onChange={(e) => set('variantPrimary', e.target.checked)} />
                        Mostrar esta opção nas vitrines (principal)
                      </label>
                      {p.variantGroup === 'none' ? (
                        <button type="button" className={`${ghostBtn} self-start`} onClick={() => set('variantGroup', undefined)}>Voltar a agrupar pelo modelo</button>
                      ) : (
                        <button type="button" className={`${ghostBtn} self-start`} onClick={() => setP((prev) => ({ ...prev, variantGroup: 'none', variantPrimary: false }))}>Separar das outras opções</button>
                      )}
                      {manual && autoVariantKey(p) !== p.variantGroup && (
                        <button type="button" className="self-start text-[11px] font-bold text-[#4156b8] hover:underline cursor-pointer" onClick={() => set('variantGroup', undefined)}>Desfazer agrupamento manual</button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>

        <div className={stepCls('photos')}>
          <p className="text-xs text-[#767680] mb-1">
            Esta é a ordem em que as fotos aparecem na página do produto. A foto 1 é a principal. Arraste as fotos para reordenar.
          </p>
          <p className="mb-3 text-xs font-semibold text-[#596276]">
            Fotos <span className="text-red-600" aria-hidden="true">*</span>
          </p>
          <div className="grid grid-cols-2 min-[420px]:grid-cols-3 md:grid-cols-5 gap-3">
            {gallery.map((src, i) => (
              <div
                key={`${i}-${src.slice(-20)}`}
                draggable
                onDragStart={() => setDragIdx(i)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOverIdx(i);
                }}
                onDrop={() => {
                  if (dragIdx !== null) moveFoto(dragIdx, i);
                  setDragIdx(null);
                  setOverIdx(null);
                }}
                onDragEnd={() => {
                  setDragIdx(null);
                  setOverIdx(null);
                }}
                className={`relative aspect-square rounded-xl overflow-hidden border-2 bg-[#eceef0] cursor-grab active:cursor-grabbing transition-all ${
                  dragIdx === i ? 'opacity-40 border-[#4156b8] scale-95' : overIdx === i ? 'border-[#4156b8]' : 'border-transparent'
                }`}
              >
                <img src={src} alt={`Foto ${i + 1}`} className="w-full h-full object-cover pointer-events-none" />
                <span className="absolute top-1.5 left-1.5 min-w-6 h-6 px-1.5 rounded-full bg-[#061748] text-white text-xs font-black flex items-center justify-center">{i + 1}</span>
                {i === 0 && (
                  <span className="absolute bottom-1.5 left-1.5 bg-[#dbee2c] text-[#061748] text-[9px] font-black uppercase px-2 py-1 rounded-full">Principal</span>
                )}
                <button
                  type="button"
                  draggable={false}
                  onClick={() => setGallery(gallery.filter((_, idx) => idx !== i))}
                  title="Remover foto"
                  className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-white text-red-600 shadow flex items-center justify-center hover:bg-red-600 hover:text-white transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">close</span>
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              aria-invalid={invalidFields.photos}
              className={`aspect-square rounded-xl border-2 border-dashed text-[#767680] hover:border-[#4156b8] hover:text-[#4156b8] transition-colors flex flex-col items-center justify-center gap-1 cursor-pointer ${
                invalidFields.photos ? 'border-red-500 bg-red-50 text-red-600 ring-2 ring-red-200' : 'border-[#c6c5d0]'
              }`}
            >
              <span className="material-symbols-outlined">{uploading ? 'hourglass_top' : 'add_photo_alternate'}</span>
              <span className="text-[11px] font-bold">{uploading ? 'Enviando...' : 'Enviar foto'}</span>
            </button>
          </div>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => onFiles(e.target.files)} />
          <div className="flex gap-2 mt-3">
            <input
              className={inputCls}
              placeholder="ou cole o link de uma imagem (https://...)"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addUrl())}
            />
            <button type="button" onClick={addUrl} className={ghostBtn}>Adicionar</button>
          </div>
          <Field label="Vídeo do produto (opcional)" hint="Link do YouTube ou Shorts. Aparece em “Sobre o Produto”." className="mt-4">
            <input className={inputCls} placeholder="https://www.youtube.com/shorts/..." value={p.videoUrl ?? ''} onChange={(e) => set('videoUrl', e.target.value)} />
          </Field>
          {gallery.length > 1 && (
            <Field label="Foto ao passar o mouse no card" hint="Ex.: o produto no rosto. Sem escolha, o card não troca de foto." className="mt-4 max-w-sm">
              <CustomSelect
                searchable
                className={inputCls}
                value={p.hoverImage && gallery.includes(p.hoverImage) ? String(gallery.indexOf(p.hoverImage)) : ''}
                onChange={(value) => set('hoverImage', value === '' ? undefined : gallery[Number(value)])}
                options={[{ value: '', label: 'Nenhuma' }, ...gallery.slice(1).map((_, i) => ({ value: String(i + 1), label: `Foto ${i + 2}` }))]}
              />
            </Field>
          )}
        </div>

        <div className={`space-y-4 ${stepCls('details')}`}>
          <FormSection icon="palette" title="Características">
          <Field label="Cor principal" className="col-span-1 md:col-span-4">
            <input className={inputCls} value={p.colorName} onChange={(e) => set('colorName', e.target.value)} />
          </Field>
          <Field label="Cor (código)" className="col-span-1 md:col-span-4">
            <div className="flex gap-2">
              <input type="color" className="h-[42px] w-14 rounded-xl border border-[#c6c5d0] bg-white p-1 cursor-pointer" value={p.colorHex} onChange={(e) => set('colorHex', e.target.value)} />
              <input className={inputCls} value={p.colorHex} onChange={(e) => set('colorHex', e.target.value)} />
            </div>
          </Field>
          <Field label="Formato" className="col-span-2 md:col-span-4">
            <input className={inputCls} value={p.shape} onChange={(e) => set('shape', e.target.value)} />
          </Field>
          <Field label="Material" className="col-span-2 md:col-span-6">
            <input className={inputCls} value={p.material} onChange={(e) => set('material', e.target.value)} />
          </Field>
          <Field label="Calibres disponíveis" hint="Separados por vírgula" className="col-span-2 md:col-span-6">
            <input
              className={inputCls}
              value={p.availableCalibres.join(', ')}
              onChange={(e) => {
                const list = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
                setP((prev) => ({ ...prev, availableCalibres: list, calibre: list.includes(prev.calibre) ? prev.calibre : list[0] ?? prev.calibre }));
              }}
            />
          </Field>
          </FormSection>

          <FormSection icon="notes" title="Textos da página do produto">
          <Field label="Descrição curta" className="col-span-2 md:col-span-12">
            <textarea rows={2} className={inputCls} value={p.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
          <Field label="História completa" className="col-span-2 md:col-span-12">
            <textarea rows={4} className={inputCls} value={p.fullStory ?? ''} onChange={(e) => set('fullStory', e.target.value)} />
          </Field>
          </FormSection>

        </div>

        <div className={stepCls('specs')}>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
            <Field label="Largura da lente"><input className={inputCls} value={p.specs.lensWidth} onChange={(e) => setSpec('lensWidth', e.target.value)} /></Field>
            <Field label="Ponte"><input className={inputCls} value={p.specs.bridgeWidth} onChange={(e) => setSpec('bridgeWidth', e.target.value)} /></Field>
            <Field label="Haste"><input className={inputCls} value={p.specs.templeLength} onChange={(e) => setSpec('templeLength', e.target.value)} /></Field>
            <Field label="Peso"><input className={inputCls} value={p.specs.weight} onChange={(e) => setSpec('weight', e.target.value)} /></Field>
            <Field label="Charneira"><input className={inputCls} value={p.specs.hingeType} onChange={(e) => setSpec('hingeType', e.target.value)} /></Field>
            <Field label="Origem"><input className={inputCls} value={p.specs.origin} onChange={(e) => setSpec('origin', e.target.value)} /></Field>
            <Field label="Garantia"><input className={inputCls} placeholder="Ex.: 1 ano" value={p.specs.warranty ?? ''} onChange={(e) => setSpec('warranty', e.target.value)} /></Field>
          </div>
        </div>

        <div className={`${stepCls('seo')} space-y-5`}>
          <p className="text-xs text-[#767680]">
            Campos opcionais. Se ficarem vazios, o título e a descrição do produto serão usados automaticamente.
          </p>
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Título para buscadores" hint="Ideal: até 60 caracteres">
              <input
                className={inputCls}
                maxLength={70}
                placeholder={p.name ? `${p.name} | Óticas Brasil` : 'Nome do produto | Óticas Brasil'}
                value={p.seoTitle ?? ''}
                onChange={(e) => set('seoTitle', e.target.value)}
              />
              <span className="mt-1 block text-right text-[11px] text-[#8992a4]">{(p.seoTitle ?? '').length}/70</span>
            </Field>
            <Field label="Descrição para buscadores" hint="Resumo exibido nos resultados. Ideal: até 160 caracteres">
              <textarea
                rows={3}
                className={inputCls}
                maxLength={160}
                placeholder={p.description || 'Descreva o produto de forma clara e objetiva.'}
                value={p.seoDescription ?? ''}
                onChange={(e) => set('seoDescription', e.target.value)}
              />
              <span className="mt-1 block text-right text-[11px] text-[#8992a4]">{(p.seoDescription ?? '').length}/160</span>
            </Field>
          </div>
          <div className="rounded-xl border border-[#e4e8f0] bg-white p-4">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8992a4]">Prévia nos resultados</p>
            <p className="truncate text-sm font-medium text-[#1a0dab]">{p.seoTitle?.trim() || (p.name ? `${p.name} | Óticas Brasil` : 'Nome do produto | Óticas Brasil')}</p>
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#4d5156]">{p.seoDescription?.trim() || p.description || 'A descrição do produto será usada como resumo nos resultados de busca.'}</p>
          </div>
          <p className="text-xs text-[#767680]">
            A página também usa o endereço do produto como URL canônica e inclui dados estruturados de produto e preço.
          </p>
        </div>
      </div>

      <div className="flex shrink-0 flex-col-reverse gap-3 border-t border-[#edf0f5] bg-[#fafbfc] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex flex-col-reverse gap-2 sm:ml-auto sm:flex-row">
            <button type="button" onClick={onClose} className={ghostBtn}>Cancelar</button>
            {isNew && step > 0 && (
              <button type="button" onClick={() => { setStep((current) => Math.max(current - 1, 0)); }} className={ghostBtn}>
                <span className="material-symbols-outlined text-[17px]">arrow_back</span>
                Voltar
              </button>
            )}
            <button type="submit" className={primaryBtn} disabled={uploading}>
              {isNew && step < PRODUCT_STEPS.length - 1 ? (
                <>{uploading ? 'Enviando fotos...' : 'Continuar'} <span className="material-symbols-outlined text-[17px]">{uploading ? 'hourglass_top' : 'arrow_forward'}</span></>
              ) : (
                <><span className="material-symbols-outlined text-[17px]">{uploading ? 'hourglass_top' : 'check'}</span>{uploading ? 'Enviando fotos...' : isNew ? 'Criar produto' : 'Salvar alterações'}</>
              )}
            </button>
          </div>
      </div>
    </form>
  );
  if (embedded) return form;
  return (
    <Modal
      title={isNew ? `Cadastrar produto · Etapa ${step + 1} de ${PRODUCT_STEPS.length}` : `Editar produto${p.name ? ` · ${p.name}` : ''}`}
      onClose={onClose}
      wide
      flush
    >
      {form}
    </Modal>
  );
};

export const ProductsTab: React.FC = () => {
  useSiteData();
  const { products: catalogProducts, loading: catalogLoading } = useCatalogProducts({ includeInactive: true });
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [quickFilter, setQuickFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [editing, setEditing] = useState<{ product: EyewearProduct; isNew: boolean } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<EyewearProduct | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [subcategory, setSubcategory] = useState('all');
  const [brand, setBrand] = useState('all');
  const [stockFilter, setStockFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [costMin, setCostMin] = useState('');
  const [costMax, setCostMax] = useState('');
  const [priceMin, setPriceMin] = useState('');
  const [priceMax, setPriceMax] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [storeFilter, setStoreFilter] = useState('all');
  const [health, setHealth] = useState<HealthKey>('all');
  const [stockDetail, setStockDetail] = useState<EyewearProduct | null>(null);
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [bulkTagsOpen, setBulkTagsOpen] = useState(false);
  const storeLabel = useStoreLabel();
  /* Ordenação pelo título da coluna: números começam do maior pro menor, SKU em ordem crescente; 3º clique desliga */
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' } | null>(null);
  const toggleSort = (key: SortKey) => {
    const firstDir = key === 'sku' ? 'asc' : 'desc';
    setSort((current) => {
      if (!current || current.key !== key) return { key, dir: firstDir };
      if (current.dir === firstDir) return { key, dir: firstDir === 'asc' ? 'desc' : 'asc' };
      return null;
    });
    setPage(1);
  };
  const sortHeader = (key: SortKey, label: string) => {
    const active = sort?.key === key;
    return (
      <th className="px-2 py-2 font-bold" aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
        <button
          type="button"
          onClick={() => toggleSort(key)}
          title={active ? (sort.dir === 'desc' ? 'Maior para o menor' : 'Menor para o maior') : 'Ordenar'}
          className={`inline-flex items-center gap-0.5 uppercase tracking-wider transition-colors cursor-pointer ${active ? 'text-[#344da8]' : 'hover:text-[#344da8]'}`}
        >
          {label}
          <span className={`material-symbols-outlined text-[15px] ${active ? '' : 'opacity-40'}`}>
            {active ? (sort.dir === 'desc' ? 'arrow_downward' : 'arrow_upward') : 'swap_vert'}
          </span>
        </button>
      </th>
    );
  };
  const storeOptions = useMemo(() => {
    const stores = new Map<string, string>();
    catalogProducts.forEach((p) => p.stockByStore?.forEach((s) => {
      if (!stores.has(s.store)) stores.set(s.store, s.storeName);
    }));
    return [...stores].sort((a, b) => Number(a[0]) - Number(b[0]) || a[0].localeCompare(b[0]));
  }, [catalogProducts]);
  /* Estoque considerado nos filtros e na tabela: total ou só da loja escolhida */
  const stockOf = (p: EyewearProduct) =>
    storeFilter === 'all' ? (p.stock ?? 0) : (p.stockByStore?.find((s) => s.store === storeFilter)?.stock ?? 0);

  const subcategoryOptions = useMemo(
    () => [...new Set(catalogProducts.map((p) => p.subcategory?.trim()).filter((s): s is string => Boolean(s)))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [catalogProducts],
  );
  const brandOptions = useMemo(
    () => [...new Set(catalogProducts.map((p) => p.brand?.trim()).filter((s): s is string => Boolean(s)))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [catalogProducts],
  );
  const toNumber = (v: string) => {
    const n = Number(v.replace(',', '.'));
    return v.trim() !== '' && Number.isFinite(n) ? n : null;
  };
  const costMinN = toNumber(costMin);
  const costMaxN = toNumber(costMax);
  const priceMinN = toNumber(priceMin);
  const priceMaxN = toNumber(priceMax);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const rangeLabel = (name: string, min: number | null, max: number | null) =>
    min != null && max != null ? `${name}: ${fmtBRL(min)} a ${fmtBRL(max)}`
      : min != null ? `${name}: a partir de ${fmtBRL(min)}`
        : `${name}: até ${fmtBRL(max ?? 0)}`;
  const activeFilterChips: { key: string; label: string; clear: () => void }[] = [
    ...(category !== 'all' ? [{ key: 'category', label: categoryLabel(category), clear: () => setCategory('all') }] : []),
    ...(subcategory !== 'all' ? [{ key: 'subcategory', label: subcategory, clear: () => setSubcategory('all') }] : []),
    ...(brand !== 'all' ? [{ key: 'brand', label: brand, clear: () => setBrand('all') }] : []),
    ...(storeFilter !== 'all' ? [{ key: 'store', label: storeLabel(storeFilter), clear: () => setStoreFilter('all') }] : []),
    ...(stockFilter !== 'all' ? [{ key: 'stock', label: stockFilter === 'in' ? 'Com estoque' : 'Sem estoque', clear: () => setStockFilter('all') }] : []),
    ...(statusFilter !== 'all' ? [{ key: 'status', label: statusFilter === 'active' ? 'Ativos' : 'Inativos', clear: () => setStatusFilter('all') }] : []),
    ...(priceMinN != null || priceMaxN != null ? [{ key: 'price', label: rangeLabel('Preço', priceMinN, priceMaxN), clear: () => { setPriceMin(''); setPriceMax(''); } }] : []),
    ...(costMinN != null || costMaxN != null ? [{ key: 'cost', label: rangeLabel('Custo', costMinN, costMaxN), clear: () => { setCostMin(''); setCostMax(''); } }] : []),
  ];
  const advancedFilterCount = activeFilterChips.length;
  const clearAdvancedFilters = () => {
    setHealth('all');
    setCategory('all');
    setSubcategory('all');
    setBrand('all');
    setStoreFilter('all');
    setStockFilter('all');
    setStatusFilter('all');
    setCostMin('');
    setCostMax('');
    setPriceMin('');
    setPriceMax('');
    setPage(1);
  };

  const q = query.trim().toLowerCase();
  const kpis = [
    { id: 'all', label: 'Todos os produtos', value: catalogProducts.length, icon: 'inventory_2', color: 'blue' },
    { id: 'discounted', label: 'Em promoção', value: catalogProducts.filter((p) => p.originalPrice && p.originalPrice > p.price).length, icon: 'sell', color: 'lime' },
    ...CATEGORIES.filter((c) => c.value !== 'rayban-meta' && c.value !== 'lentes-de-grau').map((c) => ({
      id: c.value,
      label: c.label,
      value: catalogProducts.filter((p) => p.category === c.value).length,
      icon: c.value === 'armacoes' ? 'eyeglasses' : 'light_mode',
      color: 'blue',
    })),
  ];
  const healthChecks: { key: HealthKey; label: string; icon: string; hint: string; match: (p: EyewearProduct) => boolean }[] = [
    { key: 'activeNoStock', label: 'Ativos sem estoque', icon: 'remove_shopping_cart', hint: 'Aparecem na loja mas não dá para vender', match: (p) => p.active === true && stockOf(p) <= 0 },
    { key: 'inactiveStock', label: 'Inativos com estoque', icon: 'visibility_off', hint: 'Têm estoque e poderiam estar à venda', match: (p) => p.active !== true && stockOf(p) > 0 },
    { key: 'noPhoto', label: 'Sem foto', icon: 'hide_image', hint: 'Sem imagem cadastrada', match: (p) => !p.image?.trim() },
    { key: 'noDescription', label: 'Sem descrição', icon: 'notes', hint: 'Descrição vazia (pior no Google e na conversão)', match: (p) => !(p.description || '').trim() },
    { key: 'lowMargin', label: `Margem abaixo de ${LOW_MARGIN}%`, icon: 'trending_down', hint: 'Preço perto do custo', match: (p) => { const m = marginOf(p); return m !== null && m < LOW_MARGIN; } },
  ];
  const healthCounts = Object.fromEntries(healthChecks.map((check) => [check.key, catalogProducts.filter(check.match).length]));
  const activeHealth = healthChecks.find((check) => check.key === health);
  const products = catalogProducts.filter(
    (p) =>
      (!activeHealth || activeHealth.match(p)) &&
      (category === 'all' || p.category === category) &&
      (quickFilter === 'all' ||
        (quickFilter === 'discounted'
          ? Boolean(p.originalPrice && p.originalPrice > p.price)
          : p.category === quickFilter)) &&
      matchesProduct(p, q) &&
      (subcategory === 'all' || (p.subcategory?.trim() ?? '') === subcategory) &&
      (brand === 'all' || (p.brand?.trim() ?? '') === brand) &&
      (storeFilter === 'all' || Boolean(p.stockByStore?.some((s) => s.store === storeFilter))) &&
      (stockFilter === 'all' || (stockFilter === 'in' ? stockOf(p) > 0 : stockOf(p) <= 0)) &&
      (statusFilter === 'all' || (statusFilter === 'active' ? p.active === true : p.active !== true)) &&
      (costMinN == null || (p.cost ?? 0) >= costMinN) &&
      (costMaxN == null || (p.cost ?? 0) <= costMaxN) &&
      (priceMinN == null || p.price >= priceMinN) &&
      (priceMaxN == null || p.price <= priceMaxN)
  );
  if (sort) {
    const dir = sort.dir === 'asc' ? 1 : -1;
    const skuOf = (p: EyewearProduct) => p.sku || p.id;
    products.sort((a, b) => {
      if (sort.key === 'sku') return dir * skuOf(a).localeCompare(skuOf(b), 'pt-BR', { numeric: true, sensitivity: 'base' });
      // Status: crescente = ativos primeiro
      const value = (p: EyewearProduct) => (sort.key === 'cost' ? p.cost ?? 0 : sort.key === 'stock' ? stockOf(p) : sort.key === 'status' ? (p.active === true ? 0 : 1) : sort.key === 'margin' ? marginOf(p) ?? -999 : p.price);
      return dir * (value(a) - value(b));
    });
  }
  const pageCount = Math.max(1, Math.ceil(products.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleProducts = products.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const filteredIds = products.map((p) => p.id);
  const selectedFilteredIds = filteredIds.filter((id) => selectedIds.has(id));
  const allVisibleSelected = visibleProducts.length > 0 && visibleProducts.every((p) => selectedIds.has(p.id));
  const someVisibleSelected = visibleProducts.some((p) => selectedIds.has(p.id));
  const toggleSelected = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleVisibleSelected = () => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allVisibleSelected) visibleProducts.forEach((p) => next.delete(p.id));
      else visibleProducts.forEach((p) => next.add(p.id));
      return next;
    });
  };
  const variantGroups = useMemo(() => groupByVariant(catalogProducts), [catalogProducts]);
  const bulkSetVariants = (group: boolean) => {
    if (selectedFilteredIds.length < (group ? 2 : 1)) {
      toast.error('Selecione pelo menos 2 produtos', 'Marque as cores/tamanhos do mesmo modelo para agrupar.');
      return;
    }
    const key = `manual:${selectedFilteredIds[0]}`;
    if (!updateProducts(selectedFilteredIds, (p) => (group ? { ...p, variantGroup: key } : { ...p, variantGroup: 'none', variantPrimary: false }))) {
      toast.error('Não foi possível salvar', STORAGE_FULL_MSG);
      return;
    }
    toast.success(
      group ? 'Variações agrupadas' : 'Variações separadas',
      group ? `${selectedFilteredIds.length} produtos viraram opções de um mesmo produto na loja.` : `${selectedFilteredIds.length} produtos passam a aparecer sozinhos na loja.`,
    );
    setSelectedIds(new Set());
  };
  /* CSV do que está filtrado (abre no Excel com acentos e ; como separador) */
  const exportCsv = () => {
    const cell = (value: string | number | null | undefined) => {
      const text = String(value ?? '');
      const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const money = (value: number | null | undefined) => (value == null ? '' : value.toFixed(2).replace('.', ','));
    const header = ['SKU', 'Referência', 'Nome interno', 'Nome na loja', 'Marca', 'Categoria', 'Subcategoria', 'Custo', 'Preço', 'Preço cheio', 'Margem %', storeFilter === 'all' ? 'Estoque' : `Estoque loja ${storeFilter}`, 'Status', 'Foto', 'Descrição'];
    const rows = products.map((p) => {
      const m = marginOf(p);
      return [p.sku || p.id, referenceOf(p), internalNameOf(p), p.name, p.brand, categoryLabel(p.category), p.subcategory || '', money(p.cost), money(p.price), money(p.originalPrice ?? null),
        m === null ? '' : m.toFixed(1).replace('.', ','), stockOf(p), p.active === true ? 'Ativo' : 'Inativo', p.image ? 'Sim' : 'Não', (p.description || '').trim() ? 'Sim' : 'Não'];
    });
    const csv = `\uFEFF${[header, ...rows].map((row) => row.map(cell).join(';')).join('\r\n')}`;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `produtos-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success('Lista exportada', `${products.length} ${products.length === 1 ? 'produto' : 'produtos'} no arquivo CSV.`);
  };
  const bulkSetActive = (active: boolean) => {
    if (!selectedFilteredIds.length) return;
    if (!setProductsActive(selectedFilteredIds, active)) {
      toast.error(active ? 'Não foi possível ativar os produtos' : 'Não foi possível inativar os produtos', STORAGE_FULL_MSG);
      return;
    }
    toast.success(
      active ? 'Produtos ativados' : 'Produtos inativados',
      `${selectedFilteredIds.length} ${selectedFilteredIds.length === 1 ? 'produto atualizado' : 'produtos atualizados'}.`,
    );
    setSelectedIds(new Set());
  };
  const removed = useMemo(() => getRemovedProducts(), [products.length, catalogProducts.length]);

  const remove = () => {
    if (!confirmDelete) return;
    if (!deleteProduct(confirmDelete.id)) {
      setDeleteError(STORAGE_FULL_MSG);
      toast.error('Não foi possível excluir o produto', STORAGE_FULL_MSG);
      return;
    }
    setConfirmDelete(null);
    setDeleteError(null);
    setEditing(null);
    setMessage({ kind: 'ok', text: 'Produto excluído.' });
    toast.success('Produto excluído', confirmDelete.name);
  };

  /* Cadastro/edição abre em modal por cima da lista, que continua montada (filtros e página preservados) */
  const editorModals = editing ? (
      <>
        <ProductForm
          key={editing.product.id || 'novo'}
          initial={editing.product}
          isNew={editing.isNew}
          onClose={() => setEditing(null)}
          onSaved={(isNew, name) => toast.success(isNew ? 'Produto criado' : 'Produto atualizado', name)}
          onDelete={editing.isNew ? undefined : () => {
            setDeleteError(null);
            setConfirmDelete(editing.product);
          }}
        />
        {confirmDelete && (
          <Modal title="Inativar produto?" onClose={() => {
            setConfirmDelete(null);
            setDeleteError(null);
          }}>
            <div className="space-y-5">
              {deleteError && <Notice kind="error">{deleteError}</Notice>}
              <div className="flex items-start gap-4 rounded-2xl border border-amber-100 bg-amber-50/70 p-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-amber-700 shadow-sm ring-1 ring-amber-100">
                  <span className="material-symbols-outlined text-[22px]">visibility_off</span>
                </span>
                <div className="min-w-0 pt-0.5">
                  <p className="text-sm font-bold text-[#7c4b0c]">O produto deixará de ser exibido na loja</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#785b2b]">
                    Ele continuará salvo no banco de dados e poderá ser reativado a qualquer momento pelo painel administrativo.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#e8ebf1] bg-[#fafbfc] px-4 py-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#8992a4]">Produto selecionado</p>
                <p className="mt-1 truncate text-sm font-semibold text-[#24324b]">{confirmDelete.name}</p>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-[#edf0f5] pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  className={`${ghostBtn} sm:min-w-28`}
                  onClick={() => {
                    setConfirmDelete(null);
                    setDeleteError(null);
                  }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#b45309] px-4 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#92400e] focus:outline-none focus:ring-2 focus:ring-amber-300 focus:ring-offset-2 sm:min-w-36"
                  onClick={() => {
                    try {
                      saveProduct({ ...confirmDelete, active: false }, []);
                      setConfirmDelete(null);
                      setDeleteError(null);
                      toast.success('Produto inativado', confirmDelete.name);
                    } catch (err) {
                      setDeleteError(err instanceof Error ? err.message : 'Não foi possível inativar o produto');
                    }
                  }}
                >
                  <span className="material-symbols-outlined text-[17px]">visibility_off</span>
                  Inativar produto
                </button>
              </div>
            </div>
          </Modal>
        )}
      </>
  ) : null;

  return (
    <div className={`space-y-5 ${selectedFilteredIds.length > 0 ? 'pb-28' : ''}`}>
      {editorModals}
      {bulkTagsOpen && (
        <BulkTagsModal
          productIds={selectedFilteredIds}
          onClose={() => setBulkTagsOpen(false)}
          onDone={(message) => {
            setBulkTagsOpen(false);
            setSelectedIds(new Set());
            toast.success('Tags salvas', message);
          }}
        />
      )}
      {bulkEditOpen && (
        <BulkEditModal
          products={products.filter((p) => selectedIds.has(p.id))}
          onClose={() => setBulkEditOpen(false)}
          onDone={(count) => {
            setBulkEditOpen(false);
            setSelectedIds(new Set());
            toast.success('Produtos atualizados', `${count} ${count === 1 ? 'produto atualizado' : 'produtos atualizados'}.`);
          }}
        />
      )}
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[#142344]">Produtos</h1>
          <p className="mt-1 text-sm text-[#7b8495]">Catálogo do ERP com fotos, preços e status na loja. Clique em um produto para editar.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={exportCsv} disabled={!products.length} className={ghostBtn}>
            <span className="material-symbols-outlined text-[18px]">download</span>
            Exportar {products.length !== catalogProducts.length ? `${products.length} ` : ''}CSV
          </button>
          <button onClick={() => setEditing({ product: blankProduct(), isNew: true })} className={primaryBtn}>
            <span className="material-symbols-outlined text-[18px]">add</span>
            Novo produto
          </button>
        </div>
      </header>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((kpi) => {
          const active = quickFilter === kpi.id;
          return (
            <button
              key={kpi.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setQuickFilter(kpi.id);
                setCategory('all');
                setPage(1);
              }}
              className={`group rounded-xl border p-3.5 text-left transition-all hover:-translate-y-0.5 hover:shadow-md ${
                active ? 'border-[#4156b8] bg-[#f4f6ff] ring-2 ring-[#4156b8]/15' : 'border-[#e8ebf1] bg-white hover:border-[#cbd3e5]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold leading-tight text-[#737d91]">{kpi.label}</span>
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  kpi.color === 'lime' ? 'bg-[#f4f9d0] text-[#657000]' : 'bg-[#eef1fb] text-[#4156b8]'
                }`}>
                  <span className="material-symbols-outlined text-[18px]">{kpi.icon}</span>
                </span>
              </div>
              <p className="mt-2.5 text-xl font-semibold tracking-tight text-[#142344]">{kpi.value}</p>
              <p className={`mt-1 text-[11px] font-semibold ${active ? 'text-[#4156b8]' : 'text-[#929aad]'}`}>
                {active ? 'Filtro selecionado' : 'Clique para filtrar'}
              </p>
            </button>
          );
        })}
      </div>
      <Card
        title="Lista de produtos"
        subtitle={`${products.length.toLocaleString('pt-BR')} ${products.length === 1 ? 'produto encontrado' : 'produtos encontrados'}`}
      >
        <div className="mb-5 overflow-hidden rounded-xl border border-[#e8ebf1] bg-white">
          {/* Busca + controle do painel de filtros */}
          <div className="flex flex-col gap-2 border-b border-[#edf0f5] bg-[#fafbfc] p-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#8a8d96] text-[18px]">search</span>
              <input className={`${inputCls} pl-9`} placeholder="Buscar por nome, marca ou SKU..." value={query} onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }} />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen((open) => !open)}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3.5 text-[13px] font-semibold transition cursor-pointer ${
                  filtersOpen || advancedFilterCount > 0
                    ? 'border-[#4156b8] bg-[#f4f6ff] text-[#344da8]'
                    : 'border-[#e1e5ec] bg-white text-[#566176] hover:bg-[#f7f8fa]'
                }`}
              >
                <span className="material-symbols-outlined text-[18px]">tune</span>
                Filtros
                {advancedFilterCount > 0 && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#4156b8] px-1.5 text-[10px] font-bold text-white">{advancedFilterCount}</span>
                )}
                <span className={`material-symbols-outlined text-[18px] transition-transform ${filtersOpen ? 'rotate-180' : ''}`}>expand_more</span>
              </button>
              {advancedFilterCount > 0 && (
                <button type="button" onClick={clearAdvancedFilters} className={`${ghostBtn} min-h-10`}>
                  Limpar
                </button>
              )}
            </div>
          </div>

          {/* Saúde do catálogo: atalhos para o que precisa de atenção */}
          <div className="flex flex-wrap items-center gap-2 border-b border-[#edf0f5] px-3 py-2.5">
            <span className="flex items-center gap-1 pr-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[#8992a4]">
              <span className="material-symbols-outlined text-[16px]">health_and_safety</span>
              Revisar
            </span>
            {healthChecks.map((check) => {
              const on = health === check.key;
              const count = healthCounts[check.key] || 0;
              return (
                <button
                  key={check.key}
                  type="button"
                  title={check.hint}
                  aria-pressed={on}
                  onClick={() => { setHealth(on ? 'all' : check.key); setPage(1); }}
                  className={`inline-flex items-center gap-1.5 rounded-full border py-1 pl-2 pr-2.5 text-xs font-semibold transition cursor-pointer ${
                    on
                      ? 'border-[#4156b8] bg-[#4156b8] text-white'
                      : count > 0
                        ? 'border-[#e1e6f0] bg-white text-[#24324b] hover:border-[#4156b8]'
                        : 'border-[#eef0f4] bg-[#fafbfc] text-[#a3abbd]'
                  }`}
                >
                  <span className={`material-symbols-outlined text-[15px] ${on ? '' : count > 0 ? 'text-[#b45309]' : ''}`}>{count > 0 || on ? check.icon : 'check_circle'}</span>
                  {check.label}
                  <span className={`rounded-full px-1.5 text-[10px] font-bold tabular-nums ${on ? 'bg-white/20' : 'bg-[#f1f3f8]'}`}>{count.toLocaleString('pt-BR')}</span>
                </button>
              );
            })}
          </div>

          {filtersOpen && (
            <div className="grid grid-cols-1 divide-y divide-[#edf0f5] md:grid-cols-3 md:divide-x md:divide-y-0">
              <section className="space-y-3 p-4">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#344da8]">
                  <span className="material-symbols-outlined text-[16px]">category</span>
                  Produto
                </p>
                <Field label="Categoria">
                  <CustomSelect
                    searchable
                    className={inputCls}
                    value={category}
                    onChange={(value) => {
                      setCategory(value);
                      setQuickFilter('all');
                      setPage(1);
                    }}
                    options={[{ value: 'all', label: 'Todas as categorias' }, ...CATEGORIES]}
                  />
                </Field>
                <Field label="Subcategoria">
                  <CustomSelect
                    searchable
                    className={inputCls}
                    value={subcategory}
                    onChange={(value) => { setSubcategory(value); setPage(1); }}
                    options={[{ value: 'all', label: 'Todas as subcategorias' }, ...subcategoryOptions.map((s) => ({ value: s, label: s }))]}
                  />
                </Field>
                <Field label="Marca">
                  <CustomSelect
                    searchable
                    className={inputCls}
                    value={brand}
                    onChange={(value) => { setBrand(value); setPage(1); }}
                    options={[{ value: 'all', label: 'Todas as marcas' }, ...brandOptions.map((b) => ({ value: b, label: b }))]}
                  />
                </Field>
              </section>

              <section className="space-y-3 p-4">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#344da8]">
                  <span className="material-symbols-outlined text-[16px]">inventory</span>
                  Estoque e status
                </p>
                <Field label="Loja">
                  <CustomSelect
                    searchable
                    className={inputCls}
                    value={storeFilter}
                    onChange={(value) => { setStoreFilter(value); setPage(1); }}
                    options={[{ value: 'all', label: 'Todas as lojas' }, ...storeOptions.map(([store]) => ({ value: store, label: storeLabel(store) }))]}
                  />
                </Field>
                <Field label="Disponibilidade">
                  <CustomSelect
                    searchable
                    className={inputCls}
                    value={stockFilter}
                    onChange={(value) => { setStockFilter(value); setPage(1); }}
                    options={[
                      { value: 'all', label: 'Com e sem estoque' },
                      { value: 'in', label: 'Com estoque' },
                      { value: 'out', label: 'Sem estoque' },
                    ]}
                  />
                </Field>
                <Field label="Status na loja">
                  <CustomSelect
                    searchable
                    className={inputCls}
                    value={statusFilter}
                    onChange={(value) => { setStatusFilter(value); setPage(1); }}
                    options={[
                      { value: 'all', label: 'Ativos e inativos' },
                      { value: 'active', label: 'Somente ativos' },
                      { value: 'inactive', label: 'Somente inativos' },
                    ]}
                  />
                </Field>
              </section>

              <section className="space-y-3 p-4">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#344da8]">
                  <span className="material-symbols-outlined text-[16px]">payments</span>
                  Valores (R$)
                </p>
                <Field label="Preço de venda">
                  <div className="flex items-center gap-2">
                    <input type="number" min={0} step="0.01" inputMode="decimal" aria-label="Preço mínimo" className={inputCls} placeholder="De" value={priceMin} onChange={(e) => { setPriceMin(e.target.value); setPage(1); }} />
                    <span className="text-xs text-[#8992a4]">até</span>
                    <input type="number" min={0} step="0.01" inputMode="decimal" aria-label="Preço máximo" className={inputCls} placeholder="Até" value={priceMax} onChange={(e) => { setPriceMax(e.target.value); setPage(1); }} />
                  </div>
                </Field>
                <Field label="Custo">
                  <div className="flex items-center gap-2">
                    <input type="number" min={0} step="0.01" inputMode="decimal" aria-label="Custo mínimo" className={inputCls} placeholder="De" value={costMin} onChange={(e) => { setCostMin(e.target.value); setPage(1); }} />
                    <span className="text-xs text-[#8992a4]">até</span>
                    <input type="number" min={0} step="0.01" inputMode="decimal" aria-label="Custo máximo" className={inputCls} placeholder="Até" value={costMax} onChange={(e) => { setCostMax(e.target.value); setPage(1); }} />
                  </div>
                </Field>
              </section>
            </div>
          )}

          {/* Filtros ativos em chips — clique no X para remover só aquele */}
          {activeFilterChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-[#edf0f5] bg-[#fafbfc] px-3 py-2.5">
              <span className="text-[11px] font-semibold text-[#8992a4]">Filtrando por:</span>
              {activeFilterChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => { chip.clear(); setPage(1); }}
                  className="inline-flex items-center gap-1 rounded-full border border-[#cbd3e5] bg-white py-1 pl-2.5 pr-1.5 text-[11px] font-semibold text-[#344da8] transition hover:border-[#4156b8] cursor-pointer"
                  title="Remover filtro"
                >
                  {chip.label}
                  <span className="material-symbols-outlined text-[14px]">close</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {selectedFilteredIds.length > 0 && typeof document !== 'undefined' && createPortal(
          <div className="fixed inset-x-3 bottom-4 z-40 mx-auto flex max-w-5xl flex-col gap-3 rounded-2xl border border-[#cbd3e5] bg-white/95 px-4 py-3 shadow-[0_18px_48px_-12px_rgba(6,23,72,0.35)] backdrop-blur sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm text-[#24324b]">
              <span className="font-bold">{selectedFilteredIds.length}</span> {selectedFilteredIds.length === 1 ? 'produto selecionado' : 'produtos selecionados'}
              {selectedFilteredIds.length < products.length && (
                <button type="button" onClick={() => setSelectedIds(new Set(filteredIds))} className="ml-3 text-xs font-bold text-[#4156b8] hover:underline cursor-pointer">
                  Selecionar todos os {products.length} filtrados
                </button>
              )}
              <button type="button" onClick={() => setSelectedIds(new Set())} className="ml-3 text-xs font-bold text-[#767680] hover:underline cursor-pointer">
                Limpar seleção
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setBulkEditOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#061748] px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#0a2060] cursor-pointer">
                <span className="material-symbols-outlined text-[16px]">edit_note</span>
                Editar em massa
              </button>
              <button type="button" onClick={() => setBulkTagsOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#cbd3e5] bg-white px-3.5 py-2 text-xs font-bold text-[#24324b] shadow-sm transition hover:bg-[#eef1fb] cursor-pointer">
                <span className="material-symbols-outlined text-[16px]">label</span>
                Tags
              </button>
              <button type="button" onClick={() => bulkSetVariants(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#cbd3e5] bg-white px-3.5 py-2 text-xs font-bold text-[#24324b] shadow-sm transition hover:bg-[#eef1fb] cursor-pointer">
                <span className="material-symbols-outlined text-[16px]">join</span>
                Agrupar como variações
              </button>
              <button type="button" onClick={() => bulkSetVariants(false)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#cbd3e5] bg-white px-3.5 py-2 text-xs font-bold text-[#24324b] shadow-sm transition hover:bg-[#eef1fb] cursor-pointer">
                <span className="material-symbols-outlined text-[16px]">call_split</span>
                Separar variações
              </button>
              <button type="button" onClick={() => bulkSetActive(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 cursor-pointer">
                <span className="material-symbols-outlined text-[16px]">check_circle</span>
                Ativar
              </button>
              <button type="button" onClick={() => bulkSetActive(false)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#b45309] px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#92400e] cursor-pointer">
                <span className="material-symbols-outlined text-[16px]">visibility_off</span>
                Inativar
              </button>
            </div>
          </div>
          ,
          document.body,
        )}

        {catalogLoading ? (
          <div className="rounded-2xl border border-[#e7ebf1] bg-white p-8 text-center text-sm text-[#7b8495]">
            <span className="material-symbols-outlined animate-spin text-3xl text-[#4156b8] mb-2 block">progress_activity</span>
            Carregando produtos...
          </div>
        ) : (
        <div className="overflow-x-auto -mx-2">
          <table className="w-full text-sm min-w-[640px]">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-[#767680]">
                <th className="w-8 px-2 py-2">
                  <input
                    type="checkbox"
                    aria-label="Selecionar produtos da página"
                    className="h-4 w-4 cursor-pointer accent-[#4156b8]"
                    checked={allVisibleSelected}
                    ref={(el) => { if (el) el.indeterminate = !allVisibleSelected && someVisibleSelected; }}
                    onChange={toggleVisibleSelected}
                  />
                </th>
                <th className="px-2 py-2 font-bold">Produto</th>
                {sortHeader('sku', 'SKU')}
                <th className="px-2 py-2 font-bold">Categoria</th>
                <th className="px-2 py-2 font-bold">Subcategoria</th>
                {sortHeader('cost', 'Custo')}
                {sortHeader('margin', 'Margem')}
                {sortHeader('stock', storeFilter === 'all' ? 'Estoque' : `Estoque Loja ${storeFilter.replace(/^0+(?=\d)/, '')}`)}
                {sortHeader('status', 'Status')}
                {sortHeader('price', 'Preço')}
                <th className="w-10 px-2 py-2"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {visibleProducts.map((p) => {
                const discount = p.originalPrice && p.originalPrice > p.price ? Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100) : 0;
                return (
                  <tr
                    key={p.id}
                    onClick={() => setEditing({ product: p, isNew: false })}
                    className={`border-t border-[#eceef0] hover:bg-[#f2f5ff] transition-colors cursor-pointer ${selectedIds.has(p.id) ? 'bg-[#f4f6ff]' : ''}`}
                  >
                    <td className="px-2 py-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Selecionar ${p.name}`}
                        className="h-4 w-4 cursor-pointer accent-[#4156b8]"
                        checked={selectedIds.has(p.id)}
                        onChange={() => toggleSelected(p.id)}
                      />
                    </td>
                    <td className="px-2 py-3">
                      <div className="flex items-center gap-3">
                        {p.image
                          ? <img src={p.image} alt="" loading="lazy" className="h-14 w-20 shrink-0 rounded-xl border border-[#eceef0] bg-white object-contain p-0.5" />
                          : <span className="flex h-14 w-20 shrink-0 items-center justify-center rounded-xl border border-dashed border-[#d5d9e2] bg-[#fafbfc] text-[#b4bccb]" title="Sem foto"><span className="material-symbols-outlined text-[22px]">hide_image</span></span>}
                        <div className="min-w-0">
                          <p className="font-bold text-[#061748] truncate max-w-[180px] lg:max-w-[260px]" title={internalNameOf(p)}>{internalNameOf(p)}</p>
                          {internalNameOf(p) !== p.name.replace(/\s+/g, ' ').trim() && (
                            <p className="truncate max-w-[180px] lg:max-w-[260px] text-[11px] text-[#4a5671]" title={`Na loja: ${p.name}`}>Na loja: {p.name}</p>
                          )}
                          <p className="text-[11px] text-[#767680]">
                            {p.brand}{isCustomProduct(p.id) && ' • novo'}
                            {(() => {
                              const key = variantKeyOf(p);
                              const count = key ? variantGroups.get(key)?.length ?? 1 : 1;
                              return count > 1 ? <span className="ml-1.5 rounded-full bg-[#eef1fb] px-1.5 py-0.5 text-[10px] font-bold text-[#4156b8]" title="Opções do mesmo modelo no site">{count} variações{p.variantPrimary ? ' · principal' : ''}</span> : null;
                            })()}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-3">
                      <span className="block text-[11px] font-mono text-[#475569]">{p.sku || p.id}</span>
                      {referenceOf(p) && <span className="block max-w-[110px] truncate text-[10px] font-mono text-[#767680]" title={`Referência: ${referenceOf(p)}`}>{referenceOf(p)}</span>}
                    </td>
                    <td className="px-2 py-3">
                      <span className="text-[11px] font-bold bg-[#eef1fb] text-[#4156b8] px-2.5 py-1 rounded-full">{categoryLabel(p.category)}</span>
                    </td>
                    <td className="px-2 py-3">
                      <span className="text-[11px] text-[#475569] truncate max-w-[120px] block">{p.subcategory || '—'}</span>
                    </td>
                    <td className="px-2 py-3">
                      <span className="text-[11px] text-[#767680] tabular-nums">{p.cost != null ? fmtBRL(p.cost) : '—'}</span>
                    </td>
                    <td className="px-2 py-3">
                      {(() => {
                        const m = marginOf(p);
                        if (m === null) return <span className="text-[11px] text-[#a3abbd]">—</span>;
                        return (
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${m < LOW_MARGIN ? 'bg-amber-50 text-amber-800' : 'bg-[#f1f3f8] text-[#24324b]'}`}
                            title={`Lucro bruto de ${fmtBRL(p.price - (p.cost ?? 0))} por unidade`}
                          >
                            {m.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%
                          </span>
                        );
                      })()}
                    </td>
                    <td className="px-2 py-3" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => setStockDetail(p)}
                        title="Ver estoque por loja"
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold transition hover:bg-[#eef1fb] cursor-pointer ${stockOf(p) > 0 ? 'text-emerald-600' : 'text-red-500'}`}
                      >
                        {stockOf(p)}
                        {(p.stockByStore?.length ?? 0) > 0 && (
                          <span className="material-symbols-outlined text-[14px] text-[#8992a4]">store</span>
                        )}
                      </button>
                    </td>
                    <td className="px-2 py-3" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => saveProduct({ ...p, active: p.active !== true }, [])}
                        role="switch"
                        aria-checked={p.active === true}
                        className="group/sw inline-flex items-center gap-2 cursor-pointer"
                        title={p.active === true ? 'Clique para inativar' : 'Clique para ativar'}
                      >
                        <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${p.active === true ? 'bg-emerald-500' : 'bg-[#d5d9e2] group-hover/sw:bg-[#c3c9d6]'}`}>
                          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${p.active === true ? 'left-[18px]' : 'left-0.5'}`} />
                        </span>
                        <span className={`text-[11px] font-bold ${p.active === true ? 'text-emerald-700' : 'text-[#8992a4]'}`}>{p.active === true ? 'Ativo' : 'Inativo'}</span>
                        {p.active === true && onlyInInactiveStores(p) && (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700" title="Só tem peça em loja inativa: não aparece para o cliente até uma loja ativa ter estoque">Fora da loja</span>
                        )}
                      </button>
                    </td>
                    <td className="px-2 py-3">
                      {discount > 0 ? (
                        <>
                          <span className="block text-[11px] text-[#767680] line-through">{fmtBRL(p.originalPrice!)}</span>
                          <span className="font-bold text-[#061748]">{fmtBRL(p.price)}</span>
                          <span className="ml-2 text-[10px] font-black bg-[#C4D600] text-[#061748] px-2 py-0.5 rounded-full">-{discount}%</span>
                        </>
                      ) : (
                        <span className="font-bold text-[#061748]">{fmtBRL(p.price)}</span>
                      )}
                      {p.erpOfferPrice != null && p.erpOfferPrice > 0 && (
                        <span className="block text-[11px] text-[#767680]" title="Preço Oferta do VM7: só informativo, a loja sempre usa o Preço">
                          Oferta VM7: {fmtBRL(p.erpOfferPrice)}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <a
                        href={`/produto/${encodeURIComponent(p.id)}`}
                        target="_blank"
                        rel="noreferrer"
                        title={p.active === true ? 'Ver na loja' : 'Produto inativo: a página não abre na loja'}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition ${p.active === true ? 'text-[#8992a4] hover:bg-[#eef1fb] hover:text-[#4156b8]' : 'pointer-events-none text-[#d5d9e2]'}`}
                      >
                        <span className="material-symbols-outlined text-[18px]">open_in_new</span>
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {products.length === 0 && !catalogLoading && <p className="text-center text-sm text-[#767680] py-10">Nenhum produto encontrado.</p>}
        </div>
)}
        <Pagination
          page={currentPage}
          pageSize={pageSize}
          total={products.length}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </Card>

      {stockDetail && (
        <Modal title="Estoque por loja" onClose={() => setStockDetail(null)}>
          <div className="space-y-4">
            <div className="rounded-xl border border-[#e8ebf1] bg-[#fafbfc] px-4 py-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#8992a4]">{stockDetail.sku || stockDetail.id}</p>
              <p className="mt-1 truncate text-sm font-semibold text-[#24324b]">{internalNameOf(stockDetail)}</p>
            </div>
            <StoreStockList product={stockDetail} />
          </div>
        </Modal>
      )}

      {removed.length > 0 && (
        <Card title="Produtos excluídos" subtitle="Restaure se excluiu por engano.">
          <ul className="divide-y divide-[#eceef0]">
            {removed.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-[#45464f]">{internalNameOf(p)}</span>
                <button onClick={() => {
                  if (restoreProduct(p.id)) toast.success('Produto restaurado', p.name);
                  else toast.error('Não foi possível restaurar o produto', STORAGE_FULL_MSG);
                }} className="text-xs font-bold text-[#4156b8] hover:underline cursor-pointer">Restaurar</button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
};
