export type PaymentMethod = 'pix' | 'card' | 'boleto';

export type DeliveryMethod = 'sedex' | 'boutique';

export type AppPage = 'home' | 'product' | 'checkout' | 'frames' | 'sunglasses' | 'lenses' | 'wishlist' | 'allProducts' | 'about' | 'profile' | 'orders' | 'taxas' | 'privacy' | 'returnsPolicy' | 'compare' | 'raybanMeta' | 'quiz' | 'referral';

export interface CustomerData {
  name: string;
  cpf: string;
  email: string;
  phone: string;
}

export interface AddressData {
  cep: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
}

export interface OrderItem {
  id: string;
  name: string;
  subtitle: string;
  color: string;
  size: string;
  lensType: string;
  price: number;
  image: string;
  quantity: number;
}

export interface ProductStoreStock {
  /** Código da loja no ERP (ex.: "34") */
  store: string;
  /** Nome da unidade empresarial no ERP */
  storeName: string;
  stock: number;
  /** Só em loja inativa (painel): peças paradas nela, que não contam em `stock` */
  inactiveStock?: number;
}

export interface ProductColorOption {
  name: string;
  hex: string;
}

export interface EyewearProduct {
  id: string;
  sku?: string;
  /** Referência do fabricante (ex.: "RB4578") */
  reference?: string;
  /** Nome que o cliente vê na loja */
  name: string;
  /** Nome usado só no painel; nunca vai para a loja. Vazio = nome do VM7 */
  internalName?: string;
  /** Nome do produto no VM7, sempre atualizado pelo catálogo do ERP */
  erpName?: string;
  category: 'armacoes' | 'oculos-de-sol' | 'lentes-de-grau' | 'rayban-meta';
  subcategory?: string;
  brand: string;
  price: number;
  cost?: number;
  stock?: number;
  /** Estoque disponível em cada loja (vindo do ERP). `stock` é a soma de todas. */
  stockByStore?: ProductStoreStock[];
  originalPrice?: number;
  /** "Preço Oferta" do VM7: só informativo no painel; a loja nunca usa (o preço é sempre o "Preço" do VM7) */
  erpOfferPrice?: number;
  rating: number;
  reviewCount: number;
  image: string;
  gallery: string[];
  /** Foto exibida no card ao passar o mouse (ex.: produto no rosto) */
  hoverImage?: string;
  /** Link do YouTube (vídeo ou Shorts) mostrado em "Sobre o Produto" */
  videoUrl?: string;
  colorName: string;
  colorHex: string;
  availableColors: ProductColorOption[];
  material: string;
  shape: string;
  calibre: string;
  availableCalibres: string[];
  description: string;
  fullStory?: string;
  seoTitle?: string;
  seoDescription?: string;
  specs: {
    lensWidth: string;
    bridgeWidth: string;
    templeLength: string;
    weight: string;
    hingeType: string;
    origin: string;
    /** Garantia informada no cadastro do produto (ex.: "1 ano"); vazio não aparece na loja */
    warranty?: string;
  };
  badge?: string;
  active?: boolean;
  /** Quando o produto foi ativado no painel (ISO); usado para sugerir o ativado mais recente */
  activatedAt?: string;
  /** Grupo de variações no site (vários códigos do VM7 viram um produto com opções).
      Vazio = grupo automático pelo modelo do nome; 'none' = produto sem variações. */
  variantGroup?: string;
  /** Modelo do fabricante (referência do VM7 sem cor nem tamanho), enviado pela loja para não repetir o mesmo óculos na home */
  modelKey?: string;
  /** Nome da cor na escolha de variação (ex.: "Preto"); vazio = código da cor do VM7 */
  variantLabel?: string;
  /** Cor do círculo na escolha de variação (#rrggbb); vazio = deduzida do nome da cor */
  variantColorHex?: string;
  /** Tamanho na escolha de variação (ex.: "53"); vazio = lido do nome do VM7 */
  variantSize?: string;
  /** Variação mostrada nas vitrines no lugar das outras do grupo */
  variantPrimary?: boolean;
  /** Oferta relâmpago valendo agora (preenchida só na loja; o preço já vem com o desconto) */
  flashOffer?: { id: string; name: string; endsAt: string; remaining: number | null; units?: number; basePrice: number };
  /** Só na loja: estoque atual do ERP entre 1 e 3 (selo "Últimas unidades"; calculado pelo servidor, não salvo) */
  lowStock?: boolean;
  /** Só na loja: posição do modelo nas vendas das lojas físicas nos últimos 90 dias (1 = mais vendido) */
  salesRank?: number;
  /** Só nas vitrines: quantas opções o grupo tem (calculado, não salvo) */
  variantCount?: number;
  /** Só nas vitrines: cores disponíveis (com estoque) do modelo, para os círculos do card (calculado, não salvo) */
  variantSwatches?: { name: string; hex: string; image: string }[];
}

export interface OpticalStore {
  id: string;
  name: string;
  address: string;
  neighborhood: string;
  city: string;
  hours: string;
  phone: string;
  hasLab: boolean;
}
