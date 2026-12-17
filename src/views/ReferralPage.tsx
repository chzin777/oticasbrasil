import React, { useEffect, useState } from 'react';
import { useNavigate } from '../lib/navigation';
import { useStoreSettings, DEFAULT_SETTINGS } from '../lib/storeSettings';
import { useToast } from '../components/ToastContext';
import { fillShareText, friendText, REFERRAL_PARAM, rewardText } from '../lib/referral';

/* Indique e ganhe (/indique-e-ganhe): explica o programa e, para quem entrou, mostra o link de indicação,
   os amigos que já compraram e os cupons de crédito ganhos */

interface ReferralReward {
  code: string;
  amount: number;
  minSubtotal: number;
  expiresAt: string | null;
  used: boolean;
  expired: boolean;
}
interface ReferralSummary {
  enabled: boolean;
  code: string;
  friendsWhoBought: number;
  friendsPending: number;
  rewards: ReferralReward[];
}

const brl = (value: number) => `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const dateBR = (value: string | null) => (value ? new Date(value).toLocaleDateString('pt-BR') : '');

export const ReferralPage: React.FC<{ isLoggedIn: boolean }> = ({ isLoggedIn }) => {
  const navigate = useNavigate();
  const toast = useToast();
  const referral = useStoreSettings().referral ?? DEFAULT_SETTINGS.referral;
  const [summary, setSummary] = useState<ReferralSummary | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isLoggedIn) return;
    let active = true;
    setLoading(true);
    fetch('/api/account/referral', { credentials: 'same-origin' })
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => { if (active && result?.referral) setSummary(result.referral); })
      .catch(() => undefined)
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isLoggedIn]);

  const link = summary ? `${window.location.origin}/?${REFERRAL_PARAM}=${summary.code}` : '';
  // Valores gerais da loja; alguns produtos podem ter valores próprios (Marketing > Indique e ganhe)
  const friend = friendText(referral);
  const reward = rewardText(referral);
  const hasRules = referral.rules.some((rule) => rule.active);
  const firstPurchase = referral.firstPurchaseOnly ? ' na primeira compra' : '';
  const shareText = !summary ? '' : friend
    ? fillShareText(referral.shareText, { discount: friend, link })
    : `Conheça a Óticas Brasil pelo meu link: ${link}`;

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${what} copiado`);
    } catch {
      toast.error('Não foi possível copiar', 'Selecione o texto e copie manualmente.');
    }
  };

  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: 'Óticas Brasil', text: shareText }); return; } catch { /* cancelado */ }
    }
    void copy(shareText, 'Convite');
  };

  if (!referral.enabled) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-24 text-center">
        <span className="material-symbols-outlined text-[48px] text-[#c4c9d4]">card_giftcard</span>
        <h1 className="mt-3 text-2xl font-bold text-[#061748]">Indique e ganhe</h1>
        <p className="mt-2 text-sm text-[#45464f]">O programa não está ativo no momento. Volte em breve!</p>
      </div>
    );
  }

  const available = summary?.rewards.filter((reward) => !reward.used && !reward.expired) ?? [];
  const availableTotal = available.reduce((sum, reward) => sum + reward.amount, 0);

  return (
    <div className="mx-auto max-w-[1100px] px-4 pb-16 pt-4 sm:px-8 sm:pt-8">
      {/* Topo */}
      <section
        className="relative overflow-hidden rounded-3xl px-6 py-10 text-white sm:px-12 sm:py-14"
        // Fundo por style: o tema de Natal repinta elementos com classe de fundo azul
        style={{ background: 'linear-gradient(120deg, #061748 0%, #13276e 55%, #2a3fa0 100%)' }}
      >
        <span className="pointer-events-none absolute -right-24 -top-28 h-80 w-80 rounded-full" style={{ background: 'radial-gradient(circle, rgba(196,214,0,0.35) 0%, rgba(196,214,0,0) 70%)' }} aria-hidden="true" />
        <span className="material-symbols-outlined pointer-events-none absolute bottom-6 right-10 hidden text-[150px] leading-none text-white/10 lg:block" aria-hidden="true">redeem</span>
        <span className="relative inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-[0.14em]" style={{ background: 'rgba(196,214,0,0.15)', color: '#dbee2c' }}>
          <span className="material-symbols-outlined text-[16px]">card_giftcard</span>
          Indique e ganhe
        </span>
        <h1 className="relative mt-4 max-w-2xl text-3xl font-black leading-tight sm:text-5xl">
          {reward
            ? <>Indique amigos e ganhe <span className="whitespace-nowrap text-[#dbee2c]">{reward}</span>{referral.rewardType === 'fixed' ? ' a cada compra' : ' deles'}</>
            : <>Indique amigos e ganhe com as compras deles</>}
        </h1>
        <p className="relative mt-4 max-w-xl text-sm text-white/80 sm:text-base">
          {friend && <>Seu amigo ganha <strong className="text-white">{friend}</strong>{firstPurchase}. </>}
          {reward && <>Você ganha um cupom de <strong className="text-white">{reward}</strong> {referral.rewardDelayDays > 0 ? `${referral.rewardDelayDays} dias depois do pagamento dele` : 'quando o pagamento dele for confirmado'}. </>}
          {hasRules && 'Alguns produtos têm valores diferentes: veja na página de cada um.'}
        </p>
        {!isLoggedIn && (
          <div className="relative mt-7 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => navigate('/login?modo=cadastro&from=/indique-e-ganhe')}
              className="rounded-full px-6 py-3 text-sm font-black cursor-pointer"
              style={{ background: '#C4D600', color: '#061748' }}
            >
              Criar conta e pegar meu link
            </button>
            <button
              type="button"
              onClick={() => navigate('/login?from=/indique-e-ganhe')}
              className="rounded-full border border-white/40 px-6 py-3 text-sm font-bold text-white cursor-pointer hover:bg-white/10"
            >
              Já tenho conta
            </button>
          </div>
        )}
      </section>

      {/* Link do cliente */}
      {isLoggedIn && (
        <section className="mt-6 rounded-3xl border border-[#e3e6ec] bg-white p-5 shadow-sm sm:p-8">
          <h2 className="text-lg font-bold text-[#061748] sm:text-xl">Seu link de indicação</h2>
          {loading && !summary ? (
            <div className="mt-4 h-12 animate-pulse rounded-xl bg-[#eef0f3]" />
          ) : summary ? (
            <>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded-xl border border-[#dfe3ea] bg-[#f7f9fb] px-4 py-3 text-base text-[#061748] sm:text-sm" />
                <button type="button" onClick={() => copy(link, 'Link')} className="flex items-center justify-center gap-1.5 rounded-xl px-5 py-3 text-sm font-black cursor-pointer" style={{ background: '#C4D600', color: '#061748' }}>
                  <span className="material-symbols-outlined text-[18px]">content_copy</span>
                  Copiar link
                </button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold text-white"
                  style={{ background: '#25D366' }}
                >
                  <span className="material-symbols-outlined text-[18px]">chat</span>
                  Enviar no WhatsApp
                </a>
                <button type="button" onClick={share} className="flex items-center gap-1.5 rounded-full border border-[#dfe3ea] px-4 py-2 text-sm font-bold text-[#061748] cursor-pointer hover:bg-[#f2f4f6]">
                  <span className="material-symbols-outlined text-[18px]">share</span>
                  Compartilhar
                </button>
                <span className="text-xs text-[#5d6475]">
                  Ou passe o código <button type="button" onClick={() => copy(summary.code, 'Código')} className="font-mono font-bold text-[#4156b8] underline-offset-2 hover:underline cursor-pointer">{summary.code}</button> para usar no checkout.
                </span>
              </div>

              <div className="mt-6 grid grid-cols-3 gap-3">
                {[
                  ['Amigos que compraram', String(summary.friendsWhoBought)],
                  ['Aguardando pagamento', String(summary.friendsPending)],
                  ['Crédito disponível', brl(availableTotal)],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-2xl bg-[#f2f4f6] p-3 text-center sm:p-4">
                    <p className="text-xl font-black text-[#061748] sm:text-2xl">{value}</p>
                    <p className="mt-1 text-[11px] font-semibold text-[#5d6475] sm:text-xs">{label}</p>
                  </div>
                ))}
              </div>

              {summary.rewards.length > 0 && (
                <div className="mt-6">
                  <h3 className="text-sm font-bold text-[#061748]">Seus cupons de crédito</h3>
                  <ul className="mt-2 divide-y divide-[#eceef0] rounded-2xl border border-[#eceef0]">
                    {summary.rewards.map((reward) => {
                      const status = reward.used ? 'Usado' : reward.expired ? 'Vencido' : 'Disponível';
                      return (
                        <li key={reward.code} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                          <div className="min-w-0">
                            <p className="font-mono text-sm font-bold text-[#061748]">{reward.code}</p>
                            <p className="text-xs text-[#5d6475]">
                              {brl(reward.amount)}{reward.minSubtotal > 0 ? ` em compras a partir de ${brl(reward.minSubtotal)}` : ''}
                              {reward.expiresAt && !reward.used ? ` · vale até ${dateBR(reward.expiresAt)}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${status === 'Disponível' ? 'bg-emerald-50 text-emerald-700' : 'bg-[#f2f4f6] text-[#767680]'}`}>{status}</span>
                            {status === 'Disponível' && (
                              <button type="button" onClick={() => copy(reward.code, 'Cupom')} className="text-xs font-bold text-[#4156b8] hover:underline cursor-pointer">Copiar</button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <p className="mt-3 text-sm text-[#45464f]">Não foi possível carregar seu link agora. Recarregue a página.</p>
          )}
        </section>
      )}

      {/* Como funciona */}
      <section className="mt-6 grid gap-4 sm:grid-cols-3">
        {[
          ['share', '1. Compartilhe', 'Envie seu link, ou use o botão Compartilhar na página de um produto estando na sua conta.'],
          ['local_offer', friend ? `2. Seu amigo ganha ${friend}` : '2. Seu amigo compra', friend ? `O desconto entra sozinho${firstPurchase} no site.` : 'A indicação entra sozinha na sacola dele.'],
          ['savings', reward ? `3. Você ganha ${reward}` : '3. Você ganha o crédito', `O cupom aparece aqui ${referral.rewardDelayDays > 0 ? `${referral.rewardDelayDays} dias depois do pagamento` : 'quando o pagamento é confirmado'}.`],
        ].map(([icon, title, text]) => (
          <div key={title} className="rounded-3xl border border-[#e3e6ec] bg-white p-5 shadow-sm">
            <span className="flex h-11 w-11 items-center justify-center rounded-full" style={{ background: '#eef1fb', color: '#4156b8' }}>
              <span className="material-symbols-outlined text-[24px]">{icon}</span>
            </span>
            <h3 className="mt-3 text-base font-bold text-[#061748]">{title}</h3>
            <p className="mt-1 text-sm text-[#45464f]">{text}</p>
          </div>
        ))}
      </section>

      <p className="mt-6 text-xs leading-relaxed text-[#767680]">
        Regras: o código {referral.firstPurchaseOnly ? 'vale só na primeira compra do amigo no site e ' : ''}não vale para o próprio dono
        {referral.friendMinSubtotal > 0 ? `, em compras a partir de ${brl(referral.friendMinSubtotal)}` : ''}. O cupom de crédito
        é liberado {referral.rewardDelayDays > 0 ? `${referral.rewardDelayDays} dias depois do pagamento do amigo` : 'depois da confirmação do pagamento do amigo'}, é de uso único, só pode ser usado na conta de quem indicou
        {referral.rewardMinSubtotal > 0 ? `, em compras a partir de ${brl(referral.rewardMinSubtotal)}` : ''} e vale por {referral.rewardValidDays} dias.
        Se a compra do amigo for cancelada, o crédito é cancelado junto.{' '}
        {referral.maxRewards > 0 ? `Cada cliente pode ganhar até ${referral.maxRewards} ${referral.maxRewards === 1 ? 'crédito' : 'créditos'}.` : 'Não há limite de amigos indicados.'}
      </p>
    </div>
  );
};
