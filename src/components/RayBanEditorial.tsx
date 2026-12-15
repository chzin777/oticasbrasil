import React, { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { useNavigate } from '../lib/navigation';
import { productPath } from '../lib/productUrl';
import type { EyewearProduct } from '../types';

/* Óculos da foto: Ray-Ban Classic 3025L (dourado, lente verde). Inativo no painel, o link dele some e fica só o da marca */
const PHOTO_PRODUCT_ID = '46299';

/* Seção conceitual da Ray-Ban na home: a foto é a protagonista, com o título no céu e os links na pedra.
   A foto se aproxima de leve conforme a página rola (parada para quem prefere menos movimento). */
export const RayBanEditorial: React.FC<{ products: EyewearProduct[] }> = ({ products }) => {
  const navigate = useNavigate();
  const ref = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const scale = useTransform(scrollYProgress, [0, 1], [1, 1.08]);
  const photoProduct = products.find((product) => product.id === PHOTO_PRODUCT_ID);

  return (
    <section
      ref={ref}
      aria-labelledby="rayban-editorial-titulo"
      className="relative aspect-[4/5] w-full overflow-hidden sm:aspect-[16/9] sm:rounded-3xl"
      style={{ background: '#8d7350' }}
    >
      <motion.img
        src="/rayban-aviador.webp"
        alt="Ray-Ban Aviador dourado com lentes verdes sobre uma pedra à beira-mar"
        width={1344}
        height={756}
        loading="lazy"
        decoding="async"
        className="absolute inset-0 h-full w-full object-cover object-[33%_50%] sm:object-center"
        style={reduceMotion ? undefined : { scale }}
      />
      {/* Escurece só o céu e a base, para o texto; o óculos fica com a luz original */}
      <div
        className="absolute inset-0"
        aria-hidden="true"
        style={{ background: 'linear-gradient(180deg, rgba(38,28,14,0.62) 0%, rgba(38,28,14,0.28) 20%, transparent 36%, transparent 62%, rgba(38,28,14,0.78) 100%)' }}
      />

      <div className="absolute inset-x-0 top-0 p-6 text-white sm:p-8 lg:p-12">
        <p className="text-xs font-semibold sm:text-sm lg:text-base">Ray-Ban Aviador</p>
        <h2 id="rayban-editorial-titulo" className="mt-1 text-balance text-[2.6rem] font-bold leading-[1] tracking-tight sm:text-5xl lg:mt-2 lg:text-7xl">
          Todo mundo já quis um.
        </h2>
      </div>

      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-4 p-6 text-white sm:flex-row sm:items-end sm:justify-between sm:gap-8 sm:p-8 lg:p-12">
        <p className="max-w-sm text-balance text-sm leading-relaxed sm:text-base lg:text-lg">
          O dourado de lente verde, original e com nota fiscal. Falta só o seu.
        </p>
        <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-3">
          <button
            type="button"
            onClick={() => navigate(`/todos-os-produtos?marca=${encodeURIComponent('RAY BAN')}`)}
            className="rounded-full px-6 py-3 text-sm font-bold transition-transform hover:-translate-y-0.5 active:scale-95 lg:text-base cursor-pointer"
            style={{ background: '#ffffff', color: '#061748' }}
          >
            Ver todos os Ray-Ban
          </button>
          {photoProduct && (
            <button
              type="button"
              onClick={() => navigate(productPath(photoProduct))}
              className="text-sm font-bold text-white underline decoration-white/50 underline-offset-4 transition-colors hover:decoration-white lg:text-base cursor-pointer"
            >
              Quero esse da foto
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
