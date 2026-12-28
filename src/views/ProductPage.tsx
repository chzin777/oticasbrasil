import React, { startTransition, useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { ProductShippingQuote } from '../components/ShippingOptions';
import { BuyTogether, FlashOfferBanner, PriceAlertButton, ProductFreeShippingNote, useFreeShippingBadge } from '../components/ProductPromotions';
import { usePromotions, withOffer } from '../lib/promotions';
import { ProductCardImage } from '../components/ProductCardImage';
import { ProductCard } from '../components/ProductCard';
import { useNavigate } from '../lib/navigation';
import { useCardInstallmentPlan, useStoreSettings } from '../lib/storeSettings';
import { EyewearProduct, OrderItem } from '../types';
import { CATALOG_PRODUCTS } from '../lib/siteStore';
import { WishlistButton, WishlistToggle } from '../components/WishlistContext';
import { ShareButton } from '../components/ShareButton';
import { ReferralProductNote } from '../components/ReferralProductNote';
import { getPageEditorConfig, useCatalogProducts, useSiteData } from '../lib/siteStore';
import { collapseVariants, colorOptionsOf, isSoldOut, variantColorOf, variantHexOf, variantKeyOf, variantSizeOf, variantsOf } from '../lib/variants';
import { frameMaterialOf, lensSizeOf } from '../lib/productStory';
import { ProductStory } from '../components/ProductStory';
import { getNativeSectionLayout } from '../lib/pageLayout';
import { PageBuilderBlocks } from '../components/PageBuilderBlocks';
import { photo, photoSet } from '../lib/photo';
import { useIsWide } from '../lib/useMedia';
import { productPath } from '../lib/productUrl';
import { ProductReviewsSection, ReviewStars, useProductReviews } from '../components/ProductReviews';
import { StockAlertForm } from '../components/StockAlertForm';
import { StoreAvailability } from '../components/StoreAvailability';
import { CompareButton, CompareToggle } from '../components/CompareContext';
import { ProductMiniShelf, ProductQuestions, useProductDiscovery } from '../components/ProductExtras';
import { canTryOn, findFrameCutout, type FrameCutout } from '../lib/tryOn';
import { TryOnModal } from './lazyViews';
import { MONTH_SOLD_MIN, useBoughtTogether, useSalesBadge } from '../lib/salesStats';

interface ProductPageProps {
  product: EyewearProduct;
  onGoToCheckout: (item: OrderItem | OrderItem[]) => void;
  onOpenLensGuide: () => void;
  onOpenCepModal: () => void;
  onSelectProduct?: (product: EyewearProduct) => void;
  onGoToCheckoutWithProduct?: (product: EyewearProduct) => void;
  onAddToCart?: (item: OrderItem) => void;
}

export const ProductPage: React.FC<ProductPageProps> = ({
  product,
  onGoToCheckout,
  onOpenLensGuide,
  onOpenCepModal,
  onSelectProduct,
  onGoToCheckoutWithProduct,
  onAddToCart
}) => {
  useSiteData();
  const pageEditor = getPageEditorConfig();
  const pageLayout = getNativeSectionLayout(pageEditor.puck.product, 'product');
  const sectionOrder = (id: string) => pageLayout.order[id] ?? 0;
  const sectionHidden = (id: string) => pageLayout.isHidden(id);
  const similarRef = useRef<HTMLDivElement>(null);
  const mobileGalleryRef = useRef<HTMLDivElement>(null);
  const isScrollingProgrammatically = useRef(false);
  // Botão "Comprar Agora" abaixo do preço: enquanto ele está na tela, a barra fixa do rodapé fica escondida
  const [inlineCtaEl, setInlineCtaEl] = useState<HTMLElement | null>(null);
  const [inlineCtaVisible, setInlineCtaVisible] = useState(false);

  useEffect(() => {
    if (!inlineCtaEl || typeof IntersectionObserver === 'undefined') {
      setInlineCtaVisible(false);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setInlineCtaVisible(entry.isIntersecting),
      { threshold: 0.6 },
    );
    observer.observe(inlineCtaEl);
    return () => observer.disconnect();
  }, [inlineCtaEl]);

  const navigate = useNavigate();
  const { payment: { pix: { discountPercent: pixDiscountPercent } }, faq } = useStoreSettings();
  const cardPlan = useCardInstallmentPlan();
  const promotions = usePromotions();
  const hasFreeShipping = useFreeShippingBadge();
  // Memoizado: recriar a lista a cada render reiniciava o carrossel ao trocar cor/lente
  const similarProducts = useMemo(() => {
    // Outras cores do mesmo modelo já aparecem na escolha de variação, não nos similares
    const ownGroup = variantKeyOf(product);
    return collapseVariants(CATALOG_PRODUCTS.filter(
      (p) => p.active === true && !isSoldOut(p) && p.brand === product.brand && p.id !== product.id && (!ownGroup || variantKeyOf(p) !== ownGroup),
    )).slice(0, 20).map(withOffer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.brand, product.id, CATALOG_PRODUCTS.length, promotions]);

  // Vistos recentemente (neste navegador) e "quem viu este também viu" (visitas anônimas de todos)
  const { recentIds, alsoViewedIds } = useProductDiscovery(product.id);
  const activeById = useMemo(
    () => new Map(CATALOG_PRODUCTS.filter((p) => p.active === true).map((p) => [p.id, withOffer(p)])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [CATALOG_PRODUCTS.length, promotions],
  );
  const recentProducts = recentIds.map((id) => activeById.get(id)).filter((p): p is EyewearProduct => !!p).slice(0, 12);
  const alsoViewedProducts = alsoViewedIds
    .map((id) => activeById.get(id))
    .filter((p): p is EyewearProduct => !!p && p.id !== product.id)
    .slice(0, 12);

  // Vitrines do fim da página (dezenas de cards) entram logo depois da parte de cima: o clique no produto abre mais rápido
  const [shelvesReady, setShelvesReady] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => startTransition(() => setShelvesReady(true)), 150);
    return () => window.clearTimeout(timer);
  }, []);

  // Infinite scroll: o card acompanha a largura da coluna, então a medida é lida na hora
  useEffect(() => {
    const container = similarRef.current;
    if (!container || similarProducts.length === 0) return;

    const measure = () => {
      const cardWidth = container.firstElementChild?.getBoundingClientRect().width || 256;
      return { cardWidth, setWidth: similarProducts.length * (cardWidth + 16) };
    };

    // Initialize at the start of the middle set
    container.scrollLeft = measure().setWidth;

    const handleScroll = () => {
      if (isScrollingProgrammatically.current) return;
      const { scrollLeft } = container;
      const { cardWidth, setWidth } = measure();

      // User scrolled into the left clone → jump forward by one set
      if (scrollLeft < setWidth - cardWidth) {
        isScrollingProgrammatically.current = true;
        container.scrollLeft = scrollLeft + setWidth;
        requestAnimationFrame(() => { isScrollingProgrammatically.current = false; });
      }
      // User scrolled into the right clone → jump back by one set
      else if (scrollLeft >= setWidth * 2 - cardWidth) {
        isScrollingProgrammatically.current = true;
        container.scrollLeft = scrollLeft - setWidth;
        requestAnimationFrame(() => { isScrollingProgrammatically.current = false; });
      }
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => container.removeEventListener('scroll', handleScroll);
  }, [similarProducts, shelvesReady]);

  const scrollSimilar = (direction: 'left' | 'right') => {
    const container = similarRef.current;
    if (!container || similarProducts.length === 0) return;

    // Passa os cards que cabem inteiros na tela
    const card = (container.firstElementChild?.getBoundingClientRect().width || 256) + 16;
    const STEP = card * Math.max(1, Math.floor((container.clientWidth + 16) / card));

    // Use relative scrollBy so the browser always animates in the correct direction.
    // The infinite-scroll handler will silently reposition after the animation ends.
    isScrollingProgrammatically.current = true;
    container.scrollBy({ left: direction === 'right' ? STEP : -STEP, behavior: 'smooth' });

    const releaseLock = () => {
      isScrollingProgrammatically.current = false;
      container.removeEventListener('scrollend', releaseLock);
    };
    container.addEventListener('scrollend', releaseLock, { once: true });
    setTimeout(() => { isScrollingProgrammatically.current = false; }, 600);
  };
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const isWide = useIsWide();
  const [zoomOrigin, setZoomOrigin] = useState<{ x: number; y: number } | null>(null);
  const colorOptions = useMemo(() => colorOptionsOf(product), [product]);
  const [selectedColor, setSelectedColor] = useState(colorOptions[0] || { name: product.colorName, hex: product.colorHex });
  const [selectedCalibre, setSelectedCalibre] = useState(product.calibre);
  // Variações: outros códigos do VM7 do mesmo modelo; cada um mantém o próprio código no pedido/NF
  const { products: catalogForVariants } = useCatalogProducts();
  const variants = useMemo(() => variantsOf(product, catalogForVariants), [product, catalogForVariants]);
  // Selos de vendas do último mês e "quem comprou também comprou" (todas as cores/tamanhos do modelo)
  const { monthSold, bestSeller } = useSalesBadge(product);
  const boughtTogetherIds = useBoughtTogether(variants.map((variant) => variant.id));
  const boughtTogetherProducts = useMemo(() => {
    const variantIds = new Set(variants.map((variant) => variant.id));
    const seen = new Set<string>();
    return boughtTogetherIds
      .map((id) => activeById.get(id))
      .filter((p): p is EyewearProduct => {
        if (!p || variantIds.has(p.id)) return false;
        const group = variantKeyOf(p) ?? p.id;
        if (seen.has(group)) return false;
        seen.add(group);
        return true;
      })
      .slice(0, 12);
  }, [boughtTogetherIds, activeById, variants]);
  const hasVariants = variants.length > 1;
  const currentColor = variantColorOf(product);
  const currentSize = variantSizeOf(product);
  const colorLabel = hasVariants ? currentColor : selectedColor.name;
  // Cores do modelo (um círculo cada) e tamanhos da cor escolhida
  const variantColors = useMemo(() => {
    const map = new Map<string, { name: string; hex: string; image: string; soldOut: boolean }>();
    variants.forEach((v) => {
      const name = variantColorOf(v);
      const prev = map.get(name);
      if (!prev) map.set(name, { name, hex: variantHexOf(v, ''), image: v.image, soldOut: isSoldOut(v) });
      else if (!isSoldOut(v)) prev.soldOut = false;
    });
    return [...map.values()];
  }, [variants]);
  const variantSizes = useMemo(() => {
    const map = new Map<string, { name: string; available: boolean; soldOut: boolean }>();
    variants.forEach((v) => {
      const name = variantSizeOf(v);
      if (!name) return;
      const sameColor = variantColorOf(v) === currentColor;
      const prev = map.get(name) ?? { name, available: false, soldOut: true };
      if (sameColor) {
        prev.available = true;
        if (!isSoldOut(v)) prev.soldOut = false;
      }
      map.set(name, prev);
    });
    const list = [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
    return list.length > 1 || (list.length === 1 && variantColors.length > 1) ? list : [];
  }, [variants, currentColor, variantColors.length]);
  // Troca de cor/tamanho abre o código do VM7 correspondente (mesmo tamanho se existir; senão o primeiro com estoque)
  const goToVariant = (color: string, size: string) => {
    const sameColor = variants.filter((v) => variantColorOf(v) === color);
    const pick = sameColor.find((v) => variantSizeOf(v) === size && !isSoldOut(v))
      || sameColor.find((v) => variantSizeOf(v) === size)
      || sameColor.find((v) => !isSoldOut(v))
      || sameColor[0];
    if (pick && pick.id !== product.id) onSelectProduct?.(pick);
  };
  // Provador pela câmera: o botão só aparece quando o produto tem uma foto de frente que dá para recortar
  const [frameCutout, setFrameCutout] = useState<FrameCutout | null>(null);
  const [tryOnOpen, setTryOnOpen] = useState(false);
  useEffect(() => {
    setFrameCutout(null);
    setTryOnOpen(false);
    if (!canTryOn(product) || !navigator.mediaDevices?.getUserMedia) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void findFrameCutout(product).then((cutout) => { if (!cancelled) setFrameCutout(cutout); });
    }, 700);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);
  const [showShipping, setShowShipping] = useState(false);
  // Quem já informou o CEP vê a data de entrega sem precisar abrir o cálculo
  useEffect(() => {
    try { if ((localStorage.getItem('oticas-last-cep') || '').length === 8) setShowShipping(true); } catch { /* sem armazenamento */ }
  }, []);

  const images = product.gallery && product.gallery.length > 0 ? product.gallery : [product.image];

  // Ao abrir outro produto (ex.: um similar), a galeria volta para a primeira foto
  useEffect(() => {
    setSelectedImageIndex(0);
    mobileGalleryRef.current?.scrollTo({ left: 0 });
  }, [product.id]);
  // O site vende só armações e óculos de sol: sem escolha de lente nem acréscimo no preço
  const totalPrice = product.price;
  const pixPrice = totalPrice * (1 - pixDiscountPercent / 100);
  const totalPlan = cardPlan(totalPrice);
  // Produtos do ERP chegam com "N/A" nos campos técnicos: não exibe valores vazios
  const hasValue = (value?: string) => !!value && value.trim() !== '' && value.trim().toUpperCase() !== 'N/A';
  const calibreOptions = (product.availableCalibres || []).filter(hasValue);
  // Garantia vem do cadastro do produto no painel; sem valor, não é exibida
  const warranty = hasValue(product.specs?.warranty) ? product.specs.warranty!.trim() : '';
  const infoCardCount = [hasValue(product.material), hasValue(product.specs?.weight), !!warranty].filter(Boolean).length;
  const itemSubtitle = [colorLabel, hasVariants ? currentSize : selectedCalibre].filter(hasValue).join(' • ');

  // Título, descrição, link canônico e dados estruturados vêm do servidor (app/produto/[slug]/page.tsx)
  const reviewData = useProductReviews(product.id);
  // Sem estoque em nenhuma loja do ERP (produtos cadastrados à mão não informam estoque)
  const outOfStock = product.stockByStore !== undefined && (product.stock ?? 0) <= 0;

  // Quantidade escolhida: até o estoque do ERP (produto sem estoque informado vai até 10)
  const maxQuantity = Math.max(1, Math.min(10, product.stockByStore !== undefined ? (product.stock ?? 1) : 10));
  const [quantity, setQuantity] = useState(1);
  const safeQuantity = Math.min(quantity, maxQuantity);

  const orderItem = (): OrderItem => ({
    id: product.id,
    name: product.name,
    subtitle: itemSubtitle,
    color: colorLabel,
    size: hasVariants ? currentSize : selectedCalibre,
    lensType: '',
    price: totalPrice,
    image: images[0],
    quantity: safeQuantity
  });

  const handleBuyNow = () => {
    onGoToCheckout(orderItem());
  };

  const handleAddToCart = () => {
    onAddToCart?.(orderItem());
  };

  return (
    <div className="w-full bg-[#f7f9fb] pb-28 lg:pb-16">
      {tryOnOpen && frameCutout && (
        <TryOnModal cutout={frameCutout} productName={product.name} onClose={() => setTryOnOpen(false)} />
      )}
      {/* Breadcrumb */}
      <div className="max-w-[1680px] mx-auto px-4 sm:px-6 py-2.5 sm:py-4">
        <nav className="text-[11px] sm:text-xs text-[#767680] flex items-center gap-1.5 whitespace-nowrap overflow-hidden">
          <button type="button" onClick={() => navigate('/')} className="hover:text-[#061748] cursor-pointer">Início</button>
          <span>/</span>
          <button
            type="button"
            onClick={() => navigate(product.category === 'oculos-de-sol' ? '/oculos-de-sol' : product.category === 'lentes-de-grau' ? '/lentes-de-grau' : '/armacoes')}
            className="hover:text-[#061748] cursor-pointer"
          >
            {product.category === 'oculos-de-sol' ? 'Óculos de Sol' : product.category === 'lentes-de-grau' ? 'Lentes de Grau' : 'Armações'}
          </button>
          <span>/</span>
          <span className="text-[#061748] font-bold truncate min-w-0">{product.name}</span>
        </nav>
      </div>

      {/* Main PDP Grid */}
      <div className="max-w-[1680px] mx-auto px-4 sm:px-6">
        {/* Celular: fotos → compra (título, preço, opções) → detalhes. Desktop: fotos e detalhes à esquerda, compra fixa à direita */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_440px] 2xl:grid-cols-[minmax(0,1fr)_480px] gap-4 lg:gap-x-6 xl:gap-x-8 lg:gap-y-4 items-start">

          {/* LEFT: Product Gallery & Virtual Try-On (7 Cols) */}
          <div className="order-1 min-w-0 lg:col-start-1 lg:row-start-1 flex flex-col gap-4">
            {/* Celular: marca, referência e nome acima das fotos */}
            <div className="sm:hidden">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold uppercase tracking-wider text-[#4156b8]">
                  {product.brand}
                </span>
              </div>
              {(product.reference || product.sku) && (
                <span className="inline-flex w-fit items-center rounded-md border border-[#d9e0ed] bg-white px-2 py-1 text-[11px] font-semibold tracking-wide text-[#52617a]">
                  REF. {product.reference || product.sku}
                </span>
              )}
              <p className="text-xl sm:text-2xl font-bold text-[#061748] tracking-tight leading-tight">
                {product.name}
              </p>
              {(bestSeller || monthSold >= MONTH_SOLD_MIN) && (
                <div className="flex flex-wrap items-center gap-2">
                  {bestSeller && (
                    <span className="rounded-md bg-[#F7915E] px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-white">Mais vendido</span>
                  )}
                  {monthSold >= MONTH_SOLD_MIN && (
                    <span className="flex items-center gap-1 text-xs font-semibold text-[#45464f]">
                      <span className="material-symbols-outlined text-[16px] text-[#F7915E]">local_fire_department</span>
                      {monthSold} vendidos no último mês
                    </span>
                  )}
                </div>
              )}
              {reviewData.summary.count > 0 && (
                <a href="#avaliacoes" className="flex items-center gap-1.5 mt-1 w-fit hover:underline">
                  <ReviewStars value={reviewData.summary.average} size={15} />
                  <span className="text-xs font-bold text-[#061748]">{reviewData.summary.average.toFixed(1)}</span>
                  <span className="text-xs text-[#767680]">
                    ({reviewData.summary.count} {reviewData.summary.count === 1 ? 'avaliação' : 'avaliações'})
                  </span>
                </a>
              )}
            </div>

            {/* Celular: carrossel de fotos de deslizar, de ponta a ponta, com contador (como nos marketplaces) */}
            <div className="sm:hidden relative -mx-4 bg-white">
              <div
                ref={mobileGalleryRef}
                onScroll={(event) => {
                  const el = event.currentTarget;
                  const index = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
                  if (index !== selectedImageIndex) setSelectedImageIndex(index);
                }}
                className="flex overflow-x-auto snap-x snap-mandatory [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {images.map((imgUrl, idx) => (
                  <div key={idx} className="w-full shrink-0 snap-center aspect-square flex items-center justify-center p-2">
                    <img src={photo(imgUrl, 800)} srcSet={photoSet(imgUrl)} sizes="100vw" alt={`${product.name} - foto ${idx + 1}`} className="w-full h-full object-contain" loading={idx === 0 && !isWide ? 'eager' : 'lazy'} decoding="async" />
                  </div>
                ))}
              </div>
              {product.badge && (
                <span className="absolute top-3 left-3 bg-[#061748] text-white text-[11px] font-bold px-2.5 py-1 rounded-full">
                  {product.badge}
                </span>
              )}
              <div className="absolute top-3 right-3 flex flex-col gap-2">
                <WishlistToggle productId={product.id} />
                <span className="sm:hidden"><ShareButton title={product.name} text={`${product.brand} ${product.name}`} path={productPath(product)} product={product} /></span>
              </div>
              {frameCutout && (
                <button
                  type="button"
                  onClick={() => setTryOnOpen(true)}
                  className="absolute bottom-8 left-3 flex items-center gap-1.5 rounded-full border border-[#c6c5d0] bg-white/95 px-3.5 py-2 text-xs font-bold text-[#061748] shadow-sm cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">photo_camera</span>
                  Experimentar com a câmera
                </button>
              )}
              {images.length > 1 && (
                <>
                  <span className="absolute bottom-3 right-3 rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] font-bold text-white">
                    {selectedImageIndex + 1}/{images.length}
                  </span>
                  <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 flex gap-1.5">
                    {images.map((_, idx) => (
                      <span key={idx} className={`h-1.5 rounded-full transition-all ${idx === selectedImageIndex ? 'w-4 bg-[#061748]' : 'w-1.5 bg-[#c6c5d0]'}`} />
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Main Stage Image / Virtual Try-On Stage */}
            <div className="relative w-full h-80 sm:h-96 md:h-[480px] bg-white rounded-3xl p-3 sm:p-4 hidden sm:flex items-center justify-center border border-[#eceef0] shadow-sm overflow-hidden group">
              {product.badge && (
                <span className="absolute top-5 left-5 bg-[#061748] text-white text-xs font-bold px-3 py-1 rounded-full shadow-sm z-10">
                  {product.badge}
                </span>
              )}

              {frameCutout && (
                <button
                  type="button"
                  onClick={() => setTryOnOpen(true)}
                  className="absolute top-5 right-5 bg-white/90 backdrop-blur-md border border-[#c6c5d0] text-[#061748] hover:bg-[#061748] hover:text-white transition-all text-xs font-bold px-3.5 py-1.5 rounded-full flex items-center gap-1.5 shadow-sm cursor-pointer z-10"
                >
                  <span className="material-symbols-outlined text-[16px]">photo_camera</span>
                  <span>Experimentar com a câmera</span>
                </button>
              )}

              {/* Zoom ao passar o mouse (estilo Mercado Livre/Amazon): amplia o ponto sob o cursor */}
              <div
                className="relative h-full w-full cursor-zoom-in overflow-hidden"
                onMouseMove={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  setZoomOrigin({
                    x: ((event.clientX - rect.left) / rect.width) * 100,
                    y: ((event.clientY - rect.top) / rect.height) * 100,
                  });
                }}
                onMouseLeave={() => setZoomOrigin(null)}
              >
                <img
                  loading={isWide ? 'eager' : 'lazy'}
                  src={photo(images[selectedImageIndex], 1400)}
                  alt={product.name}
                  className="h-full w-full object-contain transition-transform duration-150 ease-out"
                  style={zoomOrigin
                    ? { transform: 'scale(2.4)', transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%` }
                    : undefined}
                />
              </div>
              {/* Gallery Navigation Arrows */}
              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => setSelectedImageIndex((prev) => (prev === 0 ? images.length - 1 : prev - 1))}
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 bg-white/90 backdrop-blur-sm border border-[#eceef0] rounded-full flex items-center justify-center shadow-md hover:bg-[#061748] hover:text-white hover:border-[#061748] transition-all cursor-pointer opacity-0 group-hover:opacity-100 z-10"
                  >
                    <span className="material-symbols-outlined text-[20px]">chevron_left</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedImageIndex((prev) => (prev === images.length - 1 ? 0 : prev + 1))}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 bg-white/90 backdrop-blur-sm border border-[#eceef0] rounded-full flex items-center justify-center shadow-md hover:bg-[#061748] hover:text-white hover:border-[#061748] transition-all cursor-pointer opacity-0 group-hover:opacity-100 z-10"
                  >
                    <span className="material-symbols-outlined text-[20px]">chevron_right</span>
                  </button>
                </>
              )}
            </div>

            {/* Thumbnail Row */}
            <div className="hidden sm:grid grid-cols-4 gap-3">
              {images.map((imgUrl, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSelectedImageIndex(idx)}
                  className={`h-20 sm:h-24 bg-white rounded-2xl p-2 border flex items-center justify-center overflow-hidden cursor-pointer transition-all ${
                    selectedImageIndex === idx
                      ? 'border-[#061748] ring-2 ring-[#061748]/20 shadow-sm'
                      : 'border-[#eceef0] hover:border-[#c6c5d0]'
                  }`}
                >
                  <img src={photo(imgUrl, 400)} alt={`Ângulo ${idx + 1}`} className="w-full h-full object-contain" loading="lazy" decoding="async" />
                </button>
              ))}
            </div>
          </div>

          {/* Detalhes do produto: no celular vêm depois da compra; no desktop ficam abaixo das fotos */}
          <div className="order-3 min-w-0 lg:col-start-1 lg:row-start-2 flex flex-col gap-4">

            {/* Info Cards Row - Below Images */}
            {infoCardCount > 0 && (
            <div className={`grid gap-3 mt-2 ${infoCardCount === 3 ? 'grid-cols-3' : infoCardCount === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {hasValue(product.material) && (
                <div className="bg-white p-4 rounded-2xl border border-[#eceef0] flex flex-col items-center text-center gap-1">
                  <span className="material-symbols-outlined text-[#4156b8] text-[24px]">precision_manufacturing</span>
                  <span className="text-[10px] font-bold uppercase tracking-wide text-[#767680]">Material</span>
                  <span className="text-xs font-bold text-[#061748]">{product.material.split(' ')[0]}</span>
                </div>
              )}
              {hasValue(product.specs?.weight) && (
                <div className="bg-white p-4 rounded-2xl border border-[#eceef0] flex flex-col items-center text-center gap-1">
                  <span className="material-symbols-outlined text-[#4156b8] text-[24px]">scale</span>
                  <span className="text-[10px] font-bold uppercase tracking-wide text-[#767680]">Peso</span>
                  <span className="text-xs font-bold text-[#061748]">{product.specs.weight}</span>
                </div>
              )}
              {warranty && (
                <div className="bg-white p-4 rounded-2xl border border-[#eceef0] flex flex-col items-center text-center gap-1">
                  <span className="material-symbols-outlined text-[#4156b8] text-[24px]">verified</span>
                  <span className="text-[10px] font-bold uppercase tracking-wide text-[#767680]">Garantia</span>
                  <span className="text-xs font-bold text-[#061748]">{warranty}</span>
                </div>
              )}
            </div>
            )}

            {/* Description Block - Below Info Cards */}
            <section style={{ order: sectionOrder('description') }} hidden={sectionHidden('description')} className="flex flex-col gap-3 mt-6 bg-white p-6 rounded-2xl border border-[#eceef0]">
              <h2 className="text-xl font-bold text-[#061748]">Sobre o Produto</h2>
              <ProductStory product={product} images={images} />
            </section>

            {/* Technical Specifications Grid - Redesigned */}
            <section style={{ order: sectionOrder('specifications') }} hidden={sectionHidden('specifications')} className="flex flex-col gap-4 mt-6">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[#4156b8] text-[20px]">description</span>
                <h2 className="text-lg font-bold text-[#061748]">Ficha Técnica</h2>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { label: 'Modelo', value: product.name, icon: 'eyeglasses' },
                  { label: 'Marca', value: product.brand, icon: 'branding_watermark' },
                  { label: 'Material', value: frameMaterialOf(product).split(' ')[0], icon: 'category' },
                  { label: 'Formato', value: product.shape, icon: 'pentagon' },
                  { label: 'Lente', value: lensSizeOf(product), icon: 'width_wide' },
                  { label: 'Ponte', value: product.specs.bridgeWidth, icon: 'height' },
                  { label: 'Haste', value: product.specs.templeLength, icon: 'straighten' },
                  { label: 'Peso', value: product.specs.weight, icon: 'scale' },
                  { label: 'Dobradiça', value: product.specs.hingeType, icon: 'settings_motion_mode' },
                  { label: 'Origem', value: product.specs.origin, icon: 'public' },
                ].filter((spec) => hasValue(spec.value)).map((spec) => (
                  <div
                    key={spec.label}
                    className="bg-white p-3 rounded-xl border border-[#eceef0] hover:border-[#c6c5d0] transition-colors flex flex-col gap-1 group"
                  >
                    <div className="flex items-center gap-1.5 text-[#767680] mb-0.5">
                      <span className="material-symbols-outlined text-[14px] group-hover:text-[#4156b8] transition-colors">{spec.icon}</span>
                      <span className="text-[10px] font-bold uppercase tracking-wider">{spec.label}</span>
                    </div>
                    <span className="text-xs font-bold text-[#061748] leading-tight break-words">
                      {spec.value}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* Compre junto: kits do painel com este produto */}
            <BuyTogether
              product={product}
              pixDiscountPercent={pixDiscountPercent}
              onBuy={(kitItems) => onGoToCheckout(kitItems)}
              onSelectProduct={onSelectProduct}
              style={{ order: sectionOrder('specifications') }}
            />

            {/* Similar Products Carousel — Below Ficha Técnica */}
            {similarProducts.length > 0 && (
              <section style={{ order: sectionOrder('similar') }} hidden={sectionHidden('similar')} className="mt-10 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[#4156b8] text-[20px]">storefront</span>
                    <h2 className="text-lg font-bold text-[#061748]">Produtos Similares</h2>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => scrollSimilar('left')}
                      className="w-8 h-8 rounded-full border border-[#e0e3e5] flex items-center justify-center hover:bg-[#061748] hover:text-white hover:border-[#061748] transition-all cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]">chevron_left</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollSimilar('right')}
                      className="w-8 h-8 rounded-full border border-[#e0e3e5] flex items-center justify-center hover:bg-[#061748] hover:text-white hover:border-[#061748] transition-all cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]">chevron_right</span>
                    </button>
                  </div>
                </div>

                <div ref={similarRef} className={`flex overflow-x-auto snap-x snap-mandatory gap-4 pb-4 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${shelvesReady ? '' : 'min-h-[400px]'}`}>
                  {shelvesReady && [...similarProducts, ...similarProducts, ...similarProducts].map((simProduct, idx) => (
                    <ProductCard
                      key={`similar-${simProduct.id}-${idx}`}
                      product={simProduct}
                      pixDiscountPercent={pixDiscountPercent}
                      onSelectProduct={(item) => onSelectProduct?.(item)}
                      onGoToCheckoutWithProduct={(item) => onGoToCheckoutWithProduct?.(item)}
                      className="flex-none w-[75vw] max-w-[256px] sm:w-[256px] lg:w-[calc((100%_-_2rem)/2.5)] lg:max-w-none xl:w-[calc((100%_-_3rem)/3.5)] snap-start"
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Quem comprou também comprou (pedidos pagos) / Quem viu este também viu / Vistos recentemente */}
            <ProductMiniShelf
              title="Quem comprou também comprou"
              icon="shopping_bag"
              products={boughtTogetherProducts}
              pixDiscountPercent={pixDiscountPercent}
              onSelectProduct={onSelectProduct}
              onGoToCheckoutWithProduct={onGoToCheckoutWithProduct}
              style={{ order: sectionOrder('similar') }}
            />
            <ProductMiniShelf
              title="Quem viu este também viu"
              icon="group"
              products={alsoViewedProducts}
              pixDiscountPercent={pixDiscountPercent}
              onSelectProduct={onSelectProduct}
              onGoToCheckoutWithProduct={onGoToCheckoutWithProduct}
              style={{ order: sectionOrder('similar') }}
            />
            <ProductMiniShelf
              title="Vistos recentemente"
              icon="history"
              products={recentProducts}
              pixDiscountPercent={pixDiscountPercent}
              onSelectProduct={onSelectProduct}
              onGoToCheckoutWithProduct={onGoToCheckoutWithProduct}
              style={{ order: sectionOrder('similar') }}
            />

            {/* Avaliações de clientes, perguntas e dúvidas: depois das vitrines de produtos */}
            <ProductReviewsSection data={reviewData} style={{ order: sectionOrder('similar') }} />

            {/* Perguntas e respostas (respondidas pelo painel) */}
            <ProductQuestions productId={product.id} style={{ order: sectionOrder('similar') }} />

            {/* Dúvidas frequentes (frete, devoluções...), editáveis em Configurações > Dúvidas do produto */}
            {faq.enabled && faq.items.length > 0 && (
              <section style={{ order: sectionOrder('similar') }} className="mt-8 flex flex-col gap-4">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#4156b8] text-[20px]">help</span>
                  <h2 className="text-lg font-bold text-[#061748]">Dúvidas</h2>
                </div>
                <div className="flex flex-col divide-y divide-[#eceef0] rounded-2xl border border-[#eceef0] bg-white">
                  {faq.items.map((item, index) => (
                    <details key={index} className="group px-5 py-4">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-bold text-[#061748] [&::-webkit-details-marker]:hidden">
                        {item.question}
                        <span className="material-symbols-outlined text-[20px] text-[#767680] transition-transform group-open:rotate-180">expand_more</span>
                      </summary>
                      <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-[#45464f]">{item.answer}</p>
                    </details>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* RIGHT: Product Details & Configurator. No computador cabe inteira abaixo do menu e rola sozinha com o mouse em cima */}
          <div className="order-2 lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:self-start -mx-4 sm:mx-0 flex flex-col gap-4 bg-white p-4 sm:p-5 md:p-6 sm:rounded-3xl border-y sm:border border-[#eceef0] sm:shadow-sm lg:sticky lg:top-[150px] lg:max-h-[calc(100dvh-198px)] lg:overflow-y-auto lg:[scrollbar-width:thin] lg:[scrollbar-color:#c6cedd_transparent]">
            {/* Title & Brand (no celular fica acima das fotos) */}
            <div className="hidden sm:block">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold uppercase tracking-wider text-[#4156b8]">
                  {product.brand}
                </span>
                <span className="hidden sm:inline-flex gap-2">
                  <ShareButton title={product.name} text={`${product.brand} ${product.name}`} path={productPath(product)} product={product} />
                  <WishlistToggle productId={product.id} />
                </span>
              </div>
              {(product.reference || product.sku) && (
                <span className="inline-flex w-fit items-center rounded-md border border-[#d9e0ed] bg-white px-2 py-1 text-[11px] font-semibold tracking-wide text-[#52617a]">
                  REF. {product.reference || product.sku}
                </span>
              )}
              <h1 className="text-xl sm:text-2xl font-bold text-[#061748] tracking-tight leading-tight">
                {product.name}
              </h1>
              {(bestSeller || monthSold >= MONTH_SOLD_MIN) && (
                <div className="flex flex-wrap items-center gap-2">
                  {bestSeller && (
                    <span className="rounded-md bg-[#F7915E] px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-white">Mais vendido</span>
                  )}
                  {monthSold >= MONTH_SOLD_MIN && (
                    <span className="flex items-center gap-1 text-xs font-semibold text-[#45464f]">
                      <span className="material-symbols-outlined text-[16px] text-[#F7915E]">local_fire_department</span>
                      {monthSold} vendidos no último mês
                    </span>
                  )}
                </div>
              )}
              {reviewData.summary.count > 0 && (
                <a href="#avaliacoes" className="flex items-center gap-1.5 mt-1 w-fit hover:underline">
                  <ReviewStars value={reviewData.summary.average} size={15} />
                  <span className="text-xs font-bold text-[#061748]">{reviewData.summary.average.toFixed(1)}</span>
                  <span className="text-xs text-[#767680]">
                    ({reviewData.summary.count} {reviewData.summary.count === 1 ? 'avaliação' : 'avaliações'})
                  </span>
                </a>
              )}
            </div>

            {/* Price */}
            <div className="bg-[#f7f9fb] px-4 py-3 rounded-2xl border border-[#eceef0] flex flex-col gap-1.5">
              <FlashOfferBanner product={product} />
              {product.originalPrice && product.originalPrice > totalPrice && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[#8a8d96] line-through">R$ {product.originalPrice.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}</span>
                  <span className="font-black text-emerald-700">
                    {Math.round((1 - totalPrice / product.originalPrice) * 100)}% OFF
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-3xl font-black text-[#061748] tracking-tight leading-none">
                    R$ {pixPrice.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}
                  </span>
                  <span className="text-xs font-bold text-[#061748]/70">no Pix</span>
                </div>
                {pixDiscountPercent > 0 && (
                  <span className="shrink-0 text-[11px] font-black text-[#061748] bg-[#C4D600] px-2 py-1 rounded-md">
                    {pixDiscountPercent}% OFF
                  </span>
                )}
              </div>
              <p className="text-xs text-[#45464f]">
                {totalPlan
                  ? <>ou <strong className="text-[#061748]">{totalPlan.count}x de R$ {totalPlan.value}</strong> sem juros</>
                  : 'no cartão'}
                <span className="text-[#9ca3af]"> · R$ {totalPrice.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}</span>
              </p>
              {!outOfStock && <PriceAlertButton productId={product.id} />}
            </div>

            {!outOfStock && <ReferralProductNote product={product} path={productPath(product)} />}

            {/* Celular: frete grátis e retirada na loja juntos, logo abaixo do preço */}
            <div className="sm:hidden flex flex-col gap-2">
              <ProductFreeShippingNote product={product} />
              {!outOfStock && <StoreAvailability product={product} />}
            </div>

            {/* Color + Calibre */}
            <div className="flex flex-col gap-3">
              {hasVariants ? (
              <div className="flex flex-col gap-3">
                {variantColors.length > 0 && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-bold text-[#061748] uppercase tracking-wide">Cor</span>
                    <span className="text-xs text-[#767680] truncate">{currentColor}</span>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    {variantColors.map((color) => {
                      const current = color.name === currentColor;
                      return (
                        <button
                          key={color.name}
                          type="button"
                          onClick={() => !current && goToVariant(color.name, currentSize)}
                          aria-pressed={current}
                          aria-label={color.soldOut ? `${color.name} (esgotado)` : color.name}
                          title={color.soldOut ? `${color.name} (esgotado)` : color.name}
                          className={`relative h-8 w-8 rounded-full border-2 transition-all cursor-pointer ${
                            current ? 'border-[#061748] ring-2 ring-white ring-inset' : 'border-[#e0e3e5] hover:scale-110'
                          } ${color.soldOut ? 'opacity-40' : ''}`}
                          // Sem cor definida no painel, o círculo mostra a foto da variação
                          style={color.hex ? { backgroundColor: color.hex } : { backgroundImage: `url("${photo(color.image, 160)}")`, backgroundSize: 'cover', backgroundPosition: 'center' }}
                        >
                          {color.soldOut && <span className="absolute left-1/2 top-1/2 h-[2px] w-9 -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-[#767680]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
                )}
                {variantSizes.length > 0 && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#061748] uppercase tracking-wide">Tamanho</span>
                    <button type="button" onClick={onOpenLensGuide} className="text-[11px] font-bold text-[#4156b8] hover:underline cursor-pointer">
                      Guia de medidas
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {variantSizes.map((size) => {
                      const current = size.name === currentSize;
                      return (
                        <button
                          key={size.name}
                          type="button"
                          disabled={!size.available}
                          onClick={() => !current && goToVariant(currentColor, size.name)}
                          aria-pressed={current}
                          title={!size.available ? 'Indisponível nesta cor' : size.soldOut ? 'Esgotado' : size.name}
                          className={`min-w-[44px] px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                            current
                              ? 'bg-[#061748] text-white border-[#061748]'
                              : 'bg-white text-[#061748] border-[#e0e3e5] hover:border-[#061748] cursor-pointer'
                          } ${!size.available ? 'opacity-35 line-through cursor-not-allowed' : size.soldOut ? 'opacity-50' : ''}`}
                        >
                          {size.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                )}
              </div>
              ) : (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-bold text-[#061748] uppercase tracking-wide">Cor</span>
                  <span className="text-xs text-[#767680] truncate">{selectedColor.name}</span>
                </div>
                <div className="flex gap-2">
                  {colorOptions.length > 1 && colorOptions.map((color) => (
                    <button
                      key={color.name}
                      type="button"
                      onClick={() => setSelectedColor(color)}
                      className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-all ${
                        selectedColor.name === color.name
                          ? 'border-[#061748] ring-2 ring-white ring-inset'
                          : 'border-[#e0e3e5] hover:scale-105'
                      }`}
                      style={{ backgroundColor: color.hex }}
                      title={color.name}
                      aria-label={color.name}
                    />
                  ))}
                </div>
              </div>
              )}

              {calibreOptions.length > 0 && !hasVariants && (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#061748] uppercase tracking-wide">Calibre</span>
                  <button
                    type="button"
                    onClick={onOpenLensGuide}
                    className="text-[11px] font-bold text-[#4156b8] hover:underline cursor-pointer"
                  >
                    Guia de medidas
                  </button>
                </div>
                <div className="flex flex-wrap justify-end gap-1.5">
                  {calibreOptions.map((cal) => (
                    <button
                      key={cal}
                      type="button"
                      onClick={() => setSelectedCalibre(cal)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                        selectedCalibre === cal
                          ? 'bg-[#061748] text-white border-[#061748]'
                          : 'bg-white text-[#061748] border-[#e0e3e5] hover:border-[#061748]'
                      }`}
                    >
                      {cal}
                    </button>
                  ))}
                </div>
              </div>
              )}
            </div>

            {/* CTA — esgotado vira "avise-me quando chegar" */}
            {outOfStock ? (
              <div id="avise-me" ref={setInlineCtaEl}>
                <StockAlertForm productId={product.id} />
              </div>
            ) : (
              <div ref={setInlineCtaEl} className="flex flex-col gap-2.5 lg:contents">
                {/* Quantidade */}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-bold text-[#061748] uppercase tracking-wide">Quantidade</span>
                  <div className="flex items-center rounded-xl border border-[#e0e3e5] bg-white">
                    <button
                      type="button"
                      onClick={() => setQuantity((value) => Math.max(1, Math.min(value, maxQuantity) - 1))}
                      disabled={safeQuantity <= 1}
                      aria-label="Diminuir quantidade"
                      className="flex h-10 w-10 items-center justify-center text-[#061748] hover:text-[#4156b8] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]">remove</span>
                    </button>
                    <span className="w-8 text-center text-sm font-black tabular-nums text-[#061748]" aria-live="polite">{safeQuantity}</span>
                    <button
                      type="button"
                      onClick={() => setQuantity((value) => Math.min(maxQuantity, value + 1))}
                      disabled={safeQuantity >= maxQuantity}
                      aria-label="Aumentar quantidade"
                      className="flex h-10 w-10 items-center justify-center text-[#061748] hover:text-[#4156b8] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]">add</span>
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleBuyNow}
                  className="w-full shrink-0 bg-[#061748] text-white text-sm font-black py-4 rounded-xl hover:bg-[#0a2470] active:scale-[0.98] transition-all shadow-lg shadow-[#061748]/20 lg:sticky lg:-bottom-2 lg:z-10 lg:[box-shadow:0_16px_0_#fff,0_-8px_12px_#fff] cursor-pointer"
                >
                  Comprar Agora
                </button>
                {onAddToCart && (
                  <button
                    type="button"
                    onClick={handleAddToCart}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[#061748] bg-white py-3.5 text-sm font-black text-[#061748] transition-all hover:bg-[#f4f6fb] active:scale-[0.98] cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">shopping_bag</span>
                    Adicionar à sacola
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setShowShipping((open) => !open)}
                aria-expanded={showShipping}
                className={`group flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors cursor-pointer ${
                  showShipping
                    ? 'border-[#4156b8] bg-[#f4f6fb]'
                    : 'border-[#d9e0ed] bg-white hover:border-[#4156b8] hover:bg-[#f7f9fb]'
                }`}
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#e8edfa] text-[#4156b8]">
                  <span className="material-symbols-outlined text-[21px]">local_shipping</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-[#061748]">{showShipping ? 'Ocultar cálculo de entrega' : 'Calcular frete e prazo'}</span>
                  <span className="mt-0.5 block text-xs text-[#647084]">Consulte as opções pelo seu CEP</span>
                </span>
                <span className={`material-symbols-outlined text-[20px] text-[#4156b8] transition-transform ${showShipping ? 'rotate-180' : ''}`}>expand_more</span>
              </button>
              {showShipping && <ProductShippingQuote productId={product.id} onClose={() => setShowShipping(false)} />}
            </div>

            <div className="hidden sm:flex flex-col gap-4">
              {!outOfStock && <StoreAvailability product={product} />}
              <ProductFreeShippingNote product={product} />
            </div>

            {/* Purchase guarantees + comparison */}
            <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#45464f]">
              {warranty && (
                <span className="flex items-center gap-1">
                  <span className="material-symbols-outlined text-[16px] text-[#4156b8]">verified</span>
                  Garantia de {warranty}
                </span>
              )}
              <CompareToggle productId={product.id} />
            </div>
          </div>
        </div>
      </div>

      <PageBuilderBlocks data={pageEditor.puck.product} />

      {/* Mobile sticky buy bar */}
      <div
        aria-hidden={inlineCtaVisible}
        className={`lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#eceef0] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center gap-3 shadow-[0_-4px_16px_rgba(6,23,72,0.08)] transition-transform duration-300 ${
          inlineCtaVisible ? 'translate-y-full pointer-events-none' : 'translate-y-0'
        }`}
      >
        <div className="flex flex-col leading-tight min-w-0">
          <span className="text-lg font-black text-[#061748]">R$ {pixPrice.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}</span>
          <span className="text-[10px] text-[#767680] truncate">no Pix{totalPlan ? ` · ou ${totalPlan.count}x de R$ ${totalPlan.value}` : ''}</span>
        </div>
        {outOfStock ? (
          <a
            href="#avise-me"
            className="flex-1 text-center bg-white border border-[#061748] text-[#061748] text-sm font-black py-3 rounded-xl"
          >
            Esgotado · Avise-me
          </a>
        ) : (
          <>
            {onAddToCart && (
              <button
                type="button"
                onClick={handleAddToCart}
                aria-label="Adicionar à sacola"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 border-[#061748] text-[#061748] active:scale-[0.98] transition-all cursor-pointer"
              >
                <span className="material-symbols-outlined text-[22px]">shopping_bag</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleBuyNow}
              className="flex-1 bg-[#061748] text-white text-sm font-black py-3 rounded-xl active:scale-[0.98] transition-all cursor-pointer"
            >
              Comprar Agora
            </button>
          </>
        )}
      </div>
    </div>
  );
};