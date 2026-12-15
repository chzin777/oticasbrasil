import React, { useEffect, useState } from 'react';
import type { ShippingState } from '../components/ShippingOptions';
import { useCartPromotions } from '../components/CartPromotions';
import type { AccountUser } from '../components/CheckoutAccount';
import { useToast } from '../components/ToastContext';
import { StepIdentification } from '../components/StepIdentification';
import { StepDelivery } from '../components/StepDelivery';
import { CardFormData, SavedCard, StepPayment } from '../components/StepPayment';
import { usePickupStores } from '../components/StoreAvailability';
import { OrderSummary } from '../components/OrderSummary';
import { AddOnOffer, useAddOn } from '../components/AddOnOffer';
import { maxInstallmentsFor, protectionCostFor, useStoreSettings } from '../lib/storeSettings';
import { formatCpf, formatPhone, isCustomerComplete, isValidCpf } from '../lib/utils';
import {
  CustomerData,
  AddressData,
  EyewearProduct,
  OrderItem,
  PaymentMethod,
  DeliveryMethod
} from '../types';

const STEPS = [
  { id: 'identification', label: 'Seus dados' },
  { id: 'delivery', label: 'Entrega' },
  { id: 'payment', label: 'Pagamento' },
] as const;

/* Linha do quadro "Revise e confirme" */
const ReviewRow: React.FC<{ icon: string; title: string; detail: string; onChange?: () => void }> = ({ icon, title, detail, onChange }) => (
  <div className="flex items-start gap-3 rounded-xl bg-[#f7f9fb] px-3 py-2.5 min-w-0">
    <span className="material-symbols-outlined text-[20px] text-[#4156b8] mt-0.5">{icon}</span>
    <div className="flex-1 min-w-0">
      <p className="text-sm font-bold text-[#061748] break-words">{title}</p>
      <p className="text-xs text-[#45464f] break-words">{detail}</p>
    </div>
    {onChange && (
      <button type="button" onClick={onChange} className="shrink-0 text-xs font-bold text-[#4156b8] hover:underline cursor-pointer">
        Alterar
      </button>
    )}
  </div>
);

interface CheckoutPageProps {
  customer: CustomerData;
  onUpdateCustomer: (updated: Partial<CustomerData>) => void;
  address: AddressData;
  onUpdateAddress: (updated: AddressData) => void;
  deliveryMethod: DeliveryMethod;
  onSelectDeliveryMethod: (method: DeliveryMethod) => void;
  pickupStoreId: string | null;
  onSelectPickupStore: (storeId: string | null) => void;
  paymentMethod: PaymentMethod;
  onSelectPaymentMethod: (method: PaymentMethod) => void;
  installments: number;
  onSelectInstallments: (installments: number) => void;
  cardData: CardFormData;
  onUpdateCardData: (card: CardFormData) => void;
  items: OrderItem[];
  appliedCoupon: string | null;
  onApplyCoupon: (code: string | null, discountAmount: number) => void;
  couponDiscount: number;
  policyDiscount?: number;
  /** Frete dos Correios escolhido na entrega */
  shipping: ShippingState;
  onChangeShipping: (next: ShippingState) => void;
  /** Proteção contra quebra marcada no resumo */
  protection: boolean;
  onToggleProtection: (next: boolean) => void;
  onCheckout: () => void;
  /** Etapa "Seus dados" concluída */
  onIdentified: () => void;
  onUpdateQuantity: (id: string, delta: number) => void;
  onAddItem: (product: EyewearProduct) => void;
  isSubmitting: boolean;
  onOpenCepModal: () => void;
  onOpenSupportModal: () => void;
  onOpenLensCustomizer: () => void;
  onGoBackToProduct: () => void;
  account: AccountUser | null;
  authLoading: boolean;
  /** "Já tem conta? Entrar": quem compra sem cadastro não passa por aqui */
  onLogin: () => void;
}

export const CheckoutPage: React.FC<CheckoutPageProps> = ({
  customer,
  onUpdateCustomer,
  address,
  onUpdateAddress,
  deliveryMethod,
  onSelectDeliveryMethod,
  pickupStoreId,
  onSelectPickupStore,
  paymentMethod,
  onSelectPaymentMethod,
  installments,
  onSelectInstallments,
  cardData,
  onUpdateCardData,
  items,
  appliedCoupon,
  onApplyCoupon,
  couponDiscount,
  policyDiscount,
  shipping,
  onChangeShipping,
  protection,
  onToggleProtection,
  onCheckout,
  onIdentified,
  onUpdateQuantity,
  onAddItem,
  isSubmitting,
  onOpenCepModal,
  onOpenSupportModal,
  onOpenLensCustomizer,
  onGoBackToProduct,
  account,
  authLoading,
  onLogin,
}) => {
  const [activeStep, setActiveStep] = useState(0);
  // Celular: resumo do pedido começa recolhido numa linha no topo (como ML/Shopee)
  const [summaryOpen, setSummaryOpen] = useState(false);
  const toast = useToast();
  const addOn = useAddOn(items);
  const { payment, protection: protectionSettings } = useStoreSettings();

  const subtotal = items.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const shippingState = deliveryMethod === 'sedex' ? address.state || null : null;
  const { kits: kitPromo } = useCartPromotions(items, shippingState);
  const kitDiscount = Math.min(Math.max(0, subtotal - (policyDiscount || 0)), kitPromo.discount);
  // Inclui o desconto automático e o dos kits, como no resumo do pedido e no valor cobrado
  const baseSubtotalAfterCoupon = Math.max(0, subtotal - couponDiscount - (policyDiscount || 0) - kitDiscount);
  const pixDiscountAmount = paymentMethod === 'pix' ? baseSubtotalAfterCoupon * (payment.pix.discountPercent / 100) : 0;
  // Frete entra depois dos descontos (o desconto do Pix não vale no frete)
  const shippingCost = deliveryMethod === 'sedex' ? shipping.option?.price ?? 0 : 0;
  const protectionCost = protection ? protectionCostFor(subtotal, protectionSettings) : 0;
  const totalAmount = baseSubtotalAfterCoupon - pixDiscountAmount + shippingCost + protectionCost;

  // Como no ML/Shopee: logado com dados completos começa direto na entrega.
  // Decide pelos dados salvos na conta (o formulário é preenchido logo depois), uma vez ao abrir
  const [needsIdentification, setNeedsIdentification] = useState<boolean | null>(null);
  useEffect(() => {
    if (!account || needsIdentification !== null) return;
    setNeedsIdentification(!isCustomerComplete({
      name: account.name || '',
      email: account.email || '',
      cpf: account.cpf || '',
      phone: account.phone || '',
    }));
  }, [account, needsIdentification]);
  const [editingCustomer, setEditingCustomer] = useState(false);

  /* Cartões salvos da conta (só bandeira, final e validade; o token fica no servidor) */
  const [savedCards, setSavedCards] = useState<SavedCard[]>([]);
  const [canSaveCard, setCanSaveCard] = useState(false);
  useEffect(() => {
    if (!account) return;
    let cancelled = false;
    fetch('/api/account/cards', { credentials: 'same-origin' })
      .then((response) => (response.ok ? response.json() : { cards: [] }))
      .then((result: { cards: SavedCard[]; canSave?: boolean }) => {
        if (cancelled) return;
        const cards = result.cards || [];
        setCanSaveCard(result.canSave === true);
        setSavedCards(cards);
        // Como no ML: o último cartão usado já vem escolhido
        if (cards[0] && !cardData.number && !cardData.savedCardId) onUpdateCardData({ ...cardData, savedCardId: cards[0].id });
      })
      .catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);
  const removeSavedCard = async (id: string) => {
    const response = await fetch(`/api/account/cards/${id}`, { method: 'DELETE', credentials: 'same-origin' }).catch(() => null);
    if (response?.ok) setSavedCards((current) => current.filter((card) => card.id !== id));
  };

  const pickupStores = usePickupStores();
  const pickupStore = pickupStores?.find((store) => store.id === pickupStoreId);
  const selectedSavedCard = savedCards.find((card) => card.id === cardData.savedCardId);
  const chosenInstallments = Math.min(Math.max(1, installments), paymentMethod === 'pix' ? 1 : maxInstallmentsFor(baseSubtotalAfterCoupon + shippingCost + protectionCost, payment[paymentMethod]));
  const paymentSummary = paymentMethod === 'pix'
    ? 'Pix'
    : paymentMethod === 'card'
      ? `Cartão de crédito${chosenInstallments > 1 ? ` em ${chosenInstallments}x` : ' à vista'}`
      : chosenInstallments > 1 ? `Boleto em ${chosenInstallments}x (carnê)` : 'Boleto à vista';
  const paymentDetail = paymentMethod === 'card'
    ? (selectedSavedCard
      ? `${selectedSavedCard.brand || 'Cartão'} final ${selectedSavedCard.last4}`
      : cardData.number.length >= 4 ? `Cartão final ${cardData.number.slice(-4)}` : 'Preencha os dados do cartão acima')
    : paymentMethod === 'pix'
      ? 'O QR Code aparece logo depois de finalizar'
      : 'A linha digitável aparece logo depois de finalizar';

  const goToStep = (id: typeof STEPS[number]['id']) => {
    const index = steps.findIndex((step) => step.id === id);
    if (index >= 0) setActiveStep(index);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const steps = needsIdentification === false ? STEPS.filter((step) => step.id !== 'identification') : STEPS;
  const currentStep = steps[Math.min(activeStep, steps.length - 1)].id;
  const stepNumber = (id: typeof STEPS[number]['id']) => steps.findIndex((step) => step.id === id) + 1;

  const checkCustomer = () => {
    // Diz qual campo falta, na ordem da tela
    const missing = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim())
      ? 'Informe um e-mail válido.'
      : customer.name.trim().length < 2
        ? 'Informe seu nome completo.'
        : customer.cpf.replace(/\D/g, '').length !== 11
          ? 'Informe os 11 números do CPF.'
          : customer.phone.replace(/\D/g, '').length < 10 ? 'Informe seu celular com DDD.' : null;
    if (missing) {
      toast.error('Confira seus dados', missing);
      setEditingCustomer(true);
      return false;
    }
    if (!isValidCpf(customer.cpf)) {
      toast.error('CPF inválido', 'Confira os números do CPF para continuar.');
      setEditingCustomer(true);
      return false;
    }
    return true;
  };

  const goToNext = () => {
    if (!checkCustomer()) return;
    if (currentStep === 'delivery' && deliveryMethod === 'sedex') {
      if (!address.cep.trim() || !address.street.trim() || !address.number.trim() || !address.complement?.trim() || !address.city.trim() || !address.state.trim()) {
        toast.error('Endereço incompleto', 'Preencha o endereço de entrega, com número e complemento, antes de continuar.');
        return;
      }
      if (shipping.configured && !shipping.option) {
        toast.error('Escolha o frete', 'Selecione uma opção de entrega dos Correios para continuar.');
        return;
      }
    }
    if (currentStep === 'delivery' && deliveryMethod === 'boutique' && !pickupStoreId) {
      toast.error('Escolha a loja', 'Selecione a loja onde você vai retirar o pedido.');
      return;
    }
    if (currentStep === 'identification') onIdentified();
    setActiveStep((step) => Math.min(step + 1, steps.length - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const finishOrder = () => {
    if (!checkCustomer()) return;
    onCheckout();
  };
  const goToPrev = () => {
    setActiveStep((s) => Math.max(s - 1, 0));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const isLastStep = activeStep >= steps.length - 1;
  const itemCount = items.reduce((acc, item) => acc + item.quantity, 0);
  const formatMoney = (value: number) => `R$ ${value.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}`;

  if (authLoading) {
    return (
      <div className="mx-auto flex min-h-[55vh] w-full max-w-[1440px] items-center justify-center px-4">
        <p className="text-sm font-semibold text-[#4156b8]">Verificando sua conta...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full pb-28 lg:pb-10">
      {/* Main Checkout Workflow Canvas */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 md:px-12 w-full">
        {/* Breadcrumb back to product */}
        <div className="mb-3 sm:mb-4">
          <button
            type="button"
            onClick={onGoBackToProduct}
            className="text-xs text-[#4156b8] hover:text-[#061748] font-semibold flex items-start sm:items-center gap-1 text-left cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">arrow_back</span>
            <span>Voltar para o produto</span>
          </button>
        </div>

        {/* Celular: progresso compacto "Etapa X de N" com barra */}
        <div className="sm:hidden mb-3">
          <div className="flex items-baseline justify-between">
            <span className="text-base font-bold text-[#061748]">{steps[Math.min(activeStep, steps.length - 1)].label}</span>
            <span className="text-xs font-semibold text-[#767680]">Etapa {Math.min(activeStep, steps.length - 1) + 1} de {steps.length}</span>
          </div>
          <div className="mt-2 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
            {steps.map((step, idx) => (
              <span
                key={step.id}
                className={`h-1.5 rounded-full transition-colors duration-300 ${idx <= activeStep ? 'bg-[#4156b8]' : 'bg-[#e0e3e5]'}`}
              />
            ))}
          </div>
        </div>

        {/* Stepper indicator */}
        <div className="hidden sm:block mb-6">
          <div className="flex items-center justify-between max-w-2xl mx-auto w-full">
            {steps.map((step, idx) => {
              const isActive = idx === activeStep;
              const isCompleted = idx < activeStep;
              return (
                <React.Fragment key={step.id}>
                  <div className="flex flex-col items-center gap-1.5 min-w-0 sm:min-w-[80px]">
                    <div
                      className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-sm font-bold transition-all duration-300 ${
                        isActive
                          ? 'bg-[#4156b8] text-white shadow-md scale-110'
                          : isCompleted
                            ? 'bg-[#C4D600] text-[#061748]'
                            : 'bg-[#e8eaed] text-[#9aa0a6]'
                      }`}
                    >
                      {isCompleted ? (
                        <span className="material-symbols-outlined text-[20px]">check</span>
                      ) : (
                        idx + 1
                      )}
                    </div>
                    <span
                      className={`text-[9px] sm:text-[11px] font-semibold tracking-normal sm:tracking-wide uppercase text-center transition-colors duration-300 ${
                        isActive ? 'text-[#4156b8]' : isCompleted ? 'text-[#061748]' : 'text-[#9aa0a6]'
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                  {idx < steps.length - 1 && (
                    <div
                      className={`flex-1 h-0.5 mx-1 sm:mx-2 mb-6 rounded transition-colors duration-300 ${
                        idx < activeStep ? 'bg-[#C4D600]' : 'bg-[#e8eaed]'
                      }`}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Celular: resumo recolhido numa linha; toque para ver itens, cupom e totais */}
        <button
          type="button"
          onClick={() => setSummaryOpen((open) => !open)}
          aria-expanded={summaryOpen}
          className="lg:hidden mb-3 w-full flex items-center gap-3 rounded-2xl border border-[#eceef0] bg-white px-4 py-3 text-left shadow-sm cursor-pointer"
        >
          <span className="material-symbols-outlined text-[22px] text-[#4156b8]">shopping_bag</span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-bold text-[#061748]">Resumo do pedido</span>
            <span className="block text-xs text-[#767680]">
              {itemCount} {itemCount === 1 ? 'item' : 'itens'}{appliedCoupon ? ` · cupom ${appliedCoupon}` : ''}
            </span>
          </span>
          <span className="text-base font-extrabold text-[#061748] whitespace-nowrap">{formatMoney(totalAmount)}</span>
          <span className={`material-symbols-outlined text-[22px] text-[#45464f] transition-transform ${summaryOpen ? 'rotate-180' : ''}`}>expand_more</span>
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
          {/* LEFT COLUMN: Active Step (8 Cols) — altura fixa para evitar pulo de layout entre steps */}
          <div className="lg:col-span-7 xl:col-span-8 flex flex-col gap-6 min-w-0 lg:min-h-[520px]">
            {currentStep === 'identification' && (
              <StepIdentification
                customer={customer}
                onChange={onUpdateCustomer}
                onLogin={account ? undefined : onLogin}
                onSubmit={goToNext}
              />
            )}

            {/* Dados já completos: cartão compacto com "Alterar" no lugar da etapa de identificação */}
            {needsIdentification === false && (
              editingCustomer ? (
                <div className="flex flex-col gap-2">
                  <StepIdentification customer={customer} onChange={onUpdateCustomer} compact />
                  <button
                    type="button"
                    onClick={() => { if (checkCustomer()) setEditingCustomer(false); }}
                    className="self-end px-5 py-2 rounded-full bg-[#061748] text-white text-xs font-bold hover:brightness-125 cursor-pointer"
                  >
                    Salvar dados
                  </button>
                </div>
              ) : (
                <div className="bg-white rounded-2xl border border-[#eceef0] shadow-sm px-4 py-3 sm:px-6 flex items-center gap-3 min-w-0">
                  <span className="material-symbols-outlined text-[22px] text-[#4156b8]">person</span>
                  <div className="flex-1 min-w-0 text-xs leading-5 text-[#45464f]">
                    <p className="text-sm font-bold text-[#061748] truncate">{customer.name}</p>
                    <p className="break-words">CPF {formatCpf(customer.cpf)} · {formatPhone(customer.phone)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingCustomer(true)}
                    className="shrink-0 text-xs font-bold text-[#4156b8] hover:underline cursor-pointer"
                  >
                    Alterar
                  </button>
                </div>
              )
            )}

            {currentStep === 'delivery' && (
              <StepDelivery
                stepNumber={stepNumber('delivery')}
                guest={!account}
                address={address}
                onUpdateAddress={onUpdateAddress}
                deliveryMethod={deliveryMethod}
                onSelectDeliveryMethod={onSelectDeliveryMethod}
                onOpenCepModal={onOpenCepModal}
                items={items}
                pickupStoreId={pickupStoreId}
                onSelectPickupStore={onSelectPickupStore}
                shipping={shipping}
                onChangeShipping={onChangeShipping}
              />
            )}

            {currentStep === 'payment' && (
              <StepPayment
                stepNumber={stepNumber('payment')}
                paymentMethod={paymentMethod}
                onSelectPaymentMethod={onSelectPaymentMethod}
                installments={installments}
                onSelectInstallments={onSelectInstallments}
                cardData={cardData}
                onUpdateCardData={onUpdateCardData}
                savedCards={savedCards}
                canSaveCard={canSaveCard}
                onRemoveSavedCard={removeSavedCard}
                billingAddress={deliveryMethod === 'sedex' ? { cep: address.cep, number: address.number } : { cep: '', number: '' }}
                pixDiscountAmount={pixDiscountAmount}
                totalWithPix={totalAmount}
                totalRegular={baseSubtotalAfterCoupon + shippingCost + protectionCost}
              />
            )}

            {/* Revise e confirme (como no ML): tudo do pedido num lugar, cada parte com "Alterar" */}
            {currentStep === 'payment' && (
              <section className="bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-[#eceef0] flex flex-col gap-3">
                <h2 className="text-base font-bold text-[#061748] flex items-center gap-2">
                  <span className="material-symbols-outlined text-[20px] text-[#4156b8]">fact_check</span>
                  Revise e confirme
                </h2>
                <ReviewRow
                  icon={deliveryMethod === 'boutique' ? 'storefront' : 'local_shipping'}
                  title={deliveryMethod === 'boutique' ? 'Retirada na loja' : 'Entrega pelos Correios'}
                  detail={deliveryMethod === 'boutique'
                    ? (pickupStore ? `${pickupStore.label}${pickupStore.address ? ` · ${pickupStore.address}` : ''}` : 'Loja escolhida')
                    : `${address.street}, ${address.number}${address.complement ? ` - ${address.complement}` : ''} · ${address.city}/${address.state} · CEP ${address.cep}`}
                  onChange={() => goToStep('delivery')}
                />
                <ReviewRow
                  icon={paymentMethod === 'pix' ? 'qr_code_2' : paymentMethod === 'card' ? 'credit_card' : 'barcode'}
                  title={paymentSummary}
                  detail={paymentDetail}
                />
                <ReviewRow
                  icon="person"
                  title={customer.name}
                  detail={`CPF ${formatCpf(customer.cpf)} · ${formatPhone(customer.phone)} · ${customer.email}`}
                  onChange={() => (needsIdentification ? goToStep('identification') : setEditingCustomer(true))}
                />
                <div className="flex items-baseline justify-between border-t border-[#eceef0] pt-3">
                  <span className="text-sm font-semibold text-[#45464f]">Total{paymentMethod === 'pix' ? ' no Pix' : ''}</span>
                  <span className="text-xl font-black text-[#061748]">{formatMoney(totalAmount)}</span>
                </div>
              </section>
            )}

            {/* Navigation buttons — no celular ficam na barra fixa do rodapé */}
            <div className="hidden lg:flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={goToPrev}
                disabled={activeStep === 0}
                className={`flex items-center gap-1.5 px-5 py-2.5 rounded-lg text-sm font-semibold transition-all duration-200 ${
                  activeStep === 0
                    ? 'text-[#c0c4ca] cursor-not-allowed'
                    : 'text-[#4156b8] hover:bg-[#f0f2ff] cursor-pointer'
                }`}
              >
                <span className="material-symbols-outlined text-[18px]">arrow_back</span>
                Voltar
              </button>

              {!isLastStep ? (
                <button
                  type="button"
                  onClick={goToNext}
                  className="flex items-center gap-1.5 px-6 py-2.5 rounded-lg bg-[#4156b8] text-white text-sm font-bold hover:bg-[#3344a0] transition-colors duration-200 cursor-pointer shadow-sm"
                >
                  Próximo
                  <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={finishOrder}
                  disabled={isSubmitting}
                  className="flex items-center gap-1.5 px-6 py-2.5 rounded-lg bg-[#C4D600] text-[#061748] text-sm font-black hover:bg-[#b3c400] transition-colors duration-200 cursor-pointer shadow-sm disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? 'Processando...' : 'Finalizar Compra'}
                  {!isSubmitting && <span className="material-symbols-outlined text-[18px]">shopping_bag</span>}
                </button>
              )}
            </div>
            {/* Celular: sugestão abaixo da etapa (no computador fica dentro do resumo) */}
            {addOn && !isSubmitting && (
              <AddOnOffer
                product={addOn}
                items={items}
                productsTotal={baseSubtotalAfterCoupon}
                pixPercent={paymentMethod === 'pix' ? payment.pix.discountPercent : 0}
                onAdd={onAddItem}
                className="lg:hidden"
              />
            )}
          </div>

          {/* RIGHT COLUMN: Sticky Order Summary (4 Cols). No celular aparece no topo só quando aberto */}
          <div className={`${summaryOpen ? 'block' : 'hidden'} order-first lg:contents`}>
            <OrderSummary
              items={items}
              onUpdateQuantity={onUpdateQuantity}
              onAddItem={onAddItem}
              paymentMethod={paymentMethod}
              deliveryMethod={deliveryMethod}
              appliedCoupon={appliedCoupon}
              onApplyCoupon={onApplyCoupon}
              couponDiscount={couponDiscount}
              policyDiscount={policyDiscount}
              shippingState={shippingState}
              shipping={shipping}
              protection={protection}
              onToggleProtection={onToggleProtection}
              onCheckout={finishOrder}
              isSubmitting={isSubmitting}
              onOpenLensCustomizer={onOpenLensCustomizer}
              canCheckout={isLastStep}
            />
          </div>
        </div>
      </div>

      {/* Celular: barra fixa com total e botão da etapa */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#eceef0] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(6,23,72,0.08)]">
        <div className="flex items-center gap-3">
          {activeStep > 0 && (
            <button
              type="button"
              onClick={goToPrev}
              aria-label="Voltar etapa"
              className="shrink-0 w-11 h-11 rounded-full border border-[#e0e3e5] flex items-center justify-center text-[#4156b8] cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">arrow_back</span>
            </button>
          )}
          <div className="flex flex-col leading-tight min-w-0">
            <span className="text-[11px] text-[#767680]">{paymentMethod === 'pix' ? 'Total no Pix' : 'Total'}</span>
            <span className="text-lg font-black text-[#061748] whitespace-nowrap">{formatMoney(totalAmount)}</span>
          </div>
          {isLastStep ? (
            <button
              type="button"
              onClick={finishOrder}
              disabled={isSubmitting}
              className="flex-1 h-12 rounded-full bg-[#C4D600] text-[#061748] text-sm font-black flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? 'Processando...' : 'Confirmar compra'}
              {!isSubmitting && <span className="material-symbols-outlined text-[18px]">lock</span>}
            </button>
          ) : (
            <button
              type="button"
              onClick={goToNext}
              className="flex-1 h-12 rounded-full bg-[#061748] text-white text-sm font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer"
            >
              Continuar
              <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
