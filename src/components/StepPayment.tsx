import React from 'react';
import { CustomSelect } from './CustomSelect';
import { PaymentMethod } from '../types';
import { maxInstallmentsFor, useStoreSettings } from '../lib/storeSettings';

/* Cartão digitado no checkout da loja: fica só na memória e vai direto para a cobrança (não é salvo) */
export interface CardFormData {
  number: string;
  holderName: string;
  expiry: string;
  ccv: string;
  postalCode: string;
  addressNumber: string;
  /* Cartão salvo escolhido ('' = digitar um cartão) e pedido para salvar o novo */
  savedCardId: string;
  saveCard: boolean;
}

export const EMPTY_CARD: CardFormData = { number: '', holderName: '', expiry: '', ccv: '', postalCode: '', addressNumber: '', savedCardId: '', saveCard: false };

export interface SavedCard {
  id: string;
  brand: string;
  last4: string;
  holderName: string;
  expiry: string;
}

const luhnValid = (digits: string) => {
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
};

export const validateCardForm = (card: CardFormData, address: { cep: string; number: string }) => {
  if (card.savedCardId) return null;
  const digits = card.number.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19 || !luhnValid(digits)) return 'O número do cartão parece incorreto.';
  if (card.holderName.trim().length < 3) return 'Informe o nome impresso no cartão.';
  const [month, year] = card.expiry.split('/').map(Number);
  const now = new Date();
  const expired = !month || month > 12 || !year || 2000 + year < now.getFullYear()
    || (2000 + year === now.getFullYear() && month < now.getMonth() + 1);
  if (expired) return 'Confira a validade do cartão (MM/AA).';
  if (!/^\d{3,4}$/.test(card.ccv)) return 'Informe o código de segurança (CVV).';
  if ((card.postalCode || address.cep).replace(/\D/g, '').length !== 8 || !(card.addressNumber || address.number).trim()) {
    return 'Informe o CEP e o número do endereço da fatura do cartão.';
  }
  return null;
};

const formatCardNumber = (value: string) => value.replace(/\D/g, '').slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 ');
const formatExpiry = (value: string) => {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
};
const formatCep = (value: string) => {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
};

const cardInputCls = 'w-full bg-white px-4 py-2.5 rounded-full text-sm text-[#191c1e] focus:outline-none focus:ring-2 focus:ring-[#4156b8]/40 border border-[#e0e3e5] font-medium';

interface StepPaymentProps {
  stepNumber?: number;
  paymentMethod: PaymentMethod;
  onSelectPaymentMethod: (method: PaymentMethod) => void;
  installments: number;
  onSelectInstallments: (installments: number) => void;
  cardData: CardFormData;
  onUpdateCardData: (card: CardFormData) => void;
  savedCards: SavedCard[];
  /** Só com a tokenização de cartão liberada no Asaas */
  canSaveCard?: boolean;
  onRemoveSavedCard: (id: string) => Promise<void>;
  billingAddress: { cep: string; number: string };
  pixDiscountAmount: number;
  totalWithPix: number;
  totalRegular: number;
}

const brl = (value: number) => value.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.');

/* Os dados de pagamento (cartão, QR Code do Pix e boleto) são informados na página segura do Asaas,
   aberta logo após finalizar o pedido. Aqui o cliente escolhe a forma e as parcelas. */
export const StepPayment: React.FC<StepPaymentProps> = ({
  stepNumber = 3,
  paymentMethod,
  onSelectPaymentMethod,
  installments,
  onSelectInstallments,
  cardData,
  onUpdateCardData,
  savedCards,
  canSaveCard = false,
  onRemoveSavedCard,
  billingAddress,
  pixDiscountAmount,
  totalRegular
}) => {
  const setCard = (patch: Partial<CardFormData>) => onUpdateCardData({ ...cardData, ...patch });
  const removeSavedCard = async (id: string) => {
    if (!window.confirm('Remover este cartão salvo?')) return;
    await onRemoveSavedCard(id);
    if (cardData.savedCardId === id) setCard({ savedCardId: '' });
  };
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
          {stepNumber}
        </span>
        <div>
          <h2 className="text-xl text-[#061748] font-semibold tracking-tight">
            Forma de Pagamento
          </h2>
          <p className="text-xs text-[#45464f] mt-0.5">
            Transação 100% segura, sem sair da loja.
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
          <span>Pix</span>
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
            Ao finalizar, o QR Code e o código Pix Copia e Cola aparecem aqui mesmo.
            A confirmação é automática e o pedido segue para a produção assim que o Pix é pago.
          </p>
          {secureNote}
        </div>
      )}

      {/* Credit Card Content Panel */}
      {paymentMethod === 'card' && (
        <div className="bg-[#f2f4f6] p-4 sm:p-6 rounded-xl flex flex-col gap-3 border border-[#e0e3e5] animate-fadeIn">
          {savedCards.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-[#45464f]">Seus cartões</span>
              {savedCards.map((saved) => (
                <label
                  key={saved.id}
                  className={`flex items-center gap-3 rounded-xl border bg-white px-4 py-3 cursor-pointer min-w-0 ${
                    cardData.savedCardId === saved.id ? 'border-[#4156b8] ring-2 ring-[#4156b8]/20' : 'border-[#e0e3e5]'
                  }`}
                >
                  <input
                    type="radio"
                    name="saved-card"
                    checked={cardData.savedCardId === saved.id}
                    onChange={() => setCard({ savedCardId: saved.id })}
                    className="accent-[#4156b8]"
                  />
                  <span className="material-symbols-outlined text-[22px] text-[#061748]">credit_card</span>
                  <span className="flex-1 min-w-0 text-sm text-[#191c1e]">
                    <strong className="font-bold">{saved.brand || 'Cartão'}</strong> final {saved.last4}
                    {saved.expiry && <span className="block text-[11px] text-[#767680]">Validade {saved.expiry}</span>}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => { e.preventDefault(); void removeSavedCard(saved.id); }}
                    className="shrink-0 text-[11px] font-semibold text-[#767680] hover:text-red-700 cursor-pointer"
                  >
                    Remover
                  </button>
                </label>
              ))}
              <label
                className={`flex items-center gap-3 rounded-xl border bg-white px-4 py-3 cursor-pointer ${
                  !cardData.savedCardId ? 'border-[#4156b8] ring-2 ring-[#4156b8]/20' : 'border-[#e0e3e5]'
                }`}
              >
                <input
                  type="radio"
                  name="saved-card"
                  checked={!cardData.savedCardId}
                  onChange={() => setCard({ savedCardId: '' })}
                  className="accent-[#4156b8]"
                />
                <span className="material-symbols-outlined text-[22px] text-[#4156b8]">add_card</span>
                <span className="text-sm font-semibold text-[#191c1e]">Usar outro cartão</span>
              </label>
            </div>
          )}
          {!cardData.savedCardId && (
          <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2 flex flex-col gap-1">
              <label htmlFor="card-number" className="text-xs font-semibold text-[#45464f]">Número do cartão</label>
              <input
                id="card-number"
                type="text"
                inputMode="numeric"
                autoComplete="cc-number"
                placeholder="0000 0000 0000 0000"
                value={formatCardNumber(cardData.number)}
                onChange={(e) => setCard({ number: e.target.value.replace(/\D/g, '').slice(0, 19) })}
                className={cardInputCls}
              />
            </div>
            <div className="sm:col-span-2 flex flex-col gap-1">
              <label htmlFor="card-holder" className="text-xs font-semibold text-[#45464f]">Nome impresso no cartão</label>
              <input
                id="card-holder"
                type="text"
                autoComplete="cc-name"
                placeholder="Como está no cartão"
                value={cardData.holderName}
                onChange={(e) => setCard({ holderName: e.target.value.toUpperCase().slice(0, 80) })}
                className={`${cardInputCls} uppercase`}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="card-expiry" className="text-xs font-semibold text-[#45464f]">Validade</label>
                <input
                  id="card-expiry"
                  type="text"
                  inputMode="numeric"
                  autoComplete="cc-exp"
                  placeholder="MM/AA"
                  value={cardData.expiry}
                  onChange={(e) => setCard({ expiry: formatExpiry(e.target.value) })}
                  className={`${cardInputCls} text-center`}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="card-ccv" className="text-xs font-semibold text-[#45464f]">CVV</label>
                {/* type text: campo de senha faz o navegador preencher a senha salva da conta no CVV */}
                <input
                  id="card-ccv"
                  name="cc-csc"
                  type="text"
                  inputMode="numeric"
                  autoComplete="cc-csc"
                  placeholder="123"
                  value={cardData.ccv}
                  onChange={(e) => setCard({ ccv: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                  className={`${cardInputCls} text-center`}
                />
              </div>
            </div>
            <div className="grid grid-cols-[1fr_6rem] gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="card-cep" className="text-xs font-semibold text-[#45464f]">CEP da fatura</label>
                <input
                  id="card-cep"
                  type="text"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  placeholder={billingAddress.cep || '00000-000'}
                  value={formatCep(cardData.postalCode)}
                  onChange={(e) => setCard({ postalCode: e.target.value.replace(/\D/g, '').slice(0, 8) })}
                  className={cardInputCls}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="card-address-number" className="text-xs font-semibold text-[#45464f]">Número</label>
                <input
                  id="card-address-number"
                  type="text"
                  placeholder={billingAddress.number || 'Nº'}
                  value={cardData.addressNumber}
                  onChange={(e) => setCard({ addressNumber: e.target.value.slice(0, 20) })}
                  className={cardInputCls}
                />
              </div>
            </div>
          </div>
          {billingAddress.cep && (
            <p className="text-[11px] text-[#767680]">Deixe o CEP e o número em branco para usar os do endereço de entrega.</p>
          )}
          {canSaveCard && (
          <label className="flex items-start gap-2 text-xs text-[#45464f] cursor-pointer">
            <input
              type="checkbox"
              checked={cardData.saveCard}
              onChange={(e) => setCard({ saveCard: e.target.checked })}
              className="mt-0.5 accent-[#4156b8]"
            />
            <span>
              <strong className="text-[#061748]">Salvar este cartão para as próximas compras.</strong>{' '}
              Guardamos só um código seguro do processador de pagamento, nunca o número completo nem o CVV.
            </span>
          </label>
          )}
          </>
          )}
          {installmentsSelect}
          {rulesNote(card, cardMax) && <p className="text-[11px] text-[#767680]">{rulesNote(card, cardMax)}</p>}
          <p className="text-xs text-[#45464f] leading-relaxed">
            {cardData.savedCardId
              ? 'O cartão salvo é cobrado ao finalizar o pedido.'
              : 'O cartão é cobrado ao finalizar o pedido. Os dados vão criptografados direto para o processamento e não ficam guardados na loja.'}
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
            Ao finalizar, a linha digitável e o PDF do boleto aparecem aqui mesmo.
            O {selectedInstallments > 1 ? 'primeiro boleto vence' : 'boleto vence'} em {boleto.dueDays} {boleto.dueDays === 1 ? 'dia' : 'dias'} e a compensação leva até 2 dias úteis.
            A montagem óptica começa após a confirmação do pagamento.
          </p>
          {secureNote}
        </div>
      )}
    </section>
  );
};
