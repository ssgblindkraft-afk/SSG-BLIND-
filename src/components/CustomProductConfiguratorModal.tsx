import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Minus,
  Plus,
  Ruler,
  Sliders,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_TRANSPORT_SETTINGS,
  applyTradeDiscount,
  calculateLineGst,
  calculateLineWeight,
  convertFromInches,
  convertToInches,
  getGstSlabLabel,
  getMotorDpPrice,
  getMotorGrossRrpForDiscount,
  getMotorOption,
  getMotorOptionsForProduct,
  getRemoteOptionsForMotor,
  getRemoteRrpPrice,
} from '../data/catalog';
import { useI18n } from '../i18n/I18nContext';
import type {
  ConfiguredLineItem,
  CustomProductDefinition,
  DriveType,
  GstSlab,
  MotorType,
  RemoteType,
  ShadeCategory,
  TransportSettings,
  UnitSystem,
} from '../types';
import { formatCurrency, generateSafeId } from '../utils/formatters';
import {
  DESIGN_FILE_ACCEPT,
  MAX_ARTWORK_FILE_BYTES,
  formatFileSizeBytes,
  getAttachmentFileMeta,
  isSupportedArtworkFile,
  readDesignFileToDataUrl,
  storePendingArtworkFile,
} from '../utils/artworkShare';
import {
  SPECIALTY_PRODUCT_IDS,
  sanitizeCustomizedBlindDefinition,
  sanitizeCurtainTrackDefinition,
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

interface OrderSizeRow {
  id: string;
  width: string;
  height: string;
  roomTag: string;
  runnersInput: string;
  qty: number;
}

function makeRow(defaults: Partial<OrderSizeRow> = {}): OrderSizeRow {
  return {
    id: generateSafeId('row'),
    width: defaults.width ?? '60',
    height: defaults.height ?? '',
    roomTag: defaults.roomTag ?? '',
    runnersInput: defaults.runnersInput ?? '',
    qty: defaults.qty ?? 1,
  };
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
  const isCustomizedBlind = product.id === SPECIALTY_PRODUCT_IDS.CUSTOMIZED_ROLLER;
  const isCurtainTrack =
    product.id === SPECIALTY_PRODUCT_IDS.CURTAIN_TRACK ||
    (product.categoryLabel || product.name).toLowerCase().includes('track');

  const activeProduct = useMemo(() => {
    if (isCustomizedBlind) return sanitizeCustomizedBlindDefinition(product);
    if (isCurtainTrack) return sanitizeCurtainTrackDefinition(product);
    return product;
  }, [product, isCustomizedBlind, isCurtainTrack]);

  const isHeightNotRequired =
    isCurtainTrack ||
    activeProduct.pricingModel === 'per_running_ft' ||
    activeProduct.maxHeightIn === 0;

  const minQty = Math.max(1, activeProduct.moq || 1);

  const [unitSystem, setUnitSystem] = useState<UnitSystem>('in');
  const [rows, setRows] = useState<OrderSizeRow[]>(() => [
    makeRow({
      width: isCurtainTrack ? '60' : String(Math.max(activeProduct.minWidthIn || 12, Math.min(activeProduct.maxWidthIn || 120, 48))),
      height: isCurtainTrack
        ? ''
        : activeProduct.allowHeightZero
          ? '0'
          : String(Math.max(activeProduct.minHeightIn || 12, Math.min(activeProduct.maxHeightIn || 120, 60))),
      qty: minQty,
    }),
  ]);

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

  // Customized Blind Manual vs Motorized drive state (matches standard Roller & Zebra!)
  const [blindDrive, setBlindDrive] = useState<DriveType>('Manual');
  const [blindMotorType, setBlindMotorType] = useState<MotorType>('3_wire');
  const [blindRemoteType, setBlindRemoteType] = useState<RemoteType>('single');

  const [photoNames, setPhotoNames] = useState<Record<string, string>>({});
  const [pendingFileIds, setPendingFileIds] = useState<Record<string, string>>({});
  const [fileSizes, setFileSizes] = useState<Record<string, number>>({});
  const [photoBusyId, setPhotoBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Sync field values cleanly when product definition changes
  useEffect(() => {
    setFieldValues((prev) => {
      let changed = false;
      const next: Record<string, string> = { ...prev };
      const validIds = new Set((activeProduct.fields || []).map((f) => f.id));
      for (const k of Object.keys(next)) {
        if (!validIds.has(k)) {
          delete next[k];
          changed = true;
        }
      }
      for (const f of activeProduct.fields || []) {
        if (f.type === 'select') {
          const validOptions = (f.options || []).map((o) => o.label);
          if (!validOptions.includes(next[f.id] || '')) {
            next[f.id] = validOptions[0] || '';
            changed = true;
          }
        } else if (next[f.id] === undefined) {
          next[f.id] = f.type === 'toggle' ? 'false' : f.type === 'number' ? '0' : '';
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [activeProduct]);

  const isZebra =
    isCustomizedBlind && String(fieldValues['blind_type'] || '').toLowerCase().includes('zebra');
  const blindFamilyKey = isZebra ? 'zebra-blind' : 'roller-ready-with-pelmet';

  const blindMotorOptions = useMemo(
    () => (isCustomizedBlind ? getMotorOptionsForProduct(blindFamilyKey) : []),
    [isCustomizedBlind, blindFamilyKey]
  );

  // If switching from Zebra -> Roller while step-control motor is selected, revert to 3_wire
  useEffect(() => {
    if (!isCustomizedBlind) return;
    if (!blindMotorOptions.some((m) => m.key === blindMotorType)) {
      setBlindMotorType('3_wire');
    }
  }, [isCustomizedBlind, blindMotorOptions, blindMotorType]);

  const activeBlindMotorOpt = useMemo(
    () => getMotorOption(blindFamilyKey, blindMotorType),
    [blindFamilyKey, blindMotorType]
  );

  const blindRemoteOptions = useMemo(
    () => (isCustomizedBlind ? getRemoteOptionsForMotor(blindMotorType) : []),
    [isCustomizedBlind, blindMotorType]
  );

  // Keep remote selection valid for active motor
  useEffect(() => {
    if (!isCustomizedBlind || blindDrive !== 'Motorized') return;
    if (!activeBlindMotorOpt.requiresRemote) {
      setBlindRemoteType('none');
      return;
    }
    if (!blindRemoteOptions.some((r) => r.key === blindRemoteType)) {
      setBlindRemoteType(blindRemoteOptions[0]?.key || 'single');
    }
  }, [isCustomizedBlind, blindDrive, activeBlindMotorOpt.requiresRemote, blindRemoteOptions, blindRemoteType]);

  // Curtain Track state helpers
  const trackStyleVal = isCurtainTrack ? String(fieldValues['track_style'] || '').toLowerCase() : '';
  const isThreePleatTrack =
    isCurtainTrack && (trackStyleVal.includes('3-pleat') || trackStyleVal.includes('triple'));
  const trackMotorVal = isCurtainTrack ? String(fieldValues['motorization'] || '').toLowerCase() : '';
  const trackIsFourWire = isCurtainTrack && trackMotorVal.includes('4-wire');
  const trackRemoteAllowed = !isCurtainTrack || !trackIsFourWire;

  function handleUnitSwitch(next: UnitSystem) {
    if (next === unitSystem) return;
    setRows((prev) =>
      prev.map((row) => {
        const w = parseFloat(row.width);
        const h = parseFloat(row.height);
        return {
          ...row,
          width: Number.isFinite(w) && w > 0 ? String(convertFromInches(convertToInches(w, unitSystem), next)) : row.width,
          height:
            Number.isFinite(h) && h > 0
              ? String(convertFromInches(convertToInches(h, unitSystem), next))
              : row.height,
        };
      })
    );
    setUnitSystem(next);
  }

  function updateRow(rowId: string, patch: Partial<OrderSizeRow>) {
    setRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, ...patch } : r)));
  }

  function addRow(cloneFrom?: OrderSizeRow) {
    const newRow = makeRow({
      width: cloneFrom ? cloneFrom.width : '',
      height: cloneFrom ? cloneFrom.height : isCurtainTrack ? '' : '60',
      roomTag: '',
      runnersInput: cloneFrom ? cloneFrom.runnersInput : '',
      qty: cloneFrom ? cloneFrom.qty : minQty,
    });
    setRows((prev) => [...prev, newRow]);
    setTimeout(() => {
      inputRefs.current[`${newRow.id}:width`]?.focus();
    }, 30);
  }

  function removeRow(rowId: string) {
    setRows((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.id !== rowId)));
  }

  // Enter-to-next keyboard navigation across every row field
  function handleRowKeyDown(
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    rowId: string,
    field: 'width' | 'height' | 'roomTag' | 'runners' | 'qty'
  ) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const order: Array<'width' | 'height' | 'roomTag' | 'runners' | 'qty'> = isCurtainTrack
      ? ['width', 'height', 'roomTag', 'runners', 'qty']
      : ['width', 'height', 'roomTag', 'qty'];
    const idx = order.indexOf(field);
    if (idx < order.length - 1) {
      const nextField = order[idx + 1];
      inputRefs.current[`${rowId}:${nextField}`]?.focus();
    } else if (rowIndex < rows.length - 1) {
      const nextRowId = rows[rowIndex + 1].id;
      inputRefs.current[`${nextRowId}:width`]?.focus();
    } else {
      addRow(rows[rowIndex]);
    }
  }

  // Per-row computed pricing & runner recommendation
  const computedRows = useMemo(() => {
    const baseUnitRate = isCustomizedBlind && isZebra ? 480 : activeProduct.basePrice;
    const minW = isCurtainTrack ? 0 : convertFromInches(activeProduct.minWidthIn, unitSystem);
    const maxW = isCurtainTrack ? Infinity : convertFromInches(activeProduct.maxWidthIn, unitSystem);
    const minH = isCurtainTrack ? 0 : convertFromInches(activeProduct.minHeightIn, unitSystem);
    const maxH = isCurtainTrack ? Infinity : convertFromInches(activeProduct.maxHeightIn, unitSystem);

    return rows.map((row) => {
      const hasW = row.width.trim() !== '' && Number.isFinite(parseFloat(row.width));
      const parsedW = hasW ? parseFloat(row.width) : 0;
      const hasH = row.height.trim() !== '' && Number.isFinite(parseFloat(row.height));
      const parsedH = hasH ? Math.max(0, parseFloat(row.height)) : 0;

      const widthIn = convertToInches(parsedW, unitSystem);
      const heightIn = hasH ? convertToInches(parsedH, unitSystem) : 0;

      const widthError = isCurtainTrack
        ? !hasW || parsedW <= 0
          ? 'Enter valid width (> 0)'
          : ''
        : !hasW || widthIn < activeProduct.minWidthIn || widthIn > activeProduct.maxWidthIn
          ? `Width must be ${minW}–${maxW} ${unitSystem}`
          : '';

      const effectiveMinH = activeProduct.allowHeightZero || isCurtainTrack ? 0 : activeProduct.minHeightIn;
      const heightError = isCurtainTrack
        ? parsedH < 0
          ? 'Height cannot be negative'
          : ''
        : !hasH || parsedH < 0 || heightIn < effectiveMinH || heightIn > activeProduct.maxHeightIn
          ? `Height must be ${activeProduct.allowHeightZero ? 0 : minH}–${maxH} ${unitSystem}`
          : '';

      const rawAreaSqFt = Number(Math.max(0, (widthIn * heightIn) / 144).toFixed(2));
      const billableSqFt = Math.max(activeProduct.minChargeableSqFt || 0, rawAreaSqFt);
      const runningFt = Math.max(0, Number((widthIn / 12).toFixed(2)));

      const recommendedRunners = isCurtainTrack
        ? isThreePleatTrack
          ? rawAreaSqFt > 0
            ? Math.round(rawAreaSqFt * 3)
            : 0
          : widthIn > 0
            ? Math.max(1, Math.round(runningFt * 5) + 1)
            : 0
        : 0;

      const customRunnerNum = parseInt(row.runnersInput, 10);
      const hasCustomRunners =
        row.runnersInput.trim() !== '' && Number.isFinite(customRunnerNum) && customRunnerNum > 0;
      const effectiveRunners = hasCustomRunners ? customRunnerNum : recommendedRunners;

      let baseRrp = 0;
      if (activeProduct.pricingModel === 'per_sqft') {
        baseRrp = billableSqFt * baseUnitRate;
      } else if (activeProduct.pricingModel === 'per_running_ft') {
        baseRrp = Math.max(1, runningFt) * baseUnitRate;
      } else {
        baseRrp = baseUnitRate;
      }

      let addonsRrp = 0;
      let motorDpTotal = 0;
      const specParts: string[] = [];
      let designLink = '';

      if (isCurtainTrack) {
        if (effectiveRunners > 0) {
          specParts.push(
            hasCustomRunners
              ? `Runners: ${effectiveRunners} pcs`
              : `Runners: ${effectiveRunners} pcs (Recommended)`
          );
        } else if (isThreePleatTrack) {
          specParts.push('Runners: 3/sq.ft (Recommended)');
        }
      }

      // Customized Blind motor & remote DP pricing (matches standard Roller & Zebra!)
      let blindMotorDp = 0;
      let blindRemoteRrp = 0;
      if (isCustomizedBlind && blindDrive === 'Motorized') {
        const safeBlindRemote: RemoteType = activeBlindMotorOpt.requiresRemote
          ? blindRemoteOptions.some((r) => r.key === blindRemoteType)
            ? blindRemoteType
            : (blindRemoteOptions[0]?.key || 'single')
          : 'none';
        blindMotorDp = getMotorDpPrice(blindFamilyKey, blindMotorType);
        blindRemoteRrp = activeBlindMotorOpt.requiresRemote
          ? getRemoteRrpPrice(safeBlindRemote, blindMotorType)
          : 0;
        motorDpTotal += blindMotorDp;
        addonsRrp += blindRemoteRrp;
        specParts.push(`Motor: ${activeBlindMotorOpt.label} (₹${blindMotorDp.toLocaleString('en-IN')} DP)`);
        if (!activeBlindMotorOpt.requiresRemote) {
          specParts.push('Remote: Not Included');
        } else {
          const rOpt = blindRemoteOptions.find((r) => r.key === safeBlindRemote);
          if (rOpt) specParts.push(`Remote: ${rOpt.label}`);
        }
      }

      for (const f of activeProduct.fields || []) {
        const val = fieldValues[f.id] ?? '';
        if (f.type === 'select') {
          if (isCurtainTrack && f.id === 'remote_channel' && !trackRemoteAllowed) continue;
          const opt = (f.options || []).find((o) => o.label === val);
          const rawRate = opt?.extraPrice || 0;
          const rate =
            isCustomizedBlind && f.id === 'blind_type'
              ? 0
              : f.id === 'pelmet_option' && isCustomizedBlind && isZebra
                ? 0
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
          const isTrackMotorField = isCurtainTrack && f.id === 'motorization';
          if (isTrackMotorField) {
            motorDpTotal += extra;
          } else {
            addonsRrp += extra;
          }
          if (val) {
            const isRedundantSpec =
              isCustomizedBlind &&
              (f.id === 'blind_type' ||
                f.id === 'pelmet_option' ||
                f.id === 'control_side' ||
                f.label.toLowerCase().includes('blind') ||
                f.label.toLowerCase().includes('pelmet'));
            if (!isRedundantSpec) {
              const suffix =
                rate > 0
                  ? isTrackMotorField
                    ? ` (+₹${extra} DP)`
                    : mode === 'per_sqft'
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
          if (val === 'true') {
            const isRedundantSpec = isCustomizedBlind && f.label.toLowerCase().includes('pelmet');
            const extra = f.pricePerUnit || 0;
            addonsRrp += extra;
            if (!isRedundantSpec) {
              specParts.push(`${f.label}: Yes${extra > 0 ? ` (+₹${extra})` : ''}`);
            }
          }
        } else if (f.type === 'link') {
          if (val.trim()) designLink = val.trim();
        } else if (f.type === 'photo') {
          // Kept strictly in separate attachment, never in PI specs text
        } else if (val.trim()) {
          specParts.push(`${f.label}: ${val.trim()}`);
        }
      }

      const motorGrossRrp = getMotorGrossRrpForDiscount(motorDpTotal, discountPercent);
      const rrpUnitPrice = Number((baseRrp + addonsRrp + motorGrossRrp).toFixed(2));
      const netUnitPrice = Number((applyTradeDiscount(baseRrp + addonsRrp, discountPercent) + motorDpTotal).toFixed(2));
      const safeQty = Math.max(minQty, Math.floor(row.qty || 1));
      const lineTotal = Number((netUnitPrice * safeQty).toFixed(2));

      const isMotorizedLine =
        (isCustomizedBlind && blindDrive === 'Motorized') ||
        (isCurtainTrack && motorDpTotal > 0);

      const effectiveGstSlab: GstSlab =
        gstSlab && gstSlab !== 'auto'
          ? gstSlab
          : isCustomizedBlind
            ? 'auto'
            : (String(activeProduct.gstRate) as GstSlab);

      const rowPelmetVal = String(fieldValues['pelmet_option'] || fieldValues['pelmet_type'] || '');
      const rowWithPelmet =
        (isCustomizedBlind && isZebra) ||
        (rowPelmetVal.toLowerCase().includes('with pelmet') &&
          !rowPelmetVal.toLowerCase().includes('without'));
      const rowShadeType: ShadeCategory = isCurtainTrack
        ? 'Roller Ready (Without Pelmet)'
        : isZebra
          ? 'Zebra Blind'
          : rowWithPelmet
            ? 'Roller Ready (With Pelmet)'
            : 'Roller Ready (Without Pelmet)';

      const gst = calculateLineGst({
        shadeType: rowShadeType,
        controlSide: isMotorizedLine ? 'Motorized' : 'Right',
        unitWholesalePrice: netUnitPrice,
        motorRrpPrice: motorGrossRrp,
        motorDpPrice: motorDpTotal,
        discountPercent,
        quantity: safeQty,
        remoteType:
          isCustomizedBlind && blindDrive === 'Motorized' && activeBlindMotorOpt.requiresRemote
            ? blindRemoteType
            : 'none',
        motorType: isCustomizedBlind && blindDrive === 'Motorized' ? blindMotorType : undefined,
        gstSlab: effectiveGstSlab,
      });

      const effectiveRatePerSqFt = Number(
        (billableSqFt > 0 ? (baseRrp + (addonsRrp - blindRemoteRrp)) / billableSqFt : baseUnitRate).toFixed(2)
      );

      return {
        row,
        widthIn,
        heightIn,
        hasH,
        parsedW,
        parsedH,
        widthError,
        heightError,
        rawAreaSqFt,
        billableSqFt,
        runningFt,
        recommendedRunners,
        hasCustomRunners,
        effectiveRunners,
        baseRrp,
        addonsRrp,
        motorDpTotal,
        blindMotorDp,
        blindRemoteRrp,
        rrpUnitPrice,
        netUnitPrice,
        safeQty,
        lineTotal,
        gst,
        effectiveRatePerSqFt,
        specText: specParts.join(' · '),
        designLink,
        isMotorizedLine,
      };
    });
  }, [
    rows,
    unitSystem,
    activeProduct,
    fieldValues,
    discountPercent,
    gstSlab,
    isCustomizedBlind,
    isZebra,
    isCurtainTrack,
    isThreePleatTrack,
    trackRemoteAllowed,
    blindDrive,
    blindFamilyKey,
    blindMotorType,
    blindRemoteType,
    activeBlindMotorOpt,
    blindRemoteOptions,
    minQty,
  ]);

  const hasAnyError = computedRows.some((r) => Boolean(r.widthError || r.heightError));
  const totalPieces = computedRows.reduce((s, r) => s + r.safeQty, 0);
  const grandTotalWithGst = Number(
    computedRows.reduce((s, r) => s + r.gst.lineTotalWithGst, 0).toFixed(2)
  );
  const grandNetSubtotal = Number(
    computedRows.reduce((s, r) => s + r.lineTotal, 0).toFixed(2)
  );

  async function handleFieldPhotoPick(fieldId: string, files: FileList | null) {
    if (!files || files.length === 0) return;
    setPhotoBusyId(fieldId);
    setErrorMsg('');
    try {
      const file = files[0];
      const check = isSupportedArtworkFile(file);
      if (!check.ok) {
        throw new Error(
          'Unsupported format. Please upload JPG, PNG, WebP, GIF, BMP, AVIF, PDF, CDR, AI, EPS, SVG, or ZIP.'
        );
      }
      if (file.size > MAX_ARTWORK_FILE_BYTES) {
        throw new Error(
          `This file is ${formatFileSizeBytes(file.size)}. Maximum allowed size is 50 MB per file.`
        );
      }
      const pendingId = storePendingArtworkFile(file);
      const dataUrl = await readDesignFileToDataUrl(file, 900, 0.78);
      setPendingFileIds((prev) => ({ ...prev, [fieldId]: pendingId }));
      setFileSizes((prev) => ({ ...prev, [fieldId]: file.size }));
      setFieldValues((prev) => ({ ...prev, [fieldId]: dataUrl || `pending://${pendingId}` }));
      setPhotoNames((prev) => ({ ...prev, [fieldId]: file.name }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process design file.');
    } finally {
      setPhotoBusyId(null);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    const firstErr = computedRows.find((r) => r.widthError || r.heightError);
    if (firstErr) {
      setErrorMsg(firstErr.widthError || firstErr.heightError);
      return;
    }

    for (const f of activeProduct.fields || []) {
      if (isCustomizedBlind && isZebra && f.id === 'pelmet_option') continue;
      if (isCustomizedBlind && f.id === 'control_side' && blindDrive === 'Motorized') continue;
      if (isCurtainTrack && f.id === 'remote_channel' && !trackRemoteAllowed) continue;
      if (f.required && !String(fieldValues[f.id] || '').trim()) {
        setErrorMsg(`Please fill required field: ${f.label}`);
        return;
      }
    }

    const pelmetFieldValue = String(fieldValues['pelmet_option'] || fieldValues['pelmet_type'] || '');
    const rollerWithPelmet =
      pelmetFieldValue.toLowerCase().includes('with pelmet') &&
      !pelmetFieldValue.toLowerCase().includes('without');
    const effectiveWithPelmet = isCustomizedBlind && isZebra ? true : rollerWithPelmet;

    const controlSideValue = String(fieldValues['control_side'] || '');
    const manualControlSide = controlSideValue.toLowerCase().includes('left') ? 'Left' : 'Right';

    const effectiveShadeType: ShadeCategory = isCurtainTrack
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
      : isCurtainTrack
        ? isThreePleatTrack
          ? 'Motorized Curtain Track — 3-Pleat'
          : 'Motorized Curtain Track — Arabian'
        : activeProduct.name;

    const photoField = (activeProduct.fields || []).find((f) => {
      const v = String(fieldValues[f.id] || '');
      return f.type === 'photo' && (v.startsWith('data:') || v.startsWith('pending://'));
    });
    const photoVal = photoField ? String(fieldValues[photoField.id] || '') : '';
    const photoPendingId = photoField ? pendingFileIds[photoField.id] : undefined;
    const photoSize = photoField ? fileSizes[photoField.id] : undefined;
    const photoFileName = photoField ? photoNames[photoField.id] || 'custom-artwork.jpg' : undefined;

    for (const calc of computedRows) {
      const wt = calculateLineWeight(
        effectiveShadeType,
        calc.rawAreaSqFt || Math.max(1, calc.runningFt),
        calc.safeQty,
        transportSettings,
        calc.isMotorizedLine ? 'Motorized' : manualControlSide
      );

      const effectiveControlSide: 'Left' | 'Right' | 'Motorized' = calc.isMotorizedLine
        ? 'Motorized'
        : manualControlSide;

      const effectiveRemoteType: RemoteType =
        isCustomizedBlind && blindDrive === 'Motorized' && activeBlindMotorOpt.requiresRemote
          ? blindRemoteType
          : 'none';

      const item: ConfiguredLineItem = {
        localId: generateSafeId('item'),
        productId: activeProduct.id,
        productName: effectiveProductName,
        shadeType: effectiveShadeType,
        materialCode: activeProduct.code,
        materialName: effectiveProductName,
        swatchHex: isCurtainTrack ? '#334155' : isZebra ? '#64748B' : '#1D4ED8',
        roomTag: calc.row.roomTag.trim(),
        width: calc.parsedW,
        height: isCurtainTrack && !calc.hasH ? 0 : calc.parsedH,
        unitSystem,
        widthInches: calc.widthIn,
        heightInches: isCurtainTrack && !calc.hasH ? 0 : calc.heightIn,
        areaSqFt: calc.rawAreaSqFt > 0 ? calc.rawAreaSqFt : Number(Math.max(1, calc.runningFt).toFixed(2)),
        withPelmet: isCustomizedBlind ? effectiveWithPelmet : false,
        pelmetType: isCustomizedBlind
          ? effectiveWithPelmet
            ? 'With Pelmet'
            : 'Without Pelmet'
          : 'Without Pelmet',
        mountType: 'Inside Mount',
        controlSide: effectiveControlSide,
        splitParts: 1,
        calculatedMoq: minQty,
        moqBreakdown: {
          baseCategoryMoq: minQty,
          dimensionAdjustment: 0,
          dimensionRuleLabel: 'Standard',
          pelmetAdjustment: 0,
          pelmetRuleLabel: 'Standard',
          finalMoq: minQty,
        },
        quantity: calc.safeQty,
        rrpUnitPrice: calc.rrpUnitPrice,
        discountPercent,
        unitWholesalePrice: calc.netUnitPrice,
        lineTotal: calc.lineTotal,
        blindGstRate: calc.gst.blindGstRate,
        blindGstAmount: calc.gst.blindGstAmount,
        motorUnitPrice: calc.gst.motorUnitPrice,
        motorGstAmount: calc.gst.motorGstAmount,
        gstAmount: calc.gst.gstAmount,
        lineTotalWithGst: calc.gst.lineTotalWithGst,
        unitWeightGrams: wt.unitWeightGrams,
        lineWeightKg: wt.lineWeightKg,
        remoteType: effectiveRemoteType,
        ...(isCustomizedBlind && blindDrive === 'Motorized'
          ? { motorType: blindMotorType, motorRrpPrice: calc.blindMotorDp }
          : {}),
        ...(calc.specText ? { customSpecsText: calc.specText } : {}),
        ...(calc.designLink
          ? {
              customDesignLink: /^https?:\/\//i.test(calc.designLink)
                ? calc.designLink
                : `https://${calc.designLink}`,
            }
          : {}),
        ...(photoVal.startsWith('data:') ? { customDesignPhotoDataUrl: photoVal } : {}),
        ...(photoFileName ? { customDesignPhotoName: photoFileName } : {}),
        ...(photoPendingId ? { customDesignPendingFileId: photoPendingId } : {}),
        ...(photoSize ? { customDesignFileSizeBytes: photoSize } : {}),
      };

      onAddLineItem(item);
    }

    if (inline) {
      setRows([makeRow({ width: isCurtainTrack ? '' : '48', height: isCurtainTrack ? '' : '60', qty: minQty })]);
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
          : 'bg-white border-2 border-[#CBD5E1] rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden'
      }
      onClick={inline ? undefined : (e) => e.stopPropagation()}
    >
      <div className="px-5 py-4 border-b border-[#E2E5E9] flex items-start justify-between gap-3 bg-[#0F172A] text-white">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-blue-600 text-white">
              {activeProduct.code}
            </span>
            <span className="text-[11px] font-semibold text-blue-200">
              {activeProduct.categoryLabel}
            </span>
            <span className="text-[11px] font-mono font-bold text-emerald-300">
              {getGstSlabLabel(
                gstSlab && gstSlab !== 'auto'
                  ? gstSlab
                  : isCustomizedBlind
                    ? 'auto'
                    : (String(activeProduct.gstRate) as GstSlab)
              )}
            </span>
          </div>
          <h2 className="text-lg font-extrabold tracking-tight text-white">{activeProduct.name}</h2>
          {activeProduct.description && (
            <p className="text-xs text-slate-300 mt-0.5">{activeProduct.description}</p>
          )}
        </div>
        {!inline && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className={inline ? 'p-5 space-y-5' : 'flex-1 overflow-y-auto p-5 space-y-5'}>
        {/* 1. Multi-Line Sizes & Locations */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
              <Ruler className="w-4 h-4 text-[#2563EB]" />
              <span>
                Sizes &amp; Locations ({rows.length} {rows.length === 1 ? 'Line' : 'Lines'})
              </span>
              <span className="text-[10px] font-medium normal-case tracking-normal text-slate-500">
                · Press Enter to move to next box
              </span>
            </span>
            <div className="inline-flex p-0.5 bg-slate-200 border border-slate-300 rounded-lg">
              <button
                type="button"
                onClick={() => handleUnitSwitch('in')}
                className={`px-3 py-1 text-xs font-mono font-bold rounded-md cursor-pointer ${
                  unitSystem === 'in' ? 'bg-[#0F172A] text-white shadow-sm' : 'text-slate-700'
                }`}
              >
                in
              </button>
              <button
                type="button"
                onClick={() => handleUnitSwitch('cm')}
                className={`px-3 py-1 text-xs font-mono font-bold rounded-md cursor-pointer ${
                  unitSystem === 'cm' ? 'bg-[#0F172A] text-white shadow-sm' : 'text-slate-700'
                }`}
              >
                cm
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {computedRows.map((calc, idx) => {
              const { row } = calc;
              return (
                <div
                  key={row.id}
                  className="p-3 bg-slate-50 border border-slate-300 rounded-xl space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="px-2 py-0.5 text-[11px] font-mono font-extrabold rounded bg-[#0F172A] text-white">
                        #{idx + 1}
                      </span>
                      <span className="text-[11px] font-mono font-semibold text-slate-600">
                        {isCurtainTrack
                          ? `${calc.runningFt.toFixed(2)} r.ft`
                          : `${calc.billableSqFt.toFixed(2)} sq.ft`}
                      </span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => addRow(row)}
                        title="Duplicate line"
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-slate-700 bg-white hover:bg-blue-50 hover:text-blue-700 border border-slate-300 rounded-md cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </button>
                      {rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeRow(row.id)}
                          title="Remove line"
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className={`grid grid-cols-2 ${isCurtainTrack ? 'sm:grid-cols-5' : 'sm:grid-cols-4'} gap-2.5`}>
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-700 mb-1">
                        Width ({unitSystem}) *
                      </label>
                      <input
                        ref={(el) => {
                          inputRefs.current[`${row.id}:width`] = el;
                        }}
                        type="number"
                        step="0.1"
                        value={row.width}
                        placeholder="e.g. 60"
                        onChange={(e) => updateRow(row.id, { width: e.target.value })}
                        onKeyDown={(e) => handleRowKeyDown(e, idx, row.id, 'width')}
                        className={`w-full px-2.5 py-2 text-sm font-mono font-bold bg-white border rounded-lg focus:outline-none ${
                          calc.widthError ? 'border-red-500' : 'border-slate-300 focus:border-[#2563EB]'
                        }`}
                      />
                      {calc.widthError && <p className="text-[10px] font-semibold text-red-600 mt-0.5">{calc.widthError}</p>}
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-700 mb-1">
                        Height ({unitSystem}){isCurtainTrack ? ' (Opt.)' : ' *'}
                      </label>
                      <input
                        ref={(el) => {
                          inputRefs.current[`${row.id}:height`] = el;
                        }}
                        type="number"
                        step="0.1"
                        value={row.height}
                        placeholder={isCurtainTrack ? 'Optional' : 'e.g. 60'}
                        onChange={(e) => updateRow(row.id, { height: e.target.value })}
                        onKeyDown={(e) => handleRowKeyDown(e, idx, row.id, 'height')}
                        className={`w-full px-2.5 py-2 text-sm font-mono font-bold bg-white border rounded-lg focus:outline-none ${
                          calc.heightError ? 'border-red-500' : 'border-slate-300 focus:border-[#2563EB]'
                        }`}
                      />
                      {calc.heightError && <p className="text-[10px] font-semibold text-red-600 mt-0.5">{calc.heightError}</p>}
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-700 mb-1">
                        Room / Location
                      </label>
                      <input
                        ref={(el) => {
                          inputRefs.current[`${row.id}:roomTag`] = el;
                        }}
                        type="text"
                        maxLength={80}
                        value={row.roomTag}
                        placeholder="e.g. Hall"
                        onChange={(e) => updateRow(row.id, { roomTag: e.target.value })}
                        onKeyDown={(e) => handleRowKeyDown(e, idx, row.id, 'roomTag')}
                        className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                      />
                    </div>

                    {isCurtainTrack && (
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-700 mb-1">
                          Total Runners
                        </label>
                        <input
                          ref={(el) => {
                            inputRefs.current[`${row.id}:runners`] = el;
                          }}
                          type="number"
                          min="1"
                          step="1"
                          value={row.runnersInput}
                          placeholder={calc.recommendedRunners > 0 ? `Rec: ${calc.recommendedRunners}` : 'Auto'}
                          onChange={(e) => updateRow(row.id, { runnersInput: e.target.value })}
                          onKeyDown={(e) => handleRowKeyDown(e, idx, row.id, 'runners')}
                          className="w-full px-2.5 py-2 text-sm font-mono font-bold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                        />
                        <div className="flex items-center justify-between gap-1 mt-0.5">
                          <span className="text-[10px] font-medium text-slate-600">
                            {isThreePleatTrack
                              ? calc.recommendedRunners > 0
                                ? `Rec: ${calc.recommendedRunners} (3/sq.ft)`
                                : '3/sq.ft (add height)'
                              : calc.recommendedRunners > 0
                                ? `Rec: ${calc.recommendedRunners} (5+1/ft)`
                                : '5+1 per ft'}
                          </span>
                          {calc.hasCustomRunners && calc.recommendedRunners > 0 && (
                            <button
                              type="button"
                              onClick={() => updateRow(row.id, { runnersInput: '' })}
                              className="text-[10px] font-bold text-blue-700 hover:underline cursor-pointer"
                            >
                              Use Rec.
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-700 mb-1">
                        Qty
                      </label>
                      <input
                        ref={(el) => {
                          inputRefs.current[`${row.id}:qty`] = el;
                        }}
                        type="number"
                        min={minQty}
                        max={5000}
                        step="1"
                        value={row.qty}
                        onChange={(e) =>
                          updateRow(row.id, {
                            qty: Math.max(minQty, parseInt(e.target.value, 10) || minQty),
                          })
                        }
                        onKeyDown={(e) => handleRowKeyDown(e, idx, row.id, 'qty')}
                        className="w-full px-2.5 py-2 text-sm font-mono font-bold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => addRow()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-xl cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Another {isCurtainTrack ? 'Track' : 'Blind'} Line</span>
          </button>
        </div>

        {/* 2. Product Specifications & Accessories */}
        <div className="pt-4 border-t border-[#E2E5E9] space-y-3.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
            <Sliders className="w-4 h-4 text-[#2563EB]" />
            <span>Specifications &amp; Accessories</span>
          </span>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {(activeProduct.fields || []).map((field) => {
              const val = fieldValues[field.id] ?? '';

              if (field.type === 'select') {
                // Customized Blind: Roller vs Zebra toggle
                if (isCustomizedBlind && field.id === 'blind_type') {
                  return (
                    <div key={field.id} className="sm:col-span-2 space-y-1.5">
                      <label className="block text-xs font-bold text-[#0F172A]">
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
                                    const noPelmetOpt = pelmetField?.options?.find((po) =>
                                      po.label.toLowerCase().includes('without')
                                    );
                                    if (noPelmetOpt) next['pelmet_option'] = noPelmetOpt.label;
                                  }
                                  return next;
                                })
                              }
                              className={`px-3 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                                selected ? 'bg-[#2563EB] text-white shadow-sm' : 'text-slate-800 hover:bg-white/70'
                              }`}
                            >
                              <span className="block">{optIsZebra ? 'Zebra Blind' : 'Roller Blind'}</span>
                              <span
                                className={`block text-[11px] font-mono font-semibold ${
                                  selected ? 'text-blue-100' : 'text-slate-600'
                                }`}
                              >
                                {optIsZebra ? '₹480/sq.ft · Pelmet incl.' : '₹230/sq.ft RRP'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                }

                // Customized Blind: Pelmet Option (Roller only)
                if (isCustomizedBlind && field.id === 'pelmet_option') {
                  if (isZebra) {
                    return (
                      <div
                        key={field.id}
                        className="sm:col-span-2 px-3 py-2 rounded-xl bg-purple-50 border border-purple-200 text-xs font-semibold text-purple-900 flex items-center gap-2"
                      >
                        <Check className="w-4 h-4 text-purple-700 shrink-0" />
                        <span>Zebra Blind · Standard pelmet included</span>
                      </div>
                    );
                  }
                  return (
                    <div key={field.id} className="space-y-1.5">
                      <label className="block text-xs font-bold text-[#0F172A]">Pelmet Option</label>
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
                              onClick={() => setFieldValues((prev) => ({ ...prev, [field.id]: opt.label }))}
                              className={`px-2.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                selected ? 'bg-[#2563EB] text-white shadow-sm' : 'text-slate-800 hover:bg-white/70'
                              }`}
                            >
                              <span className="block whitespace-nowrap">
                                {withPelmet ? 'With Pelmet' : 'Without Pelmet'}
                              </span>
                              <span className={`block text-[10px] font-mono ${selected ? 'text-blue-100' : 'text-slate-600'}`}>
                                {withPelmet ? '₹280/sq.ft' : '₹230/sq.ft'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                }

                // Customized Blind: Drive (Manual / Motorized) + Chain Side OR Motor & Remote (DP)
                if (isCustomizedBlind && field.id === 'control_side') {
                  return (
                    <div key={field.id} className="sm:col-span-2 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-[#0F172A]">Drive Type</label>
                          <div className="grid grid-cols-2 p-1 bg-slate-200 border border-slate-300 rounded-xl gap-1">
                            {(['Manual', 'Motorized'] as DriveType[]).map((mode) => (
                              <button
                                key={mode}
                                type="button"
                                onClick={() => setBlindDrive(mode)}
                                className={`px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                  blindDrive === mode
                                    ? 'bg-[#2563EB] text-white shadow-sm'
                                    : 'text-slate-800 hover:bg-white/70'
                                }`}
                              >
                                {mode}
                              </button>
                            ))}
                          </div>
                        </div>

                        {blindDrive === 'Manual' && (
                          <div className="space-y-1.5">
                            <label className="block text-xs font-bold text-[#0F172A]">Chain Side</label>
                            <div className="grid grid-cols-2 p-1 bg-slate-200 border border-slate-300 rounded-xl gap-1">
                              {(field.options || []).map((opt) => {
                                const isLeft = opt.label.toLowerCase().includes('left');
                                const selected = val === opt.label;
                                return (
                                  <button
                                    key={opt.label}
                                    type="button"
                                    onClick={() => setFieldValues((prev) => ({ ...prev, [field.id]: opt.label }))}
                                    className={`px-3 py-2 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${
                                      selected ? 'bg-[#2563EB] text-white shadow-sm' : 'text-slate-800 hover:bg-white/70'
                                    }`}
                                  >
                                    {isLeft ? 'Left' : 'Right'}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      {blindDrive === 'Motorized' && (
                        <div className="p-3.5 bg-blue-50/80 border-2 border-blue-200 rounded-xl space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-blue-950">
                              <Zap className="w-4 h-4 text-blue-600" />
                              <span>{isZebra ? 'Zebra Motor & Remote' : 'Roller Motor & Remote'}</span>
                            </span>
                            <span className="text-[10px] font-bold text-blue-800 bg-white border border-blue-200 px-2 py-0.5 rounded">
                              DP · No trade discount
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-800 mb-1">
                                Motor Type
                              </label>
                              <select
                                value={blindMotorType}
                                onChange={(e) => setBlindMotorType(e.target.value as MotorType)}
                                className="w-full px-3 py-2 text-xs font-semibold bg-white border border-blue-300 rounded-lg focus:outline-none focus:border-blue-600"
                              >
                                {blindMotorOptions.map((m) => (
                                  <option key={m.key} value={m.key}>
                                    {m.label} — ₹{m.dpPrice.toLocaleString('en-IN')} DP
                                    {!m.requiresRemote ? ' (No Remote)' : ''}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {activeBlindMotorOpt.requiresRemote ? (
                              <div>
                                <label className="block text-[11px] font-bold text-slate-800 mb-1">
                                  Remote Control
                                </label>
                                <select
                                  value={
                                    blindRemoteOptions.some((r) => r.key === blindRemoteType)
                                      ? blindRemoteType
                                      : (blindRemoteOptions[0]?.key || 'single')
                                  }
                                  onChange={(e) => setBlindRemoteType(e.target.value as RemoteType)}
                                  className="w-full px-3 py-2 text-xs font-semibold bg-white border border-blue-300 rounded-lg focus:outline-none focus:border-blue-600"
                                >
                                  {blindRemoteOptions.map((r) => (
                                    <option key={r.key} value={r.key}>
                                      {r.label} (+₹{r.rrpPrice.toLocaleString('en-IN')} RRP)
                                    </option>
                                  ))}
                                </select>
                              </div>
                            ) : (
                              <div className="flex items-center px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-[11px] font-semibold text-amber-900">
                                4-Wire Motor selected — Remote is NOT included.
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                }

                // Curtain Track: clean segmented toggles for Track Type, Opening Direction, and Clamp Type
                if (isCurtainTrack && (field.id === 'track_style' || field.id === 'opening_type' || field.id === 'wall_clamp')) {
                  return (
                    <div
                      key={field.id}
                      className={field.id === 'track_style' ? 'sm:col-span-2 space-y-1.5' : 'space-y-1.5'}
                    >
                      <label className="block text-xs font-bold text-[#0F172A]">
                        {field.label} {field.required ? '*' : ''}
                      </label>
                      <div className="grid grid-cols-2 p-1 bg-slate-200 border border-slate-300 rounded-xl gap-1">
                        {(field.options || []).map((opt) => {
                          const selected = val === opt.label;
                          return (
                            <button
                              key={opt.label}
                              type="button"
                              onClick={() => setFieldValues((prev) => ({ ...prev, [field.id]: opt.label }))}
                              className={`px-3 py-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                selected ? 'bg-[#2563EB] text-white shadow-sm' : 'text-slate-800 hover:bg-white/70'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                }

                // Curtain Track: Remote hidden notice when 4-Wire motor selected
                if (isCurtainTrack && field.id === 'remote_channel' && !trackRemoteAllowed) {
                  return (
                    <div
                      key={field.id}
                      className="sm:col-span-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900"
                    >
                      4-Wire Motor selected — Remote is NOT included.
                    </div>
                  );
                }

                return (
                  <div key={field.id} className="sm:col-span-2">
                    <label className="block text-xs font-bold text-[#0F172A] mb-1">
                      {field.label} {field.required ? '*' : ''}
                    </label>
                    <select
                      value={val}
                      onChange={(e) => setFieldValues((prev) => ({ ...prev, [field.id]: e.target.value }))}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    >
                      {(field.options || []).map((opt) => {
                        const mode =
                          field.priceMode ||
                          (field.id === 'pelmet_option' && activeProduct.pricingModel === 'per_sqft'
                            ? 'per_sqft'
                            : 'flat');
                        const isTrackMotorField = isCurtainTrack && field.id === 'motorization';
                        const rateSuffix =
                          opt.extraPrice > 0
                            ? isTrackMotorField
                              ? ` (+₹${opt.extraPrice.toLocaleString('en-IN')} DP)`
                              : mode === 'per_sqft'
                                ? ` (+${formatCurrency(opt.extraPrice)}/sq.ft RRP)`
                                : mode === 'per_running_ft'
                                  ? ` (+${formatCurrency(opt.extraPrice)}/r.ft RRP)`
                                  : ` (+${formatCurrency(opt.extraPrice)} RRP)`
                            : '';
                        return (
                          <option key={opt.label} value={opt.label}>
                            {opt.label}
                            {rateSuffix}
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
                        isOn ? 'bg-[#15803D] text-white' : 'bg-white text-[#475569] border border-[#CBD5E1]'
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
                    <label className="block text-xs font-bold text-[#0F172A] mb-1">
                      {field.label}
                      {field.unitLabel ? ` (${field.unitLabel})` : ''}
                      {(field.pricePerUnit || 0) > 0 ? ` · +${formatCurrency(field.pricePerUnit || 0)}/unit` : ''}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={val}
                      onChange={(e) => setFieldValues((prev) => ({ ...prev, [field.id]: e.target.value }))}
                      className="w-full px-3 py-2 text-sm font-mono font-bold border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                );
              }

              if (field.type === 'photo') {
                const isDataUrl = val.startsWith('data:');
                const isPending = val.startsWith('pending://');
                const hasFile = isDataUrl || isPending;
                const meta = hasFile ? getAttachmentFileMeta(isDataUrl ? val : '', photoNames[field.id]) : null;
                const realSizeLabel = fileSizes[field.id]
                  ? formatFileSizeBytes(fileSizes[field.id])
                  : meta
                    ? `${meta.sizeKb} KB`
                    : '';
                return (
                  <div
                    key={field.id}
                    className="sm:col-span-2 p-3 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-[#0F172A] block">
                          {field.label} {field.required ? '*' : ''}
                        </span>
                        <span className="text-[10px] font-medium text-[#64748B] block mt-0.5">
                          Max 50 MB per file · JPG, PNG, WebP, GIF, BMP, AVIF · PDF, CDR (CorelDRAW), AI, EPS, SVG, ZIP · Auto-compressed after 30 days
                        </span>
                      </div>
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#1D4ED8] bg-white hover:bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg cursor-pointer shrink-0">
                        <Camera className="w-3.5 h-3.5" />
                        <span>
                          {photoBusyId === field.id
                            ? 'Processing...'
                            : hasFile
                              ? 'Replace File'
                              : 'Upload Photo / PDF / CDR'}
                        </span>
                        <input
                          type="file"
                          accept={DESIGN_FILE_ACCEPT}
                          disabled={photoBusyId === field.id}
                          onChange={(e) => {
                            void handleFieldPhotoPick(field.id, e.target.files);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                      </label>
                    </div>
                    {hasFile && meta && (
                      <div className="flex items-center gap-3">
                        {isDataUrl && meta.isImage ? (
                          <img
                            src={val}
                            alt={field.label}
                            className="h-16 w-auto rounded border border-[#CBD5E1] bg-white object-contain"
                          />
                        ) : (
                          <div className="h-14 w-14 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] flex flex-col items-center justify-center shrink-0">
                            <FileText className="w-5 h-5 text-[#1D4ED8]" />
                            <span className="text-[9px] font-extrabold text-[#1E3A8A] tracking-wider uppercase mt-0.5">
                              {meta.badgeLabel}
                            </span>
                          </div>
                        )}
                        <div className="min-w-0">
                          <span className="text-xs font-mono text-[#334155] block truncate">
                            {photoNames[field.id] || 'Uploaded'} {realSizeLabel ? `(${realSizeLabel})` : ''}
                          </span>
                          <span className="text-[11px] font-semibold text-[#15803D]">
                            Full-quality file attached · Will upload on order placement &amp; auto-compress after 30 days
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
                    <label className="block text-xs font-bold text-[#0F172A] mb-1">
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
                      onChange={(e) => setFieldValues((prev) => ({ ...prev, [field.id]: e.target.value }))}
                      placeholder="https://drive.google.com/... or Shutterstock / Freepik URL"
                      className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                );
              }

              return (
                <div key={field.id} className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    {field.label} {field.required ? '*' : ''}
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={val}
                    onChange={(e) => setFieldValues((prev) => ({ ...prev, [field.id]: e.target.value }))}
                    placeholder={`Enter ${field.label}`}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* 3. Summary Bar */}
        <div className="p-4 bg-[#0F172A] text-white rounded-xl flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 text-xs">
            <div className="font-semibold text-slate-300">
              {rows.length} {rows.length === 1 ? 'Line' : 'Lines'} · {totalPieces} {totalPieces === 1 ? 'Pc' : 'Pcs'}
              {discountPercent > 0 ? ` · ${discountPercent}% Trade Discount applied` : ''}
            </div>
            <div className="font-mono text-slate-300">
              Subtotal (excl. GST): <strong className="text-white">{formatCurrency(grandNetSubtotal)}</strong>
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wider font-bold text-blue-300">
              Grand Total (incl. GST)
            </div>
            <div className="font-mono font-extrabold text-xl text-white">
              {formatCurrency(grandTotalWithGst)}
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
            disabled={hasAnyError}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-bold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#94A3B8] rounded-xl cursor-pointer shadow-sm"
          >
            <Check className="w-4 h-4" />
            <span>
              {rows.length > 1
                ? `Add All ${rows.length} Lines to Draft PO`
                : t.cfgAddToDraftPo}
            </span>
          </button>
        </div>
      </form>
    </div>
  );

  if (inline) return cardBody;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      {cardBody}
    </div>
  );
}
