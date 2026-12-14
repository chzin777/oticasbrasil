import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

/* Resumo do painel: vendas aprovadas (pagas e não reembolsadas), comparadas com o período anterior de mesmo tamanho */

type Period = '7d' | '30d' | '90d';

interface DailyPoint { date: string; revenue: number; orders: number }

interface DashboardStats {
  period: number;
  kpis: {
    revenue: number; prevRevenue: number;
    orders: number; prevOrders: number;
    allOrders: number; prevAllOrders: number;
    canceled: number; prevCanceled: number;
    newCustomers: number; prevNewCustomers: number;
    visitors: number; prevVisitors: number;
    totalRevenue: number; totalOrders: number;
  };
  daily: DailyPoint[];
  statuses: Record<string, number>;
  payments: { method: string; orders: number; revenue: number }[];
  categories: { category: string; units: number; revenue: number }[];
  weekdays: { dow: number; orders: number; revenue: number }[];
  topProducts: { productId: string; name: string | null; image: string | null; brand: string | null; units: number; revenue: number }[];
  recentOrders: { id: string; status: string; paymentStatus: string | null; paymentMethod: string; total: number; createdAt: string; customer: string | null; items: number }[];
  pending: { toShip: number; awaitingPayment: number; questions: number; reviews: number; returns: number };
  invoicing?: {
    orders: number; avgMinutes: number | null; medianMinutes: number | null; maxMinutes: number | null;
    waiting: number; oldestWaitingMinutes: number | null;
  } | null;
}

/* 75 -> "1h 15min"; 3000 -> "2d 2h" */
const duration = (minutes: number | null | undefined) => {
  if (minutes == null || !Number.isFinite(minutes)) return '—';
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m}min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h}h ${m % 60}min` : `${h}h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d}d ${h % 24}h` : `${d}d`;
};

/* ---------- Aprovação do pagamento até o faturamento ---------- */

const InvoicingTime: React.FC<{ data: NonNullable<DashboardStats['invoicing']>; periodLabel: string }> = ({ data, periodLabel }) => {
  const items = [
    { label: 'Tempo médio', value: duration(data.avgMinutes), hint: `${data.orders} ${data.orders === 1 ? 'pedido faturado' : 'pedidos faturados'}` },
    { label: 'Na metade dos pedidos', value: duration(data.medianMinutes), hint: 'faturados em até esse tempo' },
    { label: 'Mais demorado', value: duration(data.maxMinutes), hint: periodLabel },
    {
      label: 'Pagos esperando faturar',
      value: String(data.waiting),
      hint: data.waiting ? `o mais antigo há ${duration(data.oldestWaitingMinutes)}` : 'nenhum agora',
      alert: data.waiting > 0 && (data.oldestWaitingMinutes ?? 0) > 24 * 60,
    },
  ];
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-[#e9edf3] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#eef1fc] text-[#4156b8]">
          <span className="material-symbols-outlined text-[18px]">timer</span>
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-[#0b1736]">Da aprovação do pagamento até o faturamento</p>
          <p className="text-[11px] text-[#8a93a8]">Conta até o pedido passar para "Em preparação" · {periodLabel}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {items.map((item) => (
          <div key={item.label} className="min-w-0">
            <p className="truncate text-[12px] text-[#4a5671]">{item.label}</p>
            <p className={`mt-1 text-[22px] font-extrabold leading-none tracking-tight tabular-nums ${item.alert ? 'text-[#b42318]' : 'text-[#0b1736]'}`}>{item.value}</p>
            <p className="mt-1.5 truncate text-[11px] text-[#a3abbd]">{item.hint}</p>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ---------- Cores (validadas: scripts/validate_palette.js, modo claro, todos os pares) ---------- */

const C = {
  ink: '#0b1736',
  ink2: '#4a5671',
  ink3: '#8a93a8',
  line: '#e9edf3',
  grid: '#eef1f6',
  surface: '#ffffff',
  page: '#f6f7fb',
  brand: '#4156b8',
  brandSoft: '#eef1fc',
  prev: '#b4bccb',
  series: ['#4156b8', '#00b894', '#f2a600'],
  good: '#047857',
  bad: '#b42318',
};

const PERIODS: { value: Period; label: string; long: string }[] = [
  { value: '7d', label: '7 dias', long: 'últimos 7 dias' },
  { value: '30d', label: '30 dias', long: 'últimos 30 dias' },
  { value: '90d', label: '90 dias', long: 'últimos 90 dias' },
];

const STATUS_ROWS: { key: string; label: string; icon: string }[] = [
  { key: 'awaiting_payment', label: 'Aguardando pagamento', icon: 'hourglass_top' },
  { key: 'payment_confirmed', label: 'Pagamento aprovado', icon: 'verified' },
  { key: 'processing', label: 'Em preparação', icon: 'inventory_2' },
  { key: 'shipped', label: 'Enviado / pronto p/ retirada', icon: 'local_shipping' },
  { key: 'completed', label: 'Entregue', icon: 'task_alt' },
  { key: 'canceled', label: 'Cancelado / reembolsado', icon: 'block' },
];

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  awaiting_payment: { label: 'Aguardando pagamento', cls: 'bg-amber-50 text-amber-800 ring-amber-200' },
  payment_confirmed: { label: 'Pago', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  processing: { label: 'Em preparação', cls: 'bg-sky-50 text-sky-800 ring-sky-200' },
  shipped: { label: 'Enviado', cls: 'bg-indigo-50 text-indigo-800 ring-indigo-200' },
  completed: { label: 'Entregue', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  canceled: { label: 'Cancelado', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
  refunded: { label: 'Reembolsado', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
};

const PAYMENT_LABEL: Record<string, string> = { pix: 'Pix', card: 'Cartão de crédito', boleto: 'Boleto' };
const CATEGORY_LABEL: Record<string, string> = {
  armacoes: 'Armações',
  'oculos-de-sol': 'Óculos de sol',
  'lentes-de-grau': 'Lentes de grau',
  'rayban-meta': 'Ray-Ban Meta',
  acessorios: 'Acessórios',
  outros: 'Outros',
};
const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/* ---------- Formatação ---------- */

const brl = (value: number, digits = 2) =>
  value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: digits, maximumFractionDigits: digits });
const brlCompact = (value: number) => {
  if (Math.abs(value) >= 1_000_000) return `R$ ${(value / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (Math.abs(value) >= 1_000) return `R$ ${(value / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return `R$ ${Math.round(value).toLocaleString('pt-BR')}`;
};
const int = (value: number) => value.toLocaleString('pt-BR');
const pct = (value: number, digits = 1) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: 0 })}%`;
const dayLabel = (iso: string) => {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
};
const longDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' });

/* Abre outra tela do painel sem recarregar (o AdminPage escuta o popstate) */
const openAdmin = (path: string) => {
  window.history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

/* Largura real do elemento, para desenhar o SVG sem distorcer o texto */
const useWidth = <T extends HTMLElement>() => {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
};

/* ---------- Peças ---------- */

const Card: React.FC<{ title?: string; subtitle?: string; action?: React.ReactNode; className?: string; children: React.ReactNode }> = ({ title, subtitle, action, className = '', children }) => (
  <section className={`min-w-0 rounded-2xl border border-[#e9edf3] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] ${className}`}>
    {(title || action) && (
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {title && <h2 className="text-[15px] font-bold tracking-tight text-[#0b1736]">{title}</h2>}
          {subtitle && <p className="mt-0.5 text-xs text-[#8a93a8]">{subtitle}</p>}
        </div>
        {action}
      </header>
    )}
    {children}
  </section>
);

const Empty: React.FC<{ icon: string; text: string }> = ({ icon, text }) => (
  <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#f3f5f9]">
      <span className="material-symbols-outlined text-[22px] text-[#a3abbd]">{icon}</span>
    </span>
    <p className="max-w-[240px] text-xs text-[#8a93a8]">{text}</p>
  </div>
);

/* Variação contra o período anterior; em cancelamentos, subir é ruim */
const Delta: React.FC<{ current: number; previous: number; inverse?: boolean; asPoints?: boolean }> = ({ current, previous, inverse = false, asPoints = false }) => {
  if (asPoints) {
    const diff = current - previous;
    if (Math.abs(diff) < 0.05) return <span className="text-[11px] font-semibold text-[#8a93a8]">igual ao período anterior</span>;
    const good = inverse ? diff < 0 : diff > 0;
    return (
      <span className={`inline-flex items-center gap-0.5 text-[11px] font-bold ${good ? 'text-[#047857]' : 'text-[#b42318]'}`}>
        <span className="material-symbols-outlined text-[14px]">{diff > 0 ? 'trending_up' : 'trending_down'}</span>
        {diff > 0 ? '+' : ''}{diff.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} p.p.
      </span>
    );
  }
  if (previous === 0) {
    return <span className="text-[11px] font-semibold text-[#8a93a8]">{current === 0 ? 'sem movimento' : 'sem base anterior'}</span>;
  }
  const change = ((current - previous) / previous) * 100;
  if (Math.abs(change) < 0.5) return <span className="text-[11px] font-semibold text-[#8a93a8]">estável</span>;
  const good = inverse ? change < 0 : change > 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-bold ${good ? 'text-[#047857]' : 'text-[#b42318]'}`}>
      <span className="material-symbols-outlined text-[14px]">{change > 0 ? 'trending_up' : 'trending_down'}</span>
      {change > 0 ? '+' : ''}{change.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%
    </span>
  );
};

/* Linha pequena dentro do KPI */
const Sparkline: React.FC<{ values: number[] }> = ({ values }) => {
  const w = 112;
  const h = 36;
  const max = Math.max(...values, 0);
  if (values.length < 2 || max === 0) return <div className="h-9 w-28" />;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 3 - (v / max) * (h - 6)] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="shrink-0">
      <path d={`${line} L${w},${h} L0,${h} Z`} fill={C.brand} opacity="0.08" />
      <path d={line} fill="none" stroke={C.brand} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

const Kpi: React.FC<{
  icon: string; label: string; value: string; hint: string; delta: React.ReactNode; spark?: number[];
}> = ({ icon, label, value, hint, delta, spark }) => (
  <div className="@container group relative flex min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-[#e9edf3] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-shadow hover:shadow-[0_8px_24px_-12px_rgba(16,24,40,0.18)]">
    <div className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#eef1fc] text-[#4156b8]">
        <span className="material-symbols-outlined text-[18px]">{icon}</span>
      </span>
      <p className="truncate text-[13px] font-semibold text-[#4a5671]">{label}</p>
    </div>
    {/* O valor nunca é cortado: a fonte acompanha a largura do card e, se faltar espaço, o minigráfico desce */}
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0 max-w-full">
        <p className="whitespace-nowrap text-[clamp(15px,14cqi,26px)] font-extrabold leading-none tracking-tight text-[#0b1736] tabular-nums">{value}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          {delta}
          <span className="text-[11px] text-[#a3abbd]">{hint}</span>
        </div>
      </div>
      {spark && <Sparkline values={spark} />}
    </div>
  </div>
);

/* ---------- Gráfico de receita (linha do período + período anterior tracejado, com dica ao passar o mouse) ---------- */

const RevenueChart: React.FC<{ current: DailyPoint[]; previous: DailyPoint[] }> = ({ current, previous }) => {
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const height = 260;
  const pad = { top: 16, right: 12, bottom: 28, left: 64 };
  const innerW = Math.max(0, width - pad.left - pad.right);
  const innerH = height - pad.top - pad.bottom;
  const rawMax = Math.max(...current.map((d) => d.revenue), ...previous.map((d) => d.revenue), 0);
  const step = rawMax <= 0 ? 100 : 10 ** Math.floor(Math.log10(rawMax / 4)) * ([1, 2, 2.5, 5, 10].find((m) => (rawMax / 4) / (10 ** Math.floor(Math.log10(rawMax / 4))) <= m) ?? 10);
  const max = step * Math.max(1, Math.ceil(rawMax / step));
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  const n = current.length;
  const x = (i: number) => pad.left + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const y = (v: number) => pad.top + innerH - (v / max) * innerH;
  const path = (data: DailyPoint[]) => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.revenue).toFixed(1)}`).join(' ');
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(innerW / 72))));

  const onMove = (event: React.MouseEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const rel = event.clientX - box.left;
    const index = n <= 1 ? 0 : Math.round((rel / box.width) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, index)));
  };

  const point = hover !== null ? current[hover] : null;
  const prevPoint = hover !== null ? previous[hover] : null;
  const tipLeft = hover !== null ? Math.min(Math.max(x(hover) - 90, 0), Math.max(0, width - 180)) : 0;

  return (
    <div ref={wrapRef} className="relative w-full">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label="Receita por dia no período e no período anterior">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke={C.grid} strokeWidth="1" />
              <text x={pad.left - 10} y={y(t) + 4} textAnchor="end" fontSize="11" fill={C.ink3} className="tabular-nums">{brlCompact(t)}</text>
            </g>
          ))}
          <defs>
            <linearGradient id="revenue-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={C.brand} stopOpacity="0.16" />
              <stop offset="100%" stopColor={C.brand} stopOpacity="0" />
            </linearGradient>
          </defs>
          {previous.length === n && (
            <path d={path(previous)} fill="none" stroke={C.prev} strokeWidth="2" strokeDasharray="5 5" strokeLinecap="round" strokeLinejoin="round" />
          )}
          <path d={`${path(current)} L${x(n - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill="url(#revenue-fill)" />
          <path d={path(current)} fill="none" stroke={C.brand} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          {current.map((d, i) => (i % labelEvery === 0 || i === n - 1) && (n - 1 - i >= labelEvery || i === n - 1) ? (
            <text key={d.date} x={x(i)} y={height - 8} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} fontSize="11" fill={C.ink3}>
              {dayLabel(d.date)}
            </text>
          ) : null)}
          {hover !== null && point && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + innerH} stroke={C.ink3} strokeWidth="1" strokeDasharray="2 3" />
              {prevPoint && <circle cx={x(hover)} cy={y(prevPoint.revenue)} r="4" fill={C.surface} stroke={C.prev} strokeWidth="2" />}
              <circle cx={x(hover)} cy={y(point.revenue)} r="5" fill={C.brand} stroke={C.surface} strokeWidth="2" />
            </g>
          )}
          <rect
            x={pad.left}
            y={pad.top}
            width={innerW}
            height={innerH}
            fill="transparent"
            onMouseMove={onMove}
            onMouseLeave={() => setHover(null)}
          />
        </svg>
      )}
      {hover !== null && point && (
        <div className="pointer-events-none absolute top-0 z-10 w-[180px] rounded-xl border border-[#e9edf3] bg-white/95 p-3 text-xs shadow-lg backdrop-blur" style={{ left: tipLeft }}>
          <p className="font-semibold capitalize text-[#0b1736]">{longDay(point.date)}</p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[#4a5671]"><span className="h-0.5 w-3 rounded bg-[#4156b8]" />Receita</span>
            <span className="font-bold tabular-nums text-[#0b1736]">{brl(point.revenue)}</span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-[#4a5671] pl-[18px]">Pedidos</span>
            <span className="font-semibold tabular-nums text-[#0b1736]">{int(point.orders)}</span>
          </div>
          {prevPoint && (
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#eef1f6] pt-2">
              <span className="flex items-center gap-1.5 text-[#8a93a8]"><span className="h-0.5 w-3 rounded bg-[#b4bccb]" />{dayLabel(prevPoint.date)}</span>
              <span className="font-semibold tabular-nums text-[#4a5671]">{brl(prevPoint.revenue)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* ---------- Barras horizontais (um tom só: tamanho, não identidade) ---------- */

const HBars: React.FC<{ rows: { key: string; label: string; icon?: string; value: number; display: string; sub?: string; muted?: boolean }[] }> = ({ rows }) => {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="flex flex-col gap-3.5">
      {rows.map((row) => (
        <li key={row.key} className="min-w-0" title={`${row.label}: ${row.display}`}>
          <div className="mb-1.5 flex items-center justify-between gap-3 text-[13px]">
            <span className="flex min-w-0 items-center gap-2 text-[#4a5671]">
              {row.icon && <span className="material-symbols-outlined text-[17px] text-[#a3abbd]">{row.icon}</span>}
              <span className="truncate">{row.label}</span>
            </span>
            <span className="shrink-0 font-bold tabular-nums text-[#0b1736]">
              {row.display}
              {row.sub && <span className="ml-1.5 text-[11px] font-medium text-[#8a93a8]">{row.sub}</span>}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#f1f3f8]">
            <div
              className="h-full rounded-full transition-[width] duration-700 ease-out"
              style={{ width: `${row.value > 0 ? Math.max(2, (row.value / max) * 100) : 0}%`, background: row.muted ? C.prev : C.brand }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
};

/* ---------- Formas de pagamento: barra empilhada + legenda com valores ---------- */

const PaymentMix: React.FC<{ rows: DashboardStats['payments'] }> = ({ rows }) => {
  const total = rows.reduce((sum, row) => sum + row.revenue, 0);
  if (!rows.length || total <= 0) return <Empty icon="payments" text="Nenhuma venda aprovada no período." />;
  const order = ['pix', 'card', 'boleto'];
  const sorted = [...rows].sort((a, b) => order.indexOf(a.method) - order.indexOf(b.method));
  const colorOf = (method: string) => C.series[Math.max(0, order.indexOf(method))] ?? C.prev;
  return (
    <div>
      <div className="flex h-3.5 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label="Participação de cada forma de pagamento na receita">
        {sorted.map((row) => (
          <div
            key={row.method}
            title={`${PAYMENT_LABEL[row.method] || row.method}: ${brl(row.revenue)} (${pct((row.revenue / total) * 100)})`}
            className="h-full first:rounded-l-full last:rounded-r-full"
            style={{ width: `${(row.revenue / total) * 100}%`, background: colorOf(row.method) }}
          />
        ))}
      </div>
      <ul className="mt-5 flex flex-col divide-y divide-[#f1f3f8]">
        {sorted.map((row) => (
          <li key={row.method} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-[13px]">
            <span className="flex items-center gap-2.5 text-[#4a5671]">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: colorOf(row.method) }} />
              {PAYMENT_LABEL[row.method] || row.method}
            </span>
            <span className="text-right">
              <span className="font-bold tabular-nums text-[#0b1736]">{brl(row.revenue)}</span>
              <span className="ml-2 inline-block w-12 text-[11px] tabular-nums text-[#8a93a8]">{pct((row.revenue / total) * 100, 0)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

/* ---------- Pedidos por dia da semana (colunas) ---------- */

const WeekdayBars: React.FC<{ rows: DashboardStats['weekdays'] }> = ({ rows }) => {
  const data = WEEKDAYS.map((label, dow) => ({ label, ...(rows.find((r) => r.dow === dow) || { orders: 0, revenue: 0 }) }));
  const max = Math.max(...data.map((d) => d.orders), 0);
  const [hover, setHover] = useState<number | null>(null);
  if (max === 0) return <Empty icon="calendar_month" text="Nenhuma venda aprovada no período." />;
  const best = data.reduce((top, d, i) => (d.orders > data[top].orders ? i : top), 0);
  return (
    <div>
      <div className="flex h-44 items-end gap-2 pt-6">
        {data.map((d, i) => (
          <div
            key={d.label}
            className="relative flex h-full flex-1 flex-col items-center justify-end"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            {(hover === i || (hover === null && i === best)) && (
              <span
                className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-bold tabular-nums text-[#0b1736]"
                style={{ bottom: `calc(${(d.orders / max) * 100}% + 6px)` }}
              >
                {int(d.orders)} {d.orders === 1 ? 'pedido' : 'pedidos'}
              </span>
            )}
            <div
              className="w-full max-w-[34px] rounded-t-[4px] transition-all duration-500"
              style={{ height: `${(d.orders / max) * 100}%`, minHeight: d.orders ? 4 : 0, background: hover === i ? '#3344a0' : C.brand, opacity: hover === null || hover === i ? 1 : 0.55 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2 border-t border-[#eef1f6] pt-2">
        {data.map((d, i) => (
          <span key={d.label} className={`flex-1 text-center text-[11px] ${i === best ? 'font-bold text-[#0b1736]' : 'text-[#8a93a8]'}`}>{d.label}</span>
        ))}
      </div>
      <p className="mt-4 text-xs text-[#4a5671]">
        Melhor dia: <strong className="text-[#0b1736]">{['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][best]}</strong>, com {brl(data[best].revenue)} em vendas.
      </p>
    </div>
  );
};

/* ---------- Pendências ---------- */

const Attention: React.FC<{ pending: DashboardStats['pending'] }> = ({ pending }) => {
  const items = [
    { key: 'ship', count: pending.toShip, label: 'para preparar e enviar', icon: 'package_2', path: '/admin/pedidos' },
    { key: 'returns', count: pending.returns, label: 'trocas em análise', icon: 'swap_horiz', path: '/admin/trocas-e-devolucoes' },
    { key: 'questions', count: pending.questions, label: 'perguntas sem resposta', icon: 'forum', path: '/admin/perguntas' },
    { key: 'reviews', count: pending.reviews, label: 'avaliações para aprovar', icon: 'reviews', path: '/admin/avaliacoes' },
  ];
  const open = items.filter((item) => item.count > 0);
  if (!open.length) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-[#d5eee3] bg-[#f3fbf7] px-5 py-3.5">
        <span className="material-symbols-outlined text-[20px] text-[#047857]">check_circle</span>
        <p className="text-sm text-[#065f46]"><strong>Tudo em dia.</strong> Nenhum pedido, pergunta, avaliação ou troca esperando por você.</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[#e9edf3] bg-white p-4 sm:flex-row sm:items-center">
      <p className="flex shrink-0 items-center gap-2 px-1 text-[13px] font-bold text-[#0b1736]">
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#4156b8] opacity-40" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#4156b8]" />
        </span>
        Precisa da sua atenção
      </p>
      <div className="flex flex-wrap gap-2 sm:ml-2">
        {open.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => openAdmin(item.path)}
            className="group flex items-center gap-2 rounded-full border border-[#e1e6f0] bg-[#fafbfd] py-1.5 pl-2 pr-3 text-[13px] text-[#4a5671] transition-colors hover:border-[#4156b8] hover:bg-[#eef1fc] hover:text-[#0b1736] cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px] text-[#4156b8]">{item.icon}</span>
            <strong className="tabular-nums text-[#0b1736]">{int(item.count)}</strong>
            {item.label}
            <span className="material-symbols-outlined text-[16px] text-[#a3abbd] transition-transform group-hover:translate-x-0.5">chevron_right</span>
          </button>
        ))}
      </div>
    </div>
  );
};

/* ---------- Esqueleto de carregamento ---------- */

const Skeleton: React.FC = () => (
  <div className="flex flex-col gap-5 animate-pulse">
    <div className="h-14 rounded-2xl bg-white border border-[#e9edf3]" />
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
      {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-[136px] rounded-2xl bg-white border border-[#e9edf3]" />)}
    </div>
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
      <div className="h-[340px] rounded-2xl bg-white border border-[#e9edf3] xl:col-span-2" />
      <div className="h-[340px] rounded-2xl bg-white border border-[#e9edf3]" />
    </div>
  </div>
);

/* ---------- Tela ---------- */

export const DashboardTab: React.FC = () => {
  const [period, setPeriod] = useState<Period>('30d');
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const load = useCallback(async (selected: Period, quiet = false) => {
    if (quiet) setRefreshing(true);
    try {
      const response = await fetch(`/api/admin/dashboard/stats?period=${selected}`, { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setStats(await response.json() as DashboardStats);
      setUpdatedAt(new Date());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar os dados.');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    setStats(null);
    void load(period);
    // Atualiza sozinho a cada minuto enquanto a tela está aberta
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void load(period, true); }, 60_000);
    return () => clearInterval(timer);
  }, [period, load]);

  const derived = useMemo(() => {
    if (!stats) return null;
    const days = stats.period;
    const previous = stats.daily.slice(0, stats.daily.length - days);
    const current = stats.daily.slice(-days);
    const k = stats.kpis;
    const ticket = k.orders ? k.revenue / k.orders : 0;
    const prevTicket = k.prevOrders ? k.prevRevenue / k.prevOrders : 0;
    const conversion = k.visitors ? (k.orders / k.visitors) * 100 : 0;
    const prevConversion = k.prevVisitors ? (k.prevOrders / k.prevVisitors) * 100 : 0;
    const cancelRate = k.allOrders ? (k.canceled / k.allOrders) * 100 : 0;
    const prevCancelRate = k.prevAllOrders ? (k.prevCanceled / k.prevAllOrders) * 100 : 0;
    return { current, previous, ticket, prevTicket, conversion, prevConversion, cancelRate, prevCancelRate };
  }, [stats]);

  const periodInfo = PERIODS.find((p) => p.value === period)!;

  return (
    <div className="flex w-full flex-col gap-5">
      {/* Cabeçalho */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#4156b8]">
            {new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
          <h1 className="mt-1 text-[28px] font-black leading-tight tracking-tight text-[#0b1736]">Resumo da loja</h1>
          <p className="mt-1 text-sm text-[#8a93a8]">
            Vendas aprovadas nos {periodInfo.long}, comparadas com os {periodInfo.long.replace('últimos ', '')} anteriores.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {updatedAt && (
            <button
              type="button"
              onClick={() => void load(period, true)}
              className="hidden sm:flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-xs text-[#8a93a8] hover:text-[#4156b8] cursor-pointer"
              title="Atualizar agora"
            >
              <span className={`material-symbols-outlined text-[16px] ${refreshing ? 'animate-spin' : ''}`}>refresh</span>
              Atualizado às {updatedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
            </button>
          )}
          <div className="flex rounded-xl border border-[#e1e6f0] bg-white p-1 shadow-[0_1px_2px_rgba(16,24,40,0.04)]" role="tablist" aria-label="Período">
            {PERIODS.map((p) => (
              <button
                key={p.value}
                type="button"
                role="tab"
                aria-selected={period === p.value}
                onClick={() => setPeriod(p.value)}
                className={`whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  period === p.value ? 'bg-[#0b1736] text-white shadow-sm' : 'text-[#4a5671] hover:bg-[#f3f5f9]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {error && !stats ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">
          Não foi possível carregar o resumo ({error}).
          <button type="button" onClick={() => void load(period)} className="font-bold underline cursor-pointer">Tentar de novo</button>
        </div>
      ) : !stats || !derived ? (
        <Skeleton />
      ) : (
        <>
          <Attention pending={stats.pending} />

          {/* KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
            <Kpi
              icon="payments"
              label="Receita"
              value={brl(stats.kpis.revenue)}
              delta={<Delta current={stats.kpis.revenue} previous={stats.kpis.prevRevenue} />}
              hint="vs. anterior"
              spark={derived.current.map((d) => d.revenue)}
            />
            <Kpi
              icon="shopping_bag"
              label="Pedidos aprovados"
              value={int(stats.kpis.orders)}
              delta={<Delta current={stats.kpis.orders} previous={stats.kpis.prevOrders} />}
              hint="vs. anterior"
              spark={derived.current.map((d) => d.orders)}
            />
            <Kpi
              icon="receipt_long"
              label="Ticket médio"
              value={brl(derived.ticket)}
              delta={<Delta current={derived.ticket} previous={derived.prevTicket} />}
              hint="vs. anterior"
            />
            <Kpi
              icon="ads_click"
              label="Conversão"
              value={pct(derived.conversion, 2)}
              delta={stats.kpis.prevVisitors ? <Delta current={derived.conversion} previous={derived.prevConversion} asPoints /> : <span className="text-[11px] font-semibold text-[#8a93a8]">sem base anterior</span>}
              hint={`${int(stats.kpis.visitors)} visitantes`}
            />
            <Kpi
              icon="person_add"
              label="Clientes novos"
              value={int(stats.kpis.newCustomers)}
              delta={<Delta current={stats.kpis.newCustomers} previous={stats.kpis.prevNewCustomers} />}
              hint="cadastros"
            />
            <Kpi
              icon="block"
              label="Cancelamentos"
              value={pct(derived.cancelRate, 0)}
              delta={stats.kpis.prevAllOrders ? <Delta current={derived.cancelRate} previous={derived.prevCancelRate} inverse asPoints /> : <span className="text-[11px] font-semibold text-[#8a93a8]">sem base anterior</span>}
              hint={`${int(stats.kpis.canceled)} de ${int(stats.kpis.allOrders)} pedidos`}
            />
          </div>

          {stats.invoicing && <InvoicingTime data={stats.invoicing} periodLabel={periodInfo.long} />}

          {/* Receita + situação dos pedidos */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <Card
              className="xl:col-span-2"
              title="Receita por dia"
              subtitle="Pedidos pagos e não reembolsados, pela data da compra"
              action={(
                <div className="flex items-center gap-4 text-xs text-[#4a5671]">
                  <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-[#4156b8]" />Este período</span>
                  <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-[#b4bccb]" />Período anterior</span>
                </div>
              )}
            >
              <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-3xl font-extrabold tracking-tight text-[#0b1736] tabular-nums">{brl(stats.kpis.revenue)}</span>
                <span className="text-sm text-[#8a93a8]">antes: {brl(stats.kpis.prevRevenue)}</span>
                <span className="text-sm text-[#8a93a8]">· desde o início: {brl(stats.kpis.totalRevenue)}</span>
              </div>
              <RevenueChart current={derived.current} previous={derived.previous} />
            </Card>

            <Card title="Situação dos pedidos" subtitle={`${int(stats.kpis.allOrders)} ${stats.kpis.allOrders === 1 ? 'pedido feito' : 'pedidos feitos'} no período`}>
              {stats.kpis.allOrders === 0 ? (
                <Empty icon="receipt_long" text="Nenhum pedido feito no período." />
              ) : (
                <HBars
                  rows={STATUS_ROWS.map((row) => {
                    const value = stats.statuses[row.key] || 0;
                    return {
                      key: row.key,
                      label: row.label,
                      icon: row.icon,
                      value,
                      display: int(value),
                      sub: pct((value / stats.kpis.allOrders) * 100, 0),
                      muted: row.key === 'canceled',
                    };
                  })}
                />
              )}
            </Card>
          </div>

          {/* Pagamento, categorias, dias da semana */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <Card title="Formas de pagamento" subtitle="Participação na receita">
              <PaymentMix rows={stats.payments} />
            </Card>
            <Card title="Vendas por categoria" subtitle="Receita dos produtos vendidos">
              {stats.categories.length === 0 ? (
                <Empty icon="category" text="Nenhuma venda aprovada no período." />
              ) : (
                <HBars
                  rows={stats.categories.map((row) => ({
                    key: row.category,
                    label: CATEGORY_LABEL[row.category] || row.category,
                    value: row.revenue,
                    display: brl(row.revenue),
                    sub: `${int(row.units)} un.`,
                  }))}
                />
              )}
            </Card>
            <Card title="Pedidos por dia da semana" subtitle="Quando os clientes mais compram">
              <WeekdayBars rows={stats.weekdays} />
            </Card>
          </div>

          {/* Produtos + últimos pedidos */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <Card title="Produtos mais vendidos" subtitle="Pela receita no período">
              {stats.topProducts.length === 0 ? (
                <Empty icon="eyeglasses" text="Nenhum produto vendido no período." />
              ) : (
                <ol className="flex flex-col gap-1">
                  {stats.topProducts.map((product, index) => {
                    const top = stats.topProducts[0].revenue || 1;
                    return (
                      <li key={product.productId}>
                        <a
                          href={`/produto/${encodeURIComponent(product.productId)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-3.5 rounded-xl px-2 py-2.5 transition-colors hover:bg-[#f6f7fb]"
                        >
                          <span className="w-5 shrink-0 text-center text-xs font-bold tabular-nums text-[#a3abbd]">{index + 1}</span>
                          <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#eef1f6] bg-[#f8f9fc]">
                            {product.image
                              ? <img src={product.image} alt="" className="max-h-full max-w-full object-contain p-1" />
                              : <span className="material-symbols-outlined text-[22px] text-[#c3c9d6]">eyeglasses</span>}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-semibold text-[#0b1736]">{product.name || product.productId}</span>
                            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[#f1f3f8]">
                              <span className="block h-full rounded-full bg-[#4156b8]" style={{ width: `${(product.revenue / top) * 100}%` }} />
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block text-[13px] font-bold tabular-nums text-[#0b1736]">{brl(product.revenue)}</span>
                            <span className="block text-[11px] text-[#8a93a8]">{int(product.units)} {product.units === 1 ? 'unidade' : 'unidades'}{product.brand ? ` · ${product.brand}` : ''}</span>
                          </span>
                        </a>
                      </li>
                    );
                  })}
                </ol>
              )}
            </Card>

            <Card
              title="Últimos pedidos"
              subtitle="Os mais recentes da loja"
              action={(
                <button type="button" onClick={() => openAdmin('/admin/pedidos')} className="flex items-center gap-0.5 text-xs font-bold text-[#4156b8] hover:underline cursor-pointer">
                  Ver todos
                  <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                </button>
              )}
            >
              {stats.recentOrders.length === 0 ? (
                <Empty icon="receipt_long" text="A loja ainda não recebeu pedidos." />
              ) : (
                <div className="-mx-2 overflow-x-auto">
                  <table className="w-full min-w-[460px] text-[13px]">
                    <thead>
                      <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-[#a3abbd]">
                        <th className="px-2 pb-2 font-semibold">Pedido</th>
                        <th className="px-2 pb-2 font-semibold">Cliente</th>
                        <th className="px-2 pb-2 font-semibold">Situação</th>
                        <th className="px-2 pb-2 text-right font-semibold">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f1f3f8]">
                      {stats.recentOrders.map((order) => {
                        const badge = STATUS_BADGE[order.paymentStatus === 'refunded' ? 'refunded' : order.status] || { label: order.status, cls: 'bg-slate-100 text-slate-600 ring-slate-200' };
                        return (
                          <tr key={order.id} onClick={() => openAdmin('/admin/pedidos')} className="cursor-pointer transition-colors hover:bg-[#f8f9fc]">
                            <td className="px-2 py-3">
                              <span className="block font-mono text-xs font-semibold text-[#0b1736]">#{order.id.slice(0, 8).toUpperCase()}</span>
                              <span className="block text-[11px] text-[#8a93a8]">
                                {new Date(order.createdAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </td>
                            <td className="max-w-[160px] px-2 py-3">
                              <span className="block truncate text-[#0b1736]">{order.customer || 'Cliente'}</span>
                              <span className="block text-[11px] text-[#8a93a8]">{PAYMENT_LABEL[order.paymentMethod] || order.paymentMethod} · {int(order.items)} {order.items === 1 ? 'item' : 'itens'}</span>
                            </td>
                            <td className="px-2 py-3">
                              <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badge.cls}`}>{badge.label}</span>
                            </td>
                            <td className="px-2 py-3 text-right font-bold tabular-nums text-[#0b1736]">{brl(order.total)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          <p className="text-center text-[11px] text-[#a3abbd]">
            Receita, pedidos e ticket médio contam só pedidos pagos e não reembolsados. Conversão = pedidos aprovados ÷ visitantes que viram algum produto.
          </p>
        </>
      )}
    </div>
  );
};
