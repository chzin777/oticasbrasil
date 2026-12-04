import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export interface PublicReview {
  id: string;
  rating: number;
  comment: string;
  author: string;
  createdAt: string;
  photoUrl: string | null;
}

export interface ReviewData {
  summary: { average: number; count: number };
  reviews: PublicReview[];
  loading: boolean;
}

const EMPTY: ReviewData = { summary: { average: 0, count: 0 }, reviews: [], loading: true };

/* Avaliações aprovadas de um produto */
export const useProductReviews = (productId: string): ReviewData => {
  const [data, setData] = useState<ReviewData>(EMPTY);
  useEffect(() => {
    let active = true;
    setData(EMPTY);
    fetch(`/api/store/products/${encodeURIComponent(productId)}/reviews`)
      .then((response) => (response.ok ? response.json() : null))
      .then((result: Omit<ReviewData, 'loading'> | null) => {
        if (!active) return;
        setData(result ? { ...result, loading: false } : { ...EMPTY, loading: false });
      })
      .catch(() => active && setData({ ...EMPTY, loading: false }));
    return () => { active = false; };
  }, [productId]);
  return data;
};

export const ReviewStars: React.FC<{ value: number; size?: number; className?: string }> = ({ value, size = 16, className = '' }) => (
  <span className={`inline-flex items-center ${className}`} aria-label={`${value.toFixed(1)} de 5 estrelas`}>
    {[1, 2, 3, 4, 5].map((star) => (
      <span
        key={star}
        className={`material-symbols-outlined ${value >= star - 0.25 ? 'text-amber-500' : 'text-[#d1d5db]'}`}
        style={{ fontSize: size, fontVariationSettings: `'FILL' ${value >= star - 0.75 ? 1 : 0}` }}
        aria-hidden="true"
      >
        star
      </span>
    ))}
  </span>
);

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });

export const ProductReviewsSection: React.FC<{ data: ReviewData; style?: React.CSSProperties; hidden?: boolean }> = ({ data, style, hidden }) => {
  const [photo, setPhoto] = useState<string | null>(null);
  const { summary, reviews } = data;

  return (
    <section id="avaliacoes" style={style} hidden={hidden} className="flex flex-col gap-4 mt-6 bg-white p-6 rounded-2xl border border-[#eceef0]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[#4156b8] text-[20px]">reviews</span>
          <h2 className="text-lg font-bold text-[#061748]">Avaliações de clientes</h2>
        </div>
        {summary.count > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-2xl font-black text-[#061748]">{summary.average.toFixed(1)}</span>
            <div className="flex flex-col">
              <ReviewStars value={summary.average} />
              <span className="text-[11px] text-[#767680]">{summary.count} {summary.count === 1 ? 'avaliação' : 'avaliações'}</span>
            </div>
          </div>
        )}
      </div>

      {data.loading ? (
        <p className="text-sm text-[#767680]">Carregando avaliações...</p>
      ) : reviews.length === 0 ? (
        <p className="text-sm text-[#45464f] leading-relaxed">
          Este produto ainda não tem avaliações. Comprou? Depois que o pedido chegar, avalie em <strong>Minha conta → Pedidos</strong>.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-[#eceef0]">
          {reviews.map((review) => (
            <li key={review.id} className="py-4 first:pt-0 flex gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <ReviewStars value={review.rating} size={14} />
                  <span className="text-xs font-bold text-[#061748]">{review.author}</span>
                  <span className="text-[11px] text-[#9ca3af]">{formatDate(review.createdAt)}</span>
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700">
                    <span className="material-symbols-outlined text-[13px]">verified</span>
                    Compra verificada
                  </span>
                </div>
                {review.comment && <p className="mt-1.5 text-sm text-[#45464f] leading-relaxed break-words">{review.comment}</p>}
              </div>
              {review.photoUrl && (
                <button
                  type="button"
                  onClick={() => setPhoto(review.photoUrl)}
                  className="shrink-0 w-20 h-20 rounded-xl overflow-hidden border border-[#eceef0] cursor-pointer"
                  aria-label="Ampliar foto do cliente"
                >
                  <img src={review.photoUrl} alt="Foto enviada pelo cliente" loading="lazy" className="w-full h-full object-cover" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {photo && createPortal(
        <div
          className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPhoto(null)}
          role="dialog"
          aria-modal="true"
        >
          <img src={photo} alt="Foto enviada pelo cliente" className="max-w-full max-h-full rounded-2xl" />
          <button
            type="button"
            onClick={() => setPhoto(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/90 flex items-center justify-center cursor-pointer"
            aria-label="Fechar"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>,
        document.body,
      )}
    </section>
  );
};
