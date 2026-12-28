import React, { useEffect, useRef, useState } from 'react';
import { EMPTY_SHIPPING, type ShippingState } from './ShippingOptions';
import { deliveryDateLabel } from '../lib/deliveryDate';
import { FreeShippingBar, useCartPromotions } from './CartPromotions';
import { AddOnOffer, useAddOn } from './AddOnOffer';
import { EyewearProduct, OrderItem, PaymentMethod, DeliveryMethod } from '../types';
import { validateCoupon } from '../lib/siteStore';
import { maxInstallmentsFor, protectionCostFor, useStoreSettings } from '../lib/storeSettings';
import { PENDING_COUPON_KEY } from './NewYearTheme';
import { REFERRAL_CODE_KEY } from '../lib/referral';
import { photo } from '../lib/photo';

const formatBRL = (value: number) => `R$ ${value.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}`;

interface OrderSummaryProps {
  items: OrderItem[];
  onUpdateQuantity?: (id: string, delta: number) => void;
  /** Adiciona a sugestão "Leve também" (no celular ela fica abaixo da etapa, em CheckoutPage) */
  onAddItem?: (product: EyewearProduct) => void;
  paymentMethod: PaymentMethod;
  deliveryMethod: DeliveryMethod;
  appliedCoupon: string | null;
  onApplyCoupon: (code: string | null, discountAmount: number) => void;
  couponDiscount: number;
  policyDiscount?: number;
  /** UF do endereço de entrega (regra de frete grátis por estado) */
  shippingState?: string | null;
  /** Frete dos Correios escolhido (sem valor configurado, aparece "Grátis" como antes) */
  shipping?: ShippingState;
  /** Proteção contra quebra (opcional, configurada no painel) */
  protection?: boolean;
  onToggleProtection?: (next: boolean) => void;
  onCheckout: () => void;
  isSubmitting: boolean;
  onOpenLensCustomizer?: (item: OrderItem) => void;
  /** Só mostra "Finalizar Pedido" quando todas as etapas do checkout foram preenchidas */
  canCheckout?: boolean;
}

export const OrderSummary: React.FC<OrderSummaryProps> = ({
  items,
  onUpdateQuantity,
  onAddItem,
  paymentMethod,
  deliveryMethod,
  appliedCoupon,
  onApplyCoupon,
  couponDiscount,
  policyDiscount = 0,
  shippingState = null,
  shipping = EMPTY_SHIPPING,
  protection = false,
  onToggleProtection,
  onCheckout,
  isSubmitting,
  canCheckout = true,
}) => {
  // Cupom revelado na surpresa de Ano Novo ("Usar agora") já vem digitado
  const [couponCodeInput, setCouponCodeInput] = useState(() => {
    if (appliedCoupon) return '';
    try { return sessionStorage.getItem(PENDING_COUPON_KEY) || ''; } catch { return ''; }
  });
  const [couponError, setCouponError] = useState<string | null>(null);
  const [validatingCoupon, setValidatingCoupon] = useState(false);

  const addOn = useAddOn(items);
  const subtotal = items.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const { kits: kitPromo, freeShipping } = useCartPromotions(items, shippingState);
  const kitDiscount = Math.min(Math.max(0, subtotal - policyDiscount), kitPromo.discount);
  const totalAutomaticDiscount = couponDiscount + policyDiscount + kitDiscount;
  const baseSubtotalAfterDiscounts = Math.max(0, subtotal - totalAutomaticDiscount);
  const { payment, protection: protectionSettings } = useStoreSettings();
  const shippingCost = deliveryMethod === 'sedex' ? shipping.option?.price ?? 0 : 0;
  // Proteção contra quebra: preço em % dos produtos (o desconto do Pix não vale nela)
  const protectionPrice = protectionCostFor(subtotal, protectionSettings);
  const protectionCost = protection ? protectionPrice : 0;
  const installmentsMax = maxInstallmentsFor(baseSubtotalAfterDiscounts + shippingCost + protectionCost, payment.card);

  const pixDiscount = paymentMethod === 'pix' ? baseSubtotalAfterDiscounts * (payment.pix.discountPercent / 100) : 0;
  const finalTotal = baseSubtotalAfterDiscounts - pixDiscount + shippingCost + protectionCost;
  const totalRegular = baseSubtotalAfterDiscounts + shippingCost + protectionCost;
  const totalSavings = Math.min(subtotal, totalAutomaticDiscount) + pixDiscount;

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setCouponError(null);
    const code = couponCodeInput.trim().toUpperCase();
    if (!code || validatingCoupon) return;

    setValidatingCoupon(true);
    try {
      const result = await validateCoupon(code, subtotal, paymentMethod, items);
      onApplyCoupon(result.code, Math.min(result.discount, subtotal));
      setCouponCodeInput('');
      try { sessionStorage.removeItem(PENDING_COUPON_KEY); } catch { /* navegador sem storage */ }
    } catch (error) {
      setCouponError(error instanceof Error ? error.message : 'Não foi possível validar o cupom.');
    } finally {
      setValidatingCoupon(false);
    }
  };

  // Indique e ganhe: o código de quem indicou (guardado ao chegar pelo link) entra sozinho, uma vez, se não houver outro cupom
  const referralTried = useRef(false);
  useEffect(() => {
    if (referralTried.current || appliedCoupon || subtotal <= 0) return;
    let code = '';
    try { code = localStorage.getItem(REFERRAL_CODE_KEY) || ''; } catch { /* navegador sem storage */ }
    if (!code) return;
    referralTried.current = true;
    validateCoupon(code, subtotal, paymentMethod, items)
      .then((result) => onApplyCoupon(result.code, Math.min(result.discount, subtotal)))
      .catch(() => undefined);
  }, [appliedCoupon, subtotal, paymentMethod, items, onApplyCoupon]);

  const handleRemoveCoupon = () => {
    onApplyCoupon(null, 0);
  };

  return (
    <aside className="lg:col-span-5 xl:col-span-4 min-w-0 w-full lg:sticky lg:top-28 flex flex-col gap-4">
      <div className="bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-[#eceef0] flex flex-col gap-4">
        {/* Summary Header */}
        <div className="flex items-center justify-between pb-1 border-b border-[#eceef0]">
          <h3 className="text-xl font-bold text-[#061748] tracking-tight">
            Resumo do Pedido
          </h3>
          <span className="bg-[#eceef0] text-[#45464f] text-xs px-2.5 py-0.5 rounded-full font-semibold">
            {items.reduce((acc, i) => acc + i.quantity, 0)} {items.length === 1 && items[0].quantity === 1 ? 'item' : 'itens'}
          </span>
        </div>

        {/* Item Rows */}
        <div className="flex flex-col gap-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex gap-3 items-start bg-[#f2f4f6] p-3 rounded-xl border border-[#e0e3e5] relative group"
            >
              {/* Product Thumbnail */}
              <div className="w-16 h-16 sm:w-20 sm:h-20 bg-white rounded-lg flex-shrink-0 p-1 flex items-center justify-center shadow-sm border border-[#c6c5d0]/30 overflow-hidden">
                <img
                  src={photo(item.image, 160)} loading="lazy"
                  alt={item.name}
                  className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                />
              </div>

              {/* Product Info */}
              <div className="flex-1 flex flex-col min-w-0">
                <div className="flex items-start justify-between gap-1">
                  <h4 className="text-sm font-bold text-[#061748] truncate">
                    {item.name}
                  </h4>
                  <span className="text-xs font-bold text-[#061748] whitespace-nowrap shrink-0">
                    {formatBRL(item.price * item.quantity)}
                  </span>
                </div>
                <span className="text-xs text-[#45464f] mt-0.5">
                  {item.subtitle}
                </span>
                {item.quantity > 1 && (
                  <span className="text-[11px] text-[#6b6e76] mt-0.5">
                    {item.quantity} x {formatBRL(item.price)}
                  </span>
                )}
                {/* O último produto não sai por aqui: checkout vazio não tem o que finalizar */}
                {onUpdateQuantity && !isSubmitting && (
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <div role="group" aria-label={`Quantidade de ${item.name}`} className="flex items-center rounded-lg border border-[#c6c5d0] bg-white">
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(item.id, -1)}
                        disabled={item.quantity <= 1}
                        aria-label={`Diminuir a quantidade de ${item.name}`}
                        className="flex h-9 w-9 items-center justify-center text-[#061748] hover:text-[#4156b8] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]">remove</span>
                      </button>
                      <span aria-live="polite" className="min-w-6 text-center text-xs font-bold tabular-nums text-[#061748]">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(item.id, 1)}
                        disabled={item.quantity >= 99}
                        aria-label={`Aumentar a quantidade de ${item.name}`}
                        className="flex h-9 w-9 items-center justify-center text-[#061748] hover:text-[#4156b8] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]">add</span>
                      </button>
                    </div>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(item.id, -item.quantity)}
                        aria-label={`Remover ${item.name}`}
                        className="py-1 text-[11px] font-bold text-[#4156b8] hover:underline cursor-pointer"
                      >
                        Remover
                      </button>
                    )}
                  </div>
                )}

              </div>
            </div>
          ))}
        </div>

        {addOn && onAddItem && !isSubmitting && (
          <AddOnOffer
            product={addOn}
            productsTotal={baseSubtotalAfterDiscounts}
            pixPercent={paymentMethod === 'pix' ? payment.pix.discountPercent : 0}
            onAdd={onAddItem}
            className="hidden lg:block"
          />
        )}

        {/* Coupon Accordion/Input */}
        <form onSubmit={handleApplyCoupon} className="flex flex-col gap-1.5 pt-1">
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="CUPOM DE DESCONTO"
              value={couponCodeInput}
              onChange={(e) => setCouponCodeInput(e.target.value)}
              className="flex-1 bg-[#f2f4f6] px-4 py-2 rounded-full text-xs text-[#191c1e] focus:outline-none uppercase font-semibold border border-transparent focus:border-[#4156b8]/40"
            />
            <button
              type="submit"
              disabled={validatingCoupon}
              className="bg-[#061748] text-white text-xs px-4 py-2 rounded-full font-semibold hover:brightness-125 transition-all cursor-pointer shadow-xs active:scale-95 disabled:opacity-60 disabled:cursor-wait"
            >
              {validatingCoupon ? 'Validando...' : 'Aplicar'}
            </button>
          </div>

          {appliedCoupon && (
            <div className="flex items-center justify-between text-xs bg-emerald-50 text-emerald-800 px-3 py-1.5 rounded-full border border-emerald-200 mt-1 animate-fadeIn">
              <span className="flex items-center gap-1 font-semibold">
                <span className="material-symbols-outlined text-[16px]">verified</span>
                Cupom <strong>{appliedCoupon}</strong> ativo (- R$ {couponDiscount.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')})
              </span>
              <button
                type="button"
                onClick={handleRemoveCoupon}
                aria-label="Remover cupom"
                className="text-emerald-700 hover:text-red-600 font-bold ml-2 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {couponError && (
            <span className="text-[11px] text-red-600 px-2 mt-0.5">
              {couponError}
            </span>
          )}
        </form>

        {/* Price Breakdown Table */}
        <div className="flex flex-col gap-2 pt-3 border-t border-[#eceef0] text-xs">
          <div className="flex justify-between text-[#45464f]">
            <span>Subtotal</span>
            <span className="text-[#191c1e] font-medium">
              R$ {subtotal.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}
            </span>
          </div>

          {appliedCoupon && couponDiscount > 0 && (
            <div className="flex justify-between text-emerald-700 font-medium">
              <span>Desconto de Cupom ({appliedCoupon})</span>
              <span>- R$ {couponDiscount.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}</span>
            </div>
          )}

          {policyDiscount > 0 && (
            <div className="flex justify-between text-emerald-700 font-medium">
              <span className="flex items-center gap-1">
                <span className="material-symbols-outlined text-[14px]">local_activity</span>
                Desconto Automático
              </span>
              <span>- R$ {policyDiscount.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}</span>
            </div>
          )}

          {kitDiscount > 0 && (
            <div className="flex justify-between text-emerald-700 font-medium">
              <span className="flex items-center gap-1">
                <span className="material-symbols-outlined text-[14px]">redeem</span>
                Desconto do kit
              </span>
              <span>- R$ {kitDiscount.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}</span>
            </div>
          )}

          <div className="flex justify-between text-[#45464f]">
            <span>
              {deliveryMethod === 'boutique'
                ? 'Retirada na loja'
                : shipping.configured
                  ? `Frete${shipping.option ? ` ${shipping.option.name} (até ${deliveryDateLabel(shipping.option.days)})` : ''}`
                  : 'Frete Correios com Seguro'}
            </span>
            {deliveryMethod === 'sedex' && shipping.configured ? (
              shipping.option
                ? (
                  <span className={shipping.option.free ? 'font-bold text-emerald-700' : 'font-medium text-[#191c1e]'}>
                    {shipping.option.free ? 'Frete grátis' : `R$ ${shipping.option.price.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}`}
                  </span>
                )
                : <span className="text-[#767680]">Informe o CEP</span>
            ) : (
              <span className={deliveryMethod === 'sedex' && freeShipping.applies ? 'font-bold text-emerald-700' : 'text-[#4156b8] font-bold'}>
                {deliveryMethod === 'sedex' && freeShipping.applies ? 'Frete grátis' : 'Grátis'}
              </span>
            )}
          </div>
          {deliveryMethod === 'sedex' && <FreeShippingBar items={items} state={shippingState} className="pt-1" />}

          {paymentMethod === 'pix' && pixDiscount > 0 && (
            <div className="flex justify-between items-center text-[#F7915E] font-semibold">
              <span className="flex items-center gap-1">
                <span className="material-symbols-outlined text-[16px]">local_offer</span>
                <span>Desconto Especial Pix ({payment.pix.discountPercent}%)</span>
              </span>
              <span>- R$ {pixDiscount.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}</span>
            </div>
          )}
          {protectionCost > 0 && (
            <div className="flex justify-between items-center">
              <span className="flex items-center gap-1 text-[#45464f]">
                <span className="material-symbols-outlined text-[16px] text-[#4156b8]">verified_user</span>
                Proteção contra quebra
              </span>
              <span className="font-semibold text-[#191c1e]">{formatBRL(protectionCost)}</span>
            </div>
          )}
        </div>

        {/* Proteção contra quebra: opcional, como a garantia estendida dos marketplaces */}
        {protectionPrice > 0 && onToggleProtection && (
          <label className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3.5 transition-colors ${protection ? 'border-[#4156b8] bg-[#eef1fb]' : 'border-[#e0e3e5] bg-white hover:border-[#4156b8]/50'}`}>
            <input
              type="checkbox"
              checked={protection}
              onChange={(event) => onToggleProtection(event.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-[#4156b8]"
            />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                <span className="flex items-center gap-1.5 text-sm font-bold text-[#061748]">
                  <span className="material-symbols-outlined text-[18px] text-[#4156b8]">verified_user</span>
                  Proteção contra quebra · {protectionSettings.months} meses
                </span>
                <span className="text-sm font-extrabold text-[#061748] whitespace-nowrap">+ {formatBRL(protectionPrice)}</span>
              </span>
              <span className="mt-1 block break-words text-xs leading-relaxed text-[#45464f]">{protectionSettings.description}</span>
            </span>
          </label>
        )}

        {/* Prominent Totals */}
        <div className="bg-[#f2f4f6] p-4 rounded-xl flex flex-col border border-[#e0e3e5]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-bold text-[#061748]">
              {paymentMethod === 'pix' ? 'Total no Pix' : 'Total do Pedido'}
            </span>
            <span className="text-2xl sm:text-3xl font-extrabold text-[#061748] tracking-tight whitespace-nowrap">
              {formatBRL(finalTotal)}
            </span>
          </div>
          {totalSavings > 0 && (
            <div className="mt-2 flex items-center justify-between gap-3 text-xs font-semibold text-emerald-700">
              <span className="flex items-center gap-1">
                <span className="material-symbols-outlined text-[16px]">savings</span>
                Você economiza
              </span>
              <span className="whitespace-nowrap">{formatBRL(totalSavings)}</span>
            </div>
          )}
          {payment.card.enabled && installmentsMax > 1 && (
            <div className="mt-3 pt-3 border-t border-[#e0e3e5] flex items-center justify-between gap-3 text-xs text-[#45464f]">
              <span className="flex items-center gap-1">
                <span className="material-symbols-outlined text-[16px] text-[#4156b8]">credit_card</span>
                {paymentMethod === 'pix' ? 'Ou no cartão' : 'No cartão'}
              </span>
              <span className="text-right">
                <strong className="text-[#191c1e]">
                  {installmentsMax}x de {formatBRL(totalRegular / installmentsMax)}
                </strong>{' '}
                sem juros
                {paymentMethod === 'pix' && (
                  <span className="block text-[11px] text-[#6b6e76]">total {formatBRL(totalRegular)}</span>
                )}
              </span>
            </div>
          )}
        </div>

        {/* High-Converting Primary CTA Button (Electric Lime #C4D600) — só na última etapa */}
        {canCheckout && (
        <button
          type="button"
          onClick={onCheckout}
          disabled={isSubmitting}
          className="w-full bg-[#C4D600] text-[#061748] hover:brightness-95 active:scale-[0.99] transition-all text-base md:text-lg font-extrabold py-4 px-6 rounded-full shadow-md hidden lg:flex items-center justify-center gap-2 cursor-pointer ring-2 ring-[#C4D600]/30 hover:shadow-lg disabled:opacity-70"
        >
          {isSubmitting ? (
            <span className="flex items-center gap-2">
              <svg className="animate-spin h-5 w-5 text-[#061748]" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
              </svg>
              <span>Processando...</span>
            </span>
          ) : (
            <span>Confirmar compra</span>
          )}
        </button>
        )}

        {/* Optic Guarantee Badges */}
        <div className="pt-1 flex flex-col gap-2">
          <div className="flex items-center gap-2 text-[#45464f] text-xs">
            <span className="material-symbols-outlined text-[#4156b8] text-[18px]">verified</span>
            <span>Garantia de Adaptação de 60 Dias nas Lentes</span>
          </div>
          <div className="flex items-center gap-2 text-[#45464f] text-xs">
            <span className="material-symbols-outlined text-[#4156b8] text-[18px]">cached</span>
            <span>Devolução e Troca Facilitada sem Custos em 30 Dias</span>
          </div>
        </div>
      </div>

    </aside>
  );
};
