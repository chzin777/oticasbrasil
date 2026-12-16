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

/* Sugestões: nunca deixam a margem no Pix abaixo disto */
const MIN_MARGIN = 0.3;

interface CouponSuggestion { percent: number; paymentMethod: Coupon['paymentMethod']; days: number; reason: string }

/* Cupom sugerido pelo perfil da pessoa; `maxPercent` é o maior desconto que ainda respeita a margem (null = custo não cadastrado) */
const suggestCoupon = (profile: AlertProfile, maxPercent: number | null): CouponSuggestion | null => {
  const crm = profile.crm.profile;
  const purchases = Math.max(crm?.purchases ?? 0, profile.site.orders);
  const known = profile.crm.available && !crm?.ambiguous;
  const best = crm?.contact && ['OURO', 'DIAMANTE'].includes(crm.contact.tier);
  const base: CouponSuggestion = crm?.credit.status === 'late'
    ? { percent: 5, paymentMethod: 'pix', days: 3, reason: 'Há parcela vencida: só no Pix, para vender sem aumentar a dívida.' }
    : purchases >= 5 || (purchases > 0 && best)
      ? { percent: 15, paymentMethod: undefined, days: 7, reason: 'Compra sempre com a gente: merece a melhor condição.' }
      : purchases > 0
        ? { percent: 10, paymentMethod: undefined, days: 7, reason: 'Já é cliente: um agrado para voltar a comprar.' }
        : { percent: 10, paymentMethod: 'pix', days: 7, reason: known ? 'Seria a primeira compra: incentivo com prazo curto para decidir.' : 'Histórico não confirmado: condição padrão de entrada.' };
  const percent = maxPercent === null ? base.percent : Math.min(base.percent, Math.floor(maxPercent));
  return percent >= 3 ? { ...base, percent } : null;
};

/* Ofertas de outras lojas; `igual` = mesmo modelo, senão parecido da mesma marca */
interface MarketOffer { loja: string; titulo: string; preco: number; url: string; igual: boolean }
interface Market { offers: MarketOffer[]; checkedAt: string }

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/* Sem custo cadastrado não há piso de margem: a sugestão não passa deste desconto */
const MAX_DROP_WITHOUT_COST = 0.25;

/* Preço terminado em 9,90 a partir do que as outras lojas cobram (ou 10% abaixo, sem pesquisa), sem furar o mínimo.
   Fica sempre abaixo do preço de quando a pessoa pediu o aviso. */
const suggestPrice = (current: number, asked: number, minimum: number | null, market: Market | null): { price: number | null; reason: string } => {
  const base = Math.min(current, asked);
  /* Muito abaixo do nosso preço costuma ser réplica, usado ou peça avulsa */
  const offers = (market?.offers ?? []).filter((offer) => offer.preco >= current * 0.35);
  const same = offers.filter((offer) => offer.igual).map((offer) => offer.preco);
  const reference = same.length ? median(same) : offers.length >= 2 ? median(offers.map((offer) => offer.preco)) : null;
  let target = base * 0.9;
  let reason = market ? 'Sem ofertas suficientes na internet para comparar: cerca de 10% abaixo do preço atual.' : '';
  if (reference !== null) {
    const typical = `${same.length > 1 ? 'O mesmo modelo sai em torno de' : same.length ? 'Achamos o mesmo modelo por' : 'Modelos parecidos saem em torno de'} ${fmtBRL(reference)} na internet`;
    if (reference >= base) {
      target = base * 0.95;
      reason = `${typical}: já estamos na média ou abaixo, uma baixa pequena resolve.`;
    } else {
      /* Com uma oferta só, ou só parecidos, a internet pesa metade */
      target = Math.min(base * 0.95, same.length > 1 ? reference : (reference + base * 0.9) / 2);
      reason = `${typical}.`;
    }
  }
  const floor = minimum ?? current * (1 - MAX_DROP_WITHOUT_COST);
  const rounded = target >= 100 ? Math.floor((target + 0.1) / 10) * 10 - 0.1 : Math.floor(target) - 0.1;
  const limited = rounded < floor;
  const value = limited ? Math.ceil(floor + 0.1) - 0.1 : rounded;
  if (limited) reason = `${reason} ${minimum === null ? 'Sem o custo cadastrado, não sugerimos baixar mais de 25%.' : 'Paramos no limite da nossa margem.'}`.trim();
  return { price: value > 0 && value <= base * 0.97 ? Math.round(value * 100) / 100 : null, reason };
};

const newCode = (name: string) => `${name.normalize('NFD').replace(/[^a-zA-Z]/g, '').slice(0, 10).toUpperCase() || 'VOCE'}-${Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, 'X')}`;

type PaymentMethod = Coupon['paymentMethod'];

export const AlertDetailsModal: React.FC<{ alert: ProductAlert; /* Quem ainda espera o preço deste produto baixar */ waiting: ProductAlert[]; onClose: () => void; onChanged: () => Promise<void> }> = ({ alert, waiting, onClose, onChanged }) => {
  useSiteData();
  const toast = useToast();
  const { payment } = useStoreSettings();
  const { products, loading: catalogLoading } = useCatalogProducts({ includeInactive: true });
  const product = products.find((item) => item.id === alert.productId);
  const canEditCatalog = Boolean(getAdminUser()?.permissions.includes('catalog'));

  const [profile, setProfile] = useState<AlertProfile | null>(null);
  const [failed, setFailed] = useState('');
  const [tab, setTab] = useState<'care' | 'customer' | 'product'>('care');
  /* Formulário do produto: continua montado ao trocar de aba; `version` recomeça do zero */
  const [productForm, setProductForm] = useState<{ version: number; price: number | null }>({ version: 0, price: null });
  const [sending, setSending] = useState(false);
  const [finish, setFinish] = useState(false);
  /* null = texto sugerido, que acompanha o cupom escolhido */
  const [ownMessage, setOwnMessage] = useState<string | null>(null);

  const firstName = alert.name.trim().split(/\s+/)[0] || '';
  const [couponChoice, setCouponChoice] = useState('');
  const [creatingCoupon, setCreatingCoupon] = useState(false);
  const [savingCoupon, setSavingCoupon] = useState(false);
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
  const draftCoupon: Coupon = {
    ...(draft.type === 'percent' ? { discountPercent: value } : { discountAmount: value }),
    desc: `Aviso de ${alert.name || alert.email || displayPhone(alert.phone)}: ${alert.productName}`.slice(0, 120),
    active: true,
    expiresAt: draft.expiresAt || undefined,
    maxUses: 1,
    paymentMethod: draft.paymentMethod,
    customerEmail: alert.email.toLowerCase() || undefined,
  };
  const coupon: Coupon | null = couponChoice ? AVAILABLE_COUPONS[couponChoice] ?? null : null;

  const price = alert.currentPrice;
  const cost = canEditCatalog && product?.cost ? product.cost : null;
  /* Quanto a pessoa paga com o cupom e o que sobra para a loja */
  const couponPreview = (item: Coupon) => {
    if (price === null) return null;
    const withCoupon = price - Math.min(price, item.discountPercent ? price * item.discountPercent / 100 : item.discountAmount ?? 0);
    const inPix = payment.pix.enabled && (!item.paymentMethod || item.paymentMethod === 'pix') ? withCoupon * (1 - payment.pix.discountPercent / 100) : null;
    const lowest = inPix ?? withCoupon;
    const strong = 'text-sm text-[#142344]';
    return (
      <div className="rounded-xl border border-[#dfe4ec] bg-white p-3 text-xs text-[#47536a]">
        {item.paymentMethod === 'pix' && inPix !== null ? (
          <p>De {fmtBRL(price)} por <strong className={strong}>{fmtBRL(inPix)}</strong> no Pix{payment.pix.discountPercent > 0 && `, já com os ${payment.pix.discountPercent}% da loja`}.</p>
        ) : (
          <p>De {fmtBRL(price)} por <strong className={strong}>{fmtBRL(withCoupon)}</strong>{inPix !== null && payment.pix.discountPercent > 0 && <>, ou <strong className={strong}>{fmtBRL(inPix)}</strong> no Pix (soma os {payment.pix.discountPercent}% da loja)</>}.</p>
        )}
        {cost !== null && (
          <p className={`mt-1 ${lowest < cost ? 'font-bold text-red-700' : ''}`}>
            {lowest < cost ? `Abaixo do custo (${fmtBRL(cost)}).` : `Custo ${fmtBRL(cost)}, sobram ${fmtBRL(lowest - cost)}.`}
          </p>
        )}
      </div>
    );
  };

  const pixFactor = payment.pix.enabled ? 1 - payment.pix.discountPercent / 100 : 1;
  const minimum = cost !== null ? cost / (1 - MIN_MARGIN) / pixFactor : null;
  const suggestion = profile && price !== null && !alert.bought && !profile.crm.profile?.contact?.marketingOptOut && !profile.crm.profile?.contact?.emailOptOut
    ? suggestCoupon(profile, minimum === null ? null : (1 - minimum / price) * 100)
    : null;
  const inOffer = Boolean(product && price !== null && Math.abs(product.price - price) > 0.009);
  const canSuggestPrice = canEditCatalog && Boolean(product) && price !== null && !inOffer;
  /* undefined = pesquisando; null = não deu para pesquisar */
  const [market, setMarket] = useState<Market | null | undefined>(undefined);
  useEffect(() => {
    if (!canSuggestPrice) return;
    let cancelled = false;
    setMarket(undefined);
    adminRequest<{ market: Market | null }>(`/api/admin/market-price/${encodeURIComponent(alert.productId)}`)
      .then((data) => { if (!cancelled) setMarket(data.market); })
      .catch(() => { if (!cancelled) setMarket(null); });
    return () => { cancelled = true; };
  }, [canSuggestPrice, alert.productId]);
  const priceIdea = canSuggestPrice && price !== null && market !== undefined ? suggestPrice(price, alert.basePrice ?? price, minimum, market) : null;
  const newPrice = priceIdea?.price ?? null;
  const reached = newPrice === null ? 0 : waiting.filter((item) => item.basePrice !== null && newPrice < item.basePrice - 0.009).length;

  const useSuggestedCoupon = () => {
    if (!suggestion) return;
    setDraft((current) => ({ ...current, type: 'percent', value: String(suggestion.percent), paymentMethod: suggestion.paymentMethod, expiresAt: inDays(suggestion.days) }));
    setCreatingCoupon(true);
  };
  const useSuggestedPrice = () => {
    setProductForm((current) => ({ version: current.version + 1, price: newPrice }));
    setTab('product');
  };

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

  /* Cria e já deixa escolhido; o envio é um passo à parte */
  const createCoupon = async (event: React.FormEvent) => {
    event.preventDefault();
    const code = draft.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,40}$/.test(code)) return toast.error('Código inválido', 'Use de 3 a 40 letras, números, traço ou sublinhado.');
    if (AVAILABLE_COUPONS[code]) return toast.error('Cupom já existe', 'Escolha outro código.');
    if (value <= 0 || (draft.type === 'percent' && value > 100)) return toast.error('Desconto inválido', 'Informe um desconto maior que zero e de até 100%.');
    if (!saveCoupon(code, draftCoupon)) return toast.error('Não foi possível salvar o cupom', STORAGE_FULL_MSG);
    setSavingCoupon(true);
    await waitForPendingAdminSaves();
    setSavingCoupon(false);
    setCouponChoice(code);
    setDraft((current) => ({ ...current, code: newCode(firstName) }));
    setCreatingCoupon(false);
    toast.success('Cupom criado', `${code} já está escolhido. Confira a mensagem e envie.`);
  };

  const send = async () => {
    if (!message.trim()) return toast.error('Mensagem vazia', 'Escreva o recado do aviso.');
    setSending(true);
    try {
      await adminRequest(`/api/admin/product-alerts/${alert.id}/notify`, { method: 'POST', body: { message, couponCode: couponChoice, finish } });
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
      const link = `${window.location.origin}/produto/${encodeURIComponent(alert.productId)}${coupon ? `?cupom=${encodeURIComponent(couponChoice)}` : ''}`;
      await navigator.clipboard.writeText([message, coupon && `Cupom: ${couponChoice}`, link].filter(Boolean).join('\n\n'));
      toast.success('Mensagem copiada', 'Cole na conversa com o cliente.');
    } catch (error) {
      toast.error('Não foi possível copiar', errorMessage(error));
    } finally {
      setSending(false);
    }
  };

  const contact = profile?.crm.profile?.contact;
  const crmLink = profile?.crm.profile?.conversationId
    ? { href: `${CRM_URL}/chat?c=${encodeURIComponent(profile.crm.profile.conversationId)}`, label: 'Abrir conversa no CRM' }
    : { href: `${CRM_URL}/contatos?busca=${encodeURIComponent(alert.crmSearch)}`, label: 'Ver no CRM' };
  const smallBtn = 'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#dfe4ec] bg-white px-3 py-1.5 text-xs font-bold text-[#4156b8] transition hover:bg-[#f5f6ff] disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <>
      <Modal wide flush title={alert.name || alert.email || displayPhone(alert.phone)} onClose={creatingCoupon ? () => undefined : onClose}>
        <nav aria-label="Seções do aviso" className="flex shrink-0 gap-1 overflow-x-auto border-b border-[#eceef0] px-4 sm:px-6">
          {([
            ['care', 'Atendimento', 'notifications'],
            ['customer', 'Cliente', 'person'],
            ...(canEditCatalog ? [['product', 'Produto', 'eyeglasses'] as const] : []),
          ] as const).map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => setTab(id)}
              className={`-mb-px inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-bold transition ${tab === id ? 'border-[#4156b8] text-[#34469a]' : 'border-transparent text-[#69758a] hover:text-[#142344]'}`}
            >
              <span className="material-symbols-outlined text-[18px]">{icon}</span>{label}
            </button>
          ))}
        </nav>

        <div className={tab === 'customer' ? 'min-h-0 flex-1 overflow-y-auto bg-[#f7f8fb] p-4 sm:p-6' : 'hidden'}>
          {alert.customerId ? (
            <CustomerSheet customerId={alert.customerId} onChanged={() => void onChanged()} />
          ) : (
            <div className="rounded-xl border border-[#e8ebf1] bg-white p-6 text-sm text-[#47536a]">
              <p className="font-bold text-[#142344]">Sem cadastro na loja</p>
              <p className="mt-1">Esta pessoa pediu o aviso sem criar conta. O que se sabe dela nas lojas está na aba Atendimento.</p>
              <a href={crmLink.href} target="_blank" rel="noreferrer" className={`${smallBtn} mt-4`}>{crmLink.label}</a>
            </div>
          )}
        </div>

        {canEditCatalog && (
          <div className={tab === 'product' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
            {product ? (
              <ProductForm
                key={productForm.version}
                embedded
                initial={productForm.price === null ? product : {
                  ...product,
                  originalPrice: product.originalPrice && product.originalPrice > product.price ? product.originalPrice : product.price,
                  price: productForm.price,
                }}
                isNew={false}
                onClose={() => {
                  setProductForm((current) => ({ version: current.version + 1, price: null }));
                  setTab('care');
                }}
                onSaved={(_isNew, name) => {
                  toast.success('Produto atualizado', name);
                  void waitForPendingAdminSaves().then(onChanged);
                }}
              />
            ) : (
              <p className="p-8 text-center text-sm text-[#69758a]">{catalogLoading ? 'Carregando produto...' : 'Este produto saiu do catálogo.'}</p>
            )}
          </div>
        )}

        <div className={tab === 'care' ? 'min-h-0 flex-1 overflow-y-auto p-4 sm:p-6' : 'hidden'}>
        <div className="grid items-start gap-6 md:grid-cols-2">
          <div className="min-w-0 space-y-6">
            <section aria-label="Cliente">
              <div className="text-sm text-[#47536a]">
                {alert.email && <p className="break-all">{alert.email}</p>}
                {alert.phone && <p>{displayPhone(alert.phone)}</p>}
                {contact?.city && <p>{[contact.city, contact.state].filter(Boolean).join(', ')}</p>}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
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
              {product && (
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
                  {([
                    ['Código', product.sku || product.id],
                    ['Marca', product.brand],
                    ['Estoque', product.stock === undefined ? '' : plural(product.stock, 'unidade', 'unidades')],
                    ['Custo', cost !== null ? fmtBRL(cost) : ''],
                    ['Margem hoje', cost !== null && price ? `${Math.round((price - cost) / price * 100)}%` : ''],
                  ] as const).filter(([, info]) => info).map(([label, info]) => (
                    <div key={label} className="min-w-0"><dt className="text-[#69758a]">{label}</dt><dd className="break-words font-semibold text-[#142344]">{info}</dd></div>
                  ))}
                </dl>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {alert.productActive && (
                  <a href={`/produto/${encodeURIComponent(alert.productId)}`} target="_blank" rel="noreferrer" className={smallBtn}>
                    <span className="material-symbols-outlined text-[16px]">open_in_new</span>Ver no site
                  </a>
                )}
              </div>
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
            {canEditCatalog && price !== null && (
              <div className="divide-y divide-[#e4e8f0] rounded-xl border border-[#dfe4ec] bg-white">
                <div className="flex items-start justify-between gap-3 p-3">
                  <div className="min-w-0 text-xs leading-relaxed text-[#5b6478]">
                    <p className="text-[#47536a]">Cupom sugerido</p>
                    {suggestion ? (
                      <>
                        <p className="text-base font-black text-[#142344]">{suggestion.percent}%{suggestion.paymentMethod === 'pix' ? ' só no Pix' : ' em qualquer pagamento'}</p>
                        <p>{suggestion.reason} Vale {suggestion.days} dias.</p>
                      </>
                    ) : (
                      <p className="font-semibold text-[#34415a]">
                        {!profile ? (failed ? 'Sem o histórico não dá para sugerir.' : 'Calculando...') : alert.bought ? 'Não precisa: já comprou este produto.' : contact?.marketingOptOut || contact?.emailOptOut ? 'Nenhum: pediu para não receber promoções.' : 'Nenhum: a margem já está no limite.'}
                      </p>
                    )}
                  </div>
                  {suggestion && <button type="button" onClick={useSuggestedCoupon} className={`${smallBtn} shrink-0`}>Usar cupom</button>}
                </div>
                <div className="flex items-start justify-between gap-3 p-3">
                  <div className="min-w-0 text-xs leading-relaxed text-[#5b6478]">
                    <p className="text-[#47536a]">Preço sugerido na loja</p>
                    {newPrice !== null ? (
                      <>
                        <p className="text-base font-black text-[#142344]">{fmtBRL(newPrice)}</p>
                        {priceIdea?.reason && <p>{priceIdea.reason}</p>}
                        <p>
                          Vale para todos os clientes.
                          {cost !== null ? ` Margem de ${Math.round((newPrice - cost) / newPrice * 100)}%.` : ' Custo não cadastrado: confira a margem.'}
                          {reached > 0 && ` ${reached === 1 ? '1 pessoa espera' : `${reached} pessoas esperam`} e recebe${reached === 1 ? '' : 'm'} o aviso automático.`}
                        </p>
                      </>
                    ) : (
                      <p className="font-semibold text-[#34415a]">{!product ? (catalogLoading ? 'Calculando...' : 'Produto fora do catálogo.') : inOffer ? 'Já está em oferta relâmpago.' : market === undefined ? 'Pesquisando preços na internet...' : `Manter o atual. ${priceIdea?.reason || 'A margem já está no limite.'}`}</p>
                    )}
                    {canSuggestPrice && market === null && <p className="mt-1">A pesquisa na internet não respondeu agora. Feche e abra de novo para tentar.</p>}
                  </div>
                  {newPrice !== null && <button type="button" onClick={useSuggestedPrice} className={`${smallBtn} shrink-0`}>Usar preço</button>}
                </div>
                {canSuggestPrice && market && market.offers.length > 0 && (
                  <div className="p-3">
                    <p className="text-xs text-[#47536a]">Na internet, {dateTime(market.checkedAt)}</p>
                    <ul className="mt-1.5 space-y-1.5">
                      {market.offers.map((offer) => (
                        <li key={offer.url}>
                          <a href={offer.url} target="_blank" rel="noopener noreferrer" title={offer.titulo} className="flex items-baseline justify-between gap-3 text-xs text-[#34415a] hover:underline">
                            <span className="min-w-0 truncate">{offer.loja}{!offer.igual && <span className="text-[#5b6478]"> (parecido)</span>}</span>
                            <span className="shrink-0 font-bold tabular-nums text-[#142344]">{fmtBRL(offer.preco)}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            <Field label="Cupom">
              <CustomSelect
                aria-label="Cupom do aviso"
                value={couponChoice}
                onChange={setCouponChoice}
                options={[
                  { value: '', label: 'Sem cupom' },
                  ...usable.map(([code, item]) => ({ value: code, label: `${code} (${item.discountPercent ? `${item.discountPercent}%` : fmtBRL(item.discountAmount ?? 0)})` })),
                ]}
              />
            </Field>
            {canEditCatalog && (
              <button type="button" onClick={() => setCreatingCoupon(true)} className={smallBtn}>
                <span className="material-symbols-outlined text-[16px]">add</span>Criar cupom
              </button>
            )}
            {coupon && couponPreview(coupon)}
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
                  {sending ? 'Enviando...' : 'Enviar por e-mail'}
                </button>
              )}
            </div>
          </section>
        </div>
        </div>
      </Modal>
      {creatingCoupon && (
        <Modal title="Criar cupom" onClose={() => setCreatingCoupon(false)}>
          <form onSubmit={(event) => void createCoupon(event)} className="space-y-4">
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
            {value > 0 && couponPreview(draftCoupon)}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCreatingCoupon(false)} className={ghostBtn}>Cancelar</button>
              <button type="submit" disabled={savingCoupon} className={primaryBtn}>{savingCoupon ? 'Criando...' : 'Criar cupom'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
};
