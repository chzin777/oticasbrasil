import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CustomSelect } from '../../../components/CustomSelect';
import { useToast } from '../../../components/ToastContext';
import { AdminPermission, AdminRoleRecord, AdminUser, adminRequest, errorMessage, PERMISSION_MODULES } from '../../../lib/adminApi';
import { Field, ghostBtn, inputCls, Modal, primaryBtn } from '../ui';
import { ConfirmDialog } from '../controls';

/* Permissões de acesso no mesmo formato de /permissoes do CRM: cards de cargos em cima, telas liberadas embaixo */

type Draft = Record<string, AdminPermission[]>;

const GROUPS = [...new Set(PERMISSION_MODULES.map((module) => module.group))];
const GROUP_ICONS: Record<string, string> = { Vendas: 'shopping_bag', 'Catálogo': 'inventory_2', 'Administração': 'admin_panel_settings' };
const ALL_KEYS = PERMISSION_MODULES.map((module) => module.key);

const samePermissions = (a: AdminPermission[], b: AdminPermission[]) =>
  a.length === b.length && a.every((key) => b.includes(key));

const Switch: React.FC<{ checked: boolean; disabled?: boolean; label: string; onChange: () => void }> = ({ checked, disabled, label, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={onChange}
    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors hover:cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4156b8] disabled:cursor-not-allowed disabled:opacity-60 ${checked ? 'bg-[#C4D600]' : 'bg-[#cdd3de]'}`}
  >
    <span className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
  </button>
);

const RoleForm: React.FC<{
  role: AdminRoleRecord | null;
  roles: AdminRoleRecord[];
  saving: boolean;
  onClose: () => void;
  onSubmit: (values: { name: string; description: string }) => void;
}> = ({ role, roles, saving, onClose, onSubmit }) => {
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [touched, setTouched] = useState(false);

  /* Nome vazio, longo demais ou igual ao de outro cargo (sem diferenciar maiúsculas): mostrado sob o campo */
  const problem = (() => {
    const trimmed = name.trim();
    if (!trimmed) return 'Informe o nome do cargo.';
    if (trimmed.length > 60) return 'Use até 60 caracteres.';
    const clash = roles.find((item) => item.id !== role?.id && item.name.trim().toLocaleLowerCase('pt-BR') === trimmed.toLocaleLowerCase('pt-BR'));
    return clash ? `Já existe um cargo chamado "${clash.name}".` : '';
  })();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (problem) return;
    onSubmit({ name: name.trim(), description: description.trim() });
  };

  return (
    <Modal title={role ? `Editar cargo: ${role.name}` : 'Novo cargo'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="-mt-2 text-xs text-[#7b8497]">
          {role ? 'Permissões e usuários do cargo continuam os mesmos.' : 'Depois de criar, escolha as telas que o cargo libera.'}
        </p>
        <Field label="Nome do cargo" required>
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setTouched(true)} maxLength={60} placeholder="Ex.: Supervisor de vendas" autoFocus />
          {touched && problem && <span className="mt-1 block text-xs font-semibold text-red-600">{problem}</span>}
        </Field>
        <Field label="Descrição" hint="Opcional. Ajuda a lembrar para quem é este cargo.">
          <textarea className={`${inputCls} min-h-20 resize-none`} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={240} placeholder="Ex.: Acompanha pedidos e clientes das lojas." />
        </Field>
        <div className="flex flex-col-reverse gap-2 border-t border-[#edf0f5] pt-4 sm:flex-row sm:justify-end">
          <button type="button" className={ghostBtn} onClick={onClose}>Cancelar</button>
          <button type="submit" className={primaryBtn} disabled={saving}>{saving ? 'Salvando...' : role ? 'Salvar cargo' : 'Criar cargo'}</button>
        </div>
      </form>
    </Modal>
  );
};

export const RolesSection: React.FC<{ currentUser: AdminUser }> = ({ currentUser }) => {
  const toast = useToast();
  const [roles, setRoles] = useState<AdminRoleRecord[] | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('all');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<AdminRoleRecord | 'new' | null>(null);
  const [deleting, setDeleting] = useState<AdminRoleRecord | null>(null);

  const load = useCallback(async (selectId?: string) => {
    try {
      const result = await adminRequest<{ roles: AdminRoleRecord[] }>('/api/admin/roles');
      setRoles(result.roles);
      setDraft(Object.fromEntries(result.roles.map((role) => [role.id, role.permissions])));
      setSelectedId((current) => selectId ?? (current && result.roles.some((role) => role.id === current) ? current : result.roles[0]?.id ?? null));
    } catch (error) {
      toast.error('Não foi possível carregar os cargos', errorMessage(error));
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = roles?.find((role) => role.id === selectedId) ?? null;
  const selectedDraft = selected ? draft[selected.id] ?? selected.permissions : [];
  const hasChanges = Boolean(selected && !samePermissions(selectedDraft, selected.permissions));
  const locked = selected?.locked === true;

  const setKeys = (keys: AdminPermission[], value: boolean) => {
    if (!selected || locked) return;
    setDraft((current) => {
      const base = current[selected.id] ?? selected.permissions;
      const next = value ? [...new Set([...base, ...keys])] : base.filter((key) => !keys.includes(key));
      return { ...current, [selected.id]: ALL_KEYS.filter((key) => next.includes(key)) };
    });
  };
  const toggle = (key: AdminPermission) => setKeys([key], !selectedDraft.includes(key));

  const discard = () => {
    if (!selected) return;
    setDraft((current) => ({ ...current, [selected.id]: selected.permissions }));
  };

  const savePermissions = async () => {
    if (!selected || !hasChanges) return;
    setSaving(true);
    try {
      await adminRequest(`/api/admin/roles/${encodeURIComponent(selected.id)}`, { method: 'PATCH', body: { permissions: selectedDraft } });
      toast.success('Permissões salvas', `${selected.name}: as mudanças valem no próximo carregamento do painel de cada usuário.`);
      await load(selected.id);
    } catch (error) {
      toast.error('Não foi possível salvar as permissões', errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const submitRole = async (values: { name: string; description: string }) => {
    setSaving(true);
    try {
      if (editing === 'new') {
        const result = await adminRequest<{ role: AdminRoleRecord }>('/api/admin/roles', { method: 'POST', body: { ...values, permissions: [] } });
        toast.success('Cargo criado', `Agora escolha as telas que "${values.name}" libera.`);
        setEditing(null);
        await load(result.role?.id);
      } else if (editing) {
        await adminRequest(`/api/admin/roles/${encodeURIComponent(editing.id)}`, { method: 'PATCH', body: values });
        toast.success(editing.name !== values.name ? `Cargo renomeado para "${values.name}"` : 'Cargo atualizado', 'Permissões e usuários do cargo continuam os mesmos.');
        setEditing(null);
        await load(editing.id);
      }
    } catch (error) {
      toast.error('Não foi possível salvar o cargo', errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const removeRole = async () => {
    if (!deleting) return;
    setSaving(true);
    try {
      await adminRequest(`/api/admin/roles/${encodeURIComponent(deleting.id)}`, { method: 'DELETE' });
      toast.success('Cargo excluído', deleting.name);
      setDeleting(null);
      await load(selectedId === deleting.id ? roles?.find((role) => role.id !== deleting.id)?.id : undefined);
    } catch (error) {
      toast.error('Não foi possível excluir o cargo', errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const term = search.trim().toLowerCase();
  const visibleRoles = useMemo(
    () => (roles ?? []).filter((role) =>
      !term || role.name.toLowerCase().includes(term) || (role.description ?? '').toLowerCase().includes(term) ||
      PERMISSION_MODULES.some((module) => role.permissions.includes(module.key) && module.label.toLowerCase().includes(term))),
    [roles, term],
  );
  const visibleModules = PERMISSION_MODULES.filter((module) =>
    (group === 'all' || module.group === group) &&
    (!term || module.label.toLowerCase().includes(term) || module.description.toLowerCase().includes(term) || (selected?.name ?? '').toLowerCase().includes(term)));
  const visibleGroups = GROUPS.filter((name) => visibleModules.some((module) => module.group === name));

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#e8ebf1] bg-white p-4 shadow-[0_1px_3px_rgba(20,35,68,0.04)] sm:p-5">
        <div>
          <h2 className="text-base font-semibold text-[#142344]">Permissões de acesso</h2>
          <p className="mt-1 text-xs text-[#7b8497]">Gerencie as telas e os níveis de acesso liberados para cada cargo do painel.</p>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-72">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-[#8a8d96]">search</span>
            <input type="search" className={`${inputCls} pl-9`} placeholder="Buscar cargo ou tela..." value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Buscar" />
          </div>
          <CustomSelect
            className={`${inputCls} sm:w-52`}
            value={group}
            onChange={setGroup}
            options={[{ value: 'all', label: 'Todos os grupos' }, ...GROUPS.map((name) => ({ value: name, label: name }))]}
            aria-label="Grupo"
          />
          <button type="button" className={`${primaryBtn} sm:ml-auto`} onClick={() => setEditing('new')}>
            <span className="material-symbols-outlined text-[18px]">add</span>
            Novo cargo
          </button>
        </div>

        {!roles ? (
          <p className="py-10 text-center text-sm text-[#7b8497]">Carregando cargos...</p>
        ) : (
          <div className="mt-5 grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {visibleRoles.map((role) => {
              const active = role.id === selectedId;
              const count = (draft[role.id] ?? role.permissions).length;
              return (
                <div key={role.id} className="relative h-full min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedId(role.id)}
                    aria-pressed={active}
                    className={`flex h-full w-full min-w-0 flex-col gap-2 rounded-xl border p-4 pr-20 text-left transition-all hover:cursor-pointer hover:shadow-md ${
                      active ? 'border-[#4156b8] bg-white shadow-md ring-1 ring-[#4156b8]' : 'border-[#e8ebf1] bg-white hover:border-[#cbd3e5]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <h3 title={role.name} className={`truncate text-[15px] font-bold ${active ? 'text-[#142344]' : 'text-[#24324b]'}`}>{role.name}</h3>
                      {role.isSystem && <span className="shrink-0 rounded bg-[#f1f3f7] px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[#7b8497]">Sistema</span>}
                    </div>
                    <p className="line-clamp-2 min-h-8 text-xs text-[#7b8497]">{role.description || 'Sem descrição.'}</p>
                    <div className="mt-auto flex items-center gap-3 pt-1 text-[11px] font-semibold text-[#68748a]">
                      <span className="inline-flex items-center gap-1"><span className="material-symbols-outlined text-[15px]">group</span>{role.users} {role.users === 1 ? 'usuário' : 'usuários'}</span>
                      <span className="inline-flex items-center gap-1"><span className="material-symbols-outlined text-[15px]">key</span>{role.locked ? 'Acesso total' : `${count} de ${ALL_KEYS.length}`}</span>
                    </div>
                  </button>
                  <div className="absolute right-2 top-2 flex gap-0.5">
                    <button type="button" title="Editar nome e descrição" aria-label={`Editar ${role.name}`} onClick={() => setEditing(role)} className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8992a4] transition hover:cursor-pointer hover:bg-[#f2f4f8] hover:text-[#142344]">
                      <span className="material-symbols-outlined text-[18px]">edit</span>
                    </button>
                    {!role.isSystem && (
                      <button type="button" title="Excluir cargo" aria-label={`Excluir ${role.name}`} onClick={() => setDeleting(role)} className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8992a4] transition hover:cursor-pointer hover:bg-red-50 hover:text-red-600">
                        <span className="material-symbols-outlined text-[18px]">delete</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {visibleRoles.length === 0 && <p className="col-span-full py-6 text-center text-sm text-[#7b8497]">Nenhum cargo encontrado.</p>}
          </div>
        )}
      </div>

      {selected && (
        <div className="rounded-2xl border border-[#e8ebf1] bg-white p-4 shadow-[0_1px_3px_rgba(20,35,68,0.04)] sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#8992a4]">Telas liberadas para</p>
              <h3 className="mt-0.5 truncate text-lg font-semibold text-[#142344]">{selected.name}</h3>
            </div>
            {!locked && (
              <div className="flex gap-2">
                <button type="button" className={ghostBtn} onClick={() => setKeys(ALL_KEYS, true)}>Marcar todas</button>
                <button type="button" className={ghostBtn} onClick={() => setKeys(ALL_KEYS, false)}>Desmarcar todas</button>
              </div>
            )}
          </div>

          {locked && (
            <div className="mt-4 flex items-start gap-3 rounded-xl border border-[#dfe5f6] bg-[#f4f6ff] px-4 py-3 text-xs text-[#344da8]">
              <span className="material-symbols-outlined text-[18px]">lock</span>
              <p>O Proprietário sempre tem acesso total ao painel. Para restringir alguém, coloque a pessoa em outro cargo.</p>
            </div>
          )}
          {!locked && selected.id === currentUser.role && (
            <div className="mt-4 flex items-start gap-3 rounded-xl border border-amber-100 bg-amber-50/70 px-4 py-3 text-xs text-[#785b2b]">
              <span className="material-symbols-outlined text-[18px]">info</span>
              <p>Este é o seu cargo. O acesso a Equipe e permissões não pode ser removido dele por você.</p>
            </div>
          )}

          <div className="mt-4 grid grid-cols-1 items-stretch gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visibleGroups.map((name) => {
              const items = visibleModules.filter((module) => module.group === name);
              const keys = items.map((item) => item.key);
              const activeCount = keys.filter((key) => selectedDraft.includes(key)).length;
              return (
                <section key={name} className="flex h-full min-w-0 flex-col rounded-xl border border-[#e8ebf1] p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="flex items-center gap-2 text-sm font-semibold text-[#142344]">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#eef1fb] text-[#4156b8]">
                        <span className="material-symbols-outlined text-[18px]">{GROUP_ICONS[name] ?? 'apps'}</span>
                      </span>
                      {name}
                    </p>
                    {!locked && (
                      <button
                        type="button"
                        onClick={() => setKeys(keys, activeCount !== keys.length)}
                        className="text-[11px] font-bold text-[#4156b8] hover:cursor-pointer hover:underline"
                      >
                        {activeCount === keys.length ? 'Desmarcar' : 'Marcar todas'}
                      </button>
                    )}
                  </div>
                  <ul className="space-y-2">
                    {items.map((item) => {
                      const checked = selectedDraft.includes(item.key);
                      return (
                        <li key={item.key} className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-[#f1f3f7] bg-[#fafbfc] px-3 py-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1.5 truncate text-sm font-medium text-[#24324b]">
                              <span className="material-symbols-outlined text-[16px] text-[#8992a4]">{item.icon}</span>
                              {item.label}
                            </p>
                            <p className="mt-0.5 line-clamp-2 text-[11px] text-[#8992a4]">{item.description}</p>
                          </div>
                          <Switch checked={checked} disabled={locked} label={`${checked ? 'Remover' : 'Conceder'} ${item.label}`} onChange={() => toggle(item.key)} />
                        </li>
                      );
                    })}
                  </ul>
                  <p className="mt-auto pt-4 text-[11px] font-medium tabular-nums text-[#7b8497]">{activeCount} de {keys.length} ativas</p>
                </section>
              );
            })}
            {visibleGroups.length === 0 && <p className="col-span-full py-6 text-center text-sm text-[#7b8497]">Nenhuma tela encontrada para a busca.</p>}
          </div>

          {hasChanges && (
            <div className="sticky bottom-3 z-10 mt-5 flex flex-col gap-3 rounded-xl border border-[#cbd3e5] bg-white/95 px-4 py-3 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-[#24324b]">Alterações não salvas em <span className="font-semibold">{selected.name}</span></p>
              <div className="flex gap-2">
                <button type="button" className={ghostBtn} onClick={discard} disabled={saving}>Descartar</button>
                <button type="button" className={primaryBtn} onClick={() => void savePermissions()} disabled={saving}>
                  <span className="material-symbols-outlined text-[18px]">save</span>
                  {saving ? 'Salvando...' : 'Salvar permissões'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {editing && roles && (
        <RoleForm
          key={editing === 'new' ? 'new' : editing.id}
          role={editing === 'new' ? null : editing}
          roles={roles}
          saving={saving}
          onClose={() => setEditing(null)}
          onSubmit={(values) => void submitRole(values)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Excluir cargo?"
          heading="Esta ação não pode ser desfeita"
          message={deleting.users > 0
            ? `Este cargo tem ${deleting.users} ${deleting.users === 1 ? 'usuário' : 'usuários'}. Troque o cargo deles em Usuários antes de excluir.`
            : 'O cargo será removido. Nenhum usuário está nele.'}
          subjectLabel="Cargo selecionado"
          subject={deleting.name}
          confirmLabel="Excluir cargo"
          cancelLabel="Manter cargo"
          busy={saving}
          onConfirm={() => void removeRole()}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
};
