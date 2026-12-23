/* Acompanhamento da equipe: quantos produtos cada pessoa ativou, inativou e editou.
   Tudo sai do histórico de atividades (audit_log), gravado pelo servidor a cada salvamento do painel. */

const DAY = 86_400_000;
const BRAZIL_OFFSET = 3 * 3_600_000; // UTC-3, sem horário de verão
const MAX_DAYS = 366;
const RECENT_PER_PERSON = 40;

/* Mesmo conteúdo com as chaves em outra ordem (o jsonb reordena) não é edição */
const canonical = (value) => {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  return value;
};
const contentOf = (product) => {
  const { active, activatedAt, ...content } = product;
  return JSON.stringify(canonical(content));
};
const productsOf = (state) => ({
  overrides: state?.overrides && typeof state.overrides === 'object' ? state.overrides : {},
  custom: new Map((Array.isArray(state?.custom) ? state.custom : []).filter((product) => product?.id).map((product) => [String(product.id), product])),
});

/* Produtos editados (nome, preço, fotos...) e criados neste salvamento; só ligar/desligar não conta como edição */
export const productEdits = (previousState, nextState, toggledIds) => {
  const toggled = new Set(toggledIds);
  const before = productsOf(previousState);
  const after = productsOf(nextState);
  const edited = [];
  const created = [...after.custom.keys()].filter((id) => !before.custom.has(id));
  const check = (id, previous, next) => {
    if (!next || typeof next !== 'object') return;
    // Primeira gravação de um produto do VM7: ao ligar/desligar a cópia inteira aparece aqui sem ter sido editada
    if (previous ? contentOf(previous) !== contentOf(next) : !toggled.has(id)) edited.push(id);
  };
  for (const [id, next] of Object.entries(after.overrides)) check(id, before.overrides[id], next);
  for (const [id, next] of after.custom) if (before.custom.has(id)) check(id, before.custom.get(id), next);
  return { edited, created };
};

const dayStart = (iso) => Date.parse(`${iso}T00:00:00-03:00`);
const localIso = (time) => new Date(time - BRAZIL_OFFSET).toISOString();

export const parseRange = (query, now = Date.now()) => {
  const valid = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(dayStart(value)) && localIso(dayStart(value)).slice(0, 10) === value;
  if (!valid(query.from) || !valid(query.to)) return null;
  const start = dayStart(query.from);
  const end = dayStart(query.to) + DAY;
  if (end <= start || end - start > MAX_DAYS * DAY || start > now) return null;
  return { from: query.from, to: query.to, start, end };
};

const list = (value) => (Array.isArray(value) ? value.map(String) : []);
const emptyTotals = () => ({ activated: 0, deactivated: 0, edited: 0, created: 0, others: 0 });

/* rows: atividades do período e do anterior, em ordem de data; team: quem usou o painel há pouco (aparece mesmo zerado) */
export const buildTeamReport = (rows, range, team = [], now = Date.now()) => {
  const length = range.end - range.start;
  const previousStart = range.start - length;
  // "Hoje até agora" compara com ontem até a mesma hora
  const previousEnd = Math.min(range.end, now) - length;
  const hourly = length === DAY;
  const labels = hourly
    ? Array.from({ length: 24 }, (_, hour) => `${hour}h`)
    : Array.from({ length: length / DAY }, (_, index) => localIso(range.start + index * DAY).slice(0, 10));
  const people = new Map();
  const personOf = (row) => {
    let person = people.get(row.actor_id);
    if (!person) {
      person = {
        id: row.actor_id, name: row.actor_name, totals: emptyTotals(), previous: emptyTotals(),
        series: labels.map(() => ({ activated: 0, deactivated: 0 })), hours: Array(24).fill(0),
        days: new Set(), products: new Set(), saves: 0, lastAt: null, recent: [],
      };
      people.set(row.actor_id, person);
    }
    person.name = row.actor_name;
    return person;
  };

  team.forEach(personOf);
  for (const row of rows) {
    const time = new Date(row.created_at).getTime();
    const current = time >= range.start && time < range.end;
    if (!current && !(time >= previousStart && time < previousEnd)) continue;
    const person = personOf(row);
    const totals = current ? person.totals : person.previous;
    const activated = list(row.activated);
    const deactivated = list(row.deactivated);
    const edited = list(row.edited);
    const created = list(row.created);
    const isProduct = row.action === 'catalog.active_changed' || row.action === 'catalog.products_edited';
    totals.activated += activated.length;
    totals.deactivated += deactivated.length;
    totals.edited += edited.length;
    totals.created += created.length;
    if (!isProduct) totals.others += 1;
    if (!current) continue;

    const local = localIso(time);
    const hour = Number(local.slice(11, 13));
    const bucket = person.series[hourly ? hour : Math.floor((time - range.start) / DAY)];
    bucket.activated += activated.length;
    bucket.deactivated += deactivated.length;
    person.hours[hour] += 1;
    person.saves += 1;
    person.days.add(local.slice(0, 10));
    person.lastAt = new Date(time).toISOString();
    if (isProduct) {
      [...activated, ...deactivated, ...edited, ...created].forEach((id) => person.products.add(id));
      person.recent.push({
        id: String(row.id), at: person.lastAt,
        ...Object.fromEntries(Object.entries({ activated, deactivated, edited, created }).map(([key, ids]) => [key, { count: ids.length, ids: ids.slice(0, 30) }])),
      });
      if (person.recent.length > RECENT_PER_PERSON) person.recent.shift();
    }
  }

  return {
    from: range.from, to: range.to, hourly, labels,
    people: [...people.values()]
      .map(({ days, products, recent, ...person }) => ({ ...person, activeDays: days.size, products: products.size, recent: recent.reverse() }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
  };
};

export const registerTeamReport = (app, { pool, jsonError, requireAdmin }) => {
  /* Com a permissão "Atividades" (administradores) vê a equipe toda; sem ela, só o próprio acompanhamento */
  app.get('/api/admin/reports/team', requireAdmin(), async (req, res, next) => {
    try {
      const range = parseRange(req.query);
      if (!range) return jsonError(res, 400, 'Escolha um período válido de até um ano.');
      const own = !req.admin.permissions.includes('audit');
      const onlyMe = own ? req.admin.id : null;
      const [{ rows }, { rows: since }, { rows: team }] = await Promise.all([
        pool.query(
          `SELECT id::text AS id, actor_id::text AS actor_id, actor_name, action, created_at,
                  details->'activated' AS activated, details->'deactivated' AS deactivated,
                  CASE WHEN action = 'catalog.products_edited' THEN details->'edited' END AS edited,
                  CASE WHEN action = 'catalog.products_edited' THEN details->'created' END AS created
             FROM audit_log
            WHERE created_at >= $1 AND created_at < $2 AND actor_id IS NOT NULL AND action <> 'auth.login'
              AND ($3::uuid IS NULL OR actor_id = $3::uuid)
            ORDER BY id`,
          [new Date(range.start - (range.end - range.start)), new Date(range.end), onlyMe],
        ),
        pool.query(
          `SELECT MIN(created_at) FILTER (WHERE action = 'catalog.active_changed') AS toggles,
                  MIN(created_at) FILTER (WHERE action = 'catalog.products_edited') AS edits
             FROM audit_log WHERE action IN ('catalog.active_changed', 'catalog.products_edited')`,
        ),
        own ? { rows: [{ actor_id: req.admin.id, actor_name: req.admin.name }] } : pool.query(
          `SELECT DISTINCT ON (actor_id) actor_id::text AS actor_id, actor_name FROM audit_log
            WHERE actor_id IS NOT NULL AND created_at > NOW() - INTERVAL '90 days' ORDER BY actor_id, id DESC`,
        ),
      ]);
      res.set('Cache-Control', 'no-store');
      res.json({ ...buildTeamReport(rows, range, team), own, since: since[0], updatedAt: new Date().toISOString() });
    } catch (error) {
      next(error);
    }
  });
};
