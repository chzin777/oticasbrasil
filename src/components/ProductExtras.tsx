import React, { useEffect, useRef, useState } from 'react';
import { EyewearProduct } from '../types';
import { ProductCard } from './ProductCard';
import { useNavigate } from '../lib/navigation';
import { productPath } from '../lib/productUrl';

/* Página do produto: perguntas e respostas, "vistos recentemente" e "quem viu este também viu" */

const RECENT_KEY = 'oticas_recently_viewed';
const VISITOR_KEY = 'oticas_visitor_id';

const readRecent = (): string[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
};

const visitorId = () => {
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id || !/^[a-z0-9-]{16,64}$/i.test(id)) {
      id = typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
};

/* Registra a visita (local e anônima no servidor) e devolve os vistos antes deste e os "também viram" */
export const useProductDiscovery = (productId: string) => {
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [alsoViewedIds, setAlsoViewedIds] = useState<string[]>([]);

  useEffect(() => {
    const previous = readRecent();
    setRecentIds(previous.filter((id) => id !== productId));
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify([productId, ...previous.filter((id) => id !== productId)].slice(0, 16)));
    } catch {
      // sem localStorage: segue sem histórico
    }
    const visitor = visitorId();
    if (visitor) {
      void fetch('/api/store/views', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorId: visitor, productId }),
        keepalive: true,
      }).catch(() => {});
    }
    let cancelled = false;
    fetch(`/api/store/products/${encodeURIComponent(productId)}/also-viewed`)
      .then((response) => (response.ok ? response.json() : { productIds: [] }))
      .then((result: { productIds: string[] }) => { if (!cancelled) setAlsoViewedIds(result.productIds || []); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [productId]);

  return { recentIds, alsoViewedIds };
};


/* Vitrine da página do produto no mesmo visual de "Produtos Similares": cards completos e setas para os lados */
export const ProductMiniShelf: React.FC<{
  title: string;
  icon: string;
  products: EyewearProduct[];
  pixDiscountPercent: number;
  onSelectProduct?: (product: EyewearProduct) => void;
  onGoToCheckoutWithProduct?: (product: EyewearProduct) => void;
  style?: React.CSSProperties;
}> = ({ title, icon, products, pixDiscountPercent, onSelectProduct, onGoToCheckoutWithProduct, style }) => {
  const navigate = useNavigate();
  const rowRef = useRef<HTMLDivElement>(null);
  if (!products.length) return null;
  const scroll = (direction: 'left' | 'right') => {
    const row = rowRef.current;
    if (!row) return;
    // Passa uma "página" de cards (a largura visível da faixa)
    row.scrollBy({ left: (direction === 'right' ? 1 : -1) * Math.max(272, row.clientWidth - 16), behavior: 'smooth' });
  };
  const arrowCls = 'w-8 h-8 rounded-full border border-[#e0e3e5] flex items-center justify-center hover:bg-[#061748] hover:text-white hover:border-[#061748] transition-all cursor-pointer';
  return (
    <section style={style} className="mt-10 flex flex-col gap-4 min-w-0">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[#4156b8] text-[20px]">{icon}</span>
          <h2 className="text-lg font-bold text-[#061748]">{title}</h2>
        </div>
        <div className="flex gap-2">
          <button type="button" aria-label="Anteriores" onClick={() => scroll('left')} className={arrowCls}>
            <span className="material-symbols-outlined text-[16px]">chevron_left</span>
          </button>
          <button type="button" aria-label="Próximos" onClick={() => scroll('right')} className={arrowCls}>
            <span className="material-symbols-outlined text-[16px]">chevron_right</span>
          </button>
        </div>
      </div>
      <div ref={rowRef} className="flex overflow-x-auto snap-x snap-mandatory gap-4 pb-4 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {products.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            pixDiscountPercent={pixDiscountPercent}
            onSelectProduct={(item) => (onSelectProduct ? onSelectProduct(item) : navigate(productPath(item)))}
            onGoToCheckoutWithProduct={(item) => (onGoToCheckoutWithProduct ? onGoToCheckoutWithProduct(item) : navigate(productPath(item)))}
            className="flex-none w-[75vw] max-w-[256px] sm:w-[256px] snap-start"
          />
        ))}
      </div>
    </section>
  );
};

interface QuestionItem {
  id: string;
  question: string;
  answer: string | null;
  answeredAt?: string | null;
  author?: string;
  status?: string;
}

/* Perguntas e respostas: o cliente pergunta, a loja responde pelo painel e a resposta fica pública */
export const ProductQuestions: React.FC<{ productId: string; style?: React.CSSProperties }> = ({ productId, style }) => {
  const navigate = useNavigate();
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [mine, setMine] = useState<QuestionItem[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error' | 'login'; message: string } | null>(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/store/products/${encodeURIComponent(productId)}/questions`)
      .then((response) => (response.ok ? response.json() : { questions: [] }))
      .then((result: { questions: QuestionItem[] }) => { if (!cancelled) setQuestions(result.questions || []); })
      .catch(() => {});
    fetch(`/api/questions/mine?productId=${encodeURIComponent(productId)}`, { credentials: 'same-origin' })
      .then((response) => (response.ok ? response.json() : { questions: [] }))
      .then((result: { questions: QuestionItem[] }) => { if (!cancelled) setMine((result.questions || []).filter((item) => item.status === 'pending')); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [productId]);

  const ask = async (event: React.FormEvent) => {
    event.preventDefault();
    const question = text.trim();
    if (question.length < 5) {
      setFeedback({ kind: 'error', message: 'Escreva sua pergunta (pelo menos 5 caracteres).' });
      return;
    }
    setSending(true);
    setFeedback(null);
    try {
      const response = await fetch(`/api/store/products/${encodeURIComponent(productId)}/questions`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      });
      if (response.status === 401) {
        setFeedback({ kind: 'login', message: 'Entre na sua conta para enviar sua pergunta.' });
        return;
      }
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        setFeedback({ kind: 'error', message: result.error || 'Não foi possível enviar sua pergunta.' });
        return;
      }
      setMine((current) => [{ id: `local-${Date.now()}`, question, answer: null, status: 'pending' }, ...current]);
      setText('');
      setFeedback({ kind: 'ok', message: 'Pergunta enviada! Avisamos por e-mail quando a loja responder.' });
    } finally {
      setSending(false);
    }
  };

  const visible = showAll ? questions : questions.slice(0, 5);

  return (
    <section style={style} className="mt-6 bg-white p-5 sm:p-6 rounded-2xl border border-[#eceef0] flex flex-col gap-4 min-w-0">
      <h2 className="text-xl font-bold text-[#061748] flex items-center gap-2">
        <span className="material-symbols-outlined text-[#4156b8] text-[22px]">forum</span>
        Perguntas e respostas
      </h2>

      <form onSubmit={ask} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 500))}
          placeholder="Tem alguma dúvida? Pergunte para a loja"
          className="flex-1 min-w-0 bg-[#f2f4f6] px-4 py-3 rounded-full text-sm text-[#191c1e] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#4156b8]/40 border border-transparent"
        />
        <button
          type="submit"
          disabled={sending}
          className="shrink-0 bg-[#061748] text-white text-sm font-bold px-6 py-3 rounded-full hover:brightness-125 cursor-pointer disabled:opacity-60"
        >
          {sending ? 'Enviando...' : 'Perguntar'}
        </button>
      </form>
      {feedback && (
        <p className={`text-xs ${feedback.kind === 'ok' ? 'text-emerald-700' : 'text-red-700'}`}>
          {feedback.message}
          {feedback.kind === 'login' && (
            <button
              type="button"
              onClick={() => navigate(`/login?from=${encodeURIComponent(`/produto/${productId}`)}`)}
              className="ml-2 font-bold text-[#4156b8] hover:underline cursor-pointer"
            >
              Entrar
            </button>
          )}
        </p>
      )}

      {mine.length > 0 && (
        <div className="flex flex-col gap-2">
          {mine.map((item) => (
            <div key={item.id} className="rounded-xl bg-[#f7f9fb] px-4 py-3 text-sm break-words">
              <p className="text-[#191c1e]">{item.question}</p>
              <p className="text-[11px] text-[#767680] mt-1">Sua pergunta · aguardando resposta da loja</p>
            </div>
          ))}
        </div>
      )}

      {questions.length === 0 ? (
        <p className="text-sm text-[#767680]">Ninguém perguntou nada ainda. Seja o primeiro!</p>
      ) : (
        <div className="flex flex-col divide-y divide-[#eceef0]">
          {visible.map((item) => (
            <div key={item.id} className="py-3 flex flex-col gap-1.5 break-words">
              <p className="text-sm text-[#191c1e]">{item.question}</p>
              <p className="text-sm text-[#45464f] flex gap-1.5">
                <span className="material-symbols-outlined text-[16px] text-[#4156b8] mt-0.5">subdirectory_arrow_right</span>
                <span className="min-w-0">
                  {item.answer}
                  {item.answeredAt && (
                    <span className="block text-[11px] text-[#9ca3af] mt-0.5">
                      {new Date(item.answeredAt).toLocaleDateString('pt-BR')}
                    </span>
                  )}
                </span>
              </p>
            </div>
          ))}
        </div>
      )}
      {questions.length > 5 && (
        <button
          type="button"
          onClick={() => setShowAll((value) => !value)}
          className="self-start text-xs font-bold text-[#4156b8] hover:underline cursor-pointer"
        >
          {showAll ? 'Ver menos' : `Ver todas as ${questions.length} perguntas`}
        </button>
      )}
    </section>
  );
};
