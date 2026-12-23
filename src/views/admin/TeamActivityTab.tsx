import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { adminRequest, errorMessage } from '../../lib/adminApi';
import { useCatalogProducts } from '../../lib/siteStore';
import { internalNameOf } from '../../lib/productNames';
import { ago, Empty, fmtInt, Panel, shortDay } from './insights/shared';
import { inputCls } from './ui';

/* Acompanhamento da equipe: quem ativou, inativou e editou produtos, quanto e quando */

interface TeamTotals { activated: number; deactivated: number; edited: number; created: number; others: number }
interface Point { activated: number; deactivated: number }
type ChangeKey = 'activated' | 'deactivated' | 'edited' | 'created';
type RecentChange = { id: string; at: string } & Record<ChangeKey, { count: number; ids: string[] }>;
interface Person {
  id: string; name: string; totals: TeamTotals; previous: TeamTotals; series: Point[]; hours: number[];
  saves: number; activeDays: number; products: number; lastAt: string | null; recent: RecentChange[];
}
interface TeamReport {
  from: string; to: string; hourly: boolean; labels: string[]; people: Person[];
  /** Sem a permissão "Atividades": só vem a própria pessoa */
  own: boolean;
  since: { toggles: string | null; edits: string | null }; updatedAt: string;
}

const ON = '#4156b8';
const OFF = '#d9622b';
const REFRESH = 30_000;
const PEOPLE_KEY = 'oticas_team_people';
const DAY = 86_400_000;
const PERIODS = [
  { id: 'today', label: 'Hoje' },
  { id: '7d', label: '7 dias' },
  { id: '30d', label: '30 dias' },
  { id: 'month', label: 'Este mês' },
  { id: 'custom', label: 'Personalizado' },
];
const brazilDay = (daysAgo = 0) => new Date(Date.now() - 3 * 3_600_000 - daysAgo * DAY).toISOString().slice(0, 10);
const rangeOf = (period: string, custom: { from: string; to: string }) => {
  if (period === 'custom') return custom;
  const to = brazilDay();
  if (period === '7d') return { from: brazilDay(6), to };
  if (period === '30d') return { from: brazilDay(29), to };
  return { from: period === 'month' ? `${to.slice(0, 8)}01` : to, to };
};

const readPeople = (): string[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(PEOPLE_KEY) ?? '[]') as unknown;
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
};

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const plural = (count: number, one: string, many: string) => `${fmtInt(count)} ${count === 1 ? one : many}`;
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');

const Avatar: React.FC<{ name: string }> = ({ name }) => (
  <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#eef1fc] text-xs font-bold text-[#4156b8]">{initials(name)}</span>
);

const Legend: React.FC = () => (
  <span className="flex flex-wrap items-center gap-4 text-xs text-[#5b6478]">
    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: ON }} />Ativados</span>
    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: OFF }} />Inativados</span>
  </span>
);

const Kpi: React.FC<{ label: string; value: string; icon: string; hint: string }> = ({ label, value, icon, hint }) => (
  <div className="min-w-0 rounded-2xl border border-[#e9edf3] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
    <div className="flex items-center justify-between gap-2">
      <span className="min-w-0 text-xs font-semibold text-[#5b6478]">{label}</span>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#eef1fc] text-[#4156b8]">
        <span className="material-symbols-outlined text-[18px]">{icon}</span>
      </span>
    </div>
    <p className="mt-1.5 text-2xl font-black tracking-tight text-[#0b1736]">{value}</p>
    <p className="mt-0.5 text-[11px] text-[#68748a]">{hint}</p>
  </div>
);

const niceMax = (value: number) => {
  if (value <= 4) return 4;
  const base = 10 ** Math.floor(Math.log10(value));
  return base * ([1, 2, 4, 6, 8, 10].find((step) => base * step >= value) ?? 10);
};

/* Colunas a partir do zero: ativados para cima, inativados para baixo, na mesma escala */
const ToggleChart: React.FC<{ points: Point[]; labels: string[]; height: number; max: number; compact?: boolean; title: string }> = ({ points, labels, height, max, compact, title }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const pad = compact ? { top: 4, right: 0, bottom: 4, left: 0 } : { top: 10, right: 8, bottom: 26, left: 40 };
  const innerW = Math.max(0, width - pad.left - pad.right);
  const zero = pad.top + (height - pad.top - pad.bottom) / 2;
  const scale = (height - pad.top - pad.bottom) / 2 / max;
  const slot = innerW / Math.max(1, points.length);
  const center = (index: number) => pad.left + slot * (index + 0.5);
  const bar = Math.min(28, Math.max(2, slot * 0.64));
  const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(innerW / 52))));
  /* Coluna com a ponta arredondada e a base reta no zero */
  const column = (index: number, value: number, up: boolean) => {
    const size = Math.max(2, value * scale);
    const r = Math.min(4, bar / 2, size);
    const x = center(index) - bar / 2;
    const sign = up ? -1 : 1;
    const base = zero + sign;
    return `M${x},${base}v${sign * (size - r)}q0,${sign * r} ${r},${sign * r}h${bar - 2 * r}q${r},0 ${r},${-sign * r}v${-sign * (size - r)}z`;
  };
  const point = hover === null ? null : points[hover];
  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={title} onMouseLeave={() => setHover(null)}>
          {!compact && [max, max / 2, -max / 2, -max].map((value) => (
            <g key={value}>
              <line x1={pad.left} x2={width - pad.right} y1={zero - value * scale} y2={zero - value * scale} stroke="#eef1f6" />
              <text x={pad.left - 8} y={zero - value * scale + 4} textAnchor="end" fontSize="11" fill="#68748a">{fmtInt(Math.abs(value))}</text>
            </g>
          ))}
          <line x1={pad.left} x2={width - pad.right} y1={zero} y2={zero} stroke="#c3cad8" />
          {points.map((item, index) => (
            <g key={labels[index]}>
              {hover === index && <rect x={pad.left + slot * index} y={pad.top} width={slot} height={height - pad.top - pad.bottom} fill="#f4f6fb" />}
              {item.activated > 0 && <path d={column(index, item.activated, true)} fill={ON} />}
              {item.deactivated > 0 && <path d={column(index, item.deactivated, false)} fill={OFF} />}
              {!compact && index % every === 0 && <text x={center(index)} y={height - 8} textAnchor="middle" fontSize="11" fill="#68748a">{labels[index]}</text>}
              <rect x={pad.left + slot * index} y={0} width={slot} height={height} fill="transparent" onMouseEnter={() => setHover(index)} onClick={() => setHover(index)} />
            </g>
          ))}
        </svg>
      )}
      {point && (
        <div className="pointer-events-none absolute top-0 z-10 w-36 rounded-xl border border-[#e9edf3] bg-white p-2.5 text-xs shadow-lg" style={{ left: Math.min(Math.max(center(hover!) + (hover! < points.length / 2 ? 14 : -158), 0), Math.max(0, width - 144)) }}>
          <p className="font-bold text-[#0b1736]">{labels[hover!]}</p>
          <p className="mt-1 flex justify-between text-[#5b6478]">Ativados <b className="text-[#0b1736]">{fmtInt(point.activated)}</b></p>
          <p className="flex justify-between text-[#5b6478]">Inativados <b className="text-[#0b1736]">{fmtInt(point.deactivated)}</b></p>
        </div>
      )}
    </div>
  );
};

/* Horas do dia por pessoa: quanto mais escuro, mais salvamentos naquela hora */
const HOUR_STEPS = ['#dfe5f7', '#b3bfe8', '#7e8fd3', '#4156b8', '#26357f'];
const HoursPanel: React.FC<{ people: Person[] }> = ({ people }) => {
  const max = Math.max(1, ...people.flatMap((person) => person.hours));
  const used = people.flatMap((person) => person.hours.flatMap((value, hour) => (value ? [hour] : [])));
  const first = Math.min(8, ...used);
  const last = Math.max(18, ...used);
  const hours = Array.from({ length: last - first + 1 }, (_, index) => first + index);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] border-separate border-spacing-[2px] text-xs">
        <thead>
          <tr>
            <th className="w-32 text-left font-semibold text-[#68748a]">Pessoa</th>
            {hours.map((hour) => <th key={hour} className="pb-1 text-center text-[11px] font-normal text-[#68748a]">{hour}h</th>)}
          </tr>
        </thead>
        <tbody>
          {people.map((person) => (
            <tr key={person.id}>
              <th className="max-w-32 truncate pr-2 text-left font-semibold text-[#0b1736]">{person.name}</th>
              {hours.map((hour) => {
                const value = person.hours[hour];
                const step = value ? Math.min(4, Math.ceil((value / max) * 5) - 1) : -1;
                return (
                  <td
                    key={hour}
                    title={`${person.name}, ${hour}h: ${plural(value, 'ação', 'ações')}`}
                    className={`h-8 rounded text-center text-[11px] ${step >= 2 ? 'text-white' : 'text-[#0b1736]'}`}
                    style={{ backgroundColor: step < 0 ? '#f6f7fb' : HOUR_STEPS[step] }}
                  >
                    {value || ''}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const CHANGES: { key: ChangeKey; one: string; many: string; verb: string; icon: string }[] = [
  { key: 'activated', one: 'produto', many: 'produtos', verb: 'ativou', icon: 'visibility' },
  { key: 'deactivated', one: 'produto', many: 'produtos', verb: 'inativou', icon: 'visibility_off' },
  { key: 'created', one: 'produto', many: 'produtos', verb: 'criou', icon: 'inventory_2' },
  { key: 'edited', one: 'produto', many: 'produtos', verb: 'editou', icon: 'edit' },
];

export const TeamActivityTab: React.FC = () => {
  const { products } = useCatalogProducts({ includeInactive: true });
  const [period, setPeriod] = useState('7d');
  const [custom, setCustom] = useState(() => ({ from: brazilDay(6), to: brazilDay() }));
  const [selected, setSelected] = useState<string[]>(readPeople);
  const [data, setData] = useState<TeamReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState('');
  const [feedSize, setFeedSize] = useState(15);
  /* Resposta de um período que já foi trocado é descartada */
  const request = useRef(0);

  const load = useCallback(async () => {
    const current = ++request.current;
    setLoading(true);
    try {
      const { from, to } = rangeOf(period, custom);
      const result = await adminRequest<TeamReport>(`/api/admin/reports/team?from=${from}&to=${to}`);
      if (current !== request.current) return;
      setData(result);
      setFailed('');
    } catch (error) {
      if (current === request.current) setFailed(errorMessage(error));
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, [period, custom]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, REFRESH);
    return () => clearInterval(timer);
  }, [load]);

  const productName = useMemo(() => {
    const byId = new Map(products.map((product) => [String(product.id), internalNameOf(product)]));
    return (id: string) => byId.get(id) ?? `produto ${id}`;
  }, [products]);

  /* A escolha fica guardada neste navegador; ninguém marcado = equipe toda */
  const choose = (ids: string[]) => {
    setSelected(ids);
    try { localStorage.setItem(PEOPLE_KEY, JSON.stringify(ids)); } catch { /* sem armazenamento: vale só nesta visita */ }
  };

  const everyone = data?.people ?? [];
  // Quem foi escolhido aparece mesmo sem atividade; na equipe toda, só quem fez algo
  const own = data?.own === true;
  const people = everyone.filter((person) => own || (selected.length ? selected.includes(person.id) : person.saves > 0));
  const labels = (data?.labels ?? []).map((label) => (data?.hourly ? label : shortDay(label)));
  const total = (key: keyof TeamTotals, from: 'totals' | 'previous' = 'totals') => sum(people.map((person) => person[from][key]));
  const team: Point[] = labels.map((_, index) => ({
    activated: sum(people.map((person) => person.series[index].activated)),
    deactivated: sum(people.map((person) => person.series[index].deactivated)),
  }));
  const peakOf = (points: Point[]) => niceMax(Math.max(0, ...points.flatMap((point) => [point.activated, point.deactivated])));
  const personMax = peakOf(people.flatMap((person) => person.series));
  const before = (key: keyof TeamTotals) => `${fmtInt(total(key, 'previous'))} no período anterior`;
  const balance = total('activated') - total('deactivated');
  const feed = people
    .flatMap((person) => person.recent.map((change) => ({ person, change })))
    .sort((a, b) => b.change.at.localeCompare(a.change.at));
  const since = data?.since.toggles;
  const editsSince = data?.since.edits;

  return (
    <div className="flex w-full flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-black tracking-tight text-[#142344]">{!data ? 'Acompanhamento' : own ? 'Meu acompanhamento' : 'Acompanhamento da equipe'}</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#68748a]">
            {own ? 'Os produtos que você ativou, inativou e editou.' : 'Quem ativou, inativou e editou produtos.'}{since && ` Registros desde ${new Date(since).toLocaleDateString('pt-BR')}.`}
          </p>
        </div>
        <div className="flex max-w-full flex-col gap-2 sm:items-end">
          <div role="group" aria-label="Período" className="inline-flex max-w-full overflow-x-auto rounded-xl border border-[#e1e6f0] bg-white p-1 shadow-sm">
            {PERIODS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={period === item.id}
                onClick={() => setPeriod(item.id)}
                className={`whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${period === item.id ? 'bg-[#0b1736] text-white' : 'text-[#5b6478] hover:text-[#0b1736]'}`}
              >
                {item.label}
              </button>
            ))}
          </div>
          {period === 'custom' && (
            <div className="flex items-center gap-2 text-xs text-[#5b6478]">
              <input type="date" aria-label="Data inicial" max={custom.to} value={custom.from} onChange={(event) => event.target.value && setCustom({ ...custom, from: event.target.value })} className={inputCls} />
              até
              <input type="date" aria-label="Data final" min={custom.from} max={brazilDay()} value={custom.to} onChange={(event) => event.target.value && setCustom({ ...custom, to: event.target.value })} className={inputCls} />
            </div>
          )}
        </div>
      </header>

      {failed && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span>Não foi possível atualizar os números. {failed}</span>
          <button type="button" onClick={() => void load()} className="cursor-pointer font-bold underline">Tentar de novo</button>
        </div>
      )}

      {data && !own && (everyone.length > 0 || selected.length > 0) && (
        <div role="group" aria-label="Pessoas" className="flex flex-wrap items-center gap-2">
          {[{ id: '', name: 'Equipe toda' }, ...everyone].map((person) => {
            const on = person.id ? selected.includes(person.id) : selected.length === 0;
            return (
              <button
                key={person.id}
                type="button"
                aria-pressed={on}
                onClick={() => choose(!person.id ? [] : on ? selected.filter((id) => id !== person.id) : [...selected, person.id])}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${on ? 'border-[#0b1736] bg-[#0b1736] text-white' : 'border-[#e1e6f0] bg-white text-[#4a5671] hover:border-[#4156b8]'}`}
              >
                {person.name}
              </button>
            );
          })}
        </div>
      )}

      {!data ? loading && (
        <p className="rounded-2xl border border-[#e9edf3] bg-white p-10 text-center text-sm text-[#68748a]">Carregando a atividade da equipe...</p>
      ) : people.length === 0 ? (
        <Empty text={selected.length ? 'As pessoas escolhidas não fizeram nada neste período.' : 'Nenhuma atividade da equipe neste período.'} />
      ) : (
        <div className={`flex flex-col gap-5 transition-opacity ${loading && (data.from !== rangeOf(period, custom).from || data.to !== rangeOf(period, custom).to) ? 'opacity-60' : ''}`}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Produtos ativados" value={fmtInt(total('activated'))} icon="visibility" hint={before('activated')} />
            <Kpi label="Produtos inativados" value={fmtInt(total('deactivated'))} icon="visibility_off" hint={before('deactivated')} />
            <Kpi label="Saldo na loja" value={`${balance > 0 ? '+' : balance < 0 ? '−' : ''}${fmtInt(Math.abs(balance))}`} icon="swap_vert" hint="ativados menos inativados" />
            <Kpi
              label="Produtos editados"
              value={fmtInt(total('edited') + total('created'))}
              icon="edit"
              hint={editsSince ? `nome, preço, fotos ou cadastro novo; contado desde ${new Date(editsSince).toLocaleDateString('pt-BR')}` : 'começa a contar a partir das próximas edições'}
            />
          </div>

          <Panel title={data.hourly ? 'Ativados e inativados por hora' : 'Ativados e inativados por dia'} subtitle="Para cima, produtos que entraram na loja; para baixo, os que saíram." icon="inventory_2" action={<Legend />}>
            <ToggleChart points={team} labels={labels} height={260} max={peakOf(team)} title="Produtos ativados e inativados no período" />
          </Panel>

          <div className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
            {people.map((person) => (
              <section key={person.id} className="min-w-0 rounded-2xl border border-[#e9edf3] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                <header className="flex items-center gap-3">
                  <Avatar name={person.name} />
                  <div className="min-w-0">
                    <h2 className="truncate text-[15px] font-bold text-[#0b1736]">{person.name}</h2>
                    <p className="text-xs text-[#68748a]">{person.lastAt ? `Última atividade ${ago(person.lastAt)}` : 'Sem atividade neste período'}</p>
                  </div>
                </header>
                <dl className="mt-4 grid grid-cols-3 gap-2">
                  {([['Ativou', person.totals.activated, ON], ['Inativou', person.totals.deactivated, OFF], ['Editou', person.totals.edited + person.totals.created, null]] as const).map(([label, value, color]) => (
                    <div key={label}>
                      <dt className="flex items-center gap-1.5 text-[11px] text-[#68748a]">{color && <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: color }} />}{label}</dt>
                      <dd className="text-xl font-black text-[#0b1736]">{fmtInt(value)}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-3">
                  <ToggleChart compact points={person.series} labels={labels} height={96} max={personMax} title={`Ativados e inativados por ${person.name}`} />
                </div>
                <p className="mt-3 border-t border-[#f0f2f6] pt-3 text-xs text-[#5b6478]">
                  {plural(person.products, 'produto diferente', 'produtos diferentes')} · {plural(person.activeDays, 'dia com atividade', 'dias com atividade')} · {plural(person.totals.others, 'outra ação', 'outras ações')} no painel
                </p>
              </section>
            ))}
          </div>

          <Panel title="Horários de atividade" subtitle="Ações salvas no painel em cada hora do dia. Mais escuro, mais ações." icon="schedule">
            <HoursPanel people={people} />
          </Panel>

          <Panel title="Últimas mudanças em produtos" subtitle={own ? 'O que você mudou, do mais recente ao mais antigo.' : 'O que cada pessoa mudou, do mais recente ao mais antigo.'} icon="history">
            {feed.length === 0 ? <Empty text="Nenhuma mudança em produtos neste período." /> : (
              <>
                <ul className="divide-y divide-[#f0f2f6]">
                  {feed.slice(0, feedSize).map(({ person, change }) => (
                    <li key={change.id} className="flex items-start gap-3 py-3">
                      <Avatar name={person.name} />
                      <div className="min-w-0 flex-1 space-y-1">
                        {CHANGES.filter(({ key }) => change[key].count > 0).map(({ key, verb, one, many, icon }) => (
                          <div key={key}>
                            <p className="flex items-center gap-1.5 text-sm text-[#24324b]">
                              <span className="material-symbols-outlined text-[16px] text-[#68748a]">{icon}</span>
                              <span><b>{person.name}</b> {verb} {plural(change[key].count, one, many)}</span>
                            </p>
                            <p className="break-words text-xs text-[#68748a]">
                              {change[key].ids.slice(0, 3).map(productName).join(', ')}{change[key].count > 3 && ` e mais ${fmtInt(change[key].count - 3)}`}
                            </p>
                          </div>
                        ))}
                      </div>
                      <time dateTime={change.at} className="shrink-0 text-xs text-[#68748a]">{new Date(change.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</time>
                    </li>
                  ))}
                </ul>
                {feed.length > feedSize && (
                  <button type="button" onClick={() => setFeedSize((size) => size + 15)} className="mt-3 w-full cursor-pointer rounded-xl border border-[#e1e6f0] py-2 text-xs font-bold text-[#4156b8] hover:border-[#4156b8]">Mostrar mais</button>
                )}
              </>
            )}
          </Panel>

          <Panel title="Números por pessoa" subtitle="Os mesmos dados dos gráficos, em tabela." icon="groups">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-[#e9edf3] text-right text-xs text-[#68748a]">
                    {['Pessoa', 'Ativou', 'Inativou', 'Editou', 'Criou', 'Outras ações', 'Dias com atividade'].map((title) => <th key={title} className="px-2 py-2 font-semibold first:text-left">{title}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {people.map((person) => (
                    <tr key={person.id} className="border-b border-[#f0f2f6] text-right text-[#24324b] last:border-0">
                      <th className="px-2 py-2.5 text-left font-semibold text-[#0b1736]">{person.name}</th>
                      {[person.totals.activated, person.totals.deactivated, person.totals.edited, person.totals.created, person.totals.others, person.activeDays].map((value, index) => <td key={index} className="px-2 py-2.5">{fmtInt(value)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
};
