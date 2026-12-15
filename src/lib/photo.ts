/* Fotos de produto (/media) no tamanho em que aparecem: o servidor gera a versão WebP menor (server/media.js).
   160 = miniatura, 400 = círculos e fotos pequenas, 800 = cards, 1400 = foto grande da página do produto. */
export type PhotoWidth = 160 | 400 | 800 | 1400;

const RESIZABLE = /^\/media\/[^?#]+\.(jpe?g|png|webp)$/i;

export const photo = <T extends string | null | undefined>(src: T, width: PhotoWidth): T | string =>
  (src && RESIZABLE.test(src) ? `${src}?w=${width}` : src);

/* Para fotos de ponta a ponta no celular: o navegador escolhe conforme a tela */
export const photoSet = (src: string): string | undefined =>
  (RESIZABLE.test(src) ? `${photo(src, 400)} 400w, ${photo(src, 800)} 800w, ${photo(src, 1400)} 1400w` : undefined);
