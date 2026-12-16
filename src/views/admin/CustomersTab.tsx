import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CustomSelect } from '../../components/CustomSelect';
import { useToast } from '../../components/ToastContext';
import { adminRequest, errorMessage } from '../../lib/adminApi';
import { ConfirmDialog } from './controls';
import { Card, ghostBtn, inputCls, Modal, Pagination } from './ui';

const fmtBRL = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  cpf: string | null;
  address: Record<string, string>;
  blocked: boolean;
  /* Comprou sem criar conta */
  guest?: boolean;
  created_at: string;
  orders_count: number;
  total_spent: number;
  last_order_at: string | null;
}

interface CustomerCartItem {
  productId: string;
  name: string;
  image: string;
  unitPrice: number;
  quantity: number;
  options: Record<string, string>;
}

interface CustomerOrder {
  id: string;
  status: string;
  payment_status: string;
  payment_method: string;
  delivery_method: string;
  address: Record<string, string>;
  subtotal: string | number;
  discount: string | number;
  total: string | number;
  coupon_code: string | null;
  tracking_code: string | null;
  created_at: string;
  items: Array<{
    productId: string;
    product: { name?: string };
    quantity: number;
    unitPrice: string | number;
  }>;
}

interface CustomerDetails {
  customer: Customer;
  cart: { items: CustomerCartItem[]; updated_at: string | null };
  orders: CustomerOrder[];
}

const date = (value: string | null) => (value ? new Date(value).toLocaleDateString('pt-BR') : '—');
const dateTime = (value: string | null) => (value ? new Date(value).toLocaleString('pt-BR') : '—');

const onlyDigits = (value: string) => value.replace(/\D/g, '');

const formatPhone = (value: string) => {
  const digits = onlyDigits(value).slice(0, 11);
  if (!digits) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
};

const formatCpf = (value: string) => {
  const digits = onlyDigits(value).slice(0, 11);
  if (!digits) return '';
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
};

const displayPhone = (value: string | null) => (value ? formatPhone(value) : '—');
const displayCpf = (value: string | null) => (value ? formatCpf(value) : '—');

const orderStatusLabels: Record<string, string> = {
  awaiting_payment: 'Aguardando pagamento',
  payment_confirmed: 'Pagamento confirmado',
  processing: 'Em preparação',
  shipped: 'Enviado',
  completed: 'Concluído',
  canceled: 'Cancelado',
};

const paymentStatusLabels: Record<string, string> = {
  demo_unpaid: 'Demonstrativo (não cobrado)',
  pending: 'Aguardando pagamento',
  partially_paid: 'Pago parcialmente',
  paid: 'Pago',
  overdue: 'Vencido',
  refunded: 'Reembolsado',
};

const paymentMethodLabels: Record<string, string> = {
  pix: 'Pix',
  card: 'Cartão',
  boleto: 'Boleto',
};

interface EditableFields {
  name: string;
  email: string;
  phone: string;
  cpf: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  cep: string;
}

const toEditable = (customer: Customer): EditableFields => ({
  name: customer.name ?? '',
  email: customer.email ?? '',
  phone: customer.phone ? formatPhone(customer.phone) : '',
  cpf: customer.cpf ? formatCpf(customer.cpf) : '',
  street: customer.address?.street ?? '',
  number: customer.address?.number ?? '',
  complement: customer.address?.complement ?? '',
  neighborhood: customer.address?.neighborhood ?? '',
  city: customer.address?.city ?? '',
  state: customer.address?.state ?? '',
  cep: customer.address?.cep ?? '',
});

const CustomerEditCard: React.FC<{
  customer: Customer;
  onSaved: (updated: Customer) => void;
  toastSuccess: (title: string, message?: string) => void;
  toastError: (title: string, message?: string) => void;
}> = ({ customer, onSaved, toastSuccess, toastError }) => {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<EditableFields>(() => toEditable(customer));

  useEffect(() => {
    setForm(toEditable(customer));
    setEditing(false);
  }, [customer]);

  const updateField = <K extends keyof EditableFields>(key: K, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handlePhoneChange = (value: string) => {
    const digits = onlyDigits(value).slice(0, 11);
    updateField('phone', formatPhone(digits));
  };

  const handleCpfChange = (value: string) => {
    const digits = onlyDigits(value).slice(0, 11);
    updateField('cpf', formatCpf(digits));
  };

  const handleCepChange = (value: string) => {
    const digits = onlyDigits(value).slice(0, 8);
    let formatted = '';
    if (digits.length > 5) formatted = `${digits.slice(0, 5)}-${digits.slice(5)}`;
    else formatted = digits;
    updateField('cep', formatted);
  };

  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: onlyDigits(form.phone) || null,
        cpf: onlyDigits(form.cpf) || null,
        address: {
          street: form.street.trim(),
          number: form.number.trim(),
          complement: form.complement.trim(),
          neighborhood: form.neighborhood.trim(),
          city: form.city.trim(),
          state: form.state.trim().toUpperCase().slice(0, 2),
          cep: onlyDigits(form.cep),
        },
      };
      const updated = await adminRequest<Customer>(`/api/admin/customers/${customer.id}`, {
        method: 'PATCH',
        body: payload,
      });
      toastSuccess('Dados atualizados', 'As informações do cliente foram salvas.');
      onSaved(updated);
      setEditing(false);
    } catch (error) {
      toastError('Não foi possível salvar', errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => {
    setForm(toEditable(customer));
    setEditing(false);
  };

  if (!editing) {
    return (
      <article className="rounded-xl border border-[#e8ebf1] bg-white p-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-bold text-[#142344]">Cadastro e contato</h3>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-[#4156b8] transition hover:bg-[#eef1fb]"
          >
            <span className="material-symbols-outlined text-[16px]">edit</span>
            Editar
          </button>
        </div>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-[#8992a4]">Nome</dt><dd className="text-right text-[#34415a]">{customer.name}</dd>
          <dt className="text-[#8992a4]">E-mail</dt><dd className="text-right text-[#34415a]">{customer.email}</dd>
          <dt className="text-[#8992a4]">Telefone</dt><dd className="text-right text-[#34415a]">{displayPhone(customer.phone)}</dd>
          <dt className="text-[#8992a4]">CPF</dt><dd className="text-right text-[#34415a]">{displayCpf(customer.cpf)}</dd>
          <dt className="text-[#8992a4]">Endereço</dt>
          <dd className="text-right text-[#34415a]">
            {[
              customer.address?.street,
              customer.address?.number,
              customer.address?.complement,
              customer.address?.neighborhood,
              [customer.address?.city, customer.address?.state].filter(Boolean).join(' - '),
              customer.address?.cep,
            ].filter(Boolean).join(', ') || 'Não informado'}
          </dd>
          <dt className="text-[#8992a4]">Situação</dt>
          <dd className={`text-right font-semibold ${customer.blocked ? 'text-red-700' : 'text-emerald-700'}`}>
            {customer.blocked ? 'Inativo' : 'Ativo'}
          </dd>
        </dl>
      </article>
    );
  }

  return (
    <article className="rounded-xl border border-[#e8ebf1] bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-bold text-[#142344]">Editar cadastro</h3>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={cancel}
            disabled={saving}
            className="rounded-lg px-3 py-1.5 text-xs font-semibold text-[#69758a] transition hover:bg-[#f1f3f7]"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="flex items-center gap-1.5 rounded-lg bg-[#4156b8] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#334599] disabled:opacity-60"
          >
            {saving && <span className="material-symbols-outlined animate-spin text-[14px]">progress_activity</span>}
            {saving ? 'Salvando...' : 'Salvar alterações'}
          </button>
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs font-semibold text-[#47536a]">
          Nome completo
          <input className={`${inputCls} !text-sm`} value={form.name} onChange={(e) => updateField('name', e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-[#47536a]">
          E-mail
          <input className={`${inputCls} !text-sm`} type="email" value={form.email} onChange={(e) => updateField('email', e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-[#47536a]">
          Telefone
          <input className={`${inputCls} !text-sm`} placeholder="(00) 00000-0000" value={form.phone} onChange={(e) => handlePhoneChange(e.target.value)} maxLength={15} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-[#47536a]">
          CPF
          <input className={`${inputCls} !text-sm`} placeholder="000.000.000-00" value={form.cpf} onChange={(e) => handleCpfChange(e.target.value)} maxLength={14} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-[#47536a]">
          CEP
          <input className={`${inputCls} !text-sm`} placeholder="00000-000" value={form.cep} onChange={(e) => handleCepChange(e.target.value)} maxLength={9} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-[#47536a]">
          Cidade / UF
          <div className="flex gap-2">
            <input className={`${inputCls} flex-1 !text-sm`} placeholder="Cidade" value={form.city} onChange={(e) => updateField('city', e.target.value)} />
            <input className={`${inputCls} w-20 !text-sm uppercase`} placeholder="UF" maxLength={2} value={form.state} onChange={(e) => updateField('state', e.target.value.toUpperCase())} />
          </div>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-[#47536a]">
          Rua
          <input className={`${inputCls} !text-sm`} value={form.street} onChange={(e) => updateField('street', e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-[#47536a]">
          Número / Complemento
          <div className="flex gap-2">
            <input className={`${inputCls} w-24 !text-sm`} placeholder="Nº" value={form.number} onChange={(e) => updateField('number', e.target.value)} />
            <input className={`${inputCls} flex-1 !text-sm`} placeholder="Complemento" value={form.complement} onChange={(e) => updateField('complement', e.target.value)} />
          </div>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-[#47536a]">
          Bairro
          <input className={`${inputCls} !text-sm`} value={form.neighborhood} onChange={(e) => updateField('neighborhood', e.target.value)} />
        </label>
      </div>
    </article>
  );
};

const CustomerDetailsModal: React.FC<{
  customer: Customer;
  details: CustomerDetails | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onToggleBlock: (customer: Customer) => void;
  onCustomerUpdated: (updated: Customer) => void;
  toastSuccess: (title: string, message?: string) => void;
  toastError: (title: string, message?: string) => void;
}> = ({ customer, details, loading, error, onClose, onToggleBlock, onCustomerUpdated, toastSuccess, toastError }) => {
  const handleSaved = (updated: Customer) => {
    onCustomerUpdated(updated);
  };

  return createPortal(
  <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#101a2c]/55 p-3 sm:p-6" role="presentation" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <section
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-details-title"
      className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-[#f7f8fb] shadow-2xl"
    >
      <header className="flex items-start justify-between gap-4 border-b border-[#e8ebf1] bg-white px-5 py-4 sm:px-7">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#8992a4]">Ficha do cliente</p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h2 id="customer-details-title" className="truncate text-xl font-black text-[#142344]">{customer.name}</h2>
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${customer.blocked ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>
              {customer.blocked ? 'Inativo' : 'Ativo'}
            </span>
          </div>
          <p className="truncate text-sm text-[#7b8497]">{customer.email}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleBlock(customer)}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition hover:cursor-pointer ${customer.blocked ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-red-50 text-red-700 hover:bg-red-100'}`}
          >
            <span className="material-symbols-outlined text-[16px]">{customer.blocked ? 'check_circle' : 'block'}</span>
            {customer.blocked ? 'Reativar' : 'Inativar'}
          </button>
          <button type="button" onClick={onClose} aria-label="Fechar detalhes do cliente" className="flex h-9 w-9 items-center justify-center rounded-lg text-[#69758a] hover:bg-[#f1f3f7]">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
      </header>

      <div className="overflow-y-auto p-4 sm:p-6">
        {loading ? (
          <p className="rounded-xl bg-white p-8 text-center text-sm text-[#7b8497]">Carregando ficha do cliente...</p>
        ) : error ? (
          <div className="rounded-xl border border-red-100 bg-white p-8 text-center">
            <p className="font-semibold text-red-700">Não foi possível carregar os detalhes.</p>
            <p className="mt-1 text-sm text-[#7b8497]">{error}</p>
          </div>
        ) : details ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                { label: 'Pedidos', value: String(details.customer.orders_count), icon: 'receipt_long' },
                { label: 'Total gasto', value: fmtBRL(Number(details.customer.total_spent)), icon: 'payments' },
                { label: 'Itens no carrinho', value: String(details.cart.items.reduce((sum, item) => sum + item.quantity, 0)), icon: 'shopping_cart' },
                { label: 'Cliente desde', value: date(details.customer.created_at), icon: 'calendar_month' },
              ].map((metric) => (
                <div key={metric.label} className="rounded-xl border border-[#e8ebf1] bg-white p-4">
                  <div className="flex items-center gap-2 text-[#8992a4]">
                    <span className="material-symbols-outlined text-[18px]">{metric.icon}</span>
                    <span className="text-[10px] font-bold uppercase tracking-wider">{metric.label}</span>
                  </div>
                  <p className="mt-2 text-lg font-bold text-[#142344]">{metric.value}</p>
                </div>
              ))}
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <CustomerEditCard
                customer={details.customer}
                onSaved={handleSaved}
                toastSuccess={toastSuccess}
                toastError={toastError}
              />

              <article className="rounded-xl border border-[#e8ebf1] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold text-[#142344]">Carrinho atual</h3>
                  <span className="text-[11px] text-[#8992a4]">
                    {details.cart.updated_at ? `Atualizado ${dateTime(details.cart.updated_at)}` : 'Sem carrinho salvo'}
                  </span>
                </div>
                {details.cart.items.length ? (
                  <div className="mt-3 divide-y divide-[#f0f2f6]">
                    {details.cart.items.map((item, index) => (
                      <div key={`${item.productId}-${index}`} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                        {item.image ? <img src={item.image} alt="" className="h-12 w-12 rounded-lg bg-[#f3f5f8] object-contain" /> : (
                          <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-[#f3f5f8] text-[#8992a4]"><span className="material-symbols-outlined">eyeglasses</span></span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[#34415a]">{item.name}</p>
                          <p className="text-xs text-[#8992a4]">
                            {Object.values(item.options).filter(Boolean).join(' · ') || 'Opções padrão'} · Qtd. {item.quantity}
                          </p>
                        </div>
                        <p className="whitespace-nowrap text-sm font-bold text-[#34415a]">{fmtBRL(item.unitPrice * item.quantity)}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-3 rounded-lg bg-[#f7f8fb] p-4 text-center text-sm text-[#8992a4]">Carrinho vazio.</p>
                )}
              </article>
            </div>

            <article className="rounded-xl border border-[#e8ebf1] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-[#142344]">Últimas compras</h3>
                <span className="text-xs text-[#8992a4]">Exibindo até 10 pedidos mais recentes</span>
              </div>
              {details.orders.length ? (
                <div className="mt-3 space-y-3">
                  {details.orders.map((order) => (
                    <div key={order.id} className="rounded-xl border border-[#edf0f5] p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wider text-[#8992a4]">Pedido #{order.id.slice(0, 8).toUpperCase()}</p>
                          <p className="mt-1 text-sm font-semibold text-[#34415a]">{dateTime(order.created_at)}</p>
                          <p className="mt-1 text-xs text-[#7b8497]">
                            {orderStatusLabels[order.status] || order.status} · {paymentStatusLabels[order.payment_status] || order.payment_status}
                            {' · '}{paymentMethodLabels[order.payment_method] || order.payment_method}
                            {' · '}{order.delivery_method === 'boutique' ? 'Retirada na loja' : 'Entrega'}
                          </p>
                        </div>
                        <p className="text-base font-black text-[#142344]">{fmtBRL(Number(order.total))}</p>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#69758a]">
                        {order.items.map((item, index) => (
                          <span key={`${item.productId}-${index}`}>{item.product?.name || item.productId} × {item.quantity}</span>
                        ))}
                        {order.coupon_code && <span>Cupom: {order.coupon_code}</span>}
                        {order.tracking_code && <span>Rastreio: {order.tracking_code}</span>}
                        {Number(order.discount) > 0 && <span>Desconto: {fmtBRL(Number(order.discount))}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 rounded-lg bg-[#f7f8fb] p-4 text-center text-sm text-[#8992a4]">Este cliente ainda não tem pedidos.</p>
              )}
            </article>
          </div>
        ) : null}
      </div>
    </section>
  </div>,
  document.body,
  );
};

const csvCell = (value: string | number) => {
  const text = String(value);
  // Evita que planilhas interpretem o conteúdo como fórmula
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

type Segment = 'all' | 'buyers' | 'repeat' | 'noOrders' | 'new' | 'blocked';
type SortKey = 'name' | 'orders' | 'spent' | 'last' | 'created';
type Recency = 'all' | '30' | '90' | 'old' | 'never';

const DAY = 86_400_000;
const daysAgo = (value: string | null) => (value ? Math.floor((Date.now() - new Date(value).getTime()) / DAY) : null);
const relative = (value: string | null) => {
  const days = daysAgo(value);
  if (days === null) return '—';
  if (days <= 0) return 'hoje';
  if (days === 1) return 'ontem';
  if (days < 30) return `há ${days} dias`;
  if (days < 365) return `há ${Math.floor(days / 30)} ${Math.floor(days / 30) === 1 ? 'mês' : 'meses'}`;
  return `há ${Math.floor(days / 365)} ${Math.floor(days / 365) === 1 ? 'ano' : 'anos'}`;
};
const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?';

const SEGMENTS: { key: Segment; label: string; match: (c: Customer) => boolean }[] = [
  { key: 'all', label: 'Todos', match: () => true },
  { key: 'buyers', label: 'Compradores', match: (c) => c.orders_count > 0 },
  { key: 'repeat', label: 'Recorrentes', match: (c) => c.orders_count >= 2 },
  { key: 'noOrders', label: 'Sem compras', match: (c) => c.orders_count === 0 },
  { key: 'new', label: 'Novos (30 dias)', match: (c) => (daysAgo(c.created_at) ?? 999) <= 30 },
  { key: 'blocked', label: 'Bloqueados', match: (c) => c.blocked },
];

const RECENCY_OPTIONS: { value: Recency; label: string }[] = [
  { value: 'all', label: 'Qualquer data de compra' },
  { value: '30', label: 'Comprou nos últimos 30 dias' },
  { value: '90', label: 'Comprou nos últimos 90 dias' },
  { value: 'old', label: 'Sem comprar há mais de 90 dias' },
  { value: 'never', label: 'Nunca comprou' },
];

const KpiTile: React.FC<{ icon: string; label: string; value: string; hint: string }> = ({ icon, label, value, hint }) => (
  <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-[#e9edf3] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
    <div className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#eef1fc] text-[#4156b8]">
        <span className="material-symbols-outlined text-[18px]">{icon}</span>
      </span>
      <p className="truncate text-[13px] font-semibold text-[#4a5671]">{label}</p>
    </div>
    <div>
      <p className="truncate text-[26px] font-extrabold leading-none tracking-tight text-[#0b1736] tabular-nums">{value}</p>
      <p className="mt-2 truncate text-[11px] text-[#8a93a8]">{hint}</p>
    </div>
  </div>
);

/* Ficha completa do cliente aberta de outra tela (Avisos de produtos), só com o id */
export const CustomerSheet: React.FC<{ customerId: string; onClose: () => void; onChanged: () => void }> = ({ customerId, onClose, onChanged }) => {
  const toast = useToast();
  const [details, setDetails] = useState<CustomerDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    adminRequest<CustomerDetails>(`/api/admin/customers/${customerId}`)
      .then((result) => { if (active) setDetails(result); })
      .catch((reason) => { if (active) setError(errorMessage(reason)); });
    return () => { active = false; };
  }, [customerId]);

  const customer = details?.customer;
  const update = (next: Customer) => {
    setDetails((current) => (current ? { ...current, customer: next } : current));
    onChanged();
  };
  const toggleBlock = async () => {
    if (!customer) return;
    setBusy(true);
    try {
      await adminRequest(`/api/admin/customers/${customer.id}`, { method: 'PATCH', body: { blocked: !customer.blocked } });
      toast.success(customer.blocked ? 'Cliente reativado' : 'Cliente inativado', customer.email);
      update({ ...customer, blocked: !customer.blocked });
      setConfirming(false);
    } catch (reason) {
      toast.error('Não foi possível atualizar o cliente', errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  if (!customer) {
    return (
      <Modal title="Ficha do cliente" onClose={onClose}>
        <p className={`text-center text-sm ${error ? 'text-red-700' : 'text-[#69758a]'}`}>{error ?? 'Carregando ficha do cliente...'}</p>
      </Modal>
    );
  }
  return (
    <>
      <CustomerDetailsModal
        customer={customer}
        details={details}
        loading={false}
        error={null}
        onClose={onClose}
        onToggleBlock={() => setConfirming(true)}
        onCustomerUpdated={update}
        toastSuccess={toast.success}
        toastError={toast.error}
      />
      {confirming && (
        <ConfirmDialog
          title={customer.blocked ? 'Reativar cliente?' : 'Inativar cliente?'}
          heading={customer.blocked ? 'O cliente voltará a comprar' : 'O cliente perderá o acesso'}
          message={customer.blocked ? 'A conta poderá entrar na loja e fazer pedidos novamente.' : 'A conta será desconectada e não poderá entrar nem fazer novos pedidos. Pedidos existentes são mantidos.'}
          subjectLabel="Cliente selecionado"
          subject={`${customer.name} · ${customer.email}`}
          confirmLabel={customer.blocked ? 'Reativar cliente' : 'Inativar cliente'}
          cancelLabel="Cancelar"
          icon={customer.blocked ? 'check_circle' : 'block'}
          danger={!customer.blocked}
          busy={busy}
          onConfirm={() => void toggleBlock()}
          onClose={() => setConfirming(false)}
        />
      )}
    </>
  );
};

export const CustomersTab: React.FC = () => {
  const toast = useToast();
  const [customers, setCustomers] = useState<Customer[] | null>(null);
  const [search, setSearch] = useState('');
  const [segment, setSegment] = useState<Segment>('all');
  const [uf, setUf] = useState('all');
  const [recency, setRecency] = useState<Recency>('all');
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'created', dir: 'desc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [target, setTarget] = useState<Customer | null>(null);
  const [detailsCustomer, setDetailsCustomer] = useState<Customer | null>(null);
  const [details, setDetails] = useState<CustomerDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await adminRequest<{ customers: Customer[] }>('/api/admin/customers');
      setCustomers(result.customers);
    } catch (error) {
      toast.error('Não foi possível carregar os clientes', errorMessage(error));
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const list = useMemo(() => customers ?? [], [customers]);
  const counts = useMemo(() => Object.fromEntries(SEGMENTS.map((s) => [s.key, list.filter(s.match).length])), [list]);
  const ufOptions = useMemo(
    () => [...new Set(list.map((c) => (c.address?.state || '').toUpperCase()).filter(Boolean))].sort(),
    [list],
  );
  const maxSpent = useMemo(() => Math.max(...list.map((c) => c.total_spent), 0), [list]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const digits = term.replace(/\D/g, '');
    const active = SEGMENTS.find((s) => s.key === segment) || SEGMENTS[0];
    const rows = list.filter((customer) => {
      if (!active.match(customer)) return false;
      if (uf !== 'all' && (customer.address?.state || '').toUpperCase() !== uf) return false;
      const last = daysAgo(customer.last_order_at);
      if (recency === '30' && (last === null || last > 30)) return false;
      if (recency === '90' && (last === null || last > 90)) return false;
      if (recency === 'old' && (last === null || last <= 90)) return false;
      if (recency === 'never' && last !== null) return false;
      if (!term) return true;
      return (
        customer.name.toLowerCase().includes(term) ||
        customer.email.toLowerCase().includes(term) ||
        (customer.address?.city || '').toLowerCase().includes(term) ||
        (digits.length > 2 && `${customer.cpf ?? ''}${customer.phone ?? ''}`.replace(/\D/g, '').includes(digits))
      );
    });
    const dir = sort.dir === 'asc' ? 1 : -1;
    const time = (value: string | null) => (value ? new Date(value).getTime() : 0);
    return rows.sort((a, b) => {
      switch (sort.key) {
        case 'name': return dir * a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
        case 'orders': return dir * (a.orders_count - b.orders_count) || b.total_spent - a.total_spent;
        case 'spent': return dir * (a.total_spent - b.total_spent);
        case 'last': return dir * (time(a.last_order_at) - time(b.last_order_at));
        default: return dir * (time(a.created_at) - time(b.created_at));
      }
    });
  }, [list, search, segment, uf, recency, sort]);

  useEffect(() => { setPage(1); }, [search, segment, uf, recency, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const hasFilters = !!search || uf !== 'all' || recency !== 'all';

  const toggleSort = (key: SortKey) => setSort((current) => (current.key === key
    ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
    : { key, dir: key === 'name' ? 'asc' : 'desc' }));

  const SortHeader: React.FC<{ k: SortKey; label: string; align?: 'left' | 'right'; className?: string }> = ({ k, label, align = 'left', className = '' }) => {
    const active = sort.key === k;
    return (
      <th className={`px-3 py-2.5 font-semibold ${align === 'right' ? 'text-right' : ''} ${className}`} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
        <button
          type="button"
          onClick={() => toggleSort(k)}
          className={`inline-flex items-center gap-0.5 uppercase tracking-wider transition-colors cursor-pointer ${active ? 'text-[#4156b8]' : 'hover:text-[#4156b8]'}`}
          title="Ordenar"
        >
          {label}
          <span className={`material-symbols-outlined text-[15px] ${active ? '' : 'opacity-40'}`}>
            {active ? (sort.dir === 'desc' ? 'arrow_downward' : 'arrow_upward') : 'swap_vert'}
          </span>
        </button>
      </th>
    );
  };

  const openDetails = async (customer: Customer) => {
    setDetailsCustomer(customer);
    setDetails(null);
    setDetailsError(null);
    setDetailsLoading(true);
    try {
      const result = await adminRequest<CustomerDetails>(`/api/admin/customers/${customer.id}`);
      setDetails(result);
    } catch (error) {
      const message = errorMessage(error);
      setDetailsError(message);
      toast.error('Não foi possível carregar a ficha do cliente', message);
    } finally {
      setDetailsLoading(false);
    }
  };

  const stats = useMemo(() => {
    const buyers = list.filter((customer) => customer.orders_count > 0);
    const repeat = list.filter((customer) => customer.orders_count >= 2).length;
    const revenue = list.reduce((sum, customer) => sum + customer.total_spent, 0);
    const recent = list.filter((customer) => (daysAgo(customer.created_at) ?? 999) <= 30).length;
    return {
      total: list.length,
      recent,
      buyers: buyers.length,
      buyerRate: list.length ? (buyers.length / list.length) * 100 : 0,
      repeat,
      repeatRate: buyers.length ? (repeat / buyers.length) * 100 : 0,
      avgSpent: buyers.length ? revenue / buyers.length : 0,
      revenue,
    };
  }, [list]);

  const toggleBlock = async () => {
    if (!target) return;
    const blocked = !target.blocked;
    setBusy(true);
    try {
      await adminRequest(`/api/admin/customers/${target.id}`, { method: 'PATCH', body: { blocked } });
      toast.success(blocked ? 'Cliente inativado' : 'Cliente reativado', target.email);
      setTarget(null);
      await load();
      if (detailsCustomer && detailsCustomer.id === target.id) {
        setDetailsCustomer((prev) => (prev ? { ...prev, blocked } : prev));
        setDetails((prev) => (prev ? { ...prev, customer: { ...prev.customer, blocked } } : prev));
      }
    } catch (error) {
      toast.error('Não foi possível atualizar o cliente', errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    const header = ['Nome', 'E-mail', 'Telefone', 'CPF', 'Cidade', 'UF', 'Pedidos', 'Total gasto', 'Último pedido', 'Cliente desde', 'Situação'];
    const rows = filtered.map((customer) => [
      customer.name,
      customer.email,
      customer.phone ?? '',
      customer.cpf ?? '',
      customer.address?.city ?? '',
      customer.address?.state ?? '',
      customer.orders_count,
      customer.total_spent.toFixed(2).replace('.', ','),
      date(customer.last_order_at),
      date(customer.created_at),
      customer.blocked ? 'Bloqueado' : 'Ativo',
    ]);
    const csv = `﻿${[header, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n')}`;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `clientes-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success('Lista exportada', `${filtered.length} cliente(s) no arquivo CSV.`);
  };

  const syncHistory = async () => {
    setSyncing(true);
    try {
      const result = await adminRequest<{ queued: { customers: number; carts: number; orders: number } }>(
        '/api/admin/integrations/sync',
        { method: 'POST' },
      );
      toast.success(
        'Sincronização iniciada',
        `${result.queued.customers} clientes, ${result.queued.carts} carrinhos e ${result.queued.orders} pedidos enfileirados para o CRM.`,
      );
    } catch (error) {
      toast.error('Não foi possível sincronizar com o CRM', errorMessage(error));
    } finally {
      setSyncing(false);
    }
  };

  const actionBtn = 'flex items-center gap-1.5 rounded-xl border border-[#dfe4ec] bg-white px-3.5 py-2 text-xs font-bold text-[#4a5671] transition hover:border-[#4156b8] hover:text-[#4156b8] disabled:opacity-50 cursor-pointer';

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[#142344]">Clientes</h1>
          <p className="mt-1 text-sm text-[#7b8495]">Quem criou conta na loja. Clique em um cliente para ver a ficha, o carrinho e as compras.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={actionBtn} onClick={() => void syncHistory()} disabled={syncing}>
            <span className={`material-symbols-outlined text-[17px] ${syncing ? 'animate-spin' : ''}`}>sync</span>
            {syncing ? 'Enfileirando...' : 'Sincronizar CRM'}
          </button>
          <button type="button" className={actionBtn} onClick={exportCsv} disabled={!filtered.length}>
            <span className="material-symbols-outlined text-[17px]">download</span>
            Exportar {filtered.length !== list.length ? `${filtered.length} ` : ''}CSV
          </button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile icon="group" label="Clientes" value={stats.total.toLocaleString('pt-BR')} hint={`${stats.recent.toLocaleString('pt-BR')} novos nos últimos 30 dias`} />
        <KpiTile icon="shopping_bag" label="Compradores" value={stats.buyers.toLocaleString('pt-BR')} hint={`${stats.buyerRate.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}% dos cadastros já compraram`} />
        <KpiTile icon="repeat" label="Recorrentes" value={stats.repeat.toLocaleString('pt-BR')} hint={`${stats.repeatRate.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}% dos compradores voltaram`} />
        <KpiTile icon="payments" label="Gasto médio por comprador" value={fmtBRL(stats.avgSpent)} hint={`${fmtBRL(stats.revenue)} no total`} />
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#e7ebf1] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        {/* Segmentos */}
        <div className="flex gap-1 overflow-x-auto border-b border-[#eef0f4] px-3 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist">
          {SEGMENTS.map((s) => (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={segment === s.key}
              onClick={() => setSegment(s.key)}
              className={`relative flex shrink-0 items-center gap-2 px-3 pb-3 pt-2 text-[13px] font-semibold transition-colors cursor-pointer ${
                segment === s.key ? 'text-[#0b1736]' : 'text-[#7b8495] hover:text-[#0b1736]'
              }`}
            >
              {s.label}
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${segment === s.key ? 'bg-[#0b1736] text-white' : 'bg-[#f1f3f8] text-[#7b8495]'}`}>
                {counts[s.key] || 0}
              </span>
              {segment === s.key && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-[#4156b8]" />}
            </button>
          ))}
        </div>

        {/* Busca e filtros */}
        <div className="flex flex-col gap-2 border-b border-[#eef0f4] p-3 lg:flex-row lg:items-center">
          <label className="relative flex-1">
            <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[19px] text-[#a3abbd]">search</span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, e-mail, CPF, telefone ou cidade"
              aria-label="Buscar clientes"
              className="w-full rounded-xl border border-[#e1e6f0] bg-[#fafbfd] py-2.5 pl-10 pr-3 text-sm text-[#0b1736] placeholder:text-[#a3abbd] focus:border-[#4156b8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4156b8]/15"
            />
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="sm:w-48">
              <CustomSelect
                value={uf}
                onChange={setUf}
                aria-label="Estado"
                options={[{ value: 'all', label: 'Todos os estados' }, ...ufOptions.map((value) => ({ value, label: value }))]}
              />
            </div>
            <div className="sm:w-64">
              <CustomSelect value={recency} onChange={(value) => setRecency(value as Recency)} aria-label="Última compra" options={RECENCY_OPTIONS} />
            </div>
          </div>
        </div>

        {!customers ? (
          <div className="divide-y divide-[#f1f3f8]">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex animate-pulse items-center gap-4 px-5 py-4">
                <div className="h-10 w-10 rounded-full bg-[#f1f3f8]" />
                <div className="h-10 flex-1 rounded-lg bg-[#f1f3f8]" />
                <div className="h-6 w-24 rounded-full bg-[#f1f3f8]" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#f3f5f9]">
              <span className="material-symbols-outlined text-[24px] text-[#a3abbd]">{list.length ? 'search_off' : 'group'}</span>
            </span>
            <p className="mt-3 font-bold text-[#142344]">{list.length ? 'Nenhum cliente encontrado' : 'Nenhum cliente ainda'}</p>
            <p className="mt-1 text-sm text-[#7b8495]">{list.length ? 'Mude a aba, a busca ou os filtros.' : 'Os cadastros feitos na loja aparecem aqui.'}</p>
            {hasFilters && (
              <button type="button" onClick={() => { setSearch(''); setUf('all'); setRecency('all'); }} className="mt-4 text-sm font-bold text-[#4156b8] hover:underline cursor-pointer">
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          <>
            <table className="hidden w-full text-[13px] lg:table">
              <thead>
                <tr className="border-b border-[#eef0f4] bg-[#fafbfd] text-left text-[11px] uppercase tracking-wider text-[#8a93a8]">
                  <SortHeader k="name" label="Cliente" className="pl-5" />
                  <th className="px-3 py-2.5 font-semibold">Contato</th>
                  <SortHeader k="orders" label="Pedidos" align="right" />
                  <SortHeader k="spent" label="Total gasto" align="right" />
                  <SortHeader k="last" label="Última compra" />
                  <SortHeader k="created" label="Cliente desde" />
                  <th className="px-5 py-2.5 font-semibold">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f1f3f8]">
                {visible.map((customer) => (
                  <tr
                    key={customer.id}
                    onClick={() => void openDetails(customer)}
                    className={`group cursor-pointer transition-colors hover:bg-[#f8f9fd] ${customer.blocked ? 'opacity-60' : ''}`}
                  >
                    <td className="py-3 pl-5 pr-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#eef1fc] text-[13px] font-bold text-[#4156b8]">
                          {initials(customer.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 truncate font-semibold text-[#0b1736] group-hover:text-[#4156b8]">
                            <span className="truncate">{customer.name}</span>
                            {customer.guest && (
                              <span className="shrink-0 rounded-full bg-[#f1f3f8] px-1.5 py-0.5 text-[10px] font-bold text-[#4a5671]">Sem conta</span>
                            )}
                            {customer.orders_count >= 2 && (
                              <span className="shrink-0 rounded-full bg-[#eef1fc] px-1.5 py-0.5 text-[10px] font-bold text-[#4156b8]">Recorrente</span>
                            )}
                          </p>
                          <p className="truncate text-[11px] text-[#8a93a8]">{customer.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-[#4a5671]">{displayPhone(customer.phone)}</p>
                      <p className="text-[11px] text-[#8a93a8]">{[customer.address?.city, customer.address?.state].filter(Boolean).join(' / ') || 'Sem endereço'}</p>
                    </td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums text-[#0b1736]">{customer.orders_count}</td>
                    <td className="px-3 py-3 text-right">
                      <p className="font-bold tabular-nums text-[#0b1736]">{fmtBRL(customer.total_spent)}</p>
                      {maxSpent > 0 && customer.total_spent > 0 && (
                        <span className="ml-auto mt-1 block h-1 w-20 overflow-hidden rounded-full bg-[#f1f3f8]">
                          <span className="block h-full rounded-full bg-[#4156b8]" style={{ width: `${(customer.total_spent / maxSpent) * 100}%` }} />
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-[#4a5671]">{relative(customer.last_order_at)}</p>
                      {customer.last_order_at && <p className="text-[11px] text-[#8a93a8]">{date(customer.last_order_at)}</p>}
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-[#4a5671]">{date(customer.created_at)}</p>
                      <p className="text-[11px] text-[#8a93a8]">{relative(customer.created_at)}</p>
                    </td>
                    <td className="px-5 py-3">
                      <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset ${
                        customer.blocked ? 'bg-red-50 text-red-700 ring-red-200' : 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                      }`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${customer.blocked ? 'bg-red-500' : 'bg-emerald-500'}`} />
                        {customer.blocked ? 'Bloqueado' : 'Ativo'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Celular: ordenação por seletor e cartões */}
            <div className="border-b border-[#eef0f4] p-3 lg:hidden">
              <CustomSelect
                value={`${sort.key}:${sort.dir}`}
                onChange={(value) => { const [key, dir] = value.split(':'); setSort({ key: key as SortKey, dir: dir as 'asc' | 'desc' }); }}
                aria-label="Ordenar"
                options={[
                  { value: 'created:desc', label: 'Cadastro mais recente' },
                  { value: 'spent:desc', label: 'Quem mais gastou' },
                  { value: 'orders:desc', label: 'Mais pedidos' },
                  { value: 'last:desc', label: 'Compra mais recente' },
                  { value: 'name:asc', label: 'Nome (A-Z)' },
                ]}
              />
            </div>
            <ul className="divide-y divide-[#f1f3f8] lg:hidden">
              {visible.map((customer) => (
                <li key={customer.id}>
                  <button type="button" onClick={() => void openDetails(customer)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-[#f8f9fd] cursor-pointer">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#eef1fc] text-[13px] font-bold text-[#4156b8]">{initials(customer.name)}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-semibold text-[#0b1736]">{customer.name}</span>
                        <span className="shrink-0 text-[13px] font-bold tabular-nums text-[#0b1736]">{fmtBRL(customer.total_spent)}</span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-[#8a93a8]">
                        {customer.orders_count} {customer.orders_count === 1 ? 'pedido' : 'pedidos'} · última compra {relative(customer.last_order_at)}{customer.guest ? ' · Sem conta' : ''}{customer.blocked ? ' · Bloqueado' : ''}
                      </p>
                    </div>
                    <span className="material-symbols-outlined text-[20px] text-[#c3c9d6]">chevron_right</span>
                  </button>
                </li>
              ))}
            </ul>

            <div className="px-4 pb-3">
              <Pagination page={currentPage} pageSize={pageSize} total={filtered.length} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
            </div>
          </>
        )}
      </div>

      {detailsCustomer && (
        <CustomerDetailsModal
          customer={detailsCustomer}
          details={details}
          loading={detailsLoading}
          error={detailsError}
          onClose={() => setDetailsCustomer(null)}
          onToggleBlock={(customer) => setTarget(customer)}
          onCustomerUpdated={(updated) => {
            setDetails((prev) => (prev ? { ...prev, customer: updated } : prev));
            setDetailsCustomer(updated);
            void load();
          }}
          toastSuccess={toast.success}
          toastError={toast.error}
        />
      )}
      {target && (
        <ConfirmDialog
          title={target.blocked ? 'Reativar cliente?' : 'Inativar cliente?'}
          heading={target.blocked ? 'O cliente voltará a comprar' : 'O cliente perderá o acesso'}
          message={target.blocked ? 'A conta poderá entrar na loja e fazer pedidos novamente.' : 'A conta será desconectada e não poderá entrar nem fazer novos pedidos. Pedidos existentes são mantidos.'}
          subjectLabel="Cliente selecionado"
          subject={`${target.name} · ${target.email}`}
          confirmLabel={target.blocked ? 'Reativar cliente' : 'Inativar cliente'}
          cancelLabel="Cancelar"
          icon={target.blocked ? 'check_circle' : 'block'}
          danger={!target.blocked}
          busy={busy}
          onConfirm={() => void toggleBlock()}
          onClose={() => setTarget(null)}
        />
      )}
    </section>
  );
};
