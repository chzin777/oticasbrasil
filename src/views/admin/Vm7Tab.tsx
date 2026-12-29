import React, { useCallback, useEffect, useState } from 'react';
import { CustomSelect } from '../../components/CustomSelect';
import { useToast } from '../../components/ToastContext';
import { adminRequest, errorMessage } from '../../lib/adminApi';
import { getAdminUser } from '../../lib/siteStore';
import { ConfirmDialog } from './controls';
import { Card, fmtBRL, ghostBtn } from './ui';

/* Integração VM7: conexão, pedidos enviados, falhas e registros */

interface Probe { ok: boolean; ms: number; error: string | null }
interface Problem {
  id: string; name: string; total: number; status: string; number: string | null; store: string | null;
  attempts: number; reason: string | null; at: string | null;
}
interface Overview {
  enabled: boolean;
  server: string | null;
  paymentForm: string;
  pixPaymentForm: string;
  cardCashPaymentForm: string;
  user: string;
  startedAt: string | null;
  connection: { api: Probe | null; database: Probe | null; checkedAt: string };
  totals: { sent: number; sent_today: number; verified: number; mismatched: number; failed: number; queued: number; sent_value: number };
  problems: Problem[];
}
interface LogEvent {
  id: number; order_id: string | null; level: 'info' | 'warn' | 'error'; event: string; message: string;
  actor: string | null; details: unknown; created_at: string; name: string | null;
}

const REFRESH_MS = 30_000;
const LEVEL = {
  info: { icon: 'check_circle', tone: 'text-emerald-700' },
  warn: { icon: 'warning', tone: 'text-amber-700' },
  error: { icon: 'error', tone: 'text-red-700' },
};
const PROBLEM: Record<string, string> = {
  error: 'Recusado',
  check: 'Sem confirmação',
  retry: 'Nova tentativa automática',
  sent: 'Gravado com diferença',
};
const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const shortId = (id: string) => id.slice(0, 8).toUpperCase();

const Connection: React.FC<{ title: string; description: string; probe: Probe | null }> = ({ title, description, probe }) => (
  <div className="flex items-start gap-3 rounded-2xl border border-[#e8ebf1] bg-white p-4">
    <span className={`material-symbols-outlined text-[24px] ${!probe ? 'text-[#8a93a8]' : probe.ok ? 'text-emerald-700' : 'text-red-700'}`}>
      {!probe ? 'cloud_off' : probe.ok ? 'check_circle' : 'error'}
    </span>
    <div className="min-w-0">
      <p className="text-sm font-semibold text-[#142344]">{title}</p>
      <p className={`text-[13px] font-semibold ${!probe ? 'text-[#68748a]' : probe.ok ? 'text-emerald-700' : 'text-red-700'}`}>
        {!probe ? 'Não configurada' : probe.ok ? `Conectada (${probe.ms} ms)` : 'Sem conexão'}
      </p>
      <p className="mt-0.5 break-words text-xs text-[#7b8497]">{probe?.error || description}</p>
    </div>
  </div>
);

export const Vm7Tab: React.FC = () => {
  const toast = useToast();
  const [data, setData] = useState<Overview | null>(null);
  const [failed, setFailed] = useState('');
  const [loading, setLoading] = useState(false);
  const [level, setLevel] = useState('');
  const [events, setEvents] = useState<LogEvent[]>([]);
  const [more, setMore] = useState(false);
  const [openEvent, setOpenEvent] = useState<number | null>(null);
  const [resending, setResending] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);

  const loadEvents = useCallback(async (before?: number) => {
    const params = new URLSearchParams();
    if (level) params.set('level', level);
    if (before) params.set('before', String(before));
    const result = await adminRequest<{ events: LogEvent[]; more: boolean }>(`/api/admin/vm7/events?${params}`);
    setEvents((current) => (before ? [...current, ...result.events] : result.events));
    setMore(result.more);
  }, [level]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [overview] = await Promise.all([adminRequest<Overview>('/api/admin/vm7'), loadEvents()]);
      setData(overview);
      setFailed('');
    } catch (error) {
      setFailed(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [loadEvents]);

  useEffect(() => {
    void load();
    // Para de atualizar sozinha enquanto alguém lê registros antigos ou detalhes
    const timer = window.setInterval(() => { if (!document.hidden && events.length <= 50 && openEvent === null) void load(); }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load, events.length > 50, openEvent]);

  const resend = async () => {
    if (!resending) return;
    setBusy(true);
    try {
      await adminRequest(`/api/admin/orders/${resending.id}/vm7`, { method: 'POST' });
      toast.success('Pedido gravado no VM7');
    } catch (error) {
      toast.error('O pedido não foi gravado no VM7', errorMessage(error));
    } finally {
      setBusy(false);
      setResending(null);
      void load();
    }
  };

  const canSend = Boolean(data?.enabled && getAdminUser()?.permissions.includes('integration_send'));
  const totals = data?.totals;
  const cards = totals ? [
    { label: 'Gravados no VM7', value: totals.sent, hint: `${totals.sent_today} hoje · ${fmtBRL(totals.sent_value)} no total`, tone: 'text-[#142344]' },
    { label: 'Conferidos', value: totals.verified, hint: 'Iguais aos da loja', tone: 'text-emerald-700' },
    { label: 'Com diferença', value: totals.mismatched, hint: 'Gravados, mas algo não bate', tone: totals.mismatched ? 'text-amber-700' : 'text-[#142344]' },
    { label: 'Falhas', value: totals.failed, hint: 'Precisam de atenção', tone: totals.failed ? 'text-red-700' : 'text-[#142344]' },
    { label: 'Na fila', value: totals.queued, hint: 'Vão sozinhos em até 1 minuto', tone: 'text-[#142344]' },
  ] : [];

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[#142344]">Integração VM7</h1>
          <p className="mt-1 text-sm text-[#7b8495]">Pedidos pagos na loja são gravados no VM7 e conferidos lá. Os cancelados na loja são cancelados no VM7.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className={ghostBtn}>
          <span className={`material-symbols-outlined text-[17px] ${loading ? 'animate-spin' : ''}`}>refresh</span>
          {data ? `Atualizado às ${new Date(data.connection.checkedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Atualizar'}
        </button>
      </header>

      {failed && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{failed}</p>}
      {data && !data.enabled && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="material-symbols-outlined text-[19px]">warning</span>
          <span><strong>O envio está desligado.</strong> Falta informar no servidor da loja o endereço da API de pedidos do VM7.</span>
        </p>
      )}
      {!data && !failed && <div className="h-40 animate-pulse rounded-2xl bg-[#f1f3f8]" />}

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Connection title="API de pedidos" description={data.server || 'Grava os pedidos no VM7'} probe={data.connection.api} />
            <Connection title="Consulta ao VM7" description="Busca os códigos dos produtos e confere os pedidos" probe={data.connection.database} />
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {cards.map((card) => (
              <div key={card.label} className="rounded-2xl border border-[#e8ebf1] bg-white p-4">
                <p className="text-xs font-semibold text-[#68748a]">{card.label}</p>
                <p className={`mt-1 text-2xl font-black tabular-nums ${card.tone}`}>{card.value}</p>
                <p className="mt-0.5 text-[11px] text-[#7b8497]">{card.hint}</p>
              </div>
            ))}
          </div>

          <p className="text-xs text-[#7b8497]">
            Forma no VM7: Pix <strong className="text-[#47536a]">{data.pixPaymentForm}</strong>, cartão à vista <strong className="text-[#47536a]">{data.cardCashPaymentForm}</strong>, parcelado, boleto e retirada na loja <strong className="text-[#47536a]">{data.paymentForm}</strong> · Usuário: <strong className="text-[#47536a]">{data.user}</strong>
            {data.startedAt && <> · Envio automático dos pedidos pagos desde {when(data.startedAt)}</>}
          </p>

          <Card title="Precisam de atenção" subtitle="Pedidos que não foram gravados ou que ficaram diferentes no VM7">
            {data.problems.length === 0 ? (
              <p className="text-[13px] text-[#68748a]">Nenhum pedido com problema.</p>
            ) : (
              <ul className="divide-y divide-[#f1f3f8]">
                {data.problems.map((problem) => (
                  <li key={problem.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1 text-[13px]">
                      <p className="font-semibold text-[#0b1736]">
                        <span className="font-mono text-xs">#{shortId(problem.id)}</span> · {problem.name} · {fmtBRL(problem.total)}
                      </p>
                      <p className="mt-0.5 break-words text-[#4a5671]">
                        <strong>{PROBLEM[problem.status] || problem.status}</strong>{problem.reason ? `: ${problem.reason}` : ''}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#8a93a8]">
                        {[problem.number && `nº ${problem.number} no VM7`, problem.store && `loja ${problem.store}`, problem.attempts > 1 && `${problem.attempts} tentativas`, problem.at && when(problem.at)].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    {canSend && problem.status !== 'sent' && (
                      <button type="button" onClick={() => setResending(problem)} className={`${ghostBtn} shrink-0`}>
                        <span className="material-symbols-outlined text-[17px]">refresh</span>
                        Enviar de novo
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card
            title="Registros"
            subtitle="Envios, conferências, falhas e quedas de conexão"
            action={(
              <div className="w-44">
                <CustomSelect
                  value={level}
                  onChange={(value: string) => { setLevel(value); setOpenEvent(null); }}
                  aria-label="Tipo de registro"
                  options={[{ value: '', label: 'Todos' }, { value: 'info', label: 'Sucesso' }, { value: 'warn', label: 'Avisos' }, { value: 'error', label: 'Erros' }]}
                />
              </div>
            )}
          >
            {events.length === 0 ? (
              <p className="text-[13px] text-[#68748a]">Nenhum registro ainda.</p>
            ) : (
              <ul className="divide-y divide-[#f1f3f8]">
                {events.map((event) => (
                  <li key={event.id} className="py-2.5 text-[13px]">
                    <div className="flex items-start gap-2.5">
                      <span className={`material-symbols-outlined text-[18px] ${LEVEL[event.level].tone}`}>{LEVEL[event.level].icon}</span>
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-[#0b1736]">{event.message}</p>
                        <p className="text-[11px] text-[#8a93a8]">
                          {[when(event.created_at), event.order_id && `Pedido #${shortId(event.order_id)}`, event.name, event.actor && `enviado por ${event.actor}`].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      {event.details !== null && (
                        <button
                          type="button"
                          aria-expanded={openEvent === event.id}
                          onClick={() => setOpenEvent(openEvent === event.id ? null : event.id)}
                          className="shrink-0 text-xs font-bold text-[#4156b8] hover:underline cursor-pointer"
                        >
                          {openEvent === event.id ? 'Ocultar' : 'Detalhes'}
                        </button>
                      )}
                    </div>
                    {openEvent === event.id && (
                      <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-[#f7f8fb] p-3 text-[11px] text-[#34415a]">{JSON.stringify(event.details, null, 2)}</pre>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {more && (
              <button
                type="button"
                onClick={() => void loadEvents(events[events.length - 1].id).catch((error) => toast.error('Falha ao carregar registros', errorMessage(error)))}
                className={`${ghostBtn} mt-3`}
              >
                Mostrar mais antigos
              </button>
            )}
          </Card>
        </>
      )}

      {resending && (
        <ConfirmDialog
          title="Enviar de novo ao VM7?"
          heading="Confira antes se o pedido já existe no VM7"
          message="O VM7 não reconhece pedido repetido: se ele já foi lançado lá, enviar de novo cria uma segunda venda."
          subjectLabel="Pedido selecionado"
          subject={`#${shortId(resending.id)} · ${resending.name}`}
          confirmLabel="Enviar de novo"
          cancelLabel="Voltar"
          icon="sync"
          danger={false}
          busy={busy}
          onConfirm={() => void resend()}
          onClose={() => setResending(null)}
        />
      )}
    </section>
  );
};
