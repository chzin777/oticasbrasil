import type { EyewearProduct } from '../types';

/* Variações do site sem mexer no VM7: cada código do VM7 continua sendo um produto (pedido e NF saem com ele),
   e o site junta os códigos do mesmo modelo num grupo para o cliente escolher a cor/tamanho. */

const normalize = (s: string) => s.toUpperCase().replace(/\s+/g, ' ').trim();

/* "ARM RAY BAN REF RX6335 2503" -> { model: "6335", rest: "2503" } */
const parseName = (product: EyewearProduct): { model: string; rest: string } | null => {
  const match = normalize(product.name).match(/\bREF(?:\b|[\s\-_.]|(?=\d))[\s\-_.]*([A-Z0-9]+)\s*(.*)$/);
  if (!match) return null;
  let model = match[1].replace(/^0+(?=[A-Z])/, '');
  if (/RAY\s*-?\s*BAN/i.test(product.brand)) model = model.replace(/^(?:RB|RX|RY)+(?=\d)/, '');
  const rest = match[2].replace(/[\s\-_]+/g, ' ').trim();
  if (!model || model.length < 2 || !rest) return null;
  return { model, rest };
};

export const autoVariantKey = (product: EyewearProduct): string | null => {
  const parsed = parseName(product);
  if (!parsed) return null;
  return `auto:${product.category}|${normalize(product.brand)}|${parsed.model}`;
};

export const variantKeyOf = (product: EyewearProduct): string | null => {
  if (product.variantGroup === 'none') return null;
  return product.variantGroup || autoVariantKey(product);
};

/* Nome da opção: o definido no painel, senão a cor editada, senão o código de cor/tamanho do nome do VM7 */
export const variantLabelOf = (product: EyewearProduct): string => {
  if (product.variantLabel?.trim()) return product.variantLabel.trim();
  const parsed = parseName(product);
  const color = product.colorName?.trim();
  if (color && color !== 'Padrão' && color !== 'N/A' && (!parsed || !parsed.rest.includes(color))) return color;
  return parsed?.rest || color || product.sku || product.id;
};

/* Ordem dentro do grupo: principal primeiro, depois com estoque, depois pelo nome */
const rank = (p: EyewearProduct) => (p.variantPrimary ? 0 : 2) + ((p.stock ?? 0) > 0 ? 0 : 1);
const sortVariants = (list: EyewearProduct[]) =>
  [...list].sort((a, b) => rank(a) - rank(b) || variantLabelOf(a).localeCompare(variantLabelOf(b), 'pt-BR', { numeric: true }));

export const groupByVariant = (products: EyewearProduct[]): Map<string, EyewearProduct[]> => {
  const groups = new Map<string, EyewearProduct[]>();
  products.forEach((p) => {
    const key = variantKeyOf(p);
    if (!key) return;
    const list = groups.get(key);
    if (list) list.push(p);
    else groups.set(key, [p]);
  });
  return groups;
};

/* Opções do mesmo grupo (incluindo o próprio produto), já ordenadas pela etiqueta */
export const variantsOf = (product: EyewearProduct, products: EyewearProduct[]): EyewearProduct[] => {
  const key = variantKeyOf(product);
  if (!key) return [product];
  const list = products.filter((p) => p.id === product.id || variantKeyOf(p) === key);
  if (!list.some((p) => p.id === product.id)) list.push(product);
  return list.sort((a, b) => variantLabelOf(a).localeCompare(variantLabelOf(b), 'pt-BR', { numeric: true }));
};

/* Vitrines: um card por grupo (a variação principal, ou a primeira com estoque), mantendo a ordem da lista */
export const collapseVariants = (products: EyewearProduct[]): EyewearProduct[] => {
  const groups = groupByVariant(products);
  const chosen = new Map<string, EyewearProduct>();
  groups.forEach((list, key) => chosen.set(key, sortVariants(list)[0]));
  const seen = new Set<string>();
  const result: EyewearProduct[] = [];
  products.forEach((p) => {
    const key = variantKeyOf(p);
    if (!key) {
      result.push(p);
      return;
    }
    if (seen.has(key)) return;
    seen.add(key);
    const list = groups.get(key)!;
    const pick = chosen.get(key)!;
    result.push(list.length > 1 ? { ...pick, variantCount: list.length } : pick);
  });
  return result;
};
