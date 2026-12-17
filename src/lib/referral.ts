import { useEffect, useState } from 'react';
import type { EyewearProduct } from '../types';
import { matchesScope, type PromoScope } from './promotions';
import { useStoreSettings, type ReferralSettings, type ReferralValues, type ReferralValueType } from './storeSettings';

/* Código de indicação: parâmetro do link (?indicacao=CODIGO) e onde fica guardado até a compra */
export const REFERRAL_CODE_KEY = 'oticas-referral-code';
export const REFERRAL_PARAM = 'indicacao';

type ScopedProduct = Pick<EyewearProduct, 'id' | 'brand' | 'category'>;

/* Valores que valem para o produto: produto > marca > categoria > geral (espelha referralRuleFor em server/referrals.js) */
export const referralRuleFor = (referral: ReferralSettings, product: ScopedProduct): ReferralValues => {
  const levels: ((scope: PromoScope) => PromoScope)[] = [
    (scope) => ({ productIds: scope.productIds, brands: [], categories: [] }),
    (scope) => ({ productIds: [], brands: scope.brands, categories: [] }),
    (scope) => ({ productIds: [], brands: [], categories: scope.categories }),
  ];
  for (const only of levels) {
    const rule = referral.rules.find((item) => item.active && matchesScope(product, only(item.scope), false));
    if (rule) return rule;
  }
  return referral;
};

/* "10%" ou "R$ 30"; vazio quando não há valor */
export const referralValueText = (type: ReferralValueType, value: number) => {
  if (!(value > 0)) return '';
  return type === 'percentage'
    ? `${value.toLocaleString('pt-BR')}%`
    : `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
};

/* O que cada lado ganha, em texto: "10% OFF" para o amigo; "R$ 30" ou "5% da compra" para quem indicou */
export const friendText = (values: ReferralValues) => {
  const text = referralValueText(values.friendType, values.friendValue);
  return text && `${text} OFF`;
};
export const rewardText = (values: ReferralValues) => {
  const text = referralValueText(values.rewardType, values.rewardValue);
  return text && (values.rewardType === 'percentage' ? `${text} da compra` : text);
};

/* Texto do convite com {produto}, {desconto} e {link} trocados; sem {link} no texto, o link vai no fim */
export const fillShareText = (template: string, { product = '', discount, link }: { product?: string; discount: string; link: string }) => {
  const text = template.split('{produto}').join(product).split('{desconto}').join(discount);
  return text.includes('{link}') ? text.split('{link}').join(link) : `${text.trim()} ${link}`;
};

export const withReferralCode = (url: string, code: string) => `${url}${url.includes('?') ? '&' : '?'}${REFERRAL_PARAM}=${encodeURIComponent(code)}`;

/* Código do cliente que está na loja (null = sem login). Uma busca só por visita; entrar ou sair da conta busca de novo */
let codeRequest: Promise<string | null> | null = null;
export const resetMyReferralCode = () => { codeRequest = null; };
const loadMyCode = () => {
  codeRequest ??= fetch('/api/store/my-referral-code', { credentials: 'same-origin' })
    .then(async (response) => (response.ok ? ((await response.json()) as { code: string | null }).code : null))
    .catch(() => null)
    .then((code) => {
      if (!code) codeRequest = null;
      return code;
    });
  return codeRequest;
};

/* Indicação na página do produto: o que cada um ganha e o código de quem está logado */
export const useProductReferral = (product: ScopedProduct) => {
  const { referral } = useStoreSettings();
  const [state, setState] = useState<{ loaded: boolean; code: string | null }>({ loaded: false, code: null });
  useEffect(() => {
    if (!referral.enabled) return;
    let active = true;
    void loadMyCode().then((code) => { if (active) setState({ loaded: true, code }); });
    return () => { active = false; };
  }, [referral.enabled]);
  if (!referral.enabled) return null;
  const values = referralRuleFor(referral, product);
  const friend = friendText(values);
  const reward = rewardText(values);
  if (!friend && !reward) return null;
  return { friend, reward, loaded: state.loaded, code: state.code, settings: referral };
};
