import { useEffect, useState } from 'react';
import { useSyncExternalStore } from 'react';
import type { Data } from '@puckeditor/core';
import { AVAILABLE_COUPONS, Coupon } from '../data/mockData';
import { EyewearProduct, type OrderItem } from '../types';
import { collapseVariants, variantKeyOf } from './variants';
import { applyFlashOffers, subscribeOffers } from './promotions';

/* Catálogo global mutável — inicia vazio; preenchido exclusivamente pela API */
export const CATALOG_PRODUCTS: EyewearProduct[] = [];
let catalogCache: EyewearProduct[] | null = null;
let catalogLoading = false;
let catalogError = false;
import type { AdminUser } from './adminApi';
import { fetchProducts } from './integrationApi';
import { emptyPageBuilderData, hasNativeSectionLayout, NATIVE_SECTIONS, nativeSectionTypes, type PageBuilderData } from './pageLayout';

const STORAGE_KEY = 'oticas-admin-data-v2';

export type HeroTheme = 'default' | 'blackfriday';

export interface HeroTexts {
  brandBadge: string;
  headlineCom: string;
  headlinePercent: string;
  headlineOff: string;
  subtitle: string;
  primaryCta: string;
  secondaryCta: string;
}

export interface BannerImages {
  background: string;
  brandLogo: string;
  partnerLogo: string;
}

export type BannerCanvasElementType = 'text' | 'image' | 'logo' | 'button' | 'shape';

export interface BannerCanvasElement {
  id: string;
  type: BannerCanvasElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  text?: string;
  src?: string;
  alt?: string;
  color?: string;
  backgroundColor?: string;
  fontSize?: number;
  fontWeight?: number;
  borderRadius?: number;
  shape?: 'rectangle' | 'circle';
  url?: string;
}

export interface CustomBanner {
  id: string;
  name: string;
  theme: HeroTheme;
  announcements: string[];
  hero: Partial<HeroTexts>;
  images: BannerImages;
  elements?: BannerCanvasElement[];
  canvasBackgroundColor?: string;
}

export interface SiteConfig {
  announcements: Record<HeroTheme, string[]>;
  hero: Record<HeroTheme, Partial<HeroTexts>>;
  images: Record<HeroTheme, BannerImages>;
  customBanners: CustomBanner[];
  activeBannerId: string | null;
}

export type EditableLayoutPage = 'home' | 'product';
export type EditableFilterKey = 'brand' | 'frameColor' | 'shape' | 'material' | 'bridgeSize';

export type PageBuilderBlockType = 'heading' | 'text' | 'image' | 'button' | 'spacer';

export interface PageBuilderBlock {
  id: string;
  type: PageBuilderBlockType;
  content: string;
  src: string;
  url: string;
  backgroundColor: string;
  textColor: string;
  align: 'left' | 'center' | 'right';
  width: 'full' | 'half';
  height: number;
}

export interface VisualPageElement {
  id: string;
  selector: string;
  content?: string;
  src?: string;
  alt?: string;
  offsetX: number;
  offsetY: number;
  width?: number;
  height?: number;
  fontSize?: number;
  color?: string;
  backgroundColor?: string;
  hidden: boolean;
}

export interface PageEditorConfig {
  layouts: Record<EditableLayoutPage, { order: string[]; hidden: string[] }>;
  blocks: Record<EditableLayoutPage, PageBuilderBlock[]>;
  puck: Record<EditableLayoutPage, PageBuilderData>;
  visualElements: Record<EditableLayoutPage, VisualPageElement[]>;
  filterOptions: Record<EditableFilterKey, { added: string[]; hidden: string[] }>;
}

export const PAGE_EDITOR_SECTIONS: Record<EditableLayoutPage, { id: string; label: string }[]> = {
  home: [
    { id: 'hero', label: 'Banner principal' },
    { id: 'featured', label: 'Os mais desejados' },
    { id: 'exclusive', label: 'Linha exclusiva' },
    { id: 'benefits', label: 'Benefícios da loja' },
    { id: 'collection', label: 'Explore a coleção' },
    { id: 'newsletter', label: 'Newsletter' },
  ],
  product: [
    { id: 'description', label: 'Sobre o produto' },
    { id: 'specifications', label: 'Ficha técnica' },
    { id: 'similar', label: 'Produtos similares' },
  ],
};

export const EDITABLE_FILTERS: { key: EditableFilterKey; label: string }[] = [
  { key: 'brand', label: 'Marca' },
  { key: 'frameColor', label: 'Cor da armação' },
  { key: 'shape', label: 'Formato' },
  { key: 'material', label: 'Material' },
  { key: 'bridgeSize', label: 'Tamanho da ponte' },
];

const defaultPageEditorConfig = (): PageEditorConfig => ({
  layouts: {
    home: { order: PAGE_EDITOR_SECTIONS.home.map(({ id }) => id), hidden: [] },
    product: { order: PAGE_EDITOR_SECTIONS.product.map(({ id }) => id), hidden: [] },
  },
  blocks: { home: [], product: [] },
  puck: {
    home: normalizePageBuilderData(undefined, [], 'home'),
    product: normalizePageBuilderData(undefined, [], 'product'),
  },
  visualElements: { home: [], product: [] },
  filterOptions: {
    brand: { added: [], hidden: [] },
    frameColor: { added: [], hidden: [] },
    shape: { added: [], hidden: [] },
    material: { added: [], hidden: [] },
    bridgeSize: { added: [], hidden: [] },
  },
});

export interface ProductTag {
  id: string;
  name: string;
  color: string;
  assignedProductIds?: string[];
}

export type DiscountPolicyTrigger =
  | 'first_purchase'
  | 'new_customer'
  | 'returning_customer'
  | 'birthday'
  | 'cart_value'
  | 'item_quantity'
  | 'abandoned_cart'
  | 'progressive_time';

export type DiscountTimeUnit = 'hours' | 'days';

export interface DiscountPolicy {
  id: string;
  name: string;
  trigger: DiscountPolicyTrigger;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  active: boolean;
  allProducts: boolean;
  productIds: string[];
  duration: { value: number; unit: DiscountTimeUnit } | null;
  valueOperator?: 'minimum' | 'maximum' | 'between';
  minCartValue?: number;
  maxCartValue?: number;
  quantityOperator?: 'minimum' | 'maximum' | 'between';
  minItems?: number;
  maxItems?: number;
  idleDuration?: { value: number; unit: DiscountTimeUnit };
  channels: ('email' | 'whatsapp')[];
  progressionSteps: { after: number; unit: DiscountTimeUnit; discountValue: number }[];
  createdAt: string;
}

/* Vitrines da home: cada lista vira uma seção de produtos na página inicial */
export type HomeListSource = 'manual' | 'all' | 'best-sellers' | 'launches' | 'this-week' | 'discounted' | 'armacoes' | 'oculos-de-sol' | 'lentes-de-grau' | 'rayban-meta';

/** Onde a vitrine aparece na home: cada lugar é uma seção que pode ser reordenada no editor de páginas */
export type HomeListPlacement = 'featured' | 'exclusive' | 'collection' | 'catalog';

export interface HomeProductList {
  id: string;
  title: string;
  subtitle: string;
  /** manual = produtos escolhidos a dedo; demais = automático */
  source: HomeListSource;
  productIds: string[];
  limit: number;
  active: boolean;
  placement: HomeListPlacement;
  /** Vitrines automáticas: produtos fixados numa posição (1 = primeiro); o resto preenche sozinho */
  pins?: { productId: string; position: number }[];
  /** Linhas de produtos (1 = fileira com rolagem; 2 ou 3 = grade sem rolagem) */
  rows?: number;
}

export const HOME_LIST_SOURCES: { value: HomeListSource; label: string }[] = [
  { value: 'manual', label: 'Produtos escolhidos a dedo' },
  { value: 'all', label: 'Automático: todos os produtos ativos' },
  { value: 'best-sellers', label: 'Automático: mais vendidos nas lojas (últimos 90 dias)' },
  { value: 'launches', label: 'Automático: lançamentos (últimos cadastrados no VM7)' },
  { value: 'this-week', label: 'Automático: ativados no site nos últimos 7 dias' },
  { value: 'discounted', label: 'Automático: produtos em promoção' },
  { value: 'armacoes', label: 'Automático: armações' },
  { value: 'oculos-de-sol', label: 'Automático: óculos de sol' },
  { value: 'lentes-de-grau', label: 'Automático: lentes de grau' },
  { value: 'rayban-meta', label: 'Automático: Ray-Ban Meta' },
];

export const HOME_LIST_PLACEMENTS: { value: HomeListPlacement; label: string }[] = [
  { value: 'featured', label: 'Destaques (logo após o banner)' },
  { value: 'exclusive', label: 'Linha exclusiva (após Os mais desejados)' },
  { value: 'collection', label: 'Explore a coleção (fim da página)' },
  { value: 'catalog', label: 'Página Todos os produtos (acima da lista)' },
];

const defaultList = (list: Omit<HomeProductList, 'productIds' | 'active'>): HomeProductList => ({
  ...list,
  productIds: [],
  active: true,
});

export const DEFAULT_HOME_LISTS: HomeProductList[] = [
  defaultList({
    id: 'mais-desejados',
    title: 'Os Mais Desejados do Momento',
    subtitle: 'As peças que estão conquistando nossos clientes, com estilo, conforto e qualidade em alta demanda.',
    source: 'all',
    limit: 20,
    placement: 'featured',
    rows: 2,
  }),
  defaultList({
    id: 'oculos-de-sol-em-alta',
    title: 'Óculos de Sol em Alta',
    subtitle: 'Os modelos de sol mais procurados da temporada, das marcas que você ama.',
    source: 'oculos-de-sol',
    limit: 20,
    placement: 'featured',
    rows: 2,
  }),
  defaultList({
    id: 'linha-exclusiva',
    title: 'Conheça a Linha Exclusiva',
    subtitle: 'Peças selecionadas com design autoral e acabamento premium para quem busca algo único.',
    source: 'all',
    limit: 12,
    placement: 'exclusive',
    rows: 3,
  }),
  defaultList({
    id: 'armacoes-exclusivas',
    title: 'Armações para o Dia a Dia',
    subtitle: 'Armações de grau com conforto e estilo para usar o dia inteiro.',
    source: 'armacoes',
    limit: 20,
    placement: 'exclusive',
    rows: 3,
  }),
  defaultList({ id: 'novidades-da-semana', title: 'Novidades da Semana', subtitle: '', source: 'this-week', limit: 20, placement: 'collection' }),
  defaultList({ id: 'mais-vendidos', title: 'Mais Vendidos', subtitle: '', source: 'best-sellers', limit: 20, placement: 'collection' }),
  defaultList({ id: 'lancamentos', title: 'Lançamentos', subtitle: '', source: 'launches', limit: 20, placement: 'collection' }),
  defaultList({ id: 'ofertas-especiais', title: 'Ofertas Especiais', subtitle: '', source: 'discounted', limit: 20, placement: 'collection' }),
];

interface StoredData {
  overrides: Record<string, EyewearProduct>;
  custom: EyewearProduct[];
  removed: string[];
  tags: ProductTag[];
  discountPolicies: DiscountPolicy[];
  coupons: Record<string, Coupon> | null;
  pageEditor: PageEditorConfig;
  config: SiteConfig;
  /** null = ainda não personalizado no painel (usa DEFAULT_HOME_LISTS) */
  homeLists: HomeProductList[] | null;
  /** Vitrines padrão que o painel já conhece: as que faltarem aqui são acrescentadas (as excluídas pelo usuário não voltam) */
  homeListSeeds: string[];
}

const DEFAULT_CONFIG: SiteConfig = {
  announcements: {
    default: ['10x sem juros', 'Retire em uma de nossas lojas'],
    blackfriday: ['BLACK FRIDAY', '10x sem juros', 'Retire em uma de nossas lojas'],
  },
  hero: { default: {}, blackfriday: {} },
  images: {
    default: { background: '/hero-bg.webp', brandLogo: '/logos/logo-green.png', partnerLogo: '/logos/meta.png' },
    blackfriday: { background: '/black-bg.webp', brandLogo: '/logos/logo-green.png', partnerLogo: '' },
  },
  customBanners: [],
  activeBannerId: null,
};

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

const ORIGINAL_COUPONS: Record<string, Coupon> = clone(AVAILABLE_COUPONS);

const emptyData = (): StoredData => ({
  overrides: {},
  custom: [],
  removed: [],
  tags: [],
  discountPolicies: [],
  coupons: null,
  pageEditor: defaultPageEditorConfig(),
  config: clone(DEFAULT_CONFIG),
  homeLists: null,
  homeListSeeds: [],
});

/* Vitrines salvas antes de existirem as origens por venda e por data: com o nome original, passam a seguir o próprio nome.
   Vazia e "a dedo" é o que um painel de versão antiga grava quando não conhece a origem nova. */
const RULED_LISTS: Record<string, { title: string; before: HomeListSource; source: HomeListSource }> = {
  'mais-vendidos': { title: 'Mais Vendidos', before: 'armacoes', source: 'best-sellers' },
  lancamentos: { title: 'Lançamentos', before: 'oculos-de-sol', source: 'launches' },
  'novidades-da-semana': { title: 'Novidades da Semana', before: 'all', source: 'this-week' },
};
const ruledSource = (list: HomeProductList): HomeProductList => {
  const rule = RULED_LISTS[list.id];
  const outdated = rule && list.title.trim() === rule.title && (list.source === rule.before || (list.source === 'manual' && !list.productIds.length));
  return outdated ? { ...list, source: rule.source } : list;
};

const normalizeHomeLists = (value: unknown): HomeProductList[] | null => {
  if (!Array.isArray(value)) return null;
  const sources = HOME_LIST_SOURCES.map((s) => s.value);
  const placements = HOME_LIST_PLACEMENTS.map((p) => p.value);
  const ids = new Set<string>();
  return value.flatMap((item): HomeProductList[] => {
    if (!item || typeof item !== 'object') return [];
    const list = item as Partial<HomeProductList>;
    if (typeof list.id !== 'string' || !list.id || ids.has(list.id)) return [];
    ids.add(list.id);
    return [ruledSource({
      id: list.id.slice(0, 80),
      title: typeof list.title === 'string' ? list.title.slice(0, 120) : '',
      subtitle: typeof list.subtitle === 'string' ? list.subtitle.slice(0, 300) : '',
      source: sources.includes(list.source as HomeListSource) ? list.source as HomeListSource : 'manual',
      productIds: normalizeStringList(list.productIds).slice(0, 60),
      limit: Math.min(40, Math.max(1, Math.round(Number(list.limit) || 20))),
      active: list.active !== false,
      placement: placements.includes(list.placement as HomeListPlacement) ? list.placement as HomeListPlacement : 'featured',
      rows: Math.min(3, Math.max(1, Math.round(Number(list.rows) || 1))),
      pins: Array.isArray(list.pins)
        ? list.pins
          .filter((pin): pin is { productId: string; position: number } => !!pin && typeof pin.productId === 'string' && !!pin.productId)
          .map((pin) => ({ productId: pin.productId.slice(0, 80), position: Math.min(60, Math.max(1, Math.round(Number(pin.position) || 1))) }))
          .filter((pin, index, all) => all.findIndex((other) => other.productId === pin.productId) === index)
          .slice(0, 40)
        : [],
    })];
  });
};

const normalizeStringList = (value: unknown) =>
  Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === 'string'))] : [];

const normalizePageBuilderBlocks = (value: unknown): PageBuilderBlock[] => {
  if (!Array.isArray(value)) return [];
  const allowedTypes: PageBuilderBlockType[] = ['heading', 'text', 'image', 'button', 'spacer'];
  const allowedAlignments = ['left', 'center', 'right'] as const;
  const blocks = value.filter((item): item is Partial<PageBuilderBlock> =>
    typeof item === 'object' && item !== null &&
    typeof (item as PageBuilderBlock).id === 'string' &&
    allowedTypes.includes((item as PageBuilderBlock).type),
  );
  const ids = new Set<string>();
  return blocks.flatMap((block) => {
    if (!block.id || ids.has(block.id)) return [];
    ids.add(block.id);
    const safeUrl = (input: unknown) => {
      if (typeof input !== 'string') return '';
      const url = input.trim().slice(0, 2048);
      return /^(https?:|mailto:|tel:|\/|#)/i.test(url) ? url : '';
    };
    const safeColor = (input: unknown, fallback: string) =>
      typeof input === 'string' && /^#[\da-f]{3,8}$/i.test(input) ? input : fallback;
    return [{
      id: block.id.slice(0, 100),
      type: block.type!,
      content: typeof block.content === 'string' ? block.content.slice(0, 5000) : '',
      src: safeUrl(block.src),
      url: safeUrl(block.url),
      backgroundColor: safeColor(block.backgroundColor, '#ffffff'),
      textColor: safeColor(block.textColor, '#142344'),
      align: allowedAlignments.includes(block.align as typeof allowedAlignments[number])
        ? block.align as PageBuilderBlock['align']
        : 'left',
      width: block.width === 'half' ? 'half' : 'full',
      height: typeof block.height === 'number' && Number.isFinite(block.height)
        ? Math.min(400, Math.max(8, Math.round(block.height)))
        : 48,
    }];
  });
};

const normalizeVisualPageElements = (value: unknown): VisualPageElement[] => {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const element = item as Partial<VisualPageElement>;
    if (typeof element.id !== 'string' || typeof element.selector !== 'string') return [];
    const id = element.id.slice(0, 120);
    const selector = element.selector.slice(0, 2000);
    if (!id || !selector || seen.has(id)) return [];
    seen.add(id);
    const safeColor = (input: unknown) =>
      typeof input === 'string' && /^#[\da-f]{3,8}$/i.test(input) ? input : undefined;
    return [{
      id,
      selector,
      content: typeof element.content === 'string' ? element.content.slice(0, 5000) : undefined,
      src: typeof element.src === 'string' && /^(https?:|\/)/i.test(element.src) ? element.src.slice(0, 2048) : undefined,
      alt: typeof element.alt === 'string' ? element.alt.slice(0, 500) : undefined,
      offsetX: typeof element.offsetX === 'number' && Number.isFinite(element.offsetX) ? Math.max(-3000, Math.min(3000, Math.round(element.offsetX))) : 0,
      offsetY: typeof element.offsetY === 'number' && Number.isFinite(element.offsetY) ? Math.max(-3000, Math.min(3000, Math.round(element.offsetY))) : 0,
      width: typeof element.width === 'number' && Number.isFinite(element.width) ? Math.max(24, Math.min(4000, Math.round(element.width))) : undefined,
      height: typeof element.height === 'number' && Number.isFinite(element.height) ? Math.max(16, Math.min(4000, Math.round(element.height))) : undefined,
      fontSize: typeof element.fontSize === 'number' && Number.isFinite(element.fontSize) ? Math.max(8, Math.min(160, Math.round(element.fontSize))) : undefined,
      color: safeColor(element.color),
      backgroundColor: safeColor(element.backgroundColor),
      hidden: element.hidden === true,
    }];
  });
};

const normalizePageBuilderData = (
  value: unknown,
  legacyBlocks: PageBuilderBlock[],
  page: EditableLayoutPage,
  legacyLayout?: { order: string[]; hidden: string[] },
  explicitSections = false,
): PageBuilderData => {
  const nativeTypes = nativeSectionTypes(page);
  // Dados salvos antes das seções nativas não têm a marca; elas entram na ordem/visibilidade antigas.
  const finalize = (content: Data['content'], explicit: boolean): PageBuilderData => {
    const seen = new Set<string>();
    const unique = content.filter((item) => {
      if (!nativeTypes.includes(item.type)) return true;
      if (seen.has(item.type)) return false;
      seen.add(item.type);
      return true;
    });
    let result = unique;
    if (!explicit) {
      const hidden = legacyLayout?.hidden ?? [];
      const order = legacyLayout?.order ?? [];
      const missing = NATIVE_SECTIONS
        .filter((section) => section.page === page && !seen.has(section.type) && !hidden.includes(section.sectionId))
        .sort((a, b) => {
          const left = order.indexOf(a.sectionId);
          const right = order.indexOf(b.sectionId);
          return (left < 0 ? 999 : left) - (right < 0 ? 999 : right);
        })
        .map((section) => ({ type: section.type, props: { id: `native-${page}-${section.sectionId}` } }));
      result = [...missing, ...unique] as Data['content'];
    }
    return { root: { props: { nativeSections: true } }, content: result } as PageBuilderData;
  };

  if (value && typeof value === 'object' && Array.isArray((value as Partial<Data>).content)) {
    const data = value as PageBuilderData;
    const explicit = explicitSections || hasNativeSectionLayout(data);
    const safeColor = (input: unknown, fallback: string) =>
      typeof input === 'string' && (/^#[\da-f]{3,8}$/i.test(input) || input === 'transparent')
        ? input
        : fallback;
    const safeLink = (input: unknown) => {
      if (typeof input !== 'string') return '';
      const link = input.trim().slice(0, 2048);
      return /^(https?:|mailto:|tel:|\/|#)/i.test(link) ? link : '';
    };
    const safeNumber = (input: unknown, fallback: number, min: number, max: number) =>
      typeof input === 'number' && Number.isFinite(input)
        ? Math.max(min, Math.min(max, Math.round(input)))
        : fallback;
    const content: Data['content'] = [];
    for (const item of data.content) {
      if (!item || typeof item !== 'object' || !['Heading', 'Text', 'Image', 'Button', 'Spacer', ...nativeTypes].includes(item.type)) continue;
      const props = item.props;
      if (!props || typeof props !== 'object' || typeof props.id !== 'string') continue;
      const alignment = ['left', 'center', 'right'].includes(props.align) ? props.align : 'left';
      const width = ['full', 'threeQuarter', 'half', 'third'].includes(props.width) ? props.width : 'full';
      const id = props.id.slice(0, 100);
      if (!id) continue;
      if (nativeTypes.includes(item.type)) {
        content.push({ type: item.type, props: { id } } as Data['content'][number]);
      } else if (item.type === 'Heading' || item.type === 'Text') {
        content.push({
          type: item.type,
          props: {
            id,
            text: typeof props.text === 'string' ? props.text.slice(0, 5000) : '',
            color: safeColor(props.color, '#142344'),
            fontSize: safeNumber(props.fontSize, item.type === 'Heading' ? 36 : 16, 8, 120),
            align: alignment,
            width,
            backgroundColor: safeColor(props.backgroundColor, 'transparent'),
            padding: safeNumber(props.padding, 16, 0, 200),
          },
        });
      } else if (item.type === 'Image') {
        const src = safeLink(props.src);
        content.push({
          type: item.type,
          props: {
            id,
            src: src.slice(0, 2048),
            alt: typeof props.alt === 'string' ? props.alt.slice(0, 500) : '',
            width: safeNumber(props.width, 800, 24, 4000),
            height: safeNumber(props.height, 450, 16, 4000),
          },
        });
      } else if (item.type === 'Button') {
        content.push({
          type: item.type,
          props: {
            id,
            label: typeof props.label === 'string' ? props.label.slice(0, 500) : '',
            href: safeLink(props.href),
            backgroundColor: safeColor(props.backgroundColor, '#061748'),
            color: safeColor(props.color, '#ffffff'),
            align: alignment,
          },
        });
      } else {
        content.push({
          type: 'Spacer',
          props: { id, height: safeNumber(props.height, 48, 0, 1000) },
        });
      }
    }
    return finalize(content, explicit);
  }

  const content: Data['content'] = legacyBlocks.map((block) => {
    const shared = {
      id: block.id,
      align: block.align,
      backgroundColor: block.backgroundColor,
      color: block.textColor,
      width: block.width === 'half' ? 'half' : 'full',
      padding: 16,
    };
    if (block.type === 'heading') {
      return { type: 'Heading', props: { ...shared, text: block.content, fontSize: 36 } };
    }
    if (block.type === 'text') {
      return { type: 'Text', props: { ...shared, text: block.content, fontSize: 16 } };
    }
    if (block.type === 'image') {
      return { type: 'Image', props: { id: block.id, src: block.src, alt: block.content, width: 800, height: 450 } };
    }
    if (block.type === 'button') {
      return { type: 'Button', props: { id: block.id, label: block.content, href: block.url, backgroundColor: block.textColor, color: block.backgroundColor, align: block.align } };
    }
    return { type: 'Spacer', props: { id: block.id, height: block.height } };
  }) as Data['content'];
  return finalize(content, explicitSections);
};

const normalizedLegacyLayout = (saved: unknown): { order: string[]; hidden: string[] } | undefined => {
  if (!saved || typeof saved !== 'object') return undefined;
  const layout = saved as { order?: unknown; hidden?: unknown };
  return { order: normalizeStringList(layout.order), hidden: normalizeStringList(layout.hidden) };
};

const normalizePageEditorConfig = (value: unknown): PageEditorConfig => {
  const defaults = defaultPageEditorConfig();
  if (!value || typeof value !== 'object') return defaults;
  const parsed = value as Partial<PageEditorConfig>;
  const blocks = {
    home: normalizePageBuilderBlocks(parsed.blocks?.home),
    product: normalizePageBuilderBlocks(parsed.blocks?.product),
  };
  const puck = {
    home: normalizePageBuilderData(parsed.puck?.home, blocks.home, 'home', parsed.layouts?.home && normalizedLegacyLayout(parsed.layouts.home)),
    product: normalizePageBuilderData(parsed.puck?.product, blocks.product, 'product', parsed.layouts?.product && normalizedLegacyLayout(parsed.layouts.product)),
  };
  const visualElements = {
    home: normalizeVisualPageElements(parsed.visualElements?.home),
    product: normalizeVisualPageElements(parsed.visualElements?.product),
  };
  const layouts = { ...defaults.layouts };
  for (const page of ['home', 'product'] as const) {
    const saved = parsed.layouts?.[page];
    if (!saved || typeof saved !== 'object') continue;
    const validIds = [
      ...PAGE_EDITOR_SECTIONS[page].map(({ id }) => id),
      ...blocks[page].map(({ id }) => id),
    ];
    const requestedOrder = normalizeStringList(saved.order).filter((id) => validIds.includes(id));
    layouts[page] = {
      order: [...requestedOrder, ...validIds.filter((id) => !requestedOrder.includes(id))],
      hidden: normalizeStringList(saved.hidden).filter((id) => validIds.includes(id)),
    };
  }
  const filterOptions = { ...defaults.filterOptions };
  for (const { key } of EDITABLE_FILTERS) {
    const saved = parsed.filterOptions?.[key];
    if (!saved || typeof saved !== 'object') continue;
    filterOptions[key] = {
      added: normalizeStringList(saved.added),
      hidden: normalizeStringList(saved.hidden),
    };
  }
  return { layouts, blocks, puck, visualElements, filterOptions };
};

let data: StoredData = emptyData();

/* Configuração viva lida por Header e HeroCapa */
export const SITE_CONFIG: SiteConfig = clone(DEFAULT_CONFIG);

let version = 0;
const listeners = new Set<() => void>();
let remoteAdminAuthenticated = false;
let remoteStoreRevision: string | null = null;
/* Última versão confirmada pelo servidor: base da mesclagem quando outra sessão salvou antes */
let remoteBaseData: StoredData | null = null;
let remoteSaveQueue: Promise<void> = Promise.resolve();

const stableJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value as Record<string, unknown>).sort()
      .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
};
const sameJson = (a: unknown, b: unknown) => stableJson(a) === stableJson(b);

/* Mescla por chave: só o que esta sessão alterou desde a base sobrescreve o servidor */
const mergeRecords = <T,>(base: Record<string, T>, local: Record<string, T>, remote: Record<string, T>): Record<string, T> => {
  const result = { ...remote };
  new Set([...Object.keys(base), ...Object.keys(local)]).forEach((key) => {
    if (sameJson(base[key], local[key])) return;
    if (local[key] === undefined) delete result[key];
    else result[key] = local[key];
  });
  return result;
};

const mergeById = <T extends { id: string }>(base: T[], local: T[], remote: T[]): T[] => {
  const byId = (list: T[]) => Object.fromEntries(list.map((item) => [item.id, item])) as Record<string, T>;
  const merged = mergeRecords(byId(base), byId(local), byId(remote));
  const order = [...remote.map((item) => item.id), ...local.map((item) => item.id)];
  return [...new Set(order)].filter((id) => merged[id] !== undefined).map((id) => merged[id]);
};

const mergeStoreData = (base: StoredData, local: StoredData, remote: StoredData): StoredData => {
  const result: StoredData = clone(remote);
  (Object.keys(local) as (keyof StoredData)[]).forEach((key) => {
    if (sameJson(base[key], local[key])) return;
    if (key === 'overrides') result.overrides = mergeRecords(base.overrides, local.overrides, remote.overrides);
    else if (key === 'custom') result.custom = mergeById(base.custom, local.custom, remote.custom);
    else if (key === 'tags') result.tags = mergeById(base.tags, local.tags, remote.tags);
    else if (key === 'discountPolicies') result.discountPolicies = mergeById(base.discountPolicies, local.discountPolicies, remote.discountPolicies);
    else if (key === 'removed') {
      const added = local.removed.filter((id) => !base.removed.includes(id));
      const restored = new Set(base.removed.filter((id) => !local.removed.includes(id)));
      result.removed = [...new Set([...remote.removed, ...added])].filter((id) => !restored.has(id));
    } else (result as unknown as Record<string, unknown>)[key] = clone(local[key]);
  });
  return result;
};

const notifyStoreChanged = () => {
  version++;
  listeners.forEach((listener) => listener());
};

const setStoreData = (next: unknown) => {
  data = normalizeStoreData(next);
  if (!remoteAdminAuthenticated) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (error) {
      console.error('Não foi possível atualizar os dados locais da loja.', error);
    }
  }
  apply();
  notifyStoreChanged();
};

const loadAdminStoreState = async () => {
  const response = await fetch('/api/admin/state', { credentials: 'same-origin' });
  if (!response.ok) throw new Error('Não foi possível carregar os dados do painel.');
  const result = await response.json() as { state: unknown | null; revision?: string | null };
  if (!Object.prototype.hasOwnProperty.call(result, 'revision') ||
      (result.revision !== null && typeof result.revision !== 'string')) {
    throw new Error('O servidor não retornou a versão dos dados da loja.');
  }
  remoteStoreRevision = result.revision;
  if (result.state) {
    setStoreData(result.state);
    remoteBaseData = clone(data);
    return;
  }

  const initialState = clone(data);
  const saveResponse = await fetch('/api/admin/state', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: initialState, revision: remoteStoreRevision }),
  });
  if (saveResponse.status === 403) return; // perfis sem acesso ao catálogo apenas leem os dados
  const saved = await saveResponse.json().catch(() => null) as { error?: string; revision?: string } | null;
  if (!saveResponse.ok || typeof saved?.revision !== 'string') {
    throw new Error(saved?.error || 'Não foi possível inicializar os dados da loja.');
  }
  remoteStoreRevision = saved.revision;
  remoteBaseData = initialState;
};

/* Traz o que outras sessões salvaram, mantendo as alterações locais ainda não confirmadas */
const pullRemoteStoreState = async () => {
  const response = await fetch('/api/admin/state', { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`Falha HTTP ${response.status}`);
  const result = await response.json() as { state: unknown | null; revision?: string | null };
  if (typeof result.revision !== 'string' || !result.state) {
    throw new Error('O servidor não retornou a versão dos dados da loja.');
  }
  const remote = normalizeStoreData(result.state);
  const merged = remoteBaseData ? mergeStoreData(remoteBaseData, data, remote) : remote;
  remoteBaseData = clone(remote);
  remoteStoreRevision = result.revision;
  data = merged;
  apply();
  notifyStoreChanged();
};

/* Salva o estado atual; se outra sessão salvou antes (409), mescla e tenta de novo sem apagar o que ela fez */
const pushStoreState = async () => {
  for (let attempt = 0; attempt < 4; attempt++) {
    const sent = clone(data);
    const response = await fetch('/api/admin/state', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: sent, revision: remoteStoreRevision }),
    });
    const saved = await response.json().catch(() => null) as { error?: string; revision?: string } | null;
    if (response.status === 409 && remoteBaseData) {
      await pullRemoteStoreState();
      continue;
    }
    if (!response.ok) throw new Error(saved?.error || `Falha HTTP ${response.status}`);
    if (typeof saved?.revision !== 'string') throw new Error('O servidor não confirmou a versão salva.');
    remoteStoreRevision = saved.revision;
    remoteBaseData = sent;
    return;
  }
  throw new Error('Os dados da loja mudaram em outra sessão. Recarregue o painel antes de salvar novamente.');
};

/* Espera terminar todos os salvamentos do painel em andamento (usado antes de recarregar a página) */
export const waitForPendingAdminSaves = async () => {
  let pending: Promise<void>;
  do {
    pending = remoteSaveQueue;
    await pending.catch(() => {});
  } while (pending !== remoteSaveQueue);
};

/* Ao voltar para a aba do painel, atualiza com o que outras sessões salvaram */
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !remoteAdminAuthenticated || !remoteBaseData) return;
    remoteSaveQueue = remoteSaveQueue.then(pullRemoteStoreState).catch((error: unknown) => {
      console.error('Não foi possível atualizar os dados do painel.', error);
    });
  });
}

const hydratePublicStoreState = async () => {
  try {
    const response = await fetch('/api/store/state');
    if (!response.ok) throw new Error(`Falha HTTP ${response.status}`);
    const result = await response.json() as { state: Record<string, unknown> | null };
    // A vitrine não recebe os cupons: mantém a lista que o painel já tiver carregado
    if (result.state && !remoteAdminAuthenticated) setStoreData({ ...result.state, coupons: data.coupons });
  } catch (error) {
    console.error('Não foi possível carregar os dados públicos persistidos da loja.', error);
  }
};

const normalizeStoreData = (value: unknown): StoredData => {
  try {
    const parsed = value && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, any>
      : {};
    const base = emptyData();
    return {
      overrides: parsed.overrides ?? base.overrides,
      custom: parsed.custom ?? base.custom,
      removed: parsed.removed ?? base.removed,
      tags: Array.isArray(parsed.tags)
        ? parsed.tags.filter(
            (tag: unknown): tag is ProductTag =>
              typeof tag === 'object' &&
              tag !== null &&
              typeof (tag as ProductTag).id === 'string' &&
              typeof (tag as ProductTag).name === 'string' &&
              typeof (tag as ProductTag).color === 'string',
          ).map((tag: ProductTag) => ({
            ...tag,
            assignedProductIds: Array.isArray(tag.assignedProductIds)
              ? tag.assignedProductIds.filter((id): id is string => typeof id === 'string')
              : [],
          }))
        : base.tags,
      discountPolicies: Array.isArray(parsed.discountPolicies)
        ? parsed.discountPolicies.filter(
            (policy: unknown): policy is DiscountPolicy =>
              typeof policy === 'object' &&
              policy !== null &&
              typeof (policy as DiscountPolicy).id === 'string' &&
              typeof (policy as DiscountPolicy).name === 'string' &&
              typeof (policy as DiscountPolicy).trigger === 'string' &&
              Array.isArray((policy as DiscountPolicy).productIds),
          ).map((policy: DiscountPolicy) => ({
            ...policy,
            productIds: policy.productIds.filter((id): id is string => typeof id === 'string'),
            allProducts: typeof policy.allProducts === 'boolean' ? policy.allProducts : policy.productIds.length === 0,
            channels: Array.isArray(policy.channels) ? policy.channels : [],
            progressionSteps: Array.isArray(policy.progressionSteps) ? policy.progressionSteps : [],
          }))
        : base.discountPolicies,
      coupons: parsed.coupons ?? null,
      homeLists: normalizeHomeLists(parsed.homeLists),
      homeListSeeds: normalizeStringList(parsed.homeListSeeds),
      pageEditor: normalizePageEditorConfig(parsed.pageEditor),
      config: {
        announcements: { ...base.config.announcements, ...(parsed.config?.announcements ?? {}) },
        hero: { ...base.config.hero, ...(parsed.config?.hero ?? {}) },
        images: {
          default: { ...base.config.images.default, ...(parsed.config?.images?.default ?? {}) },
          blackfriday: { ...base.config.images.blackfriday, ...(parsed.config?.images?.blackfriday ?? {}) },
        },
        customBanners: Array.isArray(parsed.config?.customBanners) ? parsed.config.customBanners : [],
        activeBannerId: typeof parsed.config?.activeBannerId === 'string' ? parsed.config.activeBannerId : null,
      },
    };
  } catch {
    return emptyData();
  }
};

const load = (): StoredData => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeStoreData(JSON.parse(raw)) : emptyData();
  } catch {
    return emptyData();
  }
};

/* Produto da API com a edição do painel aplicada; o estoque (total e por loja) sempre vem atualizado do ERP */
const withOverride = (p: EyewearProduct): EyewearProduct => {
  const override = data.overrides[p.id];
  if (!override) return p;
  if (p.stockByStore === undefined) return override;
  return { ...override, stock: p.stock, stockByStore: p.stockByStore, erpOfferPrice: p.erpOfferPrice, erpName: p.erpName ?? override.erpName };
};

/* Aplica os dados salvos — sem fallback para mocks; catálogo vazio até API responder */
const apply = () => {
  if (!catalogCache || catalogCache.length === 0) return;
  const apiIds = new Set(catalogCache.map((p) => p.id));
  const list = [
    ...catalogCache.filter((p) => !data.removed.includes(p.id)).map(withOverride),
    ...data.custom.filter((c) => !apiIds.has(c.id)),
  ];
  CATALOG_PRODUCTS.splice(0, CATALOG_PRODUCTS.length, ...clone(list));

  Object.keys(AVAILABLE_COUPONS).forEach((k) => delete AVAILABLE_COUPONS[k]);
  Object.assign(AVAILABLE_COUPONS, clone(data.coupons ?? ORIGINAL_COUPONS));

  SITE_CONFIG.announcements = clone(data.config.announcements);
  SITE_CONFIG.hero = clone(data.config.hero);
  SITE_CONFIG.images = clone(data.config.images);
  SITE_CONFIG.customBanners = clone(data.config.customBanners);
  SITE_CONFIG.activeBannerId = data.config.activeBannerId;
};

const commit = (): boolean => {
  apply();
  notifyStoreChanged();
  if (remoteAdminAuthenticated) {
    remoteSaveQueue = remoteSaveQueue.then(pushStoreState).catch((error: unknown) => {
      if (error instanceof Error && (error.message.includes('401') || error.message.includes('403'))) {
        remoteAdminAuthenticated = false;
        remoteStoreRevision = null;
      }
      window.dispatchEvent(new CustomEvent('site-admin-sync-error', {
        detail: error instanceof Error ? error.message : 'Falha ao sincronizar os dados do painel.',
      }));
    });
    return true;
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
};

data = load();
apply();
void hydratePublicStoreState();

export const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export const useSiteData = () => useSyncExternalStore(subscribe, () => version);

export const getPageEditorConfig = (): PageEditorConfig => data.pageEditor;

export const getHomeLists = (): HomeProductList[] => {
  if (!data.homeLists) return clone(DEFAULT_HOME_LISTS);
  // Vitrines padrão criadas depois que o painel já tinha salvo as listas entram no fim do seu lugar
  // "mais-desejados" já existia quando as vitrines foram criadas: se não está salva, foi excluída
  const seeds = new Set([...data.homeListSeeds, 'mais-desejados']);
  const known = new Set(data.homeLists.map((list) => list.id));
  const missing = DEFAULT_HOME_LISTS.filter((list) => !seeds.has(list.id) && !known.has(list.id));
  return clone([...data.homeLists, ...missing]);
};

export const saveHomeLists = (lists: HomeProductList[]): boolean => {
  data.homeLists = normalizeHomeLists(lists) ?? [];
  data.homeListSeeds = DEFAULT_HOME_LISTS.map((list) => list.id);
  return commit();
};

/* Produtos de uma origem automática, já na ordem dela: mais vendidos pelas vendas das lojas, lançamentos pelo código
   do VM7 (os maiores são os cadastrados por último) e novidades da semana pela data em que foram ativados no site */
const automaticProducts = (source: HomeListSource, products: EyewearProduct[]): EyewearProduct[] => {
  if (source === 'all') return products;
  if (source === 'discounted') return products.filter((p) => p.originalPrice && p.originalPrice > p.price);
  if (source === 'best-sellers') return products.filter((p) => p.salesRank).sort((a, b) => a.salesRank! - b.salesRank!);
  if (source === 'launches') return products.filter((p) => /^\d+$/.test(p.id)).sort((a, b) => Number(b.id) - Number(a.id));
  if (source === 'this-week') {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    return products.filter((p) => (p.activatedAt || '') >= since).sort((a, b) => b.activatedAt!.localeCompare(a.activatedAt!));
  }
  return products.filter((p) => p.category === source);
};

/* Produtos de uma vitrine, na ordem em que aparecem na home (só ativos) */
export const resolveHomeList = (list: HomeProductList, activeProducts: EyewearProduct[]): EyewearProduct[] => {
  if (list.source === 'manual') {
    const byId = new Map(activeProducts.map((p) => [p.id, p]));
    return list.productIds.map((id) => byId.get(id)).filter((p): p is EyewearProduct => !!p).slice(0, list.limit);
  }
  const byId = new Map(activeProducts.map((p) => [p.id, p]));
  const pins = (list.pins ?? [])
    .filter((pin) => byId.has(pin.productId))
    .sort((a, b) => a.position - b.position);
  const pinnedIds = new Set(pins.map((pin) => pin.productId));
  const result = collapseVariants(automaticProducts(list.source, activeProducts.filter((p) => !pinnedIds.has(p.id))));
  // Fixados entram na posição pedida (1 = primeiro), empurrando os automáticos; outras cores do mesmo modelo saem da lista
  pins.forEach((pin) => {
    const product = byId.get(pin.productId)!;
    const group = variantKeyOf(product);
    const withoutSiblings = group ? result.filter((p) => variantKeyOf(p) !== group) : result;
    result.splice(0, result.length, ...withoutSiblings);
    result.splice(Math.min(pin.position - 1, result.length), 0, product);
  });
  return result.slice(0, list.limit);
};

export const getEditableFilterOptions = (key: EditableFilterKey, available: string[]): string[] => {
  const customization = data.pageEditor.filterOptions[key];
  return [
    ...available.filter((value) => !customization.hidden.includes(value)),
    ...customization.added.filter((value) => !available.includes(value)),
  ];
};

export const savePageEditorLayout = (
  page: EditableLayoutPage,
  order: string[],
  hidden: string[],
): boolean => {
  const validIds = [
    ...PAGE_EDITOR_SECTIONS[page].map(({ id }) => id),
    ...data.pageEditor.blocks[page].map(({ id }) => id),
  ];
  const normalizedOrder = [...new Set(order.filter((id) => validIds.includes(id)))];
  data.pageEditor.layouts[page] = {
    order: [...normalizedOrder, ...validIds.filter((id) => !normalizedOrder.includes(id))],
    hidden: [...new Set(hidden.filter((id) => validIds.includes(id)))],
  };
  return commit();
};

export const savePageEditorCanvas = (
  page: EditableLayoutPage,
  order: string[],
  hidden: string[],
  blocks: PageBuilderBlock[],
): boolean => {
  data.pageEditor.blocks[page] = normalizePageBuilderBlocks(blocks);
  const validIds = [
    ...PAGE_EDITOR_SECTIONS[page].map(({ id }) => id),
    ...data.pageEditor.blocks[page].map(({ id }) => id),
  ];
  const normalizedOrder = [...new Set(order.filter((id) => validIds.includes(id)))];
  data.pageEditor.layouts[page] = {
    order: [...normalizedOrder, ...validIds.filter((id) => !normalizedOrder.includes(id))],
    hidden: [...new Set(hidden.filter((id) => validIds.includes(id)))],
  };
  return commit();
};

export const savePageBuilderData = (page: EditableLayoutPage, pageData: PageBuilderData): boolean => {
  data.pageEditor.puck[page] = normalizePageBuilderData(pageData, [], page, undefined, true);
  return commit();
};

export const saveVisualPageElement = (
  page: EditableLayoutPage,
  element: VisualPageElement,
): boolean => {
  const normalized = normalizeVisualPageElements([element])[0];
  if (!normalized) return false;
  const current = data.pageEditor.visualElements[page];
  return saveVisualPageElements(page, current.some(({ id }) => id === normalized.id)
    ? current.map((item) => item.id === normalized.id ? normalized : item)
    : [...current, normalized]);
};

export const saveVisualPageElements = (
  page: EditableLayoutPage,
  elements: VisualPageElement[],
): boolean => {
  data.pageEditor.visualElements[page] = normalizeVisualPageElements(elements);
  return commit();
};

export const saveEditableFilterOptions = (
  key: EditableFilterKey,
  available: string[],
  selected: string[],
): boolean => {
  const availableSet = new Set(available);
  const selectedSet = new Set(selected);
  data.pageEditor.filterOptions[key] = {
    added: [...new Set(selected.filter((value) => !availableSet.has(value)))],
    hidden: [...new Set(available.filter((value) => !selectedSet.has(value)))],
  };
  return commit();
};

/* ---------- Políticas de desconto (API Relacional) ---------- */

let remotePolicies: DiscountPolicy[] = [];
let remoteTags: ProductTag[] = [];
let promotionsLoading = false;
let promotionsError = false;

const hydratePromotionsFromApi = async (): Promise<void> => {
  if (promotionsLoading) return;
  promotionsLoading = true;
  notifyStoreChanged();
  try {
    const response = await fetch('/api/store/promotions');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const result = await response.json() as { tags?: unknown[]; policies?: unknown[] };

    if (Array.isArray(result.tags)) {
      remoteTags = result.tags.filter((t): t is ProductTag =>
        typeof t === 'object' && t !== null &&
        typeof (t as ProductTag).id === 'string' &&
        typeof (t as ProductTag).name === 'string',
      ).map((t) => {
        const raw = t as unknown as Record<string, unknown>;
        return {
          ...t,
          assignedProductIds: Array.isArray(raw.assignedProductIds) ? (raw.assignedProductIds as unknown[]).filter((id): id is string => typeof id === 'string') : [],
          rules: Array.isArray(raw.rules) ? (raw.rules as { attribute: string; value: string }[]) : [],
        };
      });
    }

    if (Array.isArray(result.policies)) {
      remotePolicies = result.policies.filter((p): p is DiscountPolicy =>
        typeof p === 'object' && p !== null &&
        typeof (p as DiscountPolicy).id === 'string' &&
        typeof (p as DiscountPolicy).trigger === 'string',
      ).map((p) => ({
        ...p,
        productIds: Array.isArray(p.productIds) ? p.productIds.filter((id): id is string => typeof id === 'string') : [],
        channels: Array.isArray(p.channels) ? p.channels.filter((c): c is 'email' | 'whatsapp' => c === 'email' || c === 'whatsapp') : [],
        progressionSteps: Array.isArray(p.progressionSteps) ? p.progressionSteps : [],
      }));
    }

    promotionsError = false;
  } catch (err) {
    console.error('[siteStore] Falha ao carregar promoções:', err);
    promotionsError = true;
  } finally {
    promotionsLoading = false;
    notifyStoreChanged();
  }
};

void hydratePromotionsFromApi();

export const getDiscountPolicies = (): DiscountPolicy[] => remotePolicies.length > 0 ? remotePolicies : data.discountPolicies;

export const saveDiscountPolicy = async (policy: DiscountPolicy): Promise<boolean> => {
  try {
    const isUpdate = Boolean(policy.id);
    const url = isUpdate ? `/api/admin/discount-policies/${policy.id}` : '/api/admin/discount-policies';
    const method = isUpdate ? 'PUT' : 'POST';
    const response = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(policy),
    });
    if (!response.ok) return false;
    await hydratePromotionsFromApi();
    return true;
  } catch {
    return false;
  }
};

export const deleteDiscountPolicy = async (id: string): Promise<boolean> => {
  try {
    const response = await fetch(`/api/admin/discount-policies/${id}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    if (!response.ok) return false;
    await hydratePromotionsFromApi();
    return true;
  } catch {
    return false;
  }
};

export interface CustomerStatus {
  hasOrders: boolean;
  orderCount: number;
  isFirstPurchase: boolean;
  isReturningCustomer: boolean;
  firstOrderAt: string | null;
  lastOrderAt: string | null;
}

let cachedCustomerStatus: CustomerStatus | null = null;

export const getCustomerStatus = async (): Promise<CustomerStatus | null> => {
  if (cachedCustomerStatus) return cachedCustomerStatus;
  try {
    const response = await fetch('/api/customer/status', { credentials: 'same-origin' });
    if (!response.ok) return null;
    const data = (await response.json()) as CustomerStatus;
    cachedCustomerStatus = data;
    return data;
  } catch {
    return null;
  }
};

export const invalidateCustomerStatus = () => {
  cachedCustomerStatus = null;
};

/* ---------- Tags (API Relacional) ---------- */

export interface ProductTagRule {
  attribute: 'brand' | 'category' | 'subcategory' | 'material' | 'shape';
  value: string;
}

export interface ProductTagWithRules extends ProductTag {
  rules?: ProductTagRule[];
}

export const getProductTags = (): ProductTagWithRules[] => remoteTags.length > 0 ? remoteTags as ProductTagWithRules[] : data.tags;

const TAG_CONNECTION_ERROR = 'Verifique sua conexão ou tente novamente.';

/* Motivo da recusa enviado pelo servidor (sessão vencida, sem permissão, nome repetido...) */
const tagErrorFrom = async (response: Response): Promise<string> => {
  const result = await response.json().catch(() => null) as { error?: string } | null;
  return result?.error || TAG_CONNECTION_ERROR;
};

/* Devolve null quando salvou; senão, o motivo para mostrar na tela */
export const createProductTag = async (tag: ProductTag & { rules?: ProductTagRule[] }): Promise<string | null> => {
  try {
    const response = await fetch('/api/admin/tags', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tag),
    });
    if (!response.ok) return await tagErrorFrom(response);
    await hydratePromotionsFromApi();
    return null;
  } catch {
    return TAG_CONNECTION_ERROR;
  }
};

export const assignProductsToTag = async (tagId: string, productIds: string[]): Promise<boolean> => {
  const tag = getProductTags().find((t) => t.id === tagId);
  if (!tag) return false;
  try {
    const response = await fetch(`/api/admin/tags/${tagId}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: tag.name,
        color: tag.color,
        assignedProductIds: productIds,
        rules: (tag as ProductTagWithRules).rules ?? [],
      }),
    });
    if (!response.ok) return false;
    await hydratePromotionsFromApi();
    return true;
  } catch {
    return false;
  }
};

/* Põe ou tira tags de vários produtos de uma vez. Devolve null quando salvou; senão, o motivo */
export const changeTagsOfProducts = async (action: 'add' | 'remove', tagIds: string[], productIds: string[]): Promise<string | null> => {
  try {
    const response = await fetch('/api/admin/tags/products', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, tagIds, productIds }),
    });
    if (!response.ok) return await tagErrorFrom(response);
    await hydratePromotionsFromApi();
    return null;
  } catch {
    return TAG_CONNECTION_ERROR;
  }
};

/* Tags marcadas no cadastro do produto: grava só as que mudaram */
export const saveTagsOfProduct = async (productId: string, tagIds: string[]): Promise<boolean> => {
  const current = getProductTags().filter((tag) => tag.assignedProductIds?.includes(productId)).map((tag) => tag.id);
  const added = tagIds.filter((id) => !current.includes(id));
  const removed = current.filter((id) => !tagIds.includes(id));
  const failures = [
    added.length ? await changeTagsOfProducts('add', added, [productId]) : null,
    removed.length ? await changeTagsOfProducts('remove', removed, [productId]) : null,
  ];
  return failures.every((failure) => failure === null);
};

export const updateProductTag = async (tag: ProductTag & { rules?: ProductTagRule[] }): Promise<string | null> => {
  try {
    const response = await fetch(`/api/admin/tags/${tag.id}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: tag.name,
        color: tag.color,
        assignedProductIds: tag.assignedProductIds ?? [],
        rules: tag.rules ?? [],
      }),
    });
    if (!response.ok) return await tagErrorFrom(response);
    await hydratePromotionsFromApi();
    return null;
  } catch {
    return TAG_CONNECTION_ERROR;
  }
};

export const deleteProductTag = async (id: string): Promise<boolean> => {
  try {
    const response = await fetch(`/api/admin/tags/${id}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    if (!response.ok) return false;
    await hydratePromotionsFromApi();
    return true;
  } catch {
    return false;
  }
};

export const usePromotionsData = () => {
  useSiteData();
  return { tags: getProductTags(), policies: getDiscountPolicies(), loading: promotionsLoading, error: promotionsError };
};

/* ---------- Produtos ---------- */

export const isCustomProduct = (id: string) => data.custom.some((p) => p.id === id);

const syncProductTags = (productId: string, tagIds: string[]) => {
  const selected = new Set(tagIds);
  data.tags = data.tags.map((tag) => {
    const assignedProductIds = tag.assignedProductIds ?? [];
    const hasProduct = assignedProductIds.includes(productId);
    const shouldHaveProduct = selected.has(tag.id);
    if (hasProduct === shouldHaveProduct) return tag;
    return {
      ...tag,
      assignedProductIds: shouldHaveProduct
        ? [...assignedProductIds, productId]
        : assignedProductIds.filter((id) => id !== productId),
    };
  });
};

/* Guarda quando o produto passou a ficar ativo: a sugestão da sacola usa o ativado mais recente */
const stampActivation = (previous: EyewearProduct | undefined, next: EyewearProduct): EyewearProduct =>
  next.active === true && previous?.active !== true ? { ...next, activatedAt: new Date().toISOString() } : next;

export const saveProduct = (input: EyewearProduct, tagIds?: string[]): boolean => {
  const product = stampActivation(mergedCatalog().find((p) => p.id === input.id), input);
  if (isCustomProduct(product.id)) {
    data.custom = data.custom.map((p) => (p.id === product.id ? product : p));
  } else {
    data.overrides[product.id] = product;
  }
  if (tagIds) syncProductTags(product.id, tagIds);
  // Só uma variação principal por grupo: as outras do mesmo modelo deixam de ser principal
  const group = product.variantPrimary ? variantKeyOf(product) : null;
  if (group) {
    mergedCatalog().forEach((other) => {
      if (other.id === product.id || !other.variantPrimary || variantKeyOf(other) !== group) return;
      const next = { ...clone(other), variantPrimary: false };
      if (isCustomProduct(other.id)) data.custom = data.custom.map((p) => (p.id === other.id ? next : p));
      else data.overrides[other.id] = next;
    });
  }
  return commit();
};

export const createProduct = (input: EyewearProduct, tagIds?: string[]): boolean => {
  const product = stampActivation(undefined, input);
  data.custom = [...data.custom, product];
  if (tagIds) syncProductTags(product.id, tagIds);
  return commit();
};

export const deleteProduct = (id: string): boolean => {
  if (isCustomProduct(id)) {
    data.custom = data.custom.filter((p) => p.id !== id);
  } else {
    data.removed = [...new Set([...data.removed, id])];
    delete data.overrides[id];
  }
  return commit();
};

export const restoreProduct = (id: string): boolean => {
  delete data.overrides[id];
  data.removed = data.removed.filter((r) => r !== id);
  return commit();
};

export const getRemovedProducts = (): EyewearProduct[] =>
  (catalogCache ?? []).filter((p) => data.removed.includes(p.id));

export const applyBulkDiscount = (ids: string[], percent: number): boolean => {
  ids.forEach((id) => {
    const current = (catalogCache ?? []).find((p) => p.id === id);
    if (!current) return;
    const base = current.originalPrice && current.originalPrice > current.price ? current.originalPrice : current.price;
    const next: EyewearProduct = {
      ...clone(current),
      originalPrice: base,
      price: Math.round(base * (1 - percent / 100) * 100) / 100,
    };
    if (isCustomProduct(id)) {
      data.custom = data.custom.map((p) => (p.id === id ? next : p));
    } else {
      data.overrides[id] = next;
    }
  });
  return commit();
};

export const setProductsActive = (ids: string[], active: boolean): boolean => {
  const byId = new Map(mergedCatalog().map((p) => [p.id, p]));
  ids.forEach((id) => {
    const current = byId.get(id);
    if (!current || (current.active === true) === active) return;
    const next = stampActivation(current, { ...clone(current), active });
    if (isCustomProduct(id)) {
      data.custom = data.custom.map((p) => (p.id === id ? next : p));
    } else {
      data.overrides[id] = next;
    }
  });
  return commit();
};

/* Edição em massa: aplica a mesma alteração em vários produtos e salva tudo de uma vez */
export const updateProducts = (ids: string[], change: (product: EyewearProduct) => EyewearProduct): boolean => {
  const byId = new Map(mergedCatalog().map((p) => [p.id, p]));
  ids.forEach((id) => {
    const current = byId.get(id);
    if (!current) return;
    const next = stampActivation(current, change(clone(current)));
    if (isCustomProduct(id)) {
      data.custom = data.custom.map((p) => (p.id === id ? next : p));
    } else {
      data.overrides[id] = next;
    }
  });
  return commit();
};

export const clearBulkDiscount = (ids: string[]): boolean => {
  ids.forEach((id) => {
    const current = (catalogCache ?? []).find((p) => p.id === id);
    if (!current || !current.originalPrice || current.originalPrice <= current.price) return;
    const next: EyewearProduct = { ...clone(current), price: current.originalPrice };
    delete next.originalPrice;
    if (isCustomProduct(id)) {
      data.custom = data.custom.map((p) => (p.id === id ? next : p));
    } else {
      data.overrides[id] = next;
    }
  });
  return commit();
};

/* ---------- Cupons ---------- */

/* Confere o cupom no servidor: os códigos não ficam expostos no navegador */
export const validateCoupon = async (
  code: string,
  subtotal: number,
  paymentMethod?: string,
  /** Produtos da sacola: o desconto da indicação muda por produto */
  items?: Pick<OrderItem, 'id' | 'price' | 'quantity'>[],
): Promise<{ code: string; desc: string; discount: number }> => {
  const response = await fetch('/api/store/coupons/validate', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code,
      subtotal,
      paymentMethod,
      items: items?.map((item) => ({ productId: item.id, price: item.price, quantity: item.quantity })),
    }),
  });
  const result = await response.json().catch(() => ({})) as { code?: string; desc?: string; discount?: number; error?: string };
  if (!response.ok) throw new Error(result.error || 'Não foi possível validar o cupom.');
  return { code: result.code ?? code, desc: result.desc ?? '', discount: Number(result.discount) || 0 };
};

export const saveCoupon = (code: string, coupon: Coupon, previousCode?: string): boolean => {
  const next = { ...clone(data.coupons ?? ORIGINAL_COUPONS) };
  if (previousCode && previousCode !== code) delete next[previousCode];
  next[code.trim().toUpperCase()] = coupon;
  data.coupons = next;
  return commit();
};

export const deleteCoupon = (code: string): boolean => {
  const next = { ...clone(data.coupons ?? ORIGINAL_COUPONS) };
  delete next[code];
  data.coupons = next;
  return commit();
};

/* ---------- Banners ---------- */

export const saveAnnouncements = (theme: HeroTheme, items: string[]): boolean => {
  data.config.announcements = { ...data.config.announcements, [theme]: items };
  return commit();
};

export const saveHero = (theme: HeroTheme, texts: Partial<HeroTexts>): boolean => {
  data.config.hero = { ...data.config.hero, [theme]: texts };
  return commit();
};

export const saveThemeBanner = (
  theme: HeroTheme,
  texts: Partial<HeroTexts>,
  announcements: string[],
  images: BannerImages,
): boolean => {
  data.config.hero = { ...data.config.hero, [theme]: clone(texts) };
  data.config.announcements = { ...data.config.announcements, [theme]: clone(announcements) };
  data.config.images = { ...data.config.images, [theme]: clone(images) };
  return commit();
};

export const saveBannerImages = (theme: HeroTheme, images: BannerImages): boolean => {
  data.config.images = { ...data.config.images, [theme]: images };
  return commit();
};

export const saveCustomBanner = (banner: CustomBanner): boolean => {
  const exists = data.config.customBanners.some((item) => item.id === banner.id);
  data.config.customBanners = exists
    ? data.config.customBanners.map((item) => (item.id === banner.id ? clone(banner) : item))
    : [...data.config.customBanners, clone(banner)];
  return commit();
};

export const deleteCustomBanner = (id: string): boolean => {
  data.config.customBanners = data.config.customBanners.filter((banner) => banner.id !== id);
  if (data.config.activeBannerId === id) data.config.activeBannerId = null;
  return commit();
};

export const setActiveBanner = (id: string | null): boolean => {
  data.config.activeBannerId = id;
  return commit();
};

/* ---------- Backup ---------- */

export const exportData = () => JSON.stringify(data, null, 2);

export const importData = (json: string): boolean => {
  try {
    const parsed = JSON.parse(json);
    if (typeof parsed !== 'object' || parsed === null) return false;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    data = load();
    return commit();
  } catch {
    return false;
  }
};

export const resetAll = () => {
  data = emptyData();
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* sem ação */
  }
  commit();
};

/* ---------- Acesso ao painel ---------- */

let currentAdmin: AdminUser | null = null;

export const getAdminUser = () => currentAdmin;

/* Permissões podem mudar com o painel aberto: relê só o usuário, sem mexer nos dados do catálogo em edição */
export const refreshAdminUser = async (): Promise<AdminUser | null> => {
  const response = await fetch('/api/admin/session', { credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) throw new Error('Não foi possível verificar a sessão administrativa.');
  const result = await response.json() as { authenticated: boolean; user?: AdminUser };
  remoteAdminAuthenticated = result.authenticated;
  currentAdmin = result.authenticated ? result.user ?? null : null;
  return currentAdmin;
};

export const setAdminUserName = (name: string) => {
  if (currentAdmin) currentAdmin = { ...currentAdmin, name };
};

export const checkAdminSession = async (): Promise<boolean> => {
  const response = await fetch('/api/admin/session', { credentials: 'same-origin' });
  if (!response.ok) throw new Error('Não foi possível verificar a sessão administrativa.');
  const result = await response.json() as { authenticated: boolean; user?: AdminUser };
  remoteAdminAuthenticated = result.authenticated;
  currentAdmin = result.authenticated ? result.user ?? null : null;
  if (!result.authenticated) {
    remoteStoreRevision = null;
    remoteBaseData = null;
  }
  if (canLoadFullCatalog()) {
    loadFullCatalogForAdmin();
    await loadAdminStoreState();
  }
  return remoteAdminAuthenticated;
};

export const adminLogin = async (email: string, password: string): Promise<boolean> => {
  const response = await fetch('/api/admin/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (response.status === 401) return false;
  if (!response.ok) throw new Error('Não foi possível entrar no painel administrativo.');
  const result = await response.json() as { user?: AdminUser };
  remoteAdminAuthenticated = true;
  remoteStoreRevision = null;
  remoteBaseData = null;
  currentAdmin = result.user ?? null;
  /* Primeiro acesso: os dados do painel só carregam depois da senha nova */
  if (currentAdmin?.mustChangePassword) return true;
  try {
    await loadAdminStoreState();
    loadFullCatalogForAdmin();
    return true;
  } catch (error) {
    remoteAdminAuthenticated = false;
    remoteStoreRevision = null;
    remoteBaseData = null;
    currentAdmin = null;
    await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' });
    throw error;
  }
};

export const adminLogout = async () => {
  remoteAdminAuthenticated = false;
  remoteStoreRevision = null;
  remoteBaseData = null;
  currentAdmin = null;
  const response = await fetch('/api/admin/logout', {
    method: 'POST',
    credentials: 'same-origin',
  });
  if (!response.ok) throw new Error('Não foi possível encerrar a sessão administrativa.');
};

export const changeAdminPassword = async (currentPassword: string, next: string) => {
  const response = await fetch('/api/admin/password', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword: next }),
  });
  const result = await response.json().catch(() => ({})) as { error?: string; user?: AdminUser };
  if (!response.ok) throw new Error(result.error || 'Não foi possível alterar a senha.');
  const wasPending = currentAdmin?.mustChangePassword === true;
  if (result.user) currentAdmin = result.user;
  if (wasPending) {
    await loadAdminStoreState();
    loadFullCatalogForAdmin();
  }
};

/* ---------- Imagens ---------- */

/* Reduz a foto antes do envio ao armazenamento persistente do servidor */
export const fileToDataUrl = (file: File, maxSize = 1000): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas indisponível'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });

export const uploadProductImage = async (dataUrl: string): Promise<string> => {
  const response = await fetch('/api/admin/product-images', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataUrl }),
  });
  const result = await response.json().catch(() => ({})) as { error?: string; url?: string };
  if (!response.ok || !result.url) {
    throw new Error(result.error || 'Não foi possível enviar a imagem ao servidor.');
  }
  return result.url;
};

/* ---------- Catálogo via API de Integração ---------- */

/* A loja baixa só os produtos ativos (bem mais leve); o painel (/admin) baixa o catálogo inteiro do VM7 */
let catalogScope: 'active' | 'all' | null = null;
let fullCatalogRequested = false;
const defaultCatalogScope = (): 'active' | 'all' =>
  typeof window !== 'undefined' && window.location.pathname.startsWith('/admin') ? 'all' : 'active';

const canLoadFullCatalog = () => remoteAdminAuthenticated && !currentAdmin?.mustChangePassword;

const hydrateCatalogFromApi = async (scope: 'active' | 'all' = catalogScope === 'all' ? 'all' : defaultCatalogScope()): Promise<void> => {
  // O catálogo completo tem preço de custo e só é entregue a quem entrou no painel (loadFullCatalogForAdmin)
  if (scope === 'all' && !canLoadFullCatalog()) {
    if (defaultCatalogScope() === 'all') return;
    scope = 'active';
  }
  if (catalogLoading) return;
  catalogLoading = true;
  notifyStoreChanged();
  try {
    const products = await fetchProducts(scope);
    if (products.length > 0) {
      catalogScope = scope;
      catalogCache = products;
      catalogError = false;
      // Produtos da API são exibidos integralmente; overrides/custom só aplicam se coincidirem com SKU real
      const apiIds = new Set(products.map((p) => p.id));
      const merged = [
        ...products.map(withOverride),
        ...data.custom.filter((c) => !apiIds.has(c.id)),
      ];
      CATALOG_PRODUCTS.splice(0, CATALOG_PRODUCTS.length, ...clone(merged));
    } else {
      // API retornou vazio; não usar mock — catálogo fica vazio até haver dados reais
      console.warn('[siteStore] fetchProducts retornou lista vazia; nenhum produto será exibido.');
      if (!catalogCache) {
        catalogCache = [];
        CATALOG_PRODUCTS.splice(0, CATALOG_PRODUCTS.length);
      }
    }
  } catch (err) {
    console.error('[siteStore] Erro na hidratação do catálogo:', err);
    catalogError = true;
    if (!catalogCache) {
      catalogCache = [];
      CATALOG_PRODUCTS.splice(0, CATALOG_PRODUCTS.length);
    }
  } finally {
    catalogLoading = false;
    notifyStoreChanged();
  }
};

/* Depois de entrar no painel: baixa o catálogo completo, se ainda não estiver carregado */
const loadFullCatalogForAdmin = () => {
  if (catalogScope === 'all') return;
  fullCatalogRequested = false;
  void hydrateCatalogFromApi('all');
};

void hydrateCatalogFromApi();

/* Produto só aparece na loja quando foi ativado explicitamente no painel */
export const isProductActive = (product: EyewearProduct): boolean => product.active === true;

/* Catálogo da API com as edições do painel aplicadas */
const mergedCatalog = (): EyewearProduct[] => {
  const products = catalogCache ?? [];
  const apiIds = new Set(products.map((p) => p.id));
  return [
    ...products.filter((p) => !data.removed.includes(p.id)).map(withOverride),
    ...data.custom.filter((c) => !apiIds.has(c.id)),
  ];
};

export const useCatalogProducts = (
  options: { includeInactive?: boolean } = {},
): { products: EyewearProduct[]; loading: boolean; error: boolean } => {
  useSiteData();
  const includeInactive = options.includeInactive === true;
  // Na loja o preço das ofertas relâmpago já vem aplicado; o painel (includeInactive) vê sempre o preço cadastrado
  const visibleProducts = () => (includeInactive ? mergedCatalog() : applyFlashOffers(mergedCatalog().filter(isProductActive)));
  // Em função: monta o catálogo só na primeira vez, e não a cada atualização da tela
  const [state, setState] = useState<{ products: EyewearProduct[]; loading: boolean; error: boolean }>(() => ({
    products: visibleProducts(),
    loading: catalogLoading || catalogCache === null,
    error: catalogError,
  }));

  useEffect(() => {
    const syncState = () => {
      // Uma tentativa só (se falhar, não fica repetindo a cada atualização da loja)
      if (includeInactive && catalogScope === 'active' && !catalogLoading && !fullCatalogRequested) {
        fullCatalogRequested = true;
        void hydrateCatalogFromApi('all');
      }
      setState({
        products: visibleProducts(),
        // Até a primeira resposta do catálogo conta como carregando (mostra esqueletos, não "nenhum produto")
        loading: catalogLoading || catalogCache === null,
        error: catalogError,
      });
    };

    syncState();

    if (!catalogCache && !catalogLoading) {
      void hydrateCatalogFromApi(includeInactive ? 'all' : undefined).then(syncState);
    } else if (includeInactive && catalogScope === 'active' && !catalogLoading && !fullCatalogRequested) {
      // Veio da loja para o painel: troca o catálogo leve pelo completo
      fullCatalogRequested = true;
      void hydrateCatalogFromApi('all').then(syncState);
    }

    // Retry automático com backoff quando catálogo está vazio e não está carregando
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryAttempt = 0;
    const MAX_RETRIES = 3;
    const BACKOFF_MS = [5000, 15000, 30000];

    const checkAndRetry = () => {
      if ((!catalogCache || catalogCache.length === 0) && !catalogLoading && retryAttempt < MAX_RETRIES) {
        retryTimer = setTimeout(() => {
          retryAttempt++;
          void hydrateCatalogFromApi().then(syncState);
        }, BACKOFF_MS[retryAttempt] ?? BACKOFF_MS[BACKOFF_MS.length - 1]);
      }
    };

    const retryInterval = setInterval(checkAndRetry, 5000);

    listeners.add(syncState);
    const unsubscribeOffers = includeInactive ? () => {} : subscribeOffers(syncState);
    return () => {
      listeners.delete(syncState);
      unsubscribeOffers();
      clearInterval(retryInterval);
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, []);

  return state;
};
