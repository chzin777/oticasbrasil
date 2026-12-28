import React, { useEffect, useState } from 'react';
import { useCountdown } from '../lib/promotions';
import './NewYearTheme.css';

/* Virada no horário de Brasília */
const MIDNIGHT = '2027-01-01T00:00:00-03:00';
const pad = (value: number) => String(value).padStart(2, '0');

/* Quanto falta para 2027. Vazio até a página montar no navegador (o servidor não sabe o segundo exato do cliente) */
export const useNewYearCountdown = () => {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const left = useCountdown(MIDNIGHT);
  return {
    arrived: left.done,
    text: !mounted || left.done ? '' : `${left.days > 0 ? `${left.days}d ` : ''}${pad(left.hours)}h ${pad(left.minutes)}min ${pad(left.seconds)}s`,
  };
};

export const NewYearAnnouncement: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const { arrived, text } = useNewYearCountdown();
  return (
    <div className="ny-announcement-content">
      <span>{arrived ? 'Feliz 2027' : 'Vire o ano com um novo olhar'}</span>
      <span>{arrived ? 'Ano novo, novo olhar' : 'Brilhe na virada'}</span>
      {text && <div className="ny-announcement-countdown tabular-nums">Faltam {text} para 2027</div>}
      {children}
    </div>
  );
};

const ORNAMENT_COLORS = ['#e8b93c', '#C4D600', '#b9c3d6', '#e8b93c', '#4156b8'];
const THREADS = [3, 10, 6, 12, 5, 8];

const Garland: React.FC<{ count: number; className: string }> = ({ count, className }) => (
  <div className={`ny-garland ${className}`} aria-hidden="true">
    {Array.from({ length: count }, (_, index) => (
      <span
        key={index}
        className="ny-ornament"
        style={{ left: `${((index + 0.5) / count) * 100}%`, ['--ny-thread' as string]: `${THREADS[index % THREADS.length]}px`, ['--ny-color' as string]: ORNAMENT_COLORS[index % ORNAMENT_COLORS.length] }}
      >
        <span className={index % 2 ? 'ny-ornament-ball' : 'ny-ornament-star'} />
      </span>
    ))}
  </div>
);

/* Enfeites pendurados no topo do menu */
export const NewYearGarland: React.FC = () => (
  <>
    <Garland count={26} className="ny-only-desktop" />
    <Garland count={10} className="ny-only-mobile" />
  </>
);

/* Raios de um fogo de artifício em volta de um ponto */
const Rays: React.FC<{ x: number; y: number; radius: number; color: string; count?: number }> = ({ x, y, radius, color, count = 14 }) => (
  <g stroke={color} strokeWidth={radius / 16} strokeLinecap="round" fill={color}>
    {Array.from({ length: count }, (_, index) => {
      const angle = (index / count) * Math.PI * 2;
      const end = radius * (index % 2 ? 0.72 : 1);
      // Arredondado para o servidor e o navegador gerarem o mesmo texto
      const at = (distance: number) => [(x + Math.cos(angle) * distance).toFixed(1), (y + Math.sin(angle) * distance).toFixed(1)];
      const [x1, y1] = at(radius * 0.3);
      const [x2, y2] = at(end);
      const [cx, cy] = at(end * 1.14);
      return (
        <React.Fragment key={index}>
          <line x1={x1} y1={y1} x2={x2} y2={y2} />
          <circle cx={cx} cy={cy} r={radius / 22} stroke="none" />
        </React.Fragment>
      );
    })}
  </g>
);

const BURSTS: [string, string, string, string, string][] = [
  ['56%', '24%', '15%', '#f1c75b', '0s'],
  ['94%', '30%', '17%', '#C4D600', '-1.1s'],
  ['76%', '12%', '12%', '#ff8fd0', '-2.2s'],
  ['60%', '86%', '11%', '#7cc4ff', '-2.8s'],
  ['93%', '84%', '12%', '#f1c75b', '-0.6s'],
];

export const Fireworks: React.FC = () => (
  <span className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
    {BURSTS.map(([left, top, width, color, delay]) => (
      <svg key={left} viewBox="-60 -60 120 120" className="ny-burst" style={{ left, top, width, animationDelay: delay }}>
        <Rays x={0} y={0} radius={48} color={color} />
      </svg>
    ))}
  </span>
);

/* Os óculos de 2027: cada lente leva metade do ano e reflete os fogos */
export const NewYearGlasses: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 520 236" className={className} role="img" aria-label="Óculos com 2027 nas lentes">
    <defs>
      <linearGradient id="ny-lens" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#3a2a86" />
        <stop offset="0.55" stopColor="#14103f" />
        <stop offset="1" stopColor="#070a26" />
      </linearGradient>
      <linearGradient id="ny-gold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#fff0b8" />
        <stop offset="0.45" stopColor="#e8b93c" />
        <stop offset="1" stopColor="#f6dc8b" />
      </linearGradient>
      <clipPath id="ny-left"><circle cx="138" cy="122" r="96" /></clipPath>
      <clipPath id="ny-right"><circle cx="382" cy="122" r="96" /></clipPath>
    </defs>
    <g fill="none" stroke="url(#ny-gold)" strokeWidth="13" strokeLinecap="round">
      <path d="M232 104 Q260 72 288 104" />
      <path d="M44 100 L12 82" />
      <path d="M476 100 L508 82" />
    </g>
    {([[138, 'ny-left', '20'], [382, 'ny-right', '27']] as const).map(([x, clip, digits]) => (
      <g key={clip}>
        <circle cx={x} cy="122" r="96" fill="url(#ny-lens)" />
        <g clipPath={`url(#${clip})`}>
          <Rays x={x - 48} y={66} radius={34} color="#C4D600" />
          <Rays x={x + 52} y={74} radius={28} color="#ff8fd0" />
          <Rays x={x + 34} y={188} radius={26} color="#7cc4ff" />
          <path d={`M${x - 90} 60 L${x - 40} 20 L${x - 96} 190 Z`} fill="#fff" opacity="0.1" />
        </g>
        <text x={x} y="160" textAnchor="middle" fontSize="108" fontWeight="900" fill="#fff" stroke="#070a26" strokeWidth="8" paintOrder="stroke">{digits}</text>
        <circle cx={x} cy="122" r="96" fill="none" stroke="url(#ny-gold)" strokeWidth="13" />
      </g>
    ))}
  </svg>
);

interface SeasonalCoupon {
  code: string;
  discountPercent: number;
  discountAmount: number;
  minSubtotal: number;
  expiresAt: string | null;
}

/* Código guardado ao clicar em "Usar agora"; o resumo do pedido preenche o campo de cupom com ele */
export const PENDING_COUPON_KEY = 'oticas-pending-coupon';

/* Estrela da barra de avisos: revela o cupom configurado no painel (sem cupom ativo, não aparece) */
export const NewYearSurprise: React.FC<{ onOpenCatalog: () => void }> = ({ onOpenCatalog }) => {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [coupon, setCoupon] = useState<SeasonalCoupon | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/store/seasonal-coupon')
      .then((response) => (response.ok ? response.json() : null))
      .then((result: { coupon?: SeasonalCoupon | null } | null) => { if (active) setCoupon(result?.coupon ?? null); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  if (!coupon) return null;

  const brl = (value: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const conditions = [
    coupon.minSubtotal > 0 ? `Compras a partir de R$ ${brl(coupon.minSubtotal)}` : '',
    coupon.expiresAt ? `Válido até ${coupon.expiresAt.split('-').reverse().join('/')}` : '',
  ].filter(Boolean).join(' · ');

  const copy = () => {
    void navigator.clipboard?.writeText(coupon.code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const applyNow = () => {
    try { sessionStorage.setItem(PENDING_COUPON_KEY, coupon.code); } catch { /* navegador sem storage */ }
    setOpen(false);
    onOpenCatalog();
  };

  return (
    <div className="ny-surprise">
      <button type="button" className="ny-surprise-trigger" aria-label={open ? 'Fechar cupom de Ano Novo' : 'Descobrir cupom de Ano Novo'} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path d="M12 2.8 14.3 8l5.7.7-4.2 3.9 1.1 5.6-4.9-2.8-4.9 2.8 1.1-5.6L4 8.7 9.7 8 12 2.8Z" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div className="ny-surprise-note" role="status">
          <span>Cupom de Ano Novo liberado</span>
          <strong>{coupon.discountPercent > 0 ? `${coupon.discountPercent.toString().replace('.', ',')}% OFF` : `R$ ${brl(coupon.discountAmount)} OFF`}</strong>
          <div className="ny-surprise-code">
            <span>{coupon.code}</span>
            <button type="button" onClick={copy}>{copied ? 'Copiado!' : 'Copiar'}</button>
          </div>
          {conditions && <p>{conditions}</p>}
          <button type="button" className="ny-surprise-cta" onClick={applyNow}>Usar agora</button>
        </div>
      )}
    </div>
  );
};
