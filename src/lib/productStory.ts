import type { EyewearProduct } from '../types';
import { colorFilterNameOf, variantSizeOf } from './variants';

/* Texto de "Sobre o Produto": o escrito pela equipe quando existe; senão é montado com o cadastro, porque a descrição
   que vem do VM7 é só o nome do sistema ("OCS POLAROID REF 4103/S 2M2 58 - POLAROID"). */

const filled = (value?: string) => {
  const text = String(value || '').replace(/[^\S\n]+/g, ' ').trim();
  return text.toUpperCase() === 'N/A' ? '' : text;
};
const wordsOf = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]+/g) ?? [];

const isSystemText = (text: string) => /^(?:OCS|ARM|CLIP\S*)\s/i.test(text) || /\bREF\b/.test(text);

/* A descrição diz algo além do nome? */
const addsToName = (text: string, product: EyewearProduct) => {
  const known = new Set(wordsOf(`${product.name} ${product.brand}`));
  return wordsOf(text).filter((word) => word.length > 1 && !known.has(word)).length >= 3;
};

/* Material: o do cadastro, senão o da subcategoria do VM7 ("OCS ACETATO", "ARM MISTA") */
export const frameMaterialOf = (product: EyewearProduct): string => {
  if (filled(product.material)) return filled(product.material);
  const group = filled(product.subcategory).toUpperCase();
  if (group.includes('ACETATO')) return 'Acetato';
  if (group.includes('METAL')) return 'Metal';
  return /\bMIST[OA]\b/.test(group) ? 'Misto' : '';
};

/* Tamanho da lente em mm: o do cadastro, senão o número final do nome do VM7 ("... 2M2 58") */
export const lensSizeOf = (product: EyewearProduct): string => {
  if (filled(product.specs?.lensWidth)) return filled(product.specs.lensWidth);
  const size = variantSizeOf(product).match(/^\d{2}(?!\d)/)?.[0]
    ?? (isSystemText(filled(product.description)) ? filled(product.description).replace(/ - [^-]+$/, '').match(/\s(\d{2})$/)?.[1] : undefined);
  return size && Number(size) >= 38 && Number(size) <= 70 ? `${size} mm` : '';
};

const withUnit = (value: string) => (/^\d+([.,]\d+)?$/.test(value) ? `${value} mm` : value);

export const productStoryOf = (product: EyewearProduct): string => {
  const written = filled(product.fullStory);
  if (written) return written;
  const description = filled(product.description);
  if (description && !isSystemText(description) && addsToName(description, product)) return description;

  const name = filled(product.name);
  if (!/^óculos /i.test(name)) return name;
  const smart = /\bMETA\b/i.test(`${product.brand} ${name}`);
  const sun = /^óculos de sol/i.test(name);
  const material = frameMaterialOf(product);
  const frame = material === 'Misto' ? 'armação de materiais combinados' : material ? `armação em ${material.toLowerCase()}` : '';
  const intro = smart
    ? `, óculos inteligente${frame ? ` com ${frame}` : ''}`
    : sun
      ? `, com ${frame ? `${frame} e ` : ''}lentes com proteção UV`
      : `, ${frame ? `com ${frame}, ` : ''}${frame ? 'pronta' : 'pronto'} para receber as lentes da sua receita`;
  const sizes = [
    lensSizeOf(product) && `lente de ${withUnit(lensSizeOf(product))}`,
    filled(product.specs?.bridgeWidth) && `ponte de ${withUnit(filled(product.specs.bridgeWidth))}`,
    filled(product.specs?.templeLength) && `haste de ${withUnit(filled(product.specs.templeLength))}`,
  ].filter(Boolean);
  const color = colorFilterNameOf(product);

  const details = [
    color && `Cor: ${color}.`,
    sizes.length > 0 && `Medidas: ${sizes.join(', ')}.`,
    /clip\s*-?on/i.test(`${name} ${product.subcategory ?? ''}`) && 'Acompanha clip-on.',
  ].filter(Boolean).join('\n');
  return [
    `${name}${intro}.`,
    details,
    'Produto original, com nota fiscal. Entregamos para todo o Brasil, e você também pode retirar na loja.',
  ].filter(Boolean).join('\n\n');
};
