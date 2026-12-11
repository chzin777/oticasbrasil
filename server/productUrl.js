/* Endereço do produto com o nome no link: mesma regra de src/lib/productUrl.ts */

export const slugify = (text) =>
  String(text || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90)
    .replace(/-+$/g, '');

export const productSlug = (product) => {
  if (!/^\d+$/.test(String(product.id))) return encodeURIComponent(product.id);
  const words = slugify(product.name);
  return words ? `${words}-${product.id}` : String(product.id);
};

export const productPath = (product) => `/produto/${productSlug(product)}`;
