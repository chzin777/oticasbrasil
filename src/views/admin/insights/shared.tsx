import React from 'react';

/* Tipos e peças dos Relatórios (acessos do site, produtos e buscas) */

export interface Totals {
  visits: number; visitors: number; singlePage: number; seconds: number;
  pages: number; clicks: number; carts: number; impressions: number;
  orders: number; revenue: number;
  /** Pedidos pagos só do trecho em que os acessos já eram medidos */
  measuredOrders: number;
}
export interface SeriesPoint { label: string; visitors: number | null; pages: number | null; previous: number | null }
export interface FeedEvent {
  id: string; kind: 'page' | 'cart' | 'order'; path: string | null; product: string | null; image: string | null;
  at: string; source: string; device: string;
}
export interface ProductRow {
  id: string; name: string; brand: string; category: string; image: string | null; price: number; active: boolean;
  impressions: number; clicks: number; visitors: number; views: number; carts: number; orders: number; units: number; revenue: number;
}
export interface SearchRow { query: string; total: number; results?: number; last_at: string }
export interface Insights {
  period: string; from: string; to: string; since: string | null; partial: boolean; updatedAt: string; online: number;
  totals: Totals; previous: Totals | null;
  hourly: boolean; series: SeriesPoint[];
  funnel: { visits: number; product: number; cart: number; checkout: number; ordered: number };
  sources: { source: string; visits: number; carts: number; orders: number }[];
  devices: { device: string; visits: number }[];
  pages: { path: string; views: number; visitors: number }[];
  feed: FeedEvent[];
  products: ProductRow[];
  searches: SearchRow[]; misses: SearchRow[]; searchTotals: { searches: number; empty: number };
  feedPath: string;
}

export const fmtInt = (value: number) => value.toLocaleString('pt-BR');
export const fmtPct = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: value < 10 ? 1 : 0 })}%`;
export const ratio = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);
export const fmtDuration = (seconds: number) => {
  const total = Math.round(seconds);
  return total < 60 ? `${total}s` : `${Math.floor(total / 60)}min ${String(total % 60).padStart(2, '0')}s`;
};
export const shortDay = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/');

export const ago = (iso: string) => {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'agora';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'ontem' : `há ${days} dias`;
};

const PAGE_LABEL: Record<string, string> = {
  '/': 'Página inicial',
  '/todos-os-produtos': 'Todos os produtos',
  '/armacoes': 'Armações',
  '/oculos-de-sol': 'Óculos de sol',
  '/lentes-de-grau': 'Lentes de grau',
  '/rayban-meta': 'Ray-Ban Meta',
  '/checkout': 'Finalização da compra',
  '/login': 'Entrar / cadastrar',
  '/minha-conta': 'Minha conta',
  '/minhas-compras': 'Minhas compras',
  '/pedido': 'Acompanhamento do pedido',
  '/lista-de-desejos': 'Lista de desejos',
  '/quem-somos': 'Quem somos',
  '/descubra-seu-oculos': 'Descubra seu óculos',
  '/comparar': 'Comparar produtos',
  '/indique-e-ganhe': 'Indique e ganhe',
  '/trocas-e-devolucoes': 'Trocas e devoluções',
  '/politica-de-privacidade': 'Política de privacidade',
};
export const pageLabel = (path: string | null) => (path ? PAGE_LABEL[path] ?? path : 'uma página');
export const DEVICE_LABEL: Record<string, string> = { mobile: 'Celular', desktop: 'Computador', tablet: 'Tablet' };

export const Panel: React.FC<{ title: string; subtitle: string; icon: string; action?: React.ReactNode; children: React.ReactNode; className?: string }> = ({ title, subtitle, icon, action, children, className = '' }) => (
  <section className={`min-w-0 rounded-2xl border border-[#e9edf3] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:p-6 ${className}`}>
    <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#eef1fc] text-[#4156b8]">
          <span className="material-symbols-outlined text-[19px]">{icon}</span>
        </span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-bold text-[#0b1736]">{title}</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-[#68748a]">{subtitle}</p>
        </div>
      </div>
      {action}
    </header>
    {children}
  </section>
);

export const Empty: React.FC<{ text: string }> = ({ text }) => (
  <p className="rounded-xl border border-dashed border-[#d5d9e2] px-4 py-10 text-center text-sm text-[#68748a]">{text}</p>
);

/* Linha com barra proporcional (origens, páginas, buscas, funil) */
export const BarRow: React.FC<{ label: React.ReactNode; value: React.ReactNode; share: number; warn?: boolean }> = ({ label, value, share, warn }) => (
  <li>
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="min-w-0 truncate font-semibold text-[#0b1736]">{label}</span>
      <span className="shrink-0 text-xs tabular-nums text-[#68748a]">{value}</span>
    </div>
    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[#eef1f6]">
      <span className={`block h-full rounded-full transition-[width] duration-500 ${warn ? 'bg-amber-500' : 'bg-[#4156b8]'}`} style={{ width: `${Math.min(100, Math.max(0, share))}%` }} />
    </span>
  </li>
);

export const ProductThumb: React.FC<{ image: string | null }> = ({ image }) => (
  <span className="flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#eef0f4] bg-white">
    {image ? <img src={image} alt="" loading="lazy" className="max-h-full max-w-full object-contain p-0.5" /> : <span className="material-symbols-outlined text-[18px] text-[#a3abbd]">hide_image</span>}
  </span>
);
