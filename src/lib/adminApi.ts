export type AdminPermission = 'catalog' | 'orders' | 'customers' | 'integration' | 'integration_send' | 'settings' | 'team' | 'audit';

/* Id do cargo (admin_roles). Os cargos do sistema são 'owner', 'manager', 'editor' e 'support'; os demais são criados no painel. */
export type AdminRole = string;

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  /* Nome do cargo como está cadastrado */
  roleName?: string;
  permissions: AdminPermission[];
  /* Senha provisória: precisa criar uma nova antes de usar o painel */
  mustChangePassword?: boolean;
}

export const ROLE_LABELS: Record<string, string> = {
  owner: 'Proprietário',
  manager: 'Gerente',
  editor: 'Editor de catálogo',
  support: 'Atendimento',
};

/* Nome do cargo do usuário logado: o cadastrado no servidor, ou o nome padrão dos cargos do sistema */
export const roleNameOf = (user: Pick<AdminUser, 'role' | 'roleName'>) => user.roleName || ROLE_LABELS[user.role] || 'Sem cargo';

export interface AdminRoleRecord {
  id: string;
  name: string;
  description: string | null;
  permissions: AdminPermission[];
  isSystem: boolean;
  /* Proprietário: acesso total fixo */
  locked: boolean;
  users: number;
}

/* Telas que um cargo pode liberar, agrupadas como em /permissoes do CRM */
export const PERMISSION_MODULES: { key: AdminPermission; label: string; description: string; group: string; icon: string }[] = [
  { key: 'orders', label: 'Pedidos', description: 'Ver e atualizar pedidos, status e rastreio', group: 'Vendas', icon: 'receipt_long' },
  { key: 'customers', label: 'Clientes', description: 'Contas, compras, bloqueios e sincronização com o CRM', group: 'Vendas', icon: 'group' },
  { key: 'catalog', label: 'Catálogo e marketing', description: 'Produtos, tags, descontos, cupons e backup do catálogo', group: 'Catálogo', icon: 'inventory_2' },
  { key: 'integration', label: 'Ver integração VM7', description: 'Conexão, pedidos enviados, falhas e registros, sem alterar nada', group: 'Integrações', icon: 'sync' },
  { key: 'integration_send', label: 'Enviar pedidos ao VM7', description: 'Enviar ou reenviar um pedido pago ao VM7', group: 'Integrações', icon: 'refresh' },
  { key: 'settings', label: 'Configurações da loja', description: 'Dados da loja, pagamento, entrega, manutenção e tema', group: 'Administração', icon: 'settings' },
  { key: 'team', label: 'Equipe e permissões', description: 'Usuários do painel, cargos e acessos', group: 'Administração', icon: 'admin_panel_settings' },
  { key: 'audit', label: 'Atividades', description: 'Histórico de ações feitas no painel', group: 'Administração', icon: 'history' },
];

/* Servidor recusou por permissão: o painel relê o acesso do usuário e sai da tela que ele não pode mais ver */
export const ADMIN_FORBIDDEN_EVENT = 'admin:forbidden';

/* Chamada padrão ao painel: envia o cookie de sessão e converte erros da API em exceções */
export const adminRequest = async <T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> => {
  const response = await fetch(path, {
    method: init.method ?? 'GET',
    credentials: 'same-origin',
    headers: init.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (response.status === 204) return undefined as T;
  const result = await response.json().catch(() => ({})) as T & { error?: string };
  if (response.status === 403) window.dispatchEvent(new Event(ADMIN_FORBIDDEN_EVENT));
  if (!response.ok) throw new Error(result.error || 'Não foi possível concluir a solicitação.');
  return result;
};

export const errorMessage = (error: unknown, fallback = 'Tente novamente.') =>
  error instanceof Error ? error.message : fallback;

/* Pedidos › "Iniciar separação": a Conferência abre já com este pedido */
export const PACKING_OPEN_KEY = 'oticas_packing_open';
export const PACKING_OPEN_EVENT = 'admin:packing-open';
