import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CustomSelect } from '../../components/CustomSelect';
import { adminRequest, errorMessage } from '../../lib/adminApi';
import { Empty, fmtInt, Panel, ProductThumb } from './insights/shared';
import { fmtBRL, inputCls, Pagination } from './ui';

/* Preços da internet: onde estamos caros ou baratos em relação ao mesmo modelo em outras lojas (pesquisa semanal) */

interface Offer { loja: string; titulo: string; preco: number; url: string }
interface Row {
  id: string; name: string; brand: string; color: string; image: string | null; price: number;
  checkedAt: string | null;
  /** Só o mesmo modelo, do mais barato para o mais caro */
  offers: Offer[];
  /** Preço do meio entre as ofertas; null = nenhuma oferta igual */
  typical: number | null;
  /** Nosso preço em relação ao típico, em % (positivo = mais caro) */
  difference: number | null;
}

/* Diferença até 10% conta como preço de mercado */
const MARGIN = 10;
type Status = 'expensive' | 'fair' | 'cheap' | 'unknown' | 'pending';
const statusOf = (row: Row): Status => {
  if (!row.checkedAt) return 'pending';
  if (row.difference === null) return 'unknown';
  return row.difference > MARGIN ? 'expensive' : row.difference < -MARGIN ? 'cheap' : 'fair';
};
const STATUS: Record<Status, { label: string; icon: string; tone: string }> = {
  expensive: { label: 'Mais caros', icon: 'trending_up', tone: 'bg-red-50 text-red-800' },
  cheap: { label: 'Mais baratos', icon: 'trending_down', tone: 'bg-emerald-50 text-emerald-800' },
  fair: { label: 'Na média', icon: 'check_circle', tone: 'bg-[#eef1fc] text-[#34469a]' },
  unknown: { label: 'Sem oferta igual', icon: 'search_off', tone: 'bg-[#f1f3f7] text-[#47536a]' },
  pending: { label: 'Aguardando pesquisa', icon: 'schedule', tone: 'bg-[#f1f3f7] text-[#47536a]' },
};
const ORDER: Status[] = ['expensive', 'cheap', 'fair', 'unknown', 'pending'];
const plain = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const day = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const percent = (value: number) => `${Math.abs(value).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%`;

export const MarketPricesTab: React.FC = () => {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState('');
  const [status, setStatus] = useState<Status | ''>('');
  const [brand, setBrand] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const load = useCallback(async () => {
    try {
      setRows((await adminRequest<{ products: Row[] }>('/api/admin/market-prices')).products);
      setFailed('');
    } catch (error) {
      setFailed(errorMessage(error));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const counts = useMemo(() => {
    const result: Record<Status, number> = { expensive: 0, cheap: 0, fair: 0, unknown: 0, pending: 0 };
    rows?.forEach((row) => { result[statusOf(row)] += 1; });
    return result;
  }, [rows]);
  const brands = useMemo(() => [...new Set((rows ?? []).map((row) => row.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [rows]);
  const visible = useMemo(() => {
    const term = plain(search.trim());
    return (rows ?? [])
      .filter((row) => (!status || statusOf(row) === status) && (!brand || row.brand === brand) && (!term || plain(`${row.name} ${row.brand} ${row.id}`).includes(term)))
      // Maior distância do mercado primeiro; sem comparação no fim
      .sort((a, b) => ORDER.indexOf(statusOf(a)) - ORDER.indexOf(statusOf(b)) || Math.abs(b.difference ?? 0) - Math.abs(a.difference ?? 0) || a.name.localeCompare(b.name, 'pt-BR'));
  }, [rows, status, brand, search]);
  const current = Math.min(page, Math.max(1, Math.ceil(visible.length / pageSize)));

  return (
    <div className="flex w-full flex-col gap-5">
      <header>
        <h1 className="text-2xl font-black tracking-tight text-[#142344]">Preços da internet</h1>
        <p className="mt-1 max-w-2xl text-sm text-[#68748a]">Nosso preço comparado com o mesmo modelo em outras lojas online. Cada modelo com estoque é pesquisado de novo toda semana.</p>
      </header>

      {failed && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span>Não foi possível carregar os preços. {failed}</span>
          <button type="button" onClick={() => void load()} className="cursor-pointer font-bold underline">Tentar de novo</button>
        </div>
      )}

      {!rows ? !failed && <Empty text="Carregando preços..." /> : (
        <>
          <div role="group" aria-label="Situação do preço" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {ORDER.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={status === id}
                onClick={() => { setStatus(status === id ? '' : id); setPage(1); }}
                className={`flex cursor-pointer items-center gap-3 rounded-2xl border bg-white p-4 text-left transition ${status === id ? 'border-[#4156b8] ring-1 ring-[#4156b8]' : 'border-[#e9edf3] hover:border-[#c5cde0]'}`}
              >
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${STATUS[id].tone}`}>
                  <span className="material-symbols-outlined text-[19px]">{STATUS[id].icon}</span>
                </span>
                <span className="min-w-0">
                  <span className="block text-xl font-black tabular-nums text-[#0b1736]">{fmtInt(counts[id])}</span>
                  <span className="block text-xs text-[#5b6478]">{STATUS[id].label}</span>
                </span>
              </button>
            ))}
          </div>

          <Panel title="Produto por produto" subtitle={`Comparado com o preço do meio entre as ofertas iguais. Até ${MARGIN}% de diferença conta como na média.`} icon="travel_explore">
            <div className="mb-4 grid gap-2 sm:grid-cols-2">
              <input type="search" aria-label="Buscar produto" placeholder="Buscar por nome, marca ou código" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} className={inputCls} />
              <CustomSelect aria-label="Filtrar por marca" value={brand} onChange={(value) => { setBrand(value); setPage(1); }} options={[{ value: '', label: 'Todas as marcas' }, ...brands.map((name) => ({ value: name, label: name }))]} />
            </div>
            {visible.length === 0 ? <Empty text="Nenhum produto com esses filtros." /> : (
              <>
                <ul>
                  {visible.slice((current - 1) * pageSize, current * pageSize).map((row) => {
                    const state = statusOf(row);
                    const expanded = open === row.id;
                    return (
                      <li key={row.id} className="border-t border-[#f0f2f6] py-3 first:border-t-0">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                          <ProductThumb image={row.image} />
                          <div className="min-w-[180px] flex-1">
                            <a href={`/produto/${encodeURIComponent(row.id)}`} target="_blank" rel="noreferrer" className="line-clamp-2 text-sm font-semibold leading-snug text-[#0b1736] hover:underline">{row.name}</a>
                            <p className="text-[11px] text-[#68748a]">{[row.id, row.brand, row.color].filter((item) => item && item !== 'Padrão').join(', ')}</p>
                          </div>
                          <dl className="flex gap-5 text-right text-xs">
                            <div><dt className="text-[#68748a]">Nosso preço</dt><dd className="text-sm font-bold tabular-nums text-[#0b1736]">{fmtBRL(row.price)}</dd></div>
                            <div><dt className="text-[#68748a]">Na internet</dt><dd className="text-sm font-bold tabular-nums text-[#0b1736]">{row.typical === null ? '-' : fmtBRL(row.typical)}</dd></div>
                          </dl>
                          <span className={`w-[150px] rounded-lg px-2.5 py-1 text-center text-xs font-bold ${STATUS[state].tone}`}>
                            {row.difference === null || state === 'fair' ? STATUS[state].label : `${percent(row.difference)} mais ${row.difference > 0 ? 'caro' : 'barato'}`}
                          </span>
                          <button
                            type="button"
                            disabled={!row.offers.length}
                            aria-expanded={expanded}
                            onClick={() => setOpen(expanded ? '' : row.id)}
                            className="inline-flex w-[104px] cursor-pointer items-center justify-end gap-1 text-xs font-bold text-[#4156b8] disabled:cursor-default disabled:text-[#68748a]"
                          >
                            {row.offers.length} {row.offers.length === 1 ? 'oferta' : 'ofertas'}
                            {row.offers.length > 0 && <span className="material-symbols-outlined text-[18px]">{expanded ? 'expand_less' : 'expand_more'}</span>}
                          </button>
                        </div>
                        {expanded && (
                          <div className="mt-3 rounded-xl bg-[#f7f9fb] p-3 sm:ml-[72px]">
                            <ul className="space-y-2">
                              {row.offers.map((offer) => (
                                <li key={offer.url}>
                                  <a href={offer.url} target="_blank" rel="noopener noreferrer" className="flex items-baseline justify-between gap-3 text-xs text-[#34415a] hover:underline">
                                    <span className="min-w-0 truncate"><strong>{offer.loja}</strong>, {offer.titulo}</span>
                                    <span className="shrink-0 font-bold tabular-nums text-[#142344]">{fmtBRL(offer.preco)}</span>
                                  </a>
                                </li>
                              ))}
                            </ul>
                            <p className="mt-3 text-[11px] text-[#5b6478]">
                              Pesquisado em {day(row.checkedAt!)}. Qualquer cor do mesmo modelo.{row.offers.length === 1 && ' Com uma oferta só, confira o anúncio antes de mudar o preço.'}
                            </p>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <Pagination page={current} pageSize={pageSize} total={visible.length} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
              </>
            )}
          </Panel>
        </>
      )}
    </div>
  );
};
