import React, { useEffect, useState } from 'react';
import { useCountdown } from '../lib/promotions';
import './NewYearTheme.css';

/* Virada no horário de Brasília */
export const NEW_YEAR_MIDNIGHT = '2027-01-01T00:00:00-03:00';
const pad = (value: number) => String(value).padStart(2, '0');

/* Quanto falta para 2027. Vazio até a página montar no navegador (o servidor não sabe o segundo exato do cliente) */
export const useNewYearCountdown = () => {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const left = useCountdown(NEW_YEAR_MIDNIGHT);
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
