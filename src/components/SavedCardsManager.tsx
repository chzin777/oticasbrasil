import React, { useEffect, useState } from 'react';
import type { SavedCard } from './StepPayment';

/* Minha conta > Segurança: cartões salvos para compras futuras (só bandeira e final) */
export const SavedCardsManager: React.FC = () => {
  const [cards, setCards] = useState<SavedCard[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/account/cards', { credentials: 'same-origin' })
      .then((response) => (response.ok ? response.json() : { cards: [] }))
      .then((result: { cards: SavedCard[] }) => { if (!cancelled) setCards(result.cards || []); })
      .catch(() => { if (!cancelled) setCards([]); });
    return () => { cancelled = true; };
  }, []);

  const remove = async (id: string) => {
    if (!window.confirm('Remover este cartão salvo?')) return;
    const response = await fetch(`/api/account/cards/${id}`, { method: 'DELETE', credentials: 'same-origin' }).catch(() => null);
    if (response?.ok) setCards((current) => (current || []).filter((card) => card.id !== id));
  };

  return (
    <div>
      <h3 className="text-base font-bold text-[#061748]">Cartões salvos</h3>
      <p className="text-xs text-[#6b7280] mt-0.5 mb-3">
        Guardamos só um código seguro do processador de pagamento. O número completo e o CVV nunca ficam na loja.
      </p>
      {cards === null ? (
        <p className="text-sm text-[#6b7280]">Carregando...</p>
      ) : cards.length === 0 ? (
        <p className="text-sm text-[#6b7280]">Nenhum cartão salvo. Marque "Salvar este cartão" ao pagar para usar nas próximas compras.</p>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3">
          {cards.map((card) => (
            <div key={card.id} className="rounded-2xl border border-[#eceef0] p-4 flex items-center gap-3 min-w-0">
              <span className="material-symbols-outlined text-[24px] text-[#4156b8]">credit_card</span>
              <div className="flex-1 min-w-0 text-sm">
                <p className="font-bold text-[#061748]">{card.brand || 'Cartão'} final {card.last4}</p>
                <p className="text-xs text-[#6b7280] truncate">{card.holderName}{card.expiry ? ` · validade ${card.expiry}` : ''}</p>
              </div>
              <button
                type="button"
                onClick={() => void remove(card.id)}
                className="shrink-0 text-xs font-semibold text-red-700 hover:underline cursor-pointer"
              >
                Remover
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
