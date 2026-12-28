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

/* "Sobre o Produto": vídeo (quando cadastrado) e o texto intercalado com as fotos da galeria, menos a principal */
export const ProductStory: React.FC<{ product: EyewearProduct; images: string[] }> = ({ product, images }) => {
  const blocks = productStoryOf(product).split(/\n\s*\n/).filter((block) => block.trim());
  const photos = images.slice(1, 4);
  return (
    <div className="flex flex-col gap-5">
      {product.videoUrl && <ProductVideo key={product.id} url={product.videoUrl} name={product.name} />}
      {blocks.map((block, index) => {
        const image = photos[index];
        const text = <p className="whitespace-pre-line text-sm leading-relaxed text-[#45464f]">{block}</p>;
        if (!image) return <React.Fragment key={index}>{text}</React.Fragment>;
        return (
          <div key={index} className="grid items-center gap-4 sm:grid-cols-2">
            <div className={index % 2 ? 'sm:order-2' : ''}>{text}</div>
            <img
              src={photo(image, 800)}
              alt={`${product.name} - detalhe ${index + 1}`}
              loading="lazy"
              decoding="async"
              className="aspect-[4/3] w-full rounded-xl border border-[#eceef0] bg-white object-contain p-2"
            />
          </div>
        );
      })}
    </div>
  );
};
