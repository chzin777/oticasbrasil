import { collapseVariants, colorFilterNameOf, colorFilterOptions, soldOutLast } from '../lib/variants';
import { useDebounced } from '../lib/useDebounced';
import { ProductGrid } from '../components/ProductGrid';
import { ProductGridSkeleton } from '../components/ProductSkeleton';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from '../lib/navigation';
import { EyewearProduct } from '../types';
import { FilterSection, CheckboxItem } from '../components/FilterParts';
import { getEditableFilterOptions, getHomeLists, getProductTags, resolveHomeList, useSiteData, useCatalogProducts } from '../lib/siteStore';
import { HomeShelf } from '../components/HomeShelf';
import { useStoreSettings } from '../lib/storeSettings';
import { productPath } from '../lib/productUrl';
import { promotionsSettled, usePromotions } from '../lib/promotions';
import { useMonthSoldOf } from '../lib/salesStats';

interface FramesPageProps {
  onSelectProductForCheckout: (product: EyewearProduct, lensType: string) => void;
  onNavigateHome: () => void;
  showAll?: boolean;
}

/* Listas abertas pelos atalhos da home: /todos-os-produtos?lista=ofertas | mais-vendidos | novos | presentes,
   ?marca=RAY BAN, ?genero=masculino|feminino (etiquetas "Masculino"/"Feminino"/"Unissex" do painel) ?ate=299 e ?oferta=<código da oferta relâmpago> */
type ListMode = 'ofertas' | 'mais-vendidos' | 'novos' | 'presentes';
const LIST_TITLES: Record<ListMode, string> = { ofertas: 'Ofertas', 'mais-vendidos': 'Mais vendidos', novos: 'Novidades', presentes: 'Ideias de presente' };
interface UrlView { mode: ListMode | null; brand: string | null; gender: 'masculino' | 'feminino' | null; maxPrice: number | null; offer: string | null }
const readUrlView = (): UrlView | null => {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const lista = params.get('lista');
  const mode = lista === 'ofertas' || lista === 'mais-vendidos' || lista === 'novos' || lista === 'presentes' ? lista : null;
  const brand = params.get('marca')?.trim() || null;
  const generoParam = params.get('genero')?.toLowerCase();
  const gender = generoParam === 'masculino' || generoParam === 'feminino' ? generoParam : null;
  const maxPrice = Number(params.get('ate')) > 0 ? Number(params.get('ate')) : null;
  const offer = params.get('oferta')?.trim() || null;
  return mode || brand || gender || maxPrice || offer ? { mode, brand, gender, maxPrice, offer } : null;
};
const titleCase = (text: string) => text.toLowerCase().replace(/(^|\s|-)(\S)/g, (_, space, letter) => space + letter.toUpperCase());
const urlViewTitle = (view: UrlView, offerName?: string) => view.offer ? offerName || 'Oferta relâmpago'
  : view.mode ? LIST_TITLES[view.mode]
  : view.brand ? titleCase(view.brand)
  : view.gender ? (view.gender === 'masculino' ? 'Masculino' : 'Feminino')
  : `Até R$ ${view.maxPrice}`;
/* Produtos com a etiqueta do gênero (ou "Unissex") cadastrada em Produtos > Etiquetas */
const genderProductIds = (gender: 'masculino' | 'feminino') => {
  const wanted = new Set([gender, 'unissex']);
  return new Set(getProductTags()
    .filter((tag) => wanted.has(tag.name.trim().toLowerCase()))
    .flatMap((tag) => tag.assignedProductIds ?? []));
};
const discountOf = (product: EyewearProduct) => (product.originalPrice && product.originalPrice > product.price
  ? (product.originalPrice - product.price) / product.originalPrice
  : 0);

interface Filters {
  gender: string[];
  brand: string[];
  priceRange: [number, number];
  discountRange: [number, number];
  frameColor: string[];
  lensColor: string[];
  shape: string[];
  faceShape: string[];
  material: string[];
  lensProtection: string[];
  bridgeSize: string[];
}

const INITIAL_FILTERS: Filters = {
  gender: [],
  brand: [],
  priceRange: [0, 2000],
  discountRange: [0, 100],
  frameColor: [],
  lensColor: [],
  shape: [],
  faceShape: [],
  material: [],
  lensProtection: [],
  bridgeSize: [],
};

const GENDER_OPTIONS = ['Masculino', 'Feminino', 'Unissex'];
const FACE_SHAPE_OPTIONS = ['Redondo', 'Oval', 'Quadrado', 'Coração', 'Triangular'];

export const FramesPage: React.FC<FramesPageProps> = ({
  onSelectProductForCheckout,
  onNavigateHome,
  showAll = false,
}) => {
  const storeVersion = useSiteData();
  const { products: catalogProducts, loading: catalogLoading } = useCatalogProducts();
  const pixDiscountPercent = useStoreSettings().payment.pix.discountPercent;
  const navigate = useNavigate();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchTerm = useDebounced(searchQuery);
  const [showingTopDiscounts, setShowingTopDiscounts] = useState(false);
  const [urlView, setUrlView] = useState<UrlView | null>(null);
  const listMode = urlView?.mode ?? null;
  const offerId = urlView?.offer ?? null;
  const offerName = usePromotions().flashOffers.find((offer) => offer.id === offerId)?.name;
  const listLoading = catalogLoading || (offerId !== null && !promotionsSettled());
  const monthSoldOf = useMonthSoldOf();

  // Lista vem do endereço (atalhos da home); lido depois de montar para não divergir da página gerada no servidor
  useEffect(() => {
    const sync = () => setUrlView(showAll ? readUrlView() : null);
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [showAll]);
  const clearListMode = () => {
    setUrlView(null);
    navigate('/todos-os-produtos', { replace: true });
  };

  useEffect(() => {
    if (!showAll) setShowingTopDiscounts(false);
  }, [showAll]);

  const framesProducts = useMemo(
    () => (showAll ? catalogProducts : catalogProducts.filter((p) => p.category === 'armacoes')),
    [catalogProducts, showAll, storeVersion]
  );
  const maxDiscountPercent = useMemo(
    () => framesProducts.reduce((max, product) => {
      if (!product.originalPrice || product.originalPrice <= product.price) return max;
      return Math.max(max, Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100));
    }, 0),
    [framesProducts],
  );
  const discountPromoThreshold = Math.min(90, Math.floor(maxDiscountPercent / 10) * 10);

  const priceCap = useMemo(
    () => Math.max(2000, Math.ceil(Math.max(...framesProducts.map((p) => p.price)) / 100) * 100),
    [framesProducts, storeVersion]
  );
  const initialFilters = useMemo<Filters>(() => ({ ...INITIAL_FILTERS, priceRange: [0, priceCap] }), [priceCap]);
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const previousPriceCap = useRef(priceCap);

  useEffect(() => {
    const previousCap = previousPriceCap.current;
    previousPriceCap.current = priceCap;
    setFilters((current) => current.priceRange[1] === previousCap
      ? { ...current, priceRange: [current.priceRange[0], priceCap] }
      : current);
  }, [priceCap]);

  // Extract unique filter options from products
  const filterOptions = useMemo(() => {
    const brands = getEditableFilterOptions('brand', Array.from(new Set(framesProducts.map((p) => p.brand))).sort());
    const shapes = getEditableFilterOptions('shape', Array.from(new Set(framesProducts.map((p) => p.shape))).sort());
    const materials = getEditableFilterOptions('material', Array.from(new Set(framesProducts.map((p) => p.material.split(' ')[0]))).sort());
    const colorOptions = colorFilterOptions(framesProducts);
    const frameColors = getEditableFilterOptions('frameColor', colorOptions.names);
    const colorHex = colorOptions.hexByName;
    const bridgeSizes = getEditableFilterOptions('bridgeSize', Array.from(new Set(framesProducts.map((p) => p.specs.bridgeWidth))).sort());
    const maxPrice = Math.max(...framesProducts.map((p) => p.price));
    return { brands, shapes, materials, frameColors, colorHex, bridgeSizes, maxPrice };
  }, [framesProducts, storeVersion]);

  const toggleFilter = (category: keyof Filters, value: string) => {
    setFilters((prev) => {
      const current = prev[category] as string[];
      const updated = current.includes(value)
        ? current.filter((v) => v !== value)
        : [...current, value];
      return { ...prev, [category]: updated };
    });
  };

  const filteredProducts = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return collapseVariants(framesProducts.filter((product) => {
      // Antes de juntar as cores do modelo: a oferta pode valer só para uma delas
      if (offerId && product.flashOffer?.id !== offerId) return false;
      if (query && !(product.name.toLowerCase().includes(query) || product.brand.toLowerCase().includes(query) || product.colorName.toLowerCase().includes(query))) return false;
      if (filters.brand.length > 0 && !filters.brand.includes(product.brand)) return false;
      if (product.price < filters.priceRange[0] || product.price > filters.priceRange[1]) return false;
      if (filters.discountRange[0] > 0 || filters.discountRange[1] < 100) {
        const discount = product.originalPrice && product.originalPrice > product.price
          ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
          : 0;
        if (discount < filters.discountRange[0] || discount > filters.discountRange[1]) return false;
      }
      if (filters.frameColor.length > 0 && !filters.frameColor.includes(colorFilterNameOf(product))) return false;
      if (filters.shape.length > 0 && !filters.shape.includes(product.shape)) return false;
      if (filters.material.length > 0 && !filters.material.some((m) => product.material.includes(m))) return false;
      if (filters.bridgeSize.length > 0 && !filters.bridgeSize.includes(product.specs.bridgeWidth)) return false;
      return true;
    }));
  }, [framesProducts, filters, searchTerm, offerId]);

  // Ofertas: só com desconto, do maior para o menor; mais vendidos: vendas das lojas; novos: ativados por último
  const listedProducts = useMemo(() => {
    let base = filteredProducts;
    if (urlView?.brand) base = base.filter((p) => p.brand.trim().toLowerCase() === urlView.brand!.toLowerCase());
    if (urlView?.maxPrice) base = base.filter((p) => p.price <= urlView.maxPrice!);
    if (urlView?.gender) {
      const ids = genderProductIds(urlView.gender);
      base = base.filter((p) => ids.has(p.id));
    }
    const bySales = (a: EyewearProduct, b: EyewearProduct) => (a.salesRank ?? 1e9) - (b.salesRank ?? 1e9) || monthSoldOf(b) - monthSoldOf(a);
    if (listMode === 'ofertas') return soldOutLast(base.filter((p) => discountOf(p) > 0).sort((a, b) => discountOf(b) - discountOf(a)));
    if (listMode === 'mais-vendidos') return soldOutLast([...base].sort(bySales));
    if (listMode === 'novos') return soldOutLast([...base].sort((a, b) => (b.activatedAt || '').localeCompare(a.activatedAt || '')));
    // Presentes: os mais vendidos primeiro, depois os com mais desconto
    if (listMode === 'presentes') return soldOutLast([...base].sort((a, b) => bySales(a, b) || (discountOf(b) - discountOf(a))));
    if (urlView?.maxPrice) return soldOutLast([...base].sort((a, b) => b.price - a.price));
    return base;
  }, [filteredProducts, listMode, urlView, monthSoldOf, storeVersion]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.gender.length) count += filters.gender.length;
    if (filters.brand.length) count += filters.brand.length;
    if (filters.priceRange[0] > 0 || filters.priceRange[1] < priceCap) count++;
    if (filters.discountRange[0] > 0 || filters.discountRange[1] < 100) count++;
    if (filters.frameColor.length) count += filters.frameColor.length;
    if (filters.lensColor.length) count += filters.lensColor.length;
    if (filters.shape.length) count += filters.shape.length;
    if (filters.faceShape.length) count += filters.faceShape.length;
    if (filters.material.length) count += filters.material.length;
    if (filters.lensProtection.length) count += filters.lensProtection.length;
    if (filters.bridgeSize.length) count += filters.bridgeSize.length;
    return count;
  }, [filters, priceCap]);

  const clearFilters = () => {
    setShowingTopDiscounts(false);
    setFilters(initialFilters);
  };
  const showTopDiscounts = () => {
    setShowingTopDiscounts(true);
    setFilters({ ...initialFilters, discountRange: [discountPromoThreshold, 100] });
    setSearchQuery('');
    setMobileFiltersOpen(false);
    document.getElementById('catalog-products')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const showAllProducts = () => {
    clearFilters();
    setSearchQuery('');
    setMobileFiltersOpen(false);
    document.getElementById('catalog-products')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const catalogShelves = useMemo(
    () => (showAll
      ? getHomeLists()
        .filter((list) => list.active && list.placement === 'catalog')
        .map((list) => ({ list, items: collapseVariants(resolveHomeList(list, catalogProducts)) }))
        .filter(({ items }) => items.length > 0)
      : []),
    [showAll, catalogProducts, storeVersion],
  );

  const handleChooseProduct = (prod: EyewearProduct) => {
    navigate(productPath(prod));
  };

  // Sidebar Content
  const FilterSidebar = () => (
    <div className="flex flex-col">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-lg font-bold text-[#061748] flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px]">tune</span>
          Filtros
        </h2>
        {activeFilterCount > 0 && (
          <button onClick={clearFilters} className="text-xs text-[#4156b8] hover:underline font-semibold cursor-pointer">
            Limpar ({activeFilterCount})
          </button>
        )}
      </div>

      <div className="mb-6">
        <div className="relative">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#8a8d96] text-[18px]">search</span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={showAll ? 'Buscar produto...' : 'Buscar armação...'}
            className="w-full pl-9 pr-3 py-2.5 text-base sm:text-sm border border-[#eceef0] rounded-lg bg-white focus:outline-none focus:border-[#4156b8] focus:ring-1 focus:ring-[#4156b8]/30 transition-all placeholder:text-[#b0b3ba]"
          />
        </div>
      </div>

      {/* Gender */}
      <FilterSection title="Gênero">
        {GENDER_OPTIONS.map((g) => (
          <CheckboxItem key={g} label={g} checked={filters.gender.includes(g)} onClick={() => toggleFilter('gender', g)} />
        ))}
      </FilterSection>

      {/* Brand */}
      <FilterSection title="Marca">
        {filterOptions.brands.map((b) => (
          <CheckboxItem key={b} label={b} checked={filters.brand.includes(b)} onClick={() => toggleFilter('brand', b)} count={framesProducts.filter(p => p.brand === b).length} />
        ))}
      </FilterSection>

      {/* Price Range */}
      <FilterSection title="Faixa de Preço">
        <div className="px-1">
          <div className="flex items-center justify-between text-xs text-[#45464f] mb-2">
            <span>R$ {filters.priceRange[0]}</span>
            <span>R$ {filters.priceRange[1]}</span>
          </div>
          <input
            type="range"
            min={0}
            max={priceCap}
            step={50}
            value={filters.priceRange[1]}
            onChange={(e) => setFilters(prev => ({ ...prev, priceRange: [prev.priceRange[0], Number(e.target.value)] }))}
            className="w-full accent-[#4156b8] h-1.5 bg-[#eceef0] rounded-lg appearance-none cursor-pointer"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {['Até R$ 700', 'R$ 700 - R$ 900', 'Acima R$ 900'].map((label, i) => {
              const ranges: [number, number][] = [[0, 700], [700, 900], [900, priceCap]];
              const isActive = filters.priceRange[1] === ranges[i][1] || (i === 2 && filters.priceRange[1] >= priceCap);
              return (
                <button
                  key={label}
                  onClick={() => setFilters(prev => ({ ...prev, priceRange: [ranges[i][0], ranges[i][1]] }))}
                  className={`flex-1 whitespace-nowrap px-2 text-[10px] py-1.5 rounded-md border transition-all cursor-pointer ${isActive ? 'bg-[#4156b8] text-white border-[#4156b8]' : 'bg-white text-[#45464f] border-[#eceef0] hover:border-[#4156b8]/50'}`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </FilterSection>

      {/* Discount Range */}
      <FilterSection title="Faixa de Desconto">
        <div className="px-1">
          <div className="flex items-center gap-2 text-xs text-[#45464f] mb-3">
            <label className="flex-1">
              <span className="mb-1 block text-[11px]">De</span>
              <select
                value={filters.discountRange[0]}
                onChange={(e) => setFilters(prev => ({
                  ...prev,
                  discountRange: [Math.min(Number(e.target.value), prev.discountRange[1]), prev.discountRange[1]],
                }))}
                className="w-full rounded-lg border border-[#eceef0] bg-white px-2 py-2 text-xs outline-none focus:border-[#4156b8]"
              >
                {[0, 10, 20, 30, 40, 50, 60, 70, 80, 90].map((value) => (
                  <option key={value} value={value}>{value}%</option>
                ))}
              </select>
            </label>
            <label className="flex-1">
              <span className="mb-1 block text-[11px]">Até</span>
              <select
                value={filters.discountRange[1]}
                onChange={(e) => setFilters(prev => ({
                  ...prev,
                  discountRange: [prev.discountRange[0], Math.max(Number(e.target.value), prev.discountRange[0])],
                }))}
                className="w-full rounded-lg border border-[#eceef0] bg-white px-2 py-2 text-xs outline-none focus:border-[#4156b8]"
              >
                {[10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((value) => (
                  <option key={value} value={value}>{value}%</option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              ['Até 10%', 0, 10],
              ['Até 20%', 0, 20],
              ['Até 30%', 0, 30],
              ['30% a 50%', 30, 50],
              ['Acima de 50%', 50, 100],
            ].map(([label, min, max]) => (
              <button
                key={label as string}
                type="button"
                onClick={() => setFilters(prev => ({ ...prev, discountRange: [min as number, max as number] }))}
                className={`px-2.5 py-1.5 rounded-md border text-[10px] transition-all cursor-pointer ${filters.discountRange[0] === min && filters.discountRange[1] === max ? 'bg-[#4156b8] text-white border-[#4156b8]' : 'bg-white text-[#45464f] border-[#eceef0] hover:border-[#4156b8]/50'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </FilterSection>

      {/* Frame Color */}
      <FilterSection title={showAll ? 'Cor do Produto' : 'Cor da Armação'}>
        {filterOptions.frameColors.map((c) => (
          <CheckboxItem key={c} label={c} swatch={filterOptions.colorHex[c]} checked={filters.frameColor.includes(c)} onClick={() => toggleFilter('frameColor', c)} />
        ))}
      </FilterSection>

      {/* Shape */}
      <FilterSection title="Formato">
        {filterOptions.shapes.map((s) => (
          <CheckboxItem key={s} label={s} checked={filters.shape.includes(s)} onClick={() => toggleFilter('shape', s)} />
        ))}
      </FilterSection>

      {/* Face Shape */}
      <FilterSection title="Formato do Rosto">
        {FACE_SHAPE_OPTIONS.map((f) => (
          <CheckboxItem key={f} label={f} checked={filters.faceShape.includes(f)} onClick={() => toggleFilter('faceShape', f)} />
        ))}
      </FilterSection>

      {/* Material */}
      <FilterSection title="Material">
        {filterOptions.materials.map((m) => (
          <CheckboxItem key={m} label={m} checked={filters.material.includes(m)} onClick={() => toggleFilter('material', m)} />
        ))}
      </FilterSection>

      {/* Bridge Size */}
      <FilterSection title="Tamanho da Ponte">
        {filterOptions.bridgeSizes.map((b) => (
          <CheckboxItem key={b} label={b} checked={filters.bridgeSize.includes(b)} onClick={() => toggleFilter('bridgeSize', b)} />
        ))}
      </FilterSection>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f7f9fb] pb-20">
      {/* Breadcrumb / Navigation Bar (No Hero) */}
      <div className="bg-white border-b border-[#eceef0] py-3 px-4 sm:px-6 md:px-8 lg:px-12 sticky top-16 sm:top-[7rem] z-30">
        <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onNavigateHome}
              className="text-xs font-semibold text-[#4156b8] hover:text-[#061748] transition-colors flex items-center gap-1 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[14px]">arrow_back</span>
              <span>Início</span>
            </button>
            <span className="text-[#c6c5d0]">/</span>
            <h1 className={`sm:text-xl font-bold text-[#061748] ${offerId ? 'line-clamp-2 min-w-0 text-sm leading-tight' : 'truncate text-lg'}`}>{urlView ? urlViewTitle(urlView, offerName) : showAll ? 'Todos os Produtos' : 'Armações de Grau'}</h1>
            {urlView && (
              <button
                type="button"
                onClick={clearListMode}
                className="flex shrink-0 items-center gap-0.5 rounded-full bg-[#eef1fb] px-2.5 py-1 text-[11px] font-bold text-[#4156b8] cursor-pointer"
              >
                Ver todos
                <span className="material-symbols-outlined text-[14px]">close</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-sm text-[#767680] hidden sm:block">
              {listLoading ? 'Carregando produtos…' : <>{listedProducts.length} {listedProducts.length === 1 ? 'produto encontrado' : 'produtos encontrados'}</>}
            </span>
            <button
              className="lg:hidden p-2 bg-[#f2f4f6] rounded-lg text-[#061748]"
              onClick={() => setMobileFiltersOpen(!mobileFiltersOpen)}
            >
              <span className="material-symbols-outlined text-[20px]">tune</span>
            </button>
          </div>
        </div>
        {showAll && !urlView && discountPromoThreshold > 0 && !showingTopDiscounts && (
          <div className="mx-auto mt-3 max-w-[1600px]">
            <button
              type="button"
              onClick={showTopDiscounts}
              className="flex w-full items-center justify-between gap-3 rounded-xl bg-[#061748] px-4 py-3 text-left text-white transition-colors hover:bg-[#10265f] sm:px-5 cursor-pointer"
            >
              <span className="min-w-0">
                <span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-white">Ofertas em destaque</span>
                <span className="mt-0.5 block text-sm font-bold sm:text-base">Confira produtos com {discountPromoThreshold}% OFF ou mais</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#C4D600] px-3 py-2 text-xs font-black text-[#061748] sm:px-4 sm:text-sm">
                Ver ofertas
                <span className="material-symbols-outlined text-base">arrow_forward</span>
              </span>
            </button>
          </div>
        )}
        {showAll && showingTopDiscounts && (
          <div className="mx-auto mt-3 max-w-[1600px]">
            <button
              type="button"
              onClick={showAllProducts}
              className="flex w-full items-center justify-between gap-3 rounded-xl bg-[#061748] px-4 py-3 text-left text-white transition-colors hover:bg-[#10265f] sm:px-5 cursor-pointer"
            >
              <span className="min-w-0">
                <span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-white">Ofertas em destaque</span>
                <span className="mt-0.5 block text-sm font-bold sm:text-base">Produtos com {discountPromoThreshold}% OFF ou mais</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#C4D600] px-3 py-2 text-xs font-black text-[#061748] sm:px-4 sm:text-sm">
                Ver todos os produtos
                <span className="material-symbols-outlined text-base">arrow_back</span>
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Main Content Layout */}
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 md:px-8 py-8">
        <div className="flex gap-6 xl:gap-8 items-start">
          {/* Desktop Sidebar */}
          <aside className="hidden lg:block w-64 xl:w-80 shrink-0 sticky top-28 bg-white rounded-2xl border border-[#eceef0] p-5 xl:p-6 shadow-sm max-h-[calc(100vh-8rem)] overflow-y-auto custom-scrollbar">
            {FilterSidebar()}
          </aside>

          {/* Mobile Filters Drawer */}
          {mobileFiltersOpen && (
            <div className="fixed inset-0 z-50 lg:hidden">
              <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setMobileFiltersOpen(false)} />
              <div className="absolute right-0 top-0 bottom-0 w-[85vw] max-w-80 bg-white shadow-2xl p-6 overflow-y-auto animate-slideInRight">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold text-[#061748]">Filtros</h2>
                  <button onClick={() => setMobileFiltersOpen(false)} className="p-1 text-[#767680]">
                    <span className="material-symbols-outlined">close</span>
                  </button>
                </div>
                {FilterSidebar()}
                <button
                  onClick={() => setMobileFiltersOpen(false)}
                  className="w-full mt-6 bg-[#061748] text-white font-bold py-3 rounded-xl"
                >
                  Ver {listedProducts.length} Resultados
                </button>
              </div>
            </div>
          )}

          {/* Product Grid */}
          <main id="catalog-products" className="flex-1 min-w-0 scroll-mt-48">
            {/* Vitrines do catálogo (lugar "Página Todos os produtos" em /admin/produtos); somem ao buscar/filtrar */}
            {showAll && !urlView && !catalogLoading && !searchTerm.trim() && activeFilterCount === 0 && catalogShelves.length > 0 && (
              <div className="mb-8 flex flex-col gap-8">
                {catalogShelves.map(({ list, items }) => (
                  <HomeShelf
                    key={list.id}
                    variant="row"
                    flush
                    list={list}
                    products={items}
                    pixDiscountPercent={pixDiscountPercent}
                    onSelectProduct={handleChooseProduct}
                    onGoToCheckoutWithProduct={(product) => onSelectProductForCheckout(product, '')}
                  />
                ))}
              </div>
            )}
            {listLoading ? (
              <ProductGridSkeleton className="-mx-2 grid grid-cols-2 sm:mx-0 xl:grid-cols-3 2xl:grid-cols-4 gap-2 sm:gap-4 xl:gap-5" />
            ) : offerId && listedProducts.length === 0 && !searchTerm.trim() && activeFilterCount === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <span className="material-symbols-outlined text-6xl text-[#c6c5d0] mb-4">timer</span>
                <h3 className="text-xl font-bold text-[#061748] mb-2">Esta oferta já terminou</h3>
                <p className="text-[#767680] mb-6">Veja os outros óculos da loja.</p>
                <button onClick={clearListMode} className="px-6 py-2 bg-[#4156b8] text-white rounded-full text-sm font-bold hover:bg-[#3445a0] transition-colors cursor-pointer">
                  Ver todos os produtos
                </button>
              </div>
            ) : listedProducts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <span className="material-symbols-outlined text-6xl text-[#c6c5d0] mb-4">search_off</span>
                <h3 className="text-xl font-bold text-[#061748] mb-2">Nenhum produto encontrado</h3>
                <p className="text-[#767680] mb-6">Tente ajustar os filtros para ver mais resultados.</p>
                <button onClick={clearFilters} className="px-6 py-2 bg-[#4156b8] text-white rounded-full text-sm font-bold hover:bg-[#3445a0] transition-colors cursor-pointer">
                  Limpar Filtros
                </button>
              </div>
            ) : (
              <ProductGrid
                products={listedProducts}
                pixDiscountPercent={pixDiscountPercent}
                onSelectProduct={handleChooseProduct}
                onGoToCheckoutWithProduct={(product) => onSelectProductForCheckout(product, '')}
              />
            )}
          </main>
        </div>
      </div>
    </div>
  );
};