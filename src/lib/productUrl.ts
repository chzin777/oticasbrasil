/* Endereço do produto com o nome no link (bom para o Google): /produto/oculos-de-sol-ray-ban-rb4165-43245.
   O código numérico fica no fim, então links antigos (/produto/43245) continuam funcionando.
   Mesma regra em server/productUrl.js. */

export const slugify = (text: string) =>
  String(text || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90)
    .replace(/-+$/g, '');

export const productSlug = (product: { id: string; name: string }) => {
  if (!/^\d+$/.test(product.id)) return encodeURIComponent(product.id);
  const words = slugify(product.name);
  return words ? `${words}-${product.id}` : product.id;
};

export const productPath = (product: { id: string; name: string }) => `/produto/${productSlug(product)}`;

/* Código do produto a partir do trecho do link: o próprio código ou o número no fim do slug */
export const productIdCandidates = (slug: string) => {
  let decoded = slug;
  try { decoded = decodeURIComponent(slug); } catch { /* já decodificado */ }
  const trailing = /-(\d+)$/.exec(decoded)?.[1];
  return trailing && trailing !== decoded ? [decoded, trailing] : [decoded];
};
