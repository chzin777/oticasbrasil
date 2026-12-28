import type { EyewearProduct } from '../types';
import { photo } from './photo';

/* Recorte dos óculos para o provador virtual: acha a foto de frente em fundo claro e tira o fundo no próprio aparelho.
   Fotos de lado, com modelo ou de outro site (o navegador não deixa ler) devolvem null e o provador não aparece. */
export interface FrameCutout {
  canvas: HTMLCanvasElement;
  /** Cor da armação na altura das hastes, para desenhar as hastes quando o rosto vira */
  templeColor: string;
}

const CATEGORIES = ['armacoes', 'oculos-de-sol', 'rayban-meta'];
const MIN_SYMMETRY = 0.8;

export const canTryOn = (product: EyewearProduct) => CATEGORIES.includes(product.category);

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.onload = () => resolve(image);
  image.onerror = reject;
  image.src = src;
});

/* Cor do fundo pela borda da foto; null quando a borda não é lisa e clara */
const backgroundOf = (data: Uint8ClampedArray, width: number, height: number) => {
  const border: number[] = [];
  for (let x = 0; x < width; x += 2) border.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y += 2) border.push(y * width, y * width + width - 1);
  const channel = (offset: number) => border.map((i) => data[i * 4 + offset]).sort((a, b) => a - b)[border.length >> 1];
  const color = [channel(0), channel(1), channel(2)];
  const near = border.filter((i) => color.every((value, c) => Math.abs(data[i * 4 + c] - value) < 14)).length;
  return Math.min(...color) >= 205 && near / border.length > 0.94 ? color : null;
};

export const cutoutFromImage = (image: CanvasImageSource, sourceWidth: number, sourceHeight: number, sunglasses: boolean): FrameCutout | null => {
  const scale = Math.min(1, 1000 / sourceWidth);
  const width = Math.round(sourceWidth * scale);
  const height = Math.round(sourceHeight * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height);
  const { data } = pixels;
  const background = backgroundOf(data, width, height);
  if (!background) return null;

  // Quanto cada ponto é mais escuro ou colorido que o fundo (0 = igual)
  const total = width * height;
  const distance = new Float32Array(total);
  const tint = new Float32Array(total);
  for (let i = 0; i < total; i += 1) {
    const r = background[0] - data[i * 4];
    const g = background[1] - data[i * 4 + 1];
    const b = background[2] - data[i * 4 + 2];
    distance[i] = Math.max(0, r / background[0], g / background[1], b / background[2]);
    tint[i] = Math.max(r, g, b) - Math.min(r, g, b);
  }

  // Lado de fora dos óculos. Fotos de estúdio (fundo cinza) têm sombra no chão, que sai junto: cinza, clara e sempre
  // abaixo do ponto firme mais baixo da coluna. Dentro da lente nada é tirado, mesmo em degradê bem claro.
  const studio = Math.min(...background) < 250;
  const firmBottom = new Int32Array(width).fill(-1);
  for (let i = 0; i < total; i += 1) if (distance[i] > 0.5 || tint[i] > 50) firmBottom[i % width] = Math.floor(i / width);
  const isShadow = (i: number) => studio && distance[i] <= 0.5 && tint[i] <= 45 && Math.floor(i / width) > firmBottom[i % width];
  const outside = new Uint8Array(total);
  const stack: number[] = [];
  const visit = (i: number, from: number) => {
    if (outside[i] || (distance[i] > 0.05 && !isShadow(i)) || Math.abs(distance[i] - distance[from]) > 0.045) return;
    outside[i] = 1;
    stack.push(i);
  };
  for (let x = 0; x < width; x += 1) { visit(x, x); visit(total - 1 - x, total - 1 - x); }
  for (let y = 0; y < height; y += 1) { visit(y * width, y * width); visit(y * width + width - 1, y * width + width - 1); }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % width;
    if (x > 0) visit(i - 1, i);
    if (x < width - 1) visit(i + 1, i);
    if (i >= width) visit(i - width, i);
    if (i < total - width) visit(i + width, i);
  }

  // Sombra de borda marcada: na coluna, de baixo para cima, há uma faixa cinza e depois um vão claro antes da armação
  for (let x = 0; studio && x < width; x += 1) {
    let peak = 0;
    let gap = -1;
    for (let y = height - 1; y > firmBottom[x]; y -= 1) {
      const i = y * width + x;
      if (!isShadow(i)) break;
      peak = Math.max(peak, distance[i]);
      // Voltou a escurecer depois do vão: já é a armação
      if (gap >= 0 && distance[i] > distance[gap * width + x] + 0.03) break;
      if (peak > 0.08 && distance[i] < peak * 0.6 && (gap < 0 || distance[i] <= distance[gap * width + x])) gap = y;
    }
    for (let y = height - 1; gap >= 0 && y >= gap; y -= 1) outside[y * width + x] = 1;
  }

  // Maior objeto da foto, em blocos de 4 px (ignora marca-d'água e poeira)
  const cell = 4;
  const columns = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const filled = new Uint8Array(columns * rows);
  for (let i = 0; i < total; i += 1) {
    if (!outside[i] && distance[i] > 0.1) filled[Math.floor(Math.floor(i / width) / cell) * columns + Math.floor((i % width) / cell)] = 1;
  }
  const reach = studio ? 1 : 2;
  const label = new Int32Array(columns * rows);
  let best = { id: 0, size: 0, left: 0, right: 0, top: 0, bottom: 0 };
  let id = 0;
  for (let start = 0; start < filled.length; start += 1) {
    if (!filled[start] || label[start]) continue;
    id += 1;
    const part = { id, size: 0, left: columns, right: 0, top: rows, bottom: 0 };
    const queue = [start];
    label[start] = id;
    while (queue.length) {
      const i = queue.pop()!;
      const x = i % columns;
      const y = Math.floor(i / columns);
      part.size += 1;
      part.left = Math.min(part.left, x);
      part.right = Math.max(part.right, x);
      part.top = Math.min(part.top, y);
      part.bottom = Math.max(part.bottom, y);
      for (let dy = -reach; dy <= reach; dy += 1) {
        for (let dx = -reach; dx <= reach; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          const next = ny * columns + nx;
          if (nx < 0 || ny < 0 || nx >= columns || ny >= rows || !filled[next] || label[next]) continue;
          label[next] = id;
          queue.push(next);
        }
      }
    }
    if (part.size > best.size) best = part;
  }
  const left = best.left * cell;
  let top = best.top * cell;
  const right = Math.min(width, (best.right + 1) * cell);
  const bottom = Math.min(height, (best.bottom + 1) * cell);
  const boxWidth = right - left;
  // Hastes dobradas que aparecem acima da frente ficariam soltas na testa: corta na linha do alto das lentes
  let lensTop = bottom;
  for (let x = Math.round(left + boxWidth * 0.28); x < left + boxWidth * 0.72; x += 1) {
    if (x > left + boxWidth * 0.42 && x < left + boxWidth * 0.58) continue;
    for (let y = top; y < lensTop; y += 1) if (distance[y * width + x] > 0.2 && !outside[y * width + x]) lensTop = y;
  }
  if (lensTop - top > boxWidth * 0.07) top = Math.round(lensTop - boxWidth * 0.025);
  const boxHeight = bottom - top;
  const ratio = boxWidth / boxHeight;
  if (boxWidth < width * 0.25 || ratio < 1.9 || ratio > 4.6) return null;

  // De frente = o lado esquerdo espelha o direito
  const solid = (x: number, y: number) => {
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    return cx >= 0 && cy >= 0 && cx < columns && cy < rows && label[cy * columns + cx] === best.id;
  };
  let same = 0;
  let any = 0;
  for (let y = top; y < bottom; y += cell) {
    for (let x = 0; x < boxWidth / 2; x += cell) {
      const a = solid(left + x, y);
      const b = solid(right - 1 - x, y);
      const mirrored = a && (b || solid(right - 1 - x - cell, y) || solid(right - 1 - x + cell, y) || solid(right - 1 - x, y - cell) || solid(right - 1 - x, y + cell));
      const reverse = b && (a || solid(left + x - cell, y) || solid(left + x + cell, y) || solid(left + x, y - cell) || solid(left + x, y + cell));
      if (a) { any += 1; if (mirrored) same += 1; }
      if (b) { any += 1; if (reverse) same += 1; }
    }
  }
  if (!any || same / any < MIN_SYMMETRY) return null;

  // Transparência: o que é igual ao fundo some; lente de sol escurece o rosto sem tampar por completo
  const boost = sunglasses ? 1.7 : 1.8;
  const floor = sunglasses ? 0.03 : 0.07;
  for (let i = 0; i < total; i += 1) {
    const x = i % width;
    const y = Math.floor(i / width);
    const inside = !outside[i] && solid(x, y);
    const alpha = inside ? Math.min(sunglasses ? 0.97 : 1, Math.max(0, distance[i] - floor) * boost) : 0;
    if (alpha > 0) {
      for (let c = 0; c < 3; c += 1) data[i * 4 + c] = (data[i * 4 + c] - (1 - alpha) * background[c]) / alpha;
    }
    data[i * 4 + 3] = alpha * 255;
  }
  context.putImageData(pixels, 0, 0);

  const output = document.createElement('canvas');
  output.width = boxWidth;
  output.height = boxHeight;
  const outputContext = output.getContext('2d');
  if (!outputContext) return null;
  outputContext.drawImage(canvas, left, top, boxWidth, boxHeight, 0, 0, boxWidth, boxHeight);

  // Cor média dos pontos firmes na lateral, na parte de cima
  const sum = [0, 0, 0, 0];
  for (let y = top; y < top + boxHeight * 0.45; y += 1) {
    for (let x = left; x < left + boxWidth * 0.06; x += 1) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 150) continue;
      for (let c = 0; c < 3; c += 1) sum[c] += data[i + c];
      sum[3] += 1;
    }
  }
  const templeColor = sum[3] ? `rgb(${sum.slice(0, 3).map((value) => Math.round(value / sum[3])).join(',')})` : 'rgb(60,60,60)';
  return { canvas: output, templeColor };
};

/* Primeira foto de frente do produto. A galeria pode trazer outras cores depois, por isso vale a ordem do cadastro. */
export const findFrameCutout = async (product: EyewearProduct): Promise<FrameCutout | null> => {
  const sources = [...new Set([product.image, ...(product.gallery || [])])].filter(Boolean).slice(0, 4);
  for (const source of sources) {
    try {
      const image = await loadImage(photo(source, 800));
      const cutout = cutoutFromImage(image, image.naturalWidth, image.naturalHeight, product.category !== 'armacoes');
      if (cutout) return cutout;
    } catch { /* foto fora do ar ou de outro site: tenta a próxima */ }
  }
  return null;
};
