import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '../../components/ToastContext';
import { adminRequest, errorMessage } from '../../lib/adminApi';
import { fmtBRL, ghostBtn, inputCls, Pagination } from './ui';

const CRM_CONTACTS_URL = 'https://crm.oticasbrasil.com.br/contatos';

interface ProductAlert {
  id: string;
  kind: 'price' | 'stock';
  name: string;
  email: string;
  phone: string;
  hasAccount: boolean;
  crmSearch: string;
  productId: string;
  productName: string;
  productImage: string;
  productActive: boolean;
  basePrice: number | null;
  currentPrice: number | null;
  notifiedPrice: number | null;
  createdAt: string;
  notifiedAt: string | null;
}

const KINDS = [
  { value: 'all', label: 'Todos' },
  { value: 'price', label: 'Baixar o preço' },
  { value: 'stock', label: 'Voltar ao estoque' },
] as const;

const STATUSES = [
  { value: 'all', label: 'Todos' },
  { value: 'waiting', label: 'Aguardando' },
  { value: 'notified', label: 'Avisados' },
] as const;

const dateTime = (value: string) => new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const plain = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const localPhone = (value: string) => value.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
const displayPhone = (value: string) => localPhone(value).replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');

const FilterGroup = <T extends string>({ label, options, value, onChange }: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-1 rounded-xl border border-[#dfe4ec] bg-white p-1">
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        aria-pressed={value === option.value}
        onClick={() => onChange(option.value)}
        className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition ${
          value === option.value ? 'bg-[#4156b8] text-white' : 'text-[#47536a] hover:bg-[#f5f6ff]'
        }`}
      >
        {option.label}
      </button>
    ))}
  </div>
);

/* Quem pediu "avise-me se baixar o preço" ou "avise-me quando chegar", com atalho para o contato no CRM */
export const ProductAlertsTab: React.FC = () => {
  const toast = useToast();
  const [alerts, setAlerts] = useState<ProductAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [kind, setKind] = useState<(typeof KINDS)[number]['value']>('all');
  const [status, setStatus] = useState<(typeof STATUSES)[number]['value']>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setAlerts((await adminRequest<{ alerts: ProductAlert[] }>('/api/admin/product-alerts')).alerts);
      setFailed(false);
    } catch (error) {
      setFailed(true);
      toast.error('Falha ao carregar os avisos', errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => setPage(1), [kind, status, search]);

  const filtered = useMemo(() => {
    const term = plain(search.trim());
    const digits = /^[\d\s()+-]+$/.test(term) ? localPhone(term) : '';
    return alerts.filter((alert) => (kind === 'all' || alert.kind === kind)
      && (status === 'all' || (status === 'notified') === Boolean(alert.notifiedAt))
      && (!term
        || plain(`${alert.name} ${alert.email} ${alert.productName}`).includes(term)
        || (digits !== '' && localPhone(alert.phone).includes(digits))));
  }, [alerts, kind, status, search]);

  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[#142344]">Avisos de produtos</h1>
          <p className="mt-1 text-sm text-[#7b8495]">
            Quem pediu para ser avisado quando o preço baixar ou o produto voltar ao estoque. Favoritar um produto com a conta aberta também pede o aviso de preço.
          </p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className={ghostBtn}>
          Atualizar
        </button>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          aria-label="Buscar avisos"
          placeholder="Buscar por cliente, contato ou produto"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className={`${inputCls} sm:!w-80`}
        />
        <FilterGroup label="Tipo de aviso" options={KINDS} value={kind} onChange={setKind} />
        <FilterGroup label="Situação" options={STATUSES} value={status} onChange={setStatus} />
      </div>

      {loading && alerts.length === 0 ? (
        <div className="rounded-2xl border border-[#e7ebf1] bg-white p-8 text-center text-sm text-[#7b8495]">Carregando avisos...</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#cfd6e2] bg-white p-10 text-center">
          <p className="font-bold text-[#142344]">
            {failed ? 'Não foi possível carregar os avisos' : alerts.length ? 'Nenhum aviso com esses filtros' : 'Ninguém pediu aviso ainda'}
          </p>
          <p className="mt-1 text-sm text-[#7b8495]">
            {failed ? 'Clique em Atualizar para tentar de novo.' : 'Os pedidos feitos nas páginas de produto aparecem aqui.'}
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-[#e7ebf1] bg-white p-4 shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#eceef0] text-xs text-[#7b8495]">
                  <th scope="col" className="px-3 py-2 font-semibold">Cliente</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Produto</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Quer saber quando</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Pediu em</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Situação</th>
                  <th scope="col" className="px-3 py-2"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {visible.map((alert) => (
                  <tr key={alert.id} className="border-b border-[#f1f3f7] align-top last:border-0">
                    <td className="max-w-60 px-3 py-3 text-xs text-[#69758a]">
                      <p className="break-words text-sm font-bold text-[#142344]">{alert.name || 'Nome não informado'}</p>
                      {alert.email && <p className="break-all">{alert.email}</p>}
                      {alert.phone && <p>{displayPhone(alert.phone)}</p>}
                      {!alert.hasAccount && <p className="text-[#929bad]">Sem cadastro na loja</p>}
                    </td>
                    <td className="max-w-72 px-3 py-3">
                      <div className="flex items-start gap-3">
                        {alert.productImage && (
                          <img src={alert.productImage} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-lg bg-[#f7f9fb] object-contain p-1" />
                        )}
                        <div className="min-w-0">
                          {alert.productActive ? (
                            <a href={`/produto/${encodeURIComponent(alert.productId)}`} target="_blank" rel="noreferrer" className="break-words font-semibold text-[#142344] hover:underline">
                              {alert.productName}
                            </a>
                          ) : (
                            <>
                              <p className="break-words font-semibold text-[#142344]">{alert.productName}</p>
                              <p className="text-xs text-[#929bad]">Fora do site</p>
                            </>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-[#69758a]">
                      <p className="text-sm font-semibold text-[#34415a]">{alert.kind === 'price' ? 'Baixar o preço' : 'Voltar ao estoque'}</p>
                      {alert.basePrice !== null && <p>Ao pedir: {fmtBRL(alert.basePrice)}</p>}
                      {alert.currentPrice !== null && <p>Hoje: {fmtBRL(alert.currentPrice)}</p>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs text-[#34415a]">{dateTime(alert.createdAt)}</td>
                    <td className="px-3 py-3 text-xs">
                      {alert.notifiedAt ? (
                        <>
                          <p className="font-bold text-emerald-700">Avisado</p>
                          <p className="whitespace-nowrap text-[#69758a]">{dateTime(alert.notifiedAt)}</p>
                          {alert.notifiedPrice !== null && <p className="text-[#69758a]">Por {fmtBRL(alert.notifiedPrice)}</p>}
                        </>
                      ) : (
                        <p className="font-bold text-[#4156b8]">Aguardando</p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <a
                        href={`${CRM_CONTACTS_URL}?busca=${encodeURIComponent(alert.crmSearch)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex whitespace-nowrap rounded-lg border border-[#dfe4ec] px-3 py-1.5 text-xs font-bold text-[#4156b8] transition hover:bg-[#f5f6ff]"
                      >
                        Ver no CRM
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={currentPage}
            pageSize={pageSize}
            total={filtered.length}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>
      )}
    </section>
  );
};
