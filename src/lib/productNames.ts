import type { EyewearProduct } from '../types';

/* Cada produto tem dois nomes: `name` é o que o cliente vê na loja; o interno só aparece no painel.
   Sem nome interno cadastrado vale o do VM7 (e, em produto criado no painel, o próprio nome da loja). */

const tidy = (value?: string) => String(value || '').replace(/\s+/g, ' ').trim();

/* Mesma regra do servidor (server/admin.js): "OCS RAY BAN  REF-3016 1145O5" -> "3016 1145O5" */
const referenceFromErpName = (erpName?: string, brand?: string): string => {
  const name = tidy(erpName).toUpperCase();
  const marked = name.match(/\bREF(?=[\s\-_.\d])[\s\-_.]*(.+)$/);
  if (marked) return marked[1];
  const prefix = name.match(/^(?:ARM|OCS) (.+)$/);
  const label = tidy(brand).toUpperCase();
  return prefix && label && prefix[1].startsWith(`${label} `) && /\d/.test(prefix[1]) ? prefix[1].slice(label.length + 1) : '';
};

export const internalNameOf = (product: EyewearProduct): string =>
  tidy(product.internalName) || tidy(product.erpName) || product.name;

export const referenceOf = (product: EyewearProduct): string =>
  tidy(product.reference) || referenceFromErpName(product.erpName, product.brand);

/* Texto de busca de cada produto, montado uma vez só (antes era refeito para o catálogo inteiro a cada letra) */
const searchTexts = new WeakMap<EyewearProduct, string>();
const searchTextOf = (product: EyewearProduct): string => {
  let text = searchTexts.get(product);
  if (text === undefined) {
    text = [product.name, internalNameOf(product), referenceOf(product), product.sku, product.id, product.brand]
      .map((value) => tidy(value).toLocaleLowerCase('pt-BR'))
      .join('\n');
    searchTexts.set(product, text);
  }
  return text;
};

/* Busca do painel: acha pelo nome da loja, nome interno, referência, SKU ou marca */
export const matchesProduct = (product: EyewearProduct, query: string): boolean => {
  const term = query.trim().toLocaleLowerCase('pt-BR');
  return !term || searchTextOf(product).includes(term);
};
