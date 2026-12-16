import { erpNameOf, erpVariantOf, modelKeyOf } from './productNames.js';

/* Produtos como a loja mostra: estoque atual do VM7, cores do mesmo modelo juntas e posição nas vendas das lojas.
   Nada daqui é salvo: o cadastro e o painel continuam iguais. */

const LOW_STOCK_MAX = 3;
const filled = (value) => {
  const text = String(value ?? '').trim();
  return text && text !== 'N/A' && text !== 'Padrão' ? text : '';
};

/* Produto do VM7 (código numérico). Os cadastrados à mão e o kit da sacola não têm controle de estoque */
export const isErpProduct = (product) => /^\d+$/.test(String(product?.id ?? ''));
const entryOf = (product, stock) => stock?.get(String(product.id)) ?? stock?.get(String(product.sku || '').trim());

/* Unidades à venda; null = sem controle de estoque (ou catálogo do VM7 indisponível). O VM7 só lista o que tem saldo: fora da lista = zero */
export const availableUnits = (product, stock) => {
  if (!stock || !isErpProduct(product)) return null;
  return Math.max(0, entryOf(product, stock)?.total ?? 0);
};

export const productModelKey = (product, stock) =>
  modelKeyOf(erpNameOf(product, entryOf(product, stock)?.name) || product.name, product.brand);

export const withLiveStock = (product, stock) => {
  const units = availableUnits(product, stock);
  const modelKey = productModelKey(product, stock);
  const entry = units === null ? null : entryOf(product, stock);
  return {
    ...product,
    ...(modelKey ? { modelKey } : {}),
    lowStock: units !== null && units > 0 && units <= LOW_STOCK_MAX,
    ...(units === null ? {} : {
      stock: units,
      stockByStore: [...(entry?.byStore ?? [])].filter(([, quantity]) => quantity > 0)
        .map(([store, quantity]) => ({ store, storeName: entry.storeNames?.get(store) || '', stock: quantity })),
    }),
  };
};

/* Nome da cor para o cliente: o do painel, o do cadastro, a palavra no fim do nome ("... CRM41685 Latte") ou o código de cor do VM7 */
const colorLabelOf = (product, erpColor) => {
  const color = filled(product.colorName);
  // "Ray Ban Oval Azul Degradê": cor escrita no meio do nome
  const words = product.name.match(/(?:Preto|Branco|Azul|Verde|Rosa|Dourado|Prata|Marrom|Havana|Cinza|Black|Blue)(?: Degradê)?(?![\p{L}])/iu)?.[0];
  const inName = product.name.match(/\d\S*\s+([\p{L} ]{3,24})$/u)?.[1]?.trim();
  return filled(product.variantLabel) || (color && !/^[\d\s/.-]+$/.test(color) ? color : '')
    || (inName ? inName[0].toUpperCase() + inName.slice(1) : '') || words || erpColor || color || String(product.sku || product.id);
};

/* Junta as cores do mesmo modelo num grupo só, inclusive os grupos antigos que separaram códigos iguais. 'none' = separado pela equipe */
export const groupByModel = (products, stock) => {
  const parent = new Map();
  const find = (key) => {
    let root = key;
    while (parent.get(root) !== root) root = parent.get(root);
    return root;
  };
  const join = (a, b) => {
    for (const key of [a, b]) if (!parent.has(key)) parent.set(key, key);
    const [left, right] = [find(a), find(b)];
    if (left !== right) parent.set(right, left);
  };
  const keys = (product) => [product.modelKey && `modelo:${product.modelKey}`, product.variantGroup].filter(Boolean);
  const grouped = products.filter((product) => product.variantGroup !== 'none');
  grouped.forEach((product) => keys(product).forEach((key, _index, all) => join(all[0], key)));

  const groups = new Map();
  grouped.forEach((product) => {
    const [key] = keys(product);
    if (!key) return;
    const root = find(key);
    if (groups.has(root)) groups.get(root).push(product);
    else groups.set(root, [product]);
  });

  const changes = new Map();
  groups.forEach((list, root) => {
    if (list.length < 2) return;
    const rows = list.map((product) => {
      const erp = erpVariantOf(erpNameOf(product, entryOf(product, stock)?.name), product.brand);
      return { product, erp, label: colorLabelOf(product, erp.color), size: filled(product.variantSize) || erp.size || filled(product.calibre).match(/^\d{2}(?!\d).*$/)?.[0] || '' };
    });
    const count = (label, size) => rows.filter((row) => row.label.toLowerCase() === label.toLowerCase() && row.size === size).length;
    const labels = rows.map((row) => {
      if (count(row.label, row.size) < 2) return row.label;
      // Duas peças com a mesma cor e tamanho: o código da cor separa uma da outra
      return row.erp.color && row.erp.color !== row.label ? `${row.label} ${row.erp.color}` : `${row.label} ${row.product.id}`;
    });
    rows.forEach(({ product, size }, index) => {
      const repeated = labels.some((label, other) => other !== index && label === labels[index] && rows[other].size === size);
      changes.set(product.id, {
        variantGroup: root,
        variantLabel: repeated ? `${labels[index]} ${product.id}` : labels[index],
        ...(size ? { variantSize: size } : {}),
      });
    });
  });
  return products.map((product) => (changes.has(product.id) ? { ...product, ...changes.get(product.id) } : product));
};

/* Posição de cada modelo nas vendas das lojas (1 = mais vendido): Map modelKey ou código -> posição. Só a posição vai para o navegador */
export const rankSales = (sales) => {
  const totals = new Map();
  for (const sale of sales) {
    const key = modelKeyOf(sale.description, sale.brand) || String(sale.code);
    totals.set(key, (totals.get(key) || 0) + (Number(sale.quantity) || 0));
  }
  return new Map([...totals.entries()].filter(([, units]) => units > 0).sort((a, b) => b[1] - a[1]).map(([key], index) => [key, index + 1]));
};

export const withSalesRank = (product, ranks) => {
  const rank = ranks?.get(product.modelKey) ?? ranks?.get(String(product.id));
  return rank ? { ...product, salesRank: rank } : product;
};
