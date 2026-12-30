import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { PaymentInfo, PaymentInstructions } from './PaymentInstructions';
import { GuestAccountOffer } from './GuestAccountOffer';
import { PurchaseFireworks } from './PurchaseFireworks';
import type { AccountUser } from './CheckoutAccount';
import { CustomerData, AddressData, OrderItem, PaymentMethod } from '../types';

const methodLabel: Record<PaymentMethod, string> = { pix: 'Pix', card: 'Cartão de crédito', boleto: 'Boleto' };

interface OrderSuccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderId: string | null;
  payment?: PaymentInfo | null;
  installments?: number;
  customer: CustomerData;
  address: AddressData;
  items: OrderItem[];
  paymentMethod: PaymentMethod;
  totalAmount: number;
  pickup?: boolean;
  pickupLabel?: string | null;
  /* Compra sem cadastro: oferece criar a senha e fala do link por e-mail */
  guest?: boolean;
  onAccountCreated?: (user: AccountUser) => void;
}

export const OrderSuccessModal: React.FC<OrderSuccessModalProps> = ({
  isOpen,
  onClose,
  orderId,
  payment = null,
  installments = 1,
  customer,
  address,
  items,
  paymentMethod,
  totalAmount,
  pickup = false,
  pickupLabel = null,
  guest = false,
  onAccountCreated,
}) => {
  // Criou a conta nesta janela: o pedido passou para Minhas compras
  const [accountCreated, setAccountCreated] = useState(false);
  useEffect(() => { setAccountCreated(false); }, [orderId]);
  const byLink = guest && !accountCreated;
  const [paid, setPaid] = useState(false);
  const isPaid = paid || payment?.paymentStatus === 'paid';
  useEffect(() => {
    if (!isOpen) setPaid(false);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 }
      });
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const orderNumber = orderId ? orderId.slice(0, 8).toUpperCase() : 'PENDENTE';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
      {/* Cartão já chega aprovado; no Pix, os fogos do pagamento saem de PaymentInstructions quando ele cai */}
      <PurchaseFireworks text={payment?.paymentStatus === 'paid' ? 'Pagamento aprovado!' : undefined} />
      <div className="bg-white w-full max-w-2xl rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden border border-[#c6c5d0]/30 max-h-[calc(100dvh-1rem)] sm:max-h-[92vh] flex flex-col">
        {/* Modal Header */}
        <div className="bg-[#061748] text-white p-4 sm:p-6 relative">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer transition-colors"
          >
            ✕
          </button>
          <div className="flex items-center gap-3 pr-8 min-w-0">
            <div className="w-12 h-12 rounded-full bg-[#dbee2c] text-[#061748] flex items-center justify-center font-bold">
              <span className="material-symbols-outlined text-[28px]">check_circle</span>
            </div>
            <div>
              <span className="text-xs uppercase tracking-widest text-[#dbee2c] font-bold">
                {isPaid ? 'Pedido confirmado • pagamento aprovado' : 'Pedido registrado • pagamento pendente'}
              </span>
              <h2 className="text-xl md:text-2xl font-bold tracking-tight">
                Obrigado, {customer.name.split(' ')[0]}!
              </h2>
              <p className="text-xs text-[#b6c4fe] mt-0.5 break-words">
                Pedido #{orderNumber} • {byLink ? 'Enviamos o link para' : 'Conta:'} {customer.email}
              </p>
            </div>
          </div>
        </div>

        {/* Modal Scroll Content */}
        <div className="p-4 sm:p-6 overflow-y-auto flex flex-col gap-5 sm:gap-6">
          {/* Pagamento no próprio checkout: QR Code do Pix, boleto ou cartão aprovado */}
          {payment && orderId && (
            <div className="flex flex-col gap-2">
              <p className="text-xs text-[#45464f]">
                {methodLabel[paymentMethod]}{installments > 1 ? ` em ${installments}x` : ''} • <strong className="text-[#061748]">R$ {totalAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
              </p>
              <PaymentInstructions orderId={orderId} initial={payment} onPaid={() => setPaid(true)} />
            </div>
          )}

          {guest && <GuestAccountOffer key={orderId} customer={customer} onCreated={(user) => { setAccountCreated(true); onAccountCreated?.(user); }} />}

          {/* Andamento do pedido */}
          <div className="bg-[#f2f4f6] p-4 rounded-2xl border border-[#e0e3e5]">
            <h4 className="text-xs font-bold text-[#061748] uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[18px] text-[#4156b8]">package_2</span>
              <span>Status do pedido</span>
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {[
                { label: 'Pedido recebido', done: true },
                { label: isPaid ? 'Pagamento aprovado' : 'Aguardando pagamento', done: isPaid, current: !isPaid },
                { label: 'Separando o pedido', done: false, current: isPaid },
                { label: pickup ? 'Pronto para retirada' : 'Enviado', done: false },
              ].map((step) => (
                <div
                  key={step.label}
                  className={`flex items-center gap-1.5 p-2.5 rounded-xl ${
                    step.done ? 'bg-white border border-emerald-300' : step.current ? 'bg-white border border-[#4156b8]/40' : 'bg-white/60 text-[#767680]'
                  }`}
                >
                  <span className={`material-symbols-outlined text-[18px] ${step.done ? 'text-emerald-600' : step.current ? 'text-[#4156b8]' : 'text-[#a2acbd]'}`}>
                    {step.done ? 'check_circle' : step.current ? 'pending' : 'radio_button_unchecked'}
                  </span>
                  <span className={`font-bold ${step.done || step.current ? 'text-[#061748]' : ''}`}>{step.label}</span>
                </div>
              ))}
            </div>
          </div>

          {!payment && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
              <div className="flex items-start gap-3">
                <span className="material-symbols-outlined text-amber-700">info</span>
                <div className="text-xs leading-5 text-[#45464f]">
                  <p className="font-bold text-[#061748]">Pedido registrado em modo demonstrativo</p>
                  <p>
                    Nenhuma cobrança foi realizada. A integração de pagamento ainda não está ativa.
                    Forma selecionada: {paymentMethod.toUpperCase()} • Valor demonstrativo: R$ {totalAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Items & Shipping Address recap */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="bg-[#f2f4f6] p-4 rounded-xl border border-[#e0e3e5]">
              <span className="text-[10px] font-bold text-[#45464f] uppercase tracking-wider block mb-2">
                Item Selecionado
              </span>
              {items.map((i) => (
                <div key={i.id} className="flex items-center gap-3">
                  <img src={i.image} alt={i.name} className="w-12 h-12 object-contain bg-white rounded-lg p-1" />
                  <div>
                    <h5 className="font-bold text-[#061748]">{i.name}</h5>
                    <span className="text-[#45464f] block">{i.subtitle}</span>
                    {i.lensType && <span className="text-[#4156b8] font-semibold text-[11px]">{i.lensType}</span>}
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-[#f2f4f6] p-4 rounded-xl border border-[#e0e3e5]">
              <span className="text-[10px] font-bold text-[#45464f] uppercase tracking-wider block mb-2">
                {pickup ? 'Retirada na loja' : 'Endereço de Entrega'}
              </span>
              <p className="font-semibold text-[#061748]">{pickup ? (pickupLabel || 'Loja escolhida') : customer.name}</p>
              {!pickup && (
                <>
                  <p className="text-[#45464f]">{address.street}, {address.number} {address.complement}</p>
                  <p className="text-[#45464f]">{address.neighborhood} - {address.city}/{address.state}</p>
                  <p className="text-[#45464f]">CEP: {address.cep}</p>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Modal Actions Footer */}
        <div className="p-4 bg-[#f2f4f6] border-t border-[#e0e3e5] flex flex-wrap items-center justify-between gap-3">
          {payment && !isPaid && paymentMethod !== 'card' && (
            <p className="w-full text-[11px] text-[#45464f] flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-[#4156b8]">info</span>
              Pode fechar sem medo: {paymentMethod === 'pix' ? 'o QR Code do Pix' : 'o boleto'} fica {byLink ? 'na página do pedido, no link que enviamos por e-mail,' : 'em Minhas compras'} até você pagar.
            </p>
          )}
          {orderId && (
            <a
              href={`/comprovante/${orderId}`}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-bold text-[#4156b8] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">receipt_long</span>
              <span>Ver comprovante</span>
            </a>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="bg-[#061748] text-white text-xs font-bold px-6 py-2.5 rounded-full hover:brightness-125 cursor-pointer shadow-sm"
            >
              {guest ? 'Acompanhar pedido' : 'Ver meus pedidos'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
