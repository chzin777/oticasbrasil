import React, { useState } from 'react';
import { CheckoutAccount, type AccountUser } from '../components/CheckoutAccount';
import { useToast } from '../components/ToastContext';
import { StepIdentification } from '../components/StepIdentification';
import { StepDelivery } from '../components/StepDelivery';
import { StepPrescription } from '../components/StepPrescription';
import { CardFormData, StepPayment } from '../components/StepPayment';
import { OrderSummary } from '../components/OrderSummary';
import { useStoreSettings } from '../lib/storeSettings';
import {
  CustomerData,
  AddressData,
  OrderItem,
  PaymentMethod,
  DeliveryMethod,
  PrescriptionData
} from '../types';

const STEPS = [
  { id: 'identification', label: 'Identificação' },
  { id: 'delivery', label: 'Entrega' },
  { id: 'prescription', label: 'Receita' },
  { id: 'payment', label: 'Pagamento' },
] as const;

interface CheckoutPageProps {
  customer: CustomerData;
  onUpdateCustomer: (updated: Partial<CustomerData>) => void;
  address: AddressData;
  onUpdateAddress: (updated: AddressData) => void;
  deliveryMethod: DeliveryMethod;
  onSelectDeliveryMethod: (method: DeliveryMethod) => void;
  pickupStoreId: string | null;
  onSelectPickupStore: (storeId: string | null) => void;
  prescription: PrescriptionData;
  onUpdatePrescription: (updated: Partial<PrescriptionData>) => void;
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
  onCheckout: () => void;
  isSubmitting: boolean;
  onOpenCepModal: () => void;
  onOpenSupportModal: () => void;
  onOpenLensCustomizer: () => void;
  onGoBackToProduct: () => void;
  account: AccountUser | null;
  authLoading: boolean;
  onAuthenticated: (user: AccountUser) => void;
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
  prescription,
  onUpdatePrescription,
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
  onCheckout,
  isSubmitting,
  onOpenCepModal,
  onOpenSupportModal,
  onOpenLensCustomizer,
  onGoBackToProduct,
  account,
  authLoading,
  onAuthenticated,
}) => {
  const [activeStep, setActiveStep] = useState(0);
  // Celular: resumo do pedido começa recolhido numa linha no topo (como ML/Shopee)
  const [summaryOpen, setSummaryOpen] = useState(false);
  const toast = useToast();
  const { payment } = useStoreSettings();

  const subtotal = items.reduce((acc, item) => acc + item.price * item.quantity, 0);
  // Inclui o desconto automático, como no resumo do pedido e no valor cobrado
  const baseSubtotalAfterCoupon = Math.max(0, subtotal - couponDiscount - (policyDiscount || 0));
  const pixDiscountAmount = paymentMethod === 'pix' ? baseSubtotalAfterCoupon * (payment.pix.discountPercent / 100) : 0;
  const totalAmount = baseSubtotalAfterCoupon - pixDiscountAmount;

  const goToNext = () => {
    if (activeStep === 0) {
      if (!customer.name.trim() || !customer.email.trim() || customer.cpf.replace(/\D/g, '').length !== 11 || customer.phone.replace(/\D/g, '').length < 10) {
        toast.error('Confira seus dados', 'Informe nome, CPF e telefone válidos para continuar.');
        return;
      }
    }
    if (activeStep === 1 && deliveryMethod === 'sedex') {
      if (!address.cep.trim() || !address.street.trim() || !address.number.trim() || !address.city.trim() || !address.state.trim()) {
        toast.error('Endereço incompleto', 'Preencha o endereço de entrega antes de continuar.');
        return;
      }
    }
    if (activeStep === 1 && deliveryMethod === 'boutique' && !pickupStoreId) {
      toast.error('Escolha a loja', 'Selecione a loja onde você vai retirar o pedido.');
      return;
    }
    setActiveStep((step) => Math.min(step + 1, STEPS.length - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const goToPrev = () => {
    setActiveStep((s) => Math.max(s - 1, 0));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const isLastStep = activeStep === STEPS.length - 1;
  const itemCount = items.reduce((acc, item) => acc + item.quantity, 0);
  const formatMoney = (value: number) => `R$ ${value.toFixed(2).replace('.', ',')}`;

  if (authLoading) {
    return (
      <div className="mx-auto flex min-h-[55vh] w-full max-w-[1440px] items-center justify-center px-4">
        <p className="text-sm font-semibold text-[#4156b8]">Verificando sua conta...</p>
      </div>
    );
  }

  if (!account) {
    return (
      <div className="mx-auto flex min-h-[55vh] w-full max-w-[1440px] items-center justify-center px-4 py-10">
        <CheckoutAccount onAuthenticated={onAuthenticated} />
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

        {/* Celular: progresso compacto "Etapa X de 4" com barra */}
        <div className="sm:hidden mb-3">
          <div className="flex items-baseline justify-between">
            <span className="text-base font-bold text-[#061748]">{STEPS[activeStep].label}</span>
            <span className="text-xs font-semibold text-[#767680]">Etapa {activeStep + 1} de {STEPS.length}</span>
          </div>
          <div className="mt-2 grid grid-cols-4 gap-1.5">
            {STEPS.map((step, idx) => (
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
            {STEPS.map((step, idx) => {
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
                  {idx < STEPS.length - 1 && (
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
            {activeStep === 0 && (
              <StepIdentification
                customer={customer}
                onChange={onUpdateCustomer}
              />
            )}

            {activeStep === 1 && (
              <StepDelivery
                address={address}
                onUpdateAddress={onUpdateAddress}
                deliveryMethod={deliveryMethod}
                onSelectDeliveryMethod={onSelectDeliveryMethod}
                onOpenCepModal={onOpenCepModal}
                items={items}
                pickupStoreId={pickupStoreId}
                onSelectPickupStore={onSelectPickupStore}
              />
            )}

            {activeStep === 2 && (
              <StepPrescription
                prescription={prescription}
                onChange={onUpdatePrescription}
              />
            )}

            {activeStep === 3 && (
              <StepPayment
                paymentMethod={paymentMethod}
                onSelectPaymentMethod={onSelectPaymentMethod}
                installments={installments}
                onSelectInstallments={onSelectInstallments}
                cardData={cardData}
                onUpdateCardData={onUpdateCardData}
                billingAddress={deliveryMethod === 'sedex' ? { cep: address.cep, number: address.number } : { cep: '', number: '' }}
                pixDiscountAmount={pixDiscountAmount}
                totalWithPix={totalAmount}
                totalRegular={baseSubtotalAfterCoupon}
              />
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

              {activeStep < STEPS.length - 1 ? (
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
                  onClick={onCheckout}
                  disabled={isSubmitting}
                  className="flex items-center gap-1.5 px-6 py-2.5 rounded-lg bg-[#C4D600] text-[#061748] text-sm font-black hover:bg-[#b3c400] transition-colors duration-200 cursor-pointer shadow-sm disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? 'Processando...' : 'Finalizar Compra'}
                  {!isSubmitting && <span className="material-symbols-outlined text-[18px]">shopping_bag</span>}
                </button>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: Sticky Order Summary (4 Cols). No celular aparece no topo só quando aberto */}
          <div className={`${summaryOpen ? 'block' : 'hidden'} order-first lg:contents`}>
            <OrderSummary
              items={items}
              paymentMethod={paymentMethod}
              deliveryMethod={deliveryMethod}
              appliedCoupon={appliedCoupon}
              onApplyCoupon={onApplyCoupon}
              couponDiscount={couponDiscount}
              policyDiscount={policyDiscount}
              onCheckout={onCheckout}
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
              onClick={onCheckout}
              disabled={isSubmitting}
              className="flex-1 h-12 rounded-full bg-[#C4D600] text-[#061748] text-sm font-black flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? 'Processando...' : 'Finalizar pedido'}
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
