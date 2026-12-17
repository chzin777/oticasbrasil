import React, { useEffect, useMemo, useState } from 'react';
import { useToast } from '../../components/ToastContext';
import { adminRequest, errorMessage } from '../../lib/adminApi';
import { emptyScope, matchesScope } from '../../lib/promotions';
import { fillShareText, friendText, referralRuleFor, rewardText } from '../../lib/referral';
import { useCatalogProducts } from '../../lib/siteStore';
import type { ReferralRule, ReferralSettings, ReferralValues, StoreSettings } from '../../lib/storeSettings';
import { ConfirmDialog, Toggle } from './controls';
import { describeScope, IconAction, Loading, newId, PageHeader, Panel, SaveBar, ScopeEditor, Segmented, Switch } from './PromotionsTab';
import { Field, fmtBRL, ghostBtn, inputCls, Modal, primaryBtn } from './ui';

/* Marketing: Indique e ganhe. Valores gerais, valores próprios por produto, marca ou categoria, regras e textos. */

interface ReportItem {
  orderId: string;
  status: 'awaiting_payment' | 'paid' | 'released' | 'used' | 'expired' | 'canceled';
  createdAt: string;
  total: number;
  discount: number;
  products: string[];
  referrer: { name: string };
  referred: { name: string };
  reward: { amount: number; code: string | null };
}
interface Report {
  totals: { orders: number; sold: number; discounts: number; credits: number };
  items: ReportItem[];
}

const STATUS: Record<ReportItem['status'], { label: string; cls: string }> = {
  awaiting_payment: { label: 'Aguardando pagamento', cls: 'bg-amber-50 text-amber-800' },
  paid: { label: 'Pago, crédito a liberar', cls: 'bg-sky-50 text-sky-800' },
  released: { label: 'Crédito liberado', cls: 'bg-emerald-50 text-emerald-700' },
  used: { label: 'Crédito usado', cls: 'bg-[#eef1fb] text-[#24324b]' },
  expired: { label: 'Crédito vencido', cls: 'bg-[#f1f3f8] text-[#7b8495]' },
  canceled: { label: 'Cancelada', cls: 'bg-red-50 text-red-700' },
};

const blankRule = (): ReferralRule => ({
  id: newId(), name: '', active: true, scope: emptyScope(), friendType: 'percentage', friendValue: 10, rewardType: 'fixed', rewardValue: 30,
});

const summaryOf = (values: ReferralValues) => {
  const friend = friendText(values);
  const reward = rewardText(values);
  if (!friend && !reward) return 'Não participa do Indique e ganhe';
  return `Amigo: ${friend || 'sem desconto'} · Quem indica: ${reward || 'sem crédito'}`;
};

const NumberField: React.FC<{ label: string; hint?: string; value: number; min?: number; max?: number; step?: number; onChange: (value: number) => void }> = ({ label, hint, value, min = 0, max, step = 1, onChange }) => (
  <Field label={label} hint={hint}>
    <input type="number" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value) || 0)} className={inputCls} />
  </Field>
);

/* Quanto ganha cada lado (o mesmo formulário para os valores gerais e para cada regra) */
const ValuesEditor: React.FC<{ value: ReferralValues; onChange: (patch: Partial<ReferralValues>) => void }> = ({ value, onChange }) => {
  const sides = [
    {
      title: 'O amigo ganha', hint: 'Desconto na compra feita pelo link.', type: value.friendType, amount: value.friendValue,
      setType: (friendType: ReferralValues['friendType']) => onChange({ friendType }), setAmount: (friendValue: number) => onChange({ friendValue }),
    },
    {
      title: 'Quem indicou ganha', hint: 'Cupom de crédito para usar na loja.', type: value.rewardType, amount: value.rewardValue,
      setType: (rewardType: ReferralValues['rewardType']) => onChange({ rewardType }), setAmount: (rewardValue: number) => onChange({ rewardValue }),
    },
  ];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {sides.map((side) => (
        <div key={side.title} className="rounded-xl border border-[#eef0f4] bg-[#fafbfd] p-4">
          <p className="text-sm font-bold text-[#0b1736]">{side.title}</p>
          <p className="mt-0.5 text-xs text-[#7b8495]">{side.hint}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Segmented value={side.type} onChange={(type) => side.setType(type as ReferralValues['friendType'])} options={[{ value: 'percentage', label: '%' }, { value: 'fixed', label: 'R$' }]} />
            <input
              type="number"
              min={0}
              max={side.type === 'percentage' ? 50 : 10000}
              step={side.type === 'percentage' ? 0.5 : 1}
              value={side.amount}
              onChange={(event) => side.setAmount(Number(event.target.value) || 0)}
              aria-label={side.title}
              className={`${inputCls} !w-28 text-base font-bold`}
            />
          </div>
          <p className="mt-2 text-[11px] text-[#7b8495]">{side.type === 'percentage' ? 'Sobre o valor do produto, até 50%.' : 'Uma vez por pedido.'} 0 = não ganha.</p>
        </div>
      ))}
    </div>
  );
};

export const ReferralTab: React.FC = () => {
  const toast = useToast();
  const { products } = useCatalogProducts({ includeInactive: true });
  const byId = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const [value, setValue] = useState<ReferralSettings | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<ReferralRule | null>(null);
  const [removing, setRemoving] = useState<ReferralRule | null>(null);

  useEffect(() => {
    let active = true;
    adminRequest<{ referral: ReferralSettings; report: Report }>('/api/admin/referral')
      .then((result) => {
        if (!active) return;
        setValue(result.referral);
        setReport(result.report);
      })
      .catch((error: unknown) => toast.error('Não foi possível carregar', errorMessage(error)));
    return () => { active = false; };
  }, [toast]);

  const sample = useMemo(() => products.find((product) => product.active === true), [products]);
  const matched = useMemo(
    () => (editing ? products.filter((product) => product.active === true && matchesScope(product, editing.scope, false)).length : 0),
    [products, editing],
  );

  if (!value) return <Loading />;

  const set = (patch: Partial<ReferralSettings>) => {
    setValue({ ...value, ...patch });
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const { settings } = await adminRequest<{ settings: StoreSettings }>('/api/admin/referral', { method: 'PUT', body: value });
      setValue(settings.referral);
      setDirty(false);
      toast.success('Salvo', settings.referral.enabled ? 'Os novos valores já valem para as próximas compras.' : 'Os valores ficam guardados até você ligar o programa.');
    } catch (error) {
      toast.error('Não foi possível salvar', errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const applyRule = (rule: ReferralRule) => {
    const named = { ...rule, name: rule.name.trim() || describeScope(rule.scope, byId) };
    const exists = value.rules.some((item) => item.id === rule.id);
    set({ rules: exists ? value.rules.map((item) => (item.id === rule.id ? named : item)) : [...value.rules, named] });
    setEditing(null);
  };

  const editingEmpty = !!editing && !describeScope(editing.scope, byId);
  const sampleValues = sample ? referralRuleFor(value, sample) : value;
  const previewLink = 'oticasbrasil.com.br/produto/...?indicacao=MARIA7K2Q';

  return (
    <div className="flex w-full flex-col gap-5">
      <PageHeader title="Indique e ganhe" subtitle="O cliente compartilha o link da loja ou de um produto com o código dele. O amigo compra com desconto e quem indicou ganha um crédito para usar na loja." />

      <section className={`rounded-2xl border p-6 ${value.enabled ? 'border-[#c9d3f5] bg-[#f5f7fe]' : 'border-[#e9edf3] bg-white'}`}>
        <div className="flex flex-wrap items-center gap-5">
          <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${value.enabled ? 'bg-[#4156b8] text-white' : 'bg-[#f1f3f8] text-[#a3abbd]'}`}>
            <span className="material-symbols-outlined text-[30px]">card_giftcard</span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[#0b1736]">{value.enabled ? 'Programa ligado' : 'Programa desligado'}</p>
            <p className="mt-1 text-sm leading-relaxed text-[#4a5671]">
              {value.enabled ? summaryOf(value) : 'Nada aparece para o cliente. Você pode montar tudo agora e ligar depois.'}
            </p>
          </div>
          <Switch checked={value.enabled} onChange={(enabled) => set({ enabled })} label="Indique e ganhe ligado" />
        </div>
      </section>

      <Panel title="Valores para todos os produtos" subtitle="Valem para tudo o que não tiver um valor próprio na lista abaixo" icon="payments">
        <ValuesEditor value={value} onChange={set} />
      </Panel>

      <Panel
        title="Valores por produto, marca ou categoria"
        subtitle="O valor do produto vale mais que o da marca, e o da marca vale mais que o da categoria"
        icon="tune"
        action={(
          <button type="button" onClick={() => setEditing(blankRule())} className={primaryBtn}>
            <span className="material-symbols-outlined text-[18px]">add</span>
            Novo valor
          </button>
        )}
      >
        {value.rules.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#cfd6e2] px-4 py-8 text-center text-sm text-[#7b8495]">Nenhum valor próprio. Todos os produtos usam os valores gerais.</p>
        ) : (
          <ul className="divide-y divide-[#eef0f4]">
            {value.rules.map((rule) => (
              <li key={rule.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className={`min-w-0 flex-1 basis-60 ${rule.active ? '' : 'opacity-50'}`}>
                  <p className="truncate text-sm font-bold text-[#0b1736]">{rule.name}</p>
                  <p className="text-xs text-[#4a5671]">{summaryOf(rule)}</p>
                  <p className="truncate text-xs text-[#7b8495]">{describeScope(rule.scope, byId)}</p>
                </div>
                <div className="flex items-center gap-1">
                  <Switch checked={rule.active} onChange={(active) => set({ rules: value.rules.map((item) => (item.id === rule.id ? { ...item, active } : item)) })} label={`${rule.name} ativo`} />
                  <IconAction icon="edit" label="Editar" onClick={() => setEditing(rule)} />
                  <IconAction icon="delete" label="Excluir" danger onClick={() => setRemoving(rule)} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Panel title="Regras da compra do amigo" icon="rule">
          <div className="space-y-4">
            <Toggle checked={value.firstPurchaseOnly} onChange={(firstPurchaseOnly) => set({ firstPurchaseOnly })} label="Só na primeira compra" description="Desligado, o mesmo amigo pode comprar com o código mais de uma vez, e cada compra gera crédito." />
            <NumberField label="Compra mínima do amigo (R$)" hint="0 = qualquer valor." value={value.friendMinSubtotal} onChange={(friendMinSubtotal) => set({ friendMinSubtotal })} />
          </div>
        </Panel>
        <Panel title="Regras do crédito de quem indicou" icon="savings">
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberField label="Liberar depois de (dias)" hint="Contados do pagamento. Dá tempo de o amigo trocar ou devolver. 0 = na hora." max={60} value={value.rewardDelayDays} onChange={(rewardDelayDays) => set({ rewardDelayDays })} />
            <NumberField label="Validade do crédito (dias)" hint="De 7 a 365, depois de liberado." min={7} max={365} value={value.rewardValidDays} onChange={(rewardValidDays) => set({ rewardValidDays })} />
            <NumberField label="Compra mínima para usar (R$)" hint="0 = sem mínimo." value={value.rewardMinSubtotal} onChange={(rewardMinSubtotal) => set({ rewardMinSubtotal })} />
            <NumberField label="Créditos por cliente" hint="Quantas vezes a mesma pessoa pode ganhar. 0 = sem limite." max={1000} value={value.maxRewards} onChange={(maxRewards) => set({ maxRewards })} />
          </div>
        </Panel>
      </div>

      <Panel title="O que o cliente vê" subtitle="Use {produto}, {desconto} e {link}: a loja troca pelos dados certos" icon="share">
        <div className="space-y-4">
          <Toggle checked={value.showOnProduct} onChange={(showOnProduct) => set({ showOnProduct })} label="Mostrar o convite na página do produto" description="Aviso abaixo do preço com o que cada um ganha e o botão para indicar." />
          <div className="grid gap-4 lg:grid-cols-2">
            <Field label="Mensagem ao indicar a loja">
              <textarea rows={3} maxLength={400} value={value.shareText} onChange={(event) => set({ shareText: event.target.value })} className={inputCls} />
            </Field>
            <Field label="Mensagem ao indicar um produto">
              <textarea rows={3} maxLength={400} value={value.productShareText} onChange={(event) => set({ productShareText: event.target.value })} className={inputCls} />
            </Field>
          </div>
          {sample && friendText(sampleValues) && (
            <p className="rounded-xl bg-[#f6f7fb] px-4 py-3 text-sm leading-relaxed text-[#4a5671] break-words">
              <strong className="text-[#0b1736]">Como chega para o amigo:</strong> {fillShareText(value.productShareText, { product: sample.name, discount: friendText(sampleValues), link: previewLink })}
            </p>
          )}
        </div>
      </Panel>

      <Panel title="Indicações" subtitle="Compras feitas com código de indicação, as últimas 100" icon="group">
        {!report?.items.length ? (
          <p className="py-6 text-center text-sm text-[#7b8495]">Nenhuma compra com indicação até agora.</p>
        ) : (
          <>
            <dl className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                ['Compras', report.totals.orders.toLocaleString('pt-BR')],
                ['Vendido (pago)', fmtBRL(report.totals.sold)],
                ['Descontos dados', fmtBRL(report.totals.discounts)],
                ['Créditos liberados', fmtBRL(report.totals.credits)],
              ].map(([label, amount]) => (
                <div key={label} className="rounded-xl bg-[#f6f7fb] px-4 py-3">
                  <dt className="text-xs text-[#7b8495]">{label}</dt>
                  <dd className="mt-0.5 text-lg font-bold text-[#0b1736]">{amount}</dd>
                </div>
              ))}
            </dl>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#eef0f4] text-xs text-[#7b8495]">
                    <th className="py-2 pr-4 font-semibold">Data</th>
                    <th className="py-2 pr-4 font-semibold">Quem indicou</th>
                    <th className="py-2 pr-4 font-semibold">Quem comprou</th>
                    <th className="py-2 pr-4 text-right font-semibold">Compra</th>
                    <th className="py-2 pr-4 text-right font-semibold">Desconto</th>
                    <th className="py-2 pr-4 text-right font-semibold">Crédito</th>
                    <th className="py-2 font-semibold">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f3f8]">
                  {report.items.map((item) => (
                    <tr key={item.orderId}>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-[#4a5671]">{new Date(item.createdAt).toLocaleDateString('pt-BR')}</td>
                      <td className="py-2.5 pr-4 font-semibold text-[#0b1736]">{item.referrer.name}</td>
                      <td className="max-w-[260px] py-2.5 pr-4 text-[#0b1736]">
                        {item.referred.name}
                        <span className="block truncate text-xs text-[#7b8495]">{item.products.join(', ')}</span>
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right text-[#0b1736]">{fmtBRL(item.total)}</td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right text-[#4a5671]">{fmtBRL(item.discount)}</td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right font-semibold text-[#0b1736]">{fmtBRL(item.reward.amount)}</td>
                      <td className="py-2.5"><span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS[item.status].cls}`}>{STATUS[item.status].label}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Panel>

      <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} />

      {editing && (
        <Modal title={value.rules.some((item) => item.id === editing.id) ? 'Editar valor' : 'Novo valor'} onClose={() => setEditing(null)} wide>
          <div className="space-y-5">
            <Field label="Nome" hint="Só para você reconhecer na lista. Vazio: usa a marca, a categoria ou o produto escolhido.">
              <input value={editing.name} maxLength={80} placeholder="Ex.: Ray-Ban com crédito maior" onChange={(event) => setEditing({ ...editing, name: event.target.value })} className={inputCls} />
            </Field>
            <ValuesEditor value={editing} onChange={(patch) => setEditing({ ...editing, ...patch })} />
            <ScopeEditor scope={editing.scope} onChange={(scope) => setEditing({ ...editing, scope })} products={products} emptyHint="Escolha pelo menos uma categoria, marca ou produto." />
            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eef0f4] pt-4">
              <p className="text-sm text-[#4a5671]">{matched.toLocaleString('pt-BR')} {matched === 1 ? 'produto ativo' : 'produtos ativos'}</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => setEditing(null)} className={ghostBtn}>Cancelar</button>
                <button type="button" onClick={() => applyRule(editing)} disabled={editingEmpty} className={primaryBtn}>Colocar na lista</button>
              </div>
            </footer>
          </div>
        </Modal>
      )}

      {removing && (
        <ConfirmDialog
          title="Excluir valor"
          heading="Excluir este valor?"
          message="Os produtos voltam a usar os valores gerais depois que você salvar. Compras já feitas não mudam."
          subjectLabel="Valor"
          subject={removing.name}
          confirmLabel="Excluir"
          cancelLabel="Voltar"
          onClose={() => setRemoving(null)}
          onConfirm={() => { set({ rules: value.rules.filter((item) => item.id !== removing.id) }); setRemoving(null); }}
        />
      )}
    </div>
  );
};
