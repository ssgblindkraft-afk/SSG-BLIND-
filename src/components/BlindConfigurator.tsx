import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, Check, Minus, Plus, Ruler, Search, X, ZoomIn } from 'lucide-react';
import {
  DEFAULT_TRANSPORT_SETTINGS,
  MOTORIZED_PELMET_RATE_PER_RUNNING_FT,
  SHADE_CATALOG,
  applyTradeDiscount,
  buildBlindSpecsText,
  calculateLineGst,
  calculateLineWeight,
  calculatePelmetAddonPrice,
  calculateUnitPriceBreakdown,
  calculateWholesaleMoq,
  convertFromInches,
  convertToInches,
  getCatalogFabricStats,
  getGstSlabLabel,
  getMinChargeableSqFt,
  getMotorOption,
  getMotorOptionsForProduct,
  getRemoteOptionsForMotor,
  getRemoteRrpPrice,
  getSplitPartMechanismSides,
} from '../data/catalog';
import { getShadeAliasInfo, matchesShadeAliasSearch } from '../data/shadeAliases';
import { useI18n } from '../i18n/I18nContext';
import type {
  BracketClampType,
  ConfiguredLineItem,
  ControlSide,
  DriveType,
  GstSlab,
  MechanismSide,
  MotorType,
  MountType,
  RemoteType,
  ShadeProduct,
  SplitParts,
  TransportSettings,
  UnitSystem,
  WoodenSlatSize,
} from '../types';
import { getAllowedRollerPelmetOptions, isCatalogAllowed } from '../utils/catalogAccess';
import { formatCurrency, generateSafeId } from '../utils/formatters';
import { resolveShadeImageUrl } from '../utils/shadeImageLookup';
import { BlindSchematic } from './BlindSchematic';

interface BlindConfiguratorProps {
  initialProduct: ShadeProduct;
  allowedCatalogs?: string[];
  discountPercent?: number;
  gstSlab?: GstSlab;
  transportSettings?: TransportSettings;
  shadeImages?: Record<string, string>;
  onAddLineItem: (item: ConfiguredLineItem) => void;
  onBackToCatalog: () => void;
  onOpenDraftPo: () => void;
  draftItemCount: number;
}

export function BlindConfigurator({
  initialProduct,
  allowedCatalogs,
  discountPercent = 0,
  gstSlab = 'auto',
  transportSettings = DEFAULT_TRANSPORT_SETTINGS,
  shadeImages = {},
  onAddLineItem,
  onBackToCatalog,
  onOpenDraftPo,
  draftItemCount,
}: BlindConfiguratorProps) {
  const { t } = useI18n();
  const permittedProducts = useMemo(() => {
    const list = SHADE_CATALOG.filter((p) => isCatalogAllowed(p.id, allowedCatalogs));
    return list.length > 0 ? list : [initialProduct];
  }, [allowedCatalogs, initialProduct]);
  const { allowWithPelmet, allowWithoutPelmet } = getAllowedRollerPelmetOptions(allowedCatalogs);

  const [selectedProductId, setSelectedProductId] = useState(initialProduct.id);
  const [zoomPhoto, setZoomPhoto] = useState<{ code: string; url: string; label?: string } | null>(null);
  const widthRef = useRef<HTMLInputElement | null>(null);
  const heightRef = useRef<HTMLInputElement | null>(null);
  const fabricSearchRef = useRef<HTMLInputElement | null>(null);
  const qtyRef = useRef<HTMLInputElement | null>(null);

  const product = useMemo(
    () =>
      permittedProducts.find((p) => p.id === selectedProductId) ||
      permittedProducts[0] ||
      initialProduct,
    [permittedProducts, selectedProductId, initialProduct]
  );

  useEffect(() => {
    if (product.id === 'roller-ready-with-pelmet' && !allowWithPelmet && allowWithoutPelmet) {
      setSelectedProductId('roller-ready-without-pelmet');
      return;
    }
    if (product.id === 'roller-ready-without-pelmet' && !allowWithoutPelmet && allowWithPelmet) {
      setSelectedProductId('roller-ready-with-pelmet');
      return;
    }
    if (
      Array.isArray(allowedCatalogs) &&
      permittedProducts.length > 0 &&
      !permittedProducts.some((p) => p.id === selectedProductId)
    ) {
      setSelectedProductId(permittedProducts[0].id);
    }
  }, [
    allowedCatalogs,
    permittedProducts,
    selectedProductId,
    product.id,
    allowWithPelmet,
    allowWithoutPelmet,
  ]);

  const [selectedSeries, setSelectedSeries] = useState<string>('ALL');
  const [fabricSearch, setFabricSearch] = useState<string>('');
  const [materialCode, setMaterialCode] = useState(product.materials[0]?.code || '');
  const material = useMemo(
    () => product.materials.find((m) => m.code === materialCode) || product.materials[0],
    [product, materialCode]
  );
  const [selectedShadeCode, setSelectedShadeCode] = useState<string>(
    product.materials[0]?.shadeCodes[0] || product.materials[0]?.code || ''
  );

  const [unitSystem, setUnitSystem] = useState<UnitSystem>('in');
  const [widthInput, setWidthInput] = useState<string>('48');
  const [heightInput, setHeightInput] = useState<string>('64');
  const [withPelmet, setWithPelmet] = useState<boolean>(initialProduct.defaultWithPelmet);
  const mountType: MountType = 'Inside Mount';
  const [driveType, setDriveType] = useState<DriveType>('Manual');
  const [motorType, setMotorType] = useState<MotorType>('3_wire');
  const [remoteType, setRemoteType] = useState<RemoteType>('none');
  const [woodenSlatSize, setWoodenSlatSize] = useState<WoodenSlatSize>('50mm');
  const [bracketType, setBracketType] = useState<BracketClampType>('Ceiling Clamp');
  const [mechanismSide, setMechanismSide] = useState<MechanismSide>('Right');
  const controlSide: ControlSide = driveType === 'Motorized' ? 'Motorized' : mechanismSide;
  const [roomTag, setRoomTag] = useState<string>('');
  const [splitParts, setSplitParts] = useState<SplitParts>(1);
  const [quantity, setQuantity] = useState<number>(1);
  const [justAdded, setJustAdded] = useState(false);

  const isWoodenBlind = product.id === 'wooden-blind' || product.category === 'Wooden Blind';
  const isWoodenMotorized = isWoodenBlind && driveType === 'Motorized';
  const motorOptions = useMemo(
    () => getMotorOptionsForProduct(product.id || product.category),
    [product.id, product.category]
  );
  const selectedMotorOption = useMemo(
    () => getMotorOption(product.id || product.category, motorType),
    [product.id, product.category, motorType]
  );
  const remoteOptions = useMemo(
    () => getRemoteOptionsForMotor(selectedMotorOption.key),
    [selectedMotorOption.key]
  );

  // Ensure selected motor stays valid when switching blind types
  useEffect(() => {
    if (!motorOptions.some((o) => o.key === motorType)) {
      setMotorType(motorOptions[0].key);
    }
  }, [motorOptions, motorType]);

  // Keep remote type valid for selected drive + motor (4-wire has no remote; step control has single/dual only)
  useEffect(() => {
    if (driveType !== 'Motorized' || !selectedMotorOption.requiresRemote) {
      setRemoteType('none');
      return;
    }
    setRemoteType((prev) => {
      if (remoteOptions.some((r) => r.key === prev)) return prev;
      return remoteOptions[0]?.key || 'none';
    });
  }, [driveType, selectedMotorOption.requiresRemote, remoteOptions]);

  const prevProductIdRef = useRef(product.id);

  // Sync material, shade code, series filter, & pelmet default when switching blind system
  useEffect(() => {
    const prevId = prevProductIdRef.current;
    prevProductIdRef.current = product.id;

    const isRollerPelmetSwitch =
      (prevId === 'roller-ready-with-pelmet' && product.id === 'roller-ready-without-pelmet') ||
      (prevId === 'roller-ready-without-pelmet' && product.id === 'roller-ready-with-pelmet');

    if (isRollerPelmetSwitch) {
      setWithPelmet(product.defaultWithPelmet);
      return;
    }

    const firstMat = product.materials[0];
    setSelectedSeries('ALL');
    setFabricSearch('');
    setMaterialCode(firstMat?.code || '');
    setSelectedShadeCode(firstMat?.shadeCodes[0] || firstMat?.code || '');
    setWithPelmet(
      product.id.startsWith('roller-ready')
        ? product.defaultWithPelmet
        : product.id === 'wooden-blind' && driveType === 'Motorized'
          ? false
          : true
    );
    const midW = Math.max(product.minWidthIn, Math.min(product.maxWidthIn, 54));
    const midH = Math.max(product.minHeightIn, Math.min(product.maxHeightIn, 64));
    setWidthInput(String(convertFromInches(midW, unitSystem)));
    setHeightInput(String(convertFromInches(midH, unitSystem)));
  }, [product.id]);

  // Keep selected shade code valid whenever fabric row changes
  useEffect(() => {
    if (!material) {
      if (selectedShadeCode) setSelectedShadeCode('');
      return;
    }
    if (!material.shadeCodes.includes(selectedShadeCode)) {
      setSelectedShadeCode(material.shadeCodes[0] || material.code);
    }
  }, [material, selectedShadeCode]);

  const fabricStats = useMemo(() => getCatalogFabricStats(product), [product]);

  const seriesCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const m of product.materials) {
      map[m.collection] = (map[m.collection] || 0) + 1;
    }
    return map;
  }, [product]);

  const filteredMaterials = useMemo(() => {
    const q = fabricSearch.trim().toLowerCase();
    return product.materials.filter((m) => {
      const matchesSeries = selectedSeries === 'ALL' || m.collection === selectedSeries;
      if (!matchesSeries) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.collection.toLowerCase().includes(q) ||
        m.opacityLabel.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        m.shadeCodes.some(
          (sc) => sc.toLowerCase().includes(q) || matchesShadeAliasSearch(sc, q)
        )
      );
    });
  }, [product.materials, selectedSeries, fabricSearch]);

  function handleSelectMaterial(matCode: string) {
    setMaterialCode(matCode);
    const found = product.materials.find((m) => m.code === matCode);
    if (found && found.shadeCodes.length > 0) {
      // If user searched a specific shade code or alias inside this row, pre-pick that matching shade!
      const q = fabricSearch.trim().toLowerCase();
      const matchedShade = q
        ? found.shadeCodes.find(
            (sc) => sc.toLowerCase().includes(q) || matchesShadeAliasSearch(sc, q)
          )
        : undefined;
      setSelectedShadeCode(matchedShade || found.shadeCodes[0]);
    }
  }

  function handlePelmetToggle(nextWithPelmet: boolean) {
    if (nextWithPelmet && !allowWithPelmet) return;
    if (!nextWithPelmet && !allowWithoutPelmet) return;
    if (product.id === 'roller-ready-with-pelmet' && !nextWithPelmet) {
      setSelectedProductId('roller-ready-without-pelmet');
      return;
    }
    if (product.id === 'roller-ready-without-pelmet' && nextWithPelmet) {
      setSelectedProductId('roller-ready-with-pelmet');
      return;
    }
    setWithPelmet(nextWithPelmet);
  }

  function handleUnitToggle(nextUnit: UnitSystem) {
    if (nextUnit === unitSystem) return;
    const rawW = parseFloat(widthInput);
    const rawH = parseFloat(heightInput);
    const hasW = widthInput.trim() !== '' && Number.isFinite(rawW) && rawW >= 0;
    const hasH = heightInput.trim() !== '' && Number.isFinite(rawH) && rawH >= 0;
    const wIn = hasW ? convertToInches(rawW, unitSystem) : 0;
    const hIn = hasH ? convertToInches(rawH, unitSystem) : 0;
    setUnitSystem(nextUnit);
    if (hasW) setWidthInput(String(convertFromInches(wIn, nextUnit)));
    if (hasH) setHeightInput(String(convertFromInches(hIn, nextUnit)));
  }

  const parsedWidth = parseFloat(widthInput) || 0;
  const hasHeightEntry = heightInput.trim() !== '' && Number.isFinite(parseFloat(heightInput));
  const parsedHeight = hasHeightEntry ? parseFloat(heightInput) : 0;
  const widthInches = convertToInches(parsedWidth, unitSystem);
  const heightInches = convertToInches(parsedHeight, unitSystem);
  const effectiveHeightForCalc = hasHeightEntry ? heightInches : 60;
  const partWidth = parsedWidth / splitParts;
  const partWidthInches = widthInches / splitParts;
  const areaSqFt = Number(Math.max(0, (partWidthInches * heightInches) / 144).toFixed(2));
  const minSqFtRule = getMinChargeableSqFt(product);
  const chargeableSqFt = Math.max(minSqFtRule, areaSqFt);

  const minW = convertFromInches(product.minWidthIn, unitSystem);
  const maxW = convertFromInches(product.maxWidthIn, unitSystem);
  const minH = convertFromInches(product.minHeightIn, unitSystem);
  const maxH = convertFromInches(product.maxHeightIn, unitSystem);

  const widthError =
    !widthInput.trim() ||
    !Number.isFinite(parseFloat(widthInput)) ||
    partWidthInches < product.minWidthIn ||
    partWidthInches > product.maxWidthIn
      ? t.cfgWidthError(minW, maxW, unitSystem)
      : '';
  const heightError =
    !hasHeightEntry ||
    parsedHeight < 0 ||
    heightInches < product.minHeightIn ||
    heightInches > product.maxHeightIn
      ? t.cfgHeightError(minH, maxH, unitSystem)
      : '';

  const moqBreakdown = useMemo(
    () => calculateWholesaleMoq(product, partWidthInches || 48, effectiveHeightForCalc, withPelmet),
    [product, partWidthInches, effectiveHeightForCalc, withPelmet]
  );

  // Auto-bump quantity up when MOQ increases so user isn't stuck on invalid default
  useEffect(() => {
    const minWindowQty = Math.max(1, Math.ceil(moqBreakdown.finalMoq / splitParts));
    setQuantity((prev) => (prev < minWindowQty ? minWindowQty : prev));
  }, [moqBreakdown.finalMoq, splitParts]);

  const pelmetAddonCost = useMemo(
    () => calculatePelmetAddonPrice(product, partWidthInches || 48, effectiveHeightForCalc, true, controlSide),
    [product, partWidthInches, effectiveHeightForCalc, controlSide]
  );

  const activePelmetAddonCost = withPelmet ? pelmetAddonCost : 0;

  const effectiveRemoteType: RemoteType =
    driveType === 'Motorized' && selectedMotorOption.requiresRemote ? remoteType : 'none';
  const effectiveMotorDp =
    driveType === 'Motorized' ? selectedMotorOption.dpPrice : 0;

  const unitPriceBreakdown = useMemo(
    () =>
      calculateUnitPriceBreakdown(
        product,
        material,
        partWidthInches || 48,
        effectiveHeightForCalc,
        withPelmet,
        controlSide,
        effectiveRemoteType,
        selectedMotorOption.key,
        discountPercent
      ),
    [product, material, partWidthInches, effectiveHeightForCalc, withPelmet, controlSide, effectiveRemoteType, selectedMotorOption.key, discountPercent]
  );

  const unitRrpPrice = unitPriceBreakdown.rrpUnitPrice;
  const unitWholesalePrice = unitPriceBreakdown.unitWholesalePrice;

  const safeWindowQty = Number.isFinite(quantity) && quantity >= 1 ? Math.floor(quantity) : 0;
  const totalPieces = safeWindowQty * splitParts;
  const validQuantity = safeWindowQty >= 1 && totalPieces >= moqBreakdown.finalMoq;
  const effectivePieces = validQuantity ? totalPieces : 0;
  const lineRrpTotal = Number((unitRrpPrice * effectivePieces).toFixed(2));
  const lineTotal = Number((unitWholesalePrice * effectivePieces).toFixed(2));
  const gstInfo = useMemo(
    () =>
      calculateLineGst({
        shadeType: product.category,
        controlSide,
        unitWholesalePrice,
        motorRrpPrice: effectiveMotorDp,
        motorDpPrice: effectiveMotorDp,
        discountPercent,
        quantity: validQuantity ? totalPieces : splitParts,
        remoteType: effectiveRemoteType,
        motorType: selectedMotorOption.key,
        gstSlab,
      }),
    [product.category, effectiveMotorDp, selectedMotorOption.key, controlSide, unitWholesalePrice, discountPercent, validQuantity, totalPieces, splitParts, effectiveRemoteType, gstSlab]
  );
  const weightInfo = calculateLineWeight(
    product.category,
    areaSqFt,
    validQuantity ? totalPieces : splitParts,
    transportSettings,
    controlSide
  );
  const canSubmitLine =
    Boolean(material) && !widthError && !heightError && validQuantity;

  const localizedProd = t.productCopy[product.id];
  const localizedCat = t.categoryNames[product.category];

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmitLine || !material) return;

    const customSpecsText = buildBlindSpecsText({
      isWooden: isWoodenBlind,
      woodenSlatSize,
      bracketType,
      controlSide,
      productIdOrCategory: product.id || product.category,
      motorType: selectedMotorOption.key,
      remoteType: effectiveRemoteType,
      withPelmet,
      widthInches: partWidthInches,
    });

    const item: ConfiguredLineItem = {
      localId: generateSafeId('LI'),
      roomTag: roomTag.trim().slice(0, 80),
      shadeType: product.category,
      productId: product.id,
      productName: product.name,
      materialName: `${material.collection} — ${material.name}`,
      materialCode: selectedShadeCode || material.code,
      swatchHex: material.swatchHex,
      unitSystem,
      width: Number(partWidth.toFixed(1)),
      height: Number(parsedHeight.toFixed(1)),
      widthInches: Number(partWidthInches.toFixed(2)),
      heightInches: Number(heightInches.toFixed(2)),
      areaSqFt: Number(chargeableSqFt.toFixed(2)),
      withPelmet,
      pelmetType: withPelmet
        ? isWoodenMotorized
          ? `Motorized Pelmet (₹${MOTORIZED_PELMET_RATE_PER_RUNNING_FT}/r.ft)`
          : product.pelmetName
        : product.noPelmetLabel,
      mountType,
      controlSide,
      mechanismSide,
      calculatedMoq: moqBreakdown.finalMoq,
      moqBreakdown,
      quantity: totalPieces,
      splitParts,
      windowQuantity: safeWindowQty,
      windowWidth: Number(parsedWidth.toFixed(1)),
      windowWidthInches: Number(widthInches.toFixed(2)),
      rrpUnitPrice: unitRrpPrice,
      discountPercent,
      unitWholesalePrice,
      lineTotal,
      blindGstRate: gstInfo.blindGstRate,
      blindGstAmount: gstInfo.blindGstAmount,
      motorUnitPrice: gstInfo.motorUnitPrice,
      motorGstAmount: gstInfo.motorGstAmount,
      gstAmount: gstInfo.gstAmount,
      lineTotalWithGst: gstInfo.lineTotalWithGst,
      unitWeightGrams: weightInfo.unitWeightGrams,
      lineWeightKg: weightInfo.lineWeightKg,
      ...(effectiveRemoteType !== 'none' ? { remoteType: effectiveRemoteType } : {}),
      ...(driveType === 'Motorized'
        ? { motorType: selectedMotorOption.key, motorRrpPrice: selectedMotorOption.dpPrice }
        : {}),
      ...(isWoodenBlind ? { woodenSlatSize, bracketType } : {}),
      ...(customSpecsText ? { customSpecsText } : {}),
    };

    onAddLineItem(item);
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 2600);
  }

  return (
    <div className="space-y-6">
      {/* Sub-Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E2E5E9]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToCatalog}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#525C68] hover:text-[#11161D] bg-white border border-[#E2E5E9] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t.cfgBackToCatalogue}</span>
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-mono text-[#525C68]">
                {product.seriesCode} · {localizedCat} ·{' '}
                {t.catFabricCountSummary(
                  fabricStats.collectionCount,
                  fabricStats.designCount,
                  fabricStats.shadeCount
                )}
              </p>
              <span className="px-2 py-0.5 text-[11px] font-mono font-bold bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0] rounded">
                Discount: {discountPercent}% RRP
              </span>
              <span className="px-2 py-0.5 text-[11px] font-mono font-bold bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] rounded">
                GST: {getGstSlabLabel(gstSlab)}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-semibold text-[#11161D] tracking-tight">
              {t.cfgTitle}
            </h1>
          </div>
        </div>

        {draftItemCount > 0 && (
          <button
            type="button"
            onClick={onOpenDraftPo}
            className="px-4 py-2 text-xs font-medium text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {t.cfgReviewDraftPo(draftItemCount)}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Schematic + MOQ + RRP Summary */}
        <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-6">
          <BlindSchematic
            category={product.category}
            width={parsedWidth}
            height={parsedHeight}
            unitSystem={unitSystem}
            widthInches={widthInches}
            heightInches={heightInches}
            swatchHex={material?.swatchHex || '#DCDAD3'}
            withPelmet={withPelmet}
            mountType={mountType}
            controlSide={controlSide}
            mechanismSide={mechanismSide}
            splitParts={splitParts}
          />

          {/* Wholesale MOQ Calculation Breakdown */}
          <div className="bg-white border border-[#E2E5E9] rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-[#11161D]">
                {t.cfgMoqTitle}
              </h2>
              <span className="font-mono text-sm font-semibold text-[#1D4ED8] tabular-nums">
                {t.cfgMinUnits(moqBreakdown.finalMoq)}
              </span>
            </div>

            <div className="space-y-2 text-xs border-t border-[#E2E5E9] pt-3">
              <div className="flex items-center justify-between text-[#525C68] gap-2">
                <span>{t.cfgBaseMoqLabel(localizedCat)}</span>
                <span className="font-mono text-[#11161D] tabular-nums shrink-0">
                  {moqBreakdown.baseCategoryMoq} {t.cfgUnitsWord(moqBreakdown.baseCategoryMoq)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[#525C68] gap-2">
                <span>
                  {moqBreakdown.dimensionAdjustment > 0
                    ? t.cfgDimensionMicro
                    : t.cfgDimensionStandard}
                </span>
                <span className="font-mono text-[#11161D] tabular-nums shrink-0">
                  +{moqBreakdown.dimensionAdjustment} {t.cfgUnitsWord(moqBreakdown.dimensionAdjustment)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[#525C68] gap-2">
                <span>{withPelmet ? t.cfgPelmetWithRule : t.cfgPelmetWithoutRule}</span>
                <span className="font-mono text-[#11161D] tabular-nums shrink-0">
                  +{moqBreakdown.pelmetAdjustment} {t.cfgUnitsWord(moqBreakdown.pelmetAdjustment)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[#E2E5E9] font-semibold text-[#11161D] gap-2">
                <span>{t.cfgCalculatedMoqLabel}</span>
                <span className="font-mono tabular-nums shrink-0">
                  {moqBreakdown.finalMoq} {t.cfgUnitsWord(moqBreakdown.finalMoq)}
                </span>
              </div>
            </div>
          </div>

          {/* RRP Pricing Summary */}
          <div className="bg-white border border-[#E2E5E9] rounded-xl p-5 space-y-2 text-xs">
            <div className="flex items-center justify-between text-[#525C68]">
              <span>
                {minSqFtRule > 1 ? `${t.cfgBillableArea} (min ${minSqFtRule} ${t.cfgSqFt})` : t.cfgBillableArea}
              </span>
              <span className="font-mono text-[#11161D] tabular-nums">
                {chargeableSqFt.toFixed(2)} {t.cfgSqFt}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#525C68]">
              <span>
                {t.cfgMaterialRate} {selectedShadeCode ? `(${selectedShadeCode})` : ''}
              </span>
              <span className="font-mono text-[#11161D] tabular-nums">
                {material ? `${formatCurrency(material.ratePerSqFt)} / ${t.cfgSqFt}` : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#525C68]">
              <span>
                {t.cfgPelmetSelectionRow(withPelmet)}
                {withPelmet && product.pelmetRatePerSqFt
                  ? ` (+${formatCurrency(
                      discountPercent > 0
                        ? applyTradeDiscount(product.pelmetRatePerSqFt, discountPercent)
                        : product.pelmetRatePerSqFt
                    )}/${t.cfgSqFt}${discountPercent > 0 ? ' net' : ''})`
                  : ''}
              </span>
              <span className="font-mono text-[#11161D] tabular-nums">
                {withPelmet ? `+${formatCurrency(activePelmetAddonCost)}` : formatCurrency(0)}
              </span>
            </div>
            {material && (
              <div className="flex items-center justify-between text-[#1D4ED8] bg-[#EFF6FF]/80 border border-[#BFDBFE] rounded-md px-2 py-1 font-medium">
                <span>
                  Effective Rate / {t.cfgSqFt} ({withPelmet ? t.qoPelmetWith : t.qoPelmetWithout})
                </span>
                <span className="font-mono font-bold tabular-nums">
                  {(() => {
                    const baseRate = discountPercent > 0
                      ? applyTradeDiscount(material.ratePerSqFt, discountPercent)
                      : material.ratePerSqFt;
                    const pelmetSqFtRate =
                      withPelmet && product.pelmetRatePerSqFt
                        ? discountPercent > 0
                          ? applyTradeDiscount(product.pelmetRatePerSqFt, discountPercent)
                          : product.pelmetRatePerSqFt
                        : withPelmet && chargeableSqFt > 0 && activePelmetAddonCost > 0
                          ? Number(
                              (
                                (discountPercent > 0
                                  ? applyTradeDiscount(activePelmetAddonCost, discountPercent)
                                  : activePelmetAddonCost) / chargeableSqFt
                              ).toFixed(2)
                            )
                          : 0;
                    const totalSqFtRate = Number((baseRate + pelmetSqFtRate).toFixed(2));
                    return pelmetSqFtRate > 0
                      ? `${formatCurrency(totalSqFtRate)}/${t.cfgSqFt} (${formatCurrency(baseRate)} + ${formatCurrency(pelmetSqFtRate)})`
                      : `${formatCurrency(totalSqFtRate)}/${t.cfgSqFt}`;
                  })()}
                </span>
              </div>
            )}
            {controlSide === 'Motorized' && (
              <div className="flex items-center justify-between text-[#525C68]">
                <span>{selectedMotorOption.label} (DP)</span>
                <span className="font-mono font-semibold text-[#11161D] tabular-nums">
                  +{formatCurrency(selectedMotorOption.dpPrice)} DP
                </span>
              </div>
            )}
            {controlSide === 'Motorized' && !selectedMotorOption.requiresRemote && (
              <div className="flex items-center justify-between text-amber-700">
                <span>{t.cfgRemoteLabel}</span>
                <span className="font-mono font-semibold">Not included</span>
              </div>
            )}
            {controlSide === 'Motorized' && effectiveRemoteType !== 'none' && (
              <div className="flex items-center justify-between text-[#525C68]">
                <span>
                  {selectedMotorOption.isStepControl ? 'Step Control Remote' : t.cfgRemoteLabel} (
                  {effectiveRemoteType === 'single'
                    ? 'Single Channel'
                    : effectiveRemoteType === 'dual'
                      ? 'Double Channel'
                      : t.cfgRemoteMulti}
                  )
                </span>
                <span className="font-mono text-[#11161D] tabular-nums">
                  +{formatCurrency(getRemoteRrpPrice(effectiveRemoteType, selectedMotorOption.key))}
                </span>
              </div>
            )}
            {isWoodenBlind && (
              <div className="flex items-center justify-between text-[#525C68]">
                <span>Wooden Specs</span>
                <span className="font-mono text-[#11161D]">
                  {woodenSlatSize} · {bracketType}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between pt-2 border-t border-[#E2E5E9] text-xs font-medium text-[#525C68]">
              <span>{t.cfgUnitWholesalePrice}</span>
              <span className="font-mono text-[#11161D] tabular-nums">
                {formatCurrency(unitRrpPrice)}
              </span>
            </div>
            {discountPercent > 0 && (
              <>
                <div className="flex items-center justify-between text-xs font-medium text-[#15803D]">
                  <span>{t.cfgTradeDiscountRow(discountPercent)}</span>
                  <span className="font-mono tabular-nums">
                    -{formatCurrency(Number((unitRrpPrice - unitWholesalePrice).toFixed(2)))}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#E2E5E9] text-sm font-semibold text-[#11161D]">
                  <span>{t.cfgNetWholesalePrice}</span>
                  <span className="font-mono tabular-nums">{formatCurrency(unitWholesalePrice)}</span>
                </div>
              </>
            )}
            <div className="flex items-center justify-between text-[#525C68]">
              <span>
                {gstInfo.blindGstRate === 9
                  ? t.gstSlabBadge(9)
                  : gstInfo.motorUnitPrice > 0 && gstInfo.blindGstRate === 5
                    ? t.gstSplitMotorBadge(gstInfo.blindGstRate)
                    : t.gstSlabBadge(gstInfo.motorUnitPrice > 0 ? 18 : gstInfo.blindGstRate)}
              </span>
              <span className="font-mono text-[#11161D] tabular-nums">
                +{formatCurrency(validQuantity ? gstInfo.gstAmount : 0)}
              </span>
            </div>
            <p className="text-[11px] text-[#525C68] pt-1 leading-relaxed">
              {product.id === 'wooden-blind'
                ? t.cfgWoodenRrpDisclaimer
                : product.id === 'zebra-blind'
                  ? t.cfgZebraRrpDisclaimer
                  : product.id === 'roman-blind'
                    ? t.cfgRomanRrpDisclaimer
                    : t.cfgRollerRrpDisclaimer}
            </p>
          </div>
        </div>

        {/* Right Column: Configuration Controls */}
        <form
          onSubmit={handleAdd}
          className="lg:col-span-7 bg-white border border-[#E2E5E9] rounded-xl p-6 sm:p-8 space-y-7"
        >
          {/* 1. Shade System & Room Tag */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-medium text-[#11161D] mb-1.5">
                {t.cfgShadeSystem}
              </label>
              <select
                value={product.id}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D4D8DF] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              >
                {permittedProducts.map((p) => {
                  const st = getCatalogFabricStats(p);
                  return (
                    <option key={p.id} value={p.id}>
                      {t.productCopy[p.id]?.name || p.name} ({st.designCount} / {st.shadeCount})
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#11161D] mb-1.5">
                {t.cfgRoomTag}
              </label>
              <input
                type="text"
                maxLength={80}
                value={roomTag}
                onChange={(e) => setRoomTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    widthRef.current?.focus();
                  }
                }}
                placeholder={t.cfgRoomTagPlaceholder}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D4D8DF] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          {/* 2. Custom Window Dimensions (in or cm) */}
          <div className="pt-5 border-t border-[#E2E5E9]">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2">
                <Ruler className="w-4 h-4 text-[#1D4ED8]" />
                <span className="text-sm font-semibold text-[#11161D]">
                  {t.cfgDimensionsTitle}
                </span>
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#ECEEF1] rounded-lg">
                <button
                  type="button"
                  onClick={() => handleUnitToggle('in')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    unitSystem === 'in'
                      ? 'bg-white text-[#11161D] shadow-sm'
                      : 'text-[#525C68] hover:text-[#11161D]'
                  }`}
                >
                  {t.cfgInchesBtn}
                </button>
                <button
                  type="button"
                  onClick={() => handleUnitToggle('cm')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    unitSystem === 'cm'
                      ? 'bg-white text-[#11161D] shadow-sm'
                      : 'text-[#525C68] hover:text-[#11161D]'
                  }`}
                >
                  {t.cfgCmBtn}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-[#11161D]">
                    {t.cfgWidthLabel(unitSystem)}
                  </label>
                  <span className="text-xs font-mono text-[#525C68] tabular-nums">
                    {t.cfgRangeLabel(minW, maxW, unitSystem)}
                  </span>
                </div>
                <input
                  ref={widthRef}
                  type="number"
                  step="0.1"
                  required
                  value={widthInput}
                  onChange={(e) => setWidthInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      heightRef.current?.focus();
                    }
                  }}
                  className={`w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border rounded-lg focus:outline-none ${
                    widthError
                      ? 'border-[#B91C1C] focus:border-[#B91C1C]'
                      : 'border-[#D4D8DF] focus:border-[#1D4ED8]'
                  }`}
                />
                {widthError && (
                  <p className="text-xs text-[#B91C1C] mt-1">{widthError}</p>
                )}
                {!widthError && partWidthInches > 120 && (
                  <div className="mt-2 p-2.5 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                    <div className="text-xs text-amber-800 leading-relaxed">
                      <strong>Wide Blind Advisory:</strong> Width exceeds 120 inches (up to 400" supported). We recommend splitting this blind into 2, 3, or 4 parts for smooth operation and safe transit.
                    </div>
                  </div>
                )}
                {!widthError && splitParts > 1 && partWidth > 0 && (
                  <p className="text-xs font-mono text-[#1D4ED8] mt-1 tabular-nums">
                    {t.cfgPerPartWidthNote(partWidth.toFixed(1), unitSystem, splitParts)}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-[#11161D]">
                    {t.cfgHeightLabel(unitSystem)}
                  </label>
                  <span className="text-xs font-mono text-[#525C68] tabular-nums">
                    {t.cfgRangeLabel(minH, maxH, unitSystem)}
                  </span>
                </div>
                <input
                  ref={heightRef}
                  type="number"
                  step="0.1"
                  required
                  value={heightInput}
                  onChange={(e) => setHeightInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (fabricSearchRef.current) fabricSearchRef.current.focus();
                      else qtyRef.current?.focus();
                    }
                  }}
                  className={`w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border rounded-lg focus:outline-none ${
                    heightError
                      ? 'border-[#B91C1C] focus:border-[#B91C1C]'
                      : 'border-[#D4D8DF] focus:border-[#1D4ED8]'
                  }`}
                />
                {heightError && (
                  <p className="text-xs text-[#B91C1C] mt-1">{heightError}</p>
                )}
              </div>
            </div>
          </div>

          {/* 3. Fabric Series, Design & Exact Shade Number Picker (RRP) */}
          <div className="pt-5 border-t border-[#E2E5E9] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-sm font-semibold text-[#11161D]">
                {t.cfgMaterialSelectionTitle}
              </label>
              <span className="text-xs font-mono text-[#1D4ED8] tabular-nums">
                {product.materials.length > 0
                  ? t.catFabricCountSummary(
                      fabricStats.collectionCount,
                      fabricStats.designCount,
                      fabricStats.shadeCount
                    )
                  : t.catRatePending}
              </span>
            </div>

            {product.materials.length === 0 || !material ? (
              <div className="p-5 bg-[#F6F7F8] border border-dashed border-[#CBD5E1] rounded-lg space-y-1">
                <p className="text-xs font-semibold text-[#11161D]">{t.cfgNoPriceListTitle}</p>
                <p className="text-xs text-[#525C68] leading-relaxed">{t.cfgNoPriceListDesc}</p>
              </div>
            ) : (
              <>
                {/* Series Filter Bar + Shade Code Search */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#ECEEF1] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setSelectedSeries('ALL')}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        selectedSeries === 'ALL'
                          ? 'bg-white text-[#11161D] shadow-sm'
                          : 'text-[#525C68] hover:text-[#11161D]'
                      }`}
                    >
                      {t.cfgAllSeries(product.materials.length)}
                    </button>
                    {fabricStats.collections.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => setSelectedSeries(col)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          selectedSeries === col
                            ? 'bg-white text-[#11161D] shadow-sm'
                            : 'text-[#525C68] hover:text-[#11161D]'
                        }`}
                      >
                        {col} ({seriesCounts[col]})
                      </button>
                    ))}
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#525C68] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={fabricSearchRef}
                      type="text"
                      value={fabricSearch}
                      onChange={(e) => setFabricSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          qtyRef.current?.focus();
                        }
                      }}
                      placeholder={t.cfgFabricSearchPlaceholder}
                      className="w-full pl-9 pr-3.5 py-2 text-xs bg-white border border-[#D4D8DF] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>

                {/* Fabric Design Rows */}
                <div className="max-h-72 overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {filteredMaterials.map((mat) => {
                    const active = mat.code === material.code;
                    const designThumbUrl = resolveShadeImageUrl(
                      shadeImages,
                      mat.shadeCodes[0],
                      mat.code
                    );
                    return (
                      <button
                        key={mat.code}
                        type="button"
                        onClick={() => handleSelectMaterial(mat.code)}
                        className={`flex items-start gap-3 p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#1D4ED8] bg-[#EFF6FF]/60'
                            : 'border-[#E2E5E9] bg-white hover:border-[#CBD5E1]'
                        }`}
                      >
                        {designThumbUrl ? (
                          <img
                            src={designThumbUrl}
                            alt={mat.name}
                            loading="lazy"
                            decoding="async"
                            className="w-9 h-9 rounded object-cover border border-black/15 shrink-0 mt-0.5 bg-white"
                          />
                        ) : (
                          <span
                            className="w-6 h-6 rounded border border-black/15 shrink-0 mt-0.5"
                            style={{ backgroundColor: mat.swatchHex }}
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#11161D] truncate">
                              {mat.name}
                            </span>
                            <span className="text-xs font-mono font-semibold text-[#11161D] tabular-nums shrink-0">
                              {t.catRrpBadge} {formatCurrency(mat.ratePerSqFt)}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#525C68] mt-0.5 truncate">
                            {mat.collection} · {mat.opacityLabel} ({mat.shadeCodes.length})
                          </div>
                          <div className="text-[11px] font-mono text-[#525C68] mt-1 truncate">
                            {mat.shadeCodes.slice(0, 4).join(', ')}
                            {mat.shadeCodes.length > 4 ? ` +${mat.shadeCodes.length - 4}` : ''}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Exact Shade Number Picker for Selected Fabric Design */}
                <div className="p-4 bg-[#F6F7F8] border border-[#E2E5E9] rounded-lg space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#11161D]">
                      {t.cfgShadeCodesTitle(material.name, material.shadeCodes.length)}
                    </span>
                    <span className="text-xs font-mono text-[#1D4ED8]">
                      {t.cfgSelectedShadeLabel} <strong>{selectedShadeCode}</strong> ·{' '}
                      {t.catRrpBadge} {formatCurrency(material.ratePerSqFt)} {t.catPerSqFt}
                    </span>
                  </div>

                  {(() => {
                    const selectedPhotoUrl = resolveShadeImageUrl(
                      shadeImages,
                      selectedShadeCode,
                      material.code
                    );
                    if (!selectedPhotoUrl) return null;
                    return (
                      <div className="flex items-center gap-3 p-2.5 bg-white border border-[#BFDBFE] rounded-lg">
                        <button
                          type="button"
                          onClick={() =>
                            setZoomPhoto({
                              code: selectedShadeCode,
                              url: selectedPhotoUrl,
                              label: `${material.collection} — ${material.name}`,
                            })
                          }
                          className="relative group w-20 h-20 rounded-lg overflow-hidden border border-[#CBD5E1] shrink-0 bg-white cursor-pointer"
                          title="Click to zoom catalogue photo"
                        >
                          <img
                            src={selectedPhotoUrl}
                            alt={selectedShadeCode}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                            <ZoomIn className="w-5 h-5 text-white" />
                          </span>
                        </button>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="text-xs font-semibold text-[#11161D]">
                            Catalogue Photo · <span className="font-mono text-[#1D4ED8]">{selectedShadeCode}</span>
                            {(() => {
                              const alias = getShadeAliasInfo(selectedShadeCode);
                              if (!alias) return null;
                              const tags = [alias.colorName, alias.catalogueCode ? `Cat: ${alias.catalogueCode}` : ''].filter(Boolean);
                              return (
                                <span className="ml-1.5 text-[11px] font-normal text-[#525C68]">
                                  ({tags.join(' · ')})
                                </span>
                              );
                            })()}
                          </div>
                          <div className="text-[11px] text-[#525C68]">
                            {material.collection} — {material.name}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setZoomPhoto({
                                code: selectedShadeCode,
                                url: selectedPhotoUrl,
                                label: `${material.collection} — ${material.name}`,
                              })
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                          >
                            <ZoomIn className="w-3 h-3" />
                            <span>View Larger Photo</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="flex flex-wrap gap-1.5">
                    {material.shadeCodes.map((sc) => {
                      const activeShade = sc === selectedShadeCode;
                      const scPhotoUrl = resolveShadeImageUrl(shadeImages, sc, material.code);
                      const alias = getShadeAliasInfo(sc);
                      return (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => setSelectedShadeCode(sc)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono rounded border transition-colors cursor-pointer ${
                            activeShade
                              ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                              : 'bg-white text-[#11161D] border-[#D4D8DF] hover:border-[#1D4ED8]'
                          }`}
                        >
                          {scPhotoUrl && (
                            <img
                              src={scPhotoUrl}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              className="w-4 h-4 rounded-sm object-cover border border-black/15 shrink-0"
                            />
                          )}
                          <span>{sc}</span>
                          {alias && (
                            <span
                              className={`text-[10px] font-sans ${
                                activeShade ? 'text-white/85' : 'text-[#525C68]'
                              }`}
                            >
                              {alias.catalogueCode && alias.catalogueCode !== sc
                                ? `(${alias.colorName} · ${alias.catalogueCode})`
                                : `(${alias.colorName})`}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* 4. Pelmet Selection — Shown for Roller Blinds (manual ₹60/sq.ft) and ONLY for Wooden Motorized Blinds (₹325/r.ft + GST) */}
          {(product.id.startsWith('roller-ready') || isWoodenMotorized) && (
            <div className="pt-5 border-t border-[#E2E5E9]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label className="block text-sm font-semibold text-[#11161D]">
                  {isWoodenMotorized ? 'Motorized Pelmet Option' : t.cfgHeadrailFinishTitle}
                </label>
                {isWoodenMotorized && (
                  <span className="text-xs font-mono font-semibold text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 rounded">
                    ₹{MOTORIZED_PELMET_RATE_PER_RUNNING_FT} / running ft (+ GST)
                  </span>
                )}
              </div>
              <p className="text-xs text-[#525C68] mb-3">
                {isWoodenMotorized
                  ? `Optional pelmet box for motorized wooden blinds charged at ₹${MOTORIZED_PELMET_RATE_PER_RUNNING_FT} per running foot of width (+ GST).`
                  : t.cfgHeadrailFinishDesc}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={product.id.startsWith('roller-ready') && !allowWithPelmet}
                  onClick={() => handlePelmetToggle(true)}
                  className={`p-4 rounded-lg border text-left transition-colors ${
                    product.id.startsWith('roller-ready') && !allowWithPelmet
                      ? 'border-[#E2E5E9] bg-[#F6F7F8] opacity-55 cursor-not-allowed'
                      : withPelmet
                        ? 'border-[#1D4ED8] bg-[#EFF6FF]/60 cursor-pointer'
                        : 'border-[#E2E5E9] bg-white hover:border-[#CBD5E1] cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-semibold text-[#11161D]">{t.cfgWithPelmet}</span>
                    <span className="text-xs font-mono font-semibold text-[#1D4ED8] tabular-nums">
                      {product.id.startsWith('roller-ready') && !allowWithPelmet
                        ? 'Not enabled'
                        : isWoodenMotorized
                          ? `+${formatCurrency(MOTORIZED_PELMET_RATE_PER_RUNNING_FT)} / r.ft`
                          : product.pelmetRatePerSqFt
                            ? `+${formatCurrency(product.pelmetRatePerSqFt)} ${t.catPerSqFt}`
                            : `+${formatCurrency(product.pelmetPricePerUnit)}`}
                    </span>
                  </div>
                  <p className="text-xs text-[#525C68]">
                    {isWoodenMotorized
                      ? `${((partWidthInches || 48) / 12).toFixed(2)} r.ft width = +${formatCurrency(pelmetAddonCost)} (+ GST)`
                      : localizedProd?.pelmetName || product.pelmetName}
                  </p>
                  <p className="text-xs font-mono text-[#525C68] mt-1.5">{t.cfgAvailableFromOne}</p>
                </button>

                <button
                  type="button"
                  disabled={product.id.startsWith('roller-ready') && !allowWithoutPelmet}
                  onClick={() => handlePelmetToggle(false)}
                  className={`p-4 rounded-lg border text-left transition-colors ${
                    product.id.startsWith('roller-ready') && !allowWithoutPelmet
                      ? 'border-[#E2E5E9] bg-[#F6F7F8] opacity-55 cursor-not-allowed'
                      : !withPelmet
                        ? 'border-[#1D4ED8] bg-[#EFF6FF]/60 cursor-pointer'
                        : 'border-[#E2E5E9] bg-white hover:border-[#CBD5E1] cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-semibold text-[#11161D]">{t.cfgWithoutPelmet}</span>
                    <span className="text-xs font-mono font-semibold text-[#525C68] tabular-nums">
                      {product.id.startsWith('roller-ready') && !allowWithoutPelmet ? 'Not enabled' : formatCurrency(0)}
                    </span>
                  </div>
                  <p className="text-xs text-[#525C68]">{localizedProd?.noPelmetLabel || product.noPelmetLabel}</p>
                  <p className="text-xs font-mono text-[#525C68] mt-1.5">{t.cfgAvailableFromOne}</p>
                </button>
              </div>
            </div>
          )}

          {/* 4b. Wooden Blinds Slat Size & Bracket Clamp Selection */}
          {isWoodenBlind && (
            <div className="pt-5 border-t border-[#E2E5E9] grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#11161D] mb-1.5">
                  Wooden Slat Size
                </label>
                <div className="h-[42px] px-3 bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-[#1D4ED8]">
                    50mm Slat
                  </span>
                  <span className="text-[10px] font-semibold text-[#1E40AF] uppercase tracking-wide">
                    Standard
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#11161D] mb-1.5">
                  Bracket / Clamp Type
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#ECEEF1] rounded-lg h-[42px]">
                  {(['Ceiling Clamp', 'Wall Clamp'] as BracketClampType[]).map((bt) => (
                    <button
                      key={bt}
                      type="button"
                      onClick={() => setBracketType(bt)}
                      className={`text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        bracketType === bt
                          ? 'bg-white text-[#1D4ED8] shadow-sm'
                          : 'text-[#525C68] hover:text-[#11161D]'
                      }`}
                    >
                      {bt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 5. Control Drive, Left/Right Side, Blind Parts & Wholesale Qty + Total Pieces */}
          <div className="pt-5 border-t border-[#E2E5E9] space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#11161D] mb-1.5">
                  {t.cfgControlDrive}
                </label>
                <select
                  value={driveType}
                  onChange={(e) => {
                    const nextDrive = e.target.value as DriveType;
                    setDriveType(nextDrive);
                    if (isWoodenBlind && nextDrive === 'Motorized') {
                      setWithPelmet(false);
                    }
                  }}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-[#D4D8DF] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                >
                  <option value="Manual">{t.cfgManualDrive}</option>
                  <option value="Motorized">
                    {t.cfgMotorisedWithPrice(`${formatCurrency(motorOptions[0]?.dpPrice ?? product.motorPricePerUnit)} DP`)}+
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#11161D] mb-1.5">
                  {t.cfgMechanismSide}
                </label>
                {splitParts > 1 ? (
                  <div
                    className="h-[42px] px-2.5 bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg flex items-center justify-between gap-2"
                    title="Auto-assigned chain side per split part"
                  >
                    <span className="text-[11px] font-semibold text-[#1E3A8A] shrink-0">
                      Auto
                    </span>
                    <div className="flex items-center gap-1 font-mono text-[11px] font-bold text-[#1D4ED8] tabular-nums">
                      {getSplitPartMechanismSides(splitParts, mechanismSide).map((s, idx) => (
                        <span
                          key={idx}
                          className="px-1.5 py-0.5 bg-white border border-[#BFDBFE] rounded"
                        >
                          {idx + 1}:{s === 'Left' ? 'L' : 'R'}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-1 p-1 bg-[#ECEEF1] rounded-lg h-[42px]">
                    <button
                      type="button"
                      onClick={() => setMechanismSide('Left')}
                      className={`text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        mechanismSide === 'Left'
                          ? 'bg-white text-[#11161D] shadow-sm font-semibold'
                          : 'text-[#525C68] hover:text-[#11161D]'
                      }`}
                    >
                      {t.cfgSideLeft}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMechanismSide('Right')}
                      className={`text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        mechanismSide === 'Right'
                          ? 'bg-white text-[#11161D] shadow-sm font-semibold'
                          : 'text-[#525C68] hover:text-[#11161D]'
                      }`}
                    >
                      {t.cfgSideRight}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {driveType === 'Motorized' && (
              <div className="p-3.5 bg-[#EFF6FF]/60 border border-[#BFDBFE] rounded-lg space-y-3.5">
                {/* Motor Type Selection */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#11161D]">
                      Select {isWoodenBlind ? 'Wooden' : product.category.toLowerCase().includes('zebra') ? 'Zebra' : 'Roller'} Motor Type
                    </label>
                    <span className="text-[11px] font-mono font-semibold text-[#1E3A8A] bg-white border border-[#BFDBFE] px-2 py-0.5 rounded">
                      Motor prices are DP (Net)
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {motorOptions.map((mOpt) => {
                      const active = selectedMotorOption.key === mOpt.key;
                      return (
                        <button
                          key={mOpt.key}
                          type="button"
                          onClick={() => setMotorType(mOpt.key)}
                          className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-white border-[#1D4ED8] ring-1 ring-[#1D4ED8] shadow-sm'
                              : 'bg-white/80 border-[#D4D8DF] hover:border-[#1D4ED8]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#11161D]">
                              {mOpt.label}
                            </span>
                            {!mOpt.requiresRemote && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
                                No Remote
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono font-semibold text-[#1D4ED8] tabular-nums mt-0.5">
                            +{formatCurrency(mOpt.dpPrice)} DP{mOpt.requiresRemote ? ' + remote' : ' (remote excluded)'}
                          </div>
                          <div className="text-[10px] font-medium text-[#525C68]">
                            Dealer Price · No trade discount
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Remote Control Selection (hidden for 4-Wire motor) */}
                {!selectedMotorOption.requiresRemote ? (
                  <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 font-medium">
                    4-Wire Motor selected: Remote is NOT included or required with this motor.
                  </div>
                ) : (
                  <div className="space-y-2 pt-2.5 border-t border-[#BFDBFE]/80">
                    <label className="text-xs font-semibold text-[#11161D] block">
                      {selectedMotorOption.isStepControl ? 'Step Control Remote Option' : t.cfgRemoteLabel}
                    </label>
                    <div className={`grid grid-cols-1 gap-2 ${remoteOptions.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
                      {remoteOptions.map((opt) => {
                        const active = effectiveRemoteType === opt.key;
                        const netVal = applyTradeDiscount(opt.rrpPrice, discountPercent);
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => setRemoteType(opt.key)}
                            className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                              active
                                ? 'bg-white border-[#1D4ED8] ring-1 ring-[#1D4ED8] shadow-sm'
                                : 'bg-white/80 border-[#D4D8DF] hover:border-[#1D4ED8]'
                            }`}
                          >
                            <div className="text-xs font-semibold text-[#11161D]">
                              {opt.label}
                            </div>
                            <div className="text-[11px] font-mono text-[#525C68] tabular-nums mt-0.5">
                              +{formatCurrency(opt.rrpPrice)} RRP
                            </div>
                            {discountPercent > 0 && (
                              <div className="text-[11px] font-mono font-semibold text-[#15803D] tabular-nums">
                                {formatCurrency(netVal)} {t.netRateLabel}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              {/* Blind Parts Selector (1, 2, 3, 4 Parts) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-[#11161D]">
                    {t.cfgPartsLabel}
                  </label>
                  {splitParts > 1 && partWidth > 0 && (
                    <span className="text-[11px] font-mono text-[#1D4ED8] tabular-nums">
                      {partWidth.toFixed(1)} {unitSystem}/pc
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-1 p-1 bg-[#ECEEF1] rounded-lg h-[42px]">
                  {([1, 2, 3, 4] as const).map((parts) => (
                    <button
                      key={parts}
                      type="button"
                      onClick={() => setSplitParts(parts)}
                      className={`text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        splitParts === parts
                          ? 'bg-white text-[#1D4ED8] shadow-sm font-semibold'
                          : 'text-[#525C68] hover:text-[#11161D]'
                      }`}
                    >
                      {t.cfgPartOption(parts)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Wholesale Quantity + Total Pieces Right Next to Qty */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-[#11161D]">
                    {t.cfgWholesaleQty}
                  </label>
                  <span className="text-xs font-mono text-[#1D4ED8] tabular-nums">
                    MOQ {moqBreakdown.finalMoq}
                  </span>
                </div>
                <div className="flex items-stretch gap-2">
                  <div
                    className={`flex-1 flex items-stretch bg-white border rounded-lg overflow-hidden ${
                      !validQuantity
                        ? 'border-[#B91C1C] focus-within:border-[#B91C1C]'
                        : 'border-[#D4D8DF] focus-within:border-[#1D4ED8]'
                    }`}
                  >
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      disabled={quantity <= 1}
                      onClick={() => setQuantity((prev) => Math.max(1, (prev || 1) - 1))}
                      className="min-w-[42px] px-3 py-2.5 bg-[#F6F7F8] text-[#11161D] hover:bg-[#E2E8F0] active:bg-[#CBD5E1] disabled:opacity-35 disabled:hover:bg-[#F6F7F8] disabled:cursor-not-allowed border-r border-[#D4D8DF] cursor-pointer flex items-center justify-center transition-colors"
                    >
                      <Minus className="w-4 h-4 stroke-[2.5]" />
                    </button>
                    <input
                      ref={qtyRef}
                      type="number"
                      min={1}
                      max={5000}
                      required
                      value={quantity}
                      onFocus={(e) => e.target.select()}
                      onBlur={() => {
                        if (!quantity || quantity < 1) setQuantity(1);
                      }}
                      onChange={(e) => setQuantity(parseInt(e.target.value, 10) || 0)}
                      className="w-full min-w-0 px-2 py-2.5 text-sm font-mono font-semibold text-center tabular-nums bg-white focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      disabled={quantity >= 5000}
                      onClick={() => setQuantity((prev) => Math.min(5000, (prev || 0) + 1))}
                      className="min-w-[42px] px-3 py-2.5 bg-[#F6F7F8] text-[#11161D] hover:bg-[#E2E8F0] active:bg-[#CBD5E1] disabled:opacity-35 disabled:hover:bg-[#F6F7F8] disabled:cursor-not-allowed border-l border-[#D4D8DF] cursor-pointer flex items-center justify-center transition-colors"
                    >
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  </div>

                  {/* Pieces Count Badge Right Beside Qty */}
                  <div
                    className={`px-3 py-2.5 rounded-lg border text-xs font-mono font-bold tabular-nums flex items-center justify-center whitespace-nowrap shrink-0 ${
                      splitParts > 1
                        ? 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]'
                        : 'bg-[#F6F7F8] text-[#11161D] border-[#D4D8DF]'
                    }`}
                  >
                    {t.cfgTotalPiecesBadge(totalPieces)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {!validQuantity && (
            <div className="flex items-center justify-between gap-3 p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-xs text-[#B91C1C]">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{t.cfgMoqBelowError(totalPieces, moqBreakdown.finalMoq)}</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setQuantity(Math.max(1, Math.ceil(moqBreakdown.finalMoq / splitParts)))
                }
                className="px-2.5 py-1 font-medium bg-white border border-[#FCA5A5] rounded hover:bg-[#FEE2E2] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.cfgSetToMoq(Math.max(1, Math.ceil(moqBreakdown.finalMoq / splitParts)))}
              </button>
            </div>
          )}

          {/* Submit Bar */}
          <div className="pt-5 border-t border-[#E2E5E9] flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-xs text-[#525C68] block">
                {discountPercent > 0 ? t.cfgNetLineSubtotal : t.cfgLineSubtotal}
              </span>
              <div className="flex items-baseline gap-2">
                {discountPercent > 0 && lineRrpTotal > 0 && (
                  <span className="text-sm font-mono text-[#94A3B8] line-through tabular-nums">
                    {formatCurrency(lineRrpTotal)}
                  </span>
                )}
                <span className="text-xl font-mono font-semibold text-[#11161D] tabular-nums">
                  {formatCurrency(lineTotal)}
                </span>
                {validQuantity && gstInfo.gstAmount > 0 && (
                  <span className="text-xs font-mono text-[#525C68] tabular-nums">
                    + {t.gstTaxLabel} {formatCurrency(gstInfo.gstAmount)} ={' '}
                    <strong className="text-[#11161D]">
                      {formatCurrency(gstInfo.lineTotalWithGst)}
                    </strong>
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3">
              {justAdded && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                  <Check className="w-4 h-4" />
                  {t.cfgAddedToDraft}
                </span>
              )}
              <button
                type="submit"
                disabled={!canSubmitLine}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#94A3B8] disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>{t.cfgAddToDraftPo}</span>
              </button>
            </div>
          </div>
        </form>
      </div>

      {zoomPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#11161D]/75 backdrop-blur-[2px]"
          onClick={() => setZoomPhoto(null)}
        >
          <div
            className="bg-white rounded-xl border border-[#E2E5E9] shadow-2xl max-w-lg w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#E2E5E9] flex items-center justify-between gap-2">
              <div>
                <span className="font-mono text-sm font-bold text-[#11161D]">{zoomPhoto.code}</span>
                {zoomPhoto.label && <p className="text-xs text-[#525C68]">{zoomPhoto.label}</p>}
              </div>
              <button
                type="button"
                onClick={() => setZoomPhoto(null)}
                className="p-1 text-[#525C68] hover:text-[#11161D] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-[#F6F7F8] flex items-center justify-center">
              <img
                src={zoomPhoto.url}
                alt={zoomPhoto.code}
                className="max-h-[70vh] w-auto rounded-lg object-contain border border-[#E2E5E9] bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
