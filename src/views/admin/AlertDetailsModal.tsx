import React, { useCallback, useEffect, useState } from 'react';
import { CustomSelect } from '../../components/CustomSelect';
import { useToast } from '../../components/ToastContext';
import { AVAILABLE_COUPONS, Coupon } from '../../data/mockData';
import { adminRequest, errorMessage } from '../../lib/adminApi';
import { getAdminUser, saveCoupon, useCatalogProducts, useSiteData, waitForPendingAdminSaves } from '../../lib/siteStore';
import { useStoreSettings } from '../../lib/storeSettings';
import { CustomerSheet } from './CustomersTab';
import { COUPON_PAYMENTS } from './OtherTabs';
import { ProductForm } from './ProductsTab';
import { Field, fmtBRL, ghostBtn, inputCls, Modal, primaryBtn, STORAGE_FULL_MSG } from './ui';

/* Atendimento de quem pediu aviso: quem é a pessoa, o produto, cupom sob medida e envio do aviso, tudo no mesmo lugar */

const CRM_URL = 'https://crm.oticasbrasil.com.br';

export interface ProductAlert {
  id: string;
  kind: 'price' | 'stock';
  name: string;
  email: string;
  phone: string;
  hasAccount: boolean;
  customerId: string | null;
  contactedAt: string | null;
  bought: boolean;
  crmSearch: string;
  productId: string;
  productName: string;
  productImage: string;
  productActive: boolean;
  basePrice: number | null;
  currentPrice: number | null;
  notifiedPrice: number | null;
  createdAt: string;
  notifiedAt: string | null;
}

interface CrmProfile {
  matchedBy: 'cpf' | 'account' | 'email' | 'phone';
  /* E-mail ou telefone usado por mais de uma pessoa no CRM */
  ambiguous: boolean;
  contact: { name: string; city: string | null; state: string | null; store: string | null; birthDate: string | null; tier: string; segment: string | null; marketingOptOut: boolean; emailOptOut: boolean } | null;
  purchases: number;
  totalSpent: number;
  lastPurchase: string | null;
  credit: { status: 'late' | 'ok' | 'none' | 'ambiguous' | 'unknown' | 'unavailable'; lateInstallments: number; daysLate: number; openInstallments: number };
  onTimePercent: number | null;
  conversationId: string | null;
}

interface AlertProfile {
  site: { orders: number; total: number; lastAt: string | null };
  crm: { available: boolean; profile: CrmProfile | null };
  messages: { id: string; message: string; couponCode: string | null; price: number | null; actor: string; at: string }[];
}

export const dateTime = (value: string) => new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
export const localPhone = (value: string) => value.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
export const displayPhone = (value: string) => localPhone(value).replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');
const brDate = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
const inDays = (days: number) => new Date(Date.now() - 3 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
const plural = (count: number, one: string, many: string) => `${count.toLocaleString('pt-BR')} ${count === 1 ? one : many}`;

type Tone = 'good' | 'bad' | 'info' | 'neutral';
const TONES: Record<Tone, string> = {
  good: 'bg-emerald-50 text-emerald-800',
  bad: 'bg-red-50 text-red-800',
  info: 'bg-[#eef1fc] text-[#34469a]',
  neutral: 'bg-[#f1f3f7] text-[#47536a]',
};
const Fact: React.FC<{ icon: string; tone: Tone; title: string; detail: string }> = ({ icon, tone, title, detail }) => (
  <li className="flex items-start gap-3">
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${TONES[tone]}`}>
      <span className="material-symbols-outlined text-[19px]">{icon}</span>
    </span>
    <div className="min-w-0">
      <p className="text-sm font-bold text-[#142344]">{title}</p>
      <p className="text-xs leading-relaxed text-[#5b6478]">{detail}</p>
    </div>
  </li>
);

const creditFact = (profile: AlertProfile): { tone: Tone; icon: string; title: string; detail: string } => {
  if (!profile.crm.available) return { tone: 'neutral', icon: 'payments', title: 'Crediário não consultado', detail: 'O CRM não respondeu agora. Feche e abra de novo para tentar.' };
  const credit = profile.crm.profile?.credit;
  switch (credit?.status) {
    case 'late':
      return { tone: 'bad', icon: 'warning', title: 'Inadimplente', detail: `${plural(credit.lateInstallments, 'parcela vencida', 'parcelas vencidas')}, a mais antiga há ${plural(credit.daysLate, 'dia', 'dias')}.` };
    case 'ok':
      return {
        tone: 'good', icon: 'verified', title: 'Adimplente',
        detail: `${credit.openInstallments ? `${plural(credit.openInstallments, 'parcela a vencer', 'parcelas a vencer')}, nada atrasado` : 'Crediário todo pago'}.${profile.crm.profile?.onTimePercent != null ? ` Pagou ${profile.crm.profile.onTimePercent}% em dia.` : ''}`,
      };
    case 'none':
      return { tone: 'neutral', icon: 'payments', title: 'Nunca usou o crediário', detail: 'Não há parcelas no VMSet para este CPF.' };
    case 'ambiguous':
      return { tone: 'neutral', icon: 'payments', title: 'Crediário não confirmado', detail: 'Este contato aparece em mais de um CPF no CRM.' };
    case 'unavailable':
      return { tone: 'neutral', icon: 'payments', title: 'Crediário não consultado', detail: 'O VMSet não respondeu agora. Feche e abra de novo para tentar.' };
    default:
      return { tone: 'neutral', icon: 'payments', title: 'Crediário não encontrado', detail: 'Falta o CPF desta pessoa para consultar.' };
  }
};

const purchaseFact = (profile: AlertProfile): { tone: Tone; icon: string; title: string; detail: string } => {
  const { site, crm } = profile;
  const stores = crm.profile;
  const online = site.orders ? `${plural(site.orders, 'pedido pago', 'pedidos pagos')} no site (${fmtBRL(site.total)}).` : 'Nenhum pedido pago no site.';
  if (stores?.purchases) {
    return { tone: 'good', icon: 'loyalty', title: 'Cliente recorrente', detail: `${plural(stores.purchases, 'compra', 'compras')} no VMSet (${fmtBRL(stores.totalSpent)})${stores.lastPurchase ? `, a última em ${brDate(stores.lastPurchase)}` : ''}. ${online}` };
  }
  if (site.orders) return { tone: 'good', icon: 'loyalty', title: site.orders > 1 ? 'Cliente recorrente' : 'Já comprou uma vez', detail: online };
  if (!crm.available || stores?.ambiguous) return { tone: 'neutral', icon: 'loyalty', title: 'Histórico incompleto', detail: `${online} Não foi possível confirmar as compras nas lojas.` };
  return { tone: 'info', icon: 'stars', title: 'Seria a primeira compra', detail: 'Nenhuma compra encontrada no site nem nas lojas.' };
};

/* Dica curta de como abordar, a partir do que se sabe da pessoa */
const adviceFor = (profile: AlertProfile) => {
  const late = profile.crm.profile?.credit.status === 'late';
  const buyer = Boolean(profile.site.orders || profile.crm.profile?.purchases);
  if (late) return 'Há parcela vencida: um cupom só para Pix ou cartão traz a venda sem aumentar a dívida.';
  if (!profile.crm.available || profile.crm.profile?.ambiguous) return '';
  if (!buyer) return 'Um cupom de primeira compra com validade curta costuma ajudar a decidir.';
  return 'Já conhece a loja: agradeça a preferência e ofereça uma condição só para ela.';
};

const newCode = (name: string) => `${name.normalize('NFD').replace(/[^a-zA-Z]/g, '').slice(0, 10).toUpperCase() || 'VOCE'}-${Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, 'X')}`;

const NEW = '__new';
type PaymentMethod = Coupon['paymentMethod'];

export const AlertDetailsModal: React.FC<{ alert: ProductAlert; onClose: () => void; onChanged: () => Promise<void> }> = ({ alert, onClose, onChanged }) => {
  useSiteData();
  const toast = useToast();
  const { payment } = useStoreSettings();
  const { products, loading: catalogLoading } = useCatalogProducts({ includeInactive: true });
  const product = products.find((item) => item.id === alert.productId);
  const canEditCatalog = Boolean(getAdminUser()?.permissions.includes('catalog'));

  const [profile, setProfile] = useState<AlertProfile | null>(null);
  const [failed, setFailed] = useState('');
  const [sheet, setSheet] = useState<'customer' | 'product' | null>(null);
  const [sending, setSending] = useState(false);
  const [finish, setFinish] = useState(false);
  /* null = texto sugerido, que acompanha o cupom escolhido */
  const [ownMessage, setOwnMessage] = useState<string | null>(null);

  const firstName = alert.name.trim().split(/\s+/)[0] || '';
  const [couponChoice, setCouponChoice] = useState('');
  const [draft, setDraft] = useState(() => ({
    type: 'percent' as 'percent' | 'amount',
    value: '10',
    paymentMethod: 'pix' as PaymentMethod,
    expiresAt: inDays(7),
    code: newCode(firstName),
  }));

  const loadProfile = useCallback(async () => {
    try {
      setProfile(await adminRequest<AlertProfile>(`/api/admin/product-alerts/${alert.id}/profile`));
      setFailed('');
    } catch (error) {
      setFailed(errorMessage(error));
    }
  }, [alert.id]);
  useEffect(() => { void loadProfile(); }, [loadProfile]);

  const today = inDays(0);
  const usable = Object.entries(AVAILABLE_COUPONS).filter(([, coupon]) => coupon.active !== false
    && (!coupon.expiresAt || coupon.expiresAt >= today)
    && (!coupon.customerEmail || coupon.customerEmail.toLowerCase() === alert.email.toLowerCase()));
  const value = Number(draft.value.replace(',', '.')) || 0;
  const coupon: Coupon | null = couponChoice === NEW
    ? {
        ...(draft.type === 'percent' ? { discountPercent: value } : { discountAmount: value }),
        desc: `Aviso de ${alert.name || alert.email || displayPhone(alert.phone)}: ${alert.productName}`.slice(0, 120),
        active: true,
        expiresAt: draft.expiresAt || undefined,
        maxUses: 1,
        paymentMethod: draft.paymentMethod,
        customerEmail: alert.email.toLowerCase() || undefined,
      }
    : couponChoice ? AVAILABLE_COUPONS[couponChoice] ?? null : null;
  const couponCode = couponChoice === NEW ? draft.code.trim().toUpperCase() : couponChoice;

  const price = alert.currentPrice;
  const discount = coupon && price !== null ? Math.min(price, coupon.discountPercent ? price * coupon.discountPercent / 100 : coupon.discountAmount ?? 0) : 0;
  const withCoupon = price === null ? null : price - discount;
  const inPix = withCoupon !== null && payment.pix.enabled && (!coupon?.paymentMethod || coupon.paymentMethod === 'pix')
    ? withCoupon * (1 - payment.pix.discountPercent / 100)
    : null;
  const lowest = inPix ?? withCoupon;
  const cost = canEditCatalog && product?.cost ? product.cost : null;

  const couponText = coupon
    ? `${coupon.discountPercent ? `${coupon.discountPercent.toLocaleString('pt-BR')}%` : fmtBRL(coupon.discountAmount ?? 0)} de desconto${coupon.paymentMethod ? ` no pagamento com ${COUPON_PAYMENTS.find((item) => item.value === coupon.paymentMethod)?.label}` : ''}${coupon.expiresAt ? `, válido até ${brDate(coupon.expiresAt)}` : ''}`
    : '';
  const dropped = price !== null && alert.basePrice !== null && price < alert.basePrice - 0.009;
  const suggested = [
    `Olá${firstName ? `, ${firstName}` : ''}!`,
    coupon
      ? `Você pediu para acompanhar o ${alert.productName} e separamos uma condição só para você: ${couponText}.`
      : dropped
        ? `O ${alert.productName} que você queria baixou de ${fmtBRL(alert.basePrice!)} para ${fmtBRL(price!)}.`
        : alert.kind === 'stock'
          ? `Você pediu para saber do ${alert.productName}.${price !== null ? ` Ele está no site por ${fmtBRL(price)}.` : ''}`
          : `Vimos que você está de olho no ${alert.productName}.${price !== null ? ` Hoje ele está por ${fmtBRL(price)}.` : ''}`,
    'Se precisar de ajuda para escolher, é só chamar a nossa equipe.',
  ].join('\n\n');
  const message = ownMessage ?? suggested;

  /* Cria o cupom novo (se houver) e espera o servidor gravar; devolve false quando algo impede */
  const ensureCoupon = async () => {
    if (couponChoice !== NEW || !coupon) return true;
    if (!/^[A-Z0-9_-]{3,40}$/.test(couponCode)) {
      toast.error('Código inválido', 'Use de 3 a 40 letras, números, traço ou sublinhado.');
      return false;
    }
    if (AVAILABLE_COUPONS[couponCode]) {
      toast.error('Cupom já existe', 'Escolha outro código.');
      return false;
    }
    if (value <= 0 || (draft.type === 'percent' && value > 100)) {
      toast.error('Desconto inválido', 'Informe um desconto maior que zero e de até 100%.');
      return false;
    }
    if (!saveCoupon(couponCode, coupon)) {
      toast.error('Não foi possível salvar o cupom', STORAGE_FULL_MSG);
      return false;
    }
    await waitForPendingAdminSaves();
    // Se o envio falhar depois daqui, a nova tentativa usa o cupom já criado
    setCouponChoice(couponCode);
    setDraft((current) => ({ ...current, code: newCode(firstName) }));
    return true;
  };

  const send = async () => {
    if (!message.trim()) return toast.error('Mensagem vazia', 'Escreva o recado do aviso.');
    setSending(true);
    try {
      if (!(await ensureCoupon())) return;
      await adminRequest(`/api/admin/product-alerts/${alert.id}/notify`, { method: 'POST', body: { message, couponCode, finish } });
      toast.success('Aviso enviado', alert.email);
      setCouponChoice('');
      setOwnMessage(null);
      await Promise.all([loadProfile(), onChanged()]);
    } catch (error) {
      toast.error('O aviso não foi enviado', errorMessage(error));
    } finally {
      setSending(false);
    }
  };

  const copy = async () => {
    setSending(true);
    try {
      if (!(await ensureCoupon())) return;
      const link = `${window.location.origin}/produto/${encodeURIComponent(alert.productId)}${coupon ? `?cupom=${encodeURIComponent(couponCode)}` : ''}`;
      await navigator.clipboard.writeText([message, coupon && `Cupom: ${couponCode}`, link].filter(Boolean).join('\n\n'));
      toast.success('Mensagem copiada', 'Cole na conversa com o cliente.');
    } catch (error) {
      toast.error('Não foi possível copiar', errorMessage(error));
    } finally {
      setSending(false);
    }
  };

  const contact = profile?.crm.profile?.contact;
  const advice = profile ? adviceFor(profile) : '';
  const crmLink = profile?.crm.profile?.conversationId
    ? { href: `${CRM_URL}/chat?c=${encodeURIComponent(profile.crm.profile.conversationId)}`, label: 'Abrir conversa no CRM' }
    : { href: `${CRM_URL}/contatos?busca=${encodeURIComponent(alert.crmSearch)}`, label: 'Ver no CRM' };
  const smallBtn = 'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#dfe4ec] bg-white px-3 py-1.5 text-xs font-bold text-[#4156b8] transition hover:bg-[#f5f6ff] disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <>
      <Modal wide title={alert.name || alert.email || displayPhone(alert.phone)} onClose={sheet ? () => undefined : onClose}>
        <div className="grid gap-6 md:grid-cols-2">
          <div className="min-w-0 space-y-6">
            <section aria-label="Cliente">
              <div className="text-sm text-[#47536a]">
                {alert.email && <p className="break-all">{alert.email}</p>}
                {alert.phone && <p>{displayPhone(alert.phone)}</p>}
                {contact?.city && <p>{[contact.city, contact.state].filter(Boolean).join(', ')}</p>}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {alert.customerId && (
                  <button type="button" onClick={() => setSheet('customer')} className={smallBtn}>
                    <span className="material-symbols-outlined text-[16px]">person</span>Ficha do cliente
                  </button>
                )}
                <a href={crmLink.href} target="_blank" rel="noreferrer" className={smallBtn}>
                  <span className="material-symbols-outlined text-[16px]">open_in_new</span>{crmLink.label}
                </a>
              </div>
              {failed ? (
                <p className="mt-4 rounded-xl bg-red-50 p-3 text-xs text-red-800">
                  Não foi possível carregar o histórico. {failed}{' '}
                  <button type="button" onClick={() => void loadProfile()} className="cursor-pointer font-bold underline">Tentar de novo</button>
                </p>
              ) : !profile ? (
                <p className="mt-4 text-xs text-[#69758a]">Consultando compras e crediário...</p>
              ) : (
                <>
                  <ul className="mt-4 space-y-3">
                    <Fact {...creditFact(profile)} />
                    <Fact {...purchaseFact(profile)} />
                    {contact && (contact.segment || contact.birthDate) && (
                      <Fact
                        icon="workspace_premium"
                        tone="neutral"
                        title={`Nível ${contact.tier.charAt(0)}${contact.tier.slice(1).toLowerCase()} no CRM`}
                        detail={[contact.segment, contact.birthDate && `Aniversário em ${brDate(contact.birthDate).slice(0, 5)}`, contact.store && `Loja: ${contact.store}`].filter(Boolean).join('. ')}
                      />
                    )}
                    {(contact?.marketingOptOut || contact?.emailOptOut) && (
                      <Fact icon="notifications_off" tone="bad" title="Não quer receber promoções" detail="Pediu para sair das campanhas. Avise só sobre o produto, sem oferta." />
                    )}
                  </ul>
                  {profile.crm.profile?.matchedBy === 'phone' && <p className="mt-3 text-[11px] text-[#69758a]">Identificado pelo telefone: confirme o nome antes de falar de compras ou parcelas.</p>}
                  {advice && !contact?.marketingOptOut && !contact?.emailOptOut && <p className="mt-4 rounded-xl bg-[#f5f7fd] p-3 text-xs leading-relaxed text-[#34415a]">{advice}</p>}
                </>
              )}
            </section>

            <section aria-label="Produto" className="border-t border-[#eceef0] pt-5">
              <div className="flex items-start gap-3">
                {alert.productImage && <img src={alert.productImage} alt="" className="h-16 w-20 shrink-0 rounded-lg border border-[#eef0f4] bg-white object-contain p-1" />}
                <div className="min-w-0">
                  <p className="break-words text-sm font-bold text-[#142344]">{alert.productName}</p>
                  <p className="mt-0.5 text-xs text-[#5b6478]">
                    {alert.kind === 'price' ? 'Quer saber quando baixar o preço' : 'Quer saber quando voltar ao estoque'}, desde {dateTime(alert.createdAt)}.
                  </p>
                  <p className="mt-1 text-xs text-[#47536a]">
                    {alert.basePrice !== null && <>Ao pedir: {fmtBRL(alert.basePrice)}. </>}
                    {price !== null ? <>Hoje: <strong>{fmtBRL(price)}</strong></> : 'Fora do site'}
                  </p>
                </div>
              </div>
              {canEditCatalog && (
                <button type="button" disabled={!product} onClick={() => setSheet('product')} className={`${smallBtn} mt-3`}>
                  <span className="material-symbols-outlined text-[16px]">edit</span>{product || !catalogLoading ? 'Editar produto' : 'Carregando produto...'}
                </button>
              )}
            </section>

            {profile && profile.messages.length > 0 && (
              <section aria-label="Avisos já enviados" className="border-t border-[#eceef0] pt-5">
                <h4 className="text-sm font-bold text-[#142344]">Já enviado pela equipe</h4>
                <ul className="mt-2 space-y-3">
                  {profile.messages.map((item) => (
                    <li key={item.id} className="text-xs text-[#5b6478]">
                      <p className="font-semibold text-[#34415a]">{dateTime(item.at)}, por {item.actor}{item.couponCode && `, com o cupom ${item.couponCode}`}</p>
                      <p className="mt-0.5 line-clamp-3 whitespace-pre-line break-words">{item.message}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <section aria-label="Enviar aviso" className="min-w-0 space-y-4 rounded-2xl bg-[#f7f9fb] p-4 sm:p-5">
            <Field label="Cupom">
              <CustomSelect
                aria-label="Cupom do aviso"
                value={couponChoice}
                onChange={setCouponChoice}
                options={[
                  { value: '', label: 'Sem cupom' },
                  ...(canEditCatalog ? [{ value: NEW, label: 'Criar cupom para esta pessoa' }] : []),
                  ...usable.map(([code, item]) => ({ value: code, label: `${code} (${item.discountPercent ? `${item.discountPercent}%` : fmtBRL(item.discountAmount ?? 0)})` })),
                ]}
              />
            </Field>
            {couponChoice === NEW && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Tipo">
                  <CustomSelect aria-label="Tipo de desconto" value={draft.type} onChange={(type) => setDraft({ ...draft, type })} options={[{ value: 'percent', label: 'Porcentagem' }, { value: 'amount', label: 'Valor em reais' }]} />
                </Field>
                <Field label={draft.type === 'percent' ? 'Desconto (%)' : 'Desconto (R$)'}>
                  <input inputMode="decimal" className={inputCls} value={draft.value} onChange={(event) => setDraft({ ...draft, value: event.target.value.replace(/[^\d.,]/g, '') })} />
                </Field>
                <Field label="Vale no pagamento">
                  <CustomSelect aria-label="Forma de pagamento do cupom" value={draft.paymentMethod ?? ''} onChange={(method) => setDraft({ ...draft, paymentMethod: method || undefined })} options={COUPON_PAYMENTS} />
                </Field>
                <Field label="Válido até">
                  <input type="date" min={today} className={inputCls} value={draft.expiresAt} onChange={(event) => setDraft({ ...draft, expiresAt: event.target.value })} />
                </Field>
                <div className="col-span-2">
                  <Field label="Código">
                    <input className={`${inputCls} uppercase`} value={draft.code} onChange={(event) => setDraft({ ...draft, code: event.target.value.replace(/\s/g, '') })} />
                  </Field>
                  <p className="mt-1.5 text-xs text-[#69758a]">Uso único{alert.email ? `, só para a conta ${alert.email}` : ''}.</p>
                </div>
              </div>
            )}
            {coupon && withCoupon !== null && (
              <div className="rounded-xl border border-[#dfe4ec] bg-white p-3 text-xs text-[#47536a]">
                {coupon.paymentMethod === 'pix' && inPix !== null ? (
                  <p>De {fmtBRL(price!)} por <strong className="text-sm text-[#142344]">{fmtBRL(inPix)}</strong> no Pix{payment.pix.discountPercent > 0 && `, já com os ${payment.pix.discountPercent}% da loja`}.</p>
                ) : (
                  <p>De {fmtBRL(price!)} por <strong className="text-sm text-[#142344]">{fmtBRL(withCoupon)}</strong>{inPix !== null && payment.pix.discountPercent > 0 && <>, ou <strong className="text-sm text-[#142344]">{fmtBRL(inPix)}</strong> no Pix (soma os {payment.pix.discountPercent}% da loja)</>}.</p>
                )}
                {cost !== null && lowest !== null && (
                  <p className={`mt-1 ${lowest < cost ? 'font-bold text-red-700' : ''}`}>
                    {lowest < cost ? `Abaixo do custo (${fmtBRL(cost)}).` : `Custo ${fmtBRL(cost)}, sobram ${fmtBRL(lowest - cost)}.`}
                  </p>
                )}
              </div>
            )}
            <Field label="Mensagem">
              <textarea rows={8} maxLength={1200} className={`${inputCls} resize-y leading-relaxed`} value={message} onChange={(event) => setOwnMessage(event.target.value)} />
            </Field>
            {ownMessage !== null && (
              <button type="button" onClick={() => setOwnMessage(null)} className="cursor-pointer text-xs font-bold text-[#4156b8] hover:underline">Voltar ao texto sugerido</button>
            )}
            {alert.email ? (
              <>
                {!alert.notifiedAt && (
                  <label className="flex cursor-pointer items-start gap-2 text-xs leading-relaxed text-[#47536a]">
                    <input type="checkbox" className="mt-0.5" checked={finish} onChange={(event) => setFinish(event.target.checked)} />
                    Encerrar o pedido: não mandar mais o aviso automático deste produto
                  </label>
                )}
                <p className="text-xs text-[#69758a]">O e-mail leva também a foto, o preço de hoje{coupon ? ', o cupom' : ''} e o botão para o produto.</p>
              </>
            ) : (
              <p className="text-xs leading-relaxed text-[#69758a]">Esta pessoa só deixou o celular. Copie a mensagem e envie pela conversa do CRM.</p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" disabled={sending} onClick={() => void copy()} className={alert.email ? ghostBtn : primaryBtn}>Copiar mensagem</button>
              {alert.email && (
                <button type="button" disabled={sending || !alert.productActive} title={alert.productActive ? undefined : 'O produto está fora do site'} onClick={() => void send()} className={primaryBtn}>
                  {sending ? 'Enviando...' : couponChoice === NEW ? 'Criar cupom e enviar' : 'Enviar por e-mail'}
                </button>
              )}
            </div>
          </section>
        </div>
      </Modal>
      {sheet === 'customer' && alert.customerId && <CustomerSheet customerId={alert.customerId} onClose={() => setSheet(null)} onChanged={() => void onChanged()} />}
      {sheet === 'product' && product && (
        <ProductForm
          initial={product}
          isNew={false}
          onClose={() => setSheet(null)}
          onSaved={(_isNew, name) => {
            toast.success('Produto atualizado', name);
            void waitForPendingAdminSaves().then(onChanged);
          }}
        />
      )}
    </>
  );
};
