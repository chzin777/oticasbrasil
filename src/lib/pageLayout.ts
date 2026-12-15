import type { Data } from '@puckeditor/core';
import type { EditableLayoutPage } from './siteStore';

/* Posição das seções da loja, separada do editor de páginas (pageBuilder), que é pesado e só carrega quando há blocos livres */
export type PageBuilderData = Data;

export interface NativeSectionDefinition {
  type: string;
  page: EditableLayoutPage;
  sectionId: string;
  label: string;
  description: string;
  accent: string;
}

export const NATIVE_SECTIONS: NativeSectionDefinition[] = [
  { type: 'HomeHero', page: 'home', sectionId: 'hero', label: 'Banner principal', description: 'Banner de destaque do topo. O conteúdo vem da aba Banners.', accent: '#4156b8' },
  { type: 'HomeFeatured', page: 'home', sectionId: 'featured', label: 'Os mais desejados', description: 'Vitrine com os produtos em destaque da loja.', accent: '#0f766e' },
  { type: 'HomeExclusive', page: 'home', sectionId: 'exclusive', label: 'Linha exclusiva', description: 'Seção com a linha exclusiva de produtos.', accent: '#9333ea' },
  { type: 'HomeBenefits', page: 'home', sectionId: 'benefits', label: 'Benefícios da loja', description: 'Faixa azul com os diferenciais da Óticas Brasil.', accent: '#061748' },
  { type: 'HomeCollection', page: 'home', sectionId: 'collection', label: 'Explore a coleção', description: 'Atalhos para as categorias do catálogo.', accent: '#be123c' },
  { type: 'HomeNewsletter', page: 'home', sectionId: 'newsletter', label: 'Newsletter', description: 'Formulário de cadastro de e-mail.', accent: '#b45309' },
  { type: 'ProductDescription', page: 'product', sectionId: 'description', label: 'Sobre o produto', description: 'Texto de descrição do produto.', accent: '#4156b8' },
  { type: 'ProductSpecifications', page: 'product', sectionId: 'specifications', label: 'Ficha técnica', description: 'Grade com as especificações do produto.', accent: '#0f766e' },
  { type: 'ProductSimilar', page: 'product', sectionId: 'similar', label: 'Produtos similares', description: 'Carrossel de produtos da mesma marca.', accent: '#9333ea' },
];

export const nativeSectionTypes = (page: EditableLayoutPage): string[] =>
  NATIVE_SECTIONS.filter((section) => section.page === page).map(({ type }) => type);

export const nativeSectionId = (type: string): string | undefined =>
  NATIVE_SECTIONS.find((section) => section.type === type)?.sectionId;

// Posição (1, 2, 3...) de cada seção nativa no canvas; seção ausente = oculta.
export const getNativeSectionLayout = (data: Data, page: EditableLayoutPage) => {
  const order: Record<string, number> = {};
  data.content.forEach((item, index) => {
    const sectionId = nativeSectionId(item.type);
    if (sectionId && NATIVE_SECTIONS.some((section) => section.type === item.type && section.page === page) && !(sectionId in order)) {
      order[sectionId] = index + 1;
    }
  });
  return {
    order,
    isHidden: (sectionId: string) => !(sectionId in order),
  };
};

/* A página tem blocos criados no editor, além das seções da loja? */
export const hasFreeBlocks = (data: Data): boolean => data.content.some((item) => !nativeSectionId(item.type));

export const hasNativeSectionLayout = (data: PageBuilderData): boolean =>
  (data.root as { props?: { nativeSections?: boolean } } | undefined)?.props?.nativeSections === true;

export const emptyPageBuilderData = (): PageBuilderData => ({
  root: { props: {} },
  content: [],
});
