export type HeroTheme = 'default' | 'blackfriday';

/* Textos padrão do banner principal por tema (fora do HeroCapa para não carregar as animações dele) */
export const THEME_CONFIG = {
  default: {
    brandBadge: 'RAY-BAN META',
    headlineCom: 'COM',
    headlinePercent: '5%',
    headlineOff: 'OFF',
    subtitle: 'O óculos inteligente que une tecnologia, estilo e exclusividade agora com preço especial na Óticas Brasil.',
    primaryCta: 'Quero o meu',
    secondaryCta: 'Explorar catálogo',
    trustRating: '4.9',
    trustCustomers: '+2.400 clientes satisfeitos',
  },
  blackfriday: {
    brandBadge: 'BLACK FRIDAY',
    headlineCom: 'PRODUTOS COM ATÉ',
    headlinePercent: '50%',
    headlineOff: 'OFF',
    subtitle: 'As melhores marcas com descontos imperdíveis. Aproveite as ofertas mais agressivas do ano na Óticas Brasil.',
    primaryCta: 'Ver Ofertas',
    secondaryCta: 'Explorar tudo',
    trustRating: '4.9',
    trustCustomers: '+2.400 clientes satisfeitos',
  },
};
