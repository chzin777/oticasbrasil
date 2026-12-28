import React from 'react';

/* Esqueletos de carregamento: blocos cinza piscando no lugar dos produtos enquanto o catálogo chega */
const Bar: React.FC<{ className: string }> = ({ className }) => <div className={`rounded bg-[#e6e8ec] ${className}`} />;

/* Fileira de arrastar do celular (mesma largura dos cards: 1 e meio na tela) */
export const MobileRowSkeleton: React.FC<{ className?: string }> = ({ className = 'mt-5' }) => (
  <div className={`${className} animate-pulse`} aria-busy="true" aria-label="Carregando produtos">
    <div className="flex items-center justify-between px-4 sm:px-0">
      <Bar className="h-5 w-36" />
      <Bar className="h-4 w-16" />
    </div>
    <div className="mt-3 flex gap-3 overflow-hidden px-4 sm:gap-4 sm:px-0">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="w-[62vw] max-w-[280px] sm:max-w-none sm:w-[calc(50%_-_0.5rem)] xl:w-[calc(33.333%_-_0.667rem)] 2xl:w-[calc(25%_-_0.75rem)] shrink-0 overflow-hidden rounded-2xl border border-[#e3e6ec] bg-white">
          <div className="aspect-[4/3] bg-[#eef0f3]" />
          <div className="space-y-2.5 p-3">
            <Bar className="h-3 w-20" />
            <Bar className="h-4 w-11/12" />
            <Bar className="h-3 w-16" />
            <Bar className="h-5 w-24" />
            <Bar className="h-9 w-full rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

/* Grade das páginas de produtos: cards, dois por linha no celular */
export const ProductGridSkeleton: React.FC<{ count?: number; className: string }> = ({ count = 8, className }) => (
  <div className={`${className} animate-pulse`} aria-busy="true" aria-label="Carregando produtos">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i}>
        <div className="overflow-hidden rounded-2xl border border-[#eceef0] bg-white">
          <div className="aspect-[4/3] bg-[#eef0f3]" />
          <div className="space-y-3 p-2.5 sm:p-4">
            <Bar className="h-3 w-1/3" />
            <Bar className="h-4 w-3/4" />
            <Bar className="h-5 w-1/2" />
            <Bar className="h-10 w-full rounded-xl" />
          </div>
        </div>
      </div>
    ))}
  </div>
);

/* Página do produto: fotos à esquerda e compra à direita (no celular, um embaixo do outro) */
export const ProductPageSkeleton: React.FC = () => (
  <div className="w-full animate-pulse bg-[#f7f9fb] pb-28 lg:pb-16" aria-busy="true" aria-label="Carregando produto">
    <div className="mx-auto max-w-[1680px] px-4 sm:px-6">
      <Bar className="my-3 h-3 w-56 sm:my-5" />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-x-6 xl:grid-cols-[minmax(0,1fr)_440px] xl:gap-x-8 2xl:grid-cols-[minmax(0,1fr)_480px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="space-y-2 sm:hidden">
            <Bar className="h-3 w-20" />
            <Bar className="h-6 w-4/5" />
          </div>
          <div className="-mx-4 aspect-square bg-[#eef0f3] sm:mx-0 sm:aspect-[4/3] sm:rounded-3xl" />
          <div className="hidden gap-3 sm:flex">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-20 w-20 rounded-xl bg-[#eef0f3]" />)}
          </div>
        </div>
        <div className="space-y-4 rounded-2xl border border-[#eceef0] bg-white p-4 sm:p-6">
          <Bar className="hidden h-3 w-24 sm:block" />
          <Bar className="hidden h-7 w-11/12 sm:block" />
          <Bar className="h-4 w-28" />
          <Bar className="h-9 w-44" />
          <Bar className="h-4 w-52" />
          <Bar className="h-24 w-full rounded-xl" />
          <Bar className="h-12 w-full rounded-xl" />
          <Bar className="h-12 w-full rounded-xl" />
        </div>
      </div>
    </div>
  </div>
);
