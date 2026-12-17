import { useEffect, useState } from 'react';
import './ChristmasTheme.css';

/* Pisca-pisca no topo da navbar: fio em ondas com lâmpadas penduradas.
   As lâmpadas são elementos HTML (não esticam com a largura) e piscam só pela opacidade. */
const NAV_BULB_COLORS = ['#e0414b', '#f1c75b', '#C4D600', '#5b8cff', '#fff1c2'];
const navBulbs = (scallops: number) => Array.from({ length: scallops * 2 }, (_, i) => {
  const scallop = Math.floor(i / 2);
  const t = i % 2 === 0 ? 0.3 : 0.7;
  // Mesma curva do fio (quadrática de 2 a 16 a 2 no viewBox de 24 de altura)
  const y = 2 + 28 * t * (1 - t);
  return {
    left: ((scallop + t) / scallops) * 100,
    top: (y / 24) * 100,
    color: NAV_BULB_COLORS[i % NAV_BULB_COLORS.length],
    tilt: i % 2 === 0 ? -14 : 14,
    late: i % 2 === 1,
  };
});
const navWire = (scallops: number) => `M0 2 ${Array.from({ length: scallops }, (_, k) => `Q${k * 100 + 50} 16 ${(k + 1) * 100} 2`).join(' ')}`;

/* Computador: 10 ondas; celular: 4 ondas, para cada onda ter o mesmo tamanho e as mesmas 2 lâmpadas do computador */
export function ChristmasNavLights() {
  return (
    <>
      <NavLightsString scallops={10} className="christmas-nav-lights christmas-nav-lights--desktop" />
      <NavLightsString scallops={4} className="christmas-nav-lights christmas-nav-lights--mobile" />
    </>
  );
}

function NavLightsString({ scallops, className }: { scallops: number; className: string }) {
  return (
    <div className={className} aria-hidden="true">
      <svg className="christmas-nav-lights-wire" viewBox={`0 0 ${scallops * 100} 24`} preserveAspectRatio="none">
        <path d={navWire(scallops)} fill="none" stroke="#101a33" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      </svg>
      {navBulbs(scallops).map((bulb, index) => (
        <span
          key={index}
          className={`christmas-nav-bulb${bulb.late ? ' christmas-nav-bulb--late' : ''}`}
          style={{
            left: `${bulb.left}%`,
            top: `${bulb.top}%`,
            ['--bulb-color' as string]: bulb.color,
            ['--bulb-tilt' as string]: `${bulb.tilt}deg`,
          }}
        />
      ))}
    </div>
  );
}

type ChristmasCoupon = {
  code: string;
  discountPercent: number;
  discountAmount: number;
  minSubtotal: number;
  expiresAt: string | null;
};

/* Código guardado ao clicar em "Usar agora"; o resumo do pedido preenche o campo de cupom com ele */
export const PENDING_COUPON_KEY = 'oticas-pending-coupon';

export function ChristmasSurprise({
  enabled,
  onOpenCatalog,
}: {
  enabled: boolean;
  onOpenCatalog: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [coupon, setCoupon] = useState<ChristmasCoupon | null>(null);

  // Só existe surpresa se o cupom configurado estiver ativo no painel
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    fetch('/api/store/christmas-coupon')
      .then((response) => (response.ok ? response.json() : null))
      .then((result: { coupon?: ChristmasCoupon | null } | null) => {
        if (active) setCoupon(result?.coupon ?? null);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [enabled]);

  if (!enabled || !coupon) return null;

  const brl = (value: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const discountLabel = coupon.discountPercent > 0
    ? `${coupon.discountPercent.toString().replace('.', ',')}% OFF`
    : `R$ ${brl(coupon.discountAmount)} OFF`;
  const conditions = [
    coupon.minSubtotal > 0 ? `Compras a partir de R$ ${brl(coupon.minSubtotal)}` : '',
    coupon.expiresAt ? `Válido até ${coupon.expiresAt.split('-').reverse().join('/')}` : '',
  ].filter(Boolean).join(' · ');

  const copy = () => {
    void navigator.clipboard?.writeText(coupon.code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const useNow = () => {
    // O checkout preenche o campo de cupom com este código
    try { sessionStorage.setItem(PENDING_COUPON_KEY, coupon.code); } catch { /* navegador sem storage */ }
    setOpen(false);
    onOpenCatalog();
  };

  return (
    <div className="christmas-bar-easter-egg">
      <button
        type="button"
        className="christmas-bar-easter-egg-trigger"
        aria-label={open ? 'Fechar cupom de Natal' : 'Descobrir cupom de Natal'}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 2.8 14.3 8l5.7.7-4.2 3.9 1.1 5.6-4.9-2.8-4.9 2.8 1.1-5.6L4 8.7 9.7 8 12 2.8Z" fill="currentColor" />
          <path d="m18.7 16.8.8 1.7 1.7.2-1.3 1.2.3 1.7-1.5-.8-1.5.8.3-1.7-1.3-1.2 1.7-.2.8-1.7Z" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div className="christmas-bar-easter-egg-note" role="status">
          <span className="christmas-coupon-eyebrow">Cupom de Natal liberado</span>
          <strong className="christmas-coupon-value">{discountLabel}</strong>
          <div className="christmas-coupon-code">
            <span>{coupon.code}</span>
            <button type="button" onClick={copy}>{copied ? 'Copiado!' : 'Copiar'}</button>
          </div>
          {conditions && <p className="christmas-coupon-terms">{conditions}</p>}
          <button type="button" className="christmas-coupon-cta" onClick={useNow}>
            Usar agora
          </button>
        </div>
      )}
    </div>
  );
}
