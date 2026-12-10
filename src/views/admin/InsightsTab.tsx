import React, { useCallback, useEffect, useState } from 'react';
import { useToast } from '../../components/ToastContext';
import { adminRequest, errorMessage } from '../../lib/adminApi';

/* Relatórios do catálogo: produtos vistos e pouco vendidos, buscas da loja e o feed do Google Shopping */

interface FunnelRow { id: string; name: string; image: string | null; price: number; active: boolean; visitors: number; orders: number; units: number; conversion: number }
interface SearchRow { query: string; total: number; results?: number; last_at: string }
interface Insights {
  period: number;
  funnel: FunnelRow[];
  searches: SearchRow[];
  misses: SearchRow[];
  totals: { searches: number; empty: number };
  feedPath: string;
}

const PERIODS = [{ id: '7d', label: '7 dias' }, { id: '30d', label: '30 dias' }, { id: '90d', label: '90 dias' }];
const fmtBRL = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtInt = (value: number) => value.toLocaleString('pt-BR');
const ago = (iso: string) => {
  const diff = Date.now() - new Date(iso).getTime();
  const hours = Math.floor(diff / 3600_000);
  if (hours < 1) return 'agora há pouco';
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'ontem' : `há ${days} dias`;
};

const Panel: React.FC<{ title: string; subtitle: string; icon: string; action?: React.ReactNode; children: React.ReactNode; className?: string }> = ({ title, subtitle, icon, action, children, className = '' }) => (
  <section className={`min-w-0 rounded-2xl border border-[#e9edf3] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:p-6 ${className}`}>
    <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#eef1fc] text-[#4156b8]">
          <span className="material-symbols-outlined text-[19px]">{icon}</span>
        </span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-bold text-[#0b1736]">{title}</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-[#8a93a8]">{subtitle}</p>
        </div>
      </div>
      {action}
    </header>
    {children}
  </section>
);

const Empty: React.FC<{ text: string }> = ({ text }) => (
  <div className="flex flex-col items-center rounded-xl border border-dashed border-[#d5d9e2] px-4 py-10 text-center">
    <span className="material-symbols-outlined text-[28px] text-[#c3c9d6]">insights</span>
    <p className="mt-2 max-w-xs text-sm text-[#8a93a8]">{text}</p>
  </div>
);

const Kpi: React.FC<{ label: string; value: string; hint: string; icon: string; tone?: 'warn' }> = ({ label, value, hint, icon, tone }) => (
  <div className="rounded-2xl border border-[#e9edf3] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
    <div className="flex items-center justify-between">
      <span className="text-xs font-semibold text-[#737d91]">{label}</span>
      <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${tone === 'warn' ? 'bg-amber-50 text-amber-700' : 'bg-[#eef1fc] text-[#4156b8]'}`}>
        <span className="material-symbols-outlined text-[18px]">{icon}</span>
      </span>
    </div>
    <p className="mt-2 text-2xl font-black tracking-tight text-[#0b1736] tabular-nums">{value}</p>
    <p className="mt-0.5 text-[11px] text-[#8a93a8]">{hint}</p>
  </div>
);

export const InsightsTab: React.FC = () => {
  const toast = useToast();
  const [period, setPeriod] = useState('30d');
  const [data, setData] = useState<Insights | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await adminRequest<Insights>(`/api/admin/reports/insights?period=${period}`));
    } catch (error) {
      toast.error('Não foi possível carregar os relatórios', errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [period, toast]);

  useEffect(() => { void load(); }, [load]);

  const feedUrl = typeof window !== 'undefined' && data ? `${window.location.origin}${data.feedPath}` : '';
  const lowConversion = data?.funnel.filter((row) => row.orders === 0).length ?? 0;
  const emptyRate = data && data.totals.searches > 0 ? Math.round((data.totals.empty / data.totals.searches) * 100) : 0;
  const maxVisitors = Math.max(1, ...(data?.funnel.map((row) => row.visitors) ?? [1]));
  const maxSearch = Math.max(1, ...(data?.searches.map((row) => row.total) ?? [1]));

  return (
    <div className="flex w-full flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[#142344]">Relatórios</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#7b8495]">O que os clientes olham e não compram, o que buscam e não encontram, e o catálogo no Google Shopping.</p>
        </div>
        <div className="inline-flex rounded-xl border border-[#e1e6f0] bg-white p-1 shadow-sm">
          {PERIODS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPeriod(item.id)}
              className={`whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${period === item.id ? 'bg-[#0b1736] text-white' : 'text-[#5b6478] hover:text-[#0b1736]'}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {loading && !data ? (
        <div className="rounded-2xl border border-[#e9edf3] bg-white p-10 text-center text-sm text-[#7b8495]">
          <span className="material-symbols-outlined mb-2 block animate-spin text-3xl text-[#4156b8]">progress_activity</span>
          Carregando relatórios...
        </div>
      ) : data && (
        <div className={`flex flex-col gap-5 transition-opacity ${loading ? 'opacity-60' : ''}`}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Produtos com visitas" value={fmtInt(data.funnel.length)} hint="com 3 ou mais visitantes no período" icon="visibility" />
            <Kpi label="Vistos e sem venda" value={fmtInt(lowConversion)} hint="revise foto, preço ou descrição" icon="trending_down" tone={lowConversion ? 'warn' : undefined} />
            <Kpi label="Buscas na loja" value={fmtInt(data.totals.searches)} hint="termos digitados na lupa" icon="search" />
            <Kpi label="Buscas sem resultado" value={`${emptyRate}%`} hint={`${fmtInt(data.totals.empty)} buscas não acharam nada`} icon="search_off" tone={emptyRate >= 20 ? 'warn' : undefined} />
          </div>

          <Panel title="Muito vistos, pouco vendidos" subtitle="Visitantes diferentes na página do produto x pedidos pagos no período. Começa pelos que mais precisam de atenção." icon="query_stats">
            {data.funnel.length === 0 ? <Empty text="Ainda não há visitas suficientes neste período para comparar." /> : (
              <div className="-mx-2 overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wider text-[#8a93a8]">
                      <th className="px-2 py-2 font-bold">Produto</th>
                      <th className="px-2 py-2 font-bold">Visitantes</th>
                      <th className="px-2 py-2 text-right font-bold">Pedidos</th>
                      <th className="px-2 py-2 text-right font-bold">Conversão</th>
                      <th className="px-2 py-2 text-right font-bold">Preço</th>
                      <th className="w-10 px-2 py-2"><span className="sr-only">Ações</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.funnel.map((row) => (
                      <tr key={row.id} className="border-t border-[#f0f2f6]">
                        <td className="px-2 py-2.5">
                          <div className="flex items-center gap-3">
                            <span className="flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#eef0f4] bg-white">
                              {row.image ? <img src={row.image} alt="" loading="lazy" className="max-h-full max-w-full object-contain p-0.5" /> : <span className="material-symbols-outlined text-[18px] text-[#c3c9d6]">hide_image</span>}
                            </span>
                            <div className="min-w-0">
                              <p className="max-w-[300px] truncate font-semibold text-[#0b1736]">{row.name}</p>
                              <p className="text-[11px] text-[#8a93a8]">{row.id}{!row.active && <span className="ml-1.5 font-semibold text-amber-700">· inativo</span>}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="h-1.5 w-24 overflow-hidden rounded-full bg-[#eef1f6]"><span className="block h-full rounded-full bg-[#4156b8]" style={{ width: `${(row.visitors / maxVisitors) * 100}%` }} /></span>
                            <span className="text-xs font-bold tabular-nums text-[#0b1736]">{fmtInt(row.visitors)}</span>
                          </div>
                        </td>
                        <td className="px-2 py-2.5 text-right text-xs font-semibold tabular-nums text-[#0b1736]">{fmtInt(row.orders)}</td>
                        <td className="px-2 py-2.5 text-right">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${row.orders === 0 ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'}`}>
                            {row.conversion.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%
                          </span>
                        </td>
                        <td className="px-2 py-2.5 text-right text-xs tabular-nums text-[#4a5671]">{row.price ? fmtBRL(row.price) : '—'}</td>
                        <td className="px-2 py-2.5 text-right">
                          <a href={`/produto/${encodeURIComponent(row.id)}`} target="_blank" rel="noreferrer" title="Ver a página do produto na loja" className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8a93a8] transition hover:bg-[#eef1fc] hover:text-[#4156b8]">
                            <span className="material-symbols-outlined text-[18px]">open_in_new</span>
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <div className="grid items-start gap-5 xl:grid-cols-2">
            <Panel title="Buscaram e não encontraram" subtitle="Termos que não trouxeram nenhum produto. Pode ser produto a cadastrar, ativar ou um nome diferente." icon="search_off">
              {data.misses.length === 0 ? <Empty text="Nenhuma busca sem resultado neste período." /> : (
                <ul className="divide-y divide-[#f0f2f6]">
                  {data.misses.map((row) => (
                    <li key={row.query} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="min-w-0 truncate text-sm font-semibold text-[#0b1736]">&ldquo;{row.query}&rdquo;</span>
                      <span className="flex shrink-0 items-center gap-3 text-xs text-[#8a93a8]">
                        {ago(row.last_at)}
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 font-bold tabular-nums text-amber-800">{fmtInt(row.total)}×</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Mais buscados" subtitle="O que os clientes mais digitam na lupa da loja." icon="trending_up">
              {data.searches.length === 0 ? <Empty text="Ainda não há buscas registradas neste período." /> : (
                <ul className="space-y-2.5">
                  {data.searches.map((row) => (
                    <li key={row.query}>
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate font-semibold text-[#0b1736]">{row.query}</span>
                        <span className="shrink-0 text-xs tabular-nums text-[#8a93a8]">
                          {fmtInt(row.total)} {row.total === 1 ? 'busca' : 'buscas'} · {row.results ? `${fmtInt(row.results)} resultados` : <span className="font-semibold text-amber-700">sem resultado</span>}
                        </span>
                      </div>
                      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[#eef1f6]"><span className={`block h-full rounded-full ${row.results ? 'bg-[#4156b8]' : 'bg-amber-500'}`} style={{ width: `${(row.total / maxSearch) * 100}%` }} /></span>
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
