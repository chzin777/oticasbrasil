import React, { useEffect, useRef, useState } from 'react';
import { AddressData, DeliveryMethod, OrderItem } from '../types';
import { useStoreSettings } from '../lib/storeSettings';
import { CATALOG_PRODUCTS, useSiteData } from '../lib/siteStore';
import { storesWithStock, usePickupStores } from './StoreAvailability';
import { cepDigits, formatCep, lookupCepAddress } from '../lib/cep';

interface StepDeliveryProps {
  stepNumber?: number;
  address: AddressData;
  onUpdateAddress: (updated: AddressData) => void;
  deliveryMethod: DeliveryMethod;
  onSelectDeliveryMethod: (method: DeliveryMethod) => void;
  onOpenCepModal: () => void;
  items: OrderItem[];
  pickupStoreId: string | null;
  onSelectPickupStore: (storeId: string | null) => void;
}

/* Campo de endereço com rótulo visível (no celular o placeholder some ao digitar e o usuário se perde) */
const AddressField: React.FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
  autoComplete?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  inputRef?: React.Ref<HTMLInputElement>;
  highlight?: boolean;
}> = ({ label, value, onChange, className = '', autoComplete, inputMode, inputRef, highlight }) => (
  <label className={`flex flex-col gap-1 min-w-0 ${className}`}>
    <span className="text-xs font-semibold text-[#45464f]">{label}</span>
    <input
      ref={inputRef}
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      autoComplete={autoComplete}
      inputMode={inputMode}
      className={`w-full bg-white px-3 py-2.5 rounded-xl text-sm font-medium text-[#191c1e] border focus:outline-none focus:ring-2 focus:ring-[#4156b8]/40 ${
        highlight ? 'border-[#4156b8]' : 'border-[#c6c5d0]'
      }`}
    />
  </label>
);

/* Lista de lojas com estoque de todos os itens do carrinho, as da cidade do cliente primeiro */
const PickupStorePicker: React.FC<{
  items: OrderItem[];
  city: string;
  pickupStoreId: string | null;
  onSelectPickupStore: (storeId: string | null) => void;
}> = ({ items, city, pickupStoreId, onSelectPickupStore }) => {
  useSiteData();
  const stores = usePickupStores();
  const cartProducts = items.map((item) => ({
    product: CATALOG_PRODUCTS.find((product) => product.id === item.id),
    quantity: item.quantity,
  }));
  const normalizedCity = city.trim().toLowerCase();
  const available = stores
    ? storesWithStock(stores, cartProducts).sort((a, b) =>
      Number(b.city.toLowerCase() === normalizedCity) - Number(a.city.toLowerCase() === normalizedCity)
      || a.city.localeCompare(b.city) || Number(a.code) - Number(b.code))
    : null;

  // A loja escolhida deixou de ter estoque (ex.: mudou a quantidade): desmarca
  useEffect(() => {
    if (available && pickupStoreId && !available.some((store) => store.id === pickupStoreId)) onSelectPickupStore(null);
  }, [available, pickupStoreId, onSelectPickupStore]);

  if (!available) {
    return <p className="text-xs text-[#45464f]">Carregando lojas...</p>;
  }
  if (!available.length) {
    return (
      <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl">
        Nenhuma loja tem todos os itens do carrinho para retirada agora. Escolha a entrega pelos Correios ou fale com um especialista.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-bold text-[#061748]">Escolha a loja de retirada ({available.length} com estoque)</span>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
        {available.map((store) => {
          const selected = store.id === pickupStoreId;
          return (
            <button
              key={store.id}
              type="button"
              onClick={() => onSelectPickupStore(store.id)}
              className={`text-left px-3 py-2.5 rounded-xl border transition-all cursor-pointer min-w-0 ${
                selected ? 'bg-[#f0f4ff] border-[#4156b8] ring-1 ring-[#4156b8]/30' : 'bg-white border-[#eceef0] hover:border-[#c6c5d0]'
              }`}
            >
              <span className="flex items-center gap-1.5 text-xs font-bold text-[#061748]">
                <span className={`material-symbols-outlined text-[16px] ${selected ? 'text-[#4156b8]' : 'text-[#9ca3af]'}`}>
                  {selected ? 'radio_button_checked' : 'radio_button_unchecked'}
                </span>
                {store.label}
              </span>
              {store.address && <span className="block pl-[22px] text-[11px] text-[#767680] break-words">{store.address}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const StepDelivery: React.FC<StepDeliveryProps> = ({
  stepNumber = 2,
  address,
  onUpdateAddress,
  deliveryMethod,
  onSelectDeliveryMethod,
  onOpenCepModal,
  items,
  pickupStoreId,
  onSelectPickupStore,
}) => {
  const { delivery } = useStoreSettings();
  const [isEditingAddress, setIsEditingAddress] = useState(false);
  const [cepInput, setCepInput] = useState(address.cep);
  const numberRef = useRef<HTMLInputElement>(null);
  const [calculating, setCalculating] = useState(false);
  const [cepFeedback, setCepFeedback] = useState<string | null>(null);

  const [cepError, setCepError] = useState<string | null>(null);

  // CEP escolhido em "Não sei meu CEP" ou carregado da conta aparece no campo
  useEffect(() => {
    setCepInput((current) => (cepDigits(current) === cepDigits(address.cep) ? current : formatCep(address.cep)));
  }, [address.cep]);

  /* Busca o endereço do CEP e abre o formulário já preenchido, faltando só número e complemento */
  const handleCalculateCep = async (value = cepInput) => {
    setCepFeedback(null);
    setCepError(null);
    if (cepDigits(value).length !== 8) {
      setCepError('Digite os 8 números do CEP.');
      return;
    }
    setCalculating(true);
    const found = await lookupCepAddress(value);
    setCalculating(false);
    if (!found) {
      setCepError('CEP não encontrado. Confira os números ou preencha o endereço abaixo.');
      // Deixa preencher à mão: o CEP digitado fica salvo e os campos aparecem
      onUpdateAddress({ ...address, cep: formatCep(value) });
      setIsEditingAddress(true);
      return;
    }
    const sameCep = cepDigits(address.cep) === cepDigits(value);
    const next = {
      ...address,
      ...found,
      cep: formatCep(value),
      number: sameCep ? address.number : '',
      complement: sameCep ? address.complement : '',
    };
    onUpdateAddress(next);
    setIsEditingAddress(!next.number.trim() || !next.street.trim());
    setCepFeedback(next.number.trim() ? 'Endereço encontrado. Frete Correios grátis.' : 'Endereço encontrado. Agora informe o número.');
    setTimeout(() => setCepFeedback(null), 4000);
  };

  const handleCepChange = (value: string) => {
    const formatted = formatCep(value);
    setCepInput(formatted);
    setCepError(null);
    if (cepDigits(formatted).length === 8 && cepDigits(formatted) !== cepDigits(cepInput)) {
      void handleCalculateCep(formatted);
    }
  };

  // Campos editam o endereço direto (sem botão "Salvar" escondido que, se esquecido, perdia o que foi digitado)
  const updateField = (field: keyof AddressData, value: string) => {
    onUpdateAddress({ ...address, [field]: value });
  };

  const addressComplete = Boolean(
    address.street.trim() && address.number.trim() && address.city.trim() && address.state.trim() && cepDigits(address.cep).length === 8,
  );
  const showAddressFields = isEditingAddress || Boolean(address.street.trim()) || Boolean(address.city.trim());

  // Achou o CEP mas falta o número: leva o cursor direto para ele
  useEffect(() => {
    if (isEditingAddress && address.street.trim() && !address.number.trim()) numberRef.current?.focus();
  }, [isEditingAddress, address.street, address.number]);

  return (
    <section className="bg-white p-4 sm:p-6 md:p-8 rounded-2xl shadow-sm border border-[#eceef0] flex flex-col gap-4">
      {/* Title */}
      <div className="flex items-center gap-3">
        <span className="w-8 h-8 rounded-full bg-[#061748] text-white text-xs flex items-center justify-center font-bold">
          {stepNumber}
        </span>
        <div>
          <h2 className="text-xl text-[#061748] font-semibold tracking-tight">
            Entrega &amp; Endereço
          </h2>
          <p className="text-xs text-[#45464f] mt-0.5">
            Envio protegido com estojo rígido e flanela microfibra inclusos.
          </p>
        </div>
      </div>

      {/* 1º: como receber. 2º: logo abaixo, só o que aquela opção pede (endereço completo ou loja) */}
      <h3 className="text-sm font-bold text-[#061748] pt-1">Como você quer receber?</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Option 1: Sedex Especial (Selected by default) */}
        {delivery.homeEnabled && (
        <label
          onClick={() => onSelectDeliveryMethod('sedex')}
          className={`cursor-pointer relative p-4 rounded-xl flex flex-col gap-2 transition-all border ${
            deliveryMethod === 'sedex'
              ? 'bg-[#f2f4f6] border-[#4156b8]/40 shadow-sm ring-1 ring-[#4156b8]/20'
              : 'bg-white border-[#eceef0] hover:bg-[#f7f9fb]'
          }`}
        >
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2">
              <input
                type="radio"
                name="shipping"
                checked={deliveryMethod === 'sedex'}
                onChange={() => onSelectDeliveryMethod('sedex')}
                className="accent-[#4156b8] w-4 h-4 cursor-pointer"
              />
              <span className="text-sm font-bold text-[#061748]">Correios</span>
            </div>
            <span className="bg-[#dbee2c] text-[#061748] text-[11px] px-2.5 py-0.5 rounded-full font-bold">
              GRÁTIS
            </span>
          </div>
          <p className="text-xs text-[#45464f] pl-6 leading-relaxed">
            Entrega em 2 a 4 dias úteis com rastreamento prioritário e seguro integral de lente.
          </p>
          <div className="pl-6 flex items-center gap-1.5 text-[#263d9f] text-[11px] font-semibold">
            <span className="material-symbols-outlined text-[16px]">local_shipping</span>
            <span>Seguro total contra extravio</span>
          </div>
        </label>
        )}

        {/* Option 2: Store Pickup */}
        {delivery.pickupEnabled && (
        <label
          onClick={() => onSelectDeliveryMethod('boutique')}
          className={`cursor-pointer relative p-4 rounded-xl flex flex-col gap-2 transition-all border ${
            deliveryMethod === 'boutique'
              ? 'bg-[#f2f4f6] border-[#4156b8]/40 shadow-sm ring-1 ring-[#4156b8]/20'
              : 'bg-white border-[#eceef0] hover:bg-[#f7f9fb]'
          }`}
        >
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2">
              <input
                type="radio"
                name="shipping"
                checked={deliveryMethod === 'boutique'}
                onChange={() => onSelectDeliveryMethod('boutique')}
                className="accent-[#4156b8] w-4 h-4 cursor-pointer"
              />
              <span className="text-sm font-bold text-[#061748]">Retirada na Loja</span>
            </div>
            <span className="bg-[#eceef0] text-[#45464f] text-[11px] px-2.5 py-0.5 rounded-full font-bold">
              GRÁTIS
            </span>
          </div>
          <p className="text-xs text-[#45464f] pl-6 leading-relaxed">
            Reserve online e retire na loja que já tem o produto, com ajuste de cortesia. Avisamos por e-mail quando estiver pronto.
          </p>
          <div className="pl-6 flex items-center gap-1.5 text-[#4156b8] text-[11px] font-semibold">
            <span className="material-symbols-outlined text-[16px]">store</span>
            <span>Ajuste óptico presencial</span>
          </div>
        </label>
        )}
      </div>

      {deliveryMethod === 'boutique' && delivery.pickupEnabled && (
        <PickupStorePicker
          items={items}
          city={address.city}
          pickupStoreId={pickupStoreId}
          onSelectPickupStore={onSelectPickupStore}
        />
      )}

      {/* Endereço de entrega: CEP e endereço juntos, um embaixo do outro */}
      {deliveryMethod === 'sedex' && delivery.homeEnabled && (
        <div className="flex flex-col gap-3 rounded-2xl border border-[#e0e3e5] bg-[#f7f9fb] p-4">
          <h3 className="text-sm font-bold text-[#061748] flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[20px] text-[#4156b8]">pin_drop</span>
            Endereço de entrega
          </h3>

          {/* Endereço já completo: mostra resumido, com opção de alterar */}
          {addressComplete && !isEditingAddress ? (
            <div className="flex items-start justify-between gap-3 rounded-xl border border-[#4156b8]/30 bg-white p-3">
              <div className="min-w-0 text-sm text-[#191c1e] leading-snug">
                <p className="font-semibold">{address.street}, {address.number}{address.complement ? ` - ${address.complement}` : ''}</p>
                <p className="text-xs text-[#45464f] mt-0.5">{address.neighborhood ? `${address.neighborhood}, ` : ''}{address.city} - {address.state} · CEP {address.cep}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditingAddress(true)}
                className="shrink-0 text-xs font-bold text-[#4156b8] hover:underline cursor-pointer"
              >
                Alterar
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-1">
                <label htmlFor="checkout-cep" className="text-xs font-semibold text-[#45464f]">CEP</label>
                <div className="flex items-center gap-2">
                  <input
                    id="checkout-cep"
                    type="text"
                    value={cepInput}
                    onChange={(e) => handleCepChange(e.target.value)}
                    placeholder="00000-000"
                    inputMode="numeric"
                    autoComplete="postal-code"
                    className="w-full max-w-[11rem] bg-white px-4 py-3 rounded-xl text-sm text-[#191c1e] focus:outline-none focus:ring-2 focus:ring-[#4156b8]/40 border border-[#c6c5d0] font-medium"
                  />
                  {calculating ? (
                    <span className="text-xs text-[#4156b8] font-semibold">Buscando...</span>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenCepModal}
                      className="text-xs text-[#4156b8] underline cursor-pointer hover:text-[#061748] whitespace-nowrap"
                    >
                      Não sei meu CEP
                    </button>
                  )}
                </div>
              </div>

              {cepError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-xl flex items-center gap-2 animate-fadeIn">
                  <span className="material-symbols-outlined text-[18px]">error</span>
                  <span>{cepError}</span>
                </div>
              )}

              {cepFeedback && (
                <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl flex items-center gap-2 animate-fadeIn">
                  <span className="material-symbols-outlined text-[18px]">check_circle</span>
                  <span>{cepFeedback}</span>
                </div>
              )}

              {/* Campos aparecem logo abaixo do CEP, já preenchidos pela busca */}
              {showAddressFields && (
                <div className="grid grid-cols-6 gap-2 animate-fadeIn">
                  <AddressField className="col-span-6" label="Rua / Avenida" value={address.street} onChange={(v) => updateField('street', v)} autoComplete="address-line1" />
                  <AddressField className="col-span-2" label="Número" value={address.number} onChange={(v) => updateField('number', v)} inputRef={numberRef} inputMode="numeric" highlight={!address.number.trim()} />
                  <AddressField className="col-span-4" label="Complemento (opcional)" value={address.complement} onChange={(v) => updateField('complement', v)} autoComplete="address-line2" />
                  <AddressField className="col-span-6" label="Bairro" value={address.neighborhood} onChange={(v) => updateField('neighborhood', v)} />
                  <AddressField className="col-span-4" label="Cidade" value={address.city} onChange={(v) => updateField('city', v)} autoComplete="address-level2" />
                  <AddressField className="col-span-2" label="UF" value={address.state} onChange={(v) => updateField('state', v.toUpperCase().slice(0, 2))} autoComplete="address-level1" />
                  {addressComplete && (
                    <button
                      type="button"
                      onClick={() => setIsEditingAddress(false)}
                      className="col-span-6 mt-1 justify-self-end bg-[#061748] text-white text-xs font-bold px-5 py-2 rounded-full hover:brightness-110 cursor-pointer"
                    >
                      Usar este endereço
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
};
