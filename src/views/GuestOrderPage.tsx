import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from '../lib/navigation';
import { orderHeaders, saveGuestOrder } from '../lib/guestOrders';
import { GuestOrderLookup } from '../components/GuestOrderLookup';
import type { CustomerOrder, MyReview } from '../components/ProfileOrders';
import type { CustomerReturn } from '../components/ReturnRequest';
import { OrderDetail } from './OrdersPage';

interface GuestOrderData {
  order: CustomerOrder;
  reviews: MyReview[];
  return: CustomerReturn | null;
  customer?: { name: string; email: string };
}

/* Pedido feito sem cadastro, aberto pelo link do e-mail (/pedido/<id>#t=<código>) ou logo depois da compra */
export const GuestOrderPage: React.FC<{ orderId: string; loggedIn: boolean; sessionChecked: boolean }> = ({ orderId, loggedIn, sessionChecked }) => {
  const navigate = useNavigate();
  const [data, setData] = useState<GuestOrderData | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    // O código vem depois do # do link: guarda neste navegador e tira da barra de endereço
    const token = new URLSearchParams(window.location.hash.slice(1)).get('t');
    if (token) {
      saveGuestOrder(orderId, token);
      window.history.replaceState(null, '', window.location.pathname);
    }
    setFailed(false);
    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, { credentials: 'same-origin', headers: orderHeaders(orderId) });
      if (response.status === 401 || response.status === 404) {
        setUnavailable(true);
        return;
      }
      if (!response.ok) throw new Error(String(response.status));
      setData(await response.json() as GuestOrderData);
    } catch {
      setFailed(true);
    }
  }, [orderId]);

  useEffect(() => { void load(); }, [load]);

  // O pedido já está numa conta e a pessoa está logada: a página certa é a da conta
  useEffect(() => {
    if (unavailable && loggedIn) navigate(`/minhas-compras?pedido=${orderId}`, { replace: true });
  }, [unavailable, loggedIn, navigate, orderId]);

  return (
    <div className="bg-[#f5f6f8] min-h-[70vh]">
      <div className="max-w-[1100px] mx-auto px-4 sm:px-8 py-6 sm:py-10">
        {data ? (
          <div className="flex flex-col gap-5">
            <OrderDetail
              guest
              order={data.order}
              reviews={Object.fromEntries(data.reviews.map((review) => [review.productId, review]))}
              returnRequest={data.return ?? undefined}
              onReturnCreated={(request) => setData((current) => current && { ...current, return: request })}
              onReviewed={(productId, rating) => setData((current) => current && {
                ...current,
                reviews: [...current.reviews.filter((review) => review.productId !== productId), { productId, rating, status: 'pending' }],
              })}
              onBack={() => navigate('/')}
              onChanged={() => void load()}
            />
            {!loggedIn && (
              <div className="flex flex-col gap-3 rounded-2xl border border-[#eceef0] bg-white p-5 shadow-sm sm:flex-row sm:items-center">
                <p className="min-w-0 flex-1 text-sm text-[#45464f] break-words">
                  <strong className="text-[#061748]">Quer ver todas as suas compras num lugar só?</strong><br />
                  {data.customer?.email
                    ? <>Crie uma conta com o e-mail {data.customer.email} e este pedido entra nela.</>
                    : 'Crie uma conta com o e-mail da compra e este pedido entra nela.'}
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/login?modo=cadastro&from=/minhas-compras')}
                  className="shrink-0 rounded-full border border-[#dfe3ea] px-5 py-2.5 text-xs font-bold text-[#4156b8] hover:bg-[#f0f2ff] cursor-pointer"
                >
                  Criar conta
                </button>
              </div>
            )}
          </div>
        ) : failed ? (
          <div className="mx-auto max-w-lg rounded-3xl border border-[#e0e3e5] bg-white p-8 text-center shadow-sm">
            <p className="text-sm text-[#45464f]">Não foi possível carregar o pedido agora.</p>
            <button type="button" onClick={() => void load()} className="mt-4 rounded-full bg-[#4156b8] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#3344a0] cursor-pointer">
              Tentar de novo
            </button>
          </div>
        ) : unavailable && sessionChecked && !loggedIn ? (
          <div className="mx-auto flex max-w-lg flex-col gap-4">
            <section className="rounded-3xl border border-[#e0e3e5] bg-white p-6 shadow-sm sm:p-8">
              <h1 className="text-2xl font-bold tracking-tight text-[#061748]">Este link não abre mais o pedido</h1>
              <p className="mt-2 text-sm leading-6 text-[#767680]">Se você já criou uma conta, o pedido está em Minhas compras.</p>
              <button
                type="button"
                onClick={() => navigate(`/login?from=${encodeURIComponent(`/minhas-compras?pedido=${orderId}`)}`)}
                className="mt-5 rounded-xl bg-[#061748] px-6 py-3 text-sm font-bold text-white hover:bg-[#0a2060] cursor-pointer"
              >
                Entrar na minha conta
              </button>
            </section>
            <GuestOrderLookup title="Ainda não tem conta? Receba um link novo" />
          </div>
        ) : (
          <div className="flex flex-col gap-3" aria-busy="true">
            {[0, 1].map((index) => <div key={index} className="h-40 animate-pulse rounded-2xl border border-[#eceef0] bg-white" />)}
          </div>
        )}
      </div>
    </div>
  );
};
