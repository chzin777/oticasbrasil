import React, { useState } from 'react';
import type { EyewearProduct } from '../types';
import { photo } from '../lib/photo';
import { productStoryOf } from '../lib/productStory';
import { youtubeVideoOf } from '../lib/youtube';

/* Vídeo do produto: mostra só a capa; o player do YouTube carrega quando o cliente toca */
const ProductVideo: React.FC<{ url: string; name: string }> = ({ url, name }) => {
  const [playing, setPlaying] = useState(false);
  const video = youtubeVideoOf(url);
  if (!video) return null;
  return (
    <div className={`relative w-full overflow-hidden rounded-xl bg-black ${video.vertical ? 'mx-auto aspect-[9/16] max-w-[300px]' : 'aspect-video'}`}>
      {playing ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0&playsinline=1`}
          title={`Vídeo: ${name}`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          className="absolute inset-0 h-full w-full border-0"
        />
      ) : (
        <button type="button" onClick={() => setPlaying(true)} aria-label={`Assistir ao vídeo: ${name}`} className="group absolute inset-0 cursor-pointer">
          <img src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
          <span className="absolute inset-0 flex items-center justify-center bg-black/20">
            <span className="material-symbols-outlined rounded-full bg-white p-2 text-[44px] text-[#061748] shadow-lg transition-transform group-hover:scale-110">play_circle</span>
          </span>
        </button>
      )}
    </div>
  );
};

/* Bloco só de linhas "Nome: valor" (com ou sem um título em cima), como a ficha escrita pela equipe */
const factsOf = (block: string) => {
  const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
  const pairOf = (line: string) => line.match(/^([^:]{2,32}):\s*(\S.*)$/);
  const title = lines.length > 2 && !pairOf(lines[0]) ? lines[0] : '';
  const rows = lines.slice(title ? 1 : 0).map(pairOf);
  if (!rows.length || rows.some((row) => !row)) return null;
  return { title, rows: rows.map((row) => ({ label: row![1], value: row![2].charAt(0).toUpperCase() + row![2].slice(1).replace(/\.$/, '') })) };
};

/* "Sobre o Produto": vídeo (quando cadastrado), texto de um lado e fotos do outro na mesma altura, e as medidas em lista embaixo */
export const ProductStory: React.FC<{ product: EyewearProduct; images: string[] }> = ({ product, images }) => {
  const blocks = productStoryOf(product).split(/\n\s*\n/).filter((block) => block.trim()).map((block) => ({ block, facts: factsOf(block) }));
  const texts = blocks.filter(({ facts }) => !facts);
  const facts = blocks.flatMap((item) => (item.facts ? [item.facts] : []));
  // Texto comprido pede as fotos empilhadas; curto, lado a lado: nos dois casos a altura acompanha a do texto
  const long = texts.reduce((total, { block }) => total + block.length, 0) > 450;
  const photos = images.slice(1, 3);
  return (
    <div className="flex flex-col gap-5">
      {product.videoUrl && <ProductVideo key={product.id} url={product.videoUrl} name={product.name} />}
      <div className={photos.length && texts.length ? `grid gap-5 sm:gap-6 ${long || photos.length === 1 ? 'sm:grid-cols-[3fr_2fr]' : 'sm:grid-cols-2'}` : ''}>
        {texts.length > 0 && (
          <div className="flex flex-col justify-center gap-3">
            {texts.map(({ block }, index) => (
              <p key={index} className={`whitespace-pre-line leading-relaxed ${index === 0 ? 'text-base text-[#142344]' : 'text-sm text-[#45464f]'}`}>{block}</p>
            ))}
          </div>
        )}
        {photos.length > 0 && (
          <div className={`grid gap-3 ${photos.length > 1 ? `grid-cols-2 ${long ? 'sm:grid-cols-1' : ''}` : ''}`}>
            {photos.map((image, index) => (
              <span key={image} className={`relative block overflow-hidden rounded-xl border border-[#eceef0] bg-white ${photos.length > 1 ? 'min-h-32' : 'min-h-44'} sm:min-h-40`}>
                <img
                  src={photo(image, 800)}
                  alt={`${product.name} - detalhe ${index + 1}`}
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-0 h-full w-full object-contain p-2"
                />
              </span>
            ))}
          </div>
        )}
      </div>
      {facts.map(({ title, rows }, index) => (
        <div key={index} className="border-t border-[#eceef0] pt-4">
          {title && <h3 className="mb-3 text-sm font-bold text-[#061748]">{title}</h3>}
          <dl className="grid grid-cols-2 gap-x-5 gap-y-3 md:grid-cols-3">
            {rows.map(({ label, value }) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs text-[#68748a]">{label}</dt>
                <dd className="mt-0.5 break-words text-sm font-semibold text-[#061748]">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
};
