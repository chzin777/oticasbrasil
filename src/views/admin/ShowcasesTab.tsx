import React, { useMemo, useState } from 'react';
import { CustomSelect } from '../../components/CustomSelect';
import { useToast } from '../../components/ToastContext';
import { EyewearProduct } from '../../types';
import {
  getHomeLists,
  HOME_LIST_PLACEMENTS,
  HOME_LIST_SOURCES,
  HomeListPlacement,
  HomeListSource,
  HomeProductList,
  resolveHomeList,
  saveHomeLists,
  useCatalogProducts,
} from '../../lib/siteStore';
import { collapseVariants } from '../../lib/variants';
import { Card, Field, fmtBRL, ghostBtn, inputCls, primaryBtn, STORAGE_FULL_MSG } from './ui';
import { Toggle } from './controls';

const newListId = () => `vitrine-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/* Onde cada grupo aparece, na ordem da loja */
const PLACEMENT_INFO: Record<HomeListPlacement, { title: string; where: string; icon: string }> = {
  featured: { title: 'Os mais desejados', where: 'Home, logo após o banner', icon: 'star' },
  exclusive: { title: 'Linha exclusiva', where: 'Home, após Os mais desejados', icon: 'diamond' },
  collection: { title: 'Explore a coleção', where: 'Home, final da página', icon: 'grid_view' },
  catalog: { title: 'Todos os produtos', where: 'Página Todos os produtos, acima da lista', icon: 'storefront' },
};
const PLACEMENT_ORDER: HomeListPlacement[] = ['featured', 'exclusive', 'collection', 'catalog'];

const sourceLabel = (source: HomeListSource) =>
  source === 'manual' ? 'Escolhidos a dedo' : (HOME_LIST_SOURCES.find((s) => s.value === source)?.label.replace('Automático: ', 'Auto: ') ?? source);

const moveItem = <T,>(items: T[], from: number, to: number): T[] => {
  const target = Math.min(items.length - 1, Math.max(0, to));
  if (!Number.isFinite(target) || target === from) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(target, 0, item);
  return next;
};

const matches = (p: EyewearProduct, q: string) =>
  p.name.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q) || p.id.toLowerCase().includes(q);

/* Página das vitrines (/admin/vitrines): seções de produtos da home e da página Todos os produtos */
export const ShowcasesTab: React.FC = () => {
  const toast = useToast();
  const { products, loading } = useCatalogProducts({ includeInactive: true });
  const [saved, setSaved] = useState<HomeProductList[]>(() => getHomeLists());
  const [lists, setLists] = useState<HomeProductList[]>(saved);
  const [selectedId, setSelectedId] = useState<string | null>(() => saved[0]?.id ?? null);
  const [search, setSearch] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const activeProducts = useMemo(() => products.filter((p) => p.active === true), [products]);
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const selected = lists.find((list) => list.id === selectedId) || null;
  const pins = selected?.pins ?? [];
  const dirty = JSON.stringify(lists) !== JSON.stringify(saved);

  const update = (id: string, patch: Partial<HomeProductList>) =>
    setLists((current) => current.map((list) => (list.id === id ? { ...list, ...patch } : list)));

  const select = (id: string) => {
    setSelectedId(id);
    setSearch('');
    setConfirmDelete(false);
  };

  /* Sobe/desce a vitrine entre as do mesmo lugar */
  const moveList = (id: string, delta: number) => {
    setLists((current) => {
      const list = current.find((l) => l.id === id);
      if (!list) return current;
      const sameGroup = current.map((l, i) => ({ l, i })).filter(({ l }) => l.placement === list.placement);
      const pos = sameGroup.findIndex(({ l }) => l.id === id);
      const other = sameGroup[pos + delta];
      if (!other) return current;
      const next = [...current];
      next[sameGroup[pos].i] = other.l;
      next[other.i] = list;
      return next;
    });
  };

  const addList = (placement: HomeListPlacement) => {
    const list: HomeProductList = {
      id: newListId(),
      title: 'Nova vitrine',
      subtitle: '',
      source: 'manual',
      productIds: [],
      limit: 20,
      active: true,
      placement,
    };
    setLists((current) => [...current, list]);
    select(list.id);
  };

  const removeSelected = () => {
    if (!selected) return;
    const rest = lists.filter((list) => list.id !== selected.id);
    setLists(rest);
    setSelectedId(rest[0]?.id ?? null);
    setConfirmDelete(false);
  };

  const save = () => {
    if (lists.some((list) => !list.title.trim())) {
      toast.error('Dê um título para cada vitrine', 'O título aparece como nome da seção na loja.');
      return;
    }
    const clean = lists.map((list) => ({ ...list, title: list.title.trim(), subtitle: list.subtitle.trim() }));
    if (!saveHomeLists(clean)) {
      toast.error('Não foi possível salvar as vitrines', STORAGE_FULL_MSG);
      return;
    }
    setLists(clean);
    setSaved(clean);
    toast.success('Vitrines salvas', 'A loja já mostra as vitrines atualizadas.');
  };

  const discard = () => {
    setLists(saved);
    if (!saved.some((list) => list.id === selectedId)) setSelectedId(saved[0]?.id ?? null);
  };

  const q = search.trim().toLowerCase();
  const searchResults = selected && q
    ? activeProducts
      .filter((p) => !selected.productIds.includes(p.id) && !pins.some((pin) => pin.productId === p.id))
      .filter((p) => matches(p, q))
      .slice(0, 12)
    : [];
  const preview = selected ? collapseVariants(resolveHomeList(selected, activeProducts)) : [];
  const previewCount = (list: HomeProductList) => collapseVariants(resolveHomeList(list, activeProducts)).length;

  const addProduct = (p: EyewearProduct) => {
    if (!selected) return;
    if (selected.source === 'manual') update(selected.id, { productIds: [...selected.productIds, p.id] });
    else update(selected.id, { pins: [...pins, { productId: p.id, position: Math.min(60, pins.length + 1) }] });
    setSearch('');
  };

  return (
    <div className="space-y-5">
      {/* Barra de salvar: fica no topo enquanto rola */}
      <div className="sticky top-0 z-20 -mx-1 px-1 pt-1">
        <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-sm transition-colors ${dirty ? 'border-amber-300 bg-amber-50' : 'border-[#e8ebf1] bg-white'}`}>
          <div className="flex items-center gap-2 text-sm">
            <span className={`material-symbols-outlined text-[20px] ${dirty ? 'text-amber-600' : 'text-emerald-600'}`}>
              {dirty ? 'edit_note' : 'check_circle'}
            </span>
            <span className={dirty ? 'font-semibold text-amber-800' : 'text-[#5b6680]'}>
              {dirty ? 'Alterações não salvas' : `${lists.length} vitrines · tudo salvo`}
            </span>
          </div>
          <div className="flex gap-2">
            {dirty && <button type="button" className={ghostBtn} onClick={discard}>Descartar</button>}
            <button type="button" className={primaryBtn} onClick={save} disabled={!dirty}>
              <span className="material-symbols-outlined text-[18px]">save</span>
              Salvar vitrines
            </button>
          </div>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[320px_1fr]">
        {/* Vitrines agrupadas pelo lugar onde aparecem, na ordem da loja */}
        <div className="space-y-4 lg:sticky lg:top-20">
          {PLACEMENT_ORDER.map((placement) => {
            const info = PLACEMENT_INFO[placement];
            const group = lists.filter((list) => list.placement === placement);
            return (
              <section key={placement} className="rounded-2xl border border-[#e8ebf1] bg-white p-3 shadow-[0_1px_3px_rgba(20,35,68,0.04)]">
                <div className="mb-2 flex items-center gap-2 px-1">
                  <span className="material-symbols-outlined flex h-8 w-8 items-center justify-center rounded-lg bg-[#eef1fb] text-[18px] text-[#4156b8]">{info.icon}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#142344]">{info.title}</p>
                    <p className="truncate text-[11px] text-[#7b8497]">{info.where}</p>
                  </div>
                  <button type="button" onClick={() => addList(placement)} title="Nova vitrine aqui" aria-label={`Nova vitrine em ${info.title}`} className="flex h-8 w-8 items-center justify-center rounded-lg text-[#4156b8] hover:bg-[#eef1fb] cursor-pointer">
                    <span className="material-symbols-outlined text-[20px]">add</span>
                  </button>
                </div>
                {group.length === 0 && (
                  <p className="rounded-xl border border-dashed border-[#d5d9e2] px-3 py-3 text-center text-xs text-[#9aa1b0]">Nenhuma vitrine</p>
                )}
                <div className="space-y-1.5">
                  {group.map((list, index) => {
                    const count = previewCount(list);
                    const isSelected = list.id === selectedId;
                    return (
                      <div
                        key={list.id}
                        className={`group flex items-center gap-2 rounded-xl border px-2.5 py-2 transition-colors ${isSelected ? 'border-[#4156b8] bg-[#f4f6ff] ring-1 ring-[#4156b8]/30' : 'border-transparent hover:bg-[#f7f8fb]'}`}
                      >
                        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${isSelected ? 'bg-[#4156b8] text-white' : 'bg-[#eef0f5] text-[#596276]'}`}>{index + 1}</span>
                        <button type="button" onClick={() => select(list.id)} className="min-w-0 flex-1 text-left cursor-pointer">
                          <p className={`truncate text-sm font-semibold ${list.active ? 'text-[#142344]' : 'text-[#9aa1b0] line-through'}`}>{list.title || 'Sem título'}</p>
                          <p className="truncate text-[11px] text-[#7b8497]">
                            {!list.active ? 'Oculta' : count === 0 ? 'Vazia (não aparece)' : `${count} produtos`} · {sourceLabel(list.source)}
                          </p>
                        </button>
                        <div className="flex flex-col opacity-60 group-hover:opacity-100">
                          <button type="button" aria-label="Subir" disabled={index === 0} onClick={() => moveList(list.id, -1)} className="rounded leading-none text-[#596276] hover:text-[#061748] disabled:opacity-20 cursor-pointer">
                            <span className="material-symbols-outlined text-[18px]">keyboard_arrow_up</span>
                          </button>
                          <button type="button" aria-label="Descer" disabled={index === group.length - 1} onClick={() => moveList(list.id, 1)} className="rounded leading-none text-[#596276] hover:text-[#061748] disabled:opacity-20 cursor-pointer">
                            <span className="material-symbols-outlined text-[18px]">keyboard_arrow_down</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        {/* Vitrine selecionada */}
        {selected ? (
          <div className="min-w-0 space-y-5">
            <Card>
              <div className="flex flex-wrap items-start gap-4">
                <div className="min-w-0 flex-1">
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#4156b8]">
                    {PLACEMENT_INFO[selected.placement].title} · {PLACEMENT_INFO[selected.placement].where}
                  </p>
                  <input
                    aria-label="Título da vitrine"
                    className="w-full rounded-lg border border-transparent bg-transparent px-1 -mx-1 text-2xl font-bold text-[#142344] hover:border-[#e0e3e8] focus:border-[#4156b8] focus:outline-none"
                    value={selected.title}
                    maxLength={120}
                    placeholder="Título da seção"
                    onChange={(e) => update(selected.id, { title: e.target.value })}
                  />
                  <input
                    aria-label="Subtítulo da vitrine"
                    className="mt-1 w-full rounded-lg border border-transparent bg-transparent px-1 -mx-1 text-sm text-[#5b6680] hover:border-[#e0e3e8] focus:border-[#4156b8] focus:outline-none"
                    value={selected.subtitle}
                    maxLength={300}
                    placeholder="Subtítulo (opcional)"
                    onChange={(e) => update(selected.id, { subtitle: e.target.value })}
                  />
                </div>
                <Toggle
                  checked={selected.active}
                  onChange={(active) => update(selected.id, { active })}
                  label="Mostrar na loja"
                />
              </div>

              <div className="mt-5 grid gap-3 border-t border-[#eef0f5] pt-5 sm:grid-cols-2 xl:grid-cols-[1fr_1.3fr_150px_120px]">
                <Field label="Onde aparece">
                  <CustomSelect
                    value={selected.placement}
                    onChange={(value) => update(selected.id, { placement: value as HomeListPlacement })}
                    options={HOME_LIST_PLACEMENTS.map((p) => ({ value: p.value, label: PLACEMENT_INFO[p.value].title }))}
                  />
                </Field>
                <Field label="Quais produtos">
                  <CustomSelect
                    searchable
                    value={selected.source}
                    onChange={(value) => update(selected.id, { source: value as HomeListSource })}
                    options={HOME_LIST_SOURCES.map((s) => ({ value: s.value, label: s.label }))}
                  />
                </Field>
                <Field label="Linhas na home">
                  <CustomSelect
                    value={String(selected.rows ?? 1)}
                    onChange={(value) => update(selected.id, { rows: Number(value) })}
                    options={[
                      { value: '1', label: '1 linha (rola)' },
                      { value: '2', label: '2 linhas' },
                      { value: '3', label: '3 linhas' },
                    ]}
                  />
                </Field>
                <Field label="Máximo">
                  <input
                    type="number"
                    min={1}
                    max={40}
                    className={inputCls}
                    value={selected.limit}
                    onChange={(e) => update(selected.id, { limit: Math.min(40, Math.max(1, Number(e.target.value) || 1)) })}
                  />
                </Field>
              </div>
            </Card>

            <Card
              title={selected.source === 'manual' ? 'Produtos da vitrine' : 'Produtos fixados'}
              subtitle={selected.source === 'manual'
                ? 'Busque e adicione produtos. Use as setas ou o número para mudar a posição.'
                : 'A vitrine se preenche sozinha. Fixe um produto para ele aparecer sempre na posição escolhida.'}
            >
              <div className="relative">
                <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[20px] text-[#9aa1b0]">search</span>
                <input
                  className={`${inputCls} !py-2.5 pl-10`}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={loading ? 'Carregando produtos...' : 'Buscar produto ativo por nome, marca ou código (ex.: RB3466)'}
                />
              </div>

              {q && (
                <div className="mt-3 rounded-xl border border-[#e8ebf1] bg-[#fafbfc] p-3">
                  {searchResults.length === 0 ? (
                    <p className="py-2 text-center text-xs text-[#7b8497]">Nenhum produto ativo encontrado.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                      {searchResults.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => addProduct(p)}
                          className="group flex flex-col overflow-hidden rounded-xl border border-[#e8ebf1] bg-white text-left transition hover:border-[#4156b8] hover:shadow-md cursor-pointer"
                        >
                          <div className="relative aspect-[4/3] bg-white">
                            <img src={p.image} alt="" className="h-full w-full object-contain" />
                            <span className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-[#4156b8] text-white shadow opacity-80 group-hover:opacity-100">
                              <span className="material-symbols-outlined text-[18px]">{selected.source === 'manual' ? 'add' : 'push_pin'}</span>
                            </span>
                          </div>
                          <div className="border-t border-[#f0f1f4] p-2">
                            <p className="line-clamp-2 text-xs font-semibold leading-snug text-[#24324b]">{p.name}</p>
                            <p className="mt-0.5 text-[11px] text-[#7b8497]">{fmtBRL(p.price)}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {selected.source === 'manual' ? (
                selected.productIds.length === 0 ? (
                  <div className="mt-4 rounded-xl border border-dashed border-[#cdd3de] px-4 py-10 text-center">
                    <span className="material-symbols-outlined text-[36px] text-[#c4c9d4]">add_shopping_cart</span>
                    <p className="mt-2 text-sm text-[#7b8497]">Nenhum produto ainda. Use a busca acima para adicionar.</p>
                  </div>
                ) : (
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                    {selected.productIds.map((id, index) => {
                      const product = productById.get(id);
                      const inactive = !product || product.active !== true;
                      const ids = selected.productIds;
                      return (
                        <div key={id} className={`flex flex-col overflow-hidden rounded-xl border bg-white ${inactive ? 'border-amber-300' : 'border-[#e8ebf1]'}`}>
                          <div className="relative aspect-[4/3] bg-white">
                            {product && <img src={product.image} alt="" className={`h-full w-full object-contain ${inactive ? 'opacity-50' : ''}`} />}
                            <input
                              type="number"
                              min={1}
                              max={ids.length}
                              aria-label="Posição na vitrine"
                              title="Posição (1 = primeiro)"
                              className="absolute left-1.5 top-1.5 h-8 w-11 rounded-lg border-0 bg-[#061748] text-center text-sm font-bold text-white shadow focus:outline-none focus:ring-2 focus:ring-[#C4D600]"
                              value={index + 1}
                              onChange={(e) => e.target.value && update(selected.id, { productIds: moveItem(ids, index, Number(e.target.value) - 1) })}
                            />
                            <button
                              type="button"
                              aria-label="Remover da vitrine"
                              onClick={() => update(selected.id, { productIds: ids.filter((pid) => pid !== id) })}
                              className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-[#767680] shadow hover:text-red-600 cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[18px]">close</span>
                            </button>
                          </div>
                          <div className="flex flex-1 flex-col border-t border-[#f0f1f4] p-2">
                            <p className="line-clamp-2 min-h-[2rem] text-xs font-semibold leading-snug text-[#24324b]">{product?.name || id}</p>
                            {inactive
                              ? <p className="mt-1 text-[11px] font-semibold text-amber-700">Inativo: não aparece</p>
                              : <p className="mt-1 text-[11px] text-[#7b8497]">{fmtBRL(product!.price)}</p>}
                            <div className="mt-2 flex gap-1">
                              <button type="button" aria-label="Mover para a esquerda" disabled={index === 0} onClick={() => update(selected.id, { productIds: moveItem(ids, index, index - 1) })} className="flex flex-1 items-center justify-center rounded-lg border border-[#e0e3e8] py-1 text-[#596276] hover:bg-[#eef1fb] disabled:opacity-30 cursor-pointer">
                                <span className="material-symbols-outlined text-[18px]">chevron_left</span>
                              </button>
                              <button type="button" aria-label="Mover para a direita" disabled={index === ids.length - 1} onClick={() => update(selected.id, { productIds: moveItem(ids, index, index + 1) })} className="flex flex-1 items-center justify-center rounded-lg border border-[#e0e3e8] py-1 text-[#596276] hover:bg-[#eef1fb] disabled:opacity-30 cursor-pointer">
                                <span className="material-symbols-outlined text-[18px]">chevron_right</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : pins.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-[#cdd3de] px-4 py-6 text-center text-sm text-[#7b8497]">
                  Nenhum produto fixado. A ordem é automática.
                </p>
              ) : (
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                  {[...pins].sort((a, b) => a.position - b.position).map((pin) => {
                    const product = productById.get(pin.productId);
                    const inactive = !product || product.active !== true;
                    return (
                      <div key={pin.productId} className={`flex flex-col overflow-hidden rounded-xl border bg-white ${inactive ? 'border-amber-300' : 'border-[#e8ebf1]'}`}>
                        <div className="relative aspect-[4/3] bg-white">
                          {product && <img src={product.image} alt="" className={`h-full w-full object-contain ${inactive ? 'opacity-50' : ''}`} />}
                          <span className="absolute left-1.5 top-1.5 flex items-center gap-0.5 rounded-lg bg-[#061748] py-0.5 pl-1.5 pr-0.5 text-white shadow">
                            <span className="material-symbols-outlined text-[14px]">push_pin</span>
                            <input
                              type="number"
                              min={1}
                              max={60}
                              aria-label="Posição na vitrine"
                              className="h-7 w-9 border-0 bg-transparent text-center text-sm font-bold text-white focus:outline-none"
                              value={pin.position}
                              onChange={(e) => update(selected.id, {
                                pins: pins.map((other) => other.productId === pin.productId
                                  ? { ...other, position: Math.min(60, Math.max(1, Number(e.target.value) || 1)) }
                                  : other),
                              })}
                            />
                          </span>
                          <button
                            type="button"
                            aria-label="Desafixar"
                            onClick={() => update(selected.id, { pins: pins.filter((other) => other.productId !== pin.productId) })}
                            className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-[#767680] shadow hover:text-red-600 cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[18px]">close</span>
                          </button>
                        </div>
                        <div className="border-t border-[#f0f1f4] p-2">
                          <p className="line-clamp-2 text-xs font-semibold leading-snug text-[#24324b]">{product?.name || pin.productId}</p>
                          {inactive && <p className="mt-1 text-[11px] font-semibold text-amber-700">Inativo: não aparece</p>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            <Card
              title="Como fica na loja"
              subtitle={preview.length === 0
                ? 'Vitrine vazia: ela não aparece na loja.'
                : `${preview.length} ${preview.length === 1 ? 'produto' : 'produtos'}, nesta ordem${selected.active ? '' : ' (vitrine oculta no momento)'}.`}
            >
              {preview.length > 0 && (
                <div className="flex gap-3 overflow-x-auto pb-2">
                  {preview.map((p, index) => (
                    <div key={p.id} className="w-36 shrink-0" title={p.name}>
                      <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-[#eef0f5] bg-white">
                        <img src={p.image} alt="" className="h-full w-full object-contain" />
                        <span className="absolute left-1.5 top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-[#061748] px-1.5 text-[11px] font-bold text-white">{index + 1}</span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-[#45464f]">{p.name}</p>
                      <p className="text-[11px] font-bold text-[#061748]">{fmtBRL(p.price)}</p>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <div className="flex justify-end">
              {confirmDelete ? (
                <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  Excluir "{selected.title || 'Sem título'}"?
                  <button type="button" onClick={removeSelected} className="rounded-lg bg-red-600 px-3 py-1 text-xs font-bold text-white hover:bg-red-700 cursor-pointer">Excluir</button>
                  <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-lg px-2 py-1 text-xs font-semibold hover:bg-red-100 cursor-pointer">Cancelar</button>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline cursor-pointer">
                  <span className="material-symbols-outlined text-[16px]">delete</span>
                  Excluir vitrine
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-[#cdd3de] bg-white p-12 text-center text-sm text-[#7b8497]">
            Escolha uma vitrine à esquerda ou crie uma nova no botão +.
          </div>
        )}
      </div>
    </div>
  );
};
