import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '../../../components/ToastContext';
import { adminRequest, errorMessage } from '../../../lib/adminApi';
import { useCatalogProducts } from '../../../lib/siteStore';
import { Card, ghostBtn, inputCls } from '../ui';

interface AuditEntry {
  id: string;
  actor_name: string;
  action: string;
  entity: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

interface AuditPage {
  entries: AuditEntry[];
  total: number;
  page: number;
  pageSize: number;
}

const PAGE_SIZE = 20;

/* Nome de cada ação em português (a chave é o que o servidor grava em audit_log.action) */
const ACTIONS: Record<string, { label: string; icon: string }> = {
  'auth.login': { label: 'Entrou no painel', icon: 'login' },
  'account.update': { label: 'Atualizou o próprio perfil', icon: 'manage_accounts' },
  'account.password_changed': { label: 'Alterou a própria senha', icon: 'key' },
  'settings.update': { label: 'Alterou configurações da loja', icon: 'tune' },
  'user.create': { label: 'Criou um usuário do painel', icon: 'person_add' },
  'user.update': { label: 'Alterou um usuário do painel', icon: 'manage_accounts' },
  'user.delete': { label: 'Excluiu um usuário do painel', icon: 'person_remove' },
  'role.create': { label: 'Criou um perfil de acesso', icon: 'admin_panel_settings' },
  'role.update': { label: 'Alterou um perfil de acesso', icon: 'admin_panel_settings' },
  'role.delete': { label: 'Excluiu um perfil de acesso', icon: 'admin_panel_settings' },
  'customer.block': { label: 'Bloqueou um cliente', icon: 'block' },
  'customer.unblock': { label: 'Desbloqueou um cliente', icon: 'lock_open' },
  'order.update': { label: 'Alterou um pedido', icon: 'receipt_long' },
  'order.check': { label: 'Conferiu os produtos de um pedido (leitor de código)', icon: 'barcode_reader' },
  'product.barcode': { label: 'Cadastrou o código de barras de um produto', icon: 'barcode' },
  'catalog.active_changed': { label: 'Ativou/desativou produtos na loja', icon: 'inventory_2' },
  'catalog.products_edited': { label: 'Editou ou criou produtos', icon: 'edit' },
  'tag.create': { label: 'Criou uma etiqueta de produtos', icon: 'sell' },
  'tag.update': { label: 'Alterou uma etiqueta de produtos', icon: 'sell' },
  'tag.products_added': { label: 'Colocou tags em produtos', icon: 'sell' },
  'tag.products_removed': { label: 'Tirou tags de produtos', icon: 'sell' },
  'tag.delete': { label: 'Excluiu uma etiqueta de produtos', icon: 'sell' },
  'discount_policy.create': { label: 'Criou uma política de desconto', icon: 'percent' },
  'discount_policy.update': { label: 'Alterou uma política de desconto', icon: 'percent' },
  'discount_policy.delete': { label: 'Excluiu uma política de desconto', icon: 'percent' },
  'promotions.update': { label: 'Alterou as promoções (frete grátis, kits, ofertas relâmpago)', icon: 'local_offer' },
  'integration.backfill': { label: 'Enviou o histórico da loja para o CRM', icon: 'sync' },
  'question.answered': { label: 'Respondeu uma pergunta de produto', icon: 'quickreply' },
  'question.hidden': { label: 'Ocultou uma pergunta de produto', icon: 'visibility_off' },
  'question.pending': { label: 'Voltou uma pergunta para pendente', icon: 'help' },
  'review.approved': { label: 'Aprovou uma avaliação de produto', icon: 'thumb_up' },
  'review.rejected': { label: 'Recusou uma avaliação de produto', icon: 'thumb_down' },
  'review.pending': { label: 'Voltou uma avaliação para pendente', icon: 'rate_review' },
  'return.requested': { label: 'Voltou uma troca/devolução para análise', icon: 'assignment_return' },
  'return.approved': { label: 'Aprovou uma troca/devolução', icon: 'assignment_return' },
  'return.rejected': { label: 'Recusou uma troca/devolução', icon: 'assignment_return' },
  'return.completed': { label: 'Concluiu uma troca/devolução', icon: 'assignment_return' },
};

const SECTION_LABELS: Record<string, string> = {
  store: 'dados da loja',
  payment: 'pagamentos',
  delivery: 'entrega',
  maintenance: 'manutenção',
  policies: 'trocas',
  protection: 'proteção contra quebra',
  referral: 'indique e ganhe',
  seasonal: 'tema de Ano Novo',
  faq: 'dúvidas frequentes',
};

const ORDER_STATUS: Record<string, string> = {
  awaiting_payment: 'aguardando pagamento',
  payment_confirmed: 'pagamento confirmado',
  processing: 'em preparação',
  shipped: 'enviado',
  completed: 'concluído',
  canceled: 'cancelado',
};

const PAYMENT_STATUS: Record<string, string> = {
  demo_unpaid: 'demonstrativo',
  pending: 'aguardando pagamento',
  partially_paid: 'pago parcialmente',
  paid: 'pago',
  overdue: 'vencido',
  refunded: 'reembolsado',
};

const USER_FIELDS: Record<string, string> = {
  name: 'nome',
  email: 'e-mail',
  role: 'perfil',
  active: 'ativo/inativo',
  must_change_password: 'troca de senha obrigatória',
  permissions: 'permissões',
};

const ROLES: Record<string, string> = { owner: 'dono', admin: 'administrador' };

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/* Ação desconhecida (ex.: uma nova que ainda não tem nome aqui): "algo.coisa_feita" vira "Algo · coisa feita" */
const fallbackLabel = (action: string) => {
  const text = action.replace(/[._]/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const actionOf = (entry: AuditEntry) => {
  if (entry.action === 'catalog.active_changed') {
    const activated = Array.isArray(entry.details.activated) ? entry.details.activated.length : 0;
    const deactivated = Array.isArray(entry.details.deactivated) ? entry.details.deactivated.length : 0;
    const label = activated && deactivated
      ? `Ativou ${plural(activated, 'produto', 'produtos')} e desativou ${deactivated} na loja`
      : activated
        ? `Ativou ${plural(activated, 'produto', 'produtos')} na loja`
        : `Desativou ${plural(deactivated, 'produto', 'produtos')} na loja`;
    return { label, icon: deactivated && !activated ? 'visibility_off' : 'visibility' };
  }
  return ACTIONS[entry.action] ?? { label: fallbackLabel(entry.action), icon: 'history' };
};

const describe = (entry: AuditEntry, productName: (id: string) => string) => {
  const { details } = entry;
  const parts: string[] = [];
  if (entry.entity === 'order' && entry.entity_id) parts.push(`Pedido #${entry.entity_id.slice(0, 8).toUpperCase()}`);
  if (typeof details.orderId === 'string') parts.push(`Pedido #${details.orderId.slice(0, 8).toUpperCase()}`);
  if (entry.entity === 'product' && entry.entity_id) parts.push(productName(entry.entity_id));
  if (typeof details.name === 'string' && details.name) parts.push(details.name);
  if (typeof details.email === 'string') parts.push(details.email);
  if (Array.isArray(details.sections)) parts.push(`Seção: ${(details.sections as string[]).map((key) => SECTION_LABELS[key] ?? key).join(', ')}`);
  if (entry.entity === 'order' && typeof details.status === 'string') parts.push(`Situação: ${ORDER_STATUS[details.status] ?? details.status}`);
  if (typeof details.paymentStatus === 'string') parts.push(`Pagamento: ${PAYMENT_STATUS[details.paymentStatus] ?? details.paymentStatus}`);
  if (typeof details.trackingCode === 'string') parts.push(`Rastreio: ${details.trackingCode || 'removido'}`);
  if (typeof details.items === 'number' && typeof details.scans === 'number') {
    parts.push(`${plural(details.items, 'produto conferido', 'produtos conferidos')} · ${plural(details.scans, 'leitura', 'leituras')}`);
  }
  if (typeof details.code === 'string') parts.push(`Código: ${details.code}`);
  if (typeof details.role === 'string') parts.push(`Perfil: ${ROLES[details.role] ?? details.role}`);
  if (Array.isArray(details.fields)) parts.push(`Mudou: ${(details.fields as string[]).map((key) => USER_FIELDS[key] ?? key).join(', ')}`);
  if (details.passwordReset === true) parts.push('Senha redefinida');
  if (typeof details.products === 'number') parts.push(plural(details.products, 'produto', 'produtos'));
  if (entry.action === 'catalog.active_changed') {
    const names = (key: string) => (Array.isArray(details[key]) ? (details[key] as string[]).map(productName) : []);
    const activated = names('activated');
    const deactivated = names('deactivated');
    const list = (items: string[]) => (items.length > 3 ? `${items.slice(0, 3).join(', ')} e mais ${items.length - 3}` : items.join(', '));
    if (activated.length) parts.push(`Ativados: ${list(activated)}`);
    if (deactivated.length) parts.push(`Desativados: ${list(deactivated)}`);
    if (typeof details.activeBefore === 'number' && typeof details.activeAfter === 'number') {
      parts.push(`Produtos na loja: ${details.activeBefore} → ${details.activeAfter}`);
    }
  }
  return parts.join(' · ');
};

export const AuditSection: React.FC = () => {
  const toast = useToast();
  const { products } = useCatalogProducts({ includeInactive: true });
  const [data, setData] = useState<AuditPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');

  const productName = useMemo(() => {
    const byId = new Map(products.map((product) => [String(product.id), product.name]));
    return (id: string) => byId.get(String(id)) ?? `produto ${id}`;
  }, [products]);

  // Espera a pessoa parar de digitar antes de buscar
  useEffect(() => {
    const timer = window.setTimeout(() => { setQuery(search.trim()); setPage(1); }, 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (query) {
        params.set('q', query);
        // A busca também acha pelo nome traduzido da ação ("conferiu", "senha", "etiqueta"...)
        const needle = query.toLocaleLowerCase('pt-BR');
        const matches = Object.entries(ACTIONS)
          .filter(([, action]) => action.label.toLocaleLowerCase('pt-BR').includes(needle))
          .map(([key]) => key);
        if ('ativou desativou produtos'.includes(needle) || needle.includes('produto')) matches.push('catalog.active_changed');
        if (matches.length) params.set('actions', matches.join(','));
      }
      setData(await adminRequest<AuditPage>(`/api/admin/audit?${params}`));
    } catch (error) {
      toast.error('Não foi possível carregar as atividades', errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [page, query, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const from = data && data.total ? (data.page - 1) * data.pageSize + 1 : 0;
  const to = data ? Math.min(data.total, data.page * data.pageSize) : 0;

  return (
    <Card
      title="Histórico de atividades"
      subtitle="Registro de tudo o que a equipe fez no painel."
      action={<button type="button" className={ghostBtn} onClick={() => void load()}>Atualizar</button>}
    >
      <div className="relative mb-3">
        <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[19px] text-[#8992a4]">search</span>
        <input
          type="search"
          className={`${inputCls} pl-10`}
          placeholder="Buscar por pessoa, ação, pedido, e-mail, produto..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {!data ? (
        <p className="py-8 text-center text-sm text-[#7b8497]">Carregando atividades...</p>
      ) : data.entries.length === 0 ? (
        <p className="py-8 text-center text-sm text-[#7b8497]">
          {query ? `Nada encontrado para "${query}".` : 'Nenhuma atividade registrada ainda.'}
        </p>
      ) : (
        <ul className={`divide-y divide-[#f1f3f7] transition-opacity ${loading ? 'opacity-60' : ''}`}>
          {data.entries.map((entry) => {
            const action = actionOf(entry);
            const detail = describe(entry, productName);
            return (
              <li key={entry.id} className="flex items-start gap-3 py-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#eef1fb] text-[#4156b8]">
                  <span className="material-symbols-outlined text-[19px]">{action.icon}</span>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-[#24324b]"><span className="font-semibold">{entry.actor_name}</span> · {action.label}</p>
                  {detail && <p className="mt-0.5 break-words text-xs text-[#7b8497]">{detail}</p>}
                </div>
                <time className="shrink-0 text-xs text-[#8992a4]" dateTime={entry.created_at}>
                  {new Date(entry.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                </time>
              </li>
            );
          })}
        </ul>
      )}

      {data && data.total > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#f1f3f7] pt-3">
          <p className="text-xs text-[#7b8497]">{from}–{to} de {data.total} atividades</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={`${ghostBtn} disabled:cursor-not-allowed disabled:opacity-40`}
              disabled={page <= 1 || loading}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Anterior
            </button>
            <span className="text-xs font-semibold text-[#24324b]">Página {data.page} de {totalPages}</span>
            <button
              type="button"
              className={`${ghostBtn} disabled:cursor-not-allowed disabled:opacity-40`}
              disabled={page >= totalPages || loading}
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            >
              Próxima
            </button>
          </div>
        </div>
      )}
    </Card>
  );
};
