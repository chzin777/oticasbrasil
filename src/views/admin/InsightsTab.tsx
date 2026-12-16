import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '../../components/ToastContext';
import { adminRequest, errorMessage } from '../../lib/adminApi';
import { inputCls } from './ui';
import { ProductPerformance } from './insights/ProductPerformance';
import { ago, BarRow, Empty, fmtInt, fmtPct, Insights, Panel, ratio, shortDay } from './insights/shared';
import { ActivityFeed, FunnelPanel, PagesPanel, SourcesPanel, TrafficChart, TrafficKpis } from './insights/TrafficPanels';

/* Relatórios: acessos do site ao vivo, cliques e conversão dos produtos, buscas e o feed do Google Shopping */

const PERIODS = [
  { id: 'today', label: 'Hoje (ao vivo)' },
  { id: 'week', label: 'Esta semana' },
  { id: 'month', label: 'Este mês' },
  { id: '30d', label: '30 dias' },
  { id: 'custom', label: 'Personalizado' },
];
const LIVE_REFRESH = 15_000;
const REFRESH = 60_000;
const brazilToday = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

export const InsightsTab: React.FC = () => {
  const toast = useToast();
  const [period, setPeriod] = useState('today');
  const [custom, setCustom] = useState(() => ({ from: brazilToday(), to: brazilToday() }));
  const [data, setData] = useState<Insights | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState('');
  /* Resposta de um período que já foi trocado é descartada */
  const request = useRef(0);

  const query = period === 'custom' ? `period=custom&from=${custom.from}&to=${custom.to}` : `period=${period}`;
  const load = useCallback(async (silent = false) => {
    const current = ++request.current;
    if (!silent) setLoading(true);
    try {
      const result = await adminRequest<Insights>(`/api/admin/reports/insights?${query}`);
      if (current !== request.current) return;
      setData(result);
      setFailed('');
    } catch (error) {
      if (current === request.current) setFailed(errorMessage(error));
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void load(true); }, period === 'today' ? LIVE_REFRESH : REFRESH);
    return () => clearInterval(timer);
  }, [load, period]);

  const feedUrl = typeof window !== 'undefined' && data ? `${window.location.origin}${data.feedPath}` : '';
  const maxSearch = Math.max(1, ...(data?.searches.map((row) => row.total) ?? []));

  return (
    <div className="flex w-full flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-black tracking-tight text-[#142344]">Relatórios</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#68748a]">Quem está no site, de onde vem, no que clica e o que compra.</p>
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
              <input type="date" aria-label="Data final" min={custom.from} max={brazilToday()} value={custom.to} onChange={(event) => event.target.value && setCustom({ ...custom, to: event.target.value })} className={inputCls} />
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

      {!data ? loading && (
        <div className="rounded-2xl border border-[#e9edf3] bg-white p-10 text-center text-sm text-[#68748a]">
          <span className="material-symbols-outlined mb-2 block animate-spin text-3xl text-[#4156b8]">progress_activity</span>
          Carregando relatórios...
        </div>
      ) : (
        <div className={`flex flex-col gap-5 transition-opacity ${loading ? 'opacity-60' : ''}`}>
          {(data.partial || !data.since) && (
            <p className="rounded-xl border border-[#d9dff3] bg-[#f5f7fd] px-4 py-3 text-xs leading-relaxed text-[#34415a]">
              {data.since
                ? <>Visitas, cliques e origem são medidos desde <strong>{new Date(data.since).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</strong>. Antes disso só há vendas, buscas e os visitantes de cada produto.</>
                : 'A medição de visitas começou agora. Os primeiros números aparecem assim que alguém abrir a loja.'}
            </p>
          )}

          <TrafficKpis data={data} />

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Panel
              title={data.hourly ? 'Visitantes por hora' : 'Visitantes por dia'}
              subtitle={data.from === data.to ? `Dia ${shortDay(data.from)}` : `De ${shortDay(data.from)} a ${shortDay(data.to)}`}
              icon="schedule"
              action={data.previous && (
                <span className="flex items-center gap-4 text-xs text-[#5b6478]">
                  <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#4156b8]" />Visitantes</span>
                  <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-[#8a93a8]" />Período anterior</span>
                </span>
              )}
            >
              <TrafficChart series={data.series} hourly={data.hourly} />
            </Panel>
            <Panel title="Movimento no site" subtitle="As 30 ações mais recentes do período." icon="bolt">
              <ActivityFeed feed={data.feed} />
            </Panel>
          </div>

          <ProductPerformance products={data.products} />

          <div className="grid items-start gap-5 lg:grid-cols-2 2xl:grid-cols-3">
            <FunnelPanel funnel={data.funnel} />
            <SourcesPanel sources={data.sources} devices={data.devices} visits={data.totals.visits} />
            <PagesPanel pages={data.pages} />
          </div>

          <div className="grid items-start gap-5 xl:grid-cols-2">
            <Panel title="Mais buscados" subtitle={`${fmtInt(data.searchTotals.searches)} buscas na lupa da loja no período.`} icon="search">
              {data.searches.length === 0 ? <Empty text="Nenhuma busca neste período." /> : (
                <ul className="space-y-2.5">
                  {data.searches.map((row) => (
                    <BarRow key={row.query} label={row.query} share={(row.total / maxSearch) * 100} warn={!row.results} value={`${fmtInt(row.total)} ${row.total === 1 ? 'busca' : 'buscas'}, ${row.results ? `${fmtInt(row.results)} resultados` : 'sem resultado'}`} />
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="Buscaram e não encontraram" subtitle={`${fmtPct(ratio(data.searchTotals.empty, data.searchTotals.searches))} das buscas. Pode ser produto a cadastrar, ativar ou um nome diferente.`} icon="search_off">
              {data.misses.length === 0 ? <Empty text="Nenhuma busca sem resultado neste período." /> : (
                <ul className="divide-y divide-[#f0f2f6]">
                  {data.misses.map((row) => (
                    <li key={row.query} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="min-w-0 truncate text-sm font-semibold text-[#0b1736]">{row.query}</span>
                      <span className="flex shrink-0 items-center gap-3 text-xs text-[#68748a]">
                        {ago(row.last_at)}
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 font-bold tabular-nums text-amber-900">{fmtInt(row.total)}×</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          <Panel title="Google Shopping" subtitle="Lista dos produtos ativos com foto, preço (já com oferta relâmpago) e estoque, atualizada sozinha." icon="storefront">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <code className="min-w-0 flex-1 truncate rounded-xl border border-[#e1e6f0] bg-[#fafbfd] px-4 py-2.5 text-xs text-[#24324b]">{feedUrl}</code>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void navigator.clipboard.writeText(feedUrl).then(() => toast.success('Link copiado', 'Cole no Merchant Center.')).catch(() => toast.error('Não foi possível copiar', feedUrl))}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#061748] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#0a2060] cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">content_copy</span>
                  Copiar link
                </button>
                <a href={feedUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe4ec] px-4 py-2.5 text-xs font-bold text-[#24324b] transition hover:border-[#4156b8] cursor-pointer">
                  <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                  Abrir
                </a>
              </div>
            </div>
            <ol className="mt-4 grid gap-3 text-xs text-[#4a5671] sm:grid-cols-3">
              {[
                `Entre no Google Merchant Center com a conta da loja e confirme o site ${typeof window !== 'undefined' ? window.location.host : ''}.`,
                'Em Produtos › Fontes de dados, adicione uma fonte do tipo "Busca programada" com este link, uma vez por dia.',
                'Configure o frete em Envio e devoluções. Produto sem foto real ou inativo não entra na lista.',
              ].map((text, index) => (
                <li key={index} className="flex gap-2.5 rounded-xl bg-[#f6f7fb] p-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#4156b8] text-[10px] font-bold text-white">{index + 1}</span>
                  {text}
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      )}
    </div>
  );
};
