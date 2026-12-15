import React, { useEffect, useRef, useState } from 'react';
import { photo, type PhotoWidth } from '../lib/photo';

/* Enquadramento da foto do óculos: onde ele está na foto (0 a 1), a proporção da foto e o quanto clarear o fundo até ficar branco */
interface PhotoFrame {
  x: number;
  y: number;
  width: number;
  height: number;
  aspect: number;
  brightness: number;
}

/* 'cover' = foto com cenário ou pessoa, preenche o quadro; 'contain' = não deu para medir, mostra a foto inteira */
type PhotoFit = PhotoFrame | 'cover' | 'contain';

const SAMPLE_SIZE = 240;
const TARGET_WIDTH = 0.84;
const TARGET_HEIGHT = 0.7;
const MAX_ZOOM = 3;
/* Fotos do site da Ray-Ban não deixam medir, mas seguem todas o mesmo enquadramento */
const RAY_BAN_FRAME: PhotoFrame = { x: 0.11, y: 0.29, width: 0.77, height: 0.57, aspect: 2, brightness: 1 };
const measured = new Map<string, PhotoFit>();

const measure = (img: HTMLImageElement): PhotoFit => {
  const aspect = img.naturalWidth / img.naturalHeight;
  const w = Math.max(1, Math.round(aspect >= 1 ? SAMPLE_SIZE : SAMPLE_SIZE * aspect));
  const h = Math.max(1, Math.round(aspect >= 1 ? SAMPLE_SIZE / aspect : SAMPLE_SIZE));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return 'contain';
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, w, h);
  context.drawImage(img, 0, 0, w, h);
  // Foto de outro site sem permissão de leitura dispara erro aqui (tratado por quem chama)
  const { data } = context.getImageData(0, 0, w, h);
  const pixel = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };

  // Fundo = cantos da foto; precisa ser claro, sem cor e igual nos quatro cantos
  const corners = [pixel(1, 1), pixel(w - 2, 1), pixel(1, h - 2), pixel(w - 2, h - 2)];
  const background = [0, 1, 2].map((c) => corners.reduce((sum, corner) => sum + corner[c], 0) / corners.length);
  const plain = Math.min(...background) >= 222
    && Math.max(...background) - Math.min(...background) <= 12
    && corners.every((corner) => corner.every((value, c) => Math.abs(value - background[c]) <= 14));
  if (!plain) return 'cover';

  let left = w;
  let right = -1;
  let top = h;
  let bottom = -1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const difference = Math.max(
        Math.abs(data[i] - background[0]),
        Math.abs(data[i + 1] - background[1]),
        Math.abs(data[i + 2] - background[2]),
      );
      // 30: ignora a sombra suave no chão e o ruído do JPEG
      if (difference > 30) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right - left < w * 0.08 || bottom - top < h * 0.04) return 'contain';
  return {
    x: left / w,
    y: top / h,
    width: (right - left + 1) / w,
    height: (bottom - top + 1) / h,
    aspect,
    // Pelo canto mais escuro, para não sobrar a marca da borda da foto sobre o card branco
    brightness: Math.max(1, 255 / Math.min(...corners.flat())),
  };
};

const frameStyle = (frame: PhotoFrame, ratio: number): React.CSSProperties => {
  // zoom = largura da foto em relação à largura do quadro
  const zoom = Math.min(
    TARGET_WIDTH / frame.width,
    (TARGET_HEIGHT * frame.aspect) / (frame.height * ratio),
    MAX_ZOOM,
  );
  const photoHeight = (zoom * ratio) / frame.aspect;
  return {
    position: 'absolute',
    maxWidth: 'none',
    width: `${zoom * 100}%`,
    height: `${photoHeight * 100}%`,
    left: `${(0.5 - (frame.x + frame.width / 2) * zoom) * 100}%`,
    top: `${(0.5 - (frame.y + frame.height / 2) * photoHeight) * 100}%`,
    filter: frame.brightness > 1.004 ? `brightness(${frame.brightness.toFixed(3)})` : undefined,
  };
};

/* Foto de produto padronizada: óculos inteiro, centralizado, sempre do mesmo tamanho e com fundo branco,
   qualquer que seja a foto cadastrada. O pai precisa ser `relative`, `overflow-hidden` e ter a proporção `ratio` (largura/altura). */
export const FramedProductImage: React.FC<{
  src: string;
  alt: string;
  ratio?: number;
  className?: string;
  decorative?: boolean;
  /** Largura da versão baixada (lib/photo) */
  width?: PhotoWidth;
}> = ({ src, alt, ratio = 4 / 3, className = '', decorative = false, width = 800 }) => {
  const ref = useRef<HTMLImageElement>(null);
  const [result, setResult] = useState<{ src: string; fit: PhotoFit } | null>(null);
  const fit = result?.src === src ? result.fit : measured.get(src) ?? 'contain';

  const update = () => {
    const img = ref.current;
    if (!img || !img.complete || !img.naturalWidth) return;
    let next = measured.get(src);
    if (!next) {
      try {
        next = measure(img);
      } catch {
        next = src.startsWith('https://images2.ray-ban.com/') ? RAY_BAN_FRAME : 'contain';
      }
      measured.set(src, next);
    }
    setResult({ src, fit: next });
  };

  // Foto que terminou de carregar antes de a página ficar interativa não dispara onLoad
  useEffect(update, [src]);

  return (
    <img
      ref={ref}
      src={photo(src, width)}
      alt={alt}
      aria-hidden={decorative || undefined}
      loading="lazy"
      decoding="async"
      onLoad={update}
      className={`${typeof fit === 'string' ? `absolute inset-0 h-full w-full ${fit === 'cover' ? 'object-cover' : 'object-contain p-[6%]'}` : ''} ${className}`}
      style={typeof fit === 'string' ? undefined : frameStyle(fit, ratio)}
    />
  );
};
