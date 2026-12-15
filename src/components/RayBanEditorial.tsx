import React from 'react';
import { useNavigate } from '../lib/navigation';
import { productPath } from '../lib/productUrl';
import type { EyewearProduct } from '../types';
import ScrollExpand from './ScrollExpand';

/* Óculos da foto: Ray-Ban Classic 3025L (dourado, lente verde). Inativo no painel, o link dele some e fica só o da marca */
const PHOTO_PRODUCT_ID = '46299';

/* O cabeçalho é fixo e muda de altura (celular, tablet, faixa de avisos): a foto aberta ocupa a tela abaixo dele */
const headerHeight = () => document.querySelector('header')?.offsetHeight ?? 0;

/* Seção conceitual da Ray-Ban na home: a foto começa num quadro com o título por cima e, ao rolar, abre até tomar
   a tela toda, quando entram a segunda frase e os links. No celular o quadro começa maior e o corte fecha na lente com o logo. */
export const RayBanEditorial: React.FC<{ products: EyewearProduct[] }> = ({ products }) => {
  const navigate = useNavigate();
  const photoProduct = products.find((product) => product.id === PHOTO_PRODUCT_ID);

  return (
    <section aria-labelledby="rayban-editorial-titulo" style={{ background: '#1f2117' }}>
      <ScrollExpand
        src="/rayban-aviador.webp"
        alt="Ray-Ban Aviador dourado com lentes verdes sobre uma pedra à beira-mar"
        mediaClassName="portrait:object-[40%_50%]"
        useWindowScroll
        topOffset={headerHeight}
        startWidth={46}
        startHeight={60}
        mobileStartWidth={78}
        mobileStartHeight={56}
        mediaZoom={1.2}
        scrollDistance={1}
        holdDistance={0.4}
        overlayScrim={1}
        scrimBackground="linear-gradient(180deg, rgba(31,24,12,0.6) 0%, rgba(31,24,12,0.25) 22%, transparent 38%, transparent 58%, rgba(31,24,12,0.82) 100%)"
        bottomFade={false}
        titleNode={
          <h2
            id="rayban-editorial-titulo"
            className="max-w-[9ch] text-balance text-[clamp(3rem,14vw,4.5rem)] leading-[0.98] sm:max-w-none sm:text-[clamp(3.5rem,7.5vw,7rem)]"
            style={{ textShadow: '0 2px 28px rgba(20,16,8,0.55)' }}
          >
            Todo mundo já quis um.
          </h2>
        }
      >
        {/* A base soma a diferença da barra de endereço do celular, para os botões nunca ficarem atrás dela */}
        <div className="absolute inset-0 flex flex-col justify-between p-6 pb-[calc(100lvh-100svh+1.5rem)] text-left text-white sm:p-10 sm:pb-[calc(100lvh-100svh+2.5rem)] lg:p-16">
          <div>
            <p className="text-sm font-semibold lg:text-base">Ray-Ban Aviador</p>
            <p className="mt-1 text-[2.6rem] font-bold leading-none tracking-tight sm:text-6xl lg:mt-2 lg:text-7xl">Falta só o seu.</p>
          </div>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-8">
            <p className="max-w-sm text-balance text-base leading-relaxed lg:text-lg">
              O dourado de lente verde, original e com nota fiscal.
            </p>
            <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-3 pr-14 sm:pr-0 sm:pb-12 lg:pb-8">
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
                  className="py-2 text-sm font-bold text-white underline decoration-white/50 underline-offset-4 transition-colors hover:decoration-white lg:text-base cursor-pointer"
                >
                  Quero esse da foto
                </button>
              )}
            </div>
          </div>
        </div>
      </ScrollExpand>
    </section>
  );
};
