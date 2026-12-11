import React, { useMemo, useState } from 'react';
import { ProductCard } from '../components/ProductCard';
import { useNavigate } from '../lib/navigation';
import { useCatalogProducts } from '../lib/siteStore';
import { useStoreSettings } from '../lib/storeSettings';
import { collapseVariants } from '../lib/variants';
import { productPath } from '../lib/productUrl';
import { EyewearProduct } from '../types';

/* Quiz "Descubra seu óculos": 4 perguntas e uma seleção do catálogo ativo, sem login */

type Use = 'sol' | 'grau' | 'ambos';
type Face = 'redondo' | 'quadrado' | 'oval' | 'coracao' | 'nao-sei';
type Style = 'classico' | 'moderno' | 'esportivo' | 'discreto';
type Budget = 'ate-300' | '300-600' | '600-1000' | 'acima-1000' | 'tanto-faz';

interface Answers { use?: Use; face?: Face; style?: Style; budget?: Budget }

/* Formatos que equilibram cada tipo de rosto (regra clássica de visagismo) */
const FACE_SHAPES: Record<Face, { label: string; hint: string; shapes: string[]; tip: string }> = {
  redondo: { label: 'Redondo', hint: 'Bochechas cheias, largura e altura parecidas', shapes: ['quadrad', 'retang', 'geometr', 'wayfarer', 'gatinho', 'cat'], tip: 'Armações retas e angulosas, como quadradas e retangulares, alongam o rosto redondo.' },
  quadrado: { label: 'Quadrado', hint: 'Maxilar marcado e testa larga', shapes: ['redond', 'oval', 'aviador', 'gatinho', 'cat', 'panto'], tip: 'Formas arredondadas, ovais e aviador suavizam os traços do rosto quadrado.' },
  oval: { label: 'Oval', hint: 'Mais comprido que largo, traços suaves', shapes: [], tip: 'Rosto oval combina com quase tudo: vale escolher pelo seu estilo.' },
  coracao: { label: 'Coração', hint: 'Testa larga e queixo fino', shapes: ['redond', 'oval', 'aviador', 'gatinho', 'cat', 'fio', 'parafusad'], tip: 'Armações mais leves embaixo, redondas ou aviador, equilibram a testa mais larga.' },
  'nao-sei': { label: 'Não sei', hint: 'Sem problema, mostramos de tudo', shapes: [], tip: '' },
};

const STYLES: Record<Style, { label: string; hint: string; icon: string; words: string[] }> = {
  classico: { label: 'Clássico', hint: 'Atemporal, combina com tudo', icon: 'workspace_premium', words: ['aviador', 'wayfarer', 'clubmaster', 'acetato', 'tartaruga', 'havana', 'preto'] },
  moderno: { label: 'Moderno', hint: 'Tendência e personalidade', icon: 'auto_awesome', words: ['geometr', 'hexag', 'oversized', 'gatinho', 'cat', 'colorid', 'transparente', 'mascara', 'escudo'] },
  esportivo: { label: 'Esportivo', hint: 'Leve, firme, para o dia a dia ativo', icon: 'directions_run', words: ['oakley', 'esport', 'sport', 'polariz', 'escudo', 'nylon', 'tr90', 'injetad'] },
  discreto: { label: 'Discreto', hint: 'Fino e elegante, quase não aparece', icon: 'remove_red_eye', words: ['fio', 'metal', 'titanio', 'parafusad', 'nylon', 'dourad', 'prata'] },
};

const USES: Record<Use, { label: string; hint: string; icon: string }> = {
  sol: { label: 'Óculos de sol', hint: 'Proteção e estilo no sol', icon: 'sunny' },
  grau: { label: 'Armação de grau', hint: 'Para usar com lentes de grau', icon: 'eyeglasses' },
  ambos: { label: 'Quero ver os dois', hint: 'Sol e grau', icon: 'join' },
};

const BUDGETS: Record<Budget, { label: string; min: number; max: number }> = {
  'ate-300': { label: 'Até R$ 300', min: 0, max: 300 },
  '300-600': { label: 'R$ 300 a R$ 600', min: 300, max: 600 },
  '600-1000': { label: 'R$ 600 a R$ 1.000', min: 600, max: 1000 },
  'acima-1000': { label: 'Acima de R$ 1.000', min: 1000, max: Infinity },
  'tanto-faz': { label: 'Tanto faz', min: 0, max: Infinity },
};

const STEPS = ['use', 'face', 'style', 'budget'] as const;
const STEP_TITLES: Record<(typeof STEPS)[number], { title: string; subtitle: string }> = {
  use: { title: 'O que você procura?', subtitle: 'Começamos pelo tipo de óculos.' },
  face: { title: 'Qual o formato do seu rosto?', subtitle: 'Olhe no espelho com o cabelo preso. Se ficar em dúvida, escolha "Não sei".' },
  style: { title: 'Qual é o seu estilo?', subtitle: 'O que mais combina com você no dia a dia.' },
  budget: { title: 'Quanto quer investir?', subtitle: 'Mostramos as melhores opções dentro da sua faixa.' },
};

const normalize = (value?: string) => (value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const known = (value?: string) => (value && value.toUpperCase() !== 'N/A' ? value : '');

const scoreProduct = (product: EyewearProduct, answers: Answers) => {
  const text = normalize([product.name, product.brand, known(product.shape), known(product.material), product.subcategory, product.colorName].join(' '));
  let score = 0;
  const faceShapes = answers.face ? FACE_SHAPES[answers.face].shapes : [];
  if (faceShapes.some((word) => text.includes(word))) score += 3;
  if (answers.style && STYLES[answers.style].words.some((word) => text.includes(word))) score += 2;
  if ((product.stock ?? 0) > 0) score += 1;
  if (product.originalPrice && product.originalPrice > product.price) score += 0.5;
  if ((product.reviewCount ?? 0) > 0) score += Math.min(1, (product.rating ?? 0) / 5);
  return score;
};

const Option: React.FC<{ selected: boolean; onClick: () => void; icon?: string; label: string; hint?: string }> = ({ selected, onClick, icon, label, hint }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={selected}
    className={`group flex w-full items-center gap-4 rounded-2xl border-2 bg-white p-4 text-left transition-all cursor-pointer hover:-translate-y-0.5 hover:shadow-lg sm:p-5 ${
      selected ? 'border-[#4156b8] shadow-lg shadow-[#4156b8]/10' : 'border-[#e5e8ef] hover:border-[#4156b8]/50'
    }`}
  >
    {icon && (
      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition ${selected ? 'bg-[#4156b8] text-white' : 'bg-[#eef1fc] text-[#4156b8]'}`}>
        <span className="material-symbols-outlined text-[26px]">{icon}</span>
      </span>
    )}
    <span className="min-w-0 flex-1">
      <span className="block text-base font-bold text-[#061748]">{label}</span>
      {hint && <span className="mt-0.5 block text-sm text-[#6b7385]">{hint}</span>}
    </span>
    <span className={`material-symbols-outlined text-[22px] transition ${selected ? 'text-[#4156b8]' : 'text-[#d5d9e2] group-hover:text-[#4156b8]/50'}`}>
      {selected ? 'check_circle' : 'radio_button_unchecked'}
    </span>
  </button>
);

/* Silhueta simples de cada formato de rosto */
const FaceIcon: React.FC<{ face: Face }> = ({ face }) => {
  const paths: Record<Face, React.ReactNode> = {
    redondo: <circle cx="24" cy="24" r="17" />,
    quadrado: <rect x="8" y="7" width="32" height="34" rx="7" />,
    oval: <ellipse cx="24" cy="24" rx="14" ry="19" />,
    coracao: <path d="M7 12c0-4 4-6 8-6h18c4 0 8 2 8 6 0 13-9 25-17 30C16 37 7 25 7 12z" />,
    'nao-sei': <text x="24" y="32" textAnchor="middle" fontSize="24" fontWeight="700" fill="currentColor" stroke="none">?</text>,
  };
  return <svg viewBox="0 0 48 48" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="2.5">{paths[face]}</svg>;
};

export const QuizPage: React.FC<{ onSelectProductForCheckout: (product: EyewearProduct, lens: string) => void }> = ({ onSelectProductForCheckout }) => {
  const navigate = useNavigate();
  const { products: catalog, loading } = useCatalogProducts();
  const pixDiscountPercent = useStoreSettings().payment.pix.discountPercent;
  const [answers, setAnswers] = useState<Answers>({});
  const [step, setStep] = useState(0);
  const [visible, setVisible] = useState(8);
  const done = step >= STEPS.length;
  const key = STEPS[Math.min(step, STEPS.length - 1)];

  const choose = <K extends keyof Answers>(field: K, value: Answers[K]) => {
    setAnswers((current) => ({ ...current, [field]: value }));
    setVisible(8);
    window.setTimeout(() => setStep((current) => current + 1), 180);
  };

  const { results, widened } = useMemo(() => {
    if (!done) return { results: [] as EyewearProduct[], widened: false };
    const categories = answers.use === 'sol' ? ['oculos-de-sol'] : answers.use === 'grau' ? ['armacoes'] : ['oculos-de-sol', 'armacoes'];
    const base = collapseVariants(catalog.filter((product) => product.active === true && categories.includes(product.category)));
    const budget = BUDGETS[answers.budget || 'tanto-faz'];
    const inBudget = base.filter((product) => product.price >= budget.min && product.price <= budget.max);
    // Faixa sem opções: mostra os mais próximos do orçamento, avisando
    const pool = inBudget.length >= 4 ? inBudget : [...base].sort((a, b) => {
      const target = Number.isFinite(budget.max) ? (budget.min + budget.max) / 2 : budget.min;
      return Math.abs(a.price - target) - Math.abs(b.price - target);
    }).slice(0, 24);
    const ranked = pool
      .map((product) => ({ product, score: scoreProduct(product, answers) }))
      .sort((a, b) => b.score - a.score || (b.product.stock ?? 0) - (a.product.stock ?? 0) || a.product.price - b.product.price)
      .map(({ product }) => product);
    return { results: ranked, widened: inBudget.length < 4 };
  }, [answers, catalog, done]);

  const restart = () => { setAnswers({}); setStep(0); setVisible(8); };
  const faceTip = answers.face ? FACE_SHAPES[answers.face].tip : '';
  const summary = [answers.use && USES[answers.use].label, answers.face && answers.face !== 'nao-sei' && `rosto ${FACE_SHAPES[answers.face].label.toLowerCase()}`, answers.style && `estilo ${STYLES[answers.style].label.toLowerCase()}`, answers.budget && BUDGETS[answers.budget].label.toLowerCase()].filter(Boolean).join(' · ');

  return (
    <div className="min-h-[70vh] bg-gradient-to-b from-[#f2f4ff] to-white pb-20 pt-28 sm:pt-32">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        {!done ? (
          <div className="mx-auto max-w-2xl">
            <div className="text-center">
              <p className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#4156b8] shadow-sm">
                <span className="material-symbols-outlined text-[16px]">auto_awesome</span>
                Descubra seu óculos
              </p>
              <div className="mx-auto mt-6 flex max-w-xs items-center gap-2" aria-label={`Pergunta ${step + 1} de ${STEPS.length}`}>
                {STEPS.map((item, index) => (
                  <span key={item} className={`h-1.5 flex-1 rounded-full transition-colors ${index <= step ? 'bg-[#4156b8]' : 'bg-[#dfe3ea]'}`} />
                ))}
              </div>
              <p className="mt-3 text-xs font-semibold text-[#8a93a8]">Pergunta {step + 1} de {STEPS.length}</p>
              <h1 className="mt-2 text-3xl font-black tracking-tight text-[#061748] sm:text-4xl">{STEP_TITLES[key].title}</h1>
              <p className="mt-2 text-sm text-[#5b6478] sm:text-base">{STEP_TITLES[key].subtitle}</p>
            </div>

            <div key={key} className="mt-8 grid animate-fadeIn gap-3 sm:grid-cols-2">
              {key === 'use' && (Object.keys(USES) as Use[]).map((value) => (
                <div key={value} className={value === 'ambos' ? 'sm:col-span-2' : ''}>
                  <Option selected={answers.use === value} onClick={() => choose('use', value)} icon={USES[value].icon} label={USES[value].label} hint={USES[value].hint} />
                </div>
              ))}
              {key === 'face' && (Object.keys(FACE_SHAPES) as Face[]).map((value) => (
                <div key={value} className={value === 'nao-sei' ? 'sm:col-span-2' : ''}>
                  <button
                    type="button"
                    onClick={() => choose('face', value)}
                    aria-pressed={answers.face === value}
                    className={`flex w-full items-center gap-4 rounded-2xl border-2 bg-white p-4 text-left transition-all cursor-pointer hover:-translate-y-0.5 hover:shadow-lg sm:p-5 ${answers.face === value ? 'border-[#4156b8] shadow-lg shadow-[#4156b8]/10' : 'border-[#e5e8ef] hover:border-[#4156b8]/50'}`}
                  >
                    <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${answers.face === value ? 'bg-[#4156b8] text-white' : 'bg-[#eef1fc] text-[#4156b8]'}`}><FaceIcon face={value} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-bold text-[#061748]">{FACE_SHAPES[value].label}</span>
                      <span className="mt-0.5 block text-sm text-[#6b7385]">{FACE_SHAPES[value].hint}</span>
                    </span>
                  </button>
                </div>
              ))}
              {key === 'style' && (Object.keys(STYLES) as Style[]).map((value) => (
                <Option key={value} selected={answers.style === value} onClick={() => choose('style', value)} icon={STYLES[value].icon} label={STYLES[value].label} hint={STYLES[value].hint} />
              ))}
              {key === 'budget' && (Object.keys(BUDGETS) as Budget[]).map((value) => (
                <div key={value} className={value === 'tanto-faz' ? 'sm:col-span-2' : ''}>
                  <Option selected={answers.budget === value} onClick={() => choose('budget', value)} icon={value === 'tanto-faz' ? 'all_inclusive' : 'payments'} label={BUDGETS[value].label} />
                </div>
              ))}
            </div>

            {step > 0 && (
              <div className="mt-6 text-center">
                <button type="button" onClick={() => setStep((current) => current - 1)} className="inline-flex items-center gap-1 text-sm font-semibold text-[#5b6478] hover:text-[#061748] cursor-pointer">
                  <span className="material-symbols-outlined text-[18px]">arrow_back</span>
                  Voltar
                </button>
              </div>
            )}
          </div>
        ) : (
          <div>
            <div className="flex flex-col gap-5 rounded-3xl bg-[#061748] p-6 text-white shadow-xl sm:flex-row sm:items-center sm:justify-between sm:p-8">
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-[#C4D600]">Sua seleção</p>
                <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">
                  {loading ? 'Montando sua seleção...' : `${results.length} ${results.length === 1 ? 'óculos combina' : 'óculos combinam'} com você`}
                </h1>
                <p className="mt-1.5 text-sm text-white/70">{summary}</p>
                {faceTip && <p className="mt-3 flex items-start gap-2 text-sm text-white/90"><span className="material-symbols-outlined text-[18px] text-[#C4D600]">lightbulb</span>{faceTip}</p>}
              </div>
              <button type="button" onClick={restart} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-white/10 px-5 py-2.5 text-sm font-bold text-white ring-1 ring-white/20 transition hover:bg-white/20 cursor-pointer">
                <span className="material-symbols-outlined text-[18px]">restart_alt</span>
                Refazer o quiz
              </button>
            </div>

            {widened && results.length > 0 && (
              <p className="mt-5 flex items-center gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <span className="material-symbols-outlined text-[18px]">info</span>
                Temos poucas opções nessa faixa de preço agora. Mostramos as mais próximas do seu orçamento.
              </p>
            )}

            {!loading && results.length === 0 ? (
              <div className="mt-10 text-center">
                <p className="text-base font-semibold text-[#061748]">Não encontramos óculos para essa combinação agora.</p>
                <button type="button" onClick={() => navigate('/todos-os-produtos')} className="mt-4 rounded-full bg-[#061748] px-6 py-3 text-sm font-bold text-white cursor-pointer">Ver todos os produtos</button>
              </div>
            ) : (
              <>
                <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {results.slice(0, visible).map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      pixDiscountPercent={pixDiscountPercent}
                      onSelectProduct={(item) => navigate(productPath(item))}
                      onGoToCheckoutWithProduct={(item) => onSelectProductForCheckout(item, '')}
                      showListActions
                    />
                  ))}
                </div>
                {results.length > visible && (
                  <div className="mt-8 text-center">
                    <button type="button" onClick={() => setVisible((current) => current + 8)} className="rounded-full border-2 border-[#061748] px-6 py-3 text-sm font-bold text-[#061748] transition hover:bg-[#061748] hover:text-white cursor-pointer">
                      Ver mais opções
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
