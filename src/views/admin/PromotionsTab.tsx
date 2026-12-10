import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '../../components/ToastContext';
import { adminRequest, errorMessage } from '../../lib/adminApi';
import { useCatalogProducts } from '../../lib/siteStore';
import { DEFAULT_PROMOTIONS, emptyScope, FlashOffer, ProductKit, PromoScope, Promotions } from '../../lib/promotions';
import type { EyewearProduct } from '../../types';
import { Card, Field, fmtBRL, ghostBtn, inputCls, primaryBtn } from './ui';
import { Toggle } from './controls';

/* Marketing: Frete grátis, Ofertas relâmpago e Kits (compre junto). Cada tela salva só a sua parte. */

const CATEGORIES = [
  { value: 'armacoes', label: 'Armações' },
  { value: 'oculos-de-sol', label: 'Óculos de sol' },
  { value: 'rayban-meta', label: 'Ray-Ban Meta' },
  { value: 'lentes-de-grau', label: 'Lentes de grau' },
];
const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

const newId = () => `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/* ISO <-> campo datetime-local (horário do navegador) */
const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const fromLocalInput = (value: string) => (value ? new Date(value).toISOString() : null);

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

  const save = async () => {
    if (value === null) return;
    setSaving(true);
    try {
      const { promotions } = await adminRequest<{ promotions: Promotions }>('/api/admin/promotions');
      const result = await adminRequest<{ promotions: Promotions }>('/api/admin/promotions', { method: 'PUT', body: { ...DEFAULT_PROMOTIONS, ...promotions, [key]: value } });
      setValue(result.promotions[key]);
      setDirty(false);
      toast.success('Salvo', 'As alterações já valem para a loja.');
    } catch (error) {
      toast.error('Não foi possível salvar', errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return { value, update, save, saving, dirty };
};

const SaveBar: React.FC<{ dirty: boolean; saving: boolean; onSave: () => void }> = ({ dirty, saving, onSave }) => (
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
  const q = query.trim().toLowerCase();
  const results = q
    ? products.filter((product) => !exclude.includes(product.id)
      && [product.name, product.id, product.sku, product.brand].some((value) => value?.toLowerCase().includes(q))).slice(0, 8)
    : [];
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
              <img src={product.image} alt="" className="h-9 w-9 shrink-0 rounded-md bg-[#eceef0] object-cover" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-[#24324b]">{product.name}</span>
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
const ScopeEditor: React.FC<{
  scope: PromoScope;
  onChange: (scope: PromoScope) => void;
  products: EyewearProduct[];
  emptyHint: string;
}> = ({ scope, onChange, products, emptyHint }) => {
  const byId = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const brands = useMemo(
    () => [...new Set(products.map((product) => product.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [products],
  );
  const empty = !scope.productIds.length && !scope.brands.length && !scope.categories.length;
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

const Loading = () => (
  <div className="flex items-center justify-center gap-2 py-16 text-sm text-[#68748a]">
    <span className="material-symbols-outlined animate-spin text-[18px]">progress_activity</span>
    Carregando...
  </div>
);

/* ---------- Frete grátis ---------- */

export const FreeShippingTab: React.FC = () => {
  const { value, update, save, saving, dirty } = usePromotionsSection('freeShipping');
  const { products } = useCatalogProducts({ includeInactive: true });
  if (!value) return <Loading />;
  const set = (patch: Partial<typeof value>) => update({ ...value, ...patch });
  return (
    <div className="flex w-full flex-col gap-4">
      <Card title="Frete grátis" subtitle="Mostra na sacola quanto falta para o frete grátis e marca os produtos e o pedido que se enquadram.">
        <Toggle checked={value.enabled} onChange={(enabled) => set({ enabled })} label="Frete grátis ativo" description="Desligado, nada aparece na loja e nenhum pedido ganha frete grátis." />
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="Valor mínimo da compra (R$)" hint="Soma dos produtos que participam. 0 = qualquer valor.">
            <input type="number" min={0} step="0.01" value={value.minSubtotal} onChange={(event) => set({ minSubtotal: Number(event.target.value) || 0 })} className={inputCls} />
          </Field>
          <Field label="Quantidade mínima de itens" hint="Itens que participam na sacola.">
            <input type="number" min={1} step={1} value={value.minItems} onChange={(event) => set({ minItems: Math.max(1, Math.round(Number(event.target.value) || 1)) })} className={inputCls} />
          </Field>
        </div>
      </Card>
      <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card title="Onde vale" subtitle="Produtos, marcas e categorias que participam.">
        <ScopeEditor scope={value.include} onChange={(include) => set({ include })} products={products} emptyHint="Nada escolhido: todos os produtos participam." />
      </Card>
      <Card title="Onde não vale" subtitle="Exceções: estes produtos não contam para o frete grátis, mesmo que estejam em uma marca ou categoria que participa.">
        <ScopeEditor scope={value.exclude} onChange={(exclude) => set({ exclude })} products={products} emptyHint="Sem exceções." />
      </Card>
      </div>
      <Card title="Estados atendidos" subtitle="Nenhum marcado: vale para todo o Brasil.">
        <div className="flex flex-wrap gap-1.5">
          {UFS.map((uf) => {
            const on = value.states.includes(uf);
            return (
              <button
                key={uf}
                type="button"
                onClick={() => set({ states: on ? value.states.filter((item) => item !== uf) : [...value.states, uf] })}
                className={`w-12 rounded-lg border py-1.5 text-xs font-bold cursor-pointer ${on ? 'border-[#061748] bg-[#061748] text-white' : 'border-[#c6c5d0] bg-white text-[#45464f] hover:border-[#4156b8]'}`}
              >
                {uf}
              </button>
            );
          })}
        </div>
      </Card>
      <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} />
    </div>
  );
};

/* ---------- Ofertas relâmpago ---------- */

const offerStatus = (offer: FlashOffer) => {
  const now = Date.now();
  if (!offer.active) return { label: 'Pausada', cls: 'bg-slate-100 text-slate-600' };
  if (!offer.startsAt || !offer.endsAt) return { label: 'Sem datas', cls: 'bg-amber-50 text-amber-800' };
  if (now < Date.parse(offer.startsAt)) return { label: 'Agendada', cls: 'bg-sky-50 text-sky-800' };
  if (now >= Date.parse(offer.endsAt)) return { label: 'Encerrada', cls: 'bg-slate-100 text-slate-600' };
  return { label: 'No ar', cls: 'bg-emerald-50 text-emerald-700' };
};

export const FlashOffersTab: React.FC = () => {
  const { value, update, save, saving, dirty } = usePromotionsSection('flashOffers');
  const { products } = useCatalogProducts({ includeInactive: true });
  if (!value) return <Loading />;
  const setOffer = (id: string, patch: Partial<FlashOffer>) => update(value.map((offer) => (offer.id === id ? { ...offer, ...patch } : offer)));
  const add = () => {
    const start = new Date();
    start.setMinutes(0, 0, 0);
    start.setHours(start.getHours() + 1);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    update([{
      id: newId(), name: 'Oferta relâmpago', active: true, startsAt: start.toISOString(), endsAt: end.toISOString(),
      discountType: 'percentage', discountValue: 10, scope: emptyScope(), unitsPerProduct: 0, showOnHome: true,
    }, ...value]);
  };
  return (
    <div className="flex w-full flex-col gap-4">
      <Card
        title="Ofertas relâmpago"
        subtitle="Preço especial por tempo limitado, com contador na loja. Se um produto estiver em mais de uma oferta, vale a primeira da lista."
        action={<button type="button" onClick={add} className={primaryBtn}><span className="material-symbols-outlined text-[18px]">add</span>Nova oferta</button>}
      >
        {value.length === 0 && <p className="text-sm text-[#7b8497]">Nenhuma oferta criada.</p>}
      </Card>
      {value.map((offer) => {
        const status = offerStatus(offer);
        return (
          <Card key={offer.id}>
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <input value={offer.name} onChange={(event) => setOffer(offer.id, { name: event.target.value })} className={`${inputCls} flex-1 font-semibold`} aria-label="Nome da oferta" />
                <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${status.cls}`}>{status.label}</span>
                <button
                  type="button"
                  onClick={() => update(value.filter((item) => item.id !== offer.id))}
                  aria-label="Excluir oferta"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]">delete</span>
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Toggle checked={offer.active} onChange={(active) => setOffer(offer.id, { active })} label="Ativa" />
                <Toggle checked={offer.showOnHome} onChange={(showOnHome) => setOffer(offer.id, { showOnHome })} label="Mostrar na home" description="Faixa com contador no topo da home." />
              </div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Field label="Começa em">
                  <input type="datetime-local" value={toLocalInput(offer.startsAt)} onChange={(event) => setOffer(offer.id, { startsAt: fromLocalInput(event.target.value) })} className={inputCls} />
                </Field>
                <Field label="Termina em">
                  <input type="datetime-local" value={toLocalInput(offer.endsAt)} onChange={(event) => setOffer(offer.id, { endsAt: fromLocalInput(event.target.value) })} className={inputCls} />
                </Field>
                <Field label="Desconto">
                  <div className="flex gap-2">
                    <select
                      value={offer.discountType}
                      onChange={(event) => setOffer(offer.id, { discountType: event.target.value as FlashOffer['discountType'] })}
                      className={`${inputCls} w-28`}
                    >
                      <option value="percentage">%</option>
                      <option value="fixed">R$</option>
                    </select>
                    <input type="number" min={0} step="0.01" value={offer.discountValue} onChange={(event) => setOffer(offer.id, { discountValue: Number(event.target.value) || 0 })} className={inputCls} />
                  </div>
                </Field>
                <Field label="Unidades por produto" hint="Quando acabar, o produto volta ao preço normal. 0 = sem limite.">
                  <input type="number" min={0} step={1} value={offer.unitsPerProduct} onChange={(event) => setOffer(offer.id, { unitsPerProduct: Math.max(0, Math.round(Number(event.target.value) || 0)) })} className={inputCls} />
                </Field>
              </div>
              <div className="rounded-xl border border-[#e8ebf1] p-4">
                <p className="mb-3 text-sm font-semibold text-[#24324b]">Produtos da oferta</p>
                <ScopeEditor scope={offer.scope} onChange={(scope) => setOffer(offer.id, { scope })} products={products} emptyHint="Escolha pelo menos uma categoria, marca ou produto." />
              </div>
            </div>
          </Card>
        );
      })}
      <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} />
    </div>
  );
};

/* ---------- Kits (compre junto) ---------- */

export const KitsTab: React.FC = () => {
  const { value, update, save, saving, dirty } = usePromotionsSection('kits');
  const { products } = useCatalogProducts({ includeInactive: true });
  const byId = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  if (!value) return <Loading />;
  const setKit = (id: string, patch: Partial<ProductKit>) => update(value.map((kit) => (kit.id === id ? { ...kit, ...patch } : kit)));
  const add = () => update([{ id: newId(), name: 'Compre junto', active: true, items: [], discountType: 'percentage', discountValue: 10 }, ...value]);
  return (
    <div className="flex w-full flex-col gap-4">
      <Card
        title="Kits (compre junto)"
        subtitle="Aparecem na página de cada produto do kit. O desconto vale quando todos os produtos estão na sacola."
        action={<button type="button" onClick={add} className={primaryBtn}><span className="material-symbols-outlined text-[18px]">add</span>Novo kit</button>}
      >
        {value.length === 0 && <p className="text-sm text-[#7b8497]">Nenhum kit criado.</p>}
      </Card>
      {value.map((kit) => {
        const full = kit.items.reduce((sum, item) => sum + (byId.get(item.productId)?.price || 0) * item.quantity, 0);
        const discount = kit.discountType === 'fixed' ? Math.min(full, kit.discountValue) : full * kit.discountValue / 100;
        const unavailable = kit.items.filter((item) => byId.get(item.productId)?.active !== true);
        return (
          <Card key={kit.id}>
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <input value={kit.name} onChange={(event) => setKit(kit.id, { name: event.target.value })} className={`${inputCls} flex-1 font-semibold`} aria-label="Nome do kit" />
                <button
                  type="button"
                  onClick={() => update(value.filter((item) => item.id !== kit.id))}
                  aria-label="Excluir kit"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]">delete</span>
                </button>
              </div>
              <Toggle checked={kit.active} onChange={(active) => setKit(kit.id, { active })} label="Ativo" />
              <Field label="Produtos do kit" hint="De 2 a 6 produtos.">
                {kit.items.length < 6 && (
                  <ProductSearch
                    products={products}
                    exclude={kit.items.map((item) => item.productId)}
                    onPick={(product) => setKit(kit.id, { items: [...kit.items, { productId: product.id, quantity: 1 }] })}
                  />
                )}
              </Field>
              {kit.items.length > 0 && (
                <div className="flex flex-col divide-y divide-[#eef0f4] rounded-xl border border-[#e8ebf1]">
                  {kit.items.map((item) => {
                    const product = byId.get(item.productId);
                    return (
                      <div key={item.productId} className="flex items-center gap-3 px-3 py-2">
                        {product && <img src={product.image} alt="" className="h-10 w-10 shrink-0 rounded-md bg-[#eceef0] object-cover" />}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-[#24324b]">{product?.name || item.productId}</p>
                          <p className="text-[11px] text-[#7b8497]">
                            {product ? fmtBRL(product.price) : 'Produto não encontrado'}
                            {product && product.active !== true ? ' · inativo (o kit não aparece na loja)' : ''}
                          </p>
                        </div>
                        <label className="flex items-center gap-1 text-[11px] text-[#7b8497]">
                          Qtd.
                          <input
                            type="number"
                            min={1}
                            max={10}
                            value={item.quantity}
                            onChange={(event) => setKit(kit.id, { items: kit.items.map((other) => (other.productId === item.productId ? { ...other, quantity: Math.min(10, Math.max(1, Math.round(Number(event.target.value) || 1))) } : other)) })}
                            className={`${inputCls} w-16`}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setKit(kit.id, { items: kit.items.filter((other) => other.productId !== item.productId) })}
                          aria-label="Remover do kit"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#7b8497] hover:bg-[#f2f4f6] cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[18px]">close</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Desconto do kit">
                  <div className="flex gap-2">
                    <select
                      value={kit.discountType}
                      onChange={(event) => setKit(kit.id, { discountType: event.target.value as ProductKit['discountType'] })}
                      className={`${inputCls} w-28`}
                    >
                      <option value="percentage">%</option>
                      <option value="fixed">R$</option>
                    </select>
                    <input type="number" min={0} step="0.01" value={kit.discountValue} onChange={(event) => setKit(kit.id, { discountValue: Number(event.target.value) || 0 })} className={inputCls} />
                  </div>
                </Field>
                {kit.items.length >= 2 && (
                  <div className="rounded-xl bg-[#f6f7fb] px-4 py-3 text-xs text-[#45464f]">
                    <p>Separados: <strong>{fmtBRL(full)}</strong></p>
                    <p>No kit: <strong className="text-[#061748]">{fmtBRL(Math.max(0, full - discount))}</strong> (economia de {fmtBRL(discount)})</p>
                  </div>
                )}
              </div>
              {unavailable.length > 0 && kit.items.length > 0 && (
                <p className="text-xs text-amber-700">Algum produto do kit está inativo: o kit só aparece na loja com todos os produtos ativos e com estoque.</p>
              )}
            </div>
          </Card>
        );
      })}
      <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} />
    </div>
  );
};
