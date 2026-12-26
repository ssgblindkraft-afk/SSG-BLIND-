import { useEffect, useMemo, useState } from 'react';
import { Camera, Check, ExternalLink, Minus, Plus, Ruler, Sliders, X } from 'lucide-react';
import {
  DEFAULT_TRANSPORT_SETTINGS,
  applyTradeDiscount,
  calculateLineGst,
  calculateLineWeight,
  convertFromInches,
  convertToInches,
  getGstSlabLabel,
} from '../data/catalog';
import { useI18n } from '../i18n/I18nContext';
import type {
  ConfiguredLineItem,
  CustomProductDefinition,
  GstSlab,
  TransportSettings,
  UnitSystem,
} from '../types';
import { formatCurrency, generateSafeId } from '../utils/formatters';
import { compressImageFileToDataUrl } from '../utils/shadeImageLookup';
import {
  SPECIALTY_PRODUCT_IDS,
  sanitizeCustomizedBlindDefinition,
} from '../data/customProductTemplates';

interface CustomProductConfiguratorModalProps {
  product: CustomProductDefinition;
  discountPercent?: number;
  gstSlab?: GstSlab;
  transportSettings?: TransportSettings;
  inline?: boolean;
  onClose?: () => void;
  onAddLineItem: (item: ConfiguredLineItem) => void;
}

export function CustomProductConfiguratorModal({
  product,
  discountPercent = 0,
  gstSlab = 'auto',
  transportSettings = DEFAULT_TRANSPORT_SETTINGS,
  inline = false,
  onClose,
  onAddLineItem,
}: CustomProductConfiguratorModalProps) {
  const { t } = useI18n();
  const activeProduct = useMemo(() => sanitizeCustomizedBlindDefinition(product), [product]);
  const isCustomizedBlind = activeProduct.id === SPECIALTY_PRODUCT_IDS.CUSTOMIZED_ROLLER;

  const [unitSystem, setUnitSystem] = useState<UnitSystem>('in');
  const [widthInput, setWidthInput] = useState<string>(() =>
    String(Math.max(activeProduct.minWidthIn, Math.min(activeProduct.maxWidthIn, 60)))
  );
  const isHeightNotRequired = Boolean(
    activeProduct.allowHeightZero &&
      (activeProduct.maxHeightIn === 0 || activeProduct.pricingModel === 'per_running_ft')
  );
  const [heightInput, setHeightInput] = useState<string>(() =>
    isHeightNotRequired
      ? '0'
      : activeProduct.allowHeightZero
        ? '0'
        : String(Math.max(activeProduct.minHeightIn, Math.min(activeProduct.maxHeightIn, 60)))
  );
  const [roomTag, setRoomTag] = useState('');
  const [quantity, setQuantity] = useState<number>(Math.max(1, activeProduct.moq || 1));

  const [fieldValues, setFieldValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const f of activeProduct.fields || []) {
      if (f.type === 'select') {
        initial[f.id] = f.options?.[0]?.label || f.defaultValue || '';
      } else if (f.type === 'toggle') {
        initial[f.id] = f.defaultValue === 'true' ? 'true' : 'false';
      } else if (f.type === 'number') {
        initial[f.id] = f.defaultValue || '0';
      } else {
        initial[f.id] = f.defaultValue || '';
      }
    }
    return initial;
  });

  const [photoNames, setPhotoNames] = useState<Record<string, string>>({});
  const [photoBusyId, setPhotoBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Keep field values in sync with activeProduct and purge any legacy fabric keys
  useEffect(() => {
    setFieldValues((prev) => {
      let changed = false;
      const next: Record<string, string> = { ...prev };
      if (isCustomizedBlind) {
        for (const k of Object.keys(next)) {
          if (k.toLowerCase().includes('fabric') || k === 'fabric_base' || k === 'base_fabric') {
            delete next[k];
            changed = true;
          }
        }
      }
      for (const f of activeProduct.fields || []) {
        if (next[f.id] === undefined) {
          next[f.id] =
            f.type === 'select'
              ? f.options?.[0]?.label || f.defaultValue || ''
              : f.type === 'toggle'
                ? f.defaultValue === 'true'
                  ? 'true'
                  : 'false'
                : f.type === 'number'
                  ? f.defaultValue || '0'
                  : f.defaultValue || '';
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [activeProduct.id, activeProduct.fields, isCustomizedBlind]);

  function handleUnitSwitch(nextUnit: UnitSystem) {
    if (nextUnit === unitSystem) return;
    const rawW = parseFloat(widthInput);
    const rawH = parseFloat(heightInput);
    const hasW = widthInput.trim() !== '' && Number.isFinite(rawW) && rawW >= 0;
    const hasH = heightInput.trim() !== '' && Number.isFinite(rawH) && rawH >= 0;
    setUnitSystem(nextUnit);
    if (hasW) {
      setWidthInput(String(convertFromInches(convertToInches(rawW, unitSystem), nextUnit)));
    }
    if (hasH && !isHeightNotRequired) {
      setHeightInput(String(convertFromInches(convertToInches(rawH, unitSystem), nextUnit)));
    }
  }

  const parsedW = parseFloat(widthInput) || 0;
  const hasHeightEntry =
    isHeightNotRequired || (heightInput.trim() !== '' && Number.isFinite(parseFloat(heightInput)));
  const parsedH = isHeightNotRequired ? 0 : hasHeightEntry ? parseFloat(heightInput) : 0;
  const widthIn = convertToInches(parsedW, unitSystem);
  const heightIn = isHeightNotRequired ? 0 : convertToInches(parsedH, unitSystem);

  const minW = convertFromInches(activeProduct.minWidthIn, unitSystem);
  const maxW = convertFromInches(activeProduct.maxWidthIn, unitSystem);
  const minH = convertFromInches(activeProduct.minHeightIn, unitSystem);
  const maxH = convertFromInches(activeProduct.maxHeightIn, unitSystem);

  const widthError =
    !widthInput.trim() ||
    !Number.isFinite(parseFloat(widthInput)) ||
    widthIn < activeProduct.minWidthIn ||
    widthIn > activeProduct.maxWidthIn
      ? `Width must be ${minW}–${maxW} ${unitSystem}`
      : '';

  const effectiveMinH = activeProduct.allowHeightZero ? 0 : activeProduct.minHeightIn;
  const heightError =
    isHeightNotRequired
      ? ''
      : !hasHeightEntry ||
        parsedH < 0 ||
        heightIn < effectiveMinH ||
        heightIn > activeProduct.maxHeightIn
        ? `Height must be ${activeProduct.allowHeightZero ? 0 : minH}–${maxH} ${unitSystem}`
        : '';

  const rawAreaSqFt = Number(Math.max(0, (widthIn * heightIn) / 144).toFixed(2));
  const billableSqFt = Math.max(activeProduct.minChargeableSqFt || 0, rawAreaSqFt);
  const runningFt = Math.max(0, Number((widthIn / 12).toFixed(2)));

  const pricingBreakdown = useMemo(() => {
    const isZebra = isCustomizedBlind && String(fieldValues['blind_type'] || '').toLowerCase().includes('zebra');
    // Customized Zebra includes pelmet at ₹480/sq.ft RRP; Customized Roller starts at ₹230/sq.ft RRP.
    const baseUnitRate = isCustomizedBlind && isZebra ? 480 : activeProduct.basePrice;

    let baseRrp = 0;
    if (activeProduct.pricingModel === 'per_sqft') {
      baseRrp = billableSqFt * baseUnitRate;
    } else if (activeProduct.pricingModel === 'per_running_ft') {
      baseRrp = Math.max(1, runningFt) * baseUnitRate;
    } else {
      baseRrp = baseUnitRate;
    }

    let addonsRrp = 0;
    const specParts: string[] = [];
    let designLink = '';

    for (const f of activeProduct.fields || []) {
      const val = fieldValues[f.id] ?? '';
      if (f.type === 'select') {
        const opt = (f.options || []).find((o) => o.label === val);
        const rawRate = opt?.extraPrice || 0;
        // blind_type rate is already applied via baseUnitRate.
        // Zebra already includes pelmet in its standard rate (₹480/sq.ft) — NO extra pelmet charge.
        // Roller keeps optional matching pelmet (+₹50/sq.ft -> ₹280/sq.ft).
        const rate =
          isCustomizedBlind && f.id === 'blind_type'
            ? 0
            : f.id === 'pelmet_option' && isCustomizedBlind
              ? isZebra
                ? 0
                : rawRate
              : rawRate;
        const mode =
          f.priceMode ||
          (f.id === 'pelmet_option' && activeProduct.pricingModel === 'per_sqft' ? 'per_sqft' : 'flat');
        const extra =
          mode === 'per_sqft'
            ? Number((rate * billableSqFt).toFixed(2))
            : mode === 'per_running_ft'
              ? Number((rate * Math.max(1, runningFt)).toFixed(2))
              : rate;
        addonsRrp += extra;
        if (val) {
          const isRedundantSpec =
            isCustomizedBlind &&
            (f.id === 'blind_type' ||
              f.id === 'pelmet_option' ||
              f.id === 'control_side' ||
              f.id === 'mount_type' ||
              f.label.toLowerCase().includes('blind') ||
              f.label.toLowerCase().includes('pelmet'));
          if (!isRedundantSpec) {
            const suffix =
              rate > 0
                ? mode === 'per_sqft'
                  ? ` (+₹${rate}/sq.ft = +₹${extra})`
                  : mode === 'per_running_ft'
                    ? ` (+₹${rate}/r.ft = +₹${extra})`
                    : ` (+₹${extra})`
                : '';
            specParts.push(`${f.label}: ${val}${suffix}`);
          }
        }
      } else if (f.type === 'number') {
        const num = Math.max(0, parseFloat(val) || 0);
        const extra = num * (f.pricePerUnit || 0);
        addonsRrp += extra;
        if (num > 0) {
          specParts.push(
            `${f.label}: ${num}${f.unitLabel ? ` ${f.unitLabel}` : ''}${extra > 0 ? ` (+₹${extra})` : ''}`
          );
        }
      } else if (f.type === 'toggle') {
        const on = val === 'true';
        if (on) {
          const isRedundantSpec = isCustomizedBlind && f.label.toLowerCase().includes('pelmet');
          const extra = f.pricePerUnit || 0;
          addonsRrp += extra;
          if (!isRedundantSpec) {
            specParts.push(`${f.label}: Yes${extra > 0 ? ` (+₹${extra})` : ''}`);
          }
        }
      } else if (f.type === 'link') {
        if (val.trim()) {
          designLink = val.trim();
        }
      } else if (f.type === 'photo') {
        // Keep photo strictly in the separate shareable attachment — never in PI Description of Goods
      } else {
        if (val.trim()) {
          specParts.push(`${f.label}: ${val.trim()}`);
        }
      }
    }

    const rrpUnitPrice = Number((baseRrp + addonsRrp).toFixed(2));
    const netUnitPrice = applyTradeDiscount(rrpUnitPrice, discountPercent);
    const safeQty = Math.max(activeProduct.moq || 1, Math.floor(quantity || 1));
    const lineTotal = Number((netUnitPrice * safeQty).toFixed(2));
    const effectiveRatePerSqFt = billableSqFt > 0 ? Number((rrpUnitPrice / billableSqFt).toFixed(2)) : 0;
    const effectiveSlab: GstSlab =
      gstSlab && gstSlab !== 'auto'
        ? gstSlab
        : isCustomizedBlind
          ? 'auto'
          : (String(activeProduct.gstRate) as GstSlab);

    const gst = calculateLineGst({
      shadeType: activeProduct.categoryLabel || activeProduct.name,
      controlSide: 'Right',
      unitWholesalePrice: netUnitPrice,
      motorRrpPrice: 0,
      discountPercent,
      quantity: safeQty,
      remoteType: 'none',
      gstSlab: effectiveSlab,
    });

    return {
      baseRrp: Number(baseRrp.toFixed(2)),
      addonsRrp: Number(addonsRrp.toFixed(2)),
      rrpUnitPrice,
      netUnitPrice,
      effectiveRatePerSqFt,
      isZebra,
      safeQty,
      lineTotal,
      gst,
      specText: specParts.join(' · '),
      designLink,
    };
  }, [
    activeProduct,
    billableSqFt,
    runningFt,
    fieldValues,
    photoNames,
    discountPercent,
    quantity,
    gstSlab,
    isCustomizedBlind,
  ]);

  async function handleFieldPhotoPick(fieldId: string, files: FileList | null) {
    if (!files || files.length === 0) return;
    setPhotoBusyId(fieldId);
    setErrorMsg('');
    try {
      const file = files[0];
      const compressed = await compressImageFileToDataUrl(file, 900, 0.78);
      setFieldValues((prev) => ({ ...prev, [fieldId]: compressed }));
      setPhotoNames((prev) => ({ ...prev, [fieldId]: file.name }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process image file.');
    } finally {
      setPhotoBusyId(null);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    if (widthError || heightError) {
      setErrorMsg(widthError || heightError);
      return;
    }

    for (const f of activeProduct.fields || []) {
      if (isCustomizedBlind && pricingBreakdown.isZebra && f.id === 'pelmet_option') continue;
      if (f.required && !String(fieldValues[f.id] || '').trim()) {
        setErrorMsg(`Please fill required field: ${f.label}`);
        return;
      }
    }

    const isZebra = pricingBreakdown.isZebra;
    const pelmetFieldValue = String(fieldValues['pelmet_option'] || fieldValues['pelmet_type'] || '');
    const rollerWithPelmet =
      pelmetFieldValue.toLowerCase().includes('with pelmet') ||
      pelmetFieldValue.toLowerCase().includes('helmet') ||
      pelmetFieldValue.toLowerCase().includes('matching pelmet');
    const effectiveWithPelmet = isCustomizedBlind && isZebra ? true : rollerWithPelmet;

    const controlSideValue = String(fieldValues['control_side'] || fieldValues['mechanism_side'] || '');
    const effectiveControlSide = controlSideValue.toLowerCase().includes('left') ? 'Left' : 'Right';

    const mountTypeValue = String(fieldValues['mount_type'] || '');
    const effectiveMountType = mountTypeValue.toLowerCase().includes('outside') ? 'Outside Mount' : 'Inside Mount';

    const isTrackSystem = (activeProduct.categoryLabel || activeProduct.name).toLowerCase().includes('track');
    const effectiveShadeType = isTrackSystem
      ? 'Roller Ready (Without Pelmet)'
      : isZebra
        ? 'Zebra Blind'
        : effectiveWithPelmet
          ? 'Roller Ready (With Pelmet)'
          : 'Roller Ready (Without Pelmet)';

    const effectiveProductName = isCustomizedBlind
      ? isZebra
        ? 'Customized Zebra Blind'
        : effectiveWithPelmet
          ? 'Customized Roller Blind With Pelmet'
          : 'Customized Roller Blind'
      : activeProduct.name;

    const wt = calculateLineWeight(
      effectiveShadeType,
      rawAreaSqFt || Math.max(1, runningFt),
      pricingBreakdown.safeQty,
      transportSettings,
      effectiveControlSide
    );

    const item: ConfiguredLineItem = {
      localId: generateSafeId('LI'),
      roomTag: roomTag.trim().slice(0, 80),
      shadeType: effectiveShadeType,
      productId: activeProduct.id,
      productName: effectiveProductName,
      materialName: isCustomizedBlind ? 'Customized Blinds' : (activeProduct.categoryLabel || effectiveProductName),
      materialCode: activeProduct.code,
      swatchHex: '#1D4ED8',
      unitSystem,
      width: Number(parsedW.toFixed(1)),
      height: Number(parsedH.toFixed(1)),
      widthInches: Number(widthIn.toFixed(2)),
      heightInches: Number(heightIn.toFixed(2)),
      areaSqFt: activeProduct.pricingModel === 'per_sqft' ? Number(billableSqFt.toFixed(2)) : Number(rawAreaSqFt.toFixed(2)),
      withPelmet: effectiveWithPelmet,
      pelmetType:
        isCustomizedBlind && isZebra
          ? 'Standard Pelmet Included'
          : effectiveWithPelmet
            ? pelmetFieldValue || 'With Matching Pelmet'
            : 'Without Pelmet',
      mountType: effectiveMountType,
      controlSide: effectiveControlSide,
      mechanismSide: effectiveControlSide,
      calculatedMoq: Math.max(1, activeProduct.moq || 1),
      moqBreakdown: {
        baseCategoryMoq: Math.max(1, activeProduct.moq || 1),
        dimensionAdjustment: 0,
        dimensionRuleLabel: 'Custom Line Item',
        pelmetAdjustment: 0,
        pelmetRuleLabel: activeProduct.pricingModel.replace('_', ' '),
        finalMoq: Math.max(1, activeProduct.moq || 1),
      },
      quantity: pricingBreakdown.safeQty,
      rrpUnitPrice: pricingBreakdown.rrpUnitPrice,
      discountPercent,
      unitWholesalePrice: pricingBreakdown.netUnitPrice,
      lineTotal: pricingBreakdown.lineTotal,
      blindGstRate: pricingBreakdown.gst.blindGstRate,
      blindGstAmount: pricingBreakdown.gst.blindGstAmount,
      motorUnitPrice: 0,
      motorGstAmount: 0,
      gstAmount: pricingBreakdown.gst.gstAmount,
      lineTotalWithGst: pricingBreakdown.gst.lineTotalWithGst,
      unitWeightGrams: wt.unitWeightGrams,
      lineWeightKg: wt.lineWeightKg,
      ...(pricingBreakdown.specText ? { customSpecsText: pricingBreakdown.specText } : {}),
      ...(pricingBreakdown.designLink
        ? {
            customDesignLink: /^https?:\/\//i.test(pricingBreakdown.designLink)
              ? pricingBreakdown.designLink
              : `https://${pricingBreakdown.designLink}`,
          }
        : {}),
      ...(() => {
        const photoField = (activeProduct.fields || []).find(
          (f) => f.type === 'photo' && String(fieldValues[f.id] || '').startsWith('data:image/')
        );
        if (!photoField) return {};
        return {
          customDesignPhotoDataUrl: String(fieldValues[photoField.id]),
          customDesignPhotoName: photoNames[photoField.id] || 'custom-artwork.jpg',
        };
      })(),
    };

    onAddLineItem(item);
    if (inline) {
      setRoomTag('');
      setErrorMsg('');
    } else if (onClose) {
      onClose();
    }
  }

  const cardBody = (
    <div
      className={
        inline
          ? 'bg-white border-2 border-slate-300 rounded-2xl shadow-sm w-full flex flex-col overflow-hidden'
          : 'bg-white border-2 border-[#CBD5E1] rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden'
      }
      onClick={inline ? undefined : (e) => e.stopPropagation()}
    >
      <div className="px-5 py-4 border-b border-[#E2E5E9] flex items-start justify-between gap-3 bg-[#F8FAFC]">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#0F172A] text-white">
              {activeProduct.code}
            </span>
            <span className="text-xs font-semibold text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 rounded">
              {activeProduct.categoryLabel}
            </span>
            <span className="text-xs font-mono font-bold text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] px-2 py-0.5 rounded">
              {getGstSlabLabel(
                gstSlab && gstSlab !== 'auto'
                  ? gstSlab
                  : isCustomizedBlind
                    ? 'auto'
                    : (String(activeProduct.gstRate) as GstSlab)
              )}
            </span>
          </div>
          <h2 className="text-lg font-bold text-[#0F172A]">{activeProduct.name}</h2>
          {activeProduct.description && (
            <p className="text-xs text-[#475569] mt-0.5">{activeProduct.description}</p>
          )}
        </div>
        {!inline && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 text-[#525C68] hover:text-[#0F172A] rounded-lg hover:bg-[#E2E8F0] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className={inline ? 'p-5 space-y-5' : 'flex-1 overflow-y-auto p-5 space-y-5'}>
          {/* Dimensions & Unit */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                <Ruler className="w-4 h-4 text-[#1D4ED8]" />
                <span>Size &amp; Location</span>
              </span>
              <div className="inline-flex p-0.5 bg-[#ECEEF1] rounded-lg">
                <button
                  type="button"
                  onClick={() => handleUnitSwitch('in')}
                  className={`px-3 py-1 text-xs font-mono font-bold rounded-md cursor-pointer ${
                    unitSystem === 'in' ? 'bg-white text-[#11161D] shadow-sm' : 'text-[#525C68]'
                  }`}
                >
                  in
                </button>
                <button
                  type="button"
                  onClick={() => handleUnitSwitch('cm')}
                  className={`px-3 py-1 text-xs font-mono font-bold rounded-md cursor-pointer ${
                    unitSystem === 'cm' ? 'bg-white text-[#11161D] shadow-sm' : 'text-[#525C68]'
                  }`}
                >
                  cm
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">
                  Width ({unitSystem}) · {minW}–{maxW}
                </label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={widthInput}
                  onChange={(e) => setWidthInput(e.target.value)}
                  className={`w-full px-3 py-2 text-sm font-mono font-bold border rounded-lg focus:outline-none ${
                    widthError ? 'border-[#B91C1C]' : 'border-[#CBD5E1] focus:border-[#1D4ED8]'
                  }`}
                />
                {widthError && <p className="text-[11px] text-[#B91C1C] mt-0.5">{widthError}</p>}
              </div>

              {isHeightNotRequired ? (
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">
                    Height ({unitSystem})
                  </label>
                  <div className="px-3 py-2 text-sm font-semibold bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-[#64748B] flex items-center justify-between">
                    <span>Not Required</span>
                    <span className="text-xs font-mono font-bold text-[#1D4ED8]">Linear Track</span>
                  </div>
                  <p className="text-[11px] text-[#475569] mt-0.5">
                    Track Length: <strong className="font-mono text-[#0F172A]">{runningFt} R.Ft</strong> ({widthIn}&quot;)
                  </p>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">
                    Height ({unitSystem}) · {activeProduct.allowHeightZero ? 0 : minH}–{maxH}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    required
                    value={heightInput}
                    onChange={(e) => setHeightInput(e.target.value)}
                    className={`w-full px-3 py-2 text-sm font-mono font-bold border rounded-lg focus:outline-none ${
                      heightError ? 'border-[#B91C1C]' : 'border-[#CBD5E1] focus:border-[#1D4ED8]'
                    }`}
                  />
                  {heightError && <p className="text-[11px] text-[#B91C1C] mt-0.5">{heightError}</p>}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">
                  Room / Location Tag
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={roomTag}
                  onChange={(e) => setRoomTag(e.target.value)}
                  placeholder="e.g. Master Bedroom"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
            </div>
            {isHeightNotRequired ? (
              <p className="text-[11px] text-[#1D4ED8] font-medium bg-[#EFF6FF] px-2.5 py-1 rounded border border-[#BFDBFE]">
                Linear Hardware: Priced per Running Foot (Height not required). Enter Width to calculate Running Feet automatically.
              </p>
            ) : activeProduct.allowHeightZero ? (
              <p className="text-[11px] text-[#475569]">
                Height = 0 allowed for linear running-ft hardware like Curtain Tracks.
              </p>
            ) : null}
          </div>

          {/* Dynamic Custom Component Fields */}
          {activeProduct.fields && activeProduct.fields.length > 0 && (
            <div className="pt-4 border-t border-[#E2E5E9] space-y-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                <Sliders className="w-4 h-4 text-[#1D4ED8]" />
                <span>Product Specifications &amp; Accessories</span>
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {activeProduct.fields.map((field) => {
                  const val = fieldValues[field.id] ?? '';
                  if (field.type === 'select') {
                    const isZebra = pricingBreakdown.isZebra;

                    // Customized Blind: Roller-style segmented buttons
                    if (isCustomizedBlind && field.id === 'blind_type') {
                      return (
                        <div key={field.id} className="sm:col-span-2 space-y-1.5">
                          <label className="block text-xs font-semibold text-[#0F172A]">
                            Blind Style *
                          </label>
                          <div className="grid grid-cols-2 p-1 bg-slate-200 border border-slate-300 rounded-xl gap-1">
                            {(field.options || []).map((opt) => {
                              const optIsZebra = opt.label.toLowerCase().includes('zebra');
                              const selected = val === opt.label;
                              return (
                                <button
                                  key={opt.label}
                                  type="button"
                                  onClick={() =>
                                    setFieldValues((prev) => {
                                      const next = { ...prev, [field.id]: opt.label };
                                      if (optIsZebra) {
                                        const pelmetField = (activeProduct.fields || []).find(
                                          (pf) => pf.id === 'pelmet_option'
                                        );
                                        const noPelmetOpt = pelmetField?.options?.find(
                                          (po) => !po.label.toLowerCase().includes('with')
                                        );
                                        if (noPelmetOpt) {
                                          next['pelmet_option'] = noPelmetOpt.label;
                                        }
                                      }
                                      return next;
                                    })
                                  }
                                  className={`px-3 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                                    selected
                                      ? 'bg-[#2563EB] text-white shadow-sm'
                                      : 'text-slate-800 hover:bg-white/70'
                                  }`}
                                >
                                  <span className="block">{optIsZebra ? 'Zebra Blind' : 'Roller Blind'}</span>
                                  <span
                                    className={`block text-[11px] font-mono font-semibold ${
                                      selected ? 'text-blue-100' : 'text-slate-600'
                                    }`}
                                  >
                                    {optIsZebra
                                      ? '₹480/sq.ft · Pelmet incl.'
                                      : '₹230/sq.ft RRP'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }

                    // Pelmet Option: ONLY for Customized Roller (hidden for Zebra, just like normal Zebra)
                    if (isCustomizedBlind && field.id === 'pelmet_option') {
                      if (isZebra) {
                        return (
                          <div
                            key={field.id}
                            className="sm:col-span-2 px-3 py-2 rounded-xl bg-purple-50 border border-purple-200 text-xs font-semibold text-purple-900 flex items-center gap-2"
                          >
                            <Check className="w-4 h-4 text-purple-700 shrink-0" />
                            <span>Zebra Blind · Standard pelmet included (no extra pelmet charge)</span>
                          </div>
                        );
                      }
                      return (
                        <div key={field.id} className="space-y-1.5">
                          <label className="block text-xs font-semibold text-[#0F172A]">
                            Pelmet Option
                          </label>
                          <div className="grid grid-cols-2 p-1 bg-slate-200 border border-slate-300 rounded-xl gap-1">
                            {(field.options || []).map((opt) => {
                              const withPelmet =
                                opt.label.toLowerCase().includes('with') &&
                                !opt.label.toLowerCase().includes('without');
                              const selected = val === opt.label;
                              return (
                                <button
                                  key={opt.label}
                                  type="button"
                                  onClick={() =>
                                    setFieldValues((prev) => ({ ...prev, [field.id]: opt.label }))
                                  }
                                  className={`px-2.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                    selected
                                      ? 'bg-[#2563EB] text-white shadow-sm'
                                      : 'text-slate-800 hover:bg-white/70'
                                  }`}
                                >
                                  <span className="block whitespace-nowrap">
                                    {withPelmet ? 'With Pelmet' : 'Without Pelmet'}
                                  </span>
                                  <span
                                    className={`block text-[10px] font-mono ${
                                      selected ? 'text-blue-100' : 'text-slate-600'
                                    }`}
                                  >
                                    {withPelmet ? '₹280/sq.ft' : '₹230/sq.ft'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }

                    // Control Side: clean Left / Right toggle just like standard Roller & Zebra
                    if (isCustomizedBlind && field.id === 'control_side') {
                      return (
                        <div key={field.id} className={isZebra ? 'sm:col-span-2 space-y-1.5' : 'space-y-1.5'}>
                          <label className="block text-xs font-semibold text-[#0F172A]">
                            Chain / Control Side
                          </label>
                          <div className="grid grid-cols-2 p-1 bg-slate-200 border border-slate-300 rounded-xl gap-1">
                            {(field.options || []).map((opt) => {
                              const isLeft = opt.label.toLowerCase().includes('left');
                              const selected = val === opt.label;
                              return (
                                <button
                                  key={opt.label}
                                  type="button"
                                  onClick={() =>
                                    setFieldValues((prev) => ({ ...prev, [field.id]: opt.label }))
                                  }
                                  className={`px-3 py-2.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${
                                    selected
                                      ? 'bg-[#2563EB] text-white shadow-sm'
                                      : 'text-slate-800 hover:bg-white/70'
                                  }`}
                                >
                                  {isLeft ? 'Left' : 'Right'}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }

                    // Mounting Type: clean Inside / Outside toggle
                    if (isCustomizedBlind && field.id === 'mount_type') {
                      return (
                        <div key={field.id} className="sm:col-span-2 space-y-1.5">
                          <label className="block text-xs font-semibold text-[#0F172A]">
                            Mounting Type
                          </label>
                          <div className="grid grid-cols-2 p-1 bg-slate-200 border border-slate-300 rounded-xl gap-1">
                            {(field.options || []).map((opt) => {
                              const isOutside = opt.label.toLowerCase().includes('outside');
                              const selected = val === opt.label;
                              return (
                                <button
                                  key={opt.label}
                                  type="button"
                                  onClick={() =>
                                    setFieldValues((prev) => ({ ...prev, [field.id]: opt.label }))
                                  }
                                  className={`px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                    selected
                                      ? 'bg-[#2563EB] text-white shadow-sm'
                                      : 'text-slate-800 hover:bg-white/70'
                                  }`}
                                >
                                  {isOutside ? 'Outside Frame / Wall' : 'Inside Window Frame'}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div key={field.id} className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                          {field.label} {field.required ? '*' : ''}
                        </label>
                        <select
                          value={val}
                          onChange={(e) =>
                            setFieldValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                          }
                          className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                        >
                          {(field.options || []).map((opt) => {
                            const mode =
                              field.priceMode ||
                              (field.id === 'pelmet_option' && activeProduct.pricingModel === 'per_sqft'
                                ? 'per_sqft'
                                : 'flat');
                            const rateSuffix =
                              opt.extraPrice > 0
                                ? mode === 'per_sqft'
                                  ? ` (+${formatCurrency(opt.extraPrice)}/sq.ft RRP)`
                                  : mode === 'per_running_ft'
                                    ? ` (+${formatCurrency(opt.extraPrice)}/r.ft RRP)`
                                    : ` (+${formatCurrency(opt.extraPrice)} RRP)`
                                : '';
                            const labelToDisplay = `${opt.label}${rateSuffix}`;
                            return (
                              <option key={opt.label} value={opt.label}>
                                {labelToDisplay}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    );
                  }

                  if (field.type === 'toggle') {
                    const isOn = val === 'true';
                    return (
                      <div
                        key={field.id}
                        className="flex items-center justify-between p-3 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl"
                      >
                        <div>
                          <p className="text-xs font-bold text-[#0F172A]">{field.label}</p>
                          {(field.pricePerUnit || 0) > 0 && (
                            <p className="text-[11px] font-mono text-[#1D4ED8]">
                              +{formatCurrency(field.pricePerUnit || 0)} RRP
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setFieldValues((prev) => ({
                              ...prev,
                              [field.id]: isOn ? 'false' : 'true',
                            }))
                          }
                          className={`px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                            isOn
                              ? 'bg-[#15803D] text-white'
                              : 'bg-white text-[#475569] border border-[#CBD5E1]'
                          }`}
                        >
                          {isOn ? 'Yes (Included)' : 'No'}
                        </button>
                      </div>
                    );
                  }

                  if (field.type === 'number') {
                    return (
                      <div key={field.id}>
                        <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                          {field.label}
                          {field.unitLabel ? ` (${field.unitLabel})` : ''}
                          {(field.pricePerUnit || 0) > 0
                            ? ` · +${formatCurrency(field.pricePerUnit || 0)}/unit`
                            : ''}
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={val}
                          onChange={(e) =>
                            setFieldValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                          }
                          className="w-full px-3 py-2 text-sm font-mono font-bold border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                        />
                      </div>
                    );
                  }

                  if (field.type === 'photo') {
                    return (
                      <div key={field.id} className="sm:col-span-2 p-3 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#0F172A]">
                            {field.label} {field.required ? '*' : ''}
                          </span>
                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#1D4ED8] bg-white hover:bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg cursor-pointer">
                            <Camera className="w-3.5 h-3.5" />
                            <span>
                              {photoBusyId === field.id
                                ? 'Compressing...'
                                : val
                                  ? 'Replace Artwork Photo'
                                  : 'Upload Artwork Photo'}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={photoBusyId === field.id}
                              onChange={(e) => {
                                void handleFieldPhotoPick(field.id, e.target.files);
                                e.target.value = '';
                              }}
                              className="hidden"
                            />
                          </label>
                        </div>
                        {val && (
                          <div className="flex items-center gap-3">
                            <img
                              src={val}
                              alt={field.label}
                              className="h-16 w-auto rounded border border-[#CBD5E1] bg-white object-contain"
                            />
                            <div className="min-w-0">
                              <span className="text-xs font-mono text-[#334155] block truncate">
                                {photoNames[field.id] || 'Uploaded'}
                              </span>
                              <span className="text-[11px] font-semibold text-[#15803D]">
                                Will be shared with Admin &amp; Design Dept on order placement
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (field.type === 'link') {
                    return (
                      <div key={field.id} className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                          <span className="inline-flex items-center gap-1">
                            <ExternalLink className="w-3.5 h-3.5 text-[#1D4ED8]" />
                            <span>
                              {field.label} {field.required ? '*' : ''}
                            </span>
                          </span>
                        </label>
                        <input
                          type="url"
                          value={val}
                          onChange={(e) =>
                            setFieldValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                          }
                          placeholder="https://drive.google.com/... or Shutterstock / Freepik URL"
                          className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                        />
                      </div>
                    );
                  }

                  return (
                    <div key={field.id} className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                        {field.label} {field.required ? '*' : ''}
                      </label>
                      <input
                        type="text"
                        maxLength={200}
                        value={val}
                        onChange={(e) =>
                          setFieldValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                        }
                        placeholder={`Enter ${field.label}`}
                        className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quantity & Summary */}
          <div className="pt-4 border-t border-[#E2E5E9] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Quantity (Min {activeProduct.moq})
                </label>
                <div className="inline-flex items-stretch border border-[#CBD5E1] rounded-lg overflow-hidden bg-white">
                  <button
                    type="button"
                    disabled={quantity <= Math.max(1, activeProduct.moq)}
                    onClick={() => setQuantity((q) => Math.max(Math.max(1, activeProduct.moq), q - 1))}
                    className="px-3 py-2 bg-[#F8FAFC] hover:bg-[#E2E8F0] disabled:opacity-40 cursor-pointer border-r border-[#CBD5E1]"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    min={Math.max(1, activeProduct.moq)}
                    max={5000}
                    value={quantity}
                    onChange={(e) =>
                      setQuantity(Math.max(Math.max(1, activeProduct.moq), parseInt(e.target.value, 10) || 1))
                    }
                    className="w-16 text-center text-sm font-mono font-bold focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(5000, q + 1))}
                    className="px-3 py-2 bg-[#F8FAFC] hover:bg-[#E2E8F0] cursor-pointer border-l border-[#CBD5E1]"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="text-right space-y-0.5 text-xs">
                <div className="text-[#475569]">
                  {activeProduct.pricingModel === 'per_running_ft'
                    ? `${runningFt.toFixed(2)} running ft × ${formatCurrency(activeProduct.basePrice)}`
                    : activeProduct.pricingModel === 'per_sqft'
                      ? `${billableSqFt.toFixed(2)} sq ft × ${formatCurrency(pricingBreakdown.effectiveRatePerSqFt)}/sq.ft RRP`
                      : `Unit Base ${formatCurrency(activeProduct.basePrice)}`}
                  {pricingBreakdown.addonsRrp > 0 && !isCustomizedBlind && ` + Add-ons ${formatCurrency(pricingBreakdown.addonsRrp)}`}
                </div>
                <div className="flex items-baseline justify-end gap-2">
                  {discountPercent > 0 && (
                    <span className="font-mono text-[#64748B] line-through">
                      {formatCurrency(pricingBreakdown.rrpUnitPrice)}
                    </span>
                  )}
                  <span className="font-mono font-bold text-sm text-[#0F172A]">
                    Net/pc: {formatCurrency(pricingBreakdown.netUnitPrice)}
                  </span>
                </div>
                <div className="font-mono font-extrabold text-lg text-[#1D4ED8]">
                  Total: {formatCurrency(pricingBreakdown.gst.lineTotalWithGst)}
                  <span className="text-[11px] font-semibold text-[#475569] ml-1">
                    (incl. {pricingBreakdown.gst.blindGstRate}% GST)
                  </span>
                </div>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-xs font-semibold text-[#B91C1C]">
              {errorMsg}
            </div>
          )}

          <div className="pt-3 border-t border-[#E2E5E9] flex items-center justify-end gap-3">
            {!inline && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-[#475569] hover:text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={Boolean(widthError || heightError)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-bold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#94A3B8] rounded-xl cursor-pointer shadow-sm"
            >
              <Check className="w-4 h-4" />
              <span>{t.cfgAddToDraftPo}</span>
            </button>
          </div>
        </form>
    </div>
  );

  if (inline) return cardBody;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#0F172A]/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      {cardBody}
    </div>
  );
}
