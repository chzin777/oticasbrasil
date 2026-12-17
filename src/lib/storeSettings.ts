import { useSyncExternalStore } from 'react';
import type { PromoScope } from './promotions';

export interface InstallmentRules {
  maxInstallments: number;
  minInstallmentValue: number;
  minOrderValue: number;
}

/* Quantas parcelas o valor permite (espelha maxInstallmentsFor em server/settings.js) */
export const maxInstallmentsFor = (total: number, rules: InstallmentRules) => {
  if (!Number.isFinite(total) || total <= 0 || total < rules.minOrderValue) return 1;
  return Math.max(1, Math.min(rules.maxInstallments, Math.floor(total / rules.minInstallmentValue)));
};

export interface ProtectionSettings {
  enabled: boolean;
  percent: number;
  months: number;
  description: string;
}

/* Preço da proteção contra quebra: % do valor dos produtos, sem descontos (espelha protectionCostFor em server/settings.js) */
export const protectionCostFor = (subtotal: number, protection: ProtectionSettings) => (
  protection.enabled && subtotal > 0 ? Math.round(subtotal * protection.percent) / 100 : 0
);

/* Indique e ganhe (espelha server/settings.js) */
export type ReferralValueType = 'percentage' | 'fixed';

/** Valores de um lado e do outro da indicação; 0 = esse lado não ganha nada */
export interface ReferralValues {
  friendType: ReferralValueType;
  friendValue: number;
  rewardType: ReferralValueType;
  rewardValue: number;
}

/** Valores próprios para produtos, marcas ou categorias */
export interface ReferralRule extends ReferralValues {
  id: string;
  name: string;
  active: boolean;
  scope: PromoScope;
}

export interface ReferralSettings extends ReferralValues {
  enabled: boolean;
  friendMinSubtotal: number;
  firstPurchaseOnly: boolean;
  rewardMinSubtotal: number;
  rewardValidDays: number;
  /** Dias entre o pagamento do amigo e a liberação do crédito */
  rewardDelayDays: number;
  /** Créditos por cliente; 0 = sem limite */
  maxRewards: number;
  showOnProduct: boolean;
  shareText: string;
  productShareText: string;
  rules: ReferralRule[];
}

export interface StoreSettings {
  store: {
    name: string;
    legalName: string;
    cnpj: string;
    email: string;
    phone: string;
    whatsapp: string;
    instagram: string;
    address: string;
    description: string;
  };
  payment: {
    pix: { enabled: boolean; discountPercent: number };
    card: InstallmentRules & { enabled: boolean };
    boleto: InstallmentRules & { enabled: boolean; dueDays: number };
  };
  delivery: {
    homeEnabled: boolean;
    pickupEnabled: boolean;
    originCep: string;
    packageWeight: number;
    packageLength: number;
    packageWidth: number;
    packageHeight: number;
    handlingDays: number;
    services: { pac: boolean; sedex: boolean; sedex12: boolean; sedex10: boolean };
  };
  policies: { exchangeDays: number; exchangeFree: boolean };
  protection: ProtectionSettings;
  referral: ReferralSettings;
  maintenance: { enabled: boolean; message: string };
  seasonal: { christmasEnabled: boolean; christmasCouponCode: string };
  faq: { enabled: boolean; items: { question: string; answer: string }[] };
}

export const DEFAULT_SETTINGS: StoreSettings = {
  store: {
    name: 'Óticas Brasil',
    legalName: '',
    cnpj: '',
    email: '',
    phone: '',
    whatsapp: '',
    instagram: '',
    address: '',
    description: '',
  },
  payment: {
    pix: { enabled: true, discountPercent: 5 },
    card: { enabled: true, maxInstallments: 10, minInstallmentValue: 50, minOrderValue: 0 },
    boleto: { enabled: true, maxInstallments: 1, minInstallmentValue: 50, minOrderValue: 0, dueDays: 3 },
  },
  delivery: {
    homeEnabled: true,
    pickupEnabled: true,
    originCep: '',
    packageWeight: 300,
    packageLength: 21,
    packageWidth: 10,
    packageHeight: 15,
    handlingDays: 1,
    services: { pac: true, sedex: true, sedex12: true, sedex10: true },
  },
  policies: { exchangeDays: 7, exchangeFree: true },
  protection: {
    enabled: false,
    percent: 10,
    months: 12,
    description: 'Conserto ou troca da armação e das lentes em caso de quebra acidental, uma vez durante o período de proteção.',
  },
  referral: {
    enabled: false,
    friendType: 'percentage',
    friendValue: 10,
    friendMinSubtotal: 0,
    firstPurchaseOnly: true,
    rewardType: 'fixed',
    rewardValue: 30,
    rewardMinSubtotal: 150,
    rewardValidDays: 90,
    rewardDelayDays: 7,
    maxRewards: 0,
    showOnProduct: true,
    shareText: '',
    productShareText: '',
    rules: [],
  },
  maintenance: {
    enabled: false,
    message: 'Estamos fazendo melhorias na loja. Voltamos em breve!',
  },
  seasonal: { christmasEnabled: true, christmasCouponCode: 'BRILHONATAL' },
  faq: { enabled: true, items: [] },
};

let current = DEFAULT_SETTINGS;
let loaded = false;
const listeners = new Set<() => void>();

const publish = (settings: StoreSettings) => {
  current = settings;
  listeners.forEach((listener) => listener());
};

/* Usada pelo painel após salvar, para a loja refletir a mudança sem recarregar */
export const setStoreSettings = (settings: StoreSettings) => {
  loaded = true;
  publish(settings);
};

const load = async () => {
  try {
    const response = await fetch('/api/store/settings');
    if (!response.ok) throw new Error(`Falha HTTP ${response.status}`);
    const result = await response.json() as { settings: StoreSettings };
    publish(result.settings);
  } catch (error) {
    console.error('Não foi possível carregar as configurações da loja.', error);
  } finally {
    loaded = true;
  }
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  if (!loaded) {
    loaded = true;
    void load();
  }
  return () => {
    listeners.delete(listener);
  };
};

export const useStoreSettings = () => useSyncExternalStore(subscribe, () => current);

/* Parcelamento no cartão exibido nas vitrines: null quando o preço não pode ser parcelado */
export const useCardInstallmentPlan = () => {
  const { card } = useStoreSettings().payment;
  return (price: number) => {
    const count = card.enabled ? maxInstallmentsFor(price, card) : 1;
    return count > 1 ? { count, value: (price / count).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.') } : null;
  };
};
