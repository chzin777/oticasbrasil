import React, { useMemo, useState } from 'react';
import { CustomSelect } from '../../../components/CustomSelect';
import { fmtBRL, inputCls, Pagination } from '../ui';
import { Empty, fmtInt, fmtPct, Panel, ProductRow, ProductThumb, ratio } from './shared';

/* Desempenho dos produtos: rankings e tabela completa, ordenável por qualquer coluna */

/* Com pouco movimento a taxa engana (1 clique em 1 exibição = 100%): fora dos rankings de taxa */
const MIN_IMPRESSIONS = 20;
const MIN_VISITORS = 5;

const ctrOf = (row: ProductRow) => ratio(row.clicks, row.impressions);
const conversionOf = (row: ProductRow) => ratio(row.orders, row.visitors);

const Ranking: React.FC<{ title: string; subtitle: string; icon: string; rows: ProductRow[]; value: (row: ProductRow) => string; detail: (row: ProductRow) => string; empty: string }> = ({ title, subtitle, icon, rows, value, detail, empty }) => (
  <Panel title={title} subtitle={subtitle} icon={icon}>
    {rows.length === 0 ? <Empty text={empty} /> : (
      <ol className="space-y-3">
        {rows.map((row, index) => (
          <li key={row.id} className="flex items-center gap-3">
            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${index === 0 ? 'bg-[#C4D600] text-[#051647]' : 'bg-[#f1f3f8] text-[#5b6478]'}`}>{index + 1}</span>
            <ProductThumb image={row.image} />
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-[#0b1736]">{row.name}</p>
              <p className="text-[11px] text-[#68748a]">{detail(row)}</p>
            </div>
            <strong className="shrink-0 text-sm tabular-nums text-[#0b1736]">{value(row)}</strong>
          </li>
        ))}
      </ol>
    )}
  </Panel>
);

const top = (rows: ProductRow[], score: (row: ProductRow) => number, keep: (row: ProductRow) => boolean = () => true) => rows
  .filter((row) => keep(row) && score(row) > 0)
  .sort((a, b) => score(b) - score(a) || b.visitors - a.visitors)
  .slice(0, 5);

const COLUMNS = [
  { key: 'impressions', label: 'Exibições', title: 'Vezes que o card apareceu na tela', score: (row: ProductRow) => row.impressions, show: (row: ProductRow) => fmtInt(row.impressions) },
  { key: 'clicks', label: 'Cliques', title: 'Cliques no card que abriram o produto', score: (row: ProductRow) => row.clicks, show: (row: ProductRow) => fmtInt(row.clicks) },
  { key: 'ctr', label: 'Taxa de cliques', title: 'Cliques divididos pelas exibições', score: ctrOf, show: (row: ProductRow) => (row.impressions ? fmtPct(ctrOf(row)) : '-') },
  { key: 'visitors', label: 'Visitantes', title: 'Pessoas diferentes na página do produto', score: (row: ProductRow) => row.visitors, show: (row: ProductRow) => fmtInt(row.visitors) },
  { key: 'carts', label: 'Sacola', title: 'Vezes que foi colocado na sacola', score: (row: ProductRow) => row.carts, show: (row: ProductRow) => fmtInt(row.carts) },
  { key: 'orders', label: 'Pedidos', title: 'Pedidos pagos com o produto', score: (row: ProductRow) => row.orders, show: (row: ProductRow) => fmtInt(row.orders) },
  { key: 'units', label: 'Unidades', title: 'Unidades vendidas', score: (row: ProductRow) => row.units, show: (row: ProductRow) => fmtInt(row.units) },
  { key: 'revenue', label: 'Vendido', title: 'Valor vendido do produto', score: (row: ProductRow) => row.revenue, show: (row: ProductRow) => (row.revenue ? fmtBRL(row.revenue) : '-') },
  { key: 'conversion', label: 'Conversão', title: 'Pedidos pagos divididos pelos visitantes', score: conversionOf, show: (row: ProductRow) => (row.visitors ? fmtPct(conversionOf(row)) : '-') },
] as const;
type SortKey = (typeof COLUMNS)[number]['key'];

const VIEWS = [
  { value: 'all', label: 'Todos os produtos' },
  { value: 'unsold', label: 'Vistos e sem venda' },
  { value: 'abandoned', label: 'Na sacola e sem venda' },
  { value: 'ignored', label: 'Exibidos e pouco clicados' },
  { value: 'sold', label: 'Com venda' },
] as const;
type View = (typeof VIEWS)[number]['value'];

const matchesView = (row: ProductRow, view: View) => {
  if (view === 'unsold') return row.visitors >= 3 && row.orders === 0;
  if (view === 'abandoned') return row.carts > 0 && row.orders === 0;
  if (view === 'ignored') return row.impressions >= MIN_IMPRESSIONS && ctrOf(row) < 1;
  return view === 'all' || row.orders > 0;
};
const plain = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const ProductPerformance: React.FC<{ products: ProductRow[] }> = ({ products }) => {
  const [view, setView] = useState<View>('all');
  const [brand, setBrand] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: 'visitors', asc: false });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const brands = useMemo(() => [...new Set(products.map((row) => row.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [products]);
  const rows = useMemo(() => {
    const term = plain(search.trim());
    const { score } = COLUMNS.find((column) => column.key === sort.key)!;
    return products
      .filter((row) => matchesView(row, view) && (!brand || row.brand === brand) && (!term || plain(`${row.name} ${row.brand} ${row.id}`).includes(term)))
      .sort((a, b) => (score(b) - score(a)) * (sort.asc ? -1 : 1) || b.visitors - a.visitors || a.name.localeCompare(b.name));
  }, [products, view, brand, search, sort]);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(rows.length / pageSize)));

  return (
    <>
      <div className="grid items-start gap-5 lg:grid-cols-2 2xl:grid-cols-4">
        <Ranking title="Mais clicados" subtitle="Cards que mais levaram ao produto." icon="touch_app" rows={top(products, (row) => row.clicks)} value={(row) => fmtInt(row.clicks)} detail={(row) => `${fmtInt(row.impressions)} exibições`} empty="Nenhum clique medido neste período." />
        <Ranking title="Maior taxa de cliques" subtitle={`Entre os exibidos ${MIN_IMPRESSIONS} vezes ou mais.`} icon="ads_click" rows={top(products, ctrOf, (row) => row.impressions >= MIN_IMPRESSIONS)} value={(row) => fmtPct(ctrOf(row))} detail={(row) => `${fmtInt(row.clicks)} cliques em ${fmtInt(row.impressions)} exibições`} empty="Ainda não há exibições suficientes neste período." />
        <Ranking title="Mais vendidos" subtitle="Unidades em pedidos pagos." icon="workspace_premium" rows={top(products, (row) => row.units)} value={(row) => `${fmtInt(row.units)} un.`} detail={(row) => fmtBRL(row.revenue)} empty="Nenhuma venda paga neste período." />
        <Ranking title="Mais convertidos" subtitle={`Entre os vistos por ${MIN_VISITORS} pessoas ou mais.`} icon="percent" rows={top(products, conversionOf, (row) => row.visitors >= MIN_VISITORS)} value={(row) => fmtPct(conversionOf(row))} detail={(row) => `${fmtInt(row.orders)} ${row.orders === 1 ? 'pedido' : 'pedidos'} de ${fmtInt(row.visitors)} visitantes`} empty="Nenhum produto com visitas e vendas suficientes neste período." />
      </div>

      <Panel title="Todos os números por produto" subtitle="Clique no nome de uma coluna para ordenar." icon="query_stats">
        <div className="mb-4 grid gap-2 sm:grid-cols-3">
          <input type="search" aria-label="Buscar produto" placeholder="Buscar por nome, marca ou código" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} className={inputCls} />
          <CustomSelect aria-label="Filtrar por situação" value={view} onChange={(value) => { setView(value); setPage(1); }} options={VIEWS.map((item) => ({ value: item.value, label: item.label }))} />
          <CustomSelect aria-label="Filtrar por marca" value={brand} onChange={(value) => { setBrand(value); setPage(1); }} options={[{ value: '', label: 'Todas as marcas' }, ...brands.map((name) => ({ value: name, label: name }))]} />
        </div>
        {rows.length === 0 ? <Empty text="Nenhum produto com esses filtros neste período." /> : (
          <>
            <div className="-mx-2 overflow-x-auto">
              <table className="w-full min-w-[1120px] text-sm">
                <thead>
                  <tr className="text-xs text-[#5b6478]">
                    <th scope="col" className="px-2 py-2 text-left font-semibold">Produto</th>
                    {COLUMNS.map((column) => (
                      <th key={column.key} scope="col" aria-sort={sort.key === column.key ? (sort.asc ? 'ascending' : 'descending') : 'none'} className="px-2 py-2 text-right font-semibold">
                        <button type="button" title={column.title} onClick={() => { setSort((current) => ({ key: column.key, asc: current.key === column.key && !current.asc })); setPage(1); }} className={`inline-flex cursor-pointer items-center gap-0.5 whitespace-nowrap hover:text-[#0b1736] ${sort.key === column.key ? 'font-bold text-[#0b1736]' : ''}`}>
                          {column.label}
                          <span className="material-symbols-outlined text-[14px]">{sort.key !== column.key ? 'unfold_more' : sort.asc ? 'arrow_upward' : 'arrow_downward'}</span>
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice((currentPage - 1) * pageSize, currentPage * pageSize).map((row) => (
                    <tr key={row.id} className="border-t border-[#f0f2f6]">
                      <td className="px-2 py-2.5">
                        <div className="flex items-center gap-3">
                          <ProductThumb image={row.image} />
                          <div className="w-[200px] 2xl:w-[260px]">
                            <a href={`/produto/${encodeURIComponent(row.id)}`} target="_blank" rel="noreferrer" className="line-clamp-2 font-semibold leading-snug text-[#0b1736] hover:underline">{row.name}</a>
                            <p className="text-[11px] text-[#68748a]">{row.id}{row.brand && `, ${row.brand}`}{!row.active && <span className="font-semibold text-amber-800">, inativo</span>}</p>
                          </div>
                        </div>
                      </td>
                      {COLUMNS.map((column) => (
                        <td key={column.key} className={`whitespace-nowrap px-2 py-2.5 text-right text-xs tabular-nums ${sort.key === column.key ? 'font-bold text-[#0b1736]' : 'text-[#4a5671]'}`}>{column.show(row)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={currentPage} pageSize={pageSize} total={rows.length} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
          </>
        )}
      </Panel>
    </>
  );
};
