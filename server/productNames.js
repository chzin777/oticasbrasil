/* Nome que o cliente vê: traduz o cadastro do VM7 ("OCS RAY BAN REF 0RB4165L 622/7157" -> "Óculos de Sol Ray Ban Justin RB4165L").
   Vale só na saída (loja, e-mails, Google e pedidos novos); o cadastro e o nome interno do painel não mudam. */

const tidy = (value) => String(value || '').replace(/\s+/g, ' ').trim();

const BRANDS = { MIUMIU: 'Miu Miu', 'DOLCE & GABBANA': 'Dolce & Gabbana', 'ST. PIERRE': 'Saint Pierre', 'RAY BAN JUNIOR': 'Ray Ban Junior' };
const brandName = (brand) => BRANDS[brand] || brand.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_match, start, letter) => start + letter.toUpperCase());

const RAY_BAN_MODELS = { 2140: 'Wayfarer', 4165: 'Justin', 3025: 'Aviator', 3016: 'Clubmaster' };

const typeFor = (product, prefix) => (prefix === 'OCS' || (!prefix && product.category === 'oculos-de-sol') ? 'Óculos de Sol' : 'Óculos de Grau');

/* Mesma chave de src/lib/variants.ts (autoVariantKey): sem o "REF" no nome, as cores do modelo deixariam de se juntar */
const variantGroupOf = (product, name, rayBan) => {
  const match = name.match(/\bREF(?:\b|[\s\-_.]|(?=\d))[\s\-_.]*([A-Z0-9]+)\s*(.*)$/);
  if (!match) return undefined;
  let model = match[1].replace(/^0+(?=[A-Z])/, '');
  if (rayBan) model = model.replace(/^(?:RB|RX|RY)+(?=\d)/, '');
  const rest = match[2].replace(/[\s\-_]+/g, ' ').trim();
  return model.length >= 2 && rest ? `auto:${product.category}|${tidy(product.brand).toUpperCase()}|${model}` : undefined;
};

const fromErpName = (product, name) => {
  const upper = name.toUpperCase();
  const brand = tidy(product.brand).toUpperCase();
  const rayBan = /RAY\s*-?\s*BAN/.test(brand);
  const prefix = upper.slice(0, 3);
  const marked = upper.match(/\bREF(?=[\s\-_.\d])[\s\-_.]*([A-Z0-9/]+)/)?.[1];
  const rest = upper.slice(4);
  let model = marked || (brand && rest.startsWith(`${brand} `) ? rest.slice(brand.length + 1) : rest);
  model = model.replace(/^0+(?=[A-Z])/, '');
  // Cor grudada no modelo ("RSV6026S5123215", cor 5123215)
  const color = tidy(product.colorName);
  if (/^\d{4,}$/.test(color) && model.endsWith(color) && model.length > color.length + 2) model = model.slice(0, -color.length);
  if (rayBan && /^\d{4}[A-Z]*$/.test(model)) model = `${prefix === 'OCS' ? 'RB' : 'RX'}${model}`;
  const known = rayBan && prefix === 'OCS' ? RAY_BAN_MODELS[model.match(/^RB(\d{4})/)?.[1]] : '';
  const group = product.variantGroup ? undefined : variantGroupOf(product, upper, rayBan);
  return {
    ...product,
    name: [typeFor(product, prefix), brand && brandName(brand), known, model].filter(Boolean).join(' '),
    ...(group ? { variantGroup: group } : {}),
  };
};

export const withCustomerName = (product) => {
  if (!product || typeof product.name !== 'string') return product;
  const name = tidy(product.name);
  if (/^(?:OCS|ARM) /i.test(name)) return fromErpName(product, name);
  if (!/^óculos /i.test(name)) return name === product.name ? product : { ...product, name };
  const fixed = name
    .replace(/^óculos (?:de )?(sol|grau)(?= )/i, (_match, type) => `Óculos de ${type.toLowerCase() === 'sol' ? 'Sol' : 'Grau'}`)
    .replace(/^óculos (?:de )?(?!de |sol |grau )/i, () => `${typeFor(product)} `)
    .replace(/^(Óculos de (?:Sol|Grau)) Feminina /, '$1 Feminino ')
    .replace(/ 0([A-Z]{2}) ?(?=\d{4})/, ' $1');
  return fixed === product.name ? product : { ...product, name: fixed };
};

/* Modelo do fabricante tirado do nome do VM7, igual para todas as cores e tamanhos: "OCS RAY BAN REF 0RB4437L 601/8G55" e
   "... 0RB4437L 710/7355" -> "OCS|RAY BAN|4437". null = nome sem referência confiável */
export const modelKeyOf = (erpName, brandName) => {
  // Produto fora do catálogo do VM7: lê do nome da loja ("Óculos de Sol Ray Ban RB3768")
  const name = tidy(erpName).toUpperCase().replace(/^ÓCULOS DE SOL /, 'OCS ').replace(/^ÓCULOS DE GRAU /, 'ARM ');
  const brand = tidy(brandName).toUpperCase();
  const prefix = name.match(/^(OCS|ARM) /)?.[1];
  if (!prefix || !brand) return null;
  const rest = name.slice(4);
  const reference = name.match(/\bREF(?=[\s\-_.\d])[\s\-_.]*(.+)$/)?.[1] ?? (rest.startsWith(`${brand} `) ? rest.slice(brand.length + 1) : '');
  const parts = reference.split(/[\s\-_]+/).filter(Boolean).map((part) => part.replace(/^0+(?=[A-Z])/, ''));
  if (!parts.length) return null;
  // "MU 04UV", "PR 52ZV": a sigla da marca vem separada do modelo
  let model = /^[A-Z]{1,3}$/.test(parts[0]) && parts[1] ? parts[0] + parts[1] : parts[0];
  // Ray-Ban: 3025 e 3025L, 3548N e 3548NL são tamanhos e lentes do mesmo desenho
  if (/RAY\s*-?\s*BAN/.test(brand)) model = model.replace(/^(?:RB|RX|RY)+(?=\d)/, '').replace(/^(\d{4})(?:NL|L|N)$/, '$1');
  return /\d/.test(model) && model.length >= 3 ? `${prefix}|${brand}|${model}` : null;
};
