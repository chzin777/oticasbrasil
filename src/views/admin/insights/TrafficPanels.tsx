import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ago, BarRow, DEVICE_LABEL, Empty, FeedEvent, fmtDuration, fmtInt, fmtPct, Insights, pageLabel, Panel, ratio, SeriesPoint, shortDay } from './shared';
import { fmtBRL } from '../ui';

/* Número que sobe suavemente até o novo valor, como no Vendas ao vivo do CRM */
const useAnimatedNumber = (target: number) => {
  const [value, setValue] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    const from = current.current;
    if (from === target) return;
    const started = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const progress = Math.min(1, (now - started) / 900);
      current.current = from + (target - from) * (1 - (1 - progress) ** 3);
      setValue(current.current);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return Math.round(value);
};

const Change: React.FC<{ current: number; previous: number; points?: boolean; inverse?: boolean; dark?: boolean }> = ({ current, previous, points, inverse, dark }) => {
  if (!points && previous === 0) return null;
  const diff = points ? current - previous : ((current - previous) / previous) * 100;
  const flat = Math.abs(diff) < (points ? 0.05 : 0.5);
  const good = inverse ? diff < 0 : diff > 0;
  const tone = flat ? (dark ? 'text-white/70' : 'text-[#68748a]') : good ? (dark ? 'text-emerald-300' : 'text-[#047857]') : (dark ? 'text-red-300' : 'text-[#b42318]');
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-bold tabular-nums ${tone}`}>
      {!flat && <span className="material-symbols-outlined text-[14px]">{diff > 0 ? 'trending_up' : 'trending_down'}</span>}
      {flat ? 'estável' : `${diff > 0 ? '+' : ''}${diff.toLocaleString('pt-BR', { maximumFractionDigits: points ? 1 : 0 })}${points ? ' p.p.' : '%'}`}
    </span>
  );
};

const Kpi: React.FC<{ label: string; value: string; hint: string; icon: string; change?: React.ReactNode }> = ({ label, value, hint, icon, change }) => (
  <div className="min-w-0 rounded-2xl border border-[#e9edf3] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
    <div className="flex items-center justify-between gap-2">
      <span className="min-w-0 text-xs font-semibold text-[#5b6478]">{label}</span>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#eef1fc] text-[#4156b8]">
        <span className="material-symbols-outlined text-[18px]">{icon}</span>
      </span>
    </div>
    <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
      <p className="text-2xl font-black tracking-tight text-[#0b1736] tabular-nums">{value}</p>
      {change}
    </div>
    <p className="mt-0.5 text-[11px] text-[#68748a]">{hint}</p>
  </div>
);

export const TrafficKpis: React.FC<{ data: Insights }> = ({ data }) => {
  const { totals, funnel, online } = data;
  // Período anterior sem nenhuma visita não serve de comparação
  const previous = data.previous?.visits ? data.previous : null;
  const visitors = useAnimatedNumber(totals.visitors);
  const conversion = ratio(totals.measuredOrders, totals.visitors);
  const ctr = ratio(totals.clicks, totals.impressions);
  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)]">
      <div className="relative flex min-w-0 flex-col justify-between gap-5 overflow-hidden rounded-2xl bg-[#051647] p-5 text-white shadow-[0_12px_32px_-16px_rgba(5,22,71,0.6)] sm:p-6">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-white/75">Visitantes do site</p>
            <span className="inline-flex items-center gap-2 rounded-full bg-[#C4D600] px-2.5 py-1 text-[11px] font-bold text-[#051647]">
              <span className="relative flex h-2 w-2">
                {online > 0 && <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-700 opacity-75 motion-safe:animate-ping" />}
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-700" />
              </span>
              {fmtInt(online)} no site agora
            </span>
          </div>
          <p className="mt-3 text-5xl font-black tracking-tight tabular-nums">{fmtInt(visitors)}</p>
          {previous && (
            <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-white/75">
              <Change current={totals.visitors} previous={previous.visitors} dark />
              {fmtInt(previous.visitors)} no período anterior
            </p>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-3 border-t border-white/15 pt-4">
          <div>
            <dt className="text-[11px] text-white/75">Pedidos pagos</dt>
            <dd className="text-lg font-bold tabular-nums">{fmtInt(totals.orders)}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-white/75">Vendido no site</dt>
            <dd className="text-lg font-bold tabular-nums">{fmtBRL(totals.revenue)}</dd>
          </div>
        </dl>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Visitas" value={fmtInt(totals.visits)} hint="a mesma pessoa pode visitar mais de uma vez" icon="public" change={previous && <Change current={totals.visits} previous={previous.visits} />} />
        <Kpi label="Páginas vistas" value={fmtInt(totals.pages)} hint={`${(totals.visits ? totals.pages / totals.visits : 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} por visita`} icon="description" change={previous && <Change current={totals.pages} previous={previous.pages} />} />
        <Kpi label="Tempo por visita" value={fmtDuration(totals.seconds)} hint="média, com a página em uso" icon="timer" change={previous && <Change current={totals.seconds} previous={previous.seconds} />} />
        <Kpi label="Saíram na primeira página" value={fmtPct(ratio(totals.singlePage, totals.visits))} hint={`${fmtInt(totals.singlePage)} visitas`} icon="logout" change={previous && <Change current={ratio(totals.singlePage, totals.visits)} previous={ratio(previous.singlePage, previous.visits)} points inverse />} />
        {/* As exibições são somadas por dia: "hoje até agora" não tem comparação justa com ontem */}
        <Kpi label="Taxa de cliques" value={fmtPct(ctr)} hint={`${fmtInt(totals.clicks)} cliques em ${fmtInt(totals.impressions)} exibições`} icon="ads_click" change={previous && !data.hourly && <Change current={ctr} previous={ratio(previous.clicks, previous.impressions)} points />} />
        <Kpi label="Viram um produto" value={fmtPct(ratio(funnel.product, funnel.visits))} hint={`${fmtInt(funnel.product)} visitas abriram um produto`} icon="visibility" />
        <Kpi label="Colocadas na sacola" value={fmtInt(totals.carts)} hint={`${fmtPct(ratio(funnel.cart, funnel.visits))} das visitas usaram a sacola`} icon="shopping_bag" change={previous && <Change current={totals.carts} previous={previous.carts} />} />
        <Kpi label="Conversão em venda" value={fmtPct(conversion)} hint="pedidos pagos por visitante" icon="percent" change={previous && <Change current={conversion} previous={ratio(previous.measuredOrders, previous.visitors)} points />} />
      </div>
    </div>
  );
};

/* ---------- Visitantes por hora ou por dia ---------- */

const HEIGHT = 250;
const PAD = { top: 16, right: 10, bottom: 28, left: 40 };

const niceMax = (value: number) => {
  if (value <= 4) return 4;
  const base = 10 ** Math.floor(Math.log10(value / 4));
  const step = base * ([1, 2, 2.5, 5, 10].find((m) => base * m * 4 >= value && Number.isInteger(base * m)) ?? 10);
  return step * 4;
};

export const TrafficChart: React.FC<{ series: SeriesPoint[]; hourly: boolean }> = ({ series, hourly }) => {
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
  const label = (point: SeriesPoint) => (hourly ? point.label : shortDay(point.label));
  const innerW = Math.max(0, width - PAD.left - PAD.right);
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const max = niceMax(Math.max(0, ...series.flatMap((point) => [point.visitors ?? 0, point.previous ?? 0])));
  const slot = innerW / series.length;
  const center = (i: number) => PAD.left + slot * (i + 0.5);
  const y = (value: number) => PAD.top + innerH * (1 - value / max);
  const bar = Math.min(34, Math.max(2, slot * 0.64));
  const every = Math.max(1, Math.ceil(series.length / Math.max(2, Math.floor(innerW / 52))));
  const previous = series.flatMap((point, i) => (point.previous === null ? [] : [`${center(i).toFixed(1)},${y(point.previous).toFixed(1)}`]));
  const point = hover === null ? null : series[hover];
  return (
    <div ref={ref} className="relative w-full" style={{ height: HEIGHT }}>
      {width > 0 && (
        <svg width={width} height={HEIGHT} role="img" aria-label={`Visitantes por ${hourly ? 'hora' : 'dia'}`} onMouseLeave={() => setHover(null)}>
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y((max / 4) * i)} y2={y((max / 4) * i)} stroke="#eef1f6" />
              <text x={PAD.left - 8} y={y((max / 4) * i) + 4} textAnchor="end" fontSize="11" fill="#68748a">{fmtInt((max / 4) * i)}</text>
            </g>
          ))}
          {series.map((item, i) => (
            <g key={item.label}>
              {(item.visitors ?? 0) > 0 && (
                <rect x={center(i) - bar / 2} y={y(item.visitors!)} width={bar} height={PAD.top + innerH - y(item.visitors!)} rx={Math.min(4, bar / 2)} fill={hover === i ? '#2c3e94' : '#4156b8'} />
              )}
              {i % every === 0 && <text x={center(i)} y={HEIGHT - 8} textAnchor="middle" fontSize="11" fill="#68748a">{label(item)}</text>}
              <rect x={PAD.left + slot * i} y={PAD.top} width={slot} height={innerH} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
            </g>
          ))}
          {previous.length > 1 && <polyline points={previous.join(' ')} fill="none" stroke="#8a93a8" strokeWidth="2" strokeDasharray="5 5" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />}
        </svg>
      )}
      {point && (
        <div className="pointer-events-none absolute top-0 z-10 w-44 rounded-xl border border-[#e9edf3] bg-white p-3 text-xs shadow-lg" style={{ left: Math.min(Math.max(center(hover!) - 88, 0), Math.max(0, width - 176)) }}>
          <p className="font-bold text-[#0b1736]">{label(point)}</p>
          {[['Visitantes', point.visitors], ['Páginas vistas', point.pages], ['Período anterior', point.previous]].map(([name, value]) => value !== null && (
            <p key={name} className="mt-1 flex justify-between gap-2 text-[#5b6478]">{name}<strong className="tabular-nums text-[#0b1736]">{fmtInt(value as number)}</strong></p>
          ))}
        </div>
      )}
    </div>
  );
};

/* ---------- O que está acontecendo no site ---------- */

const FEED_ICON: Record<FeedEvent['kind'], string> = { page: 'visibility', cart: 'shopping_bag', order: 'paid' };
const feedText = (event: FeedEvent) => {
  if (event.kind === 'order') return 'Fez um pedido';
  if (event.kind === 'cart') return `Colocou na sacola: ${event.product ?? 'produto'}`;
  return event.product ? `Viu ${event.product}` : event.path === '/produto' ? 'Viu um produto' : `Abriu ${pageLabel(event.path)}`;
};

export const ActivityFeed: React.FC<{ feed: FeedEvent[] }> = ({ feed }) => (feed.length === 0 ? <Empty text="Nenhuma movimentação neste período." /> : (
  <ul className="max-h-[300px] divide-y divide-[#f0f2f6] overflow-y-auto pr-1">
    {feed.map((event) => (
      <li key={event.id} className="flex items-start gap-3 py-2.5">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${event.kind === 'page' ? 'bg-[#f1f3f8] text-[#5b6478]' : 'bg-[#C4D600] text-[#051647]'}`}>
          <span className="material-symbols-outlined text-[17px]">{FEED_ICON[event.kind]}</span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-words text-[13px] font-semibold leading-snug text-[#0b1736]">{feedText(event)}</p>
          <p className="mt-0.5 text-[11px] text-[#68748a]">{event.source}, {DEVICE_LABEL[event.device]?.toLowerCase()}, {ago(event.at)}</p>
        </div>
      </li>
    ))}
  </ul>
));

/* ---------- Caminho até a compra, origens, aparelhos e páginas ---------- */

export const FunnelPanel: React.FC<{ funnel: Insights['funnel'] }> = ({ funnel }) => {
  const steps = [
    { label: 'Entraram no site', value: funnel.visits },
    { label: 'Abriram um produto', value: funnel.product },
    { label: 'Usaram a sacola', value: funnel.cart },
    { label: 'Foram para a finalização', value: funnel.checkout },
    { label: 'Fizeram o pedido', value: funnel.ordered },
  ];
  return (
    <Panel title="Caminho até a compra" subtitle="Quantas visitas chegaram a cada etapa." icon="filter_list">
      {funnel.visits === 0 ? <Empty text="Nenhuma visita medida neste período." /> : (
        <ul className="space-y-3.5">
          {steps.map((step) => (
            <BarRow key={step.label} label={step.label} share={ratio(step.value, funnel.visits)} value={<><strong className="text-[#0b1736]">{fmtInt(step.value)}</strong> ({fmtPct(ratio(step.value, funnel.visits))})</>} />
          ))}
        </ul>
      )}
    </Panel>
  );
};

export const SourcesPanel: React.FC<{ sources: Insights['sources']; devices: Insights['devices']; visits: number }> = ({ sources, devices, visits }) => (
  <Panel title="De onde vieram" subtitle="Direto é quem digitou o endereço ou abriu um link sem identificação." icon="travel_explore">
    {sources.length === 0 ? <Empty text="Nenhuma visita medida neste período." /> : (
      <>
        <ul className="space-y-3">
          {sources.map((row) => (
            <BarRow
              key={row.source}
              label={row.source}
              share={ratio(row.visits, visits)}
              value={<><strong className="text-[#0b1736]">{fmtInt(row.visits)}</strong> {row.visits === 1 ? 'visita' : 'visitas'}{row.carts > 0 && `, ${fmtInt(row.carts)} com sacola`}{row.orders > 0 && `, ${fmtInt(row.orders)} com pedido`}</>}
            />
          ))}
        </ul>
        <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-[#f0f2f6] pt-3 text-xs text-[#5b6478]">
          {devices.map((row) => (
            <span key={row.device}>{DEVICE_LABEL[row.device]}: <strong className="tabular-nums text-[#0b1736]">{fmtPct(ratio(row.visits, visits))}</strong></span>
          ))}
        </p>
      </>
    )}
  </Panel>
);

export const PagesPanel: React.FC<{ pages: Insights['pages'] }> = ({ pages }) => (
  <Panel title="Páginas mais acessadas" subtitle="Sem contar as páginas de produto, que estão na tabela de produtos." icon="web">
    {pages.length === 0 ? <Empty text="Nenhuma página medida neste período." /> : (
      <ul className="space-y-3">
        {pages.map((row) => (
          <BarRow key={row.path} label={pageLabel(row.path)} share={ratio(row.views, pages[0].views)} value={<><strong className="text-[#0b1736]">{fmtInt(row.views)}</strong> {row.views === 1 ? 'acesso' : 'acessos'}</>} />
        ))}
      </ul>
    )}
  </Panel>
);
