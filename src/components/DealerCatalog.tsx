import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Layers, Search, Sliders, SlidersHorizontal } from 'lucide-react';
import {
  COMPANY_LOGO_URL,
  SHADE_CATALOG,
  SHADE_CATEGORIES,
  applyTradeDiscount,
  getCatalogFabricStats,
} from '../data/catalog';
import { SPECIALTY_PRODUCT_IDS } from '../data/customProductTemplates';
import { matchesShadeAliasSearch } from '../data/shadeAliases';
import { useI18n } from '../i18n/I18nContext';
import type { CustomProductDefinition, ShadeCategory, ShadeProduct } from '../types';
import { isCatalogAllowed } from '../utils/catalogAccess';
import { formatCurrency } from '../utils/formatters';
import { useDebouncedValue } from '../utils/useDebouncedValue';

interface DealerCatalogProps {
  discountPercent?: number;
  customProducts?: CustomProductDefinition[];
  allowedCatalogs?: string[];
  onSelectProduct: (product: ShadeProduct) => void;
  onSelectCustomProduct?: (product: CustomProductDefinition) => void;
  isPreviewOnly?: boolean;
  onRequestSignIn?: () => void;
}

function RollerOpenBracketVisual({ caption }: { caption: string }) {
  return (
    <div className="w-full h-full bg-[#ECEEF1] flex items-center justify-center p-6">
      <svg viewBox="0 0 260 180" className="w-full h-full" role="img" aria-label={caption}>
        <rect x="34" y="16" width="192" height="148" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.2" />
        {/* Window Glass */}
        <rect x="42" y="24" width="176" height="132" fill="#EDF2F7" stroke="#94A3B8" strokeWidth="1" />
        {/* Exposed Roller Tube & Steel Side Brackets (No Pelmet) */}
        <rect x="38" y="22" width="7" height="14" fill="#334155" />
        <rect x="215" y="22" width="7" height="14" fill="#334155" />
        <rect x="45" y="24" width="170" height="11" rx="4" fill="#94A3B8" stroke="#475569" strokeWidth="1" />
        {/* Fabric Drop */}
        <rect x="46" y="35" width="168" height="92" fill="#DCDAD3" fillOpacity="0.92" />
        <rect x="46" y="123" width="168" height="5" fill="#1E293B" />
        {/* Control Chain */}
        <line x1="211" y1="35" x2="211" y2="112" stroke="#334155" strokeWidth="1.2" strokeDasharray="2 2" />
        <text x="130" y="173" textAnchor="middle" fontSize="8" fill="#525C68" fontFamily="JetBrains Mono, monospace">
          {caption}
        </text>
      </svg>
    </div>
  );
}

export function DealerCatalog({
  discountPercent = 0,
  customProducts = [],
  allowedCatalogs,
  onSelectProduct,
  onSelectCustomProduct,
  isPreviewOnly = false,
  onRequestSignIn,
}: DealerCatalogProps) {
  const { t } = useI18n();
  const [selectedCategory, setSelectedCategory] = useState<ShadeCategory | 'All' | 'Custom'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebouncedValue(searchQuery, 150);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const permittedStandardCatalogs = useMemo(
    () => SHADE_CATALOG.filter((item) => isCatalogAllowed(item.id, allowedCatalogs)),
    [allowedCatalogs]
  );

  const permittedCategories = useMemo(
    () =>
      SHADE_CATEGORIES.filter((cat) =>
        permittedStandardCatalogs.some((item) => item.category === cat)
      ),
    [permittedStandardCatalogs]
  );

  const permittedCustomProducts = useMemo(
    () => customProducts.filter((cp) => cp.active && isCatalogAllowed(cp.id, allowedCatalogs)),
    [customProducts, allowedCatalogs]
  );

  useEffect(() => {
    if (
      selectedCategory !== 'All' &&
      selectedCategory !== 'Custom' &&
      !permittedCategories.includes(selectedCategory)
    ) {
      setSelectedCategory('All');
    } else if (selectedCategory === 'Custom' && permittedCustomProducts.length === 0) {
      setSelectedCategory('All');
    }
  }, [selectedCategory, permittedCategories, permittedCustomProducts.length]);

  const activeCustomProducts = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return permittedCustomProducts.filter((cp) => {
      if (selectedCategory !== 'All' && selectedCategory !== 'Custom') return false;
      if (!q) return true;
      return (
        cp.name.toLowerCase().includes(q) ||
        cp.code.toLowerCase().includes(q) ||
        cp.categoryLabel.toLowerCase().includes(q) ||
        cp.description.toLowerCase().includes(q)
      );
    });
  }, [permittedCustomProducts, selectedCategory, debouncedSearch]);

  const filteredProducts = useMemo(() => {
    if (selectedCategory === 'Custom') return [];
    return permittedStandardCatalogs.filter((item) => {
      const matchesCat = selectedCategory === 'All' || item.category === selectedCategory;
      const q = debouncedSearch.trim().toLowerCase();
      if (!q) return matchesCat;
      const localized = t.productCopy[item.id];
      const localizedCat = t.categoryNames[item.category];
      const matchesText =
        item.name.toLowerCase().includes(q) ||
        (localized?.name || '').toLowerCase().includes(q) ||
        item.seriesCode.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        localizedCat.toLowerCase().includes(q) ||
        item.materials.some(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            m.collection.toLowerCase().includes(q) ||
            m.code.toLowerCase().includes(q) ||
            m.shadeCodes.some(
              (sc) => sc.toLowerCase().includes(q) || matchesShadeAliasSearch(sc, q)
            )
        );
      return matchesCat && matchesText;
    });
  }, [permittedStandardCatalogs, selectedCategory, debouncedSearch, t]);

  const getCustomProductImage = (cp: CustomProductDefinition): string => {
    if (cp.id === SPECIALTY_PRODUCT_IDS.CUSTOMIZED_ROLLER) {
      return '/src/assets/images/custom_printed_blind_showcase_1797917725434.jpg';
    }
    if (cp.id === SPECIALTY_PRODUCT_IDS.CURTAIN_TRACK) {
      return '/src/assets/images/curtain_track_arabian_wave_1797917724224.jpg';
    }
    if (cp.id === SPECIALTY_PRODUCT_IDS.HONEYCOMB) {
      return '/src/assets/images/honeycomb_cellular_blind_1797917726411.jpg';
    }
    return '/src/assets/images/interior_room_blinds_backdrop_1796841611585.jpg';
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Compact Hero Header with Search */}
      <div className="relative rounded-xl overflow-hidden border border-white/50 shadow-md bg-[#0F172A]">
        <img
          src="/src/assets/images/portal_hero_livingroom_1797917725023.jpg"
          alt="Luxury living room outfitted with modern roller and zebra window blinds"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#0F172A]/94 via-[#0F172A]/78 to-[#0F172A]/45"
        />
        <div className="relative z-10 px-3.5 py-3 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
          <div className="min-w-0">
            <p className="hidden sm:block text-[11px] font-medium text-blue-200 mb-0.5">
              SSG Window Blinds · {t.catHeaderEyebrow}
            </p>
            <h1 className="text-lg sm:text-2xl font-bold text-white tracking-tight truncate leading-tight">
              {t.catHeaderTitle}
            </h1>
          </div>

          <div className="relative w-full sm:w-72 shrink-0">
            <Search className="w-3.5 h-3.5 text-[#475569] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.catSearchPlaceholder}
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-white/95 dark:bg-slate-900/95 text-[#0F172A] dark:text-slate-100 backdrop-blur-sm border border-white/80 dark:border-slate-700 rounded-full shadow-sm focus:outline-none focus:border-[#2563EB]"
            />
          </div>
        </div>
      </div>

      {/* Category Segmented Controls */}
      {(permittedCategories.length > 0 || permittedCustomProducts.length > 0) && (
        <div className="flex flex-nowrap sm:flex-wrap items-center gap-1 p-1 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/90 dark:border-slate-800 rounded-full w-fit max-w-full overflow-x-auto ssg-no-scrollbar shadow-sm">
          <button
            type="button"
            onClick={() => setSelectedCategory('All')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-full transition-all whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${
              selectedCategory === 'All'
                ? 'bg-[#0F172A] dark:bg-blue-600 text-white shadow-sm'
                : 'text-[#475569] dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            {t.catAllBlinds}
          </button>
          {permittedCategories.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setSelectedCategory(category)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${
                selectedCategory === category
                  ? 'bg-white dark:bg-slate-800 text-[#11161D] dark:text-white shadow-sm'
                  : 'text-[#525C68] dark:text-slate-300 hover:text-[#11161D] dark:hover:text-white'
              }`}
            >
              {t.categoryNames[category]}
            </button>
          ))}
          {permittedCustomProducts.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedCategory('Custom')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${
                selectedCategory === 'Custom'
                  ? 'bg-white dark:bg-slate-800 text-[#1D4ED8] dark:text-blue-400 shadow-sm'
                  : 'text-[#525C68] dark:text-slate-300 hover:text-[#11161D] dark:hover:text-white'
              }`}
            >
              Specialty &amp; Custom Lines ({permittedCustomProducts.length})
            </button>
          )}
        </div>
      )}

      {/* 3-Column Product Grid */}
      {permittedStandardCatalogs.length === 0 && permittedCustomProducts.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-12 text-center">
          <SlidersHorizontal className="w-6 h-6 text-[#525C68] dark:text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-[#11161D] dark:text-white mb-1">
            No catalogs are assigned to your account yet
          </p>
          <p className="text-xs text-[#525C68] dark:text-slate-400">
            Please contact SSG Admin to enable one or more blind catalogs for your dealer account.
          </p>
        </div>
      ) : filteredProducts.length === 0 && activeCustomProducts.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-[#E2E5E9] dark:border-slate-800 rounded-xl p-12 text-center">
          <SlidersHorizontal className="w-6 h-6 text-[#525C68] dark:text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-[#11161D] dark:text-white mb-1">{t.catNoMatchTitle}</p>
          <p className="text-xs text-[#525C68] dark:text-slate-400 mb-4">{t.catNoMatchDesc}</p>
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('All');
              setSearchQuery('');
            }}
            className="px-4 py-2 text-xs font-medium text-white bg-[#11161D] dark:bg-blue-600 rounded-lg cursor-pointer active:scale-[0.98]"
          >
            {t.catResetFilters}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-5">
          {filteredProducts.map((product) => {
            const hasMaterials = product.materials.length > 0;
            const minRate = hasMaterials
              ? Math.min(...product.materials.map((m) => m.ratePerSqFt))
              : 0;
            const maxRate = hasMaterials
              ? Math.max(...product.materials.map((m) => m.ratePerSqFt))
              : 0;
            const imgFailed = !product.imageUrl || failedImages[product.id];
            const copy = t.productCopy[product.id];
            const stats = getCatalogFabricStats(product);

            return (
              <article
                key={product.id}
                className="group bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-[#E2E5E9] dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between shadow-sm hover:shadow-md transition-all duration-200 hover:-translate-y-0.5"
              >
                <div>
                  <div className="relative aspect-[4/3] bg-[#F1F3F5] dark:bg-slate-800 border-b border-[#E2E5E9] dark:border-slate-800 overflow-hidden">
                    {!imgFailed && product.imageUrl ? (
                      <img
                        src={product.imageUrl}
                        alt={`SSG ${copy?.name || product.name}`}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [product.id]: true }))
                        }
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    ) : (
                      <RollerOpenBracketVisual caption={t.catOpenBracketCaption} />
                    )}
                  </div>

                  <div className="p-2.5 sm:p-4">
                    <div className="hidden sm:flex flex-wrap items-center gap-1.5 text-[11px] text-[#64748B] dark:text-slate-400 mb-1.5 font-mono">
                      <span>{product.seriesCode}</span>
                      <span aria-hidden="true">·</span>
                      <span>{t.categoryNames[product.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{copy?.leadTimeDays || product.leadTimeDays}</span>
                    </div>
                    <p className="sm:hidden text-[10px] font-medium text-[#64748B] dark:text-slate-400 mb-0.5 truncate">
                      {t.categoryNames[product.category]} · {copy?.leadTimeDays || product.leadTimeDays}
                    </p>

                    <h3 className="text-xs sm:text-base font-semibold text-[#11161D] dark:text-white mb-1 sm:mb-1.5 leading-snug line-clamp-2">
                      {copy?.name || product.name}
                    </h3>
                    <p className="hidden sm:block text-xs sm:text-sm text-[#525C68] dark:text-slate-400 leading-relaxed mb-3 line-clamp-2">
                      {copy?.shortDesc || product.shortDesc}
                    </p>

                    {/* Fabric Collections & Shade Count Summary */}
                    <div className="hidden sm:block p-2.5 bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E2E8F0] dark:border-slate-700 rounded-lg mb-3 space-y-1">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-[#11161D] dark:text-slate-100">
                        <Layers className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-blue-400 shrink-0" />
                        <span className="tabular-nums truncate">
                          {hasMaterials
                            ? t.catFabricCountSummary(
                                stats.collectionCount,
                                stats.designCount,
                                stats.shadeCount
                              )
                            : t.catAwaitingPriceList}
                        </span>
                      </div>
                      {hasMaterials && (
                        <p className="text-[11px] text-[#64748B] dark:text-slate-400 leading-snug truncate">
                          {stats.collections.join(' · ')}
                        </p>
                      )}
                    </div>

                    {/* Specs Strip */}
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-1 sm:gap-3 text-[11px] sm:text-xs">
                      <div className="min-w-0">
                        <span className="hidden sm:block text-[#64748B] dark:text-slate-400">{t.catWholesaleRate}</span>
                        <span className="font-mono font-semibold text-[#11161D] dark:text-white tabular-nums block truncate">
                          {hasMaterials
                            ? `${formatCurrency(minRate)}–${formatCurrency(maxRate)}${t.catPerSqFt}`
                            : t.catRatePending}
                        </span>
                        {hasMaterials && discountPercent > 0 && (
                          <span className="block font-mono text-[10px] sm:text-[11px] font-semibold text-[#15803D] dark:text-emerald-400 tabular-nums truncate">
                            {formatCurrency(applyTradeDiscount(minRate, discountPercent))}–
                            {formatCurrency(applyTradeDiscount(maxRate, discountPercent))} net
                          </span>
                        )}
                      </div>
                      <div className="hidden sm:block">
                        <span className="text-[#64748B] dark:text-slate-400 block">{t.catMinOrderQty}</span>
                        <span className="font-mono font-semibold text-[#11161D] dark:text-white tabular-nums">
                          {t.catFromUnit(product.baseMoq)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-2.5 pb-2.5 sm:px-4 sm:pb-4">
                  {isPreviewOnly && onRequestSignIn ? (
                    <button
                      type="button"
                      onClick={onRequestSignIn}
                      className="w-full flex items-center justify-center gap-1.5 px-2.5 py-2 sm:px-4 sm:py-2.5 text-[11px] sm:text-xs font-semibold text-[#11161D] dark:text-slate-100 bg-[#F8FAFC] dark:bg-slate-800 hover:bg-[#ECEEF1] dark:hover:bg-slate-700 border border-[#E2E8F0] dark:border-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap active:scale-[0.98]"
                    >
                      <span className="truncate">{t.catSignInToOrder}</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSelectProduct(product)}
                      className="w-full flex items-center justify-center gap-1.5 px-2.5 py-2 sm:px-4 sm:py-2.5 text-[11px] sm:text-xs font-semibold text-white bg-[#0F172A] hover:bg-[#1E293B] dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap active:scale-[0.98]"
                    >
                      <span className="truncate">{t.catConfigureBtn}</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
          {activeCustomProducts.map((cp) => {
            const unitSuffix =
              cp.pricingModel === 'per_running_ft'
                ? '/running ft'
                : cp.pricingModel === 'per_unit'
                  ? '/unit'
                  : t.catPerSqFt;
            const customImgUrl = getCustomProductImage(cp);
            const customImgFailed = failedImages[`cp-${cp.id}`];
            return (
              <article
                key={cp.id}
                className="group bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-[#BFDBFE] dark:border-blue-900/70 rounded-xl overflow-hidden flex flex-col justify-between shadow-sm hover:shadow-md transition-all duration-200 hover:-translate-y-0.5"
              >
                <div>
                  <div className="relative aspect-[4/3] bg-[#EFF6FF] dark:bg-slate-800 border-b border-[#DBEAFE] dark:border-slate-800 overflow-hidden">
                    {!customImgFailed ? (
                      <img
                        src={customImgUrl}
                        alt={`SSG ${cp.name}`}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [`cp-${cp.id}`]: true }))
                        }
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-[#EFF6FF] to-[#DBEAFE] dark:from-slate-800 dark:to-slate-900 flex items-center justify-center p-6">
                        <Sliders className="w-8 h-8 text-[#1D4ED8]/70 dark:text-blue-400" />
                      </div>
                    )}
                  </div>

                  <div className="p-2.5 sm:p-4">
                    <div className="hidden sm:flex flex-wrap items-center gap-1.5 text-[11px] text-[#64748B] dark:text-slate-400 mb-1.5 font-mono">
                      <span className="font-semibold text-[#1D4ED8] dark:text-blue-400">{cp.code}</span>
                      <span aria-hidden="true">·</span>
                      <span>{cp.categoryLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {cp.id === SPECIALTY_PRODUCT_IDS.CUSTOMIZED_ROLLER
                          ? 'GST 5%/18%'
                          : `GST ${cp.gstRate}%`}
                      </span>
                    </div>
                    <p className="sm:hidden text-[10px] font-medium text-[#1D4ED8] dark:text-blue-400 mb-0.5 truncate">
                      {cp.categoryLabel}
                    </p>

                    <h3 className="text-xs sm:text-base font-semibold text-[#11161D] dark:text-white mb-1 sm:mb-1.5 leading-snug line-clamp-2">
                      {cp.name}
                    </h3>
                    <p className="hidden sm:block text-xs sm:text-sm text-[#525C68] dark:text-slate-400 leading-relaxed mb-3 line-clamp-2">
                      {cp.description || 'Custom configured blind or track component.'}
                    </p>

                    {cp.fields.length > 0 && (
                      <div className="hidden sm:block p-2.5 bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E2E8F0] dark:border-slate-700 rounded-lg mb-3 space-y-0.5">
                        <p className="text-xs font-medium text-[#11161D] dark:text-slate-100">
                          {cp.fields.length} Configurable Option{cp.fields.length > 1 ? 's' : ''}
                        </p>
                        <p className="text-[11px] text-[#64748B] dark:text-slate-400 leading-snug truncate">
                          {cp.fields.map((f) => f.label).join(' · ')}
                        </p>
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-1 sm:gap-3 text-[11px] sm:text-xs">
                      <div className="min-w-0">
                        <span className="hidden sm:block text-[#64748B] dark:text-slate-400">{t.catWholesaleRate}</span>
                        <span className="font-mono font-semibold text-[#11161D] dark:text-white tabular-nums block truncate">
                          {formatCurrency(cp.basePrice)} {unitSuffix}
                        </span>
                        {discountPercent > 0 && (
                          <span className="block font-mono text-[10px] sm:text-[11px] font-semibold text-[#15803D] dark:text-emerald-400 tabular-nums truncate">
                            {formatCurrency(applyTradeDiscount(cp.basePrice, discountPercent))} net
                          </span>
                        )}
                      </div>
                      <div className="hidden sm:block">
                        <span className="text-[#64748B] dark:text-slate-400 block">{t.catMinOrderQty}</span>
                        <span className="font-mono font-semibold text-[#11161D] dark:text-white tabular-nums">
                          {t.catFromUnit(cp.moq)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-2.5 pb-2.5 sm:px-4 sm:pb-4">
                  {isPreviewOnly && onRequestSignIn ? (
                    <button
                      type="button"
                      onClick={onRequestSignIn}
                      className="w-full flex items-center justify-center gap-1.5 px-2.5 py-2 sm:px-4 sm:py-2.5 text-[11px] sm:text-xs font-semibold text-[#11161D] dark:text-slate-100 bg-[#F8FAFC] dark:bg-slate-800 hover:bg-[#ECEEF1] dark:hover:bg-slate-700 border border-[#E2E8F0] dark:border-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap active:scale-[0.98]"
                    >
                      <span className="truncate">{t.catSignInToOrder}</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSelectCustomProduct?.(cp)}
                      className="w-full flex items-center justify-center gap-1.5 px-2.5 py-2 sm:px-4 sm:py-2.5 text-[11px] sm:text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer whitespace-nowrap active:scale-[0.98]"
                    >
                      <span className="sm:hidden truncate">Configure</span>
                      <span className="hidden sm:inline truncate">Configure Custom Product</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
