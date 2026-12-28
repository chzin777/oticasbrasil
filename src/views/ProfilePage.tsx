import React, { useEffect, useState } from 'react';
import { withOffer } from '../lib/promotions';
import { useNavigate } from '../lib/navigation';
import { CustomerData, AddressData, OrderItem } from '../types';
import { CATALOG_PRODUCTS } from '../lib/siteStore';
import { useWishlist } from '../components/WishlistContext';
import { useToast } from '../components/ToastContext';
import { ProfileOrders } from '../components/ProfileOrders';
import { SavedCardsManager } from '../components/SavedCardsManager';
import { cepDigits, formatCep, lookupCepAddress } from '../lib/cep';
import { productPath } from '../lib/productUrl';
import { photo } from '../lib/photo';

interface ProfilePageProps {
  customer: CustomerData;
  address: AddressData;
  cartItems: OrderItem[];
  onUpdateCustomer: (updated: Partial<CustomerData>) => void;
  onUpdateAddress: (address: AddressData) => void;
  onOpenCart: () => void;
  onUpdateCartQuantity: (id: string, delta: number) => void;
  onCheckout: () => void;
  onLogout: () => void;
}

type Tab = 'resumo' | 'pedidos' | 'sacola' | 'favoritos' | 'dados' | 'endereco' | 'seguranca';

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: 'resumo', label: 'Resumo', icon: 'space_dashboard' },
  { key: 'pedidos', label: 'Minhas compras', icon: 'receipt_long' },
  { key: 'sacola', label: 'Sacola', icon: 'shopping_bag' },
  { key: 'favoritos', label: 'Favoritos', icon: 'favorite' },
  { key: 'dados', label: 'Dados pessoais', icon: 'person' },
  { key: 'endereco', label: 'Endereço', icon: 'location_on' },
  { key: 'seguranca', label: 'Segurança', icon: 'lock' },
];

const fmt = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const inputCls =
  'w-full bg-white border border-[#dfe3ea] rounded-xl px-4 py-3 text-sm text-[#191c1e] placeholder:text-[#9ca3af] focus:outline-none focus:border-[#061748] focus:ring-2 focus:ring-[#061748]/10 transition-all disabled:bg-[#f6f7f9] disabled:text-[#4b5563] disabled:border-transparent disabled:cursor-default';

const primaryBtn =
  'inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-[#061748] text-white hover:bg-[#0a2060] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed';
const ghostBtn =
  'inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-[#061748] border border-[#dfe3ea] hover:border-[#061748] hover:bg-[#f6f7fb] transition-all cursor-pointer';

/* Fica fora do componente: definido dentro, o input era recriado a cada letra e perdia o foco */
const Field = ({ label, value, onChange, disabled, span = '', type = 'text', placeholder = '', autoComplete, onBlur, inputMode }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  span?: string;
  type?: string;
  placeholder?: string;
  autoComplete?: string;
  onBlur?: () => void;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
}) => (
  <label className={`block ${span}`}>
    <span className="text-xs font-semibold text-[#4b5563] mb-1.5 block">{label}</span>
    <input
      type={type}
      className={inputCls}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      placeholder={disabled ? '—' : placeholder}
      autoComplete={autoComplete}
      inputMode={inputMode}
    />
  </label>
);

const SectionHeader = ({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) => (
  <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
    <div className="min-w-0">
      <h2 className="text-xl font-bold text-[#061748]">{title}</h2>
      {subtitle && <p className="text-sm text-[#6b7280] mt-1">{subtitle}</p>}
    </div>
    {action}
  </div>
);

interface AccountInfo {
  hasPassword: boolean;
  googleLinked: boolean;
  loginMethod?: 'google' | 'password';
  createdAt: string | null;
}

interface CustomerStatus {
  orderCount: number;
  lastOrderAt: string | null;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  customer,
  address,
  cartItems,
  onUpdateCustomer,
  onUpdateAddress,
  onOpenCart,
  onUpdateCartQuantity,
  onCheckout,
  onLogout,
}) => {
  const navigate = useNavigate();
  const toast = useToast();
  const { ids, remove } = useWishlist();
  // Links dos e-mails abrem direto uma aba: /minha-conta?aba=pedidos
  const [tab, setTab] = useState<Tab>(() => {
    const requested = new URLSearchParams(window.location.search).get('aba');
    return TABS.some((t) => t.key === requested) ? requested as Tab : 'resumo';
  });
  const [editing, setEditing] = useState(false);
  const [draftCustomer, setDraftCustomer] = useState(customer);
  const [draftAddress, setDraftAddress] = useState(address);
  const [saving, setSaving] = useState(false);
  const [accountInfo, setAccountInfo] = useState<AccountInfo | null>(null);
  const [status, setStatus] = useState<CustomerStatus | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/account', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AccountInfo | null) => { if (!cancelled && data) setAccountInfo(data); })
      .catch(() => {});
    fetch('/api/customer/status', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: CustomerStatus | null) => { if (!cancelled && data) setStatus(data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const favorites = ids
    .map((id) => CATALOG_PRODUCTS.find((p) => p.id === id && p.active === true))
    .filter((p): p is NonNullable<typeof p> => !!p)
    .map(withOffer);

  const cartCount = cartItems.reduce((acc, i) => acc + i.quantity, 0);
  const cartTotal = cartItems.reduce((acc, i) => acc + i.price * i.quantity, 0);

  const initials = customer.name.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';
  const firstName = customer.name.split(' ')[0] || 'Visitante';
  const memberSince = accountInfo?.createdAt
    ? new Date(accountInfo.createdAt).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
    : null;

  const signedInWithGoogle = !!accountInfo && (accountInfo.loginMethod === 'google' || !accountInfo.hasPassword);

  /* O que falta para comprar sem preencher nada no checkout */
  const missing = [
    !customer.cpf && { label: 'CPF', tab: 'dados' as Tab },
    !customer.phone && { label: 'WhatsApp', tab: 'dados' as Tab },
    !(address.cep && address.street && address.number && address.city) && { label: 'Endereço de entrega', tab: 'endereco' as Tab },
  ].filter((m): m is { label: string; tab: Tab } => !!m);

  const selectTab = (t: Tab) => {
    // Pedidos têm página própria (Minhas compras)
    if (t === 'pedidos') {
      navigate('/minhas-compras');
      return;
    }
    setTab(t);
    setEditing(false);
  };
  // Links antigos (/minha-conta?aba=pedidos) vão para Minhas compras
  useEffect(() => {
    if (tab === 'pedidos') navigate('/minhas-compras', { replace: true });
  }, [tab, navigate]);

  const startEdit = () => {
    setDraftCustomer(customer);
    setDraftAddress(address);
    setEditing(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const response = await fetch('/api/auth/profile', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draftCustomer, address: draftAddress }),
      });
      const result = await response.json() as {
        user?: { name: string; email: string; cpf?: string | null; phone?: string | null };
        error?: string;
      };
      if (!response.ok || !result.user) {
        throw new Error(result.error || 'Não foi possível salvar seus dados.');
      }
      onUpdateCustomer({
        name: result.user.name,
        email: result.user.email,
        cpf: result.user.cpf || '',
        phone: result.user.phone || '',
      });
      onUpdateAddress(draftAddress);
      setEditing(false);
      toast.success('Perfil atualizado', 'Seus dados foram salvos com sucesso.');
    } catch (error) {
      toast.error(
        'Erro ao atualizar',
        error instanceof Error ? error.message : 'Tente novamente.',
      );
    } finally {
      setSaving(false);
    }
  };

  /* Ao completar os 8 dígitos do CEP, preenche rua, bairro, cidade e UF sozinho */
  const [cepStatus, setCepStatus] = useState<'idle' | 'loading' | 'notfound'>('idle');
  const changeCep = async (value: string) => {
    const cep = formatCep(value);
    setDraftAddress((current) => ({ ...current, cep }));
    if (cepDigits(cep).length !== 8) {
      setCepStatus('idle');
      return;
    }
    setCepStatus('loading');
    const found = await lookupCepAddress(cep);
    if (!found) {
      setCepStatus('notfound');
      return;
    }
    setCepStatus('idle');
    setDraftAddress((current) => current.cep !== cep ? current : ({
      ...current,
      street: found.street || current.street,
      neighborhood: found.neighborhood || current.neighborhood,
      city: found.city || current.city,
      state: found.state || current.state,
    }));
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 10) {
      toast.error('Senha muito curta', 'A nova senha deve ter pelo menos 10 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('As senhas não conferem', 'Digite a mesma senha nos dois campos.');
      return;
    }
    setChangingPassword(true);
    try {
      const response = await fetch('/api/auth/password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const result = await response.json() as { ok?: boolean; error?: string };
      if (!response.ok) throw new Error(result.error || 'Não foi possível alterar a senha.');
      const created = !accountInfo?.hasPassword;
      setAccountInfo((info) => (info ? { ...info, hasPassword: true } : info));
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success(created ? 'Senha criada' : 'Senha alterada', created
        ? 'Agora você também pode entrar com e-mail e senha.'
        : 'Use a nova senha no próximo acesso.');
    } catch (error) {
      toast.error('Erro ao alterar a senha', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setChangingPassword(false);
    }
  };

  const c = editing ? draftCustomer : customer;
  const a = editing ? draftAddress : address;

  const editButton = !editing && (
    <button type="button" onClick={startEdit} className={ghostBtn}>
      <span className="material-symbols-outlined text-[18px]">edit</span>
      Editar
    </button>
  );

  const formActions = (label: string) => editing && (
    <div className="flex flex-col-reverse sm:flex-row gap-3 sm:justify-end pt-6 border-t border-[#f0f1f4] mt-6">
      <button type="button" onClick={() => setEditing(false)} className="px-6 py-3 rounded-xl text-sm font-bold text-[#4b5563] hover:bg-[#f3f4f6] transition-colors cursor-pointer">
        Cancelar
      </button>
      <button type="submit" disabled={saving} className={primaryBtn}>
        {saving ? (
          <>
            <span className="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>
            Salvando...
          </>
        ) : label}
      </button>
    </div>
  );

  const StatCard = ({ icon, value, label, onClick }: { icon: string; value: React.ReactNode; label: string; onClick: () => void }) => (
    <button
      type="button"
      onClick={onClick}
      className="group text-left rounded-2xl border border-[#eceef0] bg-white p-5 hover:border-[#061748]/30 hover:shadow-md transition-all cursor-pointer"
    >
      <span className="w-10 h-10 rounded-xl bg-[#f1f4ff] text-[#4156b8] flex items-center justify-center">
        <span className="material-symbols-outlined text-[22px]">{icon}</span>
      </span>
      <p className="text-2xl font-black text-[#061748] mt-4 leading-none">{value}</p>
      <p className="text-xs font-semibold text-[#6b7280] mt-1.5 flex items-center gap-1">
        {label}
        <span className="material-symbols-outlined text-[14px] opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all">arrow_forward</span>
      </p>
    </button>
  );

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-8 pb-20">
      {/* Cabeçalho da conta */}
      <header className="rounded-3xl bg-white border border-[#eceef0] p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center gap-5">
        <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-2xl bg-[#061748] text-[#dbee2c] flex items-center justify-center text-2xl sm:text-3xl font-black">
          {initials}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#6f7c00]">Minha conta</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#061748] mt-0.5">Olá, {firstName}</h1>
          <p className="text-sm text-[#6b7280] mt-1 truncate">
            {customer.email}
            {memberSince && <span className="hidden sm:inline"> · Cliente desde {memberSince}</span>}
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button type="button" onClick={() => navigate('/todos-os-produtos')} className={ghostBtn}>
            <span className="material-symbols-outlined text-[18px]">storefront</span>
            Continuar comprando
          </button>
          <button type="button" onClick={onLogout} className={`${ghostBtn} text-red-600 hover:border-red-300 hover:bg-red-50`} aria-label="Sair da conta">
            <span className="material-symbols-outlined text-[18px]">logout</span>
            <span className="hidden sm:inline">Sair</span>
          </button>
        </div>
      </header>

      <div className="grid lg:grid-cols-[230px_minmax(0,1fr)] gap-6 mt-6 items-start">
        {/* Navegação */}
        <nav className="bg-white rounded-2xl border border-[#eceef0] p-2 flex lg:flex-col gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:sticky lg:top-32">
          {TABS.map((t) => {
            const active = tab === t.key;
            const badge = t.key === 'sacola' ? cartCount : t.key === 'favoritos' ? ids.length : 0;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => selectTab(t.key)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  active ? 'bg-[#061748] text-white' : 'text-[#4b5563] hover:bg-[#f3f4f6] hover:text-[#061748]'
                }`}
              >
                <span className={`material-symbols-outlined text-[20px] ${active ? 'text-[#dbee2c]' : ''}`}>{t.icon}</span>
                <span className="flex-1 text-left">{t.label}</span>
                {badge > 0 && (
                  <span className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center ${active ? 'bg-white/15 text-white' : 'bg-[#eef1fb] text-[#4156b8]'}`}>
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <section className="bg-white rounded-3xl border border-[#eceef0] p-5 sm:p-8 min-w-0">
          {/* Resumo */}
          {tab === 'resumo' && (
            <div>
              <SectionHeader title="Resumo da conta" subtitle="Tudo o que importa em um só lugar." />
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
                <StatCard icon="receipt_long" value={status ? status.orderCount : '—'} label="Pedidos" onClick={() => selectTab('pedidos')} />
                <StatCard icon="shopping_bag" value={cartCount} label="Na sacola" onClick={() => selectTab('sacola')} />
                <StatCard icon="favorite" value={ids.length} label="Favoritos" onClick={() => selectTab('favoritos')} />
                <StatCard
                  icon="lock"
                  value={!accountInfo ? '—' : signedInWithGoogle ? 'Google' : 'E-mail'}
                  label="Acesso"
                  onClick={() => selectTab('seguranca')}
                />
              </div>

              {missing.length > 0 && (
                <div className="mt-6 rounded-2xl border border-[#f5e7b0] bg-[#fffbeb] p-5">
                  <p className="text-sm font-bold text-[#7a5b00] flex items-center gap-2">
                    <span className="material-symbols-outlined text-[20px]">info</span>
                    Complete seu cadastro para comprar mais rápido
                  </p>
                  <div className="flex flex-wrap gap-2 mt-3">
                    {missing.map((m) => (
                      <button
                        key={m.label}
                        type="button"
                        onClick={() => { selectTab(m.tab); startEdit(); }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white border border-[#f0dc8c] px-3.5 py-1.5 text-xs font-bold text-[#7a5b00] hover:bg-[#fff4cc] transition-colors cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]">add</span>
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {cartCount > 0 && (
                <div className="mt-6 rounded-2xl border border-[#eceef0] p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className="flex -space-x-3">
                    {cartItems.slice(0, 3).map((item) => (
                      <img key={item.id} src={photo(item.image, 160)} loading="lazy" alt="" className="w-12 h-12 rounded-xl border-2 border-white bg-[#f3f4f6] object-contain" />
                    ))}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-[#061748]">Você tem {cartCount} {cartCount === 1 ? 'item' : 'itens'} na sacola</p>
                    <p className="text-xs text-[#6b7280] mt-0.5">Total de {fmt(cartTotal)}</p>
                  </div>
                  <button type="button" onClick={onCheckout} className={primaryBtn}>
                    Finalizar compra
                    <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                  </button>
                </div>
              )}

              <div className="mt-6 grid sm:grid-cols-2 gap-3">
                <button type="button" onClick={() => selectTab('pedidos')} className="flex items-center gap-3 rounded-2xl border border-[#eceef0] p-4 text-left hover:border-[#061748]/30 transition-colors cursor-pointer">
                  <span className="material-symbols-outlined text-[22px] text-[#4156b8]">local_shipping</span>
                  <span className="flex-1">
                    <span className="block text-sm font-bold text-[#061748]">Acompanhar pedidos</span>
                    <span className="block text-xs text-[#6b7280]">Status, rastreio e avaliações</span>
                  </span>
                  <span className="material-symbols-outlined text-[18px] text-[#9ca3af]">chevron_right</span>
                </button>
                <button type="button" onClick={() => selectTab('endereco')} className="flex items-center gap-3 rounded-2xl border border-[#eceef0] p-4 text-left hover:border-[#061748]/30 transition-colors cursor-pointer">
                  <span className="material-symbols-outlined text-[22px] text-[#4156b8]">home_pin</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-bold text-[#061748]">Endereço de entrega</span>
                    <span className="block text-xs text-[#6b7280] truncate">
                      {address.street ? `${address.street}, ${address.number} — ${address.city}/${address.state}` : 'Nenhum endereço salvo'}
                    </span>
                  </span>
                  <span className="material-symbols-outlined text-[18px] text-[#9ca3af]">chevron_right</span>
                </button>
              </div>
            </div>
          )}

          {/* Pedidos */}
          {tab === 'pedidos' && (
            <div>
              <SectionHeader title="Meus pedidos" subtitle="Acompanhe cada etapa e avalie os produtos que já recebeu." />
              <ProfileOrders />
            </div>
          )}

          {/* Sacola */}
          {tab === 'sacola' && (
            <div>
              <SectionHeader
                title="Minha sacola"
                subtitle={cartCount === 0 ? 'Sua sacola está vazia.' : `${cartCount} ${cartCount === 1 ? 'item' : 'itens'} · ${fmt(cartTotal)}`}
                action={cartCount > 0 && (
                  <button type="button" onClick={onOpenCart} className={ghostBtn}>
                    <span className="material-symbols-outlined text-[18px]">open_in_new</span>
                    Abrir sacola
                  </button>
                )}
              />
              {cartItems.length === 0 ? (
                <div className="flex flex-col items-center text-center py-14">
                  <span className="w-16 h-16 rounded-full bg-[#f3f4f6] flex items-center justify-center mb-4">
                    <span className="material-symbols-outlined text-[#c4c9d2] text-[32px]">shopping_bag</span>
                  </span>
                  <p className="text-base font-bold text-[#061748]">Nada por aqui ainda</p>
                  <p className="text-sm text-[#6b7280] mt-1 mb-6">Os produtos que você adicionar aparecem aqui.</p>
                  <button type="button" onClick={() => navigate('/todos-os-produtos')} className={primaryBtn}>Ver produtos</button>
                </div>
              ) : (
                <>
                  <ul className="divide-y divide-[#f0f1f4] border border-[#eceef0] rounded-2xl">
                    {cartItems.map((item) => (
                      <li key={`${item.id}-${item.lensType}`} className="flex gap-4 p-4">
                        <img src={photo(item.image, 160)} loading="lazy" alt={item.name} className="w-20 h-20 shrink-0 rounded-xl bg-[#f3f4f6] object-contain p-1" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-bold text-[#061748] truncate">{item.name}</p>
                            <button
                              type="button"
                              aria-label="Remover da sacola"
                              title="Remover da sacola"
                              onClick={() => onUpdateCartQuantity(item.id, -item.quantity)}
                              className="shrink-0 -mt-1 -mr-1 w-8 h-8 flex items-center justify-center rounded-lg text-[#6b7280] hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[18px]">delete</span>
                            </button>
                          </div>
                          {item.subtitle && <p className="text-xs text-[#6b7280] truncate">{item.subtitle}</p>}
                          {item.lensType && <p className="text-xs text-[#4156b8] truncate mt-0.5">{item.lensType}</p>}
                          <div className="flex items-center justify-between gap-3 mt-3">
                            <div className="flex items-center rounded-lg border border-[#dfe3ea]">
                              <button type="button" aria-label="Diminuir quantidade" onClick={() => onUpdateCartQuantity(item.id, -1)} className="w-8 h-8 flex items-center justify-center text-[#061748] hover:bg-[#f3f4f6] rounded-l-lg cursor-pointer">
                                <span className="material-symbols-outlined text-[18px]">remove</span>
                              </button>
                              <span className="w-8 text-center text-sm font-bold">{item.quantity}</span>
                              <button type="button" aria-label="Aumentar quantidade" onClick={() => onUpdateCartQuantity(item.id, 1)} className="w-8 h-8 flex items-center justify-center text-[#061748] hover:bg-[#f3f4f6] rounded-r-lg cursor-pointer">
                                <span className="material-symbols-outlined text-[18px]">add</span>
                              </button>
                            </div>
                            <p className="text-sm font-black text-[#061748]">{fmt(item.price * item.quantity)}</p>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-[#f7f9fb] p-5">
                    <div>
                      <p className="text-xs font-semibold text-[#6b7280]">Subtotal</p>
                      <p className="text-2xl font-black text-[#061748]">{fmt(cartTotal)}</p>
                      <p className="text-xs text-[#6b7280]">Frete e descontos calculados no checkout</p>
                    </div>
                    <button type="button" onClick={onCheckout} className={primaryBtn}>
                      Finalizar compra
                      <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Favoritos */}
          {tab === 'favoritos' && (
            <div>
              <SectionHeader
                title="Lista de desejos"
                subtitle={favorites.length === 0 ? 'Nenhum produto salvo ainda.' : `${favorites.length} ${favorites.length === 1 ? 'item salvo' : 'itens salvos'}`}
              />
              {favorites.length === 0 ? (
                <div className="flex flex-col items-center text-center py-14">
                  <span className="w-16 h-16 rounded-full bg-[#f3f4f6] flex items-center justify-center mb-4">
                    <span className="material-symbols-outlined text-[#c4c9d2] text-[32px]">favorite</span>
                  </span>
                  <p className="text-base font-bold text-[#061748]">Sua lista está vazia</p>
                  <p className="text-sm text-[#6b7280] mt-1 mb-6 max-w-xs">Toque no coração dos produtos para salvá-los aqui e comprar depois.</p>
                  <button type="button" onClick={() => navigate('/armacoes')} className={primaryBtn}>Explorar armações</button>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {favorites.map((prod) => (
                    <div
                      key={prod.id}
                      onClick={() => navigate(productPath(prod))}
                      className="group rounded-2xl overflow-hidden border border-[#eceef0] hover:shadow-lg hover:border-[#C4D600]/50 transition-all cursor-pointer bg-white"
                    >
                      <div className="aspect-[4/3] bg-[#f3f4f6] relative overflow-hidden">
                        <img src={prod.image} alt={prod.name} loading="lazy" className="w-full h-full object-contain p-2 group-hover:scale-105 transition-transform duration-500" />
                        <button
                          type="button"
                          aria-label="Remover da lista de desejos"
                          onClick={(e) => { e.stopPropagation(); remove(prod.id); }}
                          className="absolute bottom-3 right-3 w-9 h-9 bg-white rounded-full shadow-lg flex items-center justify-center text-red-500 hover:bg-red-50 transition-all cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[18px]" style={{ fontVariationSettings: "'FILL' 1" }}>favorite</span>
                        </button>
                      </div>
                      <div className="p-4">
                        <p className="text-[10px] font-bold text-[#6b7280] uppercase tracking-wider">{prod.brand}</p>
                        <h3 className="text-sm font-bold text-[#061748] mt-1 truncate">{prod.name}</h3>
                        <p className="text-base font-black text-[#061748] mt-2">{fmt(prod.price)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Dados pessoais */}
          {tab === 'dados' && (
            <div>
              <SectionHeader title="Dados pessoais" subtitle="Usados na identificação dos seus pedidos e na nota fiscal." action={editButton} />
              <form onSubmit={save}>
                <div className="grid md:grid-cols-2 gap-x-5 gap-y-4">
                  <Field label="Nome completo" value={c.name} disabled={!editing} onChange={(v) => setDraftCustomer({ ...draftCustomer, name: v })} span="md:col-span-2" placeholder="Seu nome completo" autoComplete="name" />
                  <Field label="CPF" value={c.cpf || ''} disabled={!editing} onChange={(v) => setDraftCustomer({ ...draftCustomer, cpf: v })} placeholder="000.000.000-00" inputMode="numeric" />
                  <Field label="WhatsApp" value={c.phone || ''} disabled={!editing} onChange={(v) => setDraftCustomer({ ...draftCustomer, phone: v })} placeholder="(00) 00000-0000" type="tel" autoComplete="tel" />
                  <Field label="E-mail" value={c.email} disabled={!editing} onChange={(v) => setDraftCustomer({ ...draftCustomer, email: v })} span="md:col-span-2" type="email" placeholder="voce@email.com" autoComplete="email" />
                </div>
                {formActions('Salvar alterações')}
              </form>
            </div>
          )}

          {/* Endereço */}
          {tab === 'endereco' && (
            <div>
              <SectionHeader title="Endereço de entrega" subtitle="Usado como padrão no cálculo de frete e no checkout." action={editButton} />
              <form onSubmit={save}>
                <div className="grid md:grid-cols-6 gap-x-5 gap-y-4">
                  <Field label="CEP" value={a.cep || ''} disabled={!editing} onChange={(v) => void changeCep(v)} span="md:col-span-2" placeholder="00000-000" inputMode="numeric" autoComplete="postal-code" />
                  <Field label="Rua" value={a.street || ''} disabled={!editing} onChange={(v) => setDraftAddress({ ...draftAddress, street: v })} span="md:col-span-3" placeholder="Nome da rua" autoComplete="address-line1" />
                  <Field label="Número" value={a.number || ''} disabled={!editing} onChange={(v) => setDraftAddress({ ...draftAddress, number: v })} span="md:col-span-1" placeholder="000" />
                  <Field label="Complemento" value={a.complement || ''} disabled={!editing} onChange={(v) => setDraftAddress({ ...draftAddress, complement: v })} span="md:col-span-3" placeholder="Apto, bloco, etc." autoComplete="address-line2" />
                  <Field label="Bairro" value={a.neighborhood || ''} disabled={!editing} onChange={(v) => setDraftAddress({ ...draftAddress, neighborhood: v })} span="md:col-span-3" placeholder="Seu bairro" />
                  <Field label="Cidade" value={a.city || ''} disabled={!editing} onChange={(v) => setDraftAddress({ ...draftAddress, city: v })} span="md:col-span-4" placeholder="Sua cidade" autoComplete="address-level2" />
                  <Field label="UF" value={a.state || ''} disabled={!editing} onChange={(v) => setDraftAddress({ ...draftAddress, state: v })} span="md:col-span-2" placeholder="SP" autoComplete="address-level1" />
                </div>
                {editing && (
                  <p className={`text-xs mt-3 ${cepStatus === 'notfound' ? 'text-red-600' : 'text-[#6b7280]'}`}>
                    {cepStatus === 'loading'
                      ? 'Buscando endereço...'
                      : cepStatus === 'notfound'
                        ? 'CEP não encontrado. Confira os números ou preencha o endereço à mão.'
                        : 'Digite o CEP para preencher rua, bairro e cidade automaticamente.'}
                  </p>
                )}
                {formActions('Salvar endereço')}
              </form>
            </div>
          )}

          {/* Segurança */}
          {tab === 'seguranca' && (
            <div className="space-y-8">
              <SavedCardsManager />
              <div>
                <SectionHeader title="Segurança" subtitle="Senha e formas de acesso à sua conta." />
                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-[#eceef0] p-4 flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl bg-[#f1f4ff] text-[#4156b8] flex items-center justify-center">
                      <span className="material-symbols-outlined text-[22px]">mail</span>
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#061748]">E-mail e senha</p>
                      <p className="text-xs text-[#6b7280]">{accountInfo ? (accountInfo.hasPassword ? 'Senha cadastrada' : 'Sem senha cadastrada') : 'Carregando...'}</p>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[#eceef0] p-4 flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl bg-[#f1f4ff] flex items-center justify-center">
                      <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#061748]">Google</p>
                      <p className="text-xs text-[#6b7280]">{accountInfo ? (accountInfo.googleLinked ? 'Conta Google vinculada' : 'Não vinculado') : 'Carregando...'}</p>
                    </div>
                  </div>
                </div>
              </div>

              {signedInWithGoogle ? (
                /* Quem entrou pelo Google cuida da senha na própria conta Google */
                <div className="rounded-2xl border border-[#eceef0] bg-[#f7f9fb] p-5 sm:p-6 flex items-start gap-3">
                  <span className="material-symbols-outlined text-[22px] text-[#4156b8]">verified_user</span>
                  <div>
                    <h3 className="text-base font-bold text-[#061748]">Você entrou com o Google</h3>
                    <p className="text-sm text-[#6b7280] mt-1">
                      Sua senha e a segurança do acesso são gerenciadas pela sua conta Google, por isso não há senha para alterar aqui.
                    </p>
                  </div>
                </div>
              ) : accountInfo && (
                <form onSubmit={changePassword} className="rounded-2xl border border-[#eceef0] p-5 sm:p-6">
                  <h3 className="text-base font-bold text-[#061748]">Alterar senha</h3>
                  <p className="text-sm text-[#6b7280] mt-1 mb-5">
                    Use pelo menos 10 caracteres. Evite repetir senhas de outros sites.
                  </p>
                  <div className="grid md:grid-cols-2 gap-x-5 gap-y-4">
                    <Field label="Senha atual" type="password" value={currentPassword} onChange={setCurrentPassword} span="md:col-span-2" autoComplete="current-password" />
                    <Field label="Nova senha" type="password" value={newPassword} onChange={setNewPassword} autoComplete="new-password" placeholder="Mínimo de 10 caracteres" />
                    <Field label="Confirmar nova senha" type="password" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" />
                  </div>
                  <div className="flex justify-end mt-5">
                    <button type="submit" disabled={changingPassword || !newPassword} className={primaryBtn}>
                      {changingPassword ? 'Salvando...' : 'Alterar senha'}
                    </button>
                  </div>
                </form>
              )}

              <div className="rounded-2xl border border-[#eceef0] p-5 sm:p-6">
                <h3 className="text-base font-bold text-[#061748]">Privacidade</h3>
                <p className="text-sm text-[#6b7280] mt-1">
                  Veja como tratamos seus dados ou peça a correção, cópia ou exclusão deles a qualquer momento.
                </p>
                <div className="flex flex-wrap gap-2 mt-4">
                  <button type="button" onClick={() => navigate('/politica-de-privacidade')} className={ghostBtn}>
                    <span className="material-symbols-outlined text-[18px]">policy</span>
                    Política de Privacidade
                  </button>
                  <a href={`mailto:suporte@oticasbrasil.com.br?subject=${encodeURIComponent('Solicitação LGPD — ' + customer.email)}`} className={ghostBtn}>
                    <span className="material-symbols-outlined text-[18px]">mail</span>
                    Solicitar meus dados ou exclusão
                  </a>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
