import { CustomerData, AddressData, OrderItem, EyewearProduct, OpticalStore } from '../types';

export const INITIAL_CUSTOMER: CustomerData = {
  name: 'Beatriz Mendonça Silveira',
  cpf: '384.920.118-04',
  email: 'beatriz.silveira@email.com',
  phone: '(11) 98214-7730'
};

export const INITIAL_ADDRESS: AddressData = {
  cep: '01414-001',
  street: 'Rua Bela Cintra',
  number: '1928',
  complement: 'Apto 42',
  neighborhood: 'Consolação',
  city: 'São Paulo',
  state: 'SP'
};

export const INITIAL_ORDER_ITEM: OrderItem = {
  id: 'aura-titanium-round',
  name: 'Aura Titanium Round',
  subtitle: 'Preto Fosco • Calibre M (50mm)',
  color: 'Preto Fosco',
  size: 'Calibre M (50mm)',
  lensType: 'Lentes HD Antirreflexo + Blue Light',
  price: 890.00,
  image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuCK6Q9sp0EkuT2BBPBwpS1ymxpYnoVyeirTvgYVtAZVTgg50f0izUbTEX5GaSeT56C2i7RJeE_Pknp6CPrzFUrW8ytgTkwgHLRKGCISjUNiSGL9uPi3YSUNdQXyoC20woa862zUi72Qjd4rcHOylYIO4qyS5UTl6jWzcbH6aWgoigPCN3gqn8n-QerbopG-vygRNmRgf_Z-05zarrI8I1Q0SwaPVvSDhxy_q_vo-AX5t5FAfqUWh2FwNw',
  quantity: 1
};

export const CATALOG_PRODUCTS: EyewearProduct[] = [
  {
    id: 'aura-titanium-round',
    name: 'Aura Titanium Round',
    category: 'armacoes',
    brand: 'Óticas Brasil Atelier',
    price: 890.00,
    originalPrice: 1090.00,
    rating: 4.9,
    reviewCount: 142,
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuCK6Q9sp0EkuT2BBPBwpS1ymxpYnoVyeirTvgYVtAZVTgg50f0izUbTEX5GaSeT56C2i7RJeE_Pknp6CPrzFUrW8ytgTkwgHLRKGCISjUNiSGL9uPi3YSUNdQXyoC20woa862zUi72Qjd4rcHOylYIO4qyS5UTl6jWzcbH6aWgoigPCN3gqn8n-QerbopG-vygRNmRgf_Z-05zarrI8I1Q0SwaPVvSDhxy_q_vo-AX5t5FAfqUWh2FwNw',
    gallery: [
      'https://lh3.googleusercontent.com/aida-public/AB6AXuCK6Q9sp0EkuT2BBPBwpS1ymxpYnoVyeirTvgYVtAZVTgg50f0izUbTEX5GaSeT56C2i7RJeE_Pknp6CPrzFUrW8ytgTkwgHLRKGCISjUNiSGL9uPi3YSUNdQXyoC20woa862zUi72Qjd4rcHOylYIO4qyS5UTl6jWzcbH6aWgoigPCN3gqn8n-QerbopG-vygRNmRgf_Z-05zarrI8I1Q0SwaPVvSDhxy_q_vo-AX5t5FAfqUWh2FwNw',
      'https://images.unsplash.com/photo-1591076482161-42ce6da69f67?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1574258495973-f010dfbb5371?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1508214751196-bcfd4ca60f91?auto=format&fit=crop&w=900&q=80'
    ],
    colorName: 'Preto Fosco',
    colorHex: '#1e1e1e',
    availableColors: [
      { name: 'Preto Fosco', hex: '#1e1e1e' },
      { name: 'Gunmetal Escovado', hex: '#4a4e52' },
      { name: 'Ouro Champagne', hex: '#c5a059' },
      { name: 'Prata Nobre', hex: '#d4d8dd' }
    ],
    material: 'Titânio Japonês Aeroespacial Grau 5',
    shape: 'Redondo Minimalista',
    calibre: 'M (50mm)',
    availableCalibres: ['P (48mm)', 'M (50mm)', 'G (52mm)'],
    description: 'Leveza absoluta com apenas 12 gramas. Corte a laser com tolerância micrométrica e charneiras alemãs sem parafusos propensos a afrouxamento.',
    fullStory: 'Inspirado na arquitetura modernista e na pureza das linhas geométricas, o Aura Titanium Round combina o mais nobre titânio japonês com ergonomia anatômica impecável. O tratamento de superfície com microesferas de cerâmica confere um acabamento preto fosco sedoso ao toque, altamente resistente a suor, riscos e intempéries.',
    specs: {
      lensWidth: '50 mm',
      bridgeWidth: '20 mm',
      templeLength: '145 mm',
      weight: '12 g (sem lentes)',
      hingeType: 'Charneira Integrada Flex sem Parafuso',
      origin: 'Fukui, Japão / Montagem Óticas Brasil'
    },
    badge: 'Mais Vendido'
  },
  {
    id: 'milano-acetate-quad',
    name: 'Milano Acetato Geométrico',
    category: 'armacoes',
    brand: 'Óticas Brasil Atelier',
    price: 940.00,
    originalPrice: 1150.00,
    rating: 5.0,
    reviewCount: 88,
    image: 'https://images.unsplash.com/photo-1574258495973-f010dfbb5371?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1574258495973-f010dfbb5371?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1591076482161-42ce6da69f67?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=900&q=80'
    ],
    colorName: 'Tartaruga Havana',
    colorHex: '#52341b',
    availableColors: [
      { name: 'Tartaruga Havana', hex: '#52341b' },
      { name: 'Preto Ônix Puro', hex: '#111111' },
      { name: 'Cristal Âmbar', hex: '#b3783a' }
    ],
    material: 'Acetato Mazzucchelli Italiano 1849',
    shape: 'Quadrado Bold',
    calibre: 'G (53mm)',
    availableCalibres: ['M (51mm)', 'G (53mm)'],
    description: 'Bordas chanfradas esculpidas à mão na Itália com ponteiras ergonômicas e alma de metal cinzelada.',
    fullStory: 'Fabricado com chapas de acetato curadas por 12 meses na fábrica histórica da Mazzucchelli na Lombardia. Cada armação é polida à mão por 72 horas em tambores de faia alemã.',
    specs: {
      lensWidth: '53 mm',
      bridgeWidth: '19 mm',
      templeLength: '148 mm',
      weight: '26 g',
      hingeType: 'Charneira 5 Pontos de Apoio Rivetada',
      origin: 'Castiglione Olona, Itália'
    },
    badge: 'Curadoria Exclusiva'
  },
  {
    id: 'solarium-aviator-polar',
    name: 'Solarium Aviator Titanium Polar',
    category: 'oculos-de-sol',
    brand: 'Solarium Óticas Brasil',
    price: 1120.00,
    originalPrice: 1350.00,
    rating: 4.8,
    reviewCount: 65,
    image: 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1574258495973-f010dfbb5371?auto=format&fit=crop&w=900&q=80'
    ],
    colorName: 'Ouro Champagne',
    colorHex: '#d4af37',
    availableColors: [
      { name: 'Ouro Champagne', hex: '#d4af37' },
      { name: 'Grafite Polarizado', hex: '#33373b' }
    ],
    material: 'Titânio com Lentes Minerais Barberini',
    shape: 'Aviador Clássico',
    calibre: 'M (52mm)',
    availableCalibres: ['M (52mm)', 'G (55mm)'],
    description: 'Lentes polarizadas com proteção UV400 integral e antirreflexo interno azul marinho para máxima fidelidade cromática.',
    fullStory: 'O ápice da proteção solar. As lentes de cristal mineral Barberini oferecem a visão mais nítida do mundo óptico, sem aberrações esféricas e com tratamento hidrofóbico repelente de água e oleosidade.',
    specs: {
      lensWidth: '52 mm',
      bridgeWidth: '18 mm',
      templeLength: '142 mm',
      weight: '19 g',
      hingeType: 'Titanium Barrel com Amortecimento',
      origin: 'Itália / Brasil'
    },
    badge: 'Edição Limitada'
  },
  {
    id: 'veneto-cat-eye',
    name: 'Veneto Cat-Eye Acetate',
    category: 'armacoes',
    brand: 'Óticas Brasil Atelier',
    price: 880.00,
    originalPrice: 990.00,
    rating: 4.9,
    reviewCount: 94,
    image: 'https://images.unsplash.com/photo-1591076482161-42ce6da69f67?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1591076482161-42ce6da69f67?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1508214751196-bcfd4ca60f91?auto=format&fit=crop&w=900&q=80'
    ],
    colorName: 'Cristal Rosé',
    colorHex: '#e8c5be',
    availableColors: [
      { name: 'Cristal Rosé', hex: '#e8c5be' },
      { name: 'Preto Gloss', hex: '#111111' },
      { name: 'Tartaruga Blonde', hex: '#cf9e65' }
    ],
    material: 'Bio-Acetato Polido Sustentável',
    shape: 'Gatinho Moderno',
    calibre: 'P (48mm)',
    availableCalibres: ['P (48mm)', 'M (50mm)'],
    description: 'Linhas angulares delicadas que elevam o olhar com sofisticação atemporal e leveza superior.',
    fullStory: 'Desenhado para valorizar os traços faciais femininos com sutileza e personalidade cosmopolita. Ponte anatômica desenvolvida especialmente para o perfil nasal brasileiro.',
    specs: {
      lensWidth: '48 mm',
      bridgeWidth: '17 mm',
      templeLength: '140 mm',
      weight: '21 g',
      hingeType: 'Dobradiça Integrada de 3 Cilindros',
      origin: 'Itália'
    },
    badge: 'Tendência'
  },
  {
    id: 'luxe-rectangular-titanium',
    name: 'Luxe Rectangular Titanium',
    category: 'armacoes',
    brand: 'Óticas Brasil Atelier',
    price: 920.00,
    originalPrice: 1100.00,
    rating: 4.8,
    reviewCount: 76,
    image: 'https://images.unsplash.com/photo-1508214751196-bcfd4ca60f91?auto=format&fit=crop&w=900&q=80',
    gallery: ['https://images.unsplash.com/photo-1508214751196-bcfd4ca60f91?auto=format&fit=crop&w=900&q=80'],
    colorName: 'Azul Navy Fosco',
    colorHex: '#1a2744',
    availableColors: [{ name: 'Azul Navy Fosco', hex: '#1a2744' }, { name: 'Preto Matte', hex: '#1e1e1e' }],
    material: 'Titânio Japonês Beta',
    shape: 'Retangular Elegante',
    calibre: 'M (51mm)',
    availableCalibres: ['M (51mm)', 'G (54mm)'],
    description: 'Estrutura ultra-leve com hastes flexíveis e ponte anatômica ajustável.',
    fullStory: 'Design premiado que combina engenharia japonesa com estética europeia contemporânea.',
    specs: { lensWidth: '51 mm', bridgeWidth: '19 mm', templeLength: '145 mm', weight: '14 g', hingeType: 'Flex Spring', origin: 'Japão' },
    badge: 'Novo'
  },
  {
    id: 'fiorentina-hexagon',
    name: 'Fiorentina Hexagon Gold',
    category: 'armacoes',
    brand: 'Óticas Brasil Atelier',
    price: 870.00,
    originalPrice: 1050.00,
    rating: 4.9,
    reviewCount: 112,
    image: 'https://images.unsplash.com/photo-1577803645773-f96470509666?auto=format&fit=crop&w=900&q=80',
    gallery: ['https://images.unsplash.com/photo-1577803645773-f96470509666?auto=format&fit=crop&w=900&q=80'],
    colorName: 'Ouro Rosé',
    colorHex: '#b76e79',
    availableColors: [{ name: 'Ouro Rosé', hex: '#b76e79' }, { name: 'Prata', hex: '#c0c0c0' }],
    material: 'Aço Inox Cirúrgico Banhado',
    shape: 'Hexagonal Vintage',
    calibre: 'P (47mm)',
    availableCalibres: ['P (47mm)', 'M (49mm)'],
    description: 'Silhueta geométrica inspirada nos anos 70 com acabamento artesanal.',
    fullStory: 'Cada peça recebe 3 camadas de banho de ouro rosé 18k para durabilidade excepcional.',
    specs: { lensWidth: '47 mm', bridgeWidth: '20 mm', templeLength: '140 mm', weight: '18 g', hingeType: 'Standard Barrel', origin: 'Brasil' },
    badge: 'Best Seller'
  },
  {
    id: 'sport-flex-tr90',
    name: 'Sport Flex TR90',
    category: 'armacoes',
    brand: 'Óticas Brasil Sport',
    price: 590.00,
    originalPrice: 720.00,
    rating: 4.7,
    reviewCount: 203,
    image: 'https://images.unsplash.com/photo-1473496169904-658ba7c44d8a?auto=format&fit=crop&w=900&q=80',
    gallery: ['https://images.unsplash.com/photo-1473496169904-658ba7c44d8a?auto=format&fit=crop&w=900&q=80'],
    colorName: 'Preto & Vermelho',
    colorHex: '#cc0000',
    availableColors: [{ name: 'Preto & Vermelho', hex: '#cc0000' }, { name: 'Azul Royal', hex: '#0044cc' }],
    material: 'TR90 Suíço Flexível',
    shape: 'Wraparound Esportivo',
    calibre: 'G (56mm)',
    availableCalibres: ['Único (56mm)'],
    description: 'Indestrutível e ultra-flexível, ideal para uso ativo diário.',
    fullStory: 'Material termoplástico suíço que retorna à forma original mesmo após torção extrema.',
    specs: { lensWidth: '56 mm', bridgeWidth: '18 mm', templeLength: '150 mm', weight: '22 g', hingeType: 'Flex Hinge Reforçada', origin: 'Suíça / Brasil' },
    badge: 'Resistente'
  },
  {
    id: 'classic-panto-acetate',
    name: 'Classic Panto Acetate',
    category: 'armacoes',
    brand: 'Óticas Brasil Heritage',
    price: 780.00,
    originalPrice: 950.00,
    rating: 4.8,
    reviewCount: 67,
    image: 'https://images.unsplash.com/photo-1509695507497-903c140c43b0?auto=format&fit=crop&w=900&q=80',
    gallery: ['https://images.unsplash.com/photo-1509695507497-903c140c43b0?auto=format&fit=crop&w=900&q=80'],
    colorName: 'Verde Militar',
    colorHex: '#4b5320',
    availableColors: [{ name: 'Verde Militar', hex: '#4b5320' }, { name: 'Havana', hex: '#8b4513' }],
    material: 'Acetato Italiano Curado',
    shape: 'Panto Clássico',
    calibre: 'M (50mm)',
    availableCalibres: ['M (50mm)', 'G (52mm)'],
    description: 'Formato icônico dos intelectuais europeus dos anos 50.',
    fullStory: 'Acetato envelhecido naturalmente por 6 meses para cores profundas e translucidez única.',
    specs: { lensWidth: '50 mm', bridgeWidth: '21 mm', templeLength: '145 mm', weight: '28 g', hingeType: 'Rivetada 5 Pontos', origin: 'Itália' },
    badge: 'Heritage'
  },
  {
    id: 'oversized-square-bold',
    name: 'Oversized Square Bold',
    category: 'oculos-de-sol',
    brand: 'Solarium Óticas Brasil',
    price: 980.00,
    originalPrice: 1200.00,
    rating: 4.9,
    reviewCount: 89,
    image: 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=900&q=80',
    gallery: ['https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=900&q=80'],
    colorName: 'Preto Total',
    colorHex: '#000000',
    availableColors: [{ name: 'Preto Total', hex: '#000000' }, { name: 'Tartaruga', hex: '#8b4513' }],
    material: 'Acetato Premium + Lentes CR39',
    shape: 'Quadrado Oversized',
    calibre: 'G (58mm)',
    availableCalibres: ['G (58mm)'],
    description: 'Proteção máxima com estilo statement. Lentes degradê fumê.',
    fullStory: 'Design bold que protege contra raios UV laterais graças ao formato envolvente generoso.',
    specs: { lensWidth: '58 mm', bridgeWidth: '17 mm', templeLength: '145 mm', weight: '32 g', hingeType: 'Spring Hinge', origin: 'Brasil' },
    badge: 'UV Protection'
  },
  {
    id: 'navigator-gradient',
    name: 'Navigator Gradient Lens',
    category: 'oculos-de-sol',
    brand: 'Solarium Óticas Brasil',
    price: 1050.00,
    originalPrice: 1280.00,
    rating: 4.7,
    reviewCount: 54,
    image: 'https://images.unsplash.com/photo-1572635196237-14b3f281503f?auto=format&fit=crop&w=900&q=80',
    gallery: ['https://images.unsplash.com/photo-1572635196237-14b3f281503f?auto=format&fit=crop&w=900&q=80'],
    colorName: 'Gunmetal',
    colorHex: '#4a4e52',
    availableColors: [{ name: 'Gunmetal', hex: '#4a4e52' }, { name: 'Dourado', hex: '#d4af37' }],
    material: 'Metal Leve + Lentes Degradê',
    shape: 'Navigator Moderno',
    calibre: 'M (54mm)',
    availableCalibres: ['M (54mm)', 'G (57mm)'],
    description: 'Evolução do aviador com linhas mais retas e lentes degradê sofisticadas.',
    fullStory: 'Lentes com gradiente preciso que oferece conforto visual tanto em ambientes claros quanto sombreados.',
    specs: { lensWidth: '54 mm', bridgeWidth: '19 mm', templeLength: '140 mm', weight: '24 g', hingeType: 'Barrel Titanium', origin: 'Brasil' },
    badge: 'Premium'
  },
  {
    id: 'round-vintage-wire',
    name: 'Round Vintage Wire',
    category: 'armacoes',
    brand: 'Óticas Brasil Heritage',
    price: 650.00,
    originalPrice: 800.00,
    rating: 4.6,
    reviewCount: 134,
    image: 'https://images.unsplash.com/photo-1591076482161-42ce6da69f67?auto=format&fit=crop&w=900&q=80',
    gallery: ['https://images.unsplash.com/photo-1591076482161-42ce6da69f67?auto=format&fit=crop&w=900&q=80'],
    colorName: 'Bronze Antigo',
    colorHex: '#cd7f32',
    availableColors: [{ name: 'Bronze Antigo', hex: '#cd7f32' }, { name: 'Prata Velha', hex: '#a9a9a9' }],
    material: 'Liga Metálica Leve',
    shape: 'Redondo Vintage',
    calibre: 'P (46mm)',
    availableCalibres: ['P (46mm)', 'M (48mm)'],
    description: 'Estética retrô autêntica com plaquetas de silicone ajustáveis.',
    fullStory: 'Releitura fiel dos óculos acadêmicos do início do século XX com conforto moderno.',
    specs: { lensWidth: '46 mm', bridgeWidth: '22 mm', templeLength: '140 mm', weight: '16 g', hingeType: 'Pin Hinge', origin: 'Brasil' },
    badge: 'Vintage'
  },
  {
    id: 'butterfly-crystal',
    name: 'Butterfly Crystal Clear',
    category: 'armacoes',
    brand: 'Óticas Brasil Atelier',
    price: 820.00,
    originalPrice: 990.00,
    rating: 4.8,
    reviewCount: 91,
    image: 'https://images.unsplash.com/photo-1574258495973-f010dfbb5371?auto=format&fit=crop&w=900&q=80',
    gallery: ['https://images.unsplash.com/photo-1574258495973-f010dfbb5371?auto=format&fit=crop&w=900&q=80'],
    colorName: 'Cristal Transparente',
    colorHex: '#f0f0f0',
    availableColors: [{ name: 'Cristal Transparente', hex: '#f0f0f0' }, { name: 'Lavanda', hex: '#e6e6fa' }],
    material: 'Bio-Acetato Cristalino',
    shape: 'Borboleta Delicado',
    calibre: 'M (52mm)',
    availableCalibres: ['M (52mm)'],
    description: 'Transparência etérea que combina com qualquer tom de pele.',
    fullStory: 'Acetato bio-based derivado de sementes de algodão, hipoalergênico e sustentável.',
    specs: { lensWidth: '52 mm', bridgeWidth: '18 mm', templeLength: '142 mm', weight: '23 g', hingeType: 'Integrated Flex', origin: 'Itália' },
    badge: 'Sustentável'
  },
  {
    id: 'clubmaster-retro',
    name: 'Clubmaster Retro Browline',
    category: 'oculos-de-sol',
    brand: 'Solarium Óticas Brasil',
    price: 890.00,
    originalPrice: 1080.00,
    rating: 4.9,
    reviewCount: 156,
    image: 'https://images.unsplash.com/photo-1508214751196-bcfd4ca60f91?auto=format&fit=crop&w=900&q=80',
    gallery: ['https://images.unsplash.com/photo-1508214751196-bcfd4ca60f91?auto=format&fit=crop&w=900&q=80'],
    colorName: 'Preto & Dourado',
    colorHex: '#1e1e1e',
    availableColors: [{ name: 'Preto & Dourado', hex: '#1e1e1e' }, { name: 'Havana & Prata', hex: '#8b4513' }],
    material: 'Acetato + Metal Banhado',
    shape: 'Clubmaster Browline',
    calibre: 'M (51mm)',
    availableCalibres: ['M (51mm)', 'G (54mm)'],
    description: 'Ícone dos anos 50 reinventado com lentes polarizadas modernas.',
    fullStory: 'A combinação de acetato superior com arco metálico inferior cria a silhueta intelectual mais reconhecível da história óptica.',
    specs: { lensWidth: '51 mm', bridgeWidth: '21 mm', templeLength: '145 mm', weight: '26 g', hingeType: 'Spring Hinge Reforçada', origin: 'Brasil' },
    badge: 'Clássico'
  },
  {
    id: 'cat-eye-bold-acetate',
    name: 'Cat Eye Bold Acetate',
    category: 'oculos-de-sol',
    brand: 'Solarium Óticas Brasil',
    price: 760.00,
    originalPrice: 920.00,
    rating: 4.8,
    reviewCount: 98,
    image: 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=900&q=80',
    gallery: ['https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=900&q=80'],
    colorName: 'Vermelho Cereja',
    colorHex: '#dc143c',
    availableColors: [{ name: 'Vermelho Cereja', hex: '#dc143c' }, { name: 'Preto', hex: '#000000' }],
    material: 'Acetato Italiano Premium',
    shape: 'Cat Eye Dramático',
    calibre: 'M (52mm)',
    availableCalibres: ['M (52mm)'],
    description: 'Silhueta felina alongada que eleva qualquer look casual ou formal.',
    fullStory: 'Inspirado nas divas do cinema italiano dos anos 60, com hastes esculpidas à mão.',
    specs: { lensWidth: '52 mm', bridgeWidth: '18 mm', templeLength: '140 mm', weight: '29 g', hingeType: 'Barrel Titanium', origin: 'Itália' },
    badge: 'Glamour'
  },
  {
    id: 'aviator-titanium-ultra',
    name: 'Aviator Titanium Ultra',
    category: 'oculos-de-sol',
    brand: 'Solarium Óticas Brasil',
    price: 1120.00,
    originalPrice: 1350.00,
    rating: 4.9,
    reviewCount: 142,
    image: 'https://images.unsplash.com/photo-1572635196237-14b3f281503f?auto=format&fit=crop&w=900&q=80',
    gallery: ['https://images.unsplash.com/photo-1572635196237-14b3f281503f?auto=format&fit=crop&w=900&q=80'],
    colorName: 'Dourado Espelhado',
    colorHex: '#d4af37',
    availableColors: [{ name: 'Dourado Espelhado', hex: '#d4af37' }, { name: 'Prata', hex: '#c0c0c0' }],
    material: 'Titânio Puro Beta + Lentes Espelhadas',
    shape: 'Aviador Clássico',
    calibre: 'G (58mm)',
    availableCalibres: ['M (55mm)', 'G (58mm)'],
    description: 'O aviador definitivo com lentes espelhadas douradas e armação ultra-leve.',
    fullStory: 'Titânio grau aeroespacial usinado em CNC japonês para precisão milimétrica.',
    specs: { lensWidth: '58 mm', bridgeWidth: '16 mm', templeLength: '145 mm', weight: '19 g', hingeType: 'Flex Spring Titanium', origin: 'Japão' },
    badge: 'Luxo'
  },
  {
    id: 'geometric-octagon-metal',
    name: 'Geometric Octagon Metal',
    category: 'armacoes',
    brand: 'Óticas Brasil Atelier',
    price: 710.00,
    originalPrice: 860.00,
    rating: 4.7,
    reviewCount: 63,
    image: 'https://images.unsplash.com/photo-1577803645773-f96470509666?auto=format&fit=crop&w=900&q=80',
    gallery: ['https://images.unsplash.com/photo-1577803645773-f96470509666?auto=format&fit=crop&w=900&q=80'],
    colorName: 'Champanhe',
    colorHex: '#f7e7ce',
    availableColors: [{ name: 'Champanhe', hex: '#f7e7ce' }, { name: 'Gunmetal', hex: '#4a4e52' }],
    material: 'Liga Metálica Leve',
    shape: 'Octogonal Geométrico',
    calibre: 'M (50mm)',
    availableCalibres: ['P (48mm)', 'M (50mm)'],
    description: 'Forma geométrica de 8 lados que foge do convencional sem perder a elegância.',
    fullStory: 'Design premiado no iF Design Award 2025 pela fusão de geometria e ergonomia.',
    specs: { lensWidth: '50 mm', bridgeWidth: '20 mm', templeLength: '142 mm', weight: '17 g', hingeType: 'Pin Hinge Premium', origin: 'Brasil' },
    badge: 'Design Award'
  },
  {
    id: 'wayfarer-modern-matte',
    name: 'Wayfarer Modern Matte',
    category: 'oculos-de-sol',
    brand: 'Solarium Óticas Brasil',
    price: 680.00,
    originalPrice: 830.00,
    rating: 4.6,
    reviewCount: 187,
    image: 'https://images.unsplash.com/photo-1473496169904-658ba7c44d8a?auto=format&fit=crop&w=900&q=80',
    gallery: ['https://images.unsplash.com/photo-1473496169904-658ba7c44d8a?auto=format&fit=crop&w=900&q=80'],
    colorName: 'Preto Matte',
    colorHex: '#2d2d2d',
    availableColors: [{ name: 'Preto Matte', hex: '#2d2d2d' }, { name: 'Azul Navy', hex: '#1a2744' }],
    material: 'Bio-Acetato Matte',
    shape: 'Wayfarer Contemporâneo',
    calibre: 'M (52mm)',
    availableCalibres: ['M (52mm)', 'G (55mm)'],
    description: 'Releitura minimalista do wayfarer clássico com acabamento fosco aveludado.',
    fullStory: 'Acetato bio-based com tratamento matte que repele impressões digitais e riscos leves.',
    specs: { lensWidth: '52 mm', bridgeWidth: '19 mm', templeLength: '145 mm', weight: '27 g', hingeType: 'Spring Hinge', origin: 'Brasil' },
    badge: 'Best Seller'
  },
  {
    id: 'rimless-drill-mount',
    name: 'Rimless Drill Mount Pure',
    category: 'armacoes',
    brand: 'Óticas Brasil Atelier',
    price: 950.00,
    originalPrice: 1150.00,
    rating: 4.9,
    reviewCount: 45,
    image: 'https://images.unsplash.com/photo-1591076482161-42ce6da69f67?auto=format&fit=crop&w=900&q=80',
    gallery: ['https://images.unsplash.com/photo-1591076482161-42ce6da69f67?auto=format&fit=crop&w=900&q=80'],
    colorName: 'Transparente Cristal',
    colorHex: '#f5f5f5',
    availableColors: [{ name: 'Transparente Cristal', hex: '#f5f5f5' }],
    material: 'Lente CR39 + Hastes Titânio',
    shape: 'Sem Aro Minimalista',
    calibre: 'M (53mm)',
    availableCalibres: ['M (53mm)', 'G (56mm)'],
    description: 'Invisibilidade absoluta: a lente é a própria estrutura, sustentada por parafusos de titânio.',
    fullStory: 'Técnica de montagem drill-mount que exige precisão de 0.01mm na perfuração da lente.',
    specs: { lensWidth: '53 mm', bridgeWidth: '18 mm', templeLength: '140 mm', weight: '12 g', hingeType: 'Beta-Titanium Flex', origin: 'Japão' },
    badge: 'Ultra-Leve'
  },
  {
    id: 'rb-meta-wayfarer',
    name: 'Ray-Ban Meta Wayfarer',
    category: 'rayban-meta',
    brand: 'Ray-Ban',
    price: 2499.00,
    originalPrice: 2999.00,
    rating: 4.8,
    reviewCount: 234,
    image: 'https://images.unsplash.com/photo-1572635196237-14b3f281503f?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1572635196237-14b3f281503f?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=900&q=80'
    ],
    colorName: 'Preto Fosco',
    colorHex: '#1e1e1e',
    availableColors: [
      { name: 'Preto Fosco', hex: '#1e1e1e' },
      { name: 'Tartaruga Havana', hex: '#52341b' },
      { name: 'Azul Navy', hex: '#1a2744' }
    ],
    material: 'Acetato Premium + Tecnologia Meta',
    shape: 'Wayfarer Clássico',
    calibre: 'M (50mm)',
    availableCalibres: ['M (50mm)', 'G (53mm)'],
    description: 'O icônico Wayfarer reinventado com câmera de 12MP, áudio espacial e integração com IA Meta.',
    fullStory: 'Capture fotos e vídeos em primeira pessoa, ouça música com alto-falantes direcionais e faça chamadas sem tirar as mãos do que está fazendo. Bateria para até 4 horas de uso contínuo.',
    specs: { lensWidth: '50 mm', bridgeWidth: '22 mm', templeLength: '150 mm', weight: '49 g', hingeType: 'Spring Hinge Reforçada', origin: 'Itália / EUA' },
    badge: 'Smart Glasses'
  },
  {
    id: 'rb-meta-headliner',
    name: 'Ray-Ban Meta Headliner',
    category: 'rayban-meta',
    brand: 'Ray-Ban',
    price: 2699.00,
    originalPrice: 3199.00,
    rating: 4.9,
    reviewCount: 178,
    image: 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1572635196237-14b3f281503f?auto=format&fit=crop&w=900&q=80'
    ],
    colorName: 'Preto Brilhante',
    colorHex: '#111111',
    availableColors: [
      { name: 'Preto Brilhante', hex: '#111111' },
      { name: 'Gunmetal', hex: '#4a4e52' },
      { name: 'Dourado', hex: '#d4af37' }
    ],
    material: 'Metal Leve + Tecnologia Meta',
    shape: 'Headliner Moderno',
    calibre: 'M (52mm)',
    availableCalibres: ['M (52mm)'],
    description: 'Design contemporâneo com linhas mais retas e tecnologia Meta integrada nas hastes.',
    fullStory: 'Para criadores de conteúdo que buscam um visual moderno. Gravação em 1080p, estabilização eletrônica e transmissão ao vivo direta para Instagram e Facebook.',
    specs: { lensWidth: '52 mm', bridgeWidth: '20 mm', templeLength: '145 mm', weight: '47 g', hingeType: 'Flex Spring Titanium', origin: 'Itália / EUA' },
    badge: 'Criador'
  },
  {
    id: 'rb-meta-skyler',
    name: 'Ray-Ban Meta Skyler',
    category: 'rayban-meta',
    brand: 'Ray-Ban',
    price: 2599.00,
    originalPrice: 3099.00,
    rating: 4.7,
    reviewCount: 145,
    image: 'https://images.unsplash.com/photo-1577803645773-f96470509666?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1577803645773-f96470509666?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1574258495973-f010dfbb5371?auto=format&fit=crop&w=900&q=80'
    ],
    colorName: 'Havana Dourado',
    colorHex: '#8b6914',
    availableColors: [
      { name: 'Havana Dourado', hex: '#8b6914' },
      { name: 'Preto Matte', hex: '#2d2d2d' }
    ],
    material: 'Acetato Oversized + Tecnologia Meta',
    shape: 'Skyler Oversized',
    calibre: 'G (56mm)',
    availableCalibres: ['G (56mm)'],
    description: 'Estilo oversized bold com campo de visão ampliado e captura de conteúdo imersiva.',
    fullStory: 'Lentes maiores proporcionam maior área de captura e proteção solar. Ideal para quem quer fazer statement enquanto documenta o dia a dia.',
    specs: { lensWidth: '56 mm', bridgeWidth: '18 mm', templeLength: '145 mm', weight: '52 g', hingeType: 'Barrel Titanium', origin: 'Itália / EUA' },
    badge: 'Oversized'
  },
  {
    id: 'rb-meta-transitions',
    name: 'Ray-Ban Meta Transitions',
    category: 'rayban-meta',
    brand: 'Ray-Ban',
    price: 2799.00,
    originalPrice: 3299.00,
    rating: 4.9,
    reviewCount: 201,
    image: 'https://images.unsplash.com/photo-1473496169904-658ba7c44d8a?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1473496169904-658ba7c44d8a?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1572635196237-14b3f281503f?auto=format&fit=crop&w=900&q=80'
    ],
    colorName: 'Grafite Fotossensível',
    colorHex: '#33373b',
    availableColors: [
      { name: 'Grafite Fotossensível', hex: '#33373b' },
      { name: 'Marrom Fotossensível', hex: '#5c4033' }
    ],
    material: 'Acetato + Lentes Transitions® + Meta',
    shape: 'Wayfarer Adaptativo',
    calibre: 'M (50mm)',
    availableCalibres: ['M (50mm)', 'G (53mm)'],
    description: 'Lentes que se adaptam automaticamente à luz ambiente combinadas com tecnologia smart.',
    fullStory: 'A combinação perfeita para quem transita entre ambientes internos e externos. As lentes Transitions® Gen 8 escurecem em segundos sob sol e ficam cristalinas indoors.',
    specs: { lensWidth: '50 mm', bridgeWidth: '22 mm', templeLength: '150 mm', weight: '50 g', hingeType: 'Spring Hinge Reforçada', origin: 'Itália / EUA / França' },
    badge: '2 em 1'
  }
];

export const LENS_OPTIONS = [
  {
    id: 'hd-anti-blue',
    name: 'Lentes HD Antirreflexo + Blue Light UV400',
    description: 'Tratamento digital 8 camadas para conforto visual prolongado diante de telas e luz solar.',
    includedPrice: 0,
    badge: 'Mais Escolhida'
  },
  {
    id: 'digital-thin-167',
    name: 'Ultra Fina Índice 1.67 Asférica',
    description: 'Redução de até 40% na espessura para graus de miopia/hipermetropia moderados a altos.',
    includedPrice: 220,
    badge: 'Graus Altos'
  },
  {
    id: 'transitions-gen8',
    name: 'Fotossensível Transitions® Gen 8',
    description: 'Escurece automaticamente sob sol direto e fica 100% cristalina em ambientes fechados.',
    includedPrice: 380,
    badge: '2 em 1'
  }
];

export const OPTICAL_STORES: OpticalStore[] = [
  {
    id: 'oscar-freire',
    name: 'Flagship Oscar Freire',
    address: 'Rua Oscar Freire, 1128',
    neighborhood: 'Jardins',
    city: 'São Paulo - SP',
    hours: 'Seg a Sáb: 10h às 20h | Dom: 14h às 19h',
    phone: '(11) 3081-4422',
    hasLab: true
  },
  {
    id: 'iguatemi-sp',
    name: 'Boutique Shopping Iguatemi',
    address: 'Av. Brigadeiro Faria Lima, 2232 - Piso Térreo',
    neighborhood: 'Jardim Paulistano',
    city: 'São Paulo - SP',
    hours: 'Seg a Sáb: 10h às 22h | Dom: 14h às 20h',
    phone: '(11) 3812-9988',
    hasLab: true
  },
  {
    id: 'barra-shopping',
    name: 'Boutique Barra Shopping',
    address: 'Av. das Américas, 4666 - Nível Américas',
    neighborhood: 'Barra da Tijuca',
    city: 'Rio de Janeiro - RJ',
    hours: 'Seg a Sáb: 10h às 22h | Dom: 13h às 21h',
    phone: '(21) 2431-7711',
    hasLab: false
  }
];

export interface Coupon {
  discountPercent?: number;
  discountAmount?: number;
  desc: string;
  active?: boolean;
  minSubtotal?: number;
  expiresAt?: string;
  /* Limite de usos no total e por cliente (vazio = sem limite) */
  maxUses?: number;
  maxUsesPerCustomer?: number;
  /* Vale só nesta forma de pagamento (vazio = todas) */
  paymentMethod?: 'pix' | 'card' | 'boleto';
  /* Cupom pessoal: só a conta com este e-mail usa */
  customerEmail?: string;
}

/* Sem cupons de exemplo: a lista é preenchida pelo painel administrativo */
export const AVAILABLE_COUPONS: Record<string, Coupon> = {};
