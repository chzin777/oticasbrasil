import React, { useEffect, useMemo, useState } from 'react';
import { useToast } from '../../../components/ToastContext';
import { DEFAULT_SETTINGS, InstallmentRules, StoreSettings } from '../../../lib/storeSettings';
import { Card, Field, ghostBtn, inputCls, primaryBtn } from '../ui';
import { ConfirmDialog, Toggle } from '../controls';

interface SectionProps {
  settings: StoreSettings;
  saving: boolean;
  onSave: (next: StoreSettings, message?: string) => Promise<boolean>;
}

const SaveBar: React.FC<{ dirty: boolean; saving: boolean; onSave: () => void; onReset: () => void }> = ({ dirty, saving, onSave, onReset }) => (
  <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-[#edf0f5] pt-4">
    {dirty && <span className="mr-auto text-xs font-semibold text-[#b86627]">Alterações não salvas</span>}
    <button type="button" className={ghostBtn} disabled={!dirty || saving} onClick={onReset}>Descartar</button>
    <button type="button" className={primaryBtn} disabled={!dirty || saving} onClick={onSave}>
      {saving ? 'Salvando...' : 'Salvar alterações'}
    </button>
  </div>
);

const useDraft = <T,>(source: T) => {
  const [draft, setDraft] = useState(source);
  useEffect(() => setDraft(source), [source]);
  return { draft, setDraft, dirty: JSON.stringify(draft) !== JSON.stringify(source) };
};

export const StoreInfoSection: React.FC<SectionProps> = ({ settings, saving, onSave }) => {
  const toast = useToast();
  const { draft, setDraft, dirty } = useDraft(settings.store);
  const set = (key: keyof typeof draft) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setDraft({ ...draft, [key]: event.target.value });

  const save = () => {
    if (!draft.name.trim()) {
      toast.error('Informe o nome da loja', 'O nome é obrigatório.');
      return;
    }
    void onSave({ ...settings, store: draft }, 'Dados da loja salvos');
  };

  return (
    <Card title="Dados da loja" subtitle="Informações institucionais e de contato usadas pela loja.">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome da loja" required><input className={inputCls} value={draft.name} onChange={set('name')} maxLength={80} /></Field>
        <Field label="Razão social"><input className={inputCls} value={draft.legalName} onChange={set('legalName')} maxLength={120} /></Field>
        <Field label="CNPJ"><input className={inputCls} value={draft.cnpj} onChange={set('cnpj')} placeholder="00.000.000/0000-00" maxLength={20} /></Field>
        <Field label="E-mail de contato"><input type="email" className={inputCls} value={draft.email} onChange={set('email')} maxLength={160} /></Field>
        <Field label="Telefone"><input className={inputCls} value={draft.phone} onChange={set('phone')} placeholder="(00) 0000-0000" maxLength={30} /></Field>
        <Field label="WhatsApp"><input className={inputCls} value={draft.whatsapp} onChange={set('whatsapp')} placeholder="(00) 00000-0000" maxLength={30} /></Field>
        <Field label="Instagram"><input className={inputCls} value={draft.instagram} onChange={set('instagram')} placeholder="@oticasbrasil" maxLength={80} /></Field>
        <Field label="Endereço"><input className={inputCls} value={draft.address} onChange={set('address')} maxLength={240} /></Field>
        <Field label="Descrição da loja" hint="Resumo curto usado em buscadores e compartilhamentos." className="sm:col-span-2">
          <textarea className={`${inputCls} min-h-20 resize-none`} value={draft.description} onChange={set('description')} maxLength={300} />
        </Field>
      </div>
      <SaveBar dirty={dirty} saving={saving} onSave={save} onReset={() => setDraft(settings.store)} />
    </Card>
  );
};

/* Regras de parcelamento do cartão e do boleto */
const InstallmentRulesFields: React.FC<{
  rules: InstallmentRules;
  maxLimit: number;
  onChange: (rules: Partial<InstallmentRules>) => void;
  children?: React.ReactNode;
}> = ({ rules, maxLimit, onChange, children }) => (
  <div className="grid gap-3 pl-1 sm:grid-cols-2 lg:grid-cols-4">
    <Field label="Máximo de parcelas" hint={`De 1 a ${maxLimit}. Use 1 para só à vista.`}>
      <input
        type="number"
        min={1}
        max={maxLimit}
        className={inputCls}
        value={rules.maxInstallments}
        onChange={(e) => onChange({ maxInstallments: Number(e.target.value) })}
      />
    </Field>
    <Field label="Parcela mínima (R$)" hint="Nenhuma parcela fica abaixo disso (mín. R$ 5).">
      <input
        type="number"
        min={5}
        step={1}
        className={inputCls}
        value={rules.minInstallmentValue}
        onChange={(e) => onChange({ minInstallmentValue: Number(e.target.value) })}
      />
    </Field>
    <Field label="Parcelar a partir de (R$)" hint="Pedidos abaixo desse valor só à vista. Use 0 para sempre.">
      <input
        type="number"
        min={0}
        step={1}
        className={inputCls}
        value={rules.minOrderValue}
        onChange={(e) => onChange({ minOrderValue: Number(e.target.value) })}
      />
    </Field>
    {children}
  </div>
);

export const CheckoutSection: React.FC<SectionProps> = ({ settings, saving, onSave }) => {
  const toast = useToast();
  const source = useMemo(
    () => ({ payment: settings.payment, delivery: settings.delivery, policies: settings.policies, protection: settings.protection, referral: settings.referral ?? DEFAULT_SETTINGS.referral }),
    [settings.payment, settings.delivery, settings.policies, settings.protection, settings.referral],
  );
  const { draft, setDraft, dirty } = useDraft(source);
  const { payment, delivery, policies, protection, referral } = draft;

  const save = () => {
    if (!payment.pix.enabled && !payment.card.enabled && !payment.boleto.enabled) {
      toast.error('Nenhuma forma de pagamento ativa', 'Mantenha pelo menos uma forma de pagamento.');
      return;
    }
    if (!delivery.homeEnabled && !delivery.pickupEnabled) {
      toast.error('Nenhuma forma de entrega ativa', 'Mantenha pelo menos uma forma de entrega.');
      return;
    }
    void onSave({ ...settings, payment, delivery, policies, protection, referral }, 'Checkout atualizado');
  };

  return (
    <div className="space-y-5">
      <Card title="Formas de pagamento" subtitle="Escolha o que o cliente pode usar no checkout.">
        <div className="space-y-3">
          <Toggle
            label="Pix"
            description="Pagamento instantâneo, com desconto opcional."
            checked={payment.pix.enabled}
            onChange={(enabled) => setDraft({ ...draft, payment: { ...payment, pix: { ...payment.pix, enabled } } })}
          />
          {payment.pix.enabled && (
            <div className="max-w-xs pl-1">
              <Field label="Desconto no Pix (%)" hint="Use 0 para não conceder desconto.">
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={0.5}
                  className={inputCls}
                  value={payment.pix.discountPercent}
                  onChange={(e) => setDraft({ ...draft, payment: { ...payment, pix: { ...payment.pix, discountPercent: Number(e.target.value) } } })}
                />
              </Field>
            </div>
          )}
          <Toggle
            label="Cartão de crédito"
            description="Pagamento à vista ou parcelado, na página segura do Asaas."
            checked={payment.card.enabled}
            onChange={(enabled) => setDraft({ ...draft, payment: { ...payment, card: { ...payment.card, enabled } } })}
          />
          {payment.card.enabled && (
            <InstallmentRulesFields
              maxLimit={21}
              rules={payment.card}
              onChange={(rules) => setDraft({ ...draft, payment: { ...payment, card: { ...payment.card, ...rules } } })}
            />
          )}
          <Toggle
            label="Boleto"
            description="Pagamento por boleto bancário. Parcelado vira um carnê de boletos mensais."
            checked={payment.boleto.enabled}
            onChange={(enabled) => setDraft({ ...draft, payment: { ...payment, boleto: { ...payment.boleto, enabled } } })}
          />
          {payment.boleto.enabled && (
            <InstallmentRulesFields
              maxLimit={12}
              rules={payment.boleto}
              onChange={(rules) => setDraft({ ...draft, payment: { ...payment, boleto: { ...payment.boleto, ...rules } } })}
            >
              <Field label="Vencimento do boleto (dias)" hint="Dias após o pedido para vencer o 1º boleto (1 a 30).">
                <input
                  type="number"
                  min={1}
                  max={30}
                  className={inputCls}
                  value={payment.boleto.dueDays}
                  onChange={(e) => setDraft({ ...draft, payment: { ...payment, boleto: { ...payment.boleto, dueDays: Number(e.target.value) } } })}
                />
              </Field>
            </InstallmentRulesFields>
          )}
        </div>
      </Card>
      <Card title="Trocas" subtitle="Aparece perto do botão de compra. A garantia é configurada em cada produto.">
        <div className="space-y-3">
          <div className="max-w-xs">
            <Field label="Prazo de troca (dias)" hint="Use 0 para não exibir.">
              <input
                type="number"
                min={0}
                max={90}
                className={inputCls}
                value={policies.exchangeDays}
                onChange={(e) => setDraft({ ...draft, policies: { ...policies, exchangeDays: Number(e.target.value) } })}
              />
            </Field>
          </div>
          {policies.exchangeDays > 0 && (
            <Toggle
              label="Troca grátis"
              description={`Exibe "Troca grátis em ${policies.exchangeDays} dias"; desligado exibe "Troca em ${policies.exchangeDays} dias".`}
              checked={policies.exchangeFree}
              onChange={(exchangeFree) => setDraft({ ...draft, policies: { ...policies, exchangeFree } })}
            />
          )}
        </div>
      </Card>
      <Card title="Proteção contra quebra" subtitle="Opcional no checkout: o cliente paga um valor a mais e a loja conserta ou troca o óculos se quebrar.">
        <div className="space-y-3">
          <Toggle
            label="Oferecer proteção contra quebra"
            description="Aparece no resumo do pedido como uma opção para marcar. Fica registrada no pedido, com o prazo."
            checked={protection.enabled}
            onChange={(enabled) => setDraft({ ...draft, protection: { ...protection, enabled } })}
          />
          {protection.enabled && (
            <div className="space-y-4 pl-1">
              <div className="grid max-w-md gap-4 sm:grid-cols-2">
                <Field label="Preço (% dos produtos)" hint="Ex.: 10% de um óculos de R$ 500 = R$ 50.">
                  <input
                    type="number"
                    min={1}
                    max={50}
                    step={0.5}
                    className={inputCls}
                    value={protection.percent}
                    onChange={(e) => setDraft({ ...draft, protection: { ...protection, percent: Number(e.target.value) } })}
                  />
                </Field>
                <Field label="Validade (meses)" hint="De 1 a 36 meses após a compra.">
                  <input
                    type="number"
                    min={1}
                    max={36}
                    className={inputCls}
                    value={protection.months}
                    onChange={(e) => setDraft({ ...draft, protection: { ...protection, months: Math.round(Number(e.target.value) || 0) } })}
                  />
                </Field>
              </div>
              <Field label="O que a proteção cobre" hint="Aparece para o cliente no checkout e fica no comprovante.">
                <textarea
                  rows={3}
                  maxLength={400}
                  className={inputCls}
                  value={protection.description}
                  onChange={(e) => setDraft({ ...draft, protection: { ...protection, description: e.target.value } })}
                />
              </Field>
            </div>
          )}
        </div>
      </Card>
      <Card title="Indique e ganhe" subtitle="Cada cliente tem um código para indicar amigos. O amigo ganha desconto na primeira compra e quem indicou ganha um cupom de crédito quando o pagamento do amigo é confirmado.">
        <div className="space-y-3">
          <Toggle
            label="Ativar o Indique e ganhe"
            description="Mostra o programa no site (página Indique e ganhe e Minha conta) e libera os códigos de indicação no checkout."
            checked={referral.enabled}
            onChange={(enabled) => setDraft({ ...draft, referral: { ...referral, enabled } })}
          />
          {referral.enabled && (
            <div className="grid max-w-2xl gap-4 pl-1 sm:grid-cols-2">
              <Field label="Desconto do amigo (%)" hint="Vale só na primeira compra de quem usa o código.">
                <input type="number" min={1} max={50} step={0.5} className={inputCls} value={referral.friendPercent}
                  onChange={(e) => setDraft({ ...draft, referral: { ...referral, friendPercent: Number(e.target.value) } })} />
              </Field>
              <Field label="Crédito de quem indicou (R$)" hint="Cupom de uso único, só para a conta de quem indicou.">
                <input type="number" min={1} step={1} className={inputCls} value={referral.rewardAmount}
                  onChange={(e) => setDraft({ ...draft, referral: { ...referral, rewardAmount: Number(e.target.value) } })} />
              </Field>
              <Field label="Compra mínima para usar o crédito (R$)" hint="0 = sem mínimo.">
                <input type="number" min={0} step={1} className={inputCls} value={referral.rewardMinSubtotal}
                  onChange={(e) => setDraft({ ...draft, referral: { ...referral, rewardMinSubtotal: Number(e.target.value) } })} />
              </Field>
              <Field label="Validade do crédito (dias)" hint="De 7 a 365 dias depois de liberado.">
                <input type="number" min={7} max={365} className={inputCls} value={referral.rewardValidDays}
                  onChange={(e) => setDraft({ ...draft, referral: { ...referral, rewardValidDays: Math.round(Number(e.target.value) || 0) } })} />
              </Field>
            </div>
          )}
        </div>
      </Card>
      <Card title="Formas de entrega" subtitle="Defina como o cliente recebe o pedido.">
        <div className="space-y-3">
          <Toggle
            label="Entrega pelos Correios"
            description="Envio para o endereço do cliente."
            checked={delivery.homeEnabled}
            onChange={(homeEnabled) => setDraft({ ...draft, delivery: { ...delivery, homeEnabled } })}
          />
          <Toggle
            label="Retirada na loja"
            description="O cliente retira o pedido em uma unidade."
            checked={delivery.pickupEnabled}
            onChange={(pickupEnabled) => setDraft({ ...draft, delivery: { ...delivery, pickupEnabled } })}
          />
        </div>
        {delivery.homeEnabled && (
          <div className="mt-5 space-y-4 border-t border-[#edf0f5] pt-5">
            <div>
              <p className="text-sm font-semibold text-[#24324b]">Frete dos Correios</p>
              <p className="mt-0.5 text-xs text-[#7b8497]">Preço e prazo calculados na hora pela API do contrato. Sem CEP de origem, o frete não é cobrado.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="CEP de origem" hint="De onde os pedidos saem.">
                <input
                  value={delivery.originCep.replace(/^(\d{5})(\d)/, '$1-$2')}
                  onChange={(event) => setDraft({ ...draft, delivery: { ...delivery, originCep: event.target.value.replace(/\D/g, '').slice(0, 8) } })}
                  placeholder="00000-000"
                  inputMode="numeric"
                  className={inputCls}
                />
              </Field>
              <Field label="Dias para postar" hint="Somados ao prazo dos Correios.">
                <input type="number" min={0} max={30} value={delivery.handlingDays} onChange={(event) => setDraft({ ...draft, delivery: { ...delivery, handlingDays: Math.max(0, Math.round(Number(event.target.value) || 0)) } })} className={inputCls} />
              </Field>
              <Field label="Peso por óculos (g)" hint="Óculos + estojo + caixa.">
                <input type="number" min={10} value={delivery.packageWeight} onChange={(event) => setDraft({ ...draft, delivery: { ...delivery, packageWeight: Math.max(10, Math.round(Number(event.target.value) || 0)) } })} className={inputCls} />
              </Field>
              <Field label="Comprimento da caixa (cm)" hint="Mínimo 15.">
                <input type="number" min={15} value={delivery.packageLength} onChange={(event) => setDraft({ ...draft, delivery: { ...delivery, packageLength: Math.round(Number(event.target.value) || 0) } })} className={inputCls} />
              </Field>
              <Field label="Largura da caixa (cm)" hint="Mínimo 10.">
                <input type="number" min={10} value={delivery.packageWidth} onChange={(event) => setDraft({ ...draft, delivery: { ...delivery, packageWidth: Math.round(Number(event.target.value) || 0) } })} className={inputCls} />
              </Field>
              <Field label="Altura da caixa (cm)" hint="Cresce a cada 2 óculos.">
                <input type="number" min={1} value={delivery.packageHeight} onChange={(event) => setDraft({ ...draft, delivery: { ...delivery, packageHeight: Math.round(Number(event.target.value) || 0) } })} className={inputCls} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {([
                ['pac', 'PAC', 'Mais barato.'],
                ['sedex', 'SEDEX', 'Mais rápido.'],
                ['sedex12', 'SEDEX 12', 'Entrega até 12h (só onde os Correios atendem).'],
                ['sedex10', 'SEDEX 10', 'Entrega até 10h (só onde os Correios atendem).'],
              ] as const).map(([key, label, description]) => (
                <Toggle
                  key={key}
                  label={label}
                  description={description}
                  checked={delivery.services[key]}
                  onChange={(checked) => setDraft({ ...draft, delivery: { ...delivery, services: { ...delivery.services, [key]: checked } } })}
                />
              ))}
            </div>
          </div>
        )}
        <SaveBar
          dirty={dirty}
          saving={saving}
          onSave={save}
          onReset={() => setDraft(source)}
        />
      </Card>
    </div>
  );
};

export const MaintenanceSection: React.FC<SectionProps> = ({ settings, saving, onSave }) => {
  const toast = useToast();
  const [message, setMessage] = useState(settings.maintenance.message);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => setMessage(settings.maintenance.message), [settings.maintenance.message]);
  const { enabled } = settings.maintenance;

  const apply = async (nextEnabled: boolean) => {
    if (!message.trim()) {
      toast.error('Informe a mensagem de manutenção', 'Ela é exibida aos visitantes.');
      return;
    }
    const ok = await onSave(
      { ...settings, maintenance: { enabled: nextEnabled, message: message.trim() } },
      nextEnabled ? 'Modo manutenção ativado' : 'Loja reaberta',
    );
    if (ok) setConfirming(false);
  };

  return (
    <Card title="Modo manutenção" subtitle="Tire a loja do ar temporariamente. O painel continua acessível.">
      <div className={`mb-4 flex items-center gap-3 rounded-xl border px-4 py-3 ${enabled ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
        <span className="material-symbols-outlined text-[22px]">{enabled ? 'construction' : 'storefront'}</span>
        <div>
          <p className="text-sm font-bold">{enabled ? 'Loja em manutenção' : 'Loja no ar'}</p>
          <p className="text-xs opacity-80">{enabled ? 'Visitantes veem a mensagem abaixo e não conseguem comprar.' : 'Clientes podem navegar e comprar normalmente.'}</p>
        </div>
      </div>
      <Field label="Mensagem para os visitantes">
        <textarea className={`${inputCls} min-h-20 resize-none`} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={240} />
      </Field>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {enabled && (
          <button type="button" className={ghostBtn} disabled={saving || message.trim() === settings.maintenance.message} onClick={() => void apply(true)}>
            Salvar mensagem
          </button>
        )}
        <button
          type="button"
          disabled={saving}
          className={enabled ? primaryBtn : 'inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#b86627] px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-[#9a5420] hover:cursor-pointer disabled:opacity-50'}
          onClick={() => (enabled ? void apply(false) : setConfirming(true))}
        >
          {enabled ? 'Reabrir a loja' : 'Ativar manutenção'}
        </button>
      </div>
      {confirming && (
        <ConfirmDialog
          title="Ativar manutenção?"
          heading="A loja ficará indisponível"
          message="Visitantes não poderão navegar nem finalizar compras até você reabrir a loja."
          subjectLabel="Mensagem exibida"
          subject={message.trim() || 'Sem mensagem'}
          confirmLabel="Ativar manutenção"
          cancelLabel="Manter loja no ar"
          icon="construction"
          danger={false}
          busy={saving}
          onConfirm={() => void apply(true)}
          onClose={() => setConfirming(false)}
        />
      )}
    </Card>
  );
};

export const SeasonalSection: React.FC<SectionProps> = ({ settings, saving, onSave }) => {
  const { draft, setDraft, dirty } = useDraft(settings.seasonal);

  return (
    <Card title="Tema de Natal" subtitle="Ative ou esconda os detalhes natalinos da loja sem alterar o restante do site.">
      <Toggle
        label="Exibir decoração natalina"
        description="Mostra neve, enfeites parallax e a surpresa de Natal nas páginas da loja."
        checked={draft.christmasEnabled}
        onChange={(christmasEnabled) => setDraft({ ...draft, christmasEnabled })}
      />
      <Field
        label="Cupom da surpresa de Natal"
        hint="Código revelado na estrela escondida da barra de anúncio. Cadastre-o em Marketing > Cupons com o desconto desejado; sem cupom ativo, a estrela não aparece."
        className="mt-4"
      >
        <input
          className={inputCls}
          value={draft.christmasCouponCode}
          maxLength={40}
          placeholder="BRILHONATAL"
          onChange={(event) => setDraft({ ...draft, christmasCouponCode: event.target.value.toUpperCase().replace(/\s+/g, '') })}
        />
      </Field>
      <SaveBar
        dirty={dirty}
        saving={saving}
        onSave={() => void onSave({ ...settings, seasonal: draft }, 'Tema de Natal atualizado')}
        onReset={() => setDraft(settings.seasonal)}
      />
    </Card>
  );
};

export const FaqSection: React.FC<SectionProps> = ({ settings, saving, onSave }) => {
  const toast = useToast();
  const { draft, setDraft, dirty } = useDraft(settings.faq);
  const setItem = (index: number, patch: Partial<{ question: string; answer: string }>) =>
    setDraft({ ...draft, items: draft.items.map((item, i) => (i === index ? { ...item, ...patch } : item)) });
  const move = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= draft.items.length) return;
    const items = [...draft.items];
    [items[index], items[target]] = [items[target], items[index]];
    setDraft({ ...draft, items });
  };

  const save = () => {
    const items = draft.items.map((item) => ({ question: item.question.trim(), answer: item.answer.trim() }));
    if (items.some((item) => !item.question || !item.answer)) {
      toast.error('Preencha pergunta e resposta', 'Remova as dúvidas que ficarem em branco.');
      return;
    }
    void onSave({ ...settings, faq: { ...draft, items } }, 'Dúvidas atualizadas');
  };

  return (
    <Card title="Dúvidas na página do produto" subtitle="Perguntas frequentes exibidas em todos os produtos, como frete e devoluções.">
      <Toggle
        label="Exibir a seção Dúvidas"
        description="Aparece na página de cada produto, logo abaixo das perguntas dos clientes."
        checked={draft.enabled}
        onChange={(enabled) => setDraft({ ...draft, enabled })}
      />
      <div className="mt-4 space-y-3">
        {draft.items.map((item, index) => (
          <div key={index} className="rounded-xl border border-[#e1e5ec] bg-[#fafbfd] p-3 sm:p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#596276]">Dúvida {index + 1}</span>
              <div className="flex items-center gap-1">
                <button type="button" title="Subir" className="rounded-md p-1 text-[#68748a] hover:bg-white hover:cursor-pointer disabled:opacity-30" disabled={index === 0} onClick={() => move(index, -1)}>
                  <span className="material-symbols-outlined text-[18px]">arrow_upward</span>
                </button>
                <button type="button" title="Descer" className="rounded-md p-1 text-[#68748a] hover:bg-white hover:cursor-pointer disabled:opacity-30" disabled={index === draft.items.length - 1} onClick={() => move(index, 1)}>
                  <span className="material-symbols-outlined text-[18px]">arrow_downward</span>
                </button>
                <button type="button" title="Remover" className="rounded-md p-1 text-red-600 hover:bg-white hover:cursor-pointer" onClick={() => setDraft({ ...draft, items: draft.items.filter((_, i) => i !== index) })}>
                  <span className="material-symbols-outlined text-[18px]">delete</span>
                </button>
              </div>
            </div>
            <Field label="Pergunta">
              <input className={inputCls} maxLength={200} value={item.question} onChange={(e) => setItem(index, { question: e.target.value })} />
            </Field>
            <Field label="Resposta" className="mt-3">
              <textarea className={`${inputCls} min-h-28`} maxLength={3000} value={item.answer} onChange={(e) => setItem(index, { answer: e.target.value })} />
            </Field>
          </div>
        ))}
        {draft.items.length < 20 && (
          <button type="button" className={ghostBtn} onClick={() => setDraft({ ...draft, items: [...draft.items, { question: '', answer: '' }] })}>
            <span className="material-symbols-outlined text-[18px]">add</span>
            Adicionar dúvida
          </button>
        )}
      </div>
      <SaveBar dirty={dirty} saving={saving} onSave={save} onReset={() => setDraft(settings.faq)} />
    </Card>
  );
};
