import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CustomSelect } from '../../../components/CustomSelect';
import { useToast } from '../../../components/ToastContext';
import { AdminRole, AdminRoleRecord, AdminUser, adminRequest, errorMessage } from '../../../lib/adminApi';
import { Card, Field, ghostBtn, inputCls, Modal, Pagination, primaryBtn } from '../ui';
import { ConfirmDialog } from '../controls';

/* Usuários do painel no mesmo formato de /usuarios do CRM: lista com busca e ordenação, clique na linha abre o cadastro */

interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  active: boolean;
  last_login_at: string | null;
  created_at: string;
  from_crm: boolean;
}

const CRM_USERS_URL = 'https://crm.oticasbrasil.com.br/usuarios';

type MemberValues = { name: string; email: string; role: AdminRole; active: boolean; password: string };
type SortField = 'name' | 'email' | 'role' | 'last_login_at';

const generatePassword = () => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#$%';
  const bytes = crypto.getRandomValues(new Uint32Array(16));
  return Array.from(bytes, (value) => alphabet[value % alphabet.length]).join('');
};

const formatDate = (value: string | null) =>
  value ? new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Nunca acessou';

const MemberForm: React.FC<{
  member: TeamMember | null;
  roles: AdminRoleRecord[];
  isSelf: boolean;
  saving: boolean;
  onClose: () => void;
  onSubmit: (values: MemberValues) => void;
  onDelete?: () => void;
}> = ({ member, roles, isSelf, saving, onClose, onSubmit, onDelete }) => {
  const [name, setName] = useState(member?.name ?? '');
  const [email, setEmail] = useState(member?.email ?? '');
  const [role, setRole] = useState<AdminRole>(member?.role ?? roles.find((item) => item.id === 'support')?.id ?? roles[0]?.id ?? '');
  const [active, setActive] = useState(member?.active ?? true);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const selectedRole = roles.find((item) => item.id === role);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (name.trim().length < 2) return setFormError('Informe o nome do usuário (pelo menos 2 caracteres).');
    if (!member && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setFormError('Informe um e-mail válido. Ele será usado para entrar no painel.');
    if (!role) return setFormError('Escolha um cargo.');
    if ((!member || password) && password.length < 12) return setFormError('A senha deve ter pelo menos 12 caracteres.');
    setFormError('');
    onSubmit({ name: name.trim(), email: email.trim(), role, active, password });
  };

  return (
    <Modal title={member ? `Editar: ${member.name}` : 'Novo usuário'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="-mt-2 text-xs text-[#7b8497]">Defina os dados e o cargo do usuário.</p>
        <Field label="Nome" required><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Nome completo" autoFocus /></Field>
        <Field label="E-mail" required hint={member ? 'O e-mail de acesso não pode ser alterado.' : undefined}>
          <input type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} disabled={Boolean(member)} maxLength={254} autoComplete="off" placeholder="email@exemplo.com" />
        </Field>
        <Field label={member ? 'Nova senha (opcional)' : 'Senha inicial'} required={!member} hint={member ? 'Deixe em branco para manter a senha atual. Se redefinir, o usuário criará uma nova no próximo acesso.' : 'Senha provisória, mínimo de 12 caracteres. O usuário criará a própria senha no primeiro acesso.'}>
          <div className="flex gap-2">
            <input
              type={showPassword ? 'text' : 'password'}
              className={inputCls}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              maxLength={256}
              placeholder="Mínimo de 12 caracteres"
            />
            <button type="button" className={`${ghostBtn} shrink-0`} onClick={() => { setPassword(generatePassword()); setShowPassword(true); }}>
              Gerar
            </button>
          </div>
        </Field>
        <Field label="Cargo" hint={isSelf ? 'Você não pode alterar o próprio cargo.' : selectedRole?.description ?? undefined}>
          <CustomSelect
            value={role}
            options={roles.map((item) => ({ value: item.id, label: item.name }))}
            onChange={setRole}
            disabled={isSelf}
            aria-label="Cargo"
          />
        </Field>
        {member && (
          <button
            type="button"
            role="switch"
            aria-checked={!active}
            disabled={isSelf}
            onClick={() => setActive((current) => !current)}
            className="flex w-full items-center justify-between gap-4 rounded-xl border border-[#e8ebf1] px-4 py-3 text-left transition hover:cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span>
              <span className="block text-sm font-semibold text-[#24324b]">Bloquear acesso</span>
              <span className="block text-xs text-[#7b8497]">{isSelf ? 'Você não pode bloquear a própria conta.' : 'Usuários bloqueados não conseguem entrar no painel.'}</span>
            </span>
            <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${!active ? 'bg-red-500' : 'bg-[#cdd3de]'}`}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${!active ? 'left-[22px]' : 'left-0.5'}`} />
            </span>
          </button>
        )}
        {formError && <p role="alert" className="text-xs font-semibold text-red-600">{formError}</p>}
        <div className="flex flex-col-reverse gap-2 border-t border-[#edf0f5] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            {member && onDelete && !isSelf && (
              <button type="button" onClick={onDelete} className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-red-200 px-4 text-[13px] font-semibold text-red-600 transition hover:cursor-pointer hover:bg-red-50 sm:w-auto">
                <span className="material-symbols-outlined text-[18px]">delete</span>
                Excluir
              </button>
            )}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <button type="button" className={ghostBtn} onClick={onClose}>Cancelar</button>
            <button type="submit" className={primaryBtn} disabled={saving}>{saving ? 'Salvando...' : member ? 'Salvar' : 'Criar usuário'}</button>
          </div>
        </div>
      </form>
    </Modal>
  );
};

export const TeamSection: React.FC<{ currentUser: AdminUser }> = ({ currentUser }) => {
  const toast = useToast();
  const [members, setMembers] = useState<TeamMember[] | null>(null);
  const [roles, setRoles] = useState<AdminRoleRecord[]>([]);
  const [editing, setEditing] = useState<TeamMember | 'new' | null>(null);
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [sort, setSort] = useState<{ field: SortField; order: 'asc' | 'desc' }>({ field: 'name', order: 'asc' });

  const load = useCallback(async () => {
    try {
      const result = await adminRequest<{ users: TeamMember[]; roles: AdminRoleRecord[] }>('/api/admin/users');
      setMembers(result.users);
      setRoles(result.roles ?? []);
    } catch (error) {
      toast.error('Não foi possível carregar os usuários', errorMessage(error));
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const roleName = useCallback((id: string) => roles.find((item) => item.id === id)?.name ?? 'Sem cargo', [roles]);
  const memberRole = useCallback((member: TeamMember) => (member.from_crm ? 'Conta do CRM' : roleName(member.role)), [roleName]);

  const handleSort = (field: SortField) => {
    setSort((current) => ({ field, order: current.field === field && current.order === 'asc' ? 'desc' : 'asc' }));
    setPage(1);
  };

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = (members ?? []).filter((member) =>
      !term ||
      member.name.toLowerCase().includes(term) ||
      member.email.toLowerCase().includes(term) ||
      memberRole(member).toLowerCase().includes(term));
    const dir = sort.order === 'asc' ? 1 : -1;
    const value = (member: TeamMember) =>
      sort.field === 'role' ? memberRole(member) : sort.field === 'last_login_at' ? member.last_login_at ?? '' : member[sort.field];
    return [...list].sort((a, b) => dir * value(a).localeCompare(value(b), 'pt-BR', { sensitivity: 'base' }));
  }, [members, search, sort, memberRole]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const submit = async (values: MemberValues) => {
    setBusy(true);
    try {
      if (editing === 'new') {
        await adminRequest('/api/admin/users', { method: 'POST', body: { name: values.name, email: values.email, role: values.role, password: values.password } });
        toast.success('Usuário criado', `${values.name} já pode acessar o painel.`);
      } else if (editing) {
        const isSelf = editing.id === currentUser.id;
        await adminRequest(`/api/admin/users/${editing.id}`, {
          method: 'PATCH',
          body: {
            name: values.name,
            ...(isSelf ? {} : { role: values.role, active: values.active }),
            ...(values.password ? { password: values.password } : {}),
          },
        });
        toast.success('Usuário atualizado', values.name);
      }
      setEditing(null);
      await load();
    } catch (error) {
      toast.error('Não foi possível salvar o usuário', errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    try {
      await adminRequest(`/api/admin/users/${removing.id}`, { method: 'DELETE' });
      toast.success('Usuário excluído', removing.name);
      setRemoving(null);
      setEditing(null);
      await load();
    } catch (error) {
      toast.error('Não foi possível excluir o usuário', errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const sortHeader = (field: SortField, label: string) => {
    const active = sort.field === field;
    return (
      <th className="px-3 py-2.5" aria-sort={active ? (sort.order === 'asc' ? 'ascending' : 'descending') : 'none'}>
        <button type="button" onClick={() => handleSort(field)} className={`inline-flex items-center gap-1 uppercase tracking-[0.08em] transition-colors hover:cursor-pointer ${active ? 'text-[#344da8]' : 'hover:text-[#344da8]'}`}>
          {label}
          <span className={`material-symbols-outlined text-[15px] transition-transform ${active ? '' : 'opacity-40'} ${active && sort.order === 'desc' ? 'rotate-180' : ''}`}>
            {active ? 'expand_less' : 'unfold_more'}
          </span>
        </button>
      </th>
    );
  };

  return (
    <Card
      title="Usuários"
      subtitle="Os usuários são cadastrados e gerenciados no CRM: o mesmo login vale aqui. Quem ainda é só da loja passa para o CRM no próximo acesso."
      action={<a href={CRM_USERS_URL} target="_blank" rel="noopener noreferrer" className={primaryBtn}><span className="material-symbols-outlined text-[18px]">person_add</span>Cadastrar no CRM</a>}
    >
      <div className="relative mb-4 max-w-md">
        <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-[#8a8d96]">search</span>
        <input className={`${inputCls} pl-9`} placeholder="Buscar usuário, e-mail ou cargo..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      </div>

      {!members ? (
        <p className="py-8 text-center text-sm text-[#7b8497]">Carregando usuários...</p>
      ) : paged.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-[#8992a4]">
          <span className="material-symbols-outlined mb-2 text-[32px]">manage_accounts</span>
          <p className="text-sm">Nenhum usuário encontrado.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#e8ebf1]">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-[#fafbfc]">
              <tr className="border-b border-[#edf0f5] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8992a4]">
                {sortHeader('name', 'Nome')}
                {sortHeader('email', 'E-mail')}
                {sortHeader('role', 'Cargo')}
                <th className="px-3 py-2.5">Status</th>
                {sortHeader('last_login_at', 'Último acesso')}
              </tr>
            </thead>
            <tbody>
              {paged.map((member) => {
                const isSelf = member.id === currentUser.id;
                return (
                  <tr
                    key={member.id}
                    tabIndex={0}
                    onClick={() => setEditing(member)}
                    onKeyDown={(e) => { if (e.key === 'Enter') setEditing(member); }}
                    className="cursor-pointer border-b border-[#f1f3f7] transition-colors last:border-0 hover:bg-[#f7f8fb] focus-visible:outline-2 focus-visible:outline-[#4156b8]"
                  >
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#eef1fb] text-xs font-semibold uppercase text-[#4156b8]">{member.name.slice(0, 2)}</span>
                        <p className="min-w-0 break-words font-semibold text-[#24324b]">
                          {member.name}
                          {isSelf && <span className="ml-2 rounded-full bg-[#eef1fb] px-2 py-0.5 text-[10px] font-bold text-[#4156b8]">Você</span>}
                        </p>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-[#7b8497]">{member.email}</td>
                    <td className="px-3 py-3">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#eef1fb] px-2.5 py-0.5 text-xs font-semibold text-[#344da8]">
                        <span className="material-symbols-outlined text-[14px]">shield_person</span>
                        {memberRole(member)}
                      </span>
                      {!member.from_crm && <span className="ml-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">Só da loja</span>}
                    </td>
                    <td className="px-3 py-3">
                      {member.active ? (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">Ativo</span>
                      ) : (
                        <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">Bloqueado</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs text-[#7b8497]">{formatDate(member.last_login_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {filtered.length > 0 && (
        <Pagination
          page={currentPage}
          pageSize={pageSize}
          total={filtered.length}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      )}

      {editing && (
        <MemberForm
          key={editing === 'new' ? 'new' : editing.id}
          member={editing === 'new' ? null : editing}
          roles={roles}
          isSelf={editing !== 'new' && editing.id === currentUser.id}
          saving={busy}
          onClose={() => setEditing(null)}
          onSubmit={(values) => void submit(values)}
          onDelete={editing === 'new' ? undefined : () => setRemoving(editing)}
        />
      )}
      {removing && (
        <ConfirmDialog
          title="Excluir usuário?"
          heading="Esta ação não pode ser desfeita"
          message="O acesso será removido imediatamente. O histórico de atividades é mantido."
          subjectLabel="Usuário selecionado"
          subject={`${removing.name} · ${removing.email}`}
          confirmLabel="Excluir usuário"
          cancelLabel="Manter usuário"
          busy={busy}
          onConfirm={() => void remove()}
          onClose={() => setRemoving(null)}
        />
      )}
    </Card>
  );
};
