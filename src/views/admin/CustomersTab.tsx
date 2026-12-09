import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CustomSelect } from '../../components/CustomSelect';
import { useToast } from '../../components/ToastContext';
import { adminRequest, errorMessage } from '../../lib/adminApi';
import { ConfirmDialog } from './controls';
import { Card, fmtBRL, ghostBtn, inputCls, Pagination } from './ui';

interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  cpf: string | null;
  address: Record<string, string>;
  blocked: boolean;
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

type Filter = 'all' | 'buyers' | 'noOrders' | 'blocked';

const FILTERS = [
  { value: 'all' as Filter, label: 'Todos os clientes' },
  { value: 'buyers' as Filter, label: 'Com pedidos' },
  { value: 'noOrders' as Filter, label: 'Sem pedidos' },
  { value: 'blocked' as Filter, label: 'Bloqueados' },
];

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
                          <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-[#f3f5f8] text-[#8992a4]"><span className="material-symbols-outlined">glasses</span></span>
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

export const CustomersTab: React.FC = () => {
  const toast = useToast();
  const [customers, setCustomers] = useState<Customer[] | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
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

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const digits = term.replace(/\D/g, '');
    return (customers ?? []).filter((customer) => {
      if (filter === 'buyers' && customer.orders_count === 0) return false;
      if (filter === 'noOrders' && customer.orders_count > 0) return false;
      if (filter === 'blocked' && !customer.blocked) return false;
      if (!term) return true;
      return (
        customer.name.toLowerCase().includes(term) ||
        customer.email.toLowerCase().includes(term) ||
        (digits.length > 2 && `${customer.cpf ?? ''}${customer.phone ?? ''}`.replace(/\D/g, '').includes(digits))
      );
    });
  }, [customers, search, filter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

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
    const list = customers ?? [];
    return {
      total: list.length,
      buyers: list.filter((customer) => customer.orders_count > 0).length,
      blocked: list.filter((customer) => customer.blocked).length,
      revenue: list.reduce((sum, customer) => sum + customer.total_spent, 0),
    };
  }, [customers]);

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
    const header = ['Nome', 'E-mail', 'Telefone', 'CPF', 'Cidade', 'UF', 'Pedidos', 'Total gasto', 'Cliente desde', 'Situação'];
    const rows = filtered.map((customer) => [
      customer.name,
      customer.email,
      customer.phone ?? '',
      customer.cpf ?? '',
      customer.address?.city ?? '',
      customer.address?.state ?? '',
      customer.orders_count,
      customer.total_spent.toFixed(2).replace('.', ','),
      date(customer.created_at),
      customer.blocked ? 'Bloqueado' : 'Ativo',
    ]);
    const csv = `\uFEFF${[header, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n')}`;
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

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Clientes', value: String(stats.total), icon: 'group' },
          { label: 'Com pedidos', value: String(stats.buyers), icon: 'shopping_bag' },
          { label: 'Bloqueados', value: String(stats.blocked), icon: 'block' },
          { label: 'Receita de clientes', value: fmtBRL(stats.revenue), icon: 'payments' },
        ].map((item) => (
          <div key={item.label} className="flex items-center gap-3 rounded-2xl border border-[#e8ebf1] bg-white p-4">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#eef1fb] text-[#4156b8]">
              <span className="material-symbols-outlined text-[21px]">{item.icon}</span>
            </span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8992a4]">{item.label}</p>
              <p className="text-lg font-bold text-[#142344]">{item.value}</p>
            </div>
          </div>
        ))}
      </div>

      <Card
        title="Clientes cadastrados"
        subtitle="Quem criou conta na loja. Consulte carrinhos e compras, bloqueie contas ou sincronize o histórico com o CRM."
        action={(
          <div className="flex flex-wrap gap-2">
            <button type="button" className={ghostBtn} onClick={() => void syncHistory()} disabled={syncing}>
              <span className="material-symbols-outlined text-[18px]">{syncing ? 'sync' : 'sync_alt'}</span>
              {syncing ? 'Enfileirando...' : 'Sincronizar CRM'}
            </button>
            <button type="button" className={ghostBtn} onClick={exportCsv} disabled={!filtered.length}>
              <span className="material-symbols-outlined text-[18px]">download</span>Exportar CSV
            </button>
          </div>
        )}
      >
        <div className="mb-4 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[19px] text-[#8a8d96]">search</span>
            <input
              className={`${inputCls} pl-10`}
              placeholder="Buscar por nome, e-mail, CPF ou telefone"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              aria-label="Buscar clientes"
            />
          </div>
          <CustomSelect className="sm:w-52 !h-[38px] !min-h-[38px] !rounded-lg !px-3 !py-2 !border-[#c6c5d0]" value={filter} options={FILTERS} onChange={(value) => { setFilter(value); setPage(1); }} aria-label="Filtrar clientes" />
        </div>

        {!customers ? (
          <p className="py-8 text-center text-sm text-[#7b8497]">Carregando clientes...</p>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center">
            <span className="material-symbols-outlined text-4xl text-[#a2acbd]">group_off</span>
            <p className="mt-2 font-semibold text-[#142344]">Nenhum cliente encontrado</p>
            <p className="mt-1 text-sm text-[#7b8497]">{customers.length ? 'Ajuste a busca ou o filtro.' : 'Os cadastros feitos na loja aparecerão aqui.'}</p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#edf0f5] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8992a4]">
                    <th className="py-2 pr-3">Cliente</th>
                    <th className="px-3 py-2">Contato</th>
                    <th className="px-3 py-2 text-right">Pedidos</th>
                    <th className="px-3 py-2 text-right">Total gasto</th>
                    <th className="px-3 py-2">Cadastro</th>
                    <th className="px-3 py-2">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((customer) => (
                    <tr
                      key={customer.id}
                      onClick={() => void openDetails(customer)}
                      className="cursor-pointer border-b border-[#f1f3f7] last:border-0 transition hover:bg-[#f7f8fb]"
                    >
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-[#24324b]">{customer.name}</p>
                        <p className="text-xs text-[#7b8497]">{customer.email}</p>
                      </td>
                      <td className="px-3 py-3 text-xs text-[#47536a]">
                        <p>{customer.phone || '—'}</p>
                        <p className="text-[#8992a4]">{[customer.address?.city, customer.address?.state].filter(Boolean).join(' - ') || 'Sem endereço'}</p>
                      </td>
                      <td className="px-3 py-3 text-right text-[#47536a]">
                        {customer.orders_count}
                        {customer.last_order_at && <p className="text-[11px] text-[#8992a4]">último: {date(customer.last_order_at)}</p>}
                      </td>
                      <td className="px-3 py-3 text-right font-semibold text-[#24324b]">{fmtBRL(customer.total_spent)}</td>
                      <td className="px-3 py-3 text-xs text-[#7b8497]">{date(customer.created_at)}</td>
                      <td className="px-3 py-3">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${customer.blocked ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>
                          {customer.blocked ? 'Inativo' : 'Ativo'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={currentPage} pageSize={pageSize} total={filtered.length} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
          </>
        )}
      </Card>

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
    </div>
  );
};
