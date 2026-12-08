import React from 'react';
import { CustomSelect } from './CustomSelect';
import { PaymentMethod } from '../types';
import { maxInstallmentsFor, useStoreSettings } from '../lib/storeSettings';

interface StepPaymentProps {
  paymentMethod: PaymentMethod;
  onSelectPaymentMethod: (method: PaymentMethod) => void;
  installments: number;
  onSelectInstallments: (installments: number) => void;
  pixDiscountAmount: number;
  totalWithPix: number;
  totalRegular: number;
}

const brl = (value: number) => value.toFixed(2).replace('.', ',');

/* Os dados de pagamento (cartão, QR Code do Pix e boleto) são informados na página segura do Asaas,
   aberta logo após finalizar o pedido. Aqui o cliente escolhe a forma e as parcelas. */
export const StepPayment: React.FC<StepPaymentProps> = ({
  paymentMethod,
  onSelectPaymentMethod,
  installments,
  onSelectInstallments,
  pixDiscountAmount,
  totalRegular
}) => {
  const settings = useStoreSettings();
  const { pix, card, boleto } = settings.payment;
  const cardMax = maxInstallmentsFor(totalRegular, card);
  const boletoMax = maxInstallmentsFor(totalRegular, boleto);
  const currentMax = paymentMethod === 'card' ? cardMax : paymentMethod === 'boleto' ? boletoMax : 1;
  const selectedInstallments = Math.min(Math.max(1, installments), currentMax);

  const installmentOptions = Array.from({ length: currentMax }, (_, index) => currentMax - index).map((count) => ({
    value: String(count),
    label: count === 1
      ? `1x de R$ ${brl(totalRegular)} à vista`
      : `${count}x de R$ ${brl(totalRegular / count)} sem juros (Total: R$ ${brl(totalRegular)})`,
  }));

  const installmentsSelect = currentMax > 1 && (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold text-[#45464f]">Opções de Parcelamento</label>
      <CustomSelect
        aria-label="Opções de Parcelamento"
        value={String(selectedInstallments)}
        onChange={(value) => onSelectInstallments(Number(value))}
        className="w-full bg-white px-4 py-2.5 rounded-full text-sm text-[#191c1e] focus:outline-none focus:ring-2 focus:ring-[#4156b8]/40 cursor-pointer border border-[#e0e3e5] font-medium"
        options={installmentOptions}
      />
    </div>
  );

  const rulesNote = (rules: typeof card, max: number) => {
    if (rules.maxInstallments <= 1) return null;
    if (totalRegular < rules.minOrderValue) return `Parcelamento disponível para pedidos a partir de R$ ${brl(rules.minOrderValue)}.`;
    if (max < rules.maxInstallments) return `Parcela mínima de R$ ${brl(rules.minInstallmentValue)}.`;
    return null;
  };

  const secureNote = (
    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#4156b8]">
      <span className="material-symbols-outlined text-[16px]">lock</span>
      <span>Pagamento processado com segurança pelo Asaas</span>
    </div>
  );

  return (
    <section className="bg-white p-4 sm:p-6 md:p-8 rounded-2xl shadow-sm border border-[#eceef0] flex flex-col gap-4">
      {/* Title */}
      <div className="flex items-center gap-3">
        <span className="w-8 h-8 rounded-full bg-[#061748] text-white text-xs flex items-center justify-center font-bold">
          4
        </span>
        <div>
          <h2 className="text-xl text-[#061748] font-semibold tracking-tight">
            Forma de Pagamento
          </h2>
          <p className="text-xs text-[#45464f] mt-0.5">
            Escolha como pagar. Você conclui o pagamento na página segura do Asaas.
          </p>
        </div>
      </div>

      {/* Payment Tabs */}
      {/* Celular: opções grandes empilhadas (como nos marketplaces); a partir do tablet: abas em pílula */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 sm:bg-[#f2f4f6] sm:p-1.5 sm:rounded-full">
        {/* Pix Button */}
        {pix.enabled && (
        <button
          type="button"
          onClick={() => onSelectPaymentMethod('pix')}
          className={`flex-1 py-3.5 sm:py-2.5 px-4 rounded-xl sm:rounded-full border sm:border-0 text-sm sm:text-xs font-bold transition-all flex items-center justify-start sm:justify-center gap-2 cursor-pointer ${
            paymentMethod === 'pix'
              ? 'bg-[#061748] border-[#061748] text-white shadow-sm'
              : 'bg-white sm:bg-transparent border-[#e0e3e5] text-[#45464f] hover:text-[#191c1e]'
          }`}
        >
          <span className="material-symbols-outlined text-[18px]">qr_code_2</span>
          <span>Pix Instantâneo</span>
          {pix.discountPercent > 0 && (
            <span className="bg-[#F7915E] text-white text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full font-bold">
              {pix.discountPercent}% OFF
            </span>
          )}
        </button>
        )}

        {/* Card Button */}
        {card.enabled && (
        <button
          type="button"
          onClick={() => onSelectPaymentMethod('card')}
          className={`flex-1 py-3.5 sm:py-2.5 px-4 rounded-xl sm:rounded-full border sm:border-0 text-sm sm:text-xs font-bold transition-all flex items-center justify-start sm:justify-center gap-2 cursor-pointer ${
            paymentMethod === 'card'
              ? 'bg-[#061748] border-[#061748] text-white shadow-sm'
              : 'bg-white sm:bg-transparent border-[#e0e3e5] text-[#45464f] hover:text-[#191c1e]'
          }`}
        >
          <span className="material-symbols-outlined text-[18px]">credit_card</span>
          <span>Cartão de Crédito</span>
          {cardMax > 1 && <span className="font-normal text-[11px] text-[#7481b7]">(em até {cardMax}x)</span>}
        </button>
        )}

        {/* Boleto Button */}
        {boleto.enabled && (
        <button
          type="button"
          onClick={() => onSelectPaymentMethod('boleto')}
          className={`flex-1 py-3.5 sm:py-2.5 px-4 rounded-xl sm:rounded-full border sm:border-0 text-sm sm:text-xs font-bold transition-all flex items-center justify-start sm:justify-center gap-2 cursor-pointer ${
            paymentMethod === 'boleto'
              ? 'bg-[#061748] border-[#061748] text-white shadow-sm'
              : 'bg-white sm:bg-transparent border-[#e0e3e5] text-[#45464f] hover:text-[#191c1e]'
          }`}
        >
          <span className="material-symbols-outlined text-[18px]">barcode</span>
          <span>Boleto</span>
          {boletoMax > 1 && <span className="font-normal text-[11px] text-[#7481b7]">(em até {boletoMax}x)</span>}
        </button>
        )}
      </div>

      {/* PIX Content Panel */}
      {paymentMethod === 'pix' && (
        <div className="bg-[#f2f4f6] p-4 sm:p-6 rounded-xl flex flex-col gap-2 border border-[#e0e3e5] animate-fadeIn">
          {pixDiscountAmount > 0 && (
            <span className="text-sm font-bold text-[#061748] flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[20px] text-[#F7915E]">savings</span>
              <span>Você economiza R$ {brl(pixDiscountAmount)} pagando no Pix!</span>
            </span>
          )}
          <p className="text-xs text-[#45464f] leading-relaxed">
            Ao finalizar, abrimos a página de pagamento com o QR Code e o código Pix Copia e Cola.
            A confirmação é automática e o pedido segue para a produção assim que o Pix é pago.
          </p>
          {secureNote}
        </div>
      )}

      {/* Credit Card Content Panel */}
      {paymentMethod === 'card' && (
        <div className="bg-[#f2f4f6] p-4 sm:p-6 rounded-xl flex flex-col gap-3 border border-[#e0e3e5] animate-fadeIn">
          {installmentsSelect}
          {rulesNote(card, cardMax) && <p className="text-[11px] text-[#767680]">{rulesNote(card, cardMax)}</p>}
          <p className="text-xs text-[#45464f] leading-relaxed">
            Ao finalizar, você informa os dados do cartão na página segura do Asaas. A loja não recebe nem guarda os dados do seu cartão.
          </p>
          {secureNote}
        </div>
      )}

      {/* Boleto Panel */}
      {paymentMethod === 'boleto' && (
        <div className="bg-[#f2f4f6] p-4 sm:p-6 rounded-xl flex flex-col gap-3 border border-[#e0e3e5] animate-fadeIn">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[22px] text-[#061748]">barcode_scanner</span>
            <span className="text-sm font-bold text-[#061748]">
              {selectedInstallments > 1 ? `Carnê com ${selectedInstallments} boletos mensais` : 'Boleto Bancário à Vista'}
            </span>
          </div>
          {installmentsSelect}
          {rulesNote(boleto, boletoMax) && <p className="text-[11px] text-[#767680]">{rulesNote(boleto, boletoMax)}</p>}
          <p className="text-xs text-[#45464f] leading-relaxed">
            O {selectedInstallments > 1 ? 'primeiro boleto vence' : 'boleto vence'} em {boleto.dueDays} {boleto.dueDays === 1 ? 'dia' : 'dias'} e a compensação leva até 2 dias úteis.
            A montagem óptica começa após a confirmação do pagamento.
          </p>
          {secureNote}
        </div>
      )}
    </section>
  );
};
