export const defaultSettings = {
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
  },
  /* Troca exibida perto do botão de compra; 0 dias = não exibe */
  policies: {
    exchangeDays: 7,
    exchangeFree: true,
  },
  maintenance: {
    enabled: false,
    message: 'Estamos fazendo melhorias na loja. Voltamos em breve!',
  },
  seasonal: {
    christmasEnabled: true,
    /* Cupom revelado pela estrela escondida da barra de anúncio (precisa existir em Cupons) */
    christmasCouponCode: 'BRILHONATAL',
  },
};

const text = (value, fallback, max) =>
  typeof value === 'string' ? value.trim().slice(0, max) : fallback;

const flag = (value, fallback) => (typeof value === 'boolean' ? value : fallback);

const number = (value, fallback, min, max) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
};

const money = (value, fallback, min) => Math.round(number(value, fallback, min, 100000) * 100) / 100;

const object = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});

export class SettingsError extends Error {}

/* Mescla o que foi salvo com o padrão e valida os limites de cada campo */
export const normalizeSettings = (input) => {
  const source = object(input);
  const store = object(source.store);
  const payment = object(source.payment);
  const delivery = object(source.delivery);
  const maintenance = object(source.maintenance);
  const policies = object(source.policies);
  const seasonal = object(source.seasonal);
  const base = defaultSettings;

  const settings = {
    store: {
      name: text(store.name, base.store.name, 80) || base.store.name,
      legalName: text(store.legalName, base.store.legalName, 120),
      cnpj: text(store.cnpj, base.store.cnpj, 20),
      email: text(store.email, base.store.email, 160),
      phone: text(store.phone, base.store.phone, 30),
      whatsapp: text(store.whatsapp, base.store.whatsapp, 30),
      instagram: text(store.instagram, base.store.instagram, 80),
      address: text(store.address, base.store.address, 240),
      description: text(store.description, base.store.description, 300),
    },
    payment: {
      pix: {
        enabled: flag(object(payment.pix).enabled, base.payment.pix.enabled),
        discountPercent: number(object(payment.pix).discountPercent, base.payment.pix.discountPercent, 0, 50),
      },
      card: {
        enabled: flag(object(payment.card).enabled, base.payment.card.enabled),
        maxInstallments: Math.round(number(object(payment.card).maxInstallments, base.payment.card.maxInstallments, 1, 21)),
        minInstallmentValue: money(object(payment.card).minInstallmentValue, base.payment.card.minInstallmentValue, 5),
        minOrderValue: money(object(payment.card).minOrderValue, base.payment.card.minOrderValue, 0),
      },
      boleto: {
        enabled: flag(object(payment.boleto).enabled, base.payment.boleto.enabled),
        maxInstallments: Math.round(number(object(payment.boleto).maxInstallments, base.payment.boleto.maxInstallments, 1, 12)),
        minInstallmentValue: money(object(payment.boleto).minInstallmentValue, base.payment.boleto.minInstallmentValue, 5),
        minOrderValue: money(object(payment.boleto).minOrderValue, base.payment.boleto.minOrderValue, 0),
        dueDays: Math.round(number(object(payment.boleto).dueDays, base.payment.boleto.dueDays, 1, 30)),
      },
    },
    delivery: {
      homeEnabled: flag(delivery.homeEnabled, base.delivery.homeEnabled),
      pickupEnabled: flag(delivery.pickupEnabled, base.delivery.pickupEnabled),
    },
    policies: {
      exchangeDays: Math.round(number(policies.exchangeDays, base.policies.exchangeDays, 0, 90)),
      exchangeFree: flag(policies.exchangeFree, base.policies.exchangeFree),
    },
    maintenance: {
      enabled: flag(maintenance.enabled, base.maintenance.enabled),
      message: text(maintenance.message, base.maintenance.message, 240) || base.maintenance.message,
    },
    seasonal: {
      christmasEnabled: flag(seasonal.christmasEnabled, base.seasonal.christmasEnabled),
      christmasCouponCode: text(seasonal.christmasCouponCode, base.seasonal.christmasCouponCode, 40).toUpperCase(),
    },
  };
  settings.payment.pix.discountPercent = Math.round(settings.payment.pix.discountPercent * 100) / 100;
  return settings;
};

/* Quantas parcelas o valor permite: respeita o máximo, o valor mínimo da parcela e o valor mínimo do pedido.
   Espelhada em src/lib/storeSettings.ts (maxInstallmentsFor) */
export const maxInstallmentsFor = (total, rules) => {
  if (!rules || !Number.isFinite(total) || total <= 0 || total < rules.minOrderValue) return 1;
  return Math.max(1, Math.min(rules.maxInstallments, Math.floor(total / rules.minInstallmentValue)));
};

export const loadSettings = async (pool) => {
  const { rows } = await pool.query('SELECT data FROM store_settings WHERE id = 1');
  return normalizeSettings(rows[0]?.data);
};

export const validateSettings = (settings) => {
  const { pix, card, boleto } = settings.payment;
  if (!pix.enabled && !card.enabled && !boleto.enabled) {
    throw new SettingsError('Mantenha pelo menos uma forma de pagamento ativa.');
  }
  if (!settings.delivery.homeEnabled && !settings.delivery.pickupEnabled) {
    throw new SettingsError('Mantenha pelo menos uma forma de entrega ativa.');
  }
  if (settings.store.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.store.email)) {
    throw new SettingsError('Informe um e-mail de contato válido.');
  }
};
