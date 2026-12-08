import React, { useCallback, useEffect, useState } from 'react';
import { useToast } from '../../components/ToastContext';
import { adminRequest, errorMessage } from '../../lib/adminApi';

type QuestionStatus = 'pending' | 'answered' | 'hidden';

interface AdminQuestion {
  id: string;
  productId: string;
  productName: string;
  productImage: string;
  question: string;
  answer: string | null;
  status: QuestionStatus;
  answeredBy: string | null;
  createdAt: string;
  answeredAt: string | null;
  customerName: string | null;
  customerEmail: string | null;
}

const FILTERS: { value: QuestionStatus; label: string }[] = [
  { value: 'pending', label: 'Sem resposta' },
  { value: 'answered', label: 'Respondidas' },
  { value: 'hidden', label: 'Ocultas' },
];

/* Perguntas dos clientes nas páginas de produto: a resposta fica pública e o cliente é avisado por e-mail */
export const QuestionsTab: React.FC = () => {
  const toast = useToast();
  const [status, setStatus] = useState<QuestionStatus>('pending');
  const [questions, setQuestions] = useState<AdminQuestion[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await adminRequest<{ questions: AdminQuestion[]; pendingCount: number }>(`/api/admin/questions?status=${status}`);
      setQuestions(result.questions);
      setPendingCount(result.pendingCount);
      setDrafts(Object.fromEntries(result.questions.map((item) => [item.id, item.answer || ''])));
    } catch (error) {
      toast.error('Falha ao carregar perguntas', errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [status, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const update = async (question: AdminQuestion, next: QuestionStatus) => {
    const answer = (drafts[question.id] || '').trim();
    if (next === 'answered' && answer.length < 2) {
      toast.error('Escreva a resposta', 'A resposta aparece para todos na página do produto.');
      return;
    }
    setBusy(question.id);
    try {
      await adminRequest(`/api/admin/questions/${question.id}`, { method: 'PATCH', body: { status: next, answer } });
      if (next === status) {
        setQuestions((current) => current.map((item) => (item.id === question.id ? { ...item, answer } : item)));
      } else {
        setQuestions((current) => current.filter((item) => item.id !== question.id));
        if (question.status === 'pending') setPendingCount((count) => Math.max(0, count - 1));
      }
      toast.success(
        next === 'answered'
          ? (question.status === 'answered' ? 'Resposta atualizada' : 'Resposta publicada e cliente avisado')
          : next === 'hidden' ? 'Pergunta ocultada' : 'Pergunta voltou para sem resposta',
      );
    } catch (error) {
      toast.error('Não foi possível salvar', errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[#142344]">Perguntas</h1>
          <p className="mt-1 text-sm text-[#7b8495]">
            Responda as dúvidas dos clientes. A resposta aparece na página do produto e o cliente recebe por e-mail.
          </p>
        </div>
        <div className="flex gap-1 rounded-xl border border-[#dfe4ec] bg-white p-1">
          {FILTERS.map((filter) => (
            <button
              key={filter.value}
              type="button"
              onClick={() => setStatus(filter.value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                status === filter.value ? 'bg-[#4156b8] text-white' : 'text-[#47536a] hover:bg-[#f5f6ff]'
              }`}
            >
              {filter.label}
              {filter.value === 'pending' && pendingCount > 0 && (
                <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] ${status === 'pending' ? 'bg-white/25' : 'bg-[#4156b8] text-white'}`}>
                  {pendingCount}
                </span>
              )}
            </button>
          ))}
        </div>
      </header>

      {loading ? (
        <div className="rounded-2xl border border-[#e7ebf1] bg-white p-8 text-center text-sm text-[#7b8495]">Carregando perguntas...</div>
      ) : questions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#cfd6e2] bg-white p-10 text-center">
          <span className="material-symbols-outlined text-4xl text-[#a2acbd]">forum</span>
          <p className="mt-2 font-bold text-[#142344]">Nenhuma pergunta aqui</p>
          <p className="mt-1 text-sm text-[#7b8495]">Os clientes perguntam na página de cada produto.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {questions.map((question) => (
            <article key={question.id} className="flex flex-col gap-3 rounded-2xl border border-[#e7ebf1] bg-white p-5 shadow-sm">
              <div className="flex items-start gap-3 min-w-0">
                {question.productImage && (
                  <img src={question.productImage} alt="" className="h-14 w-14 shrink-0 rounded-xl bg-[#f7f9fb] object-contain p-1" />
                )}
                <div className="min-w-0 flex-1">
                  <a
                    href={`/produto/${encodeURIComponent(question.productId)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm font-bold text-[#142344] hover:underline break-words"
                  >
                    {question.productName}
                  </a>
                  <p className="mt-0.5 text-xs text-[#7b8495] break-words">
                    {question.customerName || 'Cliente'}{question.customerEmail ? ` · ${question.customerEmail}` : ''} · {new Date(question.createdAt).toLocaleString('pt-BR')}
                  </p>
                  <p className="mt-2 text-sm leading-6 text-[#142344] break-words">{question.question}</p>
                </div>
              </div>
              <textarea
                rows={2}
                value={drafts[question.id] || ''}
                onChange={(e) => setDrafts((current) => ({ ...current, [question.id]: e.target.value.slice(0, 1500) }))}
                placeholder="Escreva a resposta da loja"
                className="w-full rounded-xl border border-[#dfe4ec] bg-[#f8fafc] px-3 py-2 text-sm text-[#142344] focus:outline-none focus:ring-2 focus:ring-[#4156b8]/30"
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                {question.answeredAt && (
                  <span className="mr-auto text-[11px] text-[#7b8495]">
                    Respondida por {question.answeredBy || 'equipe'} em {new Date(question.answeredAt).toLocaleString('pt-BR')}
                  </span>
                )}
                {question.status !== 'hidden' ? (
                  <button
                    type="button"
                    disabled={busy === question.id}
                    onClick={() => void update(question, 'hidden')}
                    className="rounded-xl border border-red-200 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-60"
                  >
                    Ocultar
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy === question.id}
                    onClick={() => void update(question, 'pending')}
                    className="rounded-xl border border-[#dfe4ec] px-4 py-2 text-xs font-bold text-[#47536a] hover:bg-[#f5f6ff] disabled:opacity-60"
                  >
                    Restaurar
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy === question.id}
                  onClick={() => void update(question, 'answered')}
                  className="rounded-xl bg-[#4156b8] px-4 py-2 text-xs font-bold text-white hover:bg-[#3344a0] disabled:opacity-60"
                >
                  {question.status === 'answered' ? 'Salvar resposta' : 'Responder'}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
