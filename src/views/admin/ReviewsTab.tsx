import React, { useCallback, useEffect, useState } from 'react';
import { useToast } from '../../components/ToastContext';
import { adminRequest, errorMessage } from '../../lib/adminApi';

type ReviewStatus = 'pending' | 'approved' | 'rejected';

interface AdminReview {
  id: string;
  productId: string;
  productName: string;
  rating: number;
  comment: string;
  photo: string | null;
  status: ReviewStatus;
  createdAt: string;
  customerName: string;
  customerEmail: string;
}

const FILTERS: { value: ReviewStatus; label: string }[] = [
  { value: 'pending', label: 'Aguardando' },
  { value: 'approved', label: 'Publicadas' },
  { value: 'rejected', label: 'Recusadas' },
];

/* Moderação das avaliações enviadas pelos clientes: só as aprovadas aparecem na loja */
export const ReviewsTab: React.FC = () => {
  const toast = useToast();
  const [status, setStatus] = useState<ReviewStatus>('pending');
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await adminRequest<{ reviews: AdminReview[] }>(`/api/admin/reviews?status=${status}`);
      setReviews(result.reviews);
    } catch (error) {
      toast.error('Falha ao carregar avaliações', errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [status, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const moderate = async (review: AdminReview, next: ReviewStatus) => {
    setBusy(review.id);
    try {
      await adminRequest(`/api/admin/reviews/${review.id}`, { method: 'PATCH', body: { status: next } });
      setReviews((current) => current.filter((item) => item.id !== review.id));
      toast.success(next === 'approved' ? 'Avaliação publicada' : next === 'rejected' ? 'Avaliação recusada' : 'Avaliação voltou para revisão');
    } catch (error) {
      toast.error('Não foi possível atualizar a avaliação', errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[#142344]">Avaliações</h1>
          <p className="mt-1 text-sm text-[#7b8495]">Revise o que os clientes escreveram antes de aparecer na página do produto.</p>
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
            </button>
          ))}
        </div>
      </header>

      {loading ? (
        <div className="rounded-2xl border border-[#e7ebf1] bg-white p-8 text-center text-sm text-[#7b8495]">Carregando avaliações...</div>
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#cfd6e2] bg-white p-10 text-center">
          <span className="material-symbols-outlined text-4xl text-[#a2acbd]">reviews</span>
          <p className="mt-2 font-bold text-[#142344]">Nenhuma avaliação aqui</p>
          <p className="mt-1 text-sm text-[#7b8495]">Os clientes avaliam em Minha conta depois que o pedido é enviado ou retirado.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {reviews.map((review) => (
            <article key={review.id} className="flex flex-col gap-4 rounded-2xl border border-[#e7ebf1] bg-white p-5 shadow-sm sm:flex-row">
              {review.photo && (
                <a href={review.photo} target="_blank" rel="noopener noreferrer" className="shrink-0">
                  <img src={review.photo} alt="Foto do cliente" className="h-28 w-28 rounded-xl object-cover" />
                </a>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[#142344] break-words">{review.productName}</p>
                <p className="mt-0.5 text-xs text-[#7b8495] break-words">
                  {review.customerName} · {review.customerEmail} · {new Date(review.createdAt).toLocaleString('pt-BR')}
                </p>
                <p className="mt-2 text-amber-500" aria-label={`${review.rating} de 5 estrelas`}>
                  {'★'.repeat(review.rating)}<span className="text-[#d5dae3]">{'★'.repeat(5 - review.rating)}</span>
                </p>
                {review.comment
                  ? <p className="mt-1 text-sm leading-6 text-[#47536a] break-words">{review.comment}</p>
                  : <p className="mt-1 text-sm italic text-[#a2acbd]">Sem comentário</p>}
              </div>
              <div className="flex shrink-0 gap-2 sm:flex-col">
                {review.status !== 'approved' && (
                  <button
                    type="button"
                    disabled={busy === review.id}
                    onClick={() => void moderate(review, 'approved')}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    Publicar
                  </button>
                )}
                {review.status !== 'rejected' && (
                  <button
                    type="button"
                    disabled={busy === review.id}
                    onClick={() => void moderate(review, 'rejected')}
                    className="rounded-xl border border-red-200 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-60"
                  >
                    {review.status === 'approved' ? 'Despublicar' : 'Recusar'}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
