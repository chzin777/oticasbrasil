import { normalizeScope } from './promotions.js';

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
    /* Frete dos Correios: CEP de onde sai o pedido e a caixa padrão de um óculos (peso cresce por item) */
    originCep: '',
    packageWeight: 300,
    packageLength: 21,
    packageWidth: 10,
    packageHeight: 15,
    /* Dias somados ao prazo dos Correios para separar e postar */
    handlingDays: 1,
    services: { pac: true, sedex: true, sedex12: true, sedex10: true },
  },
  /* Proteção contra quebra vendida no checkout: preço = % dos produtos, vale pelos meses informados */
  protection: {
    enabled: false,
    percent: 10,
    months: 12,
    description: 'Conserto ou troca da armação e das lentes em caso de quebra acidental, uma vez durante o período de proteção.',
  },
  /* Indique e ganhe: o amigo compra com o código de quem indicou e ganha desconto (friend*); depois que o pagamento
     é confirmado, quem indicou ganha um cupom de crédito (reward*). Estes valores valem para toda a loja;
     `rules` troca os valores de produtos, marcas ou categorias. */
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
    /* Dias entre o pagamento do amigo e a liberação do crédito (prazo de troca); 0 = na hora */
    rewardDelayDays: 7,
    /* Créditos que cada cliente pode ganhar; 0 = sem limite */
    maxRewards: 0,
    /* Mostra o convite na página de cada produto */
    showOnProduct: true,
    shareText: 'Ganhe {desconto} na sua primeira compra na Óticas Brasil com o meu link: {link}',
    productShareText: 'Olha este {produto} na Óticas Brasil! Pelo meu link você ganha {desconto} na primeira compra: {link}',
    rules: [],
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
  /* Dúvidas exibidas na página do produto (frete, devoluções...) */
  faq: {
    enabled: true,
    items: [
      {
        question: 'Como funciona o frete?',
        answer: 'O valor e o prazo de entrega são calculados no carrinho a partir do seu CEP, antes de você finalizar a compra. O prazo começa a contar após a confirmação do pagamento e você recebe o código de rastreio por e-mail assim que o pedido for enviado. Se preferir, escolha retirar o pedido em uma de nossas lojas, sem custo de frete.',
      },
      {
        question: 'Como funcionam as trocas e devoluções?',
        answer: 'Você tem até 7 dias corridos após o recebimento para desistir da compra ou solicitar a troca, conforme o Código de Defesa do Consumidor. O produto deve estar sem sinais de uso, com a embalagem original e todos os acessórios. Para solicitar, acesse Minhas compras ou fale com a gente pelo WhatsApp. Após recebermos o produto, o estorno é feito na mesma forma de pagamento.',
      },
    ],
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

const REFERRAL_TYPES = ['percentage', 'fixed'];
/* Valor de um lado da indicação: até 50% ou em reais; 0 = esse lado não ganha nada */
const referralValue = (type, value, fallback) => Math.round(number(value, fallback, 0, type === 'percentage' ? 50 : 10000) * 100) / 100;

const normalizeReferral = (input, base) => {
  const source = object(input);
  const friendType = REFERRAL_TYPES.includes(source.friendType) ? source.friendType : base.friendType;
  const rewardType = REFERRAL_TYPES.includes(source.rewardType) ? source.rewardType : base.rewardType;
  return {
    enabled: flag(source.enabled, base.enabled),
    friendType,
    // friendPercent e rewardAmount: nomes usados antes das regras por produto
    friendValue: referralValue(friendType, source.friendValue ?? source.friendPercent, base.friendValue),
    friendMinSubtotal: money(source.friendMinSubtotal, base.friendMinSubtotal, 0),
    firstPurchaseOnly: flag(source.firstPurchaseOnly, base.firstPurchaseOnly),
    rewardType,
    rewardValue: referralValue(rewardType, source.rewardValue ?? source.rewardAmount, base.rewardValue),
    rewardMinSubtotal: money(source.rewardMinSubtotal, base.rewardMinSubtotal, 0),
    rewardValidDays: Math.round(number(source.rewardValidDays, base.rewardValidDays, 7, 365)),
    rewardDelayDays: Math.round(number(source.rewardDelayDays, base.rewardDelayDays, 0, 60)),
    maxRewards: Math.round(number(source.maxRewards, base.maxRewards, 0, 1000)),
    showOnProduct: flag(source.showOnProduct, base.showOnProduct),
    shareText: text(source.shareText, base.shareText, 400) || base.shareText,
    productShareText: text(source.productShareText, base.productShareText, 400) || base.productShareText,
    rules: (Array.isArray(source.rules) ? source.rules : []).slice(0, 200).map((raw, index) => {
      const rule = object(raw);
      const ruleFriendType = REFERRAL_TYPES.includes(rule.friendType) ? rule.friendType : 'percentage';
      const ruleRewardType = REFERRAL_TYPES.includes(rule.rewardType) ? rule.rewardType : 'fixed';
      return {
        id: typeof rule.id === 'string' && /^[a-z0-9-]{4,64}$/i.test(rule.id) ? rule.id : `regra-${index + 1}`,
        name: text(rule.name, '', 80) || 'Regra de indicação',
        active: flag(rule.active, true),
        scope: normalizeScope(rule.scope),
        friendType: ruleFriendType,
        friendValue: referralValue(ruleFriendType, rule.friendValue, 0),
        rewardType: ruleRewardType,
        rewardValue: referralValue(ruleRewardType, rule.rewardValue, 0),
      };
    }),
  };
};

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
  const faq = object(source.faq);
  const protection = object(source.protection);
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
      originCep: text(delivery.originCep, base.delivery.originCep, 9).replace(/\D/g, '').slice(0, 8),
      packageWeight: Math.round(number(delivery.packageWeight, base.delivery.packageWeight, 10, 30000)),
      packageLength: Math.round(number(delivery.packageLength, base.delivery.packageLength, 15, 100)),
      packageWidth: Math.round(number(delivery.packageWidth, base.delivery.packageWidth, 10, 100)),
      packageHeight: Math.round(number(delivery.packageHeight, base.delivery.packageHeight, 1, 100)),
      handlingDays: Math.round(number(delivery.handlingDays, base.delivery.handlingDays, 0, 30)),
      services: {
        pac: flag(object(delivery.services).pac, base.delivery.services.pac),
        sedex: flag(object(delivery.services).sedex, base.delivery.services.sedex),
        sedex12: flag(object(delivery.services).sedex12, base.delivery.services.sedex12),
        sedex10: flag(object(delivery.services).sedex10, base.delivery.services.sedex10),
      },
    },
    policies: {
      exchangeDays: Math.round(number(policies.exchangeDays, base.policies.exchangeDays, 0, 90)),
      exchangeFree: flag(policies.exchangeFree, base.policies.exchangeFree),
    },
    protection: {
      enabled: flag(protection.enabled, base.protection.enabled),
      percent: Math.round(number(protection.percent, base.protection.percent, 1, 50) * 100) / 100,
      months: Math.round(number(protection.months, base.protection.months, 1, 36)),
      description: text(protection.description, base.protection.description, 400) || base.protection.description,
    },
    referral: normalizeReferral(source.referral, base.referral),
    maintenance: {
      enabled: flag(maintenance.enabled, base.maintenance.enabled),
      message: text(maintenance.message, base.maintenance.message, 240) || base.maintenance.message,
    },
    seasonal: {
      christmasEnabled: flag(seasonal.christmasEnabled, base.seasonal.christmasEnabled),
      christmasCouponCode: text(seasonal.christmasCouponCode, base.seasonal.christmasCouponCode, 40).toUpperCase(),
    },
    faq: {
      enabled: flag(faq.enabled, base.faq.enabled),
      items: Array.isArray(faq.items)
        ? faq.items
          .map((item) => ({ question: text(object(item).question, '', 200), answer: text(object(item).answer, '', 3000) }))
          .filter((item) => item.question && item.answer)
          .slice(0, 20)
        : base.faq.items.map((item) => ({ ...item })),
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

/* Preço da proteção contra quebra: % do valor dos produtos (sem descontos). Espelhada em src/lib/storeSettings.ts */
export const protectionCostFor = (subtotal, protection) => (
  protection?.enabled && subtotal > 0 ? Math.round(subtotal * protection.percent) / 100 : 0
);

export const loadSettings = async (pool) => {
  const { rows } = await pool.query('SELECT data FROM store_settings WHERE id = 1');
  const saved = object(rows[0]?.data);
  const delivery = object(saved.delivery);
  const hasPreviousDefaultPackage = Number(delivery.packageLength) === 20
    && Number(delivery.packageWidth) === 15
    && Number(delivery.packageHeight) === 10;

  if (!rows[0] || !hasPreviousDefaultPackage) return normalizeSettings(rows[0]?.data);

  const settings = normalizeSettings({
    ...saved,
    delivery: { ...delivery, packageLength: 21, packageWidth: 10, packageHeight: 15 },
  });
  await pool.query(
    'UPDATE store_settings SET data = $1::jsonb, updated_at = NOW() WHERE id = 1',
    [JSON.stringify(settings)],
  );
  return settings;
};

export const validateSettings = (settings) => {
  const { pix, card, boleto } = settings.payment;
  if (!pix.enabled && !card.enabled && !boleto.enabled) {
    throw new SettingsError('Mantenha pelo menos uma forma de pagamento ativa.');
  }
  if (!settings.delivery.homeEnabled && !settings.delivery.pickupEnabled) {
    throw new SettingsError('Mantenha pelo menos uma forma de entrega ativa.');
  }
  if (settings.delivery.originCep && settings.delivery.originCep.length !== 8) {
    throw new SettingsError('Informe o CEP de origem com 8 números.');
  }
  for (const rule of settings.referral.rules) {
    const { productIds, brands, categories } = rule.scope;
    if (!productIds.length && !brands.length && !categories.length) {
      throw new SettingsError(`Escolha os produtos, marcas ou categorias da regra "${rule.name}".`);
    }
  }
  if (!Object.values(settings.delivery.services).some(Boolean)) {
    throw new SettingsError('Mantenha pelo menos um serviço dos Correios ativo.');
  }
  if (settings.store.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.store.email)) {
    throw new SettingsError('Informe um e-mail de contato válido.');
  }
};
