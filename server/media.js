/* Fotos leves: tira as imagens embutidas (base64) dos dados da loja e entrega cada foto no tamanho em que ela aparece. */
import { createHash, randomUUID } from 'node:crypto';
import { access, mkdir, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const EXTENSIONS = { jpeg: 'jpg', jpg: 'jpg', png: 'png', webp: 'webp', gif: 'gif' };
const INLINE_IMAGE = /^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/\s]+={0,2})$/;
const exists = (file) => access(file).then(() => true, () => false);

/* Escreve num arquivo temporário e troca o nome: ninguém lê uma foto pela metade */
const writeAtomic = async (file, content) => {
  const temporary = `${file}.${randomUUID()}.tmp`;
  await writeFile(temporary, content, { mode: 0o644 });
  await rename(temporary, file);
};

/* Troca no próprio objeto cada imagem em base64 por /media/inline-<hash>.<ext>, gravando o arquivo na primeira vez.
   Devolve false se alguma não pôde ser gravada (ela continua embutida). */
export const externalizeInlineImages = async (value, mediaDirectory) => {
  let complete = true;
  const visit = async (node) => {
    if (!node || typeof node !== 'object') return;
    for (const key of Object.keys(node)) {
      const item = node[key];
      if (typeof item !== 'string') {
        await visit(item);
        continue;
      }
      if (!item.startsWith('data:image/')) continue;
      const match = INLINE_IMAGE.exec(item);
      if (!match) continue;
      const content = Buffer.from(match[2], 'base64');
      const name = `inline-${createHash('sha256').update(content).digest('hex').slice(0, 32)}.${EXTENSIONS[match[1]]}`;
      const file = path.join(mediaDirectory, name);
      try {
        if (!(await exists(file))) {
          await mkdir(mediaDirectory, { recursive: true });
          await writeAtomic(file, content);
        }
        node[key] = `/media/${name}`;
      } catch (error) {
        complete = false;
        console.error('[media] Não foi possível gravar a imagem embutida:', error.message);
      }
    }
  };
  await visit(value);
  return complete;
};

/* Larguras aceitas: lista fechada para ninguém encher o disco pedindo tamanhos aleatórios */
const WIDTHS = new Set([160, 400, 800, 1400]);
const RESIZABLE = /\.(jpe?g|png|webp)$/i;

let sharpModule;
const loadSharp = () => {
  sharpModule ??= import('sharp').then(({ default: sharp }) => {
    sharp.concurrency(1);
    sharp.cache(false);
    return sharp;
  });
  return sharpModule;
};

/* No máximo 3 fotos reduzidas ao mesmo tempo, para a primeira visita não disputar processador com os pedidos */
let running = 0;
const waiting = [];
const limited = async (task) => {
  if (running >= 3) await new Promise((resolve) => waiting.push(resolve));
  running += 1;
  try {
    return await task();
  } finally {
    running -= 1;
    waiting.shift()?.();
  }
};

/* GET /media/<foto>?w=800: versão WebP reduzida, gerada uma vez e guardada em media/.cache.
   Sem ?w, largura desconhecida ou qualquer falha: segue para o arquivo original. */
export const resizedMedia = (mediaDirectory) => {
  const pending = new Map();
  return async (req, res, next) => {
    const width = Number(req.query.w);
    if (!['GET', 'HEAD'].includes(req.method) || !WIDTHS.has(width) || !RESIZABLE.test(req.path)) return next();
    try {
      const relative = path.normalize(decodeURIComponent(req.path)).replace(/^[/\\]+/, '');
      const source = path.join(mediaDirectory, relative);
      if (relative.split(/[/\\]/).some((part) => part.startsWith('.')) || !source.startsWith(mediaDirectory + path.sep)) return next();
      const target = path.join(mediaDirectory, '.cache', `w${width}`, `${relative}.webp`);
      if (!(await exists(target))) {
        if (!pending.has(target)) {
          pending.set(target, limited(async () => {
            await stat(source);
            const sharp = await loadSharp();
            const content = await sharp(source)
              .rotate()
              .resize({ width, withoutEnlargement: true })
              .webp({ quality: 82 })
              .toBuffer();
            await mkdir(path.dirname(target), { recursive: true });
            await writeAtomic(target, content);
          }).finally(() => pending.delete(target)));
        }
        await pending.get(target);
      }
      res.set('Cache-Control', 'public, max-age=31536000, immutable');
      res.type('image/webp');
      return res.sendFile(target, { dotfiles: 'allow', cacheControl: false }, (error) => {
        if (error && !res.headersSent) next();
      });
    } catch {
      return next();
    }
  };
};
