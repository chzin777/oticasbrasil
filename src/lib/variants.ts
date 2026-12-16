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

/* Resto do nome do VM7 depois do modelo: "1230 53" -> cor "1230", tamanho "53" (tamanho = número final de 2 dígitos entre 38 e 70) */
const splitRest = (rest: string): { color: string; size: string } => {
  const tokens = rest.split(' ').filter(Boolean);
  const last = tokens[tokens.length - 1];
  if (tokens.length >= 2 && /^\d{2}$/.test(last) && Number(last) >= 38 && Number(last) <= 70) {
    return { color: tokens.slice(0, -1).join(' '), size: last };
  }
  return { color: rest, size: '' };
};

/* "00151", "001/51", "2503": código de cor do fabricante, não é nome de cor para o cliente */
export const isColorCode = (name?: string) => /^[\d\s/.\-]+$/.test(String(name || '').trim());

/* Cores para o seletor da página do produto: a cor principal primeiro e sem códigos soltos quando há nome de verdade */
export const colorOptionsOf = (product: EyewearProduct): { name: string; hex: string }[] => {
  const list = [{ name: product.colorName, hex: product.colorHex }, ...(product.availableColors || [])]
    .filter((c) => clean(c?.name));
  const seen = new Set<string>();
  const unique = list.filter((c) => !seen.has(c.name.toLowerCase()) && seen.add(c.name.toLowerCase()));
  const named = unique.filter((c) => !isColorCode(c.name));
  return named.length ? named : unique;
};

const clean = (v?: string) => (v && v.trim() && v.trim() !== 'N/A' && v.trim() !== 'Padrão' ? v.trim() : '');

/* Cor: a definida no painel, senão a cor editada no produto, senão o código de cor do nome do VM7 */
export const variantColorOf = (product: EyewearProduct): string => {
  if (clean(product.variantLabel)) return clean(product.variantLabel);
  const parsed = parseName(product);
  const color = clean(product.colorName);
  if (color && (!parsed || !parsed.rest.includes(color))) return color;
  return (parsed ? splitRest(parsed.rest).color : '') || color || product.sku || product.id;
};

/* Tamanho: o definido no painel, senão o lido do nome do VM7, senão o calibre do cadastro */
export const variantSizeOf = (product: EyewearProduct): string => {
  if (clean(product.variantSize)) return clean(product.variantSize);
  const parsed = parseName(product);
  return (parsed ? splitRest(parsed.rest).size : '') || (/^\d{2}(?!\d)/.test(clean(product.calibre)) ? clean(product.calibre) : '');
};

export const variantLabelOf = (product: EyewearProduct): string =>
  [variantColorOf(product), variantSizeOf(product)].filter(Boolean).join(' · ');

const COLOR_WORDS: [RegExp, string][] = [
  [/preto|black|onix|ônix/i, '#1b1b1b'],
  [/branc|white/i, '#f5f5f5'],
  [/transparente|cristal|crystal|clear/i, '#e8eef2'],
  [/havana|tartaruga|tortoise|demi/i, '#7a4a26'],
  [/marrom|brown|caf[eé]|chocolate/i, '#5d3a1a'],
  [/nude|bege|champanhe|creme/i, '#d8c2a8'],
  [/dourad|ouro|gold/i, '#c9a43a'],
  [/prata|silver|cromad/i, '#bfc3c7'],
  [/grafite|gunmetal|chumbo/i, '#4a4e52'],
  [/cinza|gr[ae]y/i, '#8a8d91'],
  [/azul|blue|navy|marinho/i, '#1f4fa8'],
  [/verde|green|militar/i, '#2e7d32'],
  [/vermelh|red|cereja/i, '#c62828'],
  [/vinho|bord[oô]|burgundy/i, '#6d1a2a'],
  [/rosa|pink|ros[eé]/i, '#e48aa8'],
  [/roxo|lil[aá]s|lavanda|purple|violet/i, '#7e57c2'],
  [/amarel|yellow/i, '#f2c230'],
  [/laranja|orange/i, '#ef7d22'],
];

/* Cor do círculo: a escolhida no painel, senão a cor do cadastro, senão deduzida do nome; sem pista usa o fallback
   (na loja: vazio, e o círculo mostra a foto da variação) */
export const variantHexOf = (product: EyewearProduct, fallback = '#9aa0a6'): string => {
  if (product.variantColorHex && /^#[0-9a-f]{6}$/i.test(product.variantColorHex)) return product.variantColorHex;
  if (product.colorHex && /^#[0-9a-f]{6}$/i.test(product.colorHex) && product.colorHex.toLowerCase() !== '#333333') return product.colorHex;
  const name = variantColorOf(product);
  return COLOR_WORDS.find(([re]) => re.test(name))?.[1] ?? fallback;
};

/* Sem estoque no VM7 (produto cadastrado à mão não informa estoque) */
export const isSoldOut = (p: EyewearProduct): boolean => p.stockByStore !== undefined && (p.stock ?? 0) <= 0;
/* Esgotados no fim da lista, sem mudar a ordem dos outros */
export const soldOutLast = (products: EyewearProduct[]): EyewearProduct[] => [...products.filter((p) => !isSoldOut(p)), ...products.filter(isSoldOut)];

/* Ordem dentro do grupo: com estoque primeiro, depois a principal, depois pelo nome */
const rank = (p: EyewearProduct) => (isSoldOut(p) ? 2 : 0) + (p.variantPrimary ? 0 : 1);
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

/* Cores com estoque do grupo (uma por nome), para os círculos do card; sem cor definida, o círculo usa a foto */
const swatchesOf = (list: EyewearProduct[]) => {
  const seen = new Map<string, { name: string; hex: string; image: string }>();
  list.forEach((p) => {
    const name = variantColorOf(p);
    if (isSoldOut(p) || seen.has(name)) return;
    seen.set(name, { name, hex: variantHexOf(p, ''), image: p.image });
  });
  return [...seen.values()];
};

/* Todo card mostra ao menos a cor do próprio produto (mesmo esgotado), para exibir "1 cor disponível" */
const swatchesWithFallback = (list: EyewearProduct[], own: EyewearProduct = list[0]) => {
  const swatches = swatchesOf(list);
  return swatches.length ? swatches : [{ name: variantColorOf(own), hex: variantHexOf(own, ''), image: own.image }];
};

/* Vitrines: um card por grupo (a variação principal, ou a primeira com estoque), mantendo a ordem da lista (esgotados no fim) */
export const collapseVariants = (products: EyewearProduct[]): EyewearProduct[] => {
  const groups = groupByVariant(products);
  const chosen = new Map<string, EyewearProduct>();
  groups.forEach((list, key) => chosen.set(key, sortVariants(list)[0]));
  const seen = new Set<string>();
  const result: EyewearProduct[] = [];
  products.forEach((p) => {
    const key = variantKeyOf(p);
    if (!key) {
      result.push({ ...p, variantSwatches: swatchesWithFallback([p]) });
      return;
    }
    if (seen.has(key)) return;
    seen.add(key);
    const list = groups.get(key)!;
    const pick = chosen.get(key)!;
    result.push({ ...pick, variantCount: list.length, variantSwatches: swatchesWithFallback(list, pick) });
  });
  return soldOutLast(result);
};

/* Filtro de cor da loja: só nomes de cor de verdade (o VM7 manda apenas o código numérico, que não serve ao cliente) */
export const colorFilterNameOf = (product: EyewearProduct): string => {
  // "Dourado 001/58" vira "Dourado"; só o código ("C4", "622/T357") não entra no filtro
  const name = variantColorOf(product).split(' ').filter((word) => !/\d/.test(word) || /^G-?15$/i.test(word)).join(' ');
  return /[a-zà-ú]{3,}/i.test(name) ? name : '';
};

/* Cor do círculo de cada nome de cor do filtro (primeiro produto com aquele nome) */
export const colorFilterOptions = (products: EyewearProduct[]): { names: string[]; hexByName: Record<string, string> } => {
  const hexByName: Record<string, string> = {};
  products.forEach((p) => {
    const name = colorFilterNameOf(p);
    if (name && !(name in hexByName)) hexByName[name] = variantHexOf(p);
  });
  return { names: Object.keys(hexByName).sort((a, b) => a.localeCompare(b, 'pt-BR')), hexByName };
};
