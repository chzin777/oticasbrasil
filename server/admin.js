import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { loadSettings, normalizeSettings, SettingsError, validateSettings } from './settings.js';
import { settleCanceledPayment } from './asaas.js';
import { crmAdminAuth } from './integration.js';
import { vm7OrdersEnabled } from './vm7Orders.js';
import { referralReport } from './referrals.js';
import { productEdits } from './teamReport.js';

/* Telas que um cargo pode liberar. Os cargos ficam em admin_roles (editáveis no painel, como no CRM). */
export const PERMISSION_KEYS = ['catalog', 'orders', 'customers', 'integration', 'integration_send', 'settings', 'team', 'audit'];
/* Cargo do sistema com acesso total: permissões travadas e a loja nunca fica sem um usuário ativo nele */
const OWNER_ROLE = 'owner';

const normalizePermissions = (value) =>
  Array.isArray(value) ? PERMISSION_KEYS.filter((key) => value.includes(key)) : null;

const ROLE_SLUG = (name) =>
  name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'cargo';

const ORDER_STATUSES = ['awaiting_payment', 'payment_confirmed', 'processing', 'shipped', 'completed', 'canceled'];
const PAYMENT_STATUSES = ['demo_unpaid', 'pending', 'partially_paid', 'paid', 'overdue', 'refunded', 'refund_pending', 'canceled'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* Usuário do CRM: permissões do cargo no CRM; usuário só do painel: permissões do cargo daqui */
const publicUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  roleName: user.crm_user_id ? 'Conta do CRM' : user.role_name ?? user.role,
  permissions: user.crm_user_id
    ? normalizePermissions(user.crm_permissions) ?? []
    : user.role === OWNER_ROLE ? PERMISSION_KEYS : normalizePermissions(user.permissions) ?? [],
  mustChangePassword: !user.crm_user_id && user.must_change_password === true,
  fromCrm: Boolean(user.crm_user_id),
});

/* Revalida no CRM quem entrou com o login de lá (bloqueio ou permissão mudada vale em até 5 minutos) */
const CRM_RECHECK_MS = 5 * 60 * 1000;
const crmCheckedAt = new Map();

export const loadPoliciesWithProducts = async (queryable) => {
  const { rows: policies } = await queryable.query(
    `SELECT id::text, name, trigger_type, discount_type, discount_value, active, all_products,
            duration_value, duration_unit, value_operator, min_cart_value, max_cart_value,
            quantity_operator, min_items, max_items, idle_duration_value, idle_duration_unit,
            channels, progression_steps, created_at, updated_at
     FROM discount_policies ORDER BY created_at DESC`,
  );
  if (policies.length === 0) return [];

  const policyIds = policies.map((p) => p.id);
  const { rows: products } = await queryable.query(
    'SELECT policy_id::text AS policy_id, product_id FROM discount_policy_products WHERE policy_id = ANY($1::uuid[])',
    [policyIds],
  );

  const productMap = new Map();
  for (const p of products) {
    if (!productMap.has(p.policy_id)) productMap.set(p.policy_id, []);
    productMap.get(p.policy_id).push(p.product_id);
  }

  return policies.map((p) => ({
    id: p.id,
    name: p.name,
    trigger: p.trigger_type,
    discountType: p.discount_type,
    discountValue: Number(p.discount_value),
    active: p.active,
    allProducts: p.all_products,
    duration: p.duration_value ? { value: p.duration_value, unit: p.duration_unit } : null,
    valueOperator: p.value_operator,
    minCartValue: p.min_cart_value ? Number(p.min_cart_value) : null,
    maxCartValue: p.max_cart_value ? Number(p.max_cart_value) : null,
    quantityOperator: p.quantity_operator,
    minItems: p.min_items,
    maxItems: p.max_items,
    idleDuration: p.idle_duration_value ? { value: p.idle_duration_value, unit: p.idle_duration_unit } : null,
    channels: p.channels || [],
    progressionSteps: p.progression_steps || [],
    productIds: productMap.get(p.id) || [],
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  }));
};

/* Referência do fabricante, tirada do nome do VM7: "OCS RAY BAN  REF-3016 1145O5" -> "3016 1145O5";
   sem "REF" no nome, vale o que vem depois da marca: "ARM TOM FORD FT5420 074" -> "FT5420 074" */
export const productReference = (erpName, brand = '') => {
  const name = String(erpName || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const marked = name.match(/\bREF(?=[\s\-_.\d])[\s\-_.]*(.+)$/);
  if (marked) return marked[1];
  const prefix = name.match(/^(?:ARM|OCS) (.+)$/);
  const label = String(brand || '').toUpperCase().replace(/\s+/g, ' ').trim();
  return prefix && label && prefix[1].startsWith(`${label} `) && /\d/.test(prefix[1]) ? prefix[1].slice(label.length + 1) : '';
};

/* Nome usado só no painel: o cadastrado ou, sem ele, o do VM7 */
const internalProductName = (product, erpName) =>
  String(product?.internalName || erpName || product?.erpName || '').replace(/\s+/g, ' ').trim();

export const registerAdminRoutes = (app, deps) => {
  const {
    pool,
    jsonError,
    hashPassword,
    verifyPassword,
    getSession,
    createSession,
    destroySession,
    requireSameOrigin,
    limitAttempts,
    loadStoreState,
    currentProducts,
    enqueueIntegrationEvent,
    getStorePromotions,
    enqueueOrderEvent,
    enqueueHistoricalSync,
    integrationConfigured,
    mediaDirectory,
    getCatalogStock = async () => null,
  } = deps;

  const findActiveAdmin = async (id) => {
    if (!UUID.test(String(id))) return null;
    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.email, u.role, u.active, u.must_change_password, u.crm_user_id, u.crm_permissions,
              r.name AS role_name, r.permissions
       FROM admin_users u JOIN admin_roles r ON r.id = u.role
       WHERE u.id = $1`,
      [id],
    );
    let admin = rows[0];
    if (!admin?.active) return null;
    if (admin.crm_user_id && Date.now() - (crmCheckedAt.get(admin.id) || 0) > CRM_RECHECK_MS) {
      const { status, data } = await crmAdminAuth({ userId: admin.crm_user_id });
      // CRM fora do ar: segue com as últimas permissões conhecidas e tenta de novo na próxima
      if (status === 200 && data) {
        crmCheckedAt.set(admin.id, Date.now());
        const permissions = data.active ? normalizePermissions(data.permissions) ?? [] : [];
        const { rows: updated } = await pool.query(
          `UPDATE admin_users SET crm_permissions = $1, active = $2, name = COALESCE($3, name), updated_at = NOW()
            WHERE id = $4 RETURNING active, name, crm_permissions`,
          [permissions, Boolean(data.active) && permissions.length > 0, data.name || null, admin.id],
        );
        admin = { ...admin, ...updated[0] };
        if (!admin.active) return null;
      }
    }
    return { ...admin, permissions: publicUser(admin).permissions };
  };

  /* Login com o usuário do CRM: cria (ou atualiza) o usuário do painel ligado à conta do CRM */
  const loginWithCrm = async (email, password, provisionName = null) => {
    // provisionName: usuário antigo só do painel com a senha já conferida aqui; o CRM cria a conta dele se não existir
    const { status, data } = await crmAdminAuth(provisionName ? { email, password, name: provisionName, provision: true } : { email, password });
    if (status === 0) return { error: 'Não foi possível confirmar seu login no CRM agora. Tente de novo em instantes.', code: 503 };
    if (status !== 200 || !data?.user?.id) return { error: data?.error || 'E-mail ou senha incorretos.', code: status === 403 ? 403 : 401 };
    const permissions = normalizePermissions(data.permissions) ?? [];
    if (!permissions.length) return { error: 'Seu usuário do CRM não tem acesso ao painel da loja.', code: 403 };
    // Mesmo e-mail de um usuário só do painel: passa a ser a conta do CRM (permissões de lá)
    const { rows } = await pool.query(
      `INSERT INTO admin_users (name, email, password_hash, role, crm_user_id, crm_permissions, must_change_password)
       VALUES ($1, $2, '!crm', 'crm', $3, $4, FALSE)
       ON CONFLICT (email) DO UPDATE
         SET name = EXCLUDED.name, crm_user_id = EXCLUDED.crm_user_id, crm_permissions = EXCLUDED.crm_permissions,
             active = TRUE, must_change_password = FALSE, updated_at = NOW()
       RETURNING id, name, email, role, active, must_change_password, crm_user_id, crm_permissions`,
      [String(data.user.name || email).slice(0, 120), String(data.user.email || email).toLowerCase(), String(data.user.id), permissions],
    );
    crmCheckedAt.set(rows[0].id, Date.now());
    return { user: rows[0] };
  };

  /* Quem ainda está com a senha provisória só pode trocá-la */
  const requireAdmin = (permission, { allowPendingPassword = false } = {}) => async (req, res, next) => {
    try {
      const session = await getSession(req);
      const admin = session?.role === 'admin' ? await findActiveAdmin(session.id) : null;
      if (!admin) return jsonError(res, 401, 'Acesso administrativo necessário.');
      if (admin.must_change_password && !allowPendingPassword) {
        return jsonError(res, 403, 'Crie uma nova senha para continuar.');
      }
      if (permission && !admin.permissions.includes(permission)) {
        return jsonError(res, 403, 'Você não tem permissão para esta ação.');
      }
      req.admin = admin;
      next();
    } catch (error) {
      next(error);
    }
  };

  const audit = async (actor, action, entity, entityId, details = {}) => {
    try {
      await pool.query(
        `INSERT INTO audit_log (actor_id, actor_name, action, entity, entity_id, details)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
        [actor?.id ?? null, actor?.name ?? 'Sistema', action, entity, entityId ? String(entityId) : null, JSON.stringify(details)],
      );
    } catch (error) {
      console.error('Falha ao registrar atividade:', error.message);
    }
  };

  const validId = (req, res) => {
    if (UUID.test(req.params.id)) return true;
    jsonError(res, 400, 'Identificador inválido.');
    return false;
  };

  /* ---------- Sessão ---------- */

  app.get('/api/admin/session', async (req, res, next) => {
    try {
      const session = await getSession(req);
      const admin = session?.role === 'admin' ? await findActiveAdmin(session.id) : null;
      res.json(admin ? { authenticated: true, user: publicUser(admin) } : { authenticated: false });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/admin/login', requireSameOrigin, limitAttempts, async (req, res, next) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const { rows } = await pool.query(
        `SELECT u.id, u.name, u.email, u.role, u.active, u.must_change_password, u.password_hash, u.crm_user_id, u.crm_permissions,
                r.name AS role_name, r.permissions
         FROM admin_users u LEFT JOIN admin_roles r ON r.id = u.role
         WHERE u.email = $1`,
        [email],
      );
      let user = rows[0];
      if (!email || !password) return jsonError(res, 401, 'E-mail ou senha incorretos.');
      // Usuários são gerenciados no CRM: o login sempre confere lá primeiro. Usuário antigo só do painel com a senha
      // certa aqui passa a ser conta do CRM (criada lá com a mesma senha); se o CRM recusar ou estiver fora, entra pela senha daqui.
      const localValid = Boolean(user) && !user.crm_user_id && user.password_hash !== '!crm' && user.active && Boolean(user.role_name)
        && (await verifyPassword(password, user.password_hash));
      const crm = await loginWithCrm(email, password, localValid ? user.name : null);
      if (!crm.error) user = crm.user;
      else if (!localValid) return jsonError(res, crm.code, crm.error);
      await req.resetLoginAttempts();
      await pool.query('UPDATE admin_users SET last_login_at = NOW() WHERE id = $1', [user.id]);
      await createSession(res, { id: user.id, email: user.email, name: user.name, role: 'admin' });
      await audit(user, 'auth.login', 'admin_user', user.id);
      res.json({ authenticated: true, user: publicUser(user) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/admin/logout', requireSameOrigin, async (req, res, next) => {
    try {
      await destroySession(req, res);
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Conta do administrador logado ---------- */

  app.patch('/api/admin/me', requireSameOrigin, requireAdmin(), async (req, res, next) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      if (name.length < 2 || name.length > 120) return jsonError(res, 400, 'Informe um nome com 2 a 120 caracteres.');
      await pool.query('UPDATE admin_users SET name = $1, updated_at = NOW() WHERE id = $2', [name, req.admin.id]);
      const user = { ...req.admin, name };
      await audit(user, 'account.update', 'admin_user', user.id);
      res.json({ user: publicUser(user) });
    } catch (error) {
      next(error);
    }
  });

  app.put('/api/admin/password', requireSameOrigin, requireAdmin(undefined, { allowPendingPassword: true }), async (req, res, next) => {
    try {
      const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      const { rows } = await pool.query('SELECT password_hash FROM admin_users WHERE id = $1', [req.admin.id]);
      if (!rows[0] || !(await verifyPassword(currentPassword, rows[0].password_hash))) {
        return jsonError(res, 401, 'A senha atual está incorreta.');
      }
      if (newPassword.length < 12 || newPassword.length > 256) {
        return jsonError(res, 400, 'A nova senha deve ter pelo menos 12 caracteres.');
      }
      if (newPassword === currentPassword) {
        return jsonError(res, 400, 'A nova senha precisa ser diferente da atual.');
      }
      await pool.query(
        'UPDATE admin_users SET password_hash = $1, must_change_password = FALSE, updated_at = NOW() WHERE id = $2',
        [await hashPassword(newPassword), req.admin.id],
      );
      await audit(req.admin, 'account.password_changed', 'admin_user', req.admin.id);
      res.json({ changed: true, user: publicUser({ ...req.admin, must_change_password: false }) });
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Estado do catálogo ---------- */

  app.get('/api/admin/state', requireAdmin(), async (_req, res, next) => {
    try {
      const { rows } = await pool.query(
        'SELECT data, md5(data::text) AS revision FROM store_state WHERE id = 1',
      );
      res.json({ state: rows[0]?.data ?? null, revision: rows[0]?.revision ?? null });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/admin/product-images', requireSameOrigin, requireAdmin('catalog'), async (req, res, next) => {
    try {
      const dataUrl = req.body?.dataUrl;
      const match = typeof dataUrl === 'string'
        ? /^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl)
        : null;
      if (!match) return jsonError(res, 400, 'O arquivo enviado não é uma imagem compatível.');
      const image = Buffer.from(match[2], 'base64');
      if (!image.length || image.length > 6 * 1024 * 1024) {
        return jsonError(res, 413, 'A imagem excede o limite de 6 MB.');
      }
      const extension = match[1] === 'jpeg' ? 'jpg' : match[1];
      const filename = `product-${randomUUID()}.${extension}`;
      await mkdir(mediaDirectory, { recursive: true });
      await writeFile(path.join(mediaDirectory, filename), image, { flag: 'wx', mode: 0o644 });
      res.status(201).json({ url: `/media/${filename}` });
    } catch (error) {
      next(error);
    }
  });

  app.put('/api/admin/state', requireSameOrigin, requireAdmin('catalog'), async (req, res, next) => {
    const client = await pool.connect().catch(next);
    if (!client) return;
    try {
      if (
        !req.body ||
        typeof req.body !== 'object' ||
        Array.isArray(req.body) ||
        !Object.prototype.hasOwnProperty.call(req.body, 'state') ||
        !Object.prototype.hasOwnProperty.call(req.body, 'revision') ||
        (req.body.revision !== null && (typeof req.body.revision !== 'string' || !/^[a-f0-9]{32}$/i.test(req.body.revision)))
      ) {
        return jsonError(res, 400, 'Os dados da loja são inválidos.');
      }
      if (!req.body.state || typeof req.body.state !== 'object' || Array.isArray(req.body.state)) {
        return jsonError(res, 400, 'Os dados da loja são inválidos.');
      }
      await client.query('BEGIN');
      await client.query("SELECT pg_advisory_xact_lock(hashtext('oticasbrasil.store_state'))");
      const { rows: previousRows } = await client.query(
        'SELECT data, md5(data::text) AS revision FROM store_state WHERE id = 1 FOR UPDATE',
      );
      const currentRevision = previousRows[0]?.revision ?? null;
      if (req.body.revision !== currentRevision) {
        await client.query('ROLLBACK');
        return jsonError(res, 409, 'Os dados da loja mudaram em outra sessão. Recarregue o painel antes de salvar novamente.');
      }
      const incomingState = req.body.state;
      // Um navegador sem a lista de cupons (carregada da vitrine) nunca apaga os cupons já salvos
      const nextState = incomingState.coupons && typeof incomingState.coupons === 'object'
        ? incomingState
        : { ...incomingState, coupons: previousRows[0]?.data?.coupons ?? null };
      const { rows: savedRows } = await client.query(
        `INSERT INTO store_state (id, data, updated_at)
         VALUES (1, $1::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()
         RETURNING md5(data::text) AS revision`,
        [JSON.stringify(nextState)],
      );
      // Histórico: guarda a versão anterior e registra quem ativou/inativou produtos neste salvamento
      if (previousRows[0]?.data) {
        await client.query(
          `INSERT INTO store_state_history (data, actor_id, actor_name) VALUES ($1::jsonb, $2, $3)`,
          [JSON.stringify(previousRows[0].data), req.admin?.id ?? null, req.admin?.name ?? 'Sistema'],
        );
        await client.query(
          `DELETE FROM store_state_history
            WHERE id < (SELECT id FROM store_state_history ORDER BY id DESC OFFSET 499 LIMIT 1)`,
        );
      }
      const activeIds = (state) => new Set([
        ...Object.values(state?.overrides && typeof state.overrides === 'object' ? state.overrides : {}),
        ...(Array.isArray(state?.custom) ? state.custom : []),
      ].filter((product) => product && product.active === true).map((product) => String(product.id)));
      const wasActive = activeIds(previousRows[0]?.data);
      const isActive = activeIds(nextState);
      const activated = [...isActive].filter((id) => !wasActive.has(id));
      const deactivated = [...wasActive].filter((id) => !isActive.has(id));
      if (activated.length || deactivated.length) {
        await client.query(
          `INSERT INTO audit_log (actor_id, actor_name, action, entity, entity_id, details)
           VALUES ($1, $2, 'catalog.active_changed', 'store_state', NULL, $3::jsonb)`,
          [req.admin?.id ?? null, req.admin?.name ?? 'Sistema', JSON.stringify({
            activated, deactivated, activeBefore: wasActive.size, activeAfter: isActive.size, ip: req.ip,
          })],
        );
      }
      const edits = previousRows[0]?.data ? productEdits(previousRows[0].data, nextState, [...activated, ...deactivated]) : { edited: [], created: [] };
      if (edits.edited.length || edits.created.length) {
        await client.query(
          `INSERT INTO audit_log (actor_id, actor_name, action, entity, entity_id, details)
           VALUES ($1, $2, 'catalog.products_edited', 'store_state', NULL, $3::jsonb)`,
          [req.admin?.id ?? null, req.admin?.name ?? 'Sistema', JSON.stringify(edits)],
        );
      }
      const previousPromotions = getStorePromotions(previousRows[0]?.data);
      const nextPromotions = getStorePromotions(nextState);
      if (JSON.stringify(previousPromotions) !== JSON.stringify(nextPromotions)) {
        await enqueueIntegrationEvent(client, 'promotions.snapshot', nextPromotions);
      }
      await client.query('COMMIT');
      res.json({ saved: true, revision: savedRows[0].revision });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      next(error);
    } finally {
      client.release();
    }
  });

  /* ---------- Configurações da loja ---------- */

  app.get('/api/admin/settings', requireAdmin('settings'), async (_req, res, next) => {
    try {
      res.json({ settings: await loadSettings(pool) });
    } catch (error) {
      next(error);
    }
  });

  app.put('/api/admin/settings', requireSameOrigin, requireAdmin('settings'), async (req, res, next) => {
    try {
      const previous = await loadSettings(pool);
      // O Indique e ganhe tem tela própria: salvar outra parte não pode trazer valores antigos dele
      const settings = normalizeSettings({ ...req.body, referral: previous.referral });
      validateSettings(settings);
      await pool.query(
        `INSERT INTO store_settings (id, data, updated_at)
         VALUES (1, $1::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
        [JSON.stringify(settings)],
      );
      const sections = Object.keys(settings).filter(
        (key) => JSON.stringify(settings[key]) !== JSON.stringify(previous[key]),
      );
      if (sections.length) await audit(req.admin, 'settings.update', 'settings', null, { sections });
      res.json({ settings });
    } catch (error) {
      if (error instanceof SettingsError) return jsonError(res, 400, error.message);
      next(error);
    }
  });

  /* ---------- Indique e ganhe (Marketing) ---------- */

  app.get('/api/admin/referral', requireAdmin('catalog'), async (_req, res, next) => {
    try {
      res.json({ referral: (await loadSettings(pool)).referral, report: await referralReport(pool) });
    } catch (error) {
      next(error);
    }
  });

  app.put('/api/admin/referral', requireSameOrigin, requireAdmin('catalog'), async (req, res, next) => {
    try {
      const previous = await loadSettings(pool);
      const settings = normalizeSettings({ ...previous, referral: req.body });
      validateSettings(settings);
      await pool.query(
        `INSERT INTO store_settings (id, data, updated_at)
         VALUES (1, $1::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
        [JSON.stringify(settings)],
      );
      if (JSON.stringify(settings.referral) !== JSON.stringify(previous.referral)) {
        await audit(req.admin, 'settings.update', 'settings', null, { sections: ['referral'] });
      }
      res.json({ settings });
    } catch (error) {
      if (error instanceof SettingsError) return jsonError(res, 400, error.message);
      next(error);
    }
  });

  /* ---------- Equipe ---------- */

  const roleExists = async (queryable, id) => {
    if (typeof id !== 'string' || !id) return false;
    const { rows } = await queryable.query('SELECT 1 FROM admin_roles WHERE id = $1', [id]);
    return rows.length > 0;
  };

  const listRoles = async () => {
    const { rows } = await pool.query(
      `SELECT r.id, r.name, r.description, r.permissions, r.is_system, r.created_at,
              (SELECT COUNT(*)::int FROM admin_users u WHERE u.role = r.id) AS users
       FROM admin_roles r
       ORDER BY r.is_system DESC, CASE r.id WHEN 'owner' THEN 0 WHEN 'manager' THEN 1 WHEN 'editor' THEN 2 WHEN 'support' THEN 3 ELSE 4 END, LOWER(r.name)`,
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      permissions: row.id === OWNER_ROLE ? PERMISSION_KEYS : normalizePermissions(row.permissions) ?? [],
      isSystem: row.is_system,
      locked: row.id === OWNER_ROLE,
      users: row.users,
    }));
  };

  app.get('/api/admin/users', requireAdmin('team'), async (_req, res, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT id, name, email, role, active, last_login_at, created_at, crm_user_id IS NOT NULL AS from_crm
         FROM admin_users ORDER BY created_at ASC`,
      );
      res.json({ users: rows, roles: await listRoles() });
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Cargos e permissões ---------- */

  const roleNameProblem = async (name, exceptId = null) => {
    if (name.length < 2 || name.length > 60) return 'Use um nome de cargo com 2 a 60 caracteres.';
    const { rows } = await pool.query(
      'SELECT name FROM admin_roles WHERE LOWER(name) = LOWER($1) AND ($2::text IS NULL OR id <> $2) LIMIT 1',
      [name, exceptId],
    );
    return rows[0] ? `Já existe um cargo chamado "${rows[0].name}".` : null;
  };

  app.get('/api/admin/roles', requireAdmin('team'), async (_req, res, next) => {
    try {
      res.json({ roles: await listRoles(), permissionKeys: PERMISSION_KEYS });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/admin/roles', requireSameOrigin, requireAdmin('team'), async (req, res, next) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 240) : '';
      const problem = await roleNameProblem(name);
      if (problem) return jsonError(res, 400, problem);
      const permissions = normalizePermissions(req.body?.permissions) ?? [];
      const id = `${ROLE_SLUG(name)}-${Date.now().toString(36)}`;
      await pool.query(
        'INSERT INTO admin_roles (id, name, description, permissions) VALUES ($1, $2, $3, $4)',
        [id, name, description || null, permissions],
      );
      await audit(req.admin, 'role.create', 'admin_role', id, { name, permissions });
      res.status(201).json({ role: (await listRoles()).find((role) => role.id === id) });
    } catch (error) {
      if (error?.code === '23505') return jsonError(res, 409, 'Já existe um cargo com este nome.');
      next(error);
    }
  });

  app.patch('/api/admin/roles/:id', requireSameOrigin, requireAdmin('team'), async (req, res, next) => {
    try {
      const { id } = req.params;
      const { rows: current } = await pool.query('SELECT id, name FROM admin_roles WHERE id = $1', [id]);
      if (!current[0]) return jsonError(res, 404, 'Cargo não encontrado.');
      const body = req.body || {};
      const updates = [];
      const values = [];
      const push = (column, value) => {
        values.push(value);
        updates.push(`${column} = $${values.length}`);
      };
      if (body.name !== undefined) {
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        const problem = await roleNameProblem(name, id);
        if (problem) return jsonError(res, 400, problem);
        push('name', name);
      }
      if (body.description !== undefined) {
        const description = typeof body.description === 'string' ? body.description.trim().slice(0, 240) : '';
        push('description', description || null);
      }
      if (body.permissions !== undefined) {
        if (id === OWNER_ROLE) return jsonError(res, 400, 'As permissões do Proprietário são fixas: ele sempre tem acesso total.');
        const permissions = normalizePermissions(body.permissions);
        if (!permissions) return jsonError(res, 400, 'Permissões inválidas.');
        /* Quem edita não pode tirar do próprio cargo o acesso a Equipe e permissões */
        if (id === req.admin.role && !permissions.includes('team')) {
          return jsonError(res, 400, 'Você não pode remover do seu próprio cargo o acesso a Equipe e permissões.');
        }
        push('permissions', permissions);
      }
      if (!updates.length) return jsonError(res, 400, 'Nenhuma alteração informada.');
      values.push(id);
      await pool.query(`UPDATE admin_roles SET ${updates.join(', ')}, updated_at = NOW() WHERE id = $${values.length}`, values);
      await audit(req.admin, 'role.update', 'admin_role', id, {
        fields: updates.map((entry) => entry.split(' = ')[0]),
        permissions: body.permissions,
      });
      res.json({ role: (await listRoles()).find((role) => role.id === id) });
    } catch (error) {
      if (error?.code === '23505') return jsonError(res, 409, 'Já existe um cargo com este nome.');
      next(error);
    }
  });

  app.delete('/api/admin/roles/:id', requireSameOrigin, requireAdmin('team'), async (req, res, next) => {
    try {
      const { id } = req.params;
      const { rows } = await pool.query(
        `SELECT r.name, r.is_system, (SELECT COUNT(*)::int FROM admin_users u WHERE u.role = r.id) AS users
         FROM admin_roles r WHERE r.id = $1`,
        [id],
      );
      if (!rows[0]) return jsonError(res, 404, 'Cargo não encontrado.');
      if (rows[0].is_system) return jsonError(res, 400, 'Cargos do sistema não podem ser excluídos.');
      if (rows[0].users > 0) {
        return jsonError(res, 400, `Este cargo tem ${rows[0].users} ${rows[0].users === 1 ? 'usuário' : 'usuários'}. Troque o cargo deles antes de excluir.`);
      }
      await pool.query('DELETE FROM admin_roles WHERE id = $1', [id]);
      await audit(req.admin, 'role.delete', 'admin_role', id, { name: rows[0].name });
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  /* Usuários novos são cadastrados só no CRM (/usuarios); o login da loja usa a conta de lá */
  app.post('/api/admin/users', requireSameOrigin, requireAdmin('team'), (_req, res) => {
    jsonError(res, 410, 'Cadastre novos usuários no CRM, em Usuários. O login do CRM já vale para o painel da loja.');
  });

  /* Garante que a loja nunca fique sem um proprietário ativo */
  const withOwnerGuard = async (callback) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT id FROM admin_users WHERE role = 'owner' AND active FOR UPDATE");
      const result = await callback(client);
      await client.query(result.ok ? 'COMMIT' : 'ROLLBACK');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  };

  const hasAnotherOwner = async (client, id) => {
    const { rows } = await client.query(
      "SELECT 1 FROM admin_users WHERE role = 'owner' AND active AND id <> $1 LIMIT 1",
      [id],
    );
    return rows.length > 0;
  };

  app.patch('/api/admin/users/:id', requireSameOrigin, requireAdmin('team'), async (req, res, next) => {
    try {
      if (!validId(req, res)) return;
      const { id } = req.params;
      const body = req.body || {};
      const updates = [];
      const values = [];
      const push = (column, value) => {
        values.push(value);
        updates.push(`${column} = $${values.length}`);
      };

      if (body.name !== undefined) {
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        if (name.length < 2 || name.length > 120) return jsonError(res, 400, 'Informe um nome com 2 a 120 caracteres.');
        push('name', name);
      }
      if (body.role !== undefined) {
        if (!(await roleExists(pool, body.role))) return jsonError(res, 400, 'Escolha um cargo válido.');
        push('role', body.role);
      }
      if (body.active !== undefined) {
        if (typeof body.active !== 'boolean') return jsonError(res, 400, 'Situação inválida.');
        push('active', body.active);
      }
      if (body.password !== undefined) {
        if (typeof body.password !== 'string' || body.password.length < 12 || body.password.length > 256) {
          return jsonError(res, 400, 'A senha deve ter pelo menos 12 caracteres.');
        }
        push('password_hash', await hashPassword(body.password));
        /* Senha definida por outra pessoa vira provisória */
        if (id !== req.admin.id) push('must_change_password', true);
      }
      if (!updates.length) return jsonError(res, 400, 'Nenhuma alteração informada.');
      if (id === req.admin.id && (body.role !== undefined || body.active !== undefined)) {
        return jsonError(res, 400, 'Você não pode alterar o próprio perfil ou desativar a própria conta.');
      }

      const result = await withOwnerGuard(async (client) => {
        const { rows: current } = await client.query('SELECT role, active FROM admin_users WHERE id = $1', [id]);
        if (!current[0]) return { ok: false, status: 404, message: 'Usuário não encontrado.' };
        const losesOwner = current[0].role === 'owner' && current[0].active &&
          ((body.role !== undefined && body.role !== 'owner') || body.active === false);
        if (losesOwner && !(await hasAnotherOwner(client, id))) {
          return { ok: false, status: 400, message: 'Mantenha pelo menos um proprietário ativo.' };
        }
        values.push(id);
        const { rows } = await client.query(
          `UPDATE admin_users SET ${updates.join(', ')}, updated_at = NOW()
           WHERE id = $${values.length}
           RETURNING id, name, email, role, active, last_login_at, created_at`,
          values,
        );
        return { ok: true, user: rows[0] };
      });

      if (!result.ok) return jsonError(res, result.status, result.message);
      await audit(req.admin, 'user.update', 'admin_user', id, {
        fields: updates.map((entry) => entry.split(' = ')[0]).filter((field) => field !== 'password_hash'),
        passwordReset: body.password !== undefined,
        role: body.role,
        active: body.active,
      });
      res.json({ user: result.user });
    } catch (error) {
      next(error);
    }
  });

  app.delete('/api/admin/users/:id', requireSameOrigin, requireAdmin('team'), async (req, res, next) => {
    try {
      if (!validId(req, res)) return;
      const { id } = req.params;
      if (id === req.admin.id) return jsonError(res, 400, 'Você não pode excluir a própria conta.');
      const result = await withOwnerGuard(async (client) => {
        const { rows } = await client.query('SELECT email, role, active FROM admin_users WHERE id = $1', [id]);
        if (!rows[0]) return { ok: false, status: 404, message: 'Usuário não encontrado.' };
        if (rows[0].role === 'owner' && rows[0].active && !(await hasAnotherOwner(client, id))) {
          return { ok: false, status: 400, message: 'Mantenha pelo menos um proprietário ativo.' };
        }
        await client.query('DELETE FROM admin_users WHERE id = $1', [id]);
        return { ok: true, email: rows[0].email };
      });
      if (!result.ok) return jsonError(res, result.status, result.message);
      await audit(req.admin, 'user.delete', 'admin_user', id, { email: result.email });
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Clientes ---------- */

  app.post('/api/admin/integrations/sync', requireSameOrigin, requireAdmin('customers'), async (_req, res, next) => {
    try {
      if (!integrationConfigured) return jsonError(res, 503, 'Configure a integração com o CRM antes de sincronizar.');
      const state = await loadStoreState();
      const promotions = getStorePromotions(state);
      const products = currentProducts(state);
      const queued = await enqueueHistoricalSync(pool, promotions, products);
      await audit(_req.admin, 'integration.backfill', 'commerce', null, queued);
      res.status(202).json({ queued });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/admin/customers', requireAdmin('customers'), async (_req, res, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT c.id, c.name, c.email, c.phone, c.cpf, c.address, c.blocked, c.guest, c.created_at,
                COUNT(o.id)::int AS orders_count,
                COALESCE(SUM(o.total) FILTER (WHERE o.status <> 'canceled'), 0)::float AS total_spent,
                MAX(o.created_at) AS last_order_at
         FROM customers c
         LEFT JOIN orders o ON o.customer_id = c.id
         GROUP BY c.id
         HAVING NOT c.guest OR COUNT(o.id) > 0
         ORDER BY c.created_at DESC
         LIMIT 2000`,
      );
      res.json({ customers: rows });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/admin/customers/:id', requireAdmin('customers'), async (req, res, next) => {
    try {
      if (!validId(req, res)) return;
      const { rows: customerRows } = await pool.query(
        `SELECT c.id, c.name, c.email, c.phone, c.cpf, c.address, c.blocked, c.guest, c.created_at,
                COUNT(o.id)::int AS orders_count,
                COALESCE(SUM(o.total) FILTER (WHERE o.status <> 'canceled'), 0)::float AS total_spent,
                MAX(o.created_at) AS last_order_at
         FROM customers c
         LEFT JOIN orders o ON o.customer_id = c.id
         WHERE c.id = $1
         GROUP BY c.id`,
        [req.params.id],
      );
      if (!customerRows[0]) return jsonError(res, 404, 'Cliente não encontrado.');

      const [cartResult, ordersResult] = await Promise.all([
        pool.query('SELECT items, updated_at FROM carts WHERE customer_id = $1', [req.params.id]),
        pool.query(
          `SELECT o.id, o.status, o.payment_status, o.payment_method, o.delivery_method,
                  o.address, o.subtotal, o.discount, o.total, o.coupon_code, o.tracking_code, o.created_at,
                  COALESCE(json_agg(json_build_object(
                    'productId', i.product_id,
                    'product', i.product_snapshot,
                    'quantity', i.quantity,
                    'unitPrice', i.unit_price
                  )) FILTER (WHERE i.id IS NOT NULL), '[]'::json) AS items
           FROM orders o
           LEFT JOIN order_items i ON i.order_id = o.id
           WHERE o.customer_id = $1
           GROUP BY o.id
           ORDER BY o.created_at DESC
           LIMIT 10`,
          [req.params.id],
        ),
      ]);

      const cart = cartResult.rows[0];
      const cartItems = Array.isArray(cart?.items) ? cart.items : [];
      const productById = new Map(currentProducts(await loadStoreState()).map((product) => [product.id, product]));
      const enrichedCart = cartItems.map((item) => {
        const product = productById.get(item.productId);
        return {
          productId: item.productId,
          name: product?.name || item.productId,
          image: product?.image || '',
          unitPrice: Number(product?.price) || 0,
          quantity: item.quantity,
          options: item.options || {},
        };
      });

      res.json({
        customer: customerRows[0],
        cart: {
          items: enrichedCart,
          updated_at: cart?.updated_at || null,
        },
        orders: ordersResult.rows,
      });
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/admin/customers/:id', requireSameOrigin, requireAdmin('customers'), async (req, res, next) => {
    try {
      if (!validId(req, res)) return;
      if (typeof req.body?.blocked !== 'boolean') return jsonError(res, 400, 'Situação inválida.');
      const { rows } = await pool.query(
        'UPDATE customers SET blocked = $1 WHERE id = $2 RETURNING id, email, blocked',
        [req.body.blocked, req.params.id],
      );
      if (!rows[0]) return jsonError(res, 404, 'Cliente não encontrado.');
      await audit(req.admin, rows[0].blocked ? 'customer.block' : 'customer.unblock', 'customer', rows[0].id, {
        email: rows[0].email,
      });
      res.json({ customer: rows[0] });
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Pedidos ---------- */

  app.get('/api/admin/orders', requireAdmin('orders'), async (_req, res, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT o.id, o.status, o.payment_status, o.payment_method, o.delivery_method,
                o.address, o.subtotal, o.discount, o.total, o.coupon_code, o.free_shipping, o.shipping_service, o.shipping_cost, o.protection_cost, o.protection_months, o.tracking_code, o.label_id, o.label_error, o.label_canceled_at, o.checked_at, o.checked_by, o.created_at,
                o.installments, o.payment_url, o.vm7_status, o.vm7_order_number, o.vm7_store, o.vm7_error, o.vm7_verified, o.vm7_issues, o.vm7_order_status,
                o.vm7_nfe_status, o.vm7_nfe_number, o.vm7_nfe_series, o.vm7_nfe_error, o.vm7_nfe_at, o.vm7_nfe_by,
                c.email, c.name, c.phone,
                COALESCE(json_agg(json_build_object(
                  'productId', i.product_id,
                  'product', i.product_snapshot,
                  'quantity', i.quantity,
                  'unitPrice', i.unit_price
                )) FILTER (WHERE i.id IS NOT NULL), '[]'::json) AS items
         FROM orders o
         JOIN customers c ON c.id = o.customer_id
         LEFT JOIN order_items i ON i.order_id = o.id
         GROUP BY o.id, c.email, c.name, c.phone
         ORDER BY o.created_at DESC
         LIMIT 500`,
      );
      // Referência: a do cadastro; sem ela, sai do nome atual no VM7 ou do que ficou salvo no pedido
      const catalog = await getCatalogStock().catch(() => null);
      const productById = new Map(currentProducts(await loadStoreState()).map((product) => [String(product.id), product]));
      for (const order of rows) {
        for (const item of order.items) {
          const product = item.product || {};
          const brand = product.brand;
          const savedName = String(product.description || '').replace(/ - .*$/, '');
          item.sku = String(product.sku || item.productId);
          const current = productById.get(String(item.productId));
          item.internalName = internalProductName(current, catalog?.get(item.sku)?.name);
          item.reference = String(current?.reference || product.reference || '').trim()
            || productReference(catalog?.get(item.sku)?.name, brand)
            || productReference(product.name, brand)
            || (/^(?:ARM|OCS) /i.test(savedName) ? productReference(savedName, brand) : '');
        }
      }
      res.json({ orders: rows, vm7Enabled: vm7OrdersEnabled });
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/admin/orders/:id', requireSameOrigin, requireAdmin('orders'), async (req, res, next) => {
    try {
      if (!validId(req, res)) return;
      const { status, paymentStatus, trackingCode } = req.body || {};
      const updates = [];
      const values = [];
      const push = (column, value) => {
        values.push(value);
        updates.push(`${column} = $${values.length}`);
      };
      if (status !== undefined) {
        if (!ORDER_STATUSES.includes(status)) return jsonError(res, 400, 'Situação do pedido inválida.');
        push('status', status);
        // Cancelar pelo painel também cancela a cobrança em aberto ou estorna o pagamento (cartão e Pix)
        if (status === 'canceled' && paymentStatus === undefined) {
          const { rows: current } = await pool.query(
            'SELECT status, payment_status, payment_method, asaas_payment_id, asaas_installment_id FROM orders WHERE id = $1',
            [req.params.id],
          );
          if (current[0] && current[0].status !== 'canceled') {
            try {
              const settled = await settleCanceledPayment({
                paymentMethod: current[0].payment_method,
                paymentId: current[0].asaas_payment_id,
                installmentId: current[0].asaas_installment_id,
                paymentStatus: current[0].payment_status,
              });
              if (settled !== current[0].payment_status) push('payment_status', settled);
            } catch (error) {
              return jsonError(res, 422, `Não foi possível cancelar a cobrança no Asaas: ${error.message}`);
            }
            push('canceled_at', new Date());
            push('canceled_by', 'admin');
          }
        }
      }
      if (paymentStatus !== undefined) {
        if (!PAYMENT_STATUSES.includes(paymentStatus)) return jsonError(res, 400, 'Situação do pagamento inválida.');
        push('payment_status', paymentStatus);
      }
      if (trackingCode !== undefined) {
        if (typeof trackingCode !== 'string' || trackingCode.trim().length > 60) {
          return jsonError(res, 400, 'O código de rastreio deve ter até 60 caracteres.');
        }
        push('tracking_code', trackingCode.trim() || null);
      }
      if (!updates.length) return jsonError(res, 400, 'Nenhuma alteração informada.');
      values.push(req.params.id);
      const { rows } = await pool.query(
        `UPDATE orders SET ${updates.join(', ')}, updated_at = NOW()
         WHERE id = $${values.length}
         RETURNING id, status, payment_status, tracking_code`,
        values,
      );
      if (!rows[0]) return jsonError(res, 404, 'Pedido não encontrado.');
      await enqueueOrderEvent(pool, rows[0].id);
      await audit(req.admin, 'order.update', 'order', rows[0].id, { status, paymentStatus, trackingCode });
      res.json({ order: rows[0] });
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Conferência dos pedidos (bipando etiqueta e produtos) ---------- */

  const PACKABLE_STATUSES = ['payment_confirmed', 'processing'];
  // Código lido pelo leitor: maiúsculo, sem espaços e, se for só número, sem zeros à esquerda (SKU 0043245 = 43245)
  const normalizeCode = (value) => {
    const code = String(value ?? '').trim().toUpperCase().replace(/\s+/g, '').slice(0, 80);
    return /^\d+$/.test(code) ? code.replace(/^0+(?=\d)/, '') : code;
  };

  const loadPackingOrder = async (where, value) => {
    const { rows } = await pool.query(
      `SELECT o.id, o.status, o.delivery_method, o.tracking_code, o.checked_at, o.checked_by, c.name,
              COALESCE(json_agg(json_build_object(
                'productId', i.product_id,
                'product', i.product_snapshot,
                'quantity', i.quantity
              ) ORDER BY i.id) FILTER (WHERE i.id IS NOT NULL), '[]'::json) AS items
         FROM orders o
         JOIN customers c ON c.id = o.customer_id
         LEFT JOIN order_items i ON i.order_id = o.id
        WHERE ${where}
        GROUP BY o.id, c.name
        ORDER BY o.created_at DESC
        LIMIT 2`,
      [value],
    );
    return rows;
  };

  // Itens do pedido com os códigos aceitos para cada um: SKU/id do produto e códigos de barras já vinculados
  const packingItems = async (order) => {
    const ids = [...new Set(order.items.map((item) => String(item.productId)))];
    const { rows } = await pool.query('SELECT code, product_id FROM product_barcodes WHERE product_id = ANY($1::text[])', [ids]);
    const catalog = await getCatalogStock().catch(() => null);
    const productById = new Map(currentProducts(await loadStoreState()).map((product) => [String(product.id), product]));
    return order.items.map((item) => {
      const codes = new Set([normalizeCode(item.productId), normalizeCode(item.product?.sku), normalizeCode(item.product?.id)]);
      rows.filter((row) => row.product_id === String(item.productId)).forEach((row) => codes.add(normalizeCode(row.code)));
      codes.delete('');
      return {
        productId: String(item.productId),
        name: internalProductName(productById.get(String(item.productId)), catalog?.get(String(item.product?.sku || item.productId))?.name)
          || item.product?.name || String(item.productId),
        image: item.product?.image || null,
        variant: [item.product?.selectedOptions?.color, item.product?.selectedOptions?.size && item.product.selectedOptions.size !== 'N/A' ? `Calibre ${item.product.selectedOptions.size}` : ''].filter(Boolean).join(' · '),
        quantity: Number(item.quantity) || 1,
        codes: [...codes],
      };
    });
  };

  const PACKING_BLOCKED = {
    awaiting_payment: 'Este pedido ainda não foi pago. Não embale.',
    shipped: 'Este pedido já foi enviado.',
    completed: 'Este pedido já foi concluído.',
    canceled: 'Este pedido foi cancelado. Não embale.',
  };

  app.get('/api/admin/packing/lookup', requireAdmin('orders'), async (req, res, next) => {
    try {
      const raw = String(req.query.code || '').trim().replace(/^#/, '');
      const code = raw.toUpperCase();
      if (code.length < 6) return jsonError(res, 400, 'Bipe a etiqueta dos Correios ou digite o número do pedido.');
      let rows = [];
      if (/^[A-Z]{2}\d{9}[A-Z]{2}$/.test(code)) rows = await loadPackingOrder('UPPER(o.tracking_code) = $1', code);
      else if (UUID.test(raw)) rows = await loadPackingOrder('o.id = $1::uuid', raw);
      else if (/^[0-9A-F]{6,8}$/.test(code)) rows = await loadPackingOrder('o.id::text LIKE $1', `${code.toLowerCase()}%`);
      if (!rows.length) return jsonError(res, 404, `Nenhum pedido encontrado para "${raw}".`);
      if (rows.length > 1) return jsonError(res, 409, 'Mais de um pedido começa com esse número. Bipe a etiqueta ou digite mais caracteres.');
      const order = rows[0];
      if (PACKING_BLOCKED[order.status]) return jsonError(res, 409, PACKING_BLOCKED[order.status]);
      res.json({
        order: {
          id: order.id,
          status: order.status,
          name: order.name,
          pickup: order.delivery_method === 'boutique',
          trackingCode: order.tracking_code,
          checkedAt: order.checked_at,
          checkedBy: order.checked_by,
          items: await packingItems(order),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /* Fila da página de Conferência: pedidos pagos ainda não conferidos e os já conferidos que esperam a etiqueta/envio */
  app.get('/api/admin/packing/queue', requireAdmin('orders'), async (_req, res, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT o.id, o.status, o.delivery_method, o.address, o.tracking_code, o.label_id, o.label_error,
                o.shipping_service, o.checked_at, o.checked_by, o.created_at, c.name,
                COALESCE(json_agg(json_build_object(
                  'name', i.product_snapshot->>'name',
                  'image', CASE WHEN i.product_snapshot->>'image' LIKE 'data:%' THEN NULL ELSE i.product_snapshot->>'image' END,
                  'quantity', i.quantity
                ) ORDER BY i.id) FILTER (WHERE i.id IS NOT NULL), '[]'::json) AS items
           FROM orders o
           JOIN customers c ON c.id = o.customer_id
           LEFT JOIN order_items i ON i.order_id = o.id
          WHERE o.status = ANY($1::text[]) AND COALESCE(o.payment_status, '') NOT IN ('refunded', 'refund_pending')
          GROUP BY o.id, c.name
          ORDER BY o.created_at ASC
          LIMIT 300`,
        [PACKABLE_STATUSES],
      );
      const card = (order) => ({
        id: order.id,
        name: order.name,
        createdAt: order.created_at,
        pickup: order.delivery_method === 'boutique',
        pickupStore: order.address?.pickupStore?.label || null,
        city: order.address?.city ? `${order.address.city}${order.address.state ? `/${order.address.state}` : ''}` : null,
        shippingService: order.shipping_service,
        trackingCode: order.tracking_code,
        hasLabel: Boolean(order.label_id && order.tracking_code),
        labelError: order.label_error,
        checkedAt: order.checked_at,
        checkedBy: order.checked_by,
        items: order.items,
      });
      res.json({
        toCheck: rows.filter((order) => !order.checked_at).map(card),
        ready: rows.filter((order) => order.checked_at).map(card),
      });
    } catch (error) {
      next(error);
    }
  });

  // Vincula um código de barras desconhecido (ex.: EAN da caixa) ao produto, para ser reconhecido nas próximas conferências
  app.post('/api/admin/packing/barcodes', requireSameOrigin, requireAdmin('orders'), async (req, res, next) => {
    try {
      const code = normalizeCode(req.body?.code);
      const productId = String(req.body?.productId || '').trim().slice(0, 80);
      if (code.length < 3 || !productId) return jsonError(res, 400, 'Código ou produto inválido.');
      await pool.query(
        `INSERT INTO product_barcodes (code, product_id, created_by) VALUES ($1, $2, $3)
         ON CONFLICT (code) DO UPDATE SET product_id = EXCLUDED.product_id, created_by = EXCLUDED.created_by, created_at = NOW()`,
        [code, productId, req.admin.name],
      );
      await audit(req.admin, 'product.barcode', 'product', productId, { code });
      res.json({ code, productId });
    } catch (error) {
      next(error);
    }
  });

  // Conferência concluída: o servidor confere de novo os códigos bipados contra os itens antes de avançar o pedido
  app.post('/api/admin/orders/:id/check', requireSameOrigin, requireAdmin('orders'), async (req, res, next) => {
    try {
      if (!validId(req, res)) return;
      const scans = Array.isArray(req.body?.scans) ? req.body.scans.slice(0, 500).map(normalizeCode).filter(Boolean) : [];
      const rows = await loadPackingOrder('o.id = $1::uuid', req.params.id);
      const order = rows[0];
      if (!order) return jsonError(res, 404, 'Pedido não encontrado.');
      if (PACKING_BLOCKED[order.status]) return jsonError(res, 409, PACKING_BLOCKED[order.status]);
      const items = await packingItems(order);
      const remaining = items.map((item) => item.quantity);
      for (const scan of scans) {
        const index = items.findIndex((item, i) => remaining[i] > 0 && item.codes.includes(scan));
        if (index === -1) return jsonError(res, 422, `O código ${scan} não pertence a este pedido ou passou da quantidade.`);
        remaining[index] -= 1;
      }
      const missing = items.filter((_item, i) => remaining[i] > 0);
      if (missing.length) return jsonError(res, 422, `Ainda falta conferir: ${missing.map((item) => item.name).join(', ')}.`);
      const { rows: updated } = await pool.query(
        `UPDATE orders
            SET notified_status = CASE WHEN status = 'processing' THEN NULL ELSE notified_status END,
                status = 'processing', checked_at = NOW(), checked_by = $1, updated_at = NOW()
          WHERE id = $2 AND status = ANY($3::text[])
          RETURNING id, status, checked_at`,
        [req.admin.name, order.id, PACKABLE_STATUSES],
      );
      if (!updated[0]) return jsonError(res, 409, 'O pedido mudou de situação durante a conferência. Bipe a etiqueta de novo.');
      await enqueueOrderEvent(pool, order.id);
      await audit(req.admin, 'order.check', 'order', order.id, { items: items.length, scans: scans.length });
      res.json({ order: updated[0] });
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Tags de Produtos (Relacional) ---------- */

  const TAG_RULE_ATTRIBUTES = ['brand', 'category', 'subcategory', 'material', 'shape'];

  const normalizeTagRules = (rules) => {
    if (!Array.isArray(rules)) return [];
    return rules
      .filter((r) => r && TAG_RULE_ATTRIBUTES.includes(r.attribute) && typeof r.value === 'string' && r.value.trim())
      .map((r) => ({ attribute: r.attribute, value: r.value.trim().slice(0, 120) }));
  };

  const loadTagsWithDetails = async (queryable) => {
    const { rows: tags } = await queryable.query(
      'SELECT id::text, name, color, created_at, updated_at FROM product_tags ORDER BY created_at DESC',
    );
    if (tags.length === 0) return [];

    const tagIds = tags.map((t) => t.id);
    const [{ rows: assignments }, { rows: rules }] = await Promise.all([
      queryable.query(
        'SELECT tag_id::text AS tag_id, product_id FROM product_tag_assignments WHERE tag_id = ANY($1::uuid[])',
        [tagIds],
      ),
      queryable.query(
        'SELECT id::text, tag_id::text AS tag_id, attribute, value FROM product_tag_rules WHERE tag_id = ANY($1::uuid[]) ORDER BY attribute, value',
        [tagIds],
      ),
    ]);

    const assignmentMap = new Map();
    for (const a of assignments) {
      if (!assignmentMap.has(a.tag_id)) assignmentMap.set(a.tag_id, []);
      assignmentMap.get(a.tag_id).push(a.product_id);
    }

    const ruleMap = new Map();
    for (const r of rules) {
      if (!ruleMap.has(r.tag_id)) ruleMap.set(r.tag_id, []);
      ruleMap.get(r.tag_id).push({ id: r.id, attribute: r.attribute, value: r.value });
    }

    return tags.map((tag) => ({
      ...tag,
      assignedProductIds: assignmentMap.get(tag.id) || [],
      rules: ruleMap.get(tag.id) || [],
    }));
  };

  app.get('/api/admin/tags', requireAdmin('catalog'), async (_req, res, next) => {
    try {
      res.json({ tags: await loadTagsWithDetails(pool) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/admin/tags', requireSameOrigin, requireAdmin('catalog'), async (req, res, next) => {
    const client = await pool.connect().catch(next);
    if (!client) return;
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 32) : '';
      const color = typeof req.body?.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(req.body.color) ? req.body.color : '#4156b8';
      const rules = normalizeTagRules(req.body?.rules);
      const productIds = Array.isArray(req.body?.assignedProductIds)
        ? [...new Set(req.body.assignedProductIds.filter((id) => typeof id === 'string').map((id) => id.slice(0, 120)))]
        : [];

      if (!name) return jsonError(res, 400, 'Nome da tag é obrigatório.');

      await client.query('BEGIN');
      const { rows } = await client.query(
        'INSERT INTO product_tags (name, color) VALUES ($1, $2) RETURNING id::text, name, color, created_at, updated_at',
        [name, color],
      );
      const tag = rows[0];

      if (productIds.length > 0) {
        await client.query(
          'INSERT INTO product_tag_assignments (tag_id, product_id) SELECT $1::uuid, unnest($2::text[]) ON CONFLICT DO NOTHING',
          [tag.id, productIds],
        );
      }

      if (rules.length > 0) {
        for (const rule of rules) {
          await client.query(
            'INSERT INTO product_tag_rules (tag_id, attribute, value) VALUES ($1::uuid, $2, $3)',
            [tag.id, rule.attribute, rule.value],
          );
        }
      }

      await audit(req.admin, 'tag.create', 'product_tag', tag.id, { name, color, rules: rules.length, products: productIds.length });
      await client.query('COMMIT');

      const full = await loadTagsWithDetails(client);
      res.status(201).json({ tag: full.find((t) => t.id === tag.id) || tag });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      if (error?.code === '23505') return jsonError(res, 409, 'Já existe uma tag com este nome.');
      next(error);
    } finally {
      client.release();
    }
  });

  app.put('/api/admin/tags/:id', requireSameOrigin, requireAdmin('catalog'), async (req, res, next) => {
    if (!UUID.test(req.params.id)) return jsonError(res, 400, 'ID da tag inválido.');
    const client = await pool.connect().catch(next);
    if (!client) return;
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 32) : '';
      const color = typeof req.body?.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(req.body.color) ? req.body.color : undefined;
      const rules = normalizeTagRules(req.body?.rules);
      const productIds = Array.isArray(req.body?.assignedProductIds)
        ? [...new Set(req.body.assignedProductIds.filter((id) => typeof id === 'string').map((id) => id.slice(0, 120)))]
        : null;

      if (!name) return jsonError(res, 400, 'Nome da tag é obrigatório.');

      await client.query('BEGIN');
      const { rows } = await client.query(
        'UPDATE product_tags SET name = $1, color = COALESCE($2, color), updated_at = NOW() WHERE id = $3::uuid RETURNING id::text, name, color',
        [name, color || null, req.params.id],
      );
      if (!rows[0]) {
        await client.query('ROLLBACK');
        return jsonError(res, 404, 'Tag não encontrada.');
      }

      if (productIds !== null) {
        await client.query('DELETE FROM product_tag_assignments WHERE tag_id = $1::uuid', [req.params.id]);
        if (productIds.length > 0) {
          await client.query(
            'INSERT INTO product_tag_assignments (tag_id, product_id) SELECT $1::uuid, unnest($2::text[]) ON CONFLICT DO NOTHING',
            [req.params.id, productIds],
          );
        }
      }

      await client.query('DELETE FROM product_tag_rules WHERE tag_id = $1::uuid', [req.params.id]);
      for (const rule of rules) {
        await client.query(
          'INSERT INTO product_tag_rules (tag_id, attribute, value) VALUES ($1::uuid, $2, $3)',
          [req.params.id, rule.attribute, rule.value],
        );
      }

      await audit(req.admin, 'tag.update', 'product_tag', req.params.id, { name, rules: rules.length });
      await client.query('COMMIT');

      const full = await loadTagsWithDetails(client);
      res.json({ tag: full.find((t) => t.id === req.params.id) || rows[0] });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      if (error?.code === '23505') return jsonError(res, 409, 'Já existe uma tag com este nome.');
      next(error);
    } finally {
      client.release();
    }
  });

  /* Põe ou tira tags de vários produtos sem regravar a lista toda (duas pessoas podem mexer ao mesmo tempo) */
  app.post('/api/admin/tags/products', requireSameOrigin, requireAdmin('catalog'), async (req, res, next) => {
    try {
      const ids = (value, max) => (Array.isArray(value)
        ? [...new Set(value.filter((id) => typeof id === 'string' && id.trim() && id.length <= 120))].slice(0, max)
        : []);
      const tagIds = ids(req.body?.tagIds, 100).filter((id) => UUID.test(id));
      const productIds = ids(req.body?.productIds, 50000);
      const remove = req.body?.action === 'remove';
      if (!tagIds.length) return jsonError(res, 400, 'Escolha pelo menos uma tag.');
      if (!productIds.length) return jsonError(res, 400, 'Escolha pelo menos um produto.');
      const { rowCount } = await pool.query(
        remove
          ? 'DELETE FROM product_tag_assignments WHERE tag_id = ANY($1::uuid[]) AND product_id = ANY($2::text[])'
          : `INSERT INTO product_tag_assignments (tag_id, product_id)
             SELECT t.id, p.id FROM product_tags t CROSS JOIN unnest($2::text[]) AS p(id) WHERE t.id = ANY($1::uuid[])
             ON CONFLICT DO NOTHING`,
        [tagIds, productIds],
      );
      const { rows: tags } = await pool.query('SELECT name FROM product_tags WHERE id = ANY($1::uuid[]) ORDER BY name', [tagIds]);
      if (!tags.length) return jsonError(res, 404, 'Tag não encontrada. Recarregue o painel.');
      if (rowCount) {
        await audit(req.admin, remove ? 'tag.products_removed' : 'tag.products_added', 'product_tag', tagIds.length === 1 ? tagIds[0] : null, {
          name: tags.map((tag) => tag.name).join(', '), products: productIds.length,
        });
      }
      res.json({ changed: rowCount });
    } catch (error) {
      next(error);
    }
  });

  app.delete('/api/admin/tags/:id', requireSameOrigin, requireAdmin('catalog'), async (req, res, next) => {
    if (!UUID.test(req.params.id)) return jsonError(res, 400, 'ID da tag inválido.');
    try {
      const { rowCount } = await pool.query('DELETE FROM product_tags WHERE id = $1::uuid', [req.params.id]);
      if (!rowCount) return jsonError(res, 404, 'Tag não encontrada.');
      await audit(req.admin, 'tag.delete', 'product_tag', req.params.id);
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Políticas de Desconto (Relacional) ---------- */

  const VALID_TRIGGERS = ['first_purchase', 'new_customer', 'returning_customer', 'birthday', 'cart_value', 'item_quantity', 'abandoned_cart', 'progressive_time'];
  const VALID_DISCOUNT_TYPES = ['percentage', 'fixed'];
  const VALID_OPERATORS = ['minimum', 'maximum', 'between'];
  const VALID_TIME_UNITS = ['hours', 'days'];

  const normalizePolicyPayload = (body) => {
    const trigger = VALID_TRIGGERS.includes(body?.trigger) ? body.trigger : null;
    const discountType = VALID_DISCOUNT_TYPES.includes(body?.discountType) ? body.discountType : null;
    const discountValue = Number(body?.discountValue);
    if (!trigger || !discountType || !Number.isFinite(discountValue) || discountValue <= 0) return null;
    if (discountType === 'percentage' && discountValue > 100) return null;

    const progressionSteps = Array.isArray(body?.progressionSteps)
      ? body.progressionSteps
          .filter((s) => s && Number.isFinite(s.after) && s.after > 0 && Number.isFinite(s.discountValue) && s.discountValue > 0 && VALID_TIME_UNITS.includes(s.unit))
          .map((s) => ({ after: Math.round(s.after), unit: s.unit, discountValue: Math.round(Number(s.discountValue) * 100) / 100 }))
      : [];

    return {
      name: typeof body?.name === 'string' ? body.name.trim().slice(0, 80) : '',
      trigger,
      discountType,
      discountValue: Math.round(discountValue * 100) / 100,
      active: body?.active !== false,
      allProducts: body?.allProducts !== false,
      durationValue: body?.duration?.value && Number.isFinite(body.duration.value) && body.duration.value > 0 ? Math.round(body.duration.value) : null,
      durationUnit: VALID_TIME_UNITS.includes(body?.duration?.unit) ? body.duration.unit : null,
      valueOperator: VALID_OPERATORS.includes(body?.valueOperator) ? body.valueOperator : null,
      minCartValue: Number.isFinite(body?.minCartValue) && body.minCartValue >= 0 ? Math.round(body.minCartValue * 100) / 100 : null,
      maxCartValue: Number.isFinite(body?.maxCartValue) && body.maxCartValue >= 0 ? Math.round(body.maxCartValue * 100) / 100 : null,
      quantityOperator: VALID_OPERATORS.includes(body?.quantityOperator) ? body.quantityOperator : null,
      minItems: Number.isInteger(body?.minItems) && body.minItems > 0 ? body.minItems : null,
      maxItems: Number.isInteger(body?.maxItems) && body.maxItems > 0 ? body.maxItems : null,
      idleDurationValue: body?.idleDuration?.value && Number.isFinite(body.idleDuration.value) && body.idleDuration.value > 0 ? Math.round(body.idleDuration.value) : null,
      idleDurationUnit: VALID_TIME_UNITS.includes(body?.idleDuration?.unit) ? body.idleDuration.unit : null,
      channels: Array.isArray(body?.channels) ? body.channels.filter((c) => c === 'email' || c === 'whatsapp') : [],
      progressionSteps,
      productIds: Array.isArray(body?.productIds)
        ? [...new Set(body.productIds.filter((id) => typeof id === 'string').map((id) => id.slice(0, 120)))]
        : [],
    };
  };

  app.get('/api/admin/discount-policies', requireAdmin('catalog'), async (_req, res, next) => {
    try {
      res.json({ policies: await loadPoliciesWithProducts(pool) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/admin/discount-policies', requireSameOrigin, requireAdmin('catalog'), async (req, res, next) => {
    const payload = normalizePolicyPayload(req.body);
    if (!payload || !payload.name) return jsonError(res, 400, 'Dados da política inválidos.');

    const client = await pool.connect().catch(next);
    if (!client) return;
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `INSERT INTO discount_policies
          (name, trigger_type, discount_type, discount_value, active, all_products,
           duration_value, duration_unit, value_operator, min_cart_value, max_cart_value,
           quantity_operator, min_items, max_items, idle_duration_value, idle_duration_unit,
           channels, progression_steps)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
         RETURNING id::text`,
        [
          payload.name, payload.trigger, payload.discountType, payload.discountValue, payload.active, payload.allProducts,
          payload.durationValue, payload.durationUnit, payload.valueOperator, payload.minCartValue, payload.maxCartValue,
          payload.quantityOperator, payload.minItems, payload.maxItems, payload.idleDurationValue, payload.idleDurationUnit,
          payload.channels, JSON.stringify(payload.progressionSteps),
        ],
      );
      const policyId = rows[0].id;

      if (!payload.allProducts && payload.productIds.length > 0) {
        await client.query(
          'INSERT INTO discount_policy_products (policy_id, product_id) SELECT $1::uuid, unnest($2::text[]) ON CONFLICT DO NOTHING',
          [policyId, payload.productIds],
        );
      }

      await audit(req.admin, 'discount_policy.create', 'discount_policy', policyId, { name: payload.name, trigger: payload.trigger });
      await client.query('COMMIT');

      const full = await loadPoliciesWithProducts(client);
      res.status(201).json({ policy: full.find((p) => p.id === policyId) });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      next(error);
    } finally {
      client.release();
    }
  });

  app.put('/api/admin/discount-policies/:id', requireSameOrigin, requireAdmin('catalog'), async (req, res, next) => {
    if (!UUID.test(req.params.id)) return jsonError(res, 400, 'ID da política inválido.');
    const payload = normalizePolicyPayload(req.body);
    if (!payload || !payload.name) return jsonError(res, 400, 'Dados da política inválidos.');

    const client = await pool.connect().catch(next);
    if (!client) return;
    try {
      await client.query('BEGIN');
      const { rowCount } = await client.query(
        `UPDATE discount_policies SET
          name=$1, trigger_type=$2, discount_type=$3, discount_value=$4, active=$5, all_products=$6,
          duration_value=$7, duration_unit=$8, value_operator=$9, min_cart_value=$10, max_cart_value=$11,
          quantity_operator=$12, min_items=$13, max_items=$14, idle_duration_value=$15, idle_duration_unit=$16,
          channels=$17, progression_steps=$18, updated_at=NOW()
         WHERE id=$19::uuid`,
        [
          payload.name, payload.trigger, payload.discountType, payload.discountValue, payload.active, payload.allProducts,
          payload.durationValue, payload.durationUnit, payload.valueOperator, payload.minCartValue, payload.maxCartValue,
          payload.quantityOperator, payload.minItems, payload.maxItems, payload.idleDurationValue, payload.idleDurationUnit,
          payload.channels, JSON.stringify(payload.progressionSteps), req.params.id,
        ],
      );
      if (!rowCount) {
        await client.query('ROLLBACK');
        return jsonError(res, 404, 'Política não encontrada.');
      }

      await client.query('DELETE FROM discount_policy_products WHERE policy_id = $1::uuid', [req.params.id]);
      if (!payload.allProducts && payload.productIds.length > 0) {
        await client.query(
          'INSERT INTO discount_policy_products (policy_id, product_id) SELECT $1::uuid, unnest($2::text[]) ON CONFLICT DO NOTHING',
          [req.params.id, payload.productIds],
        );
      }

      await audit(req.admin, 'discount_policy.update', 'discount_policy', req.params.id, { name: payload.name });
      await client.query('COMMIT');

      const full = await loadPoliciesWithProducts(client);
      res.json({ policy: full.find((p) => p.id === req.params.id) });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      next(error);
    } finally {
      client.release();
    }
  });

  app.delete('/api/admin/discount-policies/:id', requireSameOrigin, requireAdmin('catalog'), async (req, res, next) => {
    if (!UUID.test(req.params.id)) return jsonError(res, 400, 'ID da política inválido.');
    try {
      const { rowCount } = await pool.query('DELETE FROM discount_policies WHERE id = $1::uuid', [req.params.id]);
      if (!rowCount) return jsonError(res, 404, 'Política não encontrada.');
      await audit(req.admin, 'discount_policy.delete', 'discount_policy', req.params.id);
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Dashboard Stats (Dados Reais) ---------- */

  /* Resumo: vendas aprovadas (pagas e não reembolsadas) no período e no período anterior de mesmo tamanho */
  app.get('/api/admin/dashboard/stats', requireAdmin('catalog'), async (req, res, next) => {
    const days = req.query.period === '7d' ? 7 : req.query.period === '90d' ? 90 : 30;
    const PAID = `o.status IN ('payment_confirmed', 'processing', 'shipped', 'completed') AND COALESCE(o.payment_status, '') <> 'refunded'`;
    const CUR = `o.created_at >= NOW() - make_interval(days => $1::int)`;
    const PREV = `o.created_at >= NOW() - make_interval(days => $1::int * 2) AND o.created_at < NOW() - make_interval(days => $1::int)`;
    const safeCount = (sql, params = []) => pool.query(sql, params).then((r) => r.rows[0]?.count ?? 0).catch(() => 0);
    try {
      const [summary, customers, visitors, daily, statuses, payments, categories, weekdays, topProducts, recent] = await Promise.all([
        pool.query(
          `SELECT
             COALESCE(SUM(o.total) FILTER (WHERE ${PAID} AND ${CUR}), 0)::float AS revenue,
             COALESCE(SUM(o.total) FILTER (WHERE ${PAID} AND ${PREV}), 0)::float AS prev_revenue,
             COUNT(*) FILTER (WHERE ${PAID} AND ${CUR})::int AS orders,
             COUNT(*) FILTER (WHERE ${PAID} AND ${PREV})::int AS prev_orders,
             COUNT(*) FILTER (WHERE ${CUR})::int AS all_orders,
             COUNT(*) FILTER (WHERE ${PREV})::int AS prev_all_orders,
             COUNT(*) FILTER (WHERE ${CUR} AND (o.status = 'canceled' OR o.payment_status = 'refunded'))::int AS canceled,
             COUNT(*) FILTER (WHERE ${PREV} AND (o.status = 'canceled' OR o.payment_status = 'refunded'))::int AS prev_canceled,
             COALESCE(SUM(o.total) FILTER (WHERE ${PAID}), 0)::float AS total_revenue,
             COUNT(*) FILTER (WHERE ${PAID})::int AS total_orders
           FROM orders o`,
          [days],
        ),
        pool.query(
          `SELECT COUNT(*) FILTER (WHERE created_at >= NOW() - make_interval(days => $1::int))::int AS cur,
                  COUNT(*) FILTER (WHERE created_at >= NOW() - make_interval(days => $1::int * 2) AND created_at < NOW() - make_interval(days => $1::int))::int AS prev
           FROM customers WHERE NOT guest OR EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = customers.id)`,
          [days],
        ),
        pool.query(
          `SELECT COUNT(DISTINCT visitor_id) FILTER (WHERE viewed_at >= NOW() - make_interval(days => $1::int))::int AS cur,
                  COUNT(DISTINCT visitor_id) FILTER (WHERE viewed_at >= NOW() - make_interval(days => $1::int * 2) AND viewed_at < NOW() - make_interval(days => $1::int))::int AS prev
           FROM product_views`,
          [days],
        ).catch(() => ({ rows: [{ cur: 0, prev: 0 }] })),
        pool.query(
          `WITH days AS (
             SELECT generate_series(
               (NOW() AT TIME ZONE 'America/Sao_Paulo')::date - ($1::int * 2 - 1),
               (NOW() AT TIME ZONE 'America/Sao_Paulo')::date,
               INTERVAL '1 day'
             )::date AS day
           )
           SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
                  COALESCE(SUM(o.total) FILTER (WHERE ${PAID}), 0)::float AS revenue,
                  COUNT(o.id) FILTER (WHERE ${PAID})::int AS orders
           FROM days d
           LEFT JOIN orders o ON (o.created_at AT TIME ZONE 'America/Sao_Paulo')::date = d.day
           GROUP BY d.day ORDER BY d.day`,
          [days],
        ),
        pool.query(
          `SELECT CASE WHEN o.payment_status = 'refunded' THEN 'canceled' ELSE o.status END AS status, COUNT(*)::int AS count
           FROM orders o WHERE ${CUR} GROUP BY 1`,
          [days],
        ),
        pool.query(
          `SELECT o.payment_method AS method, COUNT(*)::int AS orders, COALESCE(SUM(o.total), 0)::float AS revenue
           FROM orders o WHERE ${PAID} AND ${CUR} GROUP BY 1 ORDER BY revenue DESC`,
          [days],
        ),
        pool.query(
          `SELECT COALESCE(i.product_snapshot->>'category', 'outros') AS category,
                  SUM(i.quantity)::int AS units, SUM(i.quantity * i.unit_price)::float AS revenue
           FROM order_items i JOIN orders o ON o.id = i.order_id
           WHERE ${PAID} AND ${CUR} GROUP BY 1 ORDER BY revenue DESC`,
          [days],
        ),
        pool.query(
          `SELECT EXTRACT(DOW FROM o.created_at AT TIME ZONE 'America/Sao_Paulo')::int AS dow,
                  COUNT(*)::int AS orders, COALESCE(SUM(o.total), 0)::float AS revenue
           FROM orders o WHERE ${PAID} AND ${CUR} GROUP BY 1`,
          [days],
        ),
        pool.query(
          `SELECT i.product_id AS "productId",
                  MAX(i.product_snapshot->>'name') AS name, MAX(i.product_snapshot->>'image') AS image, MAX(i.product_snapshot->>'brand') AS brand,
                  SUM(i.quantity)::int AS units, SUM(i.quantity * i.unit_price)::float AS revenue
           FROM order_items i JOIN orders o ON o.id = i.order_id
           WHERE ${PAID} AND ${CUR}
           GROUP BY i.product_id ORDER BY revenue DESC LIMIT 5`,
          [days],
        ),
        pool.query(
          `SELECT o.id, o.status, o.payment_status AS "paymentStatus", o.payment_method AS "paymentMethod", o.total::float AS total, o.created_at AS "createdAt",
                  c.name AS customer, (SELECT COALESCE(SUM(quantity), 0)::int FROM order_items WHERE order_id = o.id) AS items
           FROM orders o LEFT JOIN customers c ON c.id = o.customer_id
           ORDER BY o.created_at DESC LIMIT 6`,
        ),
      ]);

      const [toShip, awaitingPayment, questions, reviews, returns] = await Promise.all([
        safeCount(`SELECT COUNT(*)::int AS count FROM orders WHERE status IN ('payment_confirmed', 'processing') AND COALESCE(payment_status, '') <> 'refunded'`),
        safeCount(`SELECT COUNT(*)::int AS count FROM orders WHERE status = 'awaiting_payment' AND payment_status IN ('pending', 'overdue')`),
        safeCount(`SELECT COUNT(*)::int AS count FROM product_questions WHERE status = 'pending'`),
        safeCount(`SELECT COUNT(*)::int AS count FROM product_reviews WHERE status = 'pending'`),
        safeCount(`SELECT COUNT(*)::int AS count FROM return_requests WHERE status = 'requested'`),
      ]);

      // Aprovação do pagamento até o faturamento (pedido passa para "Em preparação"), em minutos
      const invoicing = await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE done)::int AS orders,
           AVG(minutes) FILTER (WHERE done)::float AS avg_minutes,
           (PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY minutes) FILTER (WHERE done))::float AS median_minutes,
           MAX(minutes) FILTER (WHERE done)::float AS max_minutes,
           COUNT(*) FILTER (WHERE NOT done)::int AS waiting,
           MAX(minutes) FILTER (WHERE NOT done)::float AS oldest_waiting_minutes
         FROM (
           SELECT o.invoiced_at IS NOT NULL AS done,
                  EXTRACT(EPOCH FROM (COALESCE(o.invoiced_at, NOW()) - o.paid_at)) / 60 AS minutes
           FROM orders o
           WHERE o.paid_at IS NOT NULL AND COALESCE(o.payment_status, '') <> 'refunded' AND o.status <> 'canceled'
             AND (o.invoiced_at >= o.paid_at OR (o.invoiced_at IS NULL AND o.status = 'payment_confirmed'))
             AND (o.paid_at >= NOW() - make_interval(days => $1::int) OR (o.invoiced_at IS NULL AND o.status = 'payment_confirmed'))
         ) t`,
        [days],
      ).then((r) => r.rows[0]).catch(() => null);

      const s = summary.rows[0];
      res.json({
        period: days,
        invoicing: invoicing && {
          orders: invoicing.orders,
          avgMinutes: invoicing.avg_minutes,
          medianMinutes: invoicing.median_minutes,
          maxMinutes: invoicing.max_minutes,
          waiting: invoicing.waiting,
          oldestWaitingMinutes: invoicing.oldest_waiting_minutes,
        },
        kpis: {
          revenue: s.revenue,
          prevRevenue: s.prev_revenue,
          orders: s.orders,
          prevOrders: s.prev_orders,
          allOrders: s.all_orders,
          prevAllOrders: s.prev_all_orders,
          canceled: s.canceled,
          prevCanceled: s.prev_canceled,
          newCustomers: customers.rows[0].cur,
          prevNewCustomers: customers.rows[0].prev,
          visitors: visitors.rows[0].cur,
          prevVisitors: visitors.rows[0].prev,
          totalRevenue: s.total_revenue,
          totalOrders: s.total_orders,
        },
        daily: daily.rows,
        statuses: Object.fromEntries(statuses.rows.map((row) => [row.status, row.count])),
        payments: payments.rows,
        categories: categories.rows,
        weekdays: weekdays.rows,
        topProducts: topProducts.rows,
        recentOrders: recent.rows,
        pending: { toShip, awaitingPayment, questions, reviews, returns },
      });
    } catch (error) {
      next(error);
    }
  });

  /* ---------- Atividades ---------- */

  /* Histórico paginado. q busca no nome de quem fez, no item afetado e nos detalhes;
     actions traz as ações cujo nome traduzido (no painel) bate com a busca */
  app.get('/api/admin/audit', requireAdmin('audit'), async (req, res, next) => {
    try {
      const pageSize = Math.min(100, Math.max(5, Number.parseInt(req.query.pageSize, 10) || 20));
      const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
      const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
      const actions = typeof req.query.actions === 'string'
        ? req.query.actions.split(',').map((item) => item.trim()).filter(Boolean).slice(0, 100)
        : [];
      const where = q
        ? `WHERE actor_name ILIKE $1 OR action ILIKE $1 OR entity_id ILIKE $1 OR details::text ILIKE $1 OR action = ANY($2::text[])`
        : '';
      const params = q ? [`%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`, actions] : [];
      const [{ rows }, { rows: count }] = await Promise.all([
        pool.query(
          `SELECT id::text AS id, actor_name, action, entity, entity_id, details, created_at
           FROM audit_log ${where} ORDER BY id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
          params,
        ),
        pool.query(`SELECT COUNT(*)::int AS total FROM audit_log ${where}`, params),
      ]);
      res.json({ entries: rows, total: count[0].total, page, pageSize });
    } catch (error) {
      next(error);
    }
  });

  return { requireAdmin, audit };
};
