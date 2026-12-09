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
} from '../../lib/siteStore';
import { Field, fmtBRL, ghostBtn, inputCls, Modal, primaryBtn, STORAGE_FULL_MSG } from './ui';
import { Toggle } from './controls';
import { collapseVariants } from '../../lib/variants';

const newListId = () => `vitrine-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/* Vitrines da home: cada lista vira uma seção de produtos na página inicial, na ordem definida aqui */
export const HomeListsPanel: React.FC<{ products: EyewearProduct[]; onClose: () => void }> = ({ products, onClose }) => {
  const toast = useToast();
  const [lists, setLists] = useState<HomeProductList[]>(() => getHomeLists());
  const [selectedId, setSelectedId] = useState<string | null>(() => getHomeLists()[0]?.id ?? null);
  const [search, setSearch] = useState('');
  const activeProducts = useMemo(() => products.filter((p) => p.active === true), [products]);
  const selected = lists.find((list) => list.id === selectedId) || null;

  const update = (id: string, patch: Partial<HomeProductList>) =>
    setLists((current) => current.map((list) => (list.id === id ? { ...list, ...patch } : list)));

  const move = <T,>(items: T[], index: number, delta: number): T[] => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return items;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  };

  const moveTo = <T,>(items: T[], index: number, position: number): T[] => {
    const target = Math.min(items.length - 1, Math.max(0, Math.round(position) - 1));
    if (!Number.isFinite(target) || target === index) return items;
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    return next;
  };
  const pins = selected?.pins ?? [];

  const addList = () => {
    const list: HomeProductList = {
      id: newListId(),
      title: 'Nova vitrine',
      subtitle: '',
      source: 'manual',
      productIds: [],
      limit: 20,
      active: true,
      placement: selected?.placement ?? 'featured',
    };
    setLists((current) => [...current, list]);
    setSelectedId(list.id);
  };

  const removeList = (id: string) => {
    setLists((current) => current.filter((list) => list.id !== id));
    if (selectedId === id) setSelectedId(lists.find((list) => list.id !== id)?.id ?? null);
  };

  const save = () => {
    if (lists.some((list) => !list.title.trim())) {
      toast.error('Dê um título para cada vitrine', 'O título aparece como nome da seção na home.');
      return;
    }
    if (!saveHomeLists(lists.map((list) => ({ ...list, title: list.title.trim(), subtitle: list.subtitle.trim() })))) {
      toast.error('Não foi possível salvar as vitrines', STORAGE_FULL_MSG);
      return;
    }
    toast.success('Vitrines salvas', 'A home já mostra as listas atualizadas.');
    onClose();
  };

  const q = search.trim().toLowerCase();
  const searchResults = selected && q
    ? activeProducts
      .filter((p) => !selected.productIds.includes(p.id) && !pins.some((pin) => pin.productId === p.id))
      .filter((p) => p.name.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q) || p.id.toLowerCase().includes(q))
      .slice(0, 8)
    : [];
  const productById = new Map(products.map((p) => [p.id, p]));
  const preview = selected ? collapseVariants(resolveHomeList(selected, activeProducts)) : [];

  return (
    <Modal title="Vitrines da home e do catálogo" onClose={onClose} wide>
      <div className="space-y-4">
        <p className="text-xs text-[#5b6680]">
          Cada vitrine vira uma seção de produtos na home ou na página Todos os produtos (escolha em "Onde aparece"), na ordem abaixo. Defina a posição de cada produto pelo número. Só aparecem produtos ativos; vitrines sem produtos ficam ocultas.
        </p>

        <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
          {/* Lista de vitrines */}
          <div className="space-y-2">
            {lists.map((list, index) => (
              <div
                key={list.id}
                className={`flex items-center gap-1 rounded-xl border px-2 py-2 ${selectedId === list.id ? 'border-[#4156b8] bg-[#f4f6ff]' : 'border-[#e8ebf1] bg-white'}`}
              >
                <button type="button" onClick={() => setSelectedId(list.id)} className="min-w-0 flex-1 text-left cursor-pointer">
                  <p className="truncate text-sm font-semibold text-[#142344]">{list.title || 'Sem título'}</p>
                  <p className="text-[11px] text-[#7b8497]">
                    {list.active ? 'Visível' : 'Oculta'} · {list.source === 'manual' ? `${list.productIds.length} produtos` : 'automática'}
                  </p>
                  <p className="truncate text-[11px] text-[#4156b8]">
                    {HOME_LIST_PLACEMENTS.find((p) => p.value === list.placement)?.label.split(' (')[0]}
                  </p>
                </button>
                <button type="button" aria-label="Subir" disabled={index === 0} onClick={() => setLists((c) => move(c, index, -1))} className="rounded p-1 text-[#596276] hover:bg-[#eef1fb] disabled:opacity-30 cursor-pointer">
                  <span className="material-symbols-outlined text-[18px]">arrow_upward</span>
                </button>
                <button type="button" aria-label="Descer" disabled={index === lists.length - 1} onClick={() => setLists((c) => move(c, index, 1))} className="rounded p-1 text-[#596276] hover:bg-[#eef1fb] disabled:opacity-30 cursor-pointer">
                  <span className="material-symbols-outlined text-[18px]">arrow_downward</span>
                </button>
              </div>
            ))}
            <button type="button" onClick={addList} className={`${ghostBtn} w-full`}>
              <span className="material-symbols-outlined text-[18px]">add</span>
              Nova vitrine
            </button>
          </div>

          {/* Edição da vitrine selecionada */}
          {selected ? (
            <div className="space-y-4 rounded-2xl border border-[#e8ebf1] p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Título da seção" required>
                  <input className={inputCls} value={selected.title} maxLength={120} onChange={(e) => update(selected.id, { title: e.target.value })} />
                </Field>
                <Field label="Produtos" hint="Automática preenche sozinha com os produtos ativos">
                  <CustomSelect
                    searchable
                    value={selected.source}
                    onChange={(value) => update(selected.id, { source: value as HomeListSource })}
                    options={HOME_LIST_SOURCES.map((s) => ({ value: s.value, label: s.label }))}
                  />
                </Field>
                <Field label="Onde aparece" className="sm:col-span-2">
                  <CustomSelect
                    searchable
                    value={selected.placement}
                    onChange={(value) => update(selected.id, { placement: value as HomeListPlacement })}
                    options={HOME_LIST_PLACEMENTS.map((p) => ({ value: p.value, label: p.label }))}
                  />
                </Field>
                <Field label="Subtítulo (opcional)" className="sm:col-span-2">
                  <input className={inputCls} value={selected.subtitle} maxLength={300} onChange={(e) => update(selected.id, { subtitle: e.target.value })} />
                </Field>
                <Field label="Máximo de produtos">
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
              <Toggle
                checked={selected.active}
                onChange={(active) => update(selected.id, { active })}
                label="Mostrar na loja"
                description="Desligue para esconder a vitrine sem apagar"
              />

              {selected.source === 'manual' && (
                <div className="space-y-2">
                  <Field label="Adicionar produto" hint="Busque por nome, marca ou código (só produtos ativos)">
                    <input className={inputCls} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Ex.: RB3466" />
                  </Field>
                  {searchResults.length > 0 && (
                    <div className="rounded-xl border border-[#e8ebf1] divide-y divide-[#eef0f5]">
                      {searchResults.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            update(selected.id, { productIds: [...selected.productIds, p.id] });
                            setSearch('');
                          }}
                          className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-[#f4f6ff] cursor-pointer"
                        >
                          <img src={p.image} alt="" className="h-9 w-9 rounded object-contain bg-[#f2f4f6]" />
                          <span className="min-w-0 flex-1 truncate text-sm text-[#24324b]">{p.name}</span>
                          <span className="text-xs text-[#7b8497]">{fmtBRL(p.price)}</span>
                          <span className="material-symbols-outlined text-[18px] text-[#4156b8]">add_circle</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {q && searchResults.length === 0 && (
                    <p className="text-xs text-[#7b8497]">Nenhum produto ativo encontrado.</p>
                  )}

                  <div className="space-y-1.5">
                    {selected.productIds.length === 0 && (
                      <p className="rounded-xl border border-dashed border-[#cdd3de] px-3 py-4 text-center text-xs text-[#7b8497]">
                        Nenhum produto escolhido ainda.
                      </p>
                    )}
                    {selected.productIds.map((id, index) => {
                      const product = productById.get(id);
                      const inactive = !product || product.active !== true;
                      return (
                        <div key={id} className="flex items-center gap-2 rounded-xl border border-[#e8ebf1] bg-white px-2 py-1.5">
                          <input
                            type="number"
                            min={1}
                            max={selected.productIds.length}
                            aria-label="Posição na vitrine"
                            title="Posição na vitrine (1 = primeiro)"
                            className="w-14 rounded-lg border border-[#c6c5d0] px-1.5 py-1 text-center text-sm font-bold text-[#142344]"
                            value={index + 1}
                            onChange={(e) => e.target.value && update(selected.id, { productIds: moveTo(selected.productIds, index, Number(e.target.value)) })}
                          />
                          {product && <img src={product.image} alt="" className="h-9 w-9 rounded object-contain bg-[#f2f4f6]" />}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm text-[#24324b]">{product?.name || id}</p>
                            {inactive && <p className="text-[11px] font-semibold text-amber-700">Inativo: não aparece na home</p>}
                          </div>
                          <button type="button" aria-label="Subir" disabled={index === 0} onClick={() => update(selected.id, { productIds: move(selected.productIds, index, -1) })} className="rounded p-1 text-[#596276] hover:bg-[#eef1fb] disabled:opacity-30 cursor-pointer">
                            <span className="material-symbols-outlined text-[18px]">arrow_upward</span>
                          </button>
                          <button type="button" aria-label="Descer" disabled={index === selected.productIds.length - 1} onClick={() => update(selected.id, { productIds: move(selected.productIds, index, 1) })} className="rounded p-1 text-[#596276] hover:bg-[#eef1fb] disabled:opacity-30 cursor-pointer">
                            <span className="material-symbols-outlined text-[18px]">arrow_downward</span>
                          </button>
                          <button type="button" aria-label="Remover" onClick={() => update(selected.id, { productIds: selected.productIds.filter((pid) => pid !== id) })} className="rounded p-1 text-red-600 hover:bg-red-50 cursor-pointer">
                            <span className="material-symbols-outlined text-[18px]">close</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {selected.source !== 'manual' && (
                <div className="space-y-2">
                  <Field label="Fixar produto numa posição" hint="O produto fixado aparece na posição escolhida (1 = primeiro); o resto continua automático">
                    <input className={inputCls} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Busque por nome, marca ou código" />
                  </Field>
                  {searchResults.length > 0 && (
                    <div className="rounded-xl border border-[#e8ebf1] divide-y divide-[#eef0f5]">
                      {searchResults.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            update(selected.id, { pins: [...pins, { productId: p.id, position: Math.min(60, pins.length + 1) }] });
                            setSearch('');
                          }}
                          className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-[#f4f6ff] cursor-pointer"
                        >
                          <img src={p.image} alt="" className="h-9 w-9 rounded object-contain bg-[#f2f4f6]" />
                          <span className="min-w-0 flex-1 truncate text-sm text-[#24324b]">{p.name}</span>
                          <span className="material-symbols-outlined text-[18px] text-[#4156b8]">push_pin</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {[...pins].sort((a, b) => a.position - b.position).map((pin) => {
                    const product = productById.get(pin.productId);
                    return (
                      <div key={pin.productId} className="flex items-center gap-2 rounded-xl border border-[#e8ebf1] bg-white px-2 py-1.5">
                        <span className="text-[11px] font-semibold text-[#596276]">Posição</span>
                        <input
                          type="number"
                          min={1}
                          max={60}
                          aria-label="Posição na vitrine"
                          className="w-14 rounded-lg border border-[#c6c5d0] px-1.5 py-1 text-center text-sm font-bold text-[#142344]"
                          value={pin.position}
                          onChange={(e) => update(selected.id, {
                            pins: pins.map((other) => other.productId === pin.productId
                              ? { ...other, position: Math.min(60, Math.max(1, Number(e.target.value) || 1)) }
                              : other),
                          })}
                        />
                        {product && <img src={product.image} alt="" className="h-9 w-9 rounded object-contain bg-[#f2f4f6]" />}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm text-[#24324b]">{product?.name || pin.productId}</p>
                          {(!product || product.active !== true) && <p className="text-[11px] font-semibold text-amber-700">Inativo: não aparece</p>}
                        </div>
                        <button type="button" aria-label="Desafixar" onClick={() => update(selected.id, { pins: pins.filter((other) => other.productId !== pin.productId) })} className="rounded p-1 text-red-600 hover:bg-red-50 cursor-pointer">
                          <span className="material-symbols-outlined text-[18px]">close</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {preview.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#596276]">Ordem na loja</p>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {preview.map((p, index) => (
                      <div key={p.id} className="w-20 shrink-0 text-center" title={p.name}>
                        <div className="relative">
                          <img src={p.image} alt="" className="h-14 w-20 rounded-lg object-cover bg-[#f2f4f6]" />
                          <span className="absolute left-1 top-1 rounded-full bg-[#061748] px-1.5 text-[10px] font-bold text-white">{index + 1}</span>
                        </div>
                        <p className="mt-0.5 truncate text-[10px] text-[#596276]">{p.name}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-xl bg-[#fafbfc] border border-[#e8ebf1] px-3 py-2 text-xs text-[#5b6680]">
                {preview.length === 0
                  ? 'Esta vitrine está vazia e não vai aparecer na home.'
                  : `Vai aparecer na loja com ${preview.length} ${preview.length === 1 ? 'produto' : 'produtos'}.`}
              </div>

              <div className="flex justify-end">
                <button type="button" onClick={() => removeList(selected.id)} className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline cursor-pointer">
                  <span className="material-symbols-outlined text-[16px]">delete</span>
                  Excluir vitrine
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-[#cdd3de] p-8 text-center text-sm text-[#7b8497]">
              Crie uma vitrine para começar.
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-[#edf0f5] pt-4 sm:flex-row sm:justify-end">
          <button type="button" className={ghostBtn} onClick={onClose}>Cancelar</button>
          <button type="button" className={primaryBtn} onClick={save}>
            <span className="material-symbols-outlined text-[18px]">save</span>
            Salvar vitrines
          </button>
        </div>
      </div>
    </Modal>
  );
};
