import { useEffect, useMemo, useRef, useState } from 'react';
import ExcelJS from 'exceljs';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  CheckSquare,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  Hexagon,
  Image as ImageIcon,
  Layers,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Ruler,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
  Zap,
  ZoomIn,
} from 'lucide-react';
import { apiRequest } from '../api';
import { auth } from '../firebase';
import {
  downloadCsvOrderTemplate,
  downloadDecoratedExcelTemplate,
} from '../utils/excelOrderTemplate';
import {
  COMPANY_LOGO_URL,
  DEFAULT_TRANSPORT_SETTINGS,
  MOTORIZED_PELMET_RATE_PER_RUNNING_FT,
  aggregateOrderGst,
  applyTradeDiscount,
  buildBlindSpecsText,
  calculateLineGst,
  calculateLineWeight,
  calculatePelmetAddonPrice,
  calculateTransportCharge,
  calculateUnitPriceBreakdown,
  calculateWholesaleMoq,
  convertFromInches,
  convertToInches,
  detectDeliveryRegion,
  getChargeableWeightKg,
  getGstSlabLabel,
  getMinChargeableSqFt,
  getMotorOption,
  getMotorOptionsForProduct,
  getRemoteOptionsForMotor,
  getSplitPartMechanismSides,
} from '../data/catalog';
import {
  SPECIALTY_PRODUCT_IDS,
  resolveSpecialtyProduct,
} from '../data/customProductTemplates';
import { useI18n } from '../i18n/I18nContext';
import type {
  BracketClampType,
  ConfiguredLineItem,
  ControlSide,
  CustomProductDefinition,
  DriveType,
  GstSlab,
  MechanismSide,
  MotorType,
  RemoteType,
  SplitParts,
  TransportSettings,
  UnitSystem,
  WoodenSlatSize,
} from '../types';
import {
  getAllowedRollerPelmetOptions,
  isAnyStandardCatalogAllowed,
  isBlindFamilyAllowed,
  isCatalogAllowed,
  isRollerFamilyAllowed,
  normalizeAllowedPelmetChoice,
} from '../utils/catalogAccess';
import { formatCurrency, formatWholeCurrency, generateSafeId } from '../utils/formatters';
import { compressImageFileToDataUrl, resolveShadeImageUrl } from '../utils/shadeImageLookup';
import {
  ALL_SHADE_INDEX,
  getRollerProductVariant,
  resolveShadeQuery,
  type ShadeMatch,
} from '../utils/shadeResolver';
import {
  loadQuickOrderState,
  saveQuickOrderState,
  type StoredQuickOrderRow,
} from '../utils/draftStorage';
import { CustomProductConfiguratorModal } from './CustomProductConfiguratorModal';

const MAX_QUICK_ROWS = 200;

interface QuickOrderRow {
  id: string;
  shadeQuery: string;
  selectedMatch: ShadeMatch | null;
  withPelmet: boolean;
  unitSystem: UnitSystem;
  width: string;
  height: string;
  driveType: DriveType;
  motorType: MotorType;
  remoteType: RemoteType;
  mechanismSide: MechanismSide;
  woodenSlatSize: WoodenSlatSize;
  bracketType: BracketClampType;
  splitParts: SplitParts;
  quantity: number;
  roomTag: string;
}

interface QuickOrderSheetProps {
  dealerUid?: string;
  resetSignal?: number;
  token?: string;
  discountPercent?: number;
  gstSlab?: GstSlab;
  transportSettings?: TransportSettings;
  shippingAddress?: string;
  shadeImages?: Record<string, string>;
  customProducts?: CustomProductDefinition[];
  allowedCatalogs?: string[];
  draftItemCount?: number;
  onAddCustomLineItem?: (item: ConfiguredLineItem) => void;
  onOpenDraftPo?: () => void;
  onProceedToSubmitPo: (items: ConfiguredLineItem[]) => void;
}

function createBlankRow(unitSystem: UnitSystem): QuickOrderRow {
  return {
    id: generateSafeId('ROW'),
    shadeQuery: '',
    selectedMatch: null,
    withPelmet: true,
    unitSystem,
    width: '',
    height: '',
    driveType: 'Manual',
    motorType: '3_wire',
    remoteType: 'none',
    mechanismSide: 'Right',
    woodenSlatSize: '50mm',
    bracketType: 'Ceiling Clamp',
    splitParts: 1,
    quantity: 1,
    roomTag: '',
  };
}

interface HandwrittenReviewRow {
  id: string;
  included: boolean;
  shadeCode: string;
  width: string;
  height: string;
  unit: UnitSystem;
  quantity: number;
  parts: SplitParts;
  pelmet: boolean;
  drive: DriveType;
  remote: RemoteType;
  side: MechanismSide;
  room: string;
  matchedShade: ShadeMatch | null;
  rawNote?: string;
}

function serializeQuickRows(rows: QuickOrderRow[]): StoredQuickOrderRow[] {
  return rows.map((r) => ({
    id: r.id,
    shadeQuery: r.shadeQuery,
    selectedMatchKey: r.selectedMatch ? r.selectedMatch.key : null,
    withPelmet: r.withPelmet,
    unitSystem: r.unitSystem,
    width: r.width,
    height: r.height,
    driveType: r.driveType,
    motorType: r.motorType,
    remoteType: r.remoteType,
    mechanismSide: r.mechanismSide,
    woodenSlatSize: r.woodenSlatSize,
    bracketType: r.bracketType,
    splitParts: r.splitParts,
    quantity: r.quantity,
    roomTag: r.roomTag,
  }));
}

function hydrateQuickRows(
  stored: StoredQuickOrderRow[],
  allowedCatalogs?: string[]
): QuickOrderRow[] {
  return stored.map((r) => {
    let selectedMatch: ShadeMatch | null = null;
    if (r.selectedMatchKey) {
      const candidate = ALL_SHADE_INDEX.find((m) => m.key === r.selectedMatchKey) || null;
      if (candidate && isBlindFamilyAllowed(candidate.blindFamily, allowedCatalogs)) {
        selectedMatch = candidate;
      }
    }
    if (!selectedMatch && r.shadeQuery?.trim()) {
      const { exactMatches } = resolveShadeQuery(r.shadeQuery, allowedCatalogs);
      if (exactMatches.length > 0) selectedMatch = exactMatches[0];
    }
    const rawWithPelmet = typeof r.withPelmet === 'boolean' ? r.withPelmet : true;
    return {
      id: r.id || generateSafeId('ROW'),
      shadeQuery: r.shadeQuery || '',
      selectedMatch,
      withPelmet:
        selectedMatch?.blindFamily === 'Roller'
          ? normalizeAllowedPelmetChoice(rawWithPelmet, allowedCatalogs)
          : rawWithPelmet,
      unitSystem: r.unitSystem === 'cm' ? 'cm' : 'in',
      width: typeof r.width === 'string' ? r.width : '',
      height: typeof r.height === 'string' ? r.height : '',
      driveType: r.driveType === 'Motorized' ? 'Motorized' : 'Manual',
      motorType: r.motorType || '3_wire',
      remoteType: r.remoteType || 'none',
      mechanismSide: r.mechanismSide === 'Left' ? 'Left' : 'Right',
      woodenSlatSize: '50mm',
      bracketType: r.bracketType === 'Wall Clamp' ? 'Wall Clamp' : 'Ceiling Clamp',
      splitParts:
        r.splitParts === 2 || r.splitParts === 3 || r.splitParts === 4 ? r.splitParts : 1,
      quantity: typeof r.quantity === 'number' && r.quantity >= 1 ? r.quantity : 1,
      roomTag: typeof r.roomTag === 'string' ? r.roomTag : '',
    };
  });
}

export function QuickOrderSheet({
  dealerUid,
  resetSignal = 0,
  token,
  discountPercent = 0,
  gstSlab = 'auto',
  transportSettings = DEFAULT_TRANSPORT_SETTINGS,
  shippingAddress = '',
  shadeImages = {},
  customProducts = [],
  allowedCatalogs,
  draftItemCount = 0,
  onAddCustomLineItem,
  onOpenDraftPo,
  onProceedToSubmitPo,
}: QuickOrderSheetProps) {
  const { t } = useI18n();
  const [orderTab, setOrderTab] = useState<string>('standard');
  const [customAddedNotice, setCustomAddedNotice] = useState<string | null>(null);
  const { allowWithPelmet, allowWithoutPelmet } = getAllowedRollerPelmetOptions(allowedCatalogs);
  const standardTabAllowed = isAnyStandardCatalogAllowed(allowedCatalogs);

  const [defaultUnit, setDefaultUnit] = useState<UnitSystem>(() => {
    const saved = loadQuickOrderState(dealerUid);
    return saved?.defaultUnit || 'in';
  });
  const [rows, setRows] = useState<QuickOrderRow[]>(() => {
    const saved = loadQuickOrderState(dealerUid);
    if (saved && saved.rows.length > 0) {
      return hydrateQuickRows(saved.rows, allowedCatalogs);
    }
    return [createBlankRow('in')];
  });
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null);
  const [zoomPhoto, setZoomPhoto] = useState<{ code: string; url: string; label?: string } | null>(null);
  const [excelNotice, setExcelNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [excelBusy, setExcelBusy] = useState(false);
  const [scannedPhoto, setScannedPhoto] = useState<{ dataUrl: string; fileName: string } | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [aiExtracting, setAiExtracting] = useState(false);
  const [aiStatus, setAiStatus] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [lastScanSnapshot, setLastScanSnapshot] = useState<{
    photoUrl: string;
    fileName: string;
    rows: HandwrittenReviewRow[];
    summaryNote?: string;
  } | null>(null);
  const [handwrittenReviewModal, setHandwrittenReviewModal] = useState<{
    photoUrl: string;
    fileName: string;
    rows: HandwrittenReviewRow[];
    summaryNote?: string;
  } | null>(null);
  const [showScanPicker, setShowScanPicker] = useState(false);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const hydratedUidRef = useRef<string | null>(dealerUid || null);
  const prevSavedUidRef = useRef<string>('');
  const prevResetSignalRef = useRef<number>(resetSignal);
  const lastScannedRowIdsRef = useRef<string[]>([]);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);

  function stopLiveCamera() {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }

  useEffect(() => {
    return () => {
      stopLiveCamera();
    };
  }, []);

  async function openLiveCamera() {
    setShowScanPicker(false);
    setCameraError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      cameraInputRef.current?.click();
      return;
    }
    setCameraModalOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      cameraStreamRef.current = stream;
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      stopLiveCamera();
      setCameraModalOpen(false);
      // Automatically open native phone camera input if browser/iframe blocks getUserMedia
      cameraInputRef.current?.click();
    }
  }

  function handleCaptureFromLiveCamera() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setCameraError('Camera preview is still loading. Please wait a second and tap Capture.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setCameraError('Unable to capture frame.');
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setCameraError('Failed to save captured photo.');
          return;
        }
        const capturedFile = new File([blob], `order-sheet-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        stopLiveCamera();
        setCameraModalOpen(false);
        void handleQuickPhotoSelect([capturedFile] as unknown as FileList);
      },
      'image/jpeg',
      0.9
    );
  }

  useEffect(() => {
    if (!dealerUid) {
      hydratedUidRef.current = null;
      return;
    }
    if (hydratedUidRef.current !== dealerUid) {
      hydratedUidRef.current = dealerUid;
      const saved = loadQuickOrderState(dealerUid);
      if (saved && saved.rows.length > 0) {
        setDefaultUnit(saved.defaultUnit);
        setRows(hydrateQuickRows(saved.rows, allowedCatalogs));
      } else {
        setDefaultUnit('in');
        setRows([createBlankRow('in')]);
      }
    }
  }, [dealerUid, allowedCatalogs]);

  // Re-validate active sheet rows if Admin updates allowedCatalogs in real time
  useEffect(() => {
    setRows((prev) => {
      let changed = false;
      const next = prev.map((row) => {
        if (row.selectedMatch && !isBlindFamilyAllowed(row.selectedMatch.blindFamily, allowedCatalogs)) {
          changed = true;
          return { ...row, selectedMatch: null };
        }
        if (row.selectedMatch?.blindFamily === 'Roller') {
          const normalizedPelmet = normalizeAllowedPelmetChoice(row.withPelmet, allowedCatalogs);
          if (normalizedPelmet !== row.withPelmet) {
            changed = true;
            return { ...row, withPelmet: normalizedPelmet };
          }
        }
        if (!row.selectedMatch && row.shadeQuery.trim()) {
          const { exactMatches } = resolveShadeQuery(row.shadeQuery, allowedCatalogs);
          if (exactMatches.length > 0) {
            changed = true;
            const picked = exactMatches[0];
            return {
              ...row,
              selectedMatch: picked,
              withPelmet:
                picked.blindFamily === 'Roller'
                  ? normalizeAllowedPelmetChoice(row.withPelmet, allowedCatalogs)
                  : true,
            };
          }
        }
        return row;
      });
      return changed ? next : prev;
    });
  }, [allowedCatalogs]);

  useEffect(() => {
    if (!dealerUid || hydratedUidRef.current !== dealerUid) {
      prevSavedUidRef.current = '';
      return;
    }
    if (prevSavedUidRef.current !== dealerUid) {
      prevSavedUidRef.current = dealerUid;
      return;
    }
    const hasMeaningfulContent = rows.some(
      (r) =>
        r.shadeQuery.trim() !== '' ||
        r.width.trim() !== '' ||
        r.height.trim() !== '' ||
        r.roomTag.trim() !== '' ||
        r.quantity > 1 ||
        r.splitParts > 1 ||
        r.driveType === 'Motorized'
    );
    if (!hasMeaningfulContent && rows.length <= 1 && defaultUnit === 'in') {
      saveQuickOrderState(dealerUid, null);
      return;
    }
    saveQuickOrderState(dealerUid, {
      defaultUnit,
      rows: serializeQuickRows(rows),
    });
  }, [dealerUid, defaultUnit, rows]);

  useEffect(() => {
    if (prevResetSignalRef.current !== resetSignal) {
      prevResetSignalRef.current = resetSignal;
      setRows([createBlankRow(defaultUnit)]);
      setExcelNotice(null);
      setAiStatus(null);
      setScannedPhoto(null);
      setLastScanSnapshot(null);
      setHandwrittenReviewModal(null);
      lastScannedRowIdsRef.current = [];
      saveQuickOrderState(dealerUid, null);
    }
  }, [resetSignal, dealerUid, defaultUnit]);

  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const widthRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const heightRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const locationRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const qtyRefs = useRef<Record<string, HTMLInputElement | null>>({});

  function updateRow(rowId: string, updater: (prev: QuickOrderRow) => QuickOrderRow) {
    setRows((prev) => prev.map((r) => (r.id === rowId ? updater(r) : r)));
  }

  function handleShadeInputChange(rowId: string, value: string) {
    const { exactMatches } = resolveShadeQuery(value, allowedCatalogs);
    updateRow(rowId, (prev) => {
      if (exactMatches.length > 0) {
        const sameFamilyMatch =
          prev.selectedMatch &&
          exactMatches.find((m) => m.blindFamily === prev.selectedMatch?.blindFamily);
        const picked = sameFamilyMatch || exactMatches[0];
        return {
          ...prev,
          shadeQuery: value,
          selectedMatch: picked,
          withPelmet:
            picked.blindFamily === 'Roller'
              ? normalizeAllowedPelmetChoice(prev.withPelmet, allowedCatalogs)
              : true,
        };
      }
      return {
        ...prev,
        shadeQuery: value,
        selectedMatch: null,
      };
    });
  }

  function handlePickSuggestion(rowId: string, match: ShadeMatch) {
    updateRow(rowId, (prev) => ({
      ...prev,
      shadeQuery: match.shadeCode,
      selectedMatch: match,
      withPelmet:
        match.blindFamily === 'Roller'
          ? normalizeAllowedPelmetChoice(prev.withPelmet, allowedCatalogs)
          : true,
    }));
    setFocusedRowId(null);
  }

  function handleRowUnitToggle(rowId: string, nextUnit: UnitSystem) {
    updateRow(rowId, (prev) => {
      if (prev.unitSystem === nextUnit) return prev;
      const wVal = parseFloat(prev.width);
      const hVal = parseFloat(prev.height);
      const nextW =
        Number.isFinite(wVal) && wVal > 0
          ? String(convertFromInches(convertToInches(wVal, prev.unitSystem), nextUnit))
          : prev.width;
      const nextH =
        prev.height.trim() !== '' && Number.isFinite(hVal) && hVal >= 0
          ? String(convertFromInches(convertToInches(hVal, prev.unitSystem), nextUnit))
          : prev.height;
      return { ...prev, unitSystem: nextUnit, width: nextW, height: nextH };
    });
  }

  function handleApplyDefaultUnitAll(nextUnit: UnitSystem) {
    setDefaultUnit(nextUnit);
    setRows((prev) =>
      prev.map((row) => {
        if (row.unitSystem === nextUnit) return row;
        const wVal = parseFloat(row.width);
        const hVal = parseFloat(row.height);
        const nextW =
          Number.isFinite(wVal) && wVal > 0
            ? String(convertFromInches(convertToInches(wVal, row.unitSystem), nextUnit))
            : row.width;
        const nextH =
          row.height.trim() !== '' && Number.isFinite(hVal) && hVal >= 0
            ? String(convertFromInches(convertToInches(hVal, row.unitSystem), nextUnit))
            : row.height;
        return { ...row, unitSystem: nextUnit, width: nextW, height: nextH };
      })
    );
  }

  function handleAddRows(count: number) {
    setRows((prev) => {
      const remaining = Math.max(0, MAX_QUICK_ROWS - prev.length);
      const toAdd = Math.min(count, remaining);
      if (toAdd <= 0) return prev;
      const newRows = Array.from({ length: toAdd }, () => createBlankRow(defaultUnit));
      const firstNewId = newRows[0].id;
      setTimeout(() => {
        inputRefs.current[firstNewId]?.focus();
      }, 30);
      return [...prev, ...newRows];
    });
  }

  function handleDuplicateRow(index: number) {
    setRows((prev) => {
      if (prev.length >= MAX_QUICK_ROWS) return prev;
      const src = prev[index];
      const copy: QuickOrderRow = {
        ...src,
        id: generateSafeId('ROW'),
      };
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      return next;
    });
  }

  function handleRemoveRow(rowId: string) {
    setRows((prev) => {
      if (prev.length <= 1) {
        return [createBlankRow(defaultUnit)];
      }
      return prev.filter((r) => r.id !== rowId);
    });
  }

  function handleResetSheet() {
    setRows([createBlankRow(defaultUnit)]);
    setExcelNotice(null);
    setAiStatus(null);
    saveQuickOrderState(dealerUid, null);
  }

  async function handleDownloadExcelTemplate() {
    setExcelBusy(true);
    try {
      await downloadDecoratedExcelTemplate();
    } catch (err) {
      setExcelNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to generate Excel template.',
      });
    } finally {
      setExcelBusy(false);
    }
  }

  async function handleUploadExcelFile(files: FileList | null) {
    if (!files || files.length === 0) return;
    const file = files[0];
    try {
      const lowerName = (file.name || '').toLowerCase();
      let matrix: unknown[][] = [];

      if (lowerName.endsWith('.csv')) {
        const text = await file.text();
        matrix = parseCsvMatrix(text);
      } else if (lowerName.endsWith('.xls') && !lowerName.endsWith('.xlsx')) {
        setExcelNotice({
          type: 'err',
          text: 'Old .xls format is not supported. Please open it in Excel and Save As .xlsx or .csv, then upload again.',
        });
        return;
      } else {
        const buf = await file.arrayBuffer();
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(buf);
        const ws = wb.worksheets[0];
        if (!ws) {
          setExcelNotice({ type: 'err', text: 'Uploaded spreadsheet has no sheets.' });
          return;
        }
        ws.eachRow({ includeEmpty: false }, (row) => {
          const vals = row.values as unknown[];
          // ExcelJS row.values is 1-indexed
          const cells = vals.slice(1).map((v) => {
            if (v === null || v === undefined) return '';
            if (typeof v === 'object') {
              if ('result' in v) return (v as { result?: unknown }).result ?? '';
              if ('richText' in v && Array.isArray((v as { richText?: Array<{ text: string }> }).richText)) {
                return (v as { richText: Array<{ text: string }> }).richText
                  .map((part) => part.text)
                  .join('');
              }
              if ('text' in v) return String((v as { text?: unknown }).text ?? '');
            }
            return v;
          });
          matrix.push(cells);
        });
      }

      if (matrix.length === 0) {
        setExcelNotice({ type: 'err', text: 'No order rows found in the uploaded file.' });
        return;
      }

      // Scan first 15 rows to support both Row-4 decorated template headers & Row-1 plain CSV headers
      let headerRowIdx = -1;
      for (let i = 0; i < Math.min(15, matrix.length); i += 1) {
        const rowCells = Array.isArray(matrix[i]) ? matrix[i] : [];
        const normCells = rowCells.map((c) =>
          String(c ?? '')
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '')
        );
        const hasShadeCol = normCells.some((k) =>
          ['shadecode', 'shade', 'code', 'shadeno', 'materialcode'].includes(k)
        );
        const hasWidthCol = normCells.some((k) => ['width', 'w', 'widthinch'].includes(k));
        if (hasShadeCol || hasWidthCol) {
          headerRowIdx = i;
          break;
        }
      }

      if (headerRowIdx < 0) {
        setExcelNotice({
          type: 'err',
          text: 'Could not detect column headers (Shade Code, Width, Height). Please use the downloadable template.',
        });
        return;
      }

      const headerKeys = (Array.isArray(matrix[headerRowIdx]) ? matrix[headerRowIdx] : []).map((c) =>
        String(c ?? '')
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
      );

      const dataRows = matrix.slice(headerRowIdx + 1, headerRowIdx + 1 + MAX_QUICK_ROWS);
      const imported: QuickOrderRow[] = [];
      let matchedCount = 0;
      let unmatchedCount = 0;
      let disallowedCount = 0;

      for (const cells of dataRows) {
        if (!Array.isArray(cells)) continue;
        const norm: Record<string, unknown> = {};
        headerKeys.forEach((hk, idx) => {
          if (hk) norm[hk] = cells[idx] ?? '';
        });

        const shadeRaw = String(
          norm.shadecode ?? norm.shade ?? norm.code ?? norm.shadeno ?? norm.materialcode ?? ''
        ).trim();
        const widthRaw = norm.width ?? norm.w ?? norm.widthinch ?? '';
        const heightRaw = norm.height ?? norm.h ?? norm.length ?? norm.heightinch ?? '';

        // Skip footer instruction banner if encountered
        if (shadeRaw.toLowerCase().startsWith('ssg window blinds')) {
          continue;
        }
        if (!shadeRaw && String(widthRaw).trim() === '' && String(heightRaw).trim() === '') {
          continue;
        }

        const unitRaw = String(norm.unitincm ?? norm.unit ?? defaultUnit)
          .trim()
          .toLowerCase();
        const unitSystem: UnitSystem = unitRaw.startsWith('cm') ? 'cm' : 'in';

        const qtyNum = Math.max(1, Math.min(5000, Math.round(Number(norm.qty ?? norm.quantity ?? 1) || 1)));
        const partsNum = Number(norm.parts14 ?? norm.parts ?? norm.splitparts ?? 1);
        const splitParts: SplitParts = ([1, 2, 3, 4].includes(partsNum) ? partsNum : 1) as SplitParts;

        const pelmetRaw = String(norm.pelmetyesno ?? norm.pelmet ?? 'yes')
          .trim()
          .toLowerCase();
        const withPelmet = !['no', 'n', 'false', '0', 'without'].includes(pelmetRaw);

        const driveRaw = String(norm.drivemanualmotorized ?? norm.drive ?? 'manual')
          .trim()
          .toLowerCase();
        const driveType: DriveType = driveRaw.includes('motor') ? 'Motorized' : 'Manual';

        const sideRaw = String(norm.sideleftright ?? norm.side ?? norm.chainside ?? 'right')
          .trim()
          .toLowerCase();
        const mechanismSide: MechanismSide = sideRaw.startsWith('l') ? 'Left' : 'Right';

        const remoteRaw = String(norm.remotenonesingledualmulti ?? norm.remote ?? '')
          .trim()
          .toLowerCase();
        let remoteType: RemoteType = driveType === 'Motorized' ? 'single' : 'none';
        if (driveType === 'Motorized') {
          if (remoteRaw.includes('multi')) remoteType = 'multi';
          else if (remoteRaw.includes('dual')) remoteType = 'dual';
          else remoteType = 'single';
        }

        const locationRaw = String(
          norm.locationroom ?? norm.location ?? norm.room ?? norm.roomtag ?? ''
        )
          .replace(/\s*\(example\)\s*$/i, '')
          .trim()
          .slice(0, 80);

        const { exactMatches, suggestions } = shadeRaw
          ? resolveShadeQuery(shadeRaw, allowedCatalogs)
          : { exactMatches: [], suggestions: [] };
        const picked = exactMatches[0] || (suggestions.length === 1 ? suggestions[0] : null);
        if (picked) {
          matchedCount += 1;
        } else {
          unmatchedCount += 1;
          if (shadeRaw && resolveShadeQuery(shadeRaw).exactMatches.length > 0) {
            disallowedCount += 1;
          }
        }

        imported.push({
          id: generateSafeId('ROW'),
          shadeQuery: picked ? picked.shadeCode : shadeRaw,
          selectedMatch: picked,
          withPelmet:
            picked?.blindFamily === 'Roller'
              ? normalizeAllowedPelmetChoice(withPelmet, allowedCatalogs)
              : true,
          unitSystem,
          width: String(widthRaw).trim(),
          height: String(heightRaw).trim() === '' ? '0' : String(heightRaw).trim(),
          driveType,
          motorType: '3_wire',
          remoteType,
          mechanismSide,
          woodenSlatSize: '50mm',
          bracketType: 'Ceiling Clamp',
          splitParts,
          quantity: qtyNum,
          roomTag: locationRaw,
        });
      }

      if (imported.length === 0) {
        setExcelNotice({
          type: 'err',
          text: 'Could not read any filled order rows. Enter sizes & shade codes below the column headers and re-upload.',
        });
        return;
      }

      setRows((prev) => {
        const isFreshBlank =
          prev.length === 1 && !prev[0].shadeQuery.trim() && !prev[0].width && !prev[0].height;
        const base = isFreshBlank ? imported : [...prev, ...imported];
        return base.slice(0, MAX_QUICK_ROWS);
      });

      setExcelNotice({
        type: 'ok',
        text: `Imported ${imported.length} row(s): ${matchedCount} auto-matched${
          unmatchedCount > 0
            ? `, ${unmatchedCount} need shade selection${
                disallowedCount > 0 ? ` (${disallowedCount} not in your enabled catalogs)` : ''
              }`
            : ''
        }.`,
      });
    } catch (err) {
      setExcelNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to parse spreadsheet file.',
      });
    }
  }

  async function handleExtractFromPhoto(imageDataUrl: string, fileName?: string) {
    setAiExtracting(true);
    setAiStatus(null);
    const resolvedName = fileName || scannedPhoto?.fileName || 'Order Sheet Photo';
    try {
      let activeToken = token || null;
      if (auth.currentUser) {
        try {
          const freshIdToken = await auth.currentUser.getIdToken();
          if (freshIdToken && (!activeToken || activeToken.split('.').length === 3)) {
            activeToken = freshIdToken;
          }
        } catch {
          // Keep existing token
        }
      }
      const res = await apiRequest<{
        rows: Array<{
          shadeCode?: string;
          width?: number;
          height?: number;
          unit?: 'in' | 'cm';
          quantity?: number;
          parts?: 1 | 2 | 3 | 4;
          pelmet?: boolean;
          drive?: 'Manual' | 'Motorized';
          side?: 'Left' | 'Right';
          remote?: RemoteType;
          room?: string;
          rawNote?: string;
        }>;
        summaryNote?: string;
      }>('/api/extract-handwritten-order', activeToken, {
        method: 'POST',
        body: JSON.stringify({ imageDataUrl }),
      });

      const rawRows = Array.isArray(res?.rows) ? res.rows : [];
      if (rawRows.length === 0) {
        setLastScanSnapshot({
          photoUrl: imageDataUrl,
          fileName: resolvedName,
          rows: [],
          summaryNote:
            'No clear blind dimensions could be read automatically. Try a brighter/straighter photo or enter rows below.',
        });
        setAiStatus({
          type: 'warn',
          text: 'Could not detect clear size rows from this photo. Check lighting/angle and tap Re-Scan, or fill rows manually below.',
        });
        return;
      }

      let matchedCount = 0;
      let disallowedCount = 0;
      const autoFilledRows: QuickOrderRow[] = [];
      const reviewRows: HandwrittenReviewRow[] = [];

      rawRows.slice(0, MAX_QUICK_ROWS).forEach((r, i) => {
        const query = (r.shadeCode || '').trim();
        const { exactMatches, suggestions } = query
          ? resolveShadeQuery(query, allowedCatalogs)
          : { exactMatches: [], suggestions: [] };
        const picked = exactMatches[0] || (suggestions.length >= 1 ? suggestions[0] : null);
        if (picked) {
          matchedCount += 1;
        } else if (query && resolveShadeQuery(query).exactMatches.length > 0) {
          disallowedCount += 1;
        }

        const driveType: DriveType = r.drive === 'Motorized' ? 'Motorized' : 'Manual';
        const remoteType: RemoteType =
          driveType === 'Motorized'
            ? r.remote === 'dual' || r.remote === 'multi' || r.remote === 'none'
              ? r.remote
              : 'single'
            : 'none';
        const unitSystem: UnitSystem = r.unit === 'cm' ? 'cm' : 'in';
        const splitParts: SplitParts = (
          r.parts && [1, 2, 3, 4].includes(r.parts) ? r.parts : 1
        ) as SplitParts;
        const withPelmet =
          picked?.blindFamily === 'Roller'
            ? normalizeAllowedPelmetChoice(r.pelmet !== false, allowedCatalogs)
            : true;
        const mechanismSide: MechanismSide = r.side === 'Left' ? 'Left' : 'Right';
        const quantity = Math.max(1, Math.min(5000, Math.round(r.quantity || 1)));
        const widthStr = r.width && r.width > 0 ? String(r.width) : '';
        const heightStr = r.height !== undefined && r.height >= 0 ? String(r.height) : '0';
        const roomTag = (r.room || '').replace(/\s*\(example\)\s*$/i, '').trim().slice(0, 80);
        const rowId = generateSafeId(`ROW-${i + 1}`);

        autoFilledRows.push({
          id: rowId,
          shadeQuery: picked ? picked.shadeCode : query,
          selectedMatch: picked,
          withPelmet,
          unitSystem,
          width: widthStr,
          height: heightStr,
          driveType,
          motorType: '3_wire',
          remoteType,
          mechanismSide,
          woodenSlatSize: '50mm',
          bracketType: 'Ceiling Clamp',
          splitParts,
          quantity,
          roomTag,
        });

        reviewRows.push({
          id: rowId,
          included: true,
          shadeCode: picked ? picked.shadeCode : query,
          matchedShade: picked,
          width: widthStr,
          height: heightStr,
          unit: unitSystem,
          quantity,
          parts: splitParts,
          pelmet: withPelmet,
          drive: driveType,
          remote: remoteType,
          side: mechanismSide,
          room: roomTag,
          rawNote: r.rawNote || '',
        });
      });

      const prevScannedIds = new Set(lastScannedRowIdsRef.current);
      lastScannedRowIdsRef.current = autoFilledRows.map((r) => r.id);

      setRows((prev) => {
        const cleanedPrev =
          prevScannedIds.size > 0 ? prev.filter((r) => !prevScannedIds.has(r.id)) : prev;
        const isFreshBlank =
          cleanedPrev.length === 0 ||
          (cleanedPrev.length === 1 &&
            !cleanedPrev[0].shadeQuery.trim() &&
            !cleanedPrev[0].width &&
            !cleanedPrev[0].height);
        const base = isFreshBlank ? autoFilledRows : [...cleanedPrev, ...autoFilledRows];
        return base.slice(0, MAX_QUICK_ROWS);
      });

      const summaryNote =
        res?.summaryNote ||
        `Auto-detected ${autoFilledRows.length} row(s) (${matchedCount} shade(s) auto-matched).`;
      setLastScanSnapshot({
        photoUrl: imageDataUrl,
        fileName: resolvedName,
        rows: reviewRows,
        summaryNote,
      });

      const unmatchedCount = autoFilledRows.length - matchedCount;
      setAiStatus({
        type: disallowedCount > 0 ? 'warn' : 'ok',
        text: `Auto-filled ${autoFilledRows.length} Excel row(s) below (${matchedCount} shade(s) matched${
          unmatchedCount > 0
            ? `, ${unmatchedCount} need shade code check${
                disallowedCount > 0 ? ` — ${disallowedCount} not in your enabled catalogs` : ''
              }`
            : ''
        }). Review rows directly in the sheet and click Submit to PO.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isStaticApiMissing =
        msg.includes('405') ||
        msg.includes('404') ||
        msg.toLowerCase().includes('not available on this domain') ||
        msg.toLowerCase().includes('endpoint unavailable');
      setAiStatus({
        type: 'err',
        text: isStaticApiMissing
          ? 'Photo auto-read AI needs the live backend server (not available on this static domain). Please upload the filled .xlsx / .csv Excel file directly (works instantly!) or enter rows in the sheet below.'
          : msg ||
            'Auto-read could not complete. Please retry with a clearer photo or enter rows below.',
      });
    } finally {
      setAiExtracting(false);
    }
  }

  function handleConfirmHandwrittenReview() {
    if (!handwrittenReviewModal) return;
    const included = handwrittenReviewModal.rows.filter((r) => r.included);

    const converted: QuickOrderRow[] = included.map((r) => {
      const { exactMatches, suggestions } = r.shadeCode.trim()
        ? resolveShadeQuery(r.shadeCode.trim(), allowedCatalogs)
        : { exactMatches: [], suggestions: [] };
      const picked = exactMatches[0] || (suggestions.length >= 1 ? suggestions[0] : null);
      const remoteVal: RemoteType =
        r.drive === 'Motorized' ? (r.remote && r.remote !== 'none' ? r.remote : 'single') : 'none';

      return {
        id: r.id || generateSafeId('ROW'),
        shadeQuery: picked ? picked.shadeCode : r.shadeCode,
        selectedMatch: picked,
        withPelmet:
          picked?.blindFamily === 'Roller'
            ? normalizeAllowedPelmetChoice(r.pelmet, allowedCatalogs)
            : true,
        unitSystem: r.unit,
        width: r.width.trim(),
        height: r.height.trim() === '' ? '0' : r.height.trim(),
        driveType: r.drive,
        motorType: '3_wire',
        remoteType: remoteVal,
        mechanismSide: r.side,
        woodenSlatSize: '50mm',
        bracketType: 'Ceiling Clamp',
        splitParts: r.parts,
        quantity: Math.max(1, r.quantity || 1),
        roomTag: r.room.trim(),
      };
    });

    const prevScannedIds = new Set(lastScannedRowIdsRef.current);
    lastScannedRowIdsRef.current = converted.map((r) => r.id);

    setRows((prev) => {
      const remaining = prevScannedIds.size > 0 ? prev.filter((r) => !prevScannedIds.has(r.id)) : prev;
      const isFreshBlank =
        remaining.length === 0 ||
        (remaining.length === 1 &&
          !remaining[0].shadeQuery.trim() &&
          !remaining[0].width &&
          !remaining[0].height);
      if (converted.length === 0) {
        return remaining.length > 0 ? remaining : [createBlankRow(defaultUnit)];
      }
      const base = isFreshBlank ? converted : [...remaining, ...converted];
      return base.slice(0, MAX_QUICK_ROWS);
    });

    setLastScanSnapshot({
      photoUrl: handwrittenReviewModal.photoUrl,
      fileName: handwrittenReviewModal.fileName,
      rows: handwrittenReviewModal.rows,
      summaryNote: handwrittenReviewModal.summaryNote,
    });
    setAiStatus({
      type: 'ok',
      text:
        converted.length > 0
          ? `Updated ${converted.length} row(s) in your SSG Excel Quick Order sheet.`
          : 'Removed scanned rows from your Quick Order sheet.',
    });
    setHandwrittenReviewModal(null);
  }

  async function handleQuickPhotoSelect(files: FileList | null) {
    if (!files || files.length === 0) return;
    setPhotoBusy(true);
    setAiStatus(null);
    lastScannedRowIdsRef.current = [];
    try {
      const file = files[0];
      const dataUrl = await compressImageFileToDataUrl(file, 1600, 0.86, 1200000);
      setScannedPhoto({ dataUrl, fileName: file.name || `photo-${Date.now()}.jpg` });
      setPhotoBusy(false);
      await handleExtractFromPhoto(dataUrl, file.name);
    } catch (err) {
      setAiStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to process uploaded photo.',
      });
    } finally {
      setPhotoBusy(false);
    }
  }

  const computedRows = useMemo(() => {
    return rows.map((row, index) => {
      const match = row.selectedMatch;
      const resolution = row.shadeQuery.trim()
        ? resolveShadeQuery(row.shadeQuery, allowedCatalogs)
        : { exactMatches: [], suggestions: [] };

      const safeSplit: SplitParts = (
        [1, 2, 3, 4].includes(Number(row.splitParts)) ? row.splitParts : 1
      ) as SplitParts;
      const safeWindowQty = Math.max(
        1,
        Number.isFinite(row.quantity) ? Math.floor(row.quantity) : 1
      );
      const totalPieces = safeWindowQty * safeSplit;

      const parsedW = parseFloat(row.width) || 0;
      const hasHeightInput = row.height.trim() !== '';
      const rawParsedH = parseFloat(row.height);
      const parsedH = hasHeightInput && Number.isFinite(rawParsedH) ? rawParsedH : 0;
      const widthInches = convertToInches(parsedW, row.unitSystem);
      const heightInches = convertToInches(parsedH, row.unitSystem);
      const partWidthRaw = parsedW > 0 ? parsedW / safeSplit : 0;
      const partWidthInches = widthInches > 0 ? widthInches / safeSplit : 0;
      const actualSqFt =
        partWidthInches > 0 && heightInches > 0
          ? Number(((partWidthInches * heightInches) / 144).toFixed(2))
          : 0;

      const queryTrimmed = row.shadeQuery.trim();
      const blockedByCatalog = Boolean(
        queryTrimmed &&
          !match &&
          resolution.suggestions.length === 0 &&
          resolveShadeQuery(queryTrimmed).exactMatches.length > 0
      );

      if (!match) {
        return {
          row,
          index,
          resolution,
          product: null,
          safeSplit,
          safeWindowQty,
          totalPieces,
          partWidthRaw,
          partWidthInches,
          widthInches: partWidthInches,
          heightInches,
          actualSqFt,
          chargeableSqFt: 0,
          isMinApplied: false,
          effectiveWithPelmet: false,
          fabricRateRrp: 0,
          fabricRateNet: 0,
          pelmetRateRrp: 0,
          pelmetRateNet: 0,
          effectiveBlindRateRrp: 0,
          effectiveBlindRateNet: 0,
          pelmetAddonRrpUnit: 0,
          pelmetUnitNet: 0,
          pelmetLineNet: 0,
          rrpUnitPrice: 0,
          rrpLineTotal: 0,
          unitPrice: 0,
          lineTotal: 0,
          lineWeightKg: 0,
          gramsPerSqFt: 0,
          blindGstRate: (gstSlab === '9' ? 9 : gstSlab === '18' ? 18 : 5) as 5 | 9 | 18,
          gstAmount: 0,
          hasSplitMotorGst: false,
          dimInvalid: false,
          widthOutOfBounds: false,
          heightOutOfBounds: false,
          isAutoMatched: false,
          isUnmatched: Boolean(queryTrimmed),
          blockedByCatalog,
          belowMoq: false,
          moqBreakdown: null,
          isReady: false,
          lineItem: null as ConfiguredLineItem | null,
        };
      }

      const isWoodenRow = match.blindFamily === 'Wooden' || match.product.id === 'wooden-blind';
      const effectiveWithPelmet =
        match.blindFamily === 'Roller'
          ? normalizeAllowedPelmetChoice(row.withPelmet, allowedCatalogs)
          : isWoodenRow && row.driveType === 'Motorized'
            ? Boolean(row.withPelmet)
            : true;
      const product =
        match.blindFamily === 'Roller'
          ? getRollerProductVariant(effectiveWithPelmet)
          : match.product;

      const minSqFt = getMinChargeableSqFt(product);
      const hasValidDims = parsedW > 0 && hasHeightInput && Number.isFinite(rawParsedH) && rawParsedH >= 0;
      const chargeableSqFt = hasValidDims
        ? Number(Math.max(minSqFt, actualSqFt).toFixed(2))
        : 0;
      const isMinApplied = hasValidDims && actualSqFt < minSqFt;

      const widthOutOfBounds =
        hasValidDims &&
        (partWidthInches < product.minWidthIn || partWidthInches > product.maxWidthIn);
      const heightOutOfBounds =
        hasValidDims &&
        (heightInches < product.minHeightIn || heightInches > product.maxHeightIn);
      const dimOutOfBounds = widthOutOfBounds || heightOutOfBounds;

      const isAutoMatched = Boolean(
        match &&
          queryTrimmed.length > 0 &&
          match.shadeCode.toLowerCase() !== queryTrimmed.toLowerCase()
      );
      const isUnmatched = false;

      const effectiveControlSide: ControlSide =
        row.driveType === 'Motorized' ? 'Motorized' : row.mechanismSide;
      const selectedMotorOpt = getMotorOption(product.id || product.category, row.motorType);
      const validRemotes = getRemoteOptionsForMotor(selectedMotorOpt.key);
      const effectiveRemoteType: RemoteType =
        row.driveType === 'Motorized' && selectedMotorOpt.requiresRemote
          ? validRemotes.some((vr) => vr.key === row.remoteType)
            ? row.remoteType
            : validRemotes[0]?.key || 'none'
          : 'none';
      const priceBreakdown = hasValidDims
        ? calculateUnitPriceBreakdown(
            product,
            match.material,
            partWidthInches,
            heightInches,
            effectiveWithPelmet,
            effectiveControlSide,
            effectiveRemoteType,
            selectedMotorOpt.key,
            discountPercent
          )
        : null;
      const rrpUnitPrice = priceBreakdown ? priceBreakdown.rrpUnitPrice : 0;
      const unitPrice = priceBreakdown ? priceBreakdown.unitWholesalePrice : 0;
      const rrpLineTotal = Number((rrpUnitPrice * totalPieces).toFixed(2));
      const lineTotal = Number((unitPrice * totalPieces).toFixed(2));

      const moqBreakdown = calculateWholesaleMoq(
        product,
        partWidthInches || 48,
        hasHeightInput && Number.isFinite(rawParsedH) ? heightInches : 60,
        effectiveWithPelmet
      );
      const belowMoq = hasValidDims && totalPieces < moqBreakdown.finalMoq;
      const isReady =
        hasValidDims &&
        !dimOutOfBounds &&
        !belowMoq &&
        totalPieces >= 1 &&
        rrpUnitPrice > 0;

      const weightInfo = calculateLineWeight(
        product.category,
        actualSqFt,
        totalPieces,
        transportSettings,
        effectiveControlSide
      );

      const gstInfo = calculateLineGst({
        shadeType: product.category,
        controlSide: effectiveControlSide,
        unitWholesalePrice: unitPrice,
        motorRrpPrice: selectedMotorOpt.dpPrice,
        motorDpPrice: selectedMotorOpt.dpPrice,
        discountPercent,
        quantity: totalPieces,
        remoteType: effectiveRemoteType,
        motorType: selectedMotorOpt.key,
        gstSlab,
      });

      const customSpecsText = buildBlindSpecsText({
        isWooden: isWoodenRow,
        woodenSlatSize: row.woodenSlatSize || '50mm',
        bracketType: row.bracketType || 'Ceiling Clamp',
        controlSide: effectiveControlSide,
        productIdOrCategory: product.id || product.category,
        motorType: selectedMotorOpt.key,
        remoteType: effectiveRemoteType,
        withPelmet: effectiveWithPelmet,
        widthInches: partWidthInches,
      });

      const lineItem: ConfiguredLineItem | null = isReady
        ? {
            localId: generateSafeId('LI'),
            roomTag: row.roomTag.trim().slice(0, 80),
            shadeType: product.category,
            productId: product.id,
            productName: product.name,
            materialName: `${match.material.collection} — ${match.material.name}`,
            materialCode: match.shadeCode,
            swatchHex: match.material.swatchHex,
            unitSystem: row.unitSystem,
            width: Number(partWidthRaw.toFixed(1)),
            height: Number(parsedH.toFixed(1)),
            widthInches: Number(partWidthInches.toFixed(2)),
            heightInches: Number(heightInches.toFixed(2)),
            areaSqFt: Number(chargeableSqFt.toFixed(2)),
            withPelmet: effectiveWithPelmet,
            pelmetType: effectiveWithPelmet
              ? isWoodenRow && effectiveControlSide === 'Motorized'
                ? `Motorized Pelmet (₹${MOTORIZED_PELMET_RATE_PER_RUNNING_FT}/r.ft)`
                : product.pelmetName
              : product.noPelmetLabel,
            mountType: 'Inside Mount',
            controlSide: effectiveControlSide,
            mechanismSide: row.mechanismSide,
            calculatedMoq: moqBreakdown.finalMoq,
            moqBreakdown,
            quantity: totalPieces,
            splitParts: safeSplit,
            windowQuantity: safeWindowQty,
            windowWidth: Number(parsedW.toFixed(1)),
            windowWidthInches: Number(widthInches.toFixed(2)),
            rrpUnitPrice,
            discountPercent,
            unitWholesalePrice: unitPrice,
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
            ...(row.driveType === 'Motorized'
              ? { motorType: selectedMotorOpt.key, motorRrpPrice: selectedMotorOpt.dpPrice }
              : {}),
            ...(isWoodenRow
              ? {
                  woodenSlatSize: row.woodenSlatSize || '50mm',
                  bracketType: row.bracketType || 'Ceiling Clamp',
                }
              : {}),
            ...(customSpecsText ? { customSpecsText } : {}),
          }
        : null;

      const pelmetAddonRrpUnit = hasValidDims
        ? calculatePelmetAddonPrice(
            product,
            partWidthInches,
            heightInches,
            effectiveWithPelmet,
            effectiveControlSide
          )
        : 0;
      const pelmetUnitNet = applyTradeDiscount(pelmetAddonRrpUnit, discountPercent);
      const pelmetLineNet = Number((pelmetUnitNet * totalPieces).toFixed(2));
      const fabricRateRrp = match.material.ratePerSqFt;
      const fabricRateNet = applyTradeDiscount(fabricRateRrp, discountPercent);
      const pelmetRateRrp =
        effectiveWithPelmet && product.pelmetRatePerSqFt
          ? product.pelmetRatePerSqFt
          : effectiveWithPelmet && chargeableSqFt > 0 && pelmetAddonRrpUnit > 0
            ? Number((pelmetAddonRrpUnit / chargeableSqFt).toFixed(2))
            : 0;
      const pelmetRateNet = applyTradeDiscount(pelmetRateRrp, discountPercent);
      const effectiveBlindRateRrp = Number((fabricRateRrp + pelmetRateRrp).toFixed(2));
      const effectiveBlindRateNet = Number((fabricRateNet + pelmetRateNet).toFixed(2));

      return {
        row,
        index,
        resolution,
        product,
        safeSplit,
        safeWindowQty,
        totalPieces,
        partWidthRaw,
        partWidthInches,
        widthInches: partWidthInches,
        heightInches,
        actualSqFt,
        chargeableSqFt,
        isMinApplied,
        effectiveWithPelmet,
        fabricRateRrp,
        fabricRateNet,
        pelmetRateRrp,
        pelmetRateNet,
        effectiveBlindRateRrp,
        effectiveBlindRateNet,
        pelmetAddonRrpUnit,
        pelmetUnitNet,
        pelmetLineNet,
        rrpUnitPrice,
        rrpLineTotal,
        unitPrice,
        lineTotal,
        lineWeightKg: isReady ? weightInfo.lineWeightKg : 0,
        gramsPerSqFt: weightInfo.gramsPerSqFt,
        blindGstRate: gstInfo.blindGstRate,
        gstAmount: isReady ? gstInfo.gstAmount : 0,
        hasSplitMotorGst: gstInfo.motorUnitPrice > 0 && gstInfo.blindGstRate === 5,
        dimInvalid: dimOutOfBounds,
        widthOutOfBounds,
        heightOutOfBounds,
        isAutoMatched,
        isUnmatched,
        blockedByCatalog: false,
        belowMoq,
        moqBreakdown,
        isReady,
        lineItem,
      };
    });
  }, [rows, discountPercent, gstSlab, transportSettings, allowedCatalogs]);

  const summary = useMemo(() => {
    const readyItems: ConfiguredLineItem[] = [];
    let totalUnits = 0;
    let totalSqFt = 0;
    let totalRrpAmount = 0;
    let totalAmount = 0;
    let totalWeightKg = 0;

    for (const c of computedRows) {
      if (c.isReady && c.lineItem) {
        readyItems.push(c.lineItem);
        totalUnits += c.lineItem.quantity;
        totalSqFt += c.chargeableSqFt * c.lineItem.quantity;
        totalRrpAmount += c.rrpLineTotal;
        totalAmount += c.lineTotal;
        totalWeightKg += c.lineWeightKg;
      }
    }

    const roundedWeightKg = Number(totalWeightKg.toFixed(2));
    const chargeableWeightKg = getChargeableWeightKg(roundedWeightKg);
    const deliveryRegion = detectDeliveryRegion(shippingAddress);
    const isAhmedabad = deliveryRegion === 'ahmedabad';
    const rawTransport = calculateTransportCharge(
      roundedWeightKg,
      transportSettings,
      shippingAddress
    );
    const transportCharge = isAhmedabad
      ? 0
      : rawTransport > 1000
        ? 300
        : rawTransport;
    const gstSummary = aggregateOrderGst(readyItems, { gstSlab });

    return {
      readyItems,
      validCount: readyItems.length,
      totalUnits,
      totalSqFt: totalSqFt.toFixed(2),
      totalWeightKg: roundedWeightKg,
      chargeableWeightKg,
      deliveryRegion,
      isAhmedabad,
      rawTransport,
      transportCharge,
      totalRrpAmount: Number(totalRrpAmount.toFixed(2)),
      totalAmount: Number(totalAmount.toFixed(2)),
      gstSummary,
    };
  }, [computedRows, gstSlab, transportSettings, shippingAddress]);

  const availableTabs = useMemo(() => {
    const customizedRollerProd = resolveSpecialtyProduct(
      SPECIALTY_PRODUCT_IDS.CUSTOMIZED_ROLLER,
      customProducts
    );
    const curtainTrackProd = resolveSpecialtyProduct(
      SPECIALTY_PRODUCT_IDS.CURTAIN_TRACK,
      customProducts
    );
    const honeycombProd = resolveSpecialtyProduct(
      SPECIALTY_PRODUCT_IDS.HONEYCOMB,
      customProducts
    );
    const builtinIds = new Set<string>([
      SPECIALTY_PRODUCT_IDS.CUSTOMIZED_ROLLER,
      SPECIALTY_PRODUCT_IDS.CURTAIN_TRACK,
      SPECIALTY_PRODUCT_IDS.HONEYCOMB,
    ]);
    const extraActiveProducts = customProducts.filter(
      (cp) => cp.active && !builtinIds.has(cp.id) && isCatalogAllowed(cp.id, allowedCatalogs)
    );

    const allowedStandardFamilies = [
      isRollerFamilyAllowed(allowedCatalogs) ? 'Roller' : null,
      isCatalogAllowed('zebra-blind', allowedCatalogs) ? 'Zebra' : null,
      isCatalogAllowed('wooden-blind', allowedCatalogs) ? 'Wooden' : null,
      isCatalogAllowed('roman-blind', allowedCatalogs) ? 'Roman' : null,
    ].filter((label): label is string => Boolean(label));

    const tabs: Array<{
      id: string;
      title: string;
      subtitle: string;
      icon: 'standard' | 'custom' | 'track' | 'honeycomb';
      product?: CustomProductDefinition | null;
    }> = [
      ...(standardTabAllowed
        ? [
            {
              id: 'standard',
              title: 'Standard Blinds',
              subtitle:
                allowedStandardFamilies.length > 0
                  ? allowedStandardFamilies.join(' · ')
                  : 'Roller · Zebra · Wooden · Roman',
              icon: 'standard' as const,
            },
          ]
        : []),
      ...(customizedRollerProd && isCatalogAllowed(customizedRollerProd.id, allowedCatalogs)
        ? [
            {
              id: customizedRollerProd.id,
              title: 'Customized Blind',
              subtitle: 'Roller · Zebra',
              icon: 'custom' as const,
              product: customizedRollerProd,
            },
          ]
        : []),
      ...(curtainTrackProd && isCatalogAllowed(curtainTrackProd.id, allowedCatalogs)
        ? [
            {
              id: curtainTrackProd.id,
              title: 'Curtain Track',
              subtitle: 'Arabian / 3-Pleat',
              icon: 'track' as const,
              product: curtainTrackProd,
            },
          ]
        : []),
      ...(honeycombProd &&
      customProducts.some((cp) => cp.id === SPECIALTY_PRODUCT_IDS.HONEYCOMB && cp.active) &&
      isCatalogAllowed(honeycombProd.id, allowedCatalogs)
        ? [
            {
              id: honeycombProd.id,
              title: 'Honeycomb',
              subtitle: 'Cellular / TDBU',
              icon: 'honeycomb' as const,
              product: honeycombProd,
            },
          ]
        : []),
      ...extraActiveProducts.map((cp) => ({
        id: cp.id,
        title: cp.categoryLabel || cp.name,
        subtitle: cp.code,
        icon: 'custom' as const,
        product: cp,
      })),
    ];

    return tabs;
  }, [customProducts, allowedCatalogs, standardTabAllowed]);

  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.some((tb) => tb.id === orderTab)) {
      setOrderTab(availableTabs[0].id);
    }
  }, [availableTabs, orderTab]);

  const familyBadgeStyles: Record<'Roller' | 'Zebra' | 'Wooden' | 'Roman', string> = {
    Roller: 'bg-[#2563EB] text-white border border-blue-700/40 font-bold shadow-sm',
    Zebra: 'bg-violet-600 text-white border border-violet-700/40 font-bold shadow-sm',
    Wooden: 'bg-amber-600 text-white border border-amber-700/40 font-bold shadow-sm',
    Roman: 'bg-emerald-600 text-white border border-emerald-700/40 font-bold shadow-sm',
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Compact Slim Header & Unit Bar (keeps Row #1 immediately visible above the fold) */}
      <div className="relative rounded-xl overflow-hidden border border-white/50 shadow-md bg-[#0F172A]">
        <img
          src="/src/assets/images/portal_hero_livingroom_1797917725023.jpg"
          alt="Modern living room with architectural roller and zebra window blinds"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#0F172A]/94 via-[#0F172A]/82 to-[#0F172A]/55"
        />

        <div className="relative z-10 px-3.5 py-2.5 sm:px-5 sm:py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between lg:justify-start gap-2 sm:gap-5 flex-1 min-w-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[10px] sm:text-[11px] font-medium text-slate-300 leading-none mb-1">
                <span className="font-mono text-emerald-300 font-semibold">{discountPercent}% RRP</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-200">{getGstSlabLabel(gstSlab)}</span>
              </div>
              <h1 className="text-base sm:text-xl font-bold text-white tracking-tight truncate leading-tight">
                {t.qoTitle}
              </h1>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="hidden sm:inline text-[11px] font-medium text-slate-300">Unit:</span>
              <div className="inline-flex items-center p-0.5 bg-white/12 backdrop-blur-sm border border-white/20 rounded-full">
                <button
                  type="button"
                  title={`in (${t.qoApplyUnitAll})`}
                  onClick={() => handleApplyDefaultUnitAll('in')}
                  className={`px-3 py-1 text-[11px] font-semibold rounded-full transition-all cursor-pointer whitespace-nowrap ${
                    defaultUnit === 'in'
                      ? 'bg-[#2563EB] text-white shadow-sm'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  in
                </button>
                <button
                  type="button"
                  title={`cm (${t.qoApplyUnitAll})`}
                  onClick={() => handleApplyDefaultUnitAll('cm')}
                  className={`px-3 py-1 text-[11px] font-semibold rounded-full transition-all cursor-pointer whitespace-nowrap ${
                    defaultUnit === 'cm'
                      ? 'bg-[#2563EB] text-white shadow-sm'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  cm
                </button>
              </div>
              <button
                type="button"
                onClick={handleResetSheet}
                title={t.qoClearAll}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white/95 bg-white/12 hover:bg-white/20 border border-white/20 rounded-full cursor-pointer whitespace-nowrap transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t.qoClearAll}</span>
              </button>
            </div>
          </div>

          {/* Interactive Compact Mini Blind Showcase Strip */}
          {(() => {
            const showcaseTiles = [
              ...(isRollerFamilyAllowed(allowedCatalogs)
                ? [
                    {
                      label: 'Roller',
                      src: '/src/assets/images/shade_roller_solar_1796669424852.jpg',
                      tabId: 'standard',
                    },
                  ]
                : []),
              ...(isCatalogAllowed('zebra-blind', allowedCatalogs)
                ? [
                    {
                      label: 'Zebra',
                      src: '/src/assets/images/shade_zebra_dual_1796669424548.jpg',
                      tabId: 'standard',
                    },
                  ]
                : []),
              ...(isCatalogAllowed(SPECIALTY_PRODUCT_IDS.CUSTOMIZED_ROLLER, allowedCatalogs)
                ? [
                    {
                      label: 'Custom Print',
                      src: '/src/assets/images/custom_printed_blind_showcase_1797917725434.jpg',
                      tabId: SPECIALTY_PRODUCT_IDS.CUSTOMIZED_ROLLER,
                    },
                  ]
                : []),
              ...(isCatalogAllowed(SPECIALTY_PRODUCT_IDS.CURTAIN_TRACK, allowedCatalogs)
                ? [
                    {
                      label: 'Curtain Track',
                      src: '/src/assets/images/curtain_track_arabian_wave_1797917724224.jpg',
                      tabId: SPECIALTY_PRODUCT_IDS.CURTAIN_TRACK,
                    },
                  ]
                : []),
            ];
            if (showcaseTiles.length === 0) return null;
            return (
              <div className="hidden md:grid grid-cols-4 lg:grid-cols-2 gap-2 lg:w-[232px] shrink-0">
                {showcaseTiles.map((tile) => (
                  <button
                    key={tile.label}
                    type="button"
                    onClick={() => {
                      setOrderTab(tile.tabId);
                      setCustomAddedNotice(null);
                    }}
                    className="group relative aspect-[16/9] rounded-lg overflow-hidden border border-white/30 bg-slate-900/60 shadow-md cursor-pointer text-left"
                  >
                    <img
                      src={tile.src}
                      alt={tile.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <span className="absolute inset-x-0 bottom-0 px-1.5 py-0.5 bg-gradient-to-t from-black/85 via-black/45 to-transparent text-[9px] font-semibold text-white truncate">
                      {tile.label}
                    </span>
                  </button>
                ))}
              </div>
            );
          })()}
        </div>
      </div>

      {/* Product Type Slider */}
      {(() => {
        if (availableTabs.length === 0) {
          return (
            <div className="bg-white/95 border border-[#E2E5E9] rounded-2xl p-10 text-center space-y-2 shadow-sm">
              <AlertCircle className="w-7 h-7 text-amber-600 mx-auto" />
              <p className="text-sm font-bold text-[#11161D]">
                No catalogs are currently enabled for your account
              </p>
              <p className="text-xs text-[#525C68]">
                Please contact SSG Admin to enable one or more blind catalogs for your account.
              </p>
            </div>
          );
        }

        const activeSpecialtyTab = availableTabs.find(
          (tb) => tb.id === orderTab && tb.id !== 'standard'
        );
        const isHoneycombUpcoming =
          activeSpecialtyTab?.id === SPECIALTY_PRODUCT_IDS.HONEYCOMB &&
          !customProducts.some((cp) => cp.id === SPECIALTY_PRODUCT_IDS.HONEYCOMB && cp.active);

        return (
          <>
            <div className="bg-white/90 backdrop-blur-xl border border-white/75 rounded-2xl p-1.5 shadow-[0_8px_24px_rgba(15,23,42,0.10)]">
              <div
                className={`grid gap-1.5 ${
                  availableTabs.length === 1
                    ? 'grid-cols-1'
                    : availableTabs.length === 2
                      ? 'grid-cols-2'
                      : availableTabs.length === 3
                        ? 'grid-cols-2 sm:grid-cols-3'
                        : 'grid-cols-2 md:grid-cols-4'
                }`}
              >
                {availableTabs.map((tab) => {
                  const isActive = orderTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setOrderTab(tab.id);
                        setCustomAddedNotice(null);
                      }}
                      className={`w-full flex items-center gap-2 px-2.5 sm:px-3 py-2 rounded-xl text-left transition-all duration-150 cursor-pointer min-w-0 ${
                        isActive
                          ? 'bg-[#0F172A] text-white shadow-[0_4px_14px_rgba(15,23,42,0.25)]'
                          : 'bg-slate-50/90 text-slate-800 border border-slate-200/70 hover:bg-white hover:border-slate-300'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                          isActive
                            ? 'bg-[#2563EB] text-white shadow-sm'
                            : 'bg-white text-[#2563EB] border border-slate-200/80'
                        }`}
                      >
                        {tab.icon === 'standard' && <Layers className="w-3.5 h-3.5" />}
                        {tab.icon === 'custom' && <Sparkles className="w-3.5 h-3.5" />}
                        {tab.icon === 'track' && <SlidersHorizontal className="w-3.5 h-3.5" />}
                        {tab.icon === 'honeycomb' && <Hexagon className="w-3.5 h-3.5" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11px] sm:text-xs font-bold leading-tight truncate">
                          {tab.title}
                        </span>
                        <span
                          className={`block text-[9.5px] sm:text-[10px] font-medium leading-tight truncate mt-0.5 ${
                            isActive ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {tab.subtitle}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {customAddedNotice && (
              <div className="p-3.5 bg-emerald-50 border-2 border-emerald-300 rounded-xl flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{customAddedNotice}</span>
                </div>
                <div className="flex items-center gap-2">
                  {onOpenDraftPo && (
                    <button
                      type="button"
                      onClick={onOpenDraftPo}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer shadow-sm"
                    >
                      <span>Open Draft PO{draftItemCount > 0 ? ` (${draftItemCount})` : ''}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setCustomAddedNotice(null)}
                    aria-label="Dismiss"
                    className="p-1 text-emerald-800 hover:bg-emerald-100 rounded cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {isHoneycombUpcoming ? (
              <div className="bg-white/95 backdrop-blur-sm border border-[#E2E8F0] rounded-2xl shadow-md overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch">
                <div className="md:col-span-5 relative min-h-[220px] bg-slate-100">
                  <img
                    src="/src/assets/images/honeycomb_cellular_blind_1797917726411.jpg"
                    alt="Honeycomb cellular window blind"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="md:col-span-7 p-8 sm:p-10 flex flex-col justify-center space-y-4">
                  <p className="text-xs font-semibold text-amber-700">Upcoming soon</p>
                  <h2 className="text-2xl font-extrabold text-slate-900">
                    Honeycomb Cellular Blind
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed max-w-md">
                    Online ordering for Honeycomb blinds is launching soon. Until then, please place orders for Roller, Zebra, Wooden, Roman, Customized Blind, or Curtain Track.
                  </p>
                  {standardTabAllowed && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setOrderTab('standard')}
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[#0F172A] hover:bg-slate-800 rounded-xl cursor-pointer shadow-sm"
                      >
                        <span>Order Roller / Zebra / Wooden / Roman</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              activeSpecialtyTab?.product && (
                <div className="space-y-4">
                  {(activeSpecialtyTab.id === SPECIALTY_PRODUCT_IDS.CUSTOMIZED_ROLLER ||
                    activeSpecialtyTab.id === SPECIALTY_PRODUCT_IDS.CURTAIN_TRACK ||
                    activeSpecialtyTab.id === SPECIALTY_PRODUCT_IDS.HONEYCOMB) && (
                    <div className="relative rounded-2xl overflow-hidden border border-[#CBD5E1] shadow-sm bg-[#0F172A] grid grid-cols-1 md:grid-cols-12 items-stretch">
                      <div className="md:col-span-4 aspect-[16/9] md:aspect-auto relative overflow-hidden">
                        <img
                          src={
                            activeSpecialtyTab.id === SPECIALTY_PRODUCT_IDS.CUSTOMIZED_ROLLER
                              ? '/src/assets/images/custom_printed_blind_showcase_1797917725434.jpg'
                              : activeSpecialtyTab.id === SPECIALTY_PRODUCT_IDS.CURTAIN_TRACK
                                ? '/src/assets/images/curtain_track_arabian_wave_1797917724224.jpg'
                                : '/src/assets/images/honeycomb_cellular_blind_1797917726411.jpg'
                          }
                          alt={activeSpecialtyTab.product.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="md:col-span-8 p-5 sm:p-6 flex flex-col justify-center text-white bg-gradient-to-r from-[#0F172A] to-[#1E293B]">
                        <p className="text-xs font-medium text-blue-300 mb-1">
                          {activeSpecialtyTab.product.categoryLabel} · {activeSpecialtyTab.product.code}
                        </p>
                        <h2 className="text-lg sm:text-xl font-bold text-white">
                          {activeSpecialtyTab.product.name}
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl leading-relaxed">
                          {activeSpecialtyTab.product.description}
                        </p>
                      </div>
                    </div>
                  )}
                  <CustomProductConfiguratorModal
                    key={activeSpecialtyTab.product.id}
                    inline
                    product={activeSpecialtyTab.product}
                    discountPercent={discountPercent}
                    gstSlab={gstSlab}
                    transportSettings={transportSettings}
                    onAddLineItem={(item) => {
                      if (onAddCustomLineItem) {
                        onAddCustomLineItem(item);
                      } else {
                        onProceedToSubmitPo([item]);
                      }
                      setCustomAddedNotice(
                        `Added "${item.productName}" (${item.quantity} ${item.quantity === 1 ? 'unit' : 'units'} · ${formatWholeCurrency(item.lineTotalWithGst ?? item.lineTotal)} incl. GST) to Draft PO.`
                      );
                    }}
                  />
                  {draftItemCount > 0 && onOpenDraftPo && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={onOpenDraftPo}
                        className="inline-flex items-center gap-2 px-5 py-3 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md cursor-pointer"
                      >
                        <span>Review Draft PO &amp; Confirm ({draftItemCount})</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              )
            )}
          </>
        );
      })()}

      {orderTab === 'standard' && standardTabAllowed && (
      <>
      {/* Clean Sleek 1-Row Quick Import & Photo Scan Bar */}
      <div className="bg-white/92 backdrop-blur-xl border border-white/75 rounded-2xl px-2.5 py-2 sm:px-3.5 sm:py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-sm">
        <div className="hidden sm:flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 truncate">Bulk Import</p>
            <p className="text-[10.5px] text-slate-500 truncate">
              Excel / CSV template or size photo scan
            </p>
          </div>
        </div>
        <div className="grid grid-cols-4 sm:flex items-center gap-1.5 w-full sm:w-auto">
          <button
            type="button"
            disabled={excelBusy}
            onClick={() => void handleDownloadExcelTemplate()}
            title="Download Excel template (.xlsx)"
            className="inline-flex items-center justify-center gap-1 h-8 px-2 sm:px-2.5 text-[11px] font-semibold text-slate-800 bg-slate-100/90 hover:bg-slate-200 border border-slate-200/90 rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <Download className="w-3 h-3 shrink-0" />
            <span>{excelBusy ? '…' : '.xlsx'}</span>
          </button>
          <button
            type="button"
            onClick={downloadCsvOrderTemplate}
            title="Download plain CSV format"
            className="inline-flex items-center justify-center gap-1 h-8 px-2 sm:px-2.5 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200/90 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3 h-3 shrink-0 sm:hidden" />
            <span>CSV</span>
          </button>
          <label
            title="Upload filled Excel / CSV"
            className="inline-flex items-center justify-center gap-1 h-8 px-2 sm:px-3 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3 h-3 shrink-0" />
            <span className="sm:hidden">Upload</span>
            <span className="hidden sm:inline">Upload Excel</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => {
                void handleUploadExcelFile(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
          </label>
          <button
            type="button"
            disabled={photoBusy || aiExtracting}
            onClick={() => setShowScanPicker(true)}
            title="Camera se photo kheench kar ya Gallery se sheet upload karein — AI automatically sizes fill kar dega"
            className={`inline-flex items-center justify-center gap-1 h-8 px-2 sm:px-3 text-[11px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer whitespace-nowrap ${
              photoBusy || aiExtracting ? 'opacity-60 pointer-events-none' : ''
            }`}
          >
            <Camera className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">
              {photoBusy ? '…' : aiExtracting ? '…' : 'Scan'}
            </span>
            <span className="hidden sm:inline">
              {photoBusy
                ? 'Reading…'
                : aiExtracting
                  ? 'Auto-Filling…'
                  : scannedPhoto
                    ? 'Scan Another'
                    : 'Scan Size Photo'}
            </span>
          </button>
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => {
              void handleQuickPhotoSelect(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => {
              void handleQuickPhotoSelect(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
        </div>
      </div>

      {/* AI Auto-Detect Status Banner */}
      {aiStatus && (
        <div
          className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
            aiStatus.type === 'ok'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : aiStatus.type === 'warn'
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-red-50 border-red-300 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>{aiStatus.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setAiStatus(null)}
            className="p-1 rounded hover:bg-black/5 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Local Scanned Size Sheet Reference Strip (Auto-fills Excel table — not sent to Admin) */}
      {scannedPhoto && (
        <div className="bg-blue-50/95 border-2 border-blue-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() =>
                setZoomPhoto({
                  code: 'SCANNED ORDER SHEET',
                  url: scannedPhoto.dataUrl,
                  label: scannedPhoto.fileName,
                })
              }
              className="relative h-14 w-14 rounded-lg overflow-hidden border-2 border-white shadow shrink-0 cursor-zoom-in group"
              title="Tap to zoom reference photo"
            >
              <img
                src={scannedPhoto.dataUrl}
                alt={scannedPhoto.fileName}
                className="h-full w-full object-cover"
              />
              <span className="absolute inset-0 bg-black/0 group-hover:bg-black/25 flex items-center justify-center transition-colors">
                <ZoomIn className="w-4 h-4 text-white opacity-0 group-hover:opacity-100" />
              </span>
            </button>
            <div className="min-w-0">
              <p className="text-xs font-bold text-blue-950 truncate">
                Photo Auto-Detect Reference · {scannedPhoto.fileName}
              </p>
              <p className="text-[11px] font-medium text-blue-800 mt-0.5">
                {aiExtracting
                  ? 'AI is reading sizes & arranging them into your SSG Excel table…'
                  : 'Sizes are arranged in the Excel sheet below for verification (raw photo stays local and is not sent to Admin).'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {lastScanSnapshot && lastScanSnapshot.rows.length > 0 && (
              <button
                type="button"
                onClick={() => setHandwrittenReviewModal(lastScanSnapshot)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-blue-900 bg-white hover:bg-blue-100 border border-blue-300 rounded-lg cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                <span>Compare Side-by-Side</span>
              </button>
            )}
            <button
              type="button"
              disabled={aiExtracting}
              onClick={() => void handleExtractFromPhoto(scannedPhoto.dataUrl, scannedPhoto.fileName)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-blue-900 bg-white hover:bg-blue-100 border border-blue-300 rounded-lg cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{aiExtracting ? 'Reading…' : 'Re-Scan Photo'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setScannedPhoto(null);
                setLastScanSnapshot(null);
                setAiStatus(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-lg cursor-pointer"
              title="Clear reference photo"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </div>
        </div>
      )}

      {excelNotice && (
        <div
          className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
            excelNotice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-red-50 border-red-300 text-red-900'
          }`}
        >
          <span>{excelNotice.text}</span>
          <button
            type="button"
            onClick={() => setExcelNotice(null)}
            className="p-1 rounded hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Structured Order Lines Sheet */}
      <div className="bg-white border border-slate-300/85 rounded-2xl overflow-visible shadow-[0_12px_36px_rgba(15,23,42,0.14)]">
        <div className="px-4 sm:px-5 py-3 bg-gradient-to-r from-[#0F172A] via-[#1E293B] to-[#0F172A] border-b border-slate-700/70 rounded-t-2xl flex flex-wrap items-center justify-between gap-2 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#2563EB] text-white shadow-sm shrink-0">
              <Layers className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-white whitespace-nowrap tabular-nums">
                Order Lines · {rows.length}
              </div>
              <div className="hidden sm:block text-[11px] font-medium text-slate-300 truncate">
                {t.qoColShade} · {t.qoColDimensions} · {t.qoColDriveQty}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums shrink-0">
            {discountPercent > 0 && (
              <span className="px-2.5 py-1 rounded-md bg-emerald-500/20 border border-emerald-400/40 font-bold text-emerald-300 whitespace-nowrap">
                -{discountPercent}% OFF
              </span>
            )}
            <span className="px-2.5 py-1 rounded-md bg-white/10 border border-white/20 font-semibold text-slate-100 whitespace-nowrap">
              {getGstSlabLabel(gstSlab)}
            </span>
          </div>
        </div>

        {/* Clean Card-Formatted Order Rows (1-col mobile, 2x2 md/lg, spacious 4-col xl) */}
        <div className="divide-y-2 divide-slate-200">
          {computedRows.map((c) => {
            const { row, index, resolution, product } = c;
            const match = row.selectedMatch;
            const isRoller = match?.blindFamily === 'Roller';
            const showSuggestions =
              focusedRowId === row.id &&
              row.shadeQuery.trim().length > 0 &&
              (!match || resolution.exactMatches.length === 0) &&
              resolution.suggestions.length > 0;

            const dualFamilyOptions =
              match && resolution.exactMatches.length > 1 ? resolution.exactMatches : [];

            return (
              <div
                key={row.id}
                className="transition-colors bg-white"
              >
                {/* Row Header Strip: Line #, Auto-Detected Blind Type, Status & Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 sm:px-5 py-2.5 bg-gradient-to-r from-slate-100/90 via-slate-50 to-white border-b border-slate-200">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="inline-flex items-center justify-center min-w-[30px] h-6 px-2 rounded-md bg-[#0F172A] text-[11px] font-mono font-bold text-white tabular-nums shrink-0 shadow-sm">
                      #{index + 1}
                    </span>

                    {match ? (
                      <>
                        <span
                          className={`px-2.5 py-0.5 text-[11px] rounded-md whitespace-nowrap ${
                            familyBadgeStyles[match.blindFamily]
                          }`}
                        >
                          {t.qoBlindFamilies[match.blindFamily]}
                        </span>

                        {dualFamilyOptions.length > 1 &&
                          dualFamilyOptions
                            .filter((opt) => opt.key !== match.key)
                            .map((alt) => (
                              <button
                                key={alt.key}
                                type="button"
                                onClick={() => handlePickSuggestion(row.id, alt)}
                                className="px-2 py-0.5 text-[11px] font-bold text-slate-800 hover:text-slate-950 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer whitespace-nowrap transition-colors shadow-sm"
                              >
                                Switch: {t.qoBlindFamilies[alt.blindFamily]} ({formatCurrency(alt.material.ratePerSqFt)})
                              </button>
                            ))}

                        {c.isReady ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-300 text-[11px] font-bold text-emerald-800 whitespace-nowrap">
                            <Check className="w-3 h-3 stroke-[3]" />
                            Ready
                          </span>
                        ) : c.dimInvalid ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-300 text-[11px] font-bold text-rose-700 whitespace-nowrap">
                            <AlertCircle className="w-3 h-3" />
                            Check size
                          </span>
                        ) : null}
                      </>
                    ) : (
                      <span className="text-xs font-semibold text-slate-500">
                        {t.qoSearchingShade}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDuplicateRow(index)}
                      title={t.qoDuplicateRow}
                      aria-label={t.qoDuplicateRow}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:text-[#1D4ED8] bg-white hover:bg-blue-50 border border-slate-300/90 hover:border-blue-300 rounded-lg cursor-pointer transition-colors shadow-sm"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Copy</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(row.id)}
                      title={t.qoRemoveRow}
                      aria-label={t.qoRemoveRow}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-rose-600 hover:text-white bg-white hover:bg-rose-600 border border-rose-200 hover:border-rose-600 rounded-lg cursor-pointer transition-colors shadow-sm"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Remove</span>
                    </button>
                  </div>
                </div>

                {/* Row Body: 4 Well-Spaced Sections (Zero Overlap at Any Width) */}
                <div className="p-3.5 sm:px-5 sm:py-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[minmax(260px,1.2fr)_minmax(225px,1fr)_minmax(290px,1.2fr)_minmax(225px,0.95fr)] gap-4 items-start">
                  {/* Section 1: Shade # Search, Matched Swatch & Pelmet */}
                  <div className="relative min-w-0 space-y-2.5">
                    <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-800">
                      <Search className="w-3.5 h-3.5 text-[#2563EB]" />
                      <span>{t.qoColShade}</span>
                    </label>

                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        ref={(el) => {
                          inputRefs.current[row.id] = el;
                        }}
                        type="text"
                        value={row.shadeQuery}
                        onFocus={() => setFocusedRowId(row.id)}
                        onBlur={() => {
                          setTimeout(() => {
                            setFocusedRowId((curr) => (curr === row.id ? null : curr));
                          }, 160);
                        }}
                        onChange={(e) => handleShadeInputChange(row.id, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (resolution.suggestions.length > 0 && !match) {
                              handlePickSuggestion(row.id, resolution.suggestions[0]);
                            }
                            widthRefs.current[row.id]?.focus();
                          }
                        }}
                        placeholder={t.qoShadePlaceholder}
                        className={`w-full h-10 pl-8.5 pr-3 text-sm font-mono font-bold text-slate-950 bg-white border rounded-xl transition-all shadow-sm focus:outline-none focus:ring-2 placeholder:text-slate-400 placeholder:font-sans placeholder:font-normal ${
                          row.shadeQuery.trim() && !match && resolution.suggestions.length === 0
                            ? 'border-rose-400 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-500/15'
                            : match
                              ? 'border-[#2563EB]/70 bg-blue-50/20 focus:border-[#2563EB] focus:ring-blue-500/15'
                              : 'border-slate-300 hover:border-slate-400 focus:border-[#2563EB] focus:ring-blue-500/15'
                        }`}
                      />
                    </div>

                    {/* Matched swatch info + pelmet toggle */}
                    {match ? (() => {
                      const matchedPhotoUrl = resolveShadeImageUrl(
                        shadeImages,
                        match.shadeCode,
                        match.material.code
                      );
                      return (
                        <div className="space-y-2.5">
                          <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/90 text-xs text-slate-900">
                            {matchedPhotoUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setZoomPhoto({
                                      code: match.shadeCode,
                                      url: matchedPhotoUrl,
                                      label: `${match.blindFamily} · ${match.material.name}`,
                                    })
                                  }
                                  className="relative group w-10 h-10 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-white cursor-pointer"
                                  title="Click to view shade catalogue photo"
                                >
                                  <img
                                    src={matchedPhotoUrl}
                                    alt={match.shadeCode}
                                    className="w-full h-full object-cover"
                                  />
                                  <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                    <ZoomIn className="w-4 h-4 text-white" />
                                  </span>
                                </button>
                              ) : (
                                <span
                                  className="relative w-10 h-10 rounded-lg border border-slate-200 shrink-0 overflow-hidden flex items-end justify-center"
                                  style={{
                                    backgroundColor: match.material.swatchHex,
                                    backgroundImage:
                                      match.blindFamily === 'Wooden'
                                        ? 'repeating-linear-gradient(180deg, rgba(255,255,255,0.22) 0px, rgba(255,255,255,0.22) 2px, rgba(0,0,0,0.28) 2px, rgba(0,0,0,0.28) 6px)'
                                        : match.blindFamily === 'Zebra'
                                          ? 'repeating-linear-gradient(180deg, rgba(255,255,255,0.34) 0px, rgba(255,255,255,0.34) 5px, rgba(0,0,0,0.18) 5px, rgba(0,0,0,0.18) 10px)'
                                          : match.blindFamily === 'Roman'
                                            ? 'repeating-linear-gradient(180deg, rgba(255,255,255,0.22) 0px, rgba(255,255,255,0.22) 1px, rgba(0,0,0,0.16) 9px, rgba(0,0,0,0.16) 11px)'
                                            : 'repeating-linear-gradient(90deg, rgba(255,255,255,0.16) 0px, rgba(255,255,255,0.16) 1px, transparent 1px, transparent 4px)',
                                  }}
                                  title={`${match.blindFamily} swatch · ${match.material.name}`}
                                >
                                  <span className="w-full text-center text-[6.5px] font-bold tracking-wide bg-black/50 text-white py-px leading-none">
                                    {match.blindFamily === 'Wooden' ? 'WOOD' : match.blindFamily.toUpperCase()}
                                  </span>
                                </span>
                              )}
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="text-xs font-semibold text-slate-900 leading-snug break-words">
                                  {match.shadeCode}
                                  {match.colorName || match.catalogueCode
                                    ? ` (${[match.colorName, match.catalogueCode && match.catalogueCode !== match.shadeCode ? `Cat: ${match.catalogueCode}` : ''].filter(Boolean).join(' · ')})`
                                    : ''}{' '}
                                  · <span className="font-normal text-slate-600">{match.material.name}</span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                  <span className="font-mono font-semibold text-blue-700 tabular-nums">
                                    {(() => {
                                      const effRate = discountPercent > 0 ? c.effectiveBlindRateNet : c.effectiveBlindRateRrp;
                                      const fabRate = discountPercent > 0 ? c.fabricRateNet : c.fabricRateRrp;
                                      const pelRate = discountPercent > 0 ? c.pelmetRateNet : c.pelmetRateRrp;
                                      const rateSuffix = discountPercent > 0 ? 'net' : 'RRP';
                                      if (isRoller && c.effectiveWithPelmet && pelRate > 0) {
                                        return `${formatCurrency(effRate)}/sf ${rateSuffix} (${formatCurrency(fabRate)} + ${formatCurrency(pelRate)} Pelmet)`;
                                      }
                                      if (isRoller && !c.effectiveWithPelmet) {
                                        return `${formatCurrency(fabRate)}/sf ${rateSuffix} (${t.qoPelmetWithout})`;
                                      }
                                      return discountPercent > 0
                                        ? `${formatCurrency(c.fabricRateNet)}/sf net · ${formatCurrency(c.fabricRateRrp)} RRP`
                                        : `${formatCurrency(c.fabricRateRrp)}/sf RRP`;
                                    })()}
                                  </span>
                                  {c.isAutoMatched && (
                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700">
                                      · Auto-matched
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {isRoller ? (
                              (() => {
                                const rowPelmet = normalizeAllowedPelmetChoice(
                                  row.withPelmet,
                                  allowedCatalogs
                                );
                                const pelmetToggleSqFtRate = discountPercent > 0
                                  ? applyTradeDiscount(60, discountPercent)
                                  : 60;
                                return (
                                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                    <span className="text-[11px] font-bold uppercase tracking-wide text-slate-800 shrink-0">
                                      Pelmet
                                    </span>
                                    <div className="inline-flex items-center p-0.5 bg-slate-200/80 rounded-lg border border-slate-300/80">
                                      <button
                                        type="button"
                                        disabled={!allowWithPelmet}
                                        title={!allowWithPelmet ? 'With Pelmet not enabled for your account' : undefined}
                                        onClick={() => updateRow(row.id, (p) => ({ ...p, withPelmet: true }))}
                                        className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                                          rowPelmet
                                            ? 'bg-[#2563EB] text-white shadow-sm cursor-pointer'
                                            : 'text-slate-700 hover:text-slate-950 cursor-pointer'
                                        }`}
                                      >
                                        {t.qoPelmetWith} (+₹{pelmetToggleSqFtRate}/sf)
                                      </button>
                                      <button
                                        type="button"
                                        disabled={!allowWithoutPelmet}
                                        title={!allowWithoutPelmet ? 'Without Pelmet not enabled for your account' : undefined}
                                        onClick={() => updateRow(row.id, (p) => ({ ...p, withPelmet: false }))}
                                        className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                                          !rowPelmet
                                            ? 'bg-[#0F172A] text-white shadow-sm cursor-pointer'
                                            : 'text-slate-700 hover:text-slate-950 cursor-pointer'
                                        }`}
                                      >
                                        {t.qoPelmetWithout}
                                      </button>
                                    </div>
                                  </div>
                                );
                              })()
                            ) : (
                              <p className="text-[11px] text-slate-500">
                                {t.qoPelmetNotRequired(t.qoBlindFamilies[match.blindFamily])}
                              </p>
                            )}
                          </div>
                        );
                      })() : row.shadeQuery.trim() ? (
                        resolution.suggestions.length === 0 ? (
                          <p className="text-[11px] font-medium text-rose-600 flex items-center gap-1">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {c.blockedByCatalog
                                ? 'Shade belongs to a catalog not enabled for your account'
                                : `${t.qoNoShadeFound} (Check catalogue code)`}
                            </span>
                          </p>
                        ) : (
                          <p className="text-[11px] text-slate-500">
                            {resolution.suggestions.length} matching shades
                          </p>
                        )
                      ) : null}

                      {/* Instant Autocomplete Popover */}
                      {showSuggestions && (
                        <div className="absolute left-0 right-0 top-[68px] z-30 bg-white border border-slate-200 rounded-xl shadow-xl max-h-60 overflow-y-auto divide-y divide-slate-100">
                        {resolution.suggestions.map((sug) => {
                          const sugImgUrl = resolveShadeImageUrl(
                            shadeImages,
                            sug.shadeCode,
                            sug.material.code
                          );
                          return (
                            <button
                              key={sug.key}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                handlePickSuggestion(row.id, sug);
                              }}
                              className="w-full px-3 py-2 text-left hover:bg-blue-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {sugImgUrl ? (
                                  <img
                                    src={sugImgUrl}
                                    alt={sug.shadeCode}
                                    className="w-8 h-8 rounded-md object-cover border-2 border-slate-300 shrink-0 bg-white shadow-sm"
                                  />
                                ) : (
                                  <span
                                    className="w-4 h-4 rounded-sm border border-black/20 shrink-0 shadow-sm"
                                    style={{ backgroundColor: sug.material.swatchHex }}
                                  />
                                )}
                                <span className="font-mono font-bold text-slate-900 shrink-0">
                                  {sug.shadeCode}
                                </span>
                                {(sug.colorName || sug.catalogueCode) && (
                                  <span className="text-xs font-bold text-blue-700 shrink-0">
                                    {[
                                      sug.colorName,
                                      sug.catalogueCode && sug.catalogueCode !== sug.shadeCode
                                        ? sug.catalogueCode
                                        : '',
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </span>
                                )}
                                <span className="text-slate-800 font-semibold truncate">{sug.material.name}</span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className={`px-2 py-0.5 text-xs font-bold rounded border ${
                                    familyBadgeStyles[sug.blindFamily]
                                  }`}
                                >
                                  {t.qoBlindFamilies[sug.blindFamily]}
                                </span>
                                <span className="font-mono font-bold text-slate-950 tabular-nums">
                                  {formatCurrency(sug.material.ratePerSqFt)}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Section 2: Unit (in/cm) + Width × Height + Location */}
                  <div className="min-w-0 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-800">
                        <Ruler className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>Dimensions (W × H)</span>
                      </span>
                      <div className="inline-flex p-0.5 bg-slate-200/80 border border-slate-300/80 rounded-lg shrink-0">
                        <button
                          type="button"
                          onClick={() => handleRowUnitToggle(row.id, 'in')}
                          className={`px-2.5 py-0.5 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                            row.unitSystem === 'in'
                              ? 'bg-[#0F172A] text-white shadow-sm'
                              : 'text-slate-700 hover:text-slate-950'
                          }`}
                        >
                          in
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRowUnitToggle(row.id, 'cm')}
                          className={`px-2.5 py-0.5 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                            row.unitSystem === 'cm'
                              ? 'bg-[#0F172A] text-white shadow-sm'
                              : 'text-slate-700 hover:text-slate-950'
                          }`}
                        >
                          cm
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 min-w-0">
                      <div
                        className={`flex items-center h-10 rounded-xl border bg-white shadow-sm overflow-hidden transition-all focus-within:ring-2 ${
                          c.dimInvalid
                            ? 'border-rose-400 bg-rose-50/40 focus-within:border-rose-500 focus-within:ring-rose-500/15'
                            : 'border-slate-300 hover:border-slate-400 focus-within:border-[#2563EB] focus-within:ring-blue-500/15'
                        }`}
                      >
                        <span className="pl-2.5 pr-1 text-[11px] font-bold text-slate-700 select-none shrink-0">
                          {t.qoWidthShort}
                        </span>
                        <input
                          ref={(el) => {
                            widthRefs.current[row.id] = el;
                          }}
                          type="number"
                          inputMode="decimal"
                          step="0.1"
                          min="0"
                          value={row.width}
                          onChange={(e) =>
                            updateRow(row.id, (p) => ({ ...p, width: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              heightRefs.current[row.id]?.focus();
                            }
                          }}
                          placeholder="48"
                          className="w-full min-w-0 h-full px-1 text-sm font-mono font-bold tabular-nums text-slate-950 bg-transparent focus:outline-none placeholder:text-slate-400 placeholder:font-normal [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        />
                        <span className="pr-2.5 text-[10px] font-bold text-slate-600 select-none shrink-0">
                          {row.unitSystem}
                        </span>
                      </div>

                      <span className="text-sm font-bold text-slate-500 select-none">×</span>

                      <div
                        className={`flex items-center h-10 rounded-xl border bg-white shadow-sm overflow-hidden transition-all focus-within:ring-2 ${
                          c.dimInvalid
                            ? 'border-rose-400 bg-rose-50/40 focus-within:border-rose-500 focus-within:ring-rose-500/15'
                            : 'border-slate-300 hover:border-slate-400 focus-within:border-[#2563EB] focus-within:ring-blue-500/15'
                        }`}
                      >
                        <span className="pl-2.5 pr-1 text-[11px] font-bold text-slate-700 select-none shrink-0">
                          {t.qoHeightShort}
                        </span>
                        <input
                          ref={(el) => {
                            heightRefs.current[row.id] = el;
                          }}
                          type="number"
                          inputMode="decimal"
                          step="0.1"
                          min="0"
                          value={row.height}
                          onChange={(e) =>
                            updateRow(row.id, (p) => ({ ...p, height: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              locationRefs.current[row.id]?.focus();
                            }
                          }}
                          placeholder="60"
                          className="w-full min-w-0 h-full px-1 text-sm font-mono font-bold tabular-nums text-slate-950 bg-transparent focus:outline-none placeholder:text-slate-400 placeholder:font-normal [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        />
                        <span className="pr-2.5 text-[10px] font-bold text-slate-600 select-none shrink-0">
                          {row.unitSystem}
                        </span>
                      </div>
                    </div>

                    <div className="relative">
                      <MapPin className="w-3.5 h-3.5 text-slate-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        ref={(el) => {
                          locationRefs.current[row.id] = el;
                        }}
                        type="text"
                        maxLength={80}
                        value={row.roomTag}
                        onChange={(e) =>
                          updateRow(row.id, (p) => ({ ...p, roomTag: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            qtyRefs.current[row.id]?.focus();
                          }
                        }}
                        placeholder={t.qoRoomOptionalPlaceholder}
                        aria-label="Blind location (optional)"
                        className="w-full h-9 pl-8.5 pr-3 text-xs font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal bg-white border border-slate-300 hover:border-slate-400 rounded-xl shadow-sm transition-all focus:border-[#2563EB] focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
                      />
                    </div>

                    {c.safeSplit > 1 && c.partWidthRaw > 0 && (
                      <p className="text-[11px] font-mono text-blue-700 tabular-nums">
                        Each part: {c.partWidthRaw.toFixed(1)} {row.unitSystem} wide
                      </p>
                    )}

                    {(c.widthOutOfBounds || c.heightOutOfBounds) && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-rose-700 bg-rose-50/70 border border-rose-200/80 rounded-lg px-2.5 py-1.5">
                        <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        {c.widthOutOfBounds && (
                          <span>W: {c.partWidthRaw}{row.unitSystem} out of range</span>
                        )}
                        {c.widthOutOfBounds && c.heightOutOfBounds && <span>·</span>}
                        {c.heightOutOfBounds && (
                          <span>H: {row.height}{row.unitSystem} out of range</span>
                        )}
                        {product && (
                          <span className="font-mono text-rose-600">
                            (Max W:{convertFromInches(product.maxWidthIn, row.unitSystem)}, H:
                            {convertFromInches(product.maxHeightIn, row.unitSystem)} {row.unitSystem})
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Section 3: Drive, Side, Parts (1P-4P) & Quantity */}
                  <div className="min-w-0 space-y-2.5">
                    <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-800">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-[#2563EB]" />
                      <span>{t.qoColDriveQty}</span>
                    </span>

                    {/* Drive + Chain Side */}
                    <div className="flex items-center gap-2 min-w-0">
                      <select
                        value={row.driveType}
                        onChange={(e) => {
                          const nextDrive = e.target.value as DriveType;
                          updateRow(row.id, (p) => ({
                            ...p,
                            driveType: nextDrive,
                            withPelmet:
                              p.selectedMatch?.blindFamily === 'Wooden' && nextDrive === 'Motorized'
                                ? false
                                : p.withPelmet,
                            remoteType:
                              nextDrive === 'Motorized'
                                ? p.remoteType === 'none'
                                  ? 'single'
                                  : p.remoteType
                                : 'none',
                          }));
                        }}
                        className="flex-1 min-w-[100px] h-10 px-2.5 text-xs sm:text-sm font-bold text-slate-950 bg-white border border-slate-300 hover:border-slate-400 rounded-xl shadow-sm transition-all focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-blue-500/15"
                      >
                        <option value="Manual">{t.qoManualShort}</option>
                        <option value="Motorized">{t.qoMotorShort}</option>
                      </select>

                      {c.safeSplit > 1 ? (
                        <div
                          className="h-10 px-3 flex items-center text-xs font-mono font-bold bg-[#EFF6FF] text-[#1D4ED8] border border-blue-300 rounded-xl shrink-0 whitespace-nowrap shadow-sm"
                          title="Auto chain side per part"
                        >
                          {getSplitPartMechanismSides(c.safeSplit, row.mechanismSide)
                            .map((s) => (s === 'Left' ? 'L' : 'R'))
                            .join(' · ')}
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 p-0.5 h-10 bg-slate-200/80 border border-slate-300/80 rounded-xl shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              updateRow(row.id, (p) => ({ ...p, mechanismSide: 'Left' }))
                            }
                            className={`px-3 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                              row.mechanismSide === 'Left'
                                ? 'bg-[#0F172A] text-white shadow-sm'
                                : 'text-slate-700 hover:text-slate-950'
                            }`}
                          >
                            {t.qoLeftShort}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateRow(row.id, (p) => ({ ...p, mechanismSide: 'Right' }))
                            }
                            className={`px-3 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                              row.mechanismSide === 'Right'
                                ? 'bg-[#0F172A] text-white shadow-sm'
                                : 'text-slate-700 hover:text-slate-950'
                            }`}
                          >
                            {t.qoRightShort}
                          </button>
                        </div>
                      )}
                    </div>

                    {row.driveType === 'Motorized' && (() => {
                      const rowMotorOpts = getMotorOptionsForProduct(product?.id || product?.category);
                      const activeMotorOpt = getMotorOption(product?.id || product?.category, row.motorType);
                      const rowRemoteOpts = getRemoteOptionsForMotor(activeMotorOpt.key);
                      return (
                        <div className="rounded-xl bg-gradient-to-br from-[#EFF6FF] via-white to-[#F8FAFC] border border-blue-200 border-l-[3px] border-l-[#2563EB] p-2.5 space-y-2 shadow-sm">
                          <div className="flex items-center justify-between gap-2 pb-1 border-b border-blue-100">
                            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#1E3A8A]">
                              <Zap className="w-3.5 h-3.5 text-[#2563EB] fill-blue-500/20" />
                              <span>Motor &amp; Remote</span>
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-[#2563EB] text-white font-mono text-[10px] font-bold tabular-nums">
                              ₹{activeMotorOpt.dpPrice.toLocaleString('en-IN')} DP
                            </span>
                          </div>

                          <div className="space-y-1">
                            <label className="block text-[10.5px] font-bold text-slate-700">
                              Motor Type <span className="font-semibold text-[#1D4ED8]">(DP · No Discount)</span>
                            </label>
                            <select
                              value={activeMotorOpt.key}
                              onChange={(e) => {
                                const nextMotor = e.target.value as MotorType;
                                const nextOpt = getMotorOption(product?.id || product?.category, nextMotor);
                                const nextRemotes = getRemoteOptionsForMotor(nextOpt.key);
                                updateRow(row.id, (p) => ({
                                  ...p,
                                  motorType: nextMotor,
                                  remoteType: nextOpt.requiresRemote
                                    ? nextRemotes.some((ro) => ro.key === p.remoteType)
                                      ? p.remoteType
                                      : nextRemotes[0]?.key || 'single'
                                    : 'none',
                                }));
                              }}
                              aria-label="Motor Type"
                              className="w-full h-9 px-2.5 text-xs font-bold bg-white border border-blue-300 text-slate-950 rounded-lg focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-blue-500/15"
                            >
                              {rowMotorOpts.map((mo) => (
                                <option key={mo.key} value={mo.key}>
                                  {mo.label} (+₹{mo.dpPrice.toLocaleString('en-IN')} DP{mo.requiresRemote ? '' : ' · No Remote'})
                                </option>
                              ))}
                            </select>
                          </div>

                          {!activeMotorOpt.requiresRemote ? (
                            <div className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold bg-amber-50 border border-amber-300 text-amber-900 rounded-lg">
                              <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              <span>4-Wire: No remote included</span>
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <label className="block text-[10.5px] font-bold text-slate-700">
                                Remote Control
                              </label>
                              <select
                                value={rowRemoteOpts.some((ro) => ro.key === row.remoteType) ? row.remoteType : (rowRemoteOpts[0]?.key || 'single')}
                                onChange={(e) =>
                                  updateRow(row.id, (p) => ({
                                    ...p,
                                    remoteType: e.target.value as RemoteType,
                                  }))
                                }
                                aria-label={t.cfgRemoteLabel}
                                className="w-full h-9 px-2.5 text-xs font-bold bg-white border border-blue-300 text-slate-950 rounded-lg focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-blue-500/15"
                              >
                                {rowRemoteOpts.map((ro) => (
                                  <option key={ro.key} value={ro.key}>
                                    {ro.label} (+₹{ro.rrpPrice.toLocaleString('en-IN')}
                                    {discountPercent > 0 ? ` / ${formatCurrency(applyTradeDiscount(ro.rrpPrice, discountPercent))}` : ''})
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          {row.selectedMatch?.blindFamily === 'Wooden' && (
                            <label className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border cursor-pointer text-[11px] font-bold transition-colors ${
                              row.withPelmet
                                ? 'bg-blue-50 border-blue-400 text-blue-950'
                                : 'bg-white border-slate-300 text-slate-800 hover:border-blue-300'
                            }`}>
                              <span>Motorized Pelmet (₹{MOTORIZED_PELMET_RATE_PER_RUNNING_FT}/r.ft + GST)</span>
                              <input
                                type="checkbox"
                                checked={row.withPelmet}
                                onChange={(e) =>
                                  updateRow(row.id, (p) => ({ ...p, withPelmet: e.target.checked }))
                                }
                                className="accent-[#2563EB] w-4 h-4"
                              />
                            </label>
                          )}
                        </div>
                      );
                    })()}

                    {row.selectedMatch?.blindFamily === 'Wooden' && (
                      <div className="rounded-xl bg-amber-50/70 border border-amber-200 border-l-[3px] border-l-amber-500 p-2.5 space-y-1.5 shadow-sm">
                        <div className="text-[10.5px] font-bold uppercase tracking-wider text-amber-900">
                          Slat &amp; Bracket Clamp
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="h-8.5 px-2.5 flex items-center justify-center text-xs font-mono font-bold bg-white border border-amber-300 text-amber-950 rounded-lg">
                            50mm Slat
                          </div>
                          <select
                            value={row.bracketType || 'Ceiling Clamp'}
                            onChange={(e) =>
                              updateRow(row.id, (p) => ({ ...p, bracketType: e.target.value as BracketClampType }))
                            }
                            aria-label="Bracket Clamp Type"
                            className="h-8.5 px-2 text-xs font-bold bg-white border border-amber-300 text-amber-950 rounded-lg focus:outline-none focus:border-amber-600"
                          >
                            <option value="Ceiling Clamp">Ceiling Clamp</option>
                            <option value="Wall Clamp">Wall Clamp</option>
                          </select>
                        </div>
                      </div>
                    )}

                    {/* Parts & Qty Row */}
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0 pt-0.5">
                      <div className="flex items-center gap-2 flex-1 min-w-[140px]">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-800 shrink-0 w-10">
                          {t.qoPartsLabel}
                        </span>
                        <div className="flex-1 min-w-0 grid grid-cols-4 p-0.5 h-9 bg-slate-200/80 border border-slate-300/80 rounded-xl">
                          {([1, 2, 3, 4] as const).map((parts) => (
                            <button
                              key={parts}
                              type="button"
                              onClick={() =>
                                updateRow(row.id, (p) => ({ ...p, splitParts: parts }))
                              }
                              className={`text-[11px] font-mono font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                                c.safeSplit === parts
                                  ? 'bg-[#2563EB] text-white shadow-sm'
                                  : 'text-slate-700 hover:text-slate-950'
                              }`}
                            >
                              {parts}P
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Qty Stepper + Highlighted Total Pieces Badge */}
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-slate-800 shrink-0 w-10">
                        Qty
                      </span>
                      <div className="flex items-stretch h-9 w-[124px] shrink-0 border border-slate-300 rounded-xl overflow-hidden bg-white shadow-sm focus-within:border-[#2563EB] focus-within:ring-2 focus-within:ring-blue-500/15 transition-all">
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          disabled={row.quantity <= 1}
                          onClick={() =>
                            updateRow(row.id, (p) => ({
                              ...p,
                              quantity: Math.max(1, (Number(p.quantity) || 1) - 1),
                            }))
                          }
                          className="w-9 bg-slate-100 text-slate-900 hover:bg-slate-200 disabled:opacity-35 disabled:cursor-not-allowed border-r border-slate-300 cursor-pointer flex items-center justify-center transition-colors"
                        >
                          <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
                        </button>
                        <input
                          ref={(el) => {
                            qtyRefs.current[row.id] = el;
                          }}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={5000}
                          value={row.quantity}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            updateRow(row.id, (p) => ({
                              ...p,
                              quantity: Math.max(1, Math.min(5000, parseInt(e.target.value, 10) || 1)),
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              if (index < rows.length - 1) {
                                const nextRowId = rows[index + 1].id;
                                inputRefs.current[nextRowId]?.focus();
                              } else {
                                handleAddRows(1);
                              }
                            }
                          }}
                          className="flex-1 min-w-0 px-1 text-sm font-mono font-bold text-slate-950 text-center tabular-nums bg-white focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        />
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          disabled={row.quantity >= 5000}
                          onClick={() =>
                            updateRow(row.id, (p) => ({
                              ...p,
                              quantity: Math.min(5000, (Number(p.quantity) || 1) + 1),
                            }))
                          }
                          className="w-9 bg-slate-100 text-slate-900 hover:bg-slate-200 disabled:opacity-35 disabled:cursor-not-allowed border-l border-slate-300 cursor-pointer flex items-center justify-center transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                        </button>
                      </div>
                      <span
                        title={`${c.safeWindowQty} × ${c.safeSplit} = ${c.totalPieces}`}
                        className={`px-2 py-1 rounded-md text-xs font-mono font-bold tabular-nums whitespace-nowrap border ${
                          c.belowMoq
                            ? 'bg-rose-50 border-rose-300 text-rose-700'
                            : c.safeSplit > 1
                              ? 'bg-blue-50 border-blue-200 text-[#1D4ED8]'
                              : 'bg-slate-100 border-slate-200 text-slate-800'
                        }`}
                      >
                        {t.qoTotalPiecesShort(c.totalPieces)}
                      </span>
                    </div>

                    {c.belowMoq && c.moqBreakdown && (
                      <button
                        type="button"
                        onClick={() => {
                          const neededWindowQty = Math.max(
                            1,
                            Math.ceil(c.moqBreakdown!.finalMoq / c.safeSplit)
                          );
                          updateRow(row.id, (p) => ({ ...p, quantity: neededWindowQty }));
                        }}
                        className="w-full text-left px-2.5 py-1.5 text-[11px] font-medium bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg cursor-pointer transition-colors"
                      >
                        Min {c.moqBreakdown.finalMoq} pcs (&lt;4 sq ft) · Tap to set{' '}
                        {Math.max(1, Math.ceil(c.moqBreakdown.finalMoq / c.safeSplit))}
                      </button>
                    )}
                  </div>

                  {/* Section 4: Dedicated Area & Price Summary Card */}
                  <div className="min-w-0 rounded-xl bg-white border border-slate-300 shadow-sm overflow-hidden flex flex-col">
                    <div className="px-3.5 py-2 bg-gradient-to-r from-[#0F172A] to-[#1E293B] text-white flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-100">
                        {discountPercent > 0 ? t.qoColSqFtNetPrice : t.qoColSqFtPrice}
                      </span>
                      {c.isMinApplied && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/40 text-[10px] font-bold text-amber-200 whitespace-nowrap">
                          {t.qoMin12Badge}
                        </span>
                      )}
                    </div>

                    <div className="p-3.5 flex flex-col gap-2">
                      <div className="text-xs font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                        {c.chargeableSqFt > 0
                          ? `${c.chargeableSqFt.toFixed(2)} ${t.qoSqFtUnit}${
                              c.totalPieces > 1 ? ` × ${c.totalPieces}` : ''
                            }${
                              c.effectiveBlindRateNet > 0
                                ? ` · @ ${formatCurrency(discountPercent > 0 ? c.effectiveBlindRateNet : c.effectiveBlindRateRrp)}/sf`
                                : ''
                            }`
                          : `— ${t.qoSqFtUnit}`}
                      </div>

                      {c.row.selectedMatch && c.chargeableSqFt > 0 && (
                        <div className="text-[11px] font-mono font-medium tabular-nums text-slate-700 leading-snug bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                          {(() => {
                            const fabRate = discountPercent > 0 ? c.fabricRateNet : c.fabricRateRrp;
                            const pelRate = discountPercent > 0 ? c.pelmetRateNet : c.pelmetRateRrp;
                            const pelAmt = discountPercent > 0 ? c.pelmetLineNet : Number((c.pelmetAddonRrpUnit * c.totalPieces).toFixed(2));
                            if (c.row.selectedMatch.blindFamily === 'Roller') {
                              return c.effectiveWithPelmet && pelRate > 0 ? (
                                <span className="text-slate-800 font-semibold">
                                  Fabric {formatCurrency(fabRate)}/sf + Pelmet {formatCurrency(pelRate)}/sf ({formatCurrency(pelAmt)})
                                </span>
                              ) : (
                                <span className="text-slate-600 font-semibold">
                                  {t.qoPelmetWithout} · {formatCurrency(fabRate)}/sf
                                </span>
                              );
                            }
                            if (pelAmt > 0) {
                              return (
                                <span className="text-slate-800 font-semibold">
                                  Fabric {formatCurrency(fabRate)}/sf + Pelmet {formatCurrency(pelAmt)}
                                </span>
                              );
                            }
                            return (
                              <span className="text-slate-700 font-semibold">
                                Fabric {formatCurrency(fabRate)}/sf
                              </span>
                            );
                          })()}
                        </div>
                      )}

                      <div className="pt-2 border-t border-dashed border-slate-300 space-y-1">
                        {discountPercent > 0 && c.rrpLineTotal > 0 && (
                          <div className="flex items-center justify-between gap-1.5 text-[11px] font-mono tabular-nums">
                            <span className="text-slate-500 font-semibold line-through whitespace-nowrap">
                              {formatCurrency(c.rrpLineTotal)}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-300 font-bold text-emerald-800 whitespace-nowrap">
                              -{discountPercent}%
                            </span>
                          </div>
                        )}

                        <div className="text-xl font-mono font-extrabold text-[#0F172A] tabular-nums leading-tight whitespace-nowrap">
                          {c.lineTotal > 0 ? formatCurrency(c.lineTotal) : '—'}
                        </div>

                        {c.unitPrice > 0 && c.totalPieces > 1 && (
                          <div className="text-[11px] font-mono font-semibold text-slate-600 tabular-nums">
                            {formatCurrency(c.unitPrice)} {t.qoPerBlindLabel}
                          </div>
                        )}
                      </div>

                      {c.isReady && c.gstAmount > 0 && (
                        <div className="px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-[11px] font-mono font-bold tabular-nums text-[#1D4ED8] break-words">
                          +{formatCurrency(c.gstAmount)}{' '}
                          ({c.blindGstRate === 9
                            ? t.gstSlabBadge(9)
                            : c.hasSplitMotorGst
                              ? t.gstSplitMotorBadge(c.blindGstRate)
                              : t.gstSlabBadge(c.row.driveType === 'Motorized' ? 18 : c.blindGstRate)})
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Add More Blind Lines Bar */}
        <div className="px-3.5 sm:px-5 py-3 bg-gradient-to-r from-slate-100 via-slate-50 to-slate-100 border-t border-slate-200 rounded-b-2xl flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleAddRows(1)}
              disabled={rows.length >= MAX_QUICK_ROWS}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-xl shadow-sm cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>{t.qoAddOneLine}</span>
            </button>

            <button
              type="button"
              onClick={() => handleAddRows(5)}
              disabled={rows.length >= MAX_QUICK_ROWS}
              className="px-3.5 py-2 text-xs font-bold text-slate-800 bg-white hover:bg-slate-200/60 border border-slate-300 disabled:opacity-50 rounded-xl shadow-sm cursor-pointer transition-colors"
            >
              {t.qoAddFiveLines}
            </button>

            <button
              type="button"
              onClick={() => handleAddRows(10)}
              disabled={rows.length >= MAX_QUICK_ROWS}
              className="px-3.5 py-2 text-xs font-bold text-slate-800 bg-white hover:bg-slate-200/60 border border-slate-300 disabled:opacity-50 rounded-xl shadow-sm cursor-pointer transition-colors"
            >
              {t.qoAddTenLines}
            </button>
          </div>

          <span className="text-[11px] font-mono text-slate-500 tabular-nums">
            {t.qoLinesLimitCount(rows.length, MAX_QUICK_ROWS)}
          </span>
        </div>
      </div>

      {/* Order Summary & Submit Bar (static on mobile so viewport stays open, sticky on desktop) */}
      <div className="lg:sticky lg:bottom-2.5 z-20 bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-[0_8px_28px_rgba(15,23,42,0.08)] px-4 py-3.5 sm:px-5 sm:py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm sm:text-base font-bold text-slate-800 tabular-nums">
            {t.qoReadyLinesSummary(summary.validCount, summary.totalUnits, summary.totalSqFt)}
            {summary.validCount > 0 && (
              <>
                {summary.isAhmedabad
                  ? ' · Freight / Courier: At Actual (Ahmedabad — Porter)'
                  : summary.transportCharge > 0
                    ? ` · ${summary.rawTransport > 1000 ? 'Freight Charge' : `Freight / Courier (${summary.deliveryRegion === 'outside_gujarat' ? 'Out of Gujarat' : 'Gujarat'})`}: ${formatCurrency(summary.transportCharge)}`
                    : ''}
              </>
            )}
          </p>
          <div className="flex flex-wrap items-baseline gap-2.5">
            <span className="text-sm font-bold text-slate-800">
              {t.gstGrandTotalInclLabel}:
            </span>
            {discountPercent > 0 && summary.totalRrpAmount > 0 && (
              <span className="text-base font-mono font-semibold text-slate-500 line-through tabular-nums">
                {formatCurrency(summary.totalRrpAmount)}
              </span>
            )}
            <span className="text-2xl sm:text-3xl font-mono font-extrabold text-slate-900 tabular-nums">
              {formatWholeCurrency(summary.gstSummary.grandTotal)}
            </span>
            {summary.gstSummary.gstTotal > 0 && (
              <span className="text-xs sm:text-sm font-mono font-bold text-slate-700 tabular-nums">
                ({t.gstTaxableSubtotalLabel}: {formatCurrency(summary.totalAmount)} +{' '}
                {t.gstTaxLabel}: {formatCurrency(summary.gstSummary.gstTotal)}
                {summary.gstSummary.shortAndExcess !== 0 &&
                  ` · Short & Excess: ${summary.gstSummary.shortAndExcess > 0 ? `+${formatCurrency(summary.gstSummary.shortAndExcess)}` : `-${formatCurrency(Math.abs(summary.gstSummary.shortAndExcess))}`}`}
                )
              </span>
            )}
            {discountPercent > 0 && (
              <span className="text-xs sm:text-sm font-mono font-extrabold text-emerald-700">
                ({t.discountBadgeShort(discountPercent)})
              </span>
            )}
          </div>
          {(summary.gstSummary.gst5Amount > 0 || summary.gstSummary.gst9Amount > 0 || summary.gstSummary.gst18Amount > 0) && (
            <div className="flex flex-wrap gap-3 text-xs sm:text-sm font-mono font-bold text-slate-700 tabular-nums">
              {summary.gstSummary.gst5Amount > 0 && (
                <span>
                  {t.gstSlab5Summary(
                    formatCurrency(summary.gstSummary.gst5Taxable),
                    formatCurrency(summary.gstSummary.gst5Amount)
                  )}
                </span>
              )}
              {summary.gstSummary.gst9Amount > 0 && (
                <span>
                  GST 9% Cash ({formatCurrency(summary.gstSummary.gst9Taxable)}):{' '}
                  {formatCurrency(summary.gstSummary.gst9Amount)}
                </span>
              )}
              {summary.gstSummary.gst18Amount > 0 && (
                <span>
                  {t.gstSlab18Summary(
                    formatCurrency(summary.gstSummary.gst18Taxable),
                    formatCurrency(summary.gstSummary.gst18Amount)
                  )}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {draftItemCount > 0 && onOpenDraftPo && (
            <button
              type="button"
              onClick={onOpenDraftPo}
              className="inline-flex items-center gap-1.5 px-4 py-3.5 text-xs sm:text-sm font-bold text-slate-900 bg-white hover:bg-slate-100 border-2 border-slate-300 rounded-xl shadow-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Draft PO ({draftItemCount})</span>
            </button>
          )}
          <button
            type="button"
            disabled={summary.validCount === 0 && draftItemCount === 0}
            onClick={() => {
              if (summary.validCount === 0 && draftItemCount > 0 && onOpenDraftPo) {
                onOpenDraftPo();
                return;
              }
              onProceedToSubmitPo(summary.readyItems);
            }}
            className="inline-flex items-center gap-2 px-6 py-3.5 text-sm sm:text-base font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-600 disabled:border-2 disabled:border-slate-400 disabled:cursor-not-allowed rounded-xl shadow-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>
              {summary.validCount > 0
                ? t.qoSubmitToPoBtn(summary.validCount)
                : draftItemCount > 0
                  ? `Review Draft PO (${draftItemCount})`
                  : t.qoSubmitToPoBtn(0)}
            </span>
            <ArrowRight className="w-5 h-5 stroke-[2.5]" />
          </button>
        </div>
      </div>
      </>
      )}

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

      {/* HANDWRITTEN NOTE SIZE PREVIEW & ONE-CLICK CONFIRMATION MODAL */}
      {handwrittenReviewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-sm overflow-y-auto"
          onClick={() => setHandwrittenReviewModal(null)}
        >
          <div
            className="bg-white rounded-2xl border-2 border-slate-300 shadow-2xl max-w-4xl w-full my-auto overflow-hidden flex flex-col max-h-[92vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3 shrink-0">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="p-1.5 rounded-lg bg-blue-100 text-blue-700">
                    <Sparkles className="w-5 h-5" />
                  </span>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                    Side-by-Side Photo Verification (SSG Excel Format)
                  </h3>
                </div>
                <p className="text-xs text-slate-600 font-medium">
                  Compare the detected Excel rows against your uploaded photo and update any size, shade code, or option below.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHandwrittenReviewModal(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200 cursor-pointer transition-colors"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body: Split view (Photo on left/top, Table on right) */}
            <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Photo Preview Pane */}
                <div className="lg:col-span-4 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                    <span>Reference Order Sheet Photo</span>
                    <button
                      type="button"
                      onClick={() =>
                        setZoomPhoto({
                          code: handwrittenReviewModal.fileName,
                          url: handwrittenReviewModal.photoUrl,
                          label: 'Order Sheet Photo',
                        })
                      }
                      className="text-blue-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                      <span>Full View</span>
                    </button>
                  </div>
                  <div className="rounded-xl border-2 border-slate-300 bg-slate-100 overflow-hidden relative group aspect-[3/4] max-h-72 lg:max-h-96 flex items-center justify-center">
                    <img
                      src={handwrittenReviewModal.photoUrl}
                      alt={handwrittenReviewModal.fileName}
                      className="w-full h-full object-contain bg-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setZoomPhoto({
                          code: handwrittenReviewModal.fileName,
                          url: handwrittenReviewModal.photoUrl,
                          label: 'Order Sheet Photo',
                        })
                      }
                      className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white font-bold text-xs gap-1.5 transition-opacity cursor-pointer"
                    >
                      <ZoomIn className="w-5 h-5" />
                      <span>Click to Zoom</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-tight">
                    Tip: Adjust any blurred numbers directly here or in the Quick Order Excel table.
                  </p>
                </div>

                {/* Detected Rows Table Pane */}
                <div className="lg:col-span-8 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-800">
                      Detected Lines ({handwrittenReviewModal.rows.filter((r) => r.included).length} of{' '}
                      {handwrittenReviewModal.rows.length} included)
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const allChecked = handwrittenReviewModal.rows.every((r) => r.included);
                          setHandwrittenReviewModal((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  rows: prev.rows.map((r) => ({ ...r, included: !allChecked })),
                                }
                              : null
                          );
                        }}
                        className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        {handwrittenReviewModal.rows.every((r) => r.included)
                          ? 'Deselect All'
                          : 'Select All'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const newRow: HandwrittenReviewRow = {
                            id: generateSafeId('ROW-M'),
                            included: true,
                            shadeCode: '',
                            matchedShade: null,
                            width: '48',
                            height: '60',
                            unit: 'in',
                            quantity: 1,
                            parts: 1,
                            pelmet: true,
                            drive: 'Manual',
                            remote: 'none',
                            side: 'Right',
                            room: '',
                          };
                          setHandwrittenReviewModal((prev) =>
                            prev ? { ...prev, rows: [...prev.rows, newRow] } : null
                          );
                        }}
                        className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 rounded px-2 py-1 hover:bg-blue-100 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Row</span>
                      </button>
                    </div>
                  </div>

                  {handwrittenReviewModal.rows.length === 0 ? (
                    <div className="p-6 text-center border-2 border-dashed border-slate-300 rounded-xl space-y-2 bg-slate-50">
                      <AlertCircle className="w-8 h-8 text-amber-600 mx-auto" />
                      <p className="text-sm font-bold text-slate-800">
                        No lines left in comparison list.
                      </p>
                      <p className="text-xs text-slate-600 max-w-md mx-auto">
                        Tap &ldquo;Add Row&rdquo; above or close this popup to enter sizes directly into the Quick Order sheet.
                      </p>
                    </div>
                  ) : (
                    <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm divide-y divide-slate-200 max-h-[50vh] overflow-y-auto">
                      {handwrittenReviewModal.rows.map((row, idx) => {
                        const parsedW = parseFloat(row.width) || 0;
                        const parsedH = parseFloat(row.height) || 0;
                        const wIn = row.unit === 'cm' ? parsedW / 2.54 : parsedW;
                        const hIn = row.unit === 'cm' ? parsedH / 2.54 : parsedH;
                        const wError = parsedW <= 0 || wIn < 6 || wIn > 400;
                        const hError = parsedH < 0 || hIn > 400;

                        return (
                          <div
                            key={row.id}
                            className={`p-3 space-y-2 transition-colors ${
                              row.included ? 'bg-white' : 'bg-slate-50 opacity-60'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={row.included}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    setHandwrittenReviewModal((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            rows: prev.rows.map((r) =>
                                              r.id === row.id ? { ...r, included: checked } : r
                                            ),
                                          }
                                        : null
                                    );
                                  }}
                                  className="w-4 h-4 rounded text-blue-600 border-slate-300 focus:ring-blue-500"
                                />
                                <span className="text-xs font-bold text-slate-800">
                                  #{idx + 1}
                                </span>
                              </label>

                              <div className="flex items-center gap-2">
                                {row.matchedShade ? (
                                  <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">
                                    ✓ Matched: {row.matchedShade.shadeCode} ({row.matchedShade.blindFamily})
                                  </span>
                                ) : row.shadeCode.trim() ? (
                                  <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">
                                    ⚠ Unmatched: {row.shadeCode}
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-bold text-slate-500 bg-slate-100 rounded px-1.5 py-0.5">
                                    No shade specified
                                  </span>
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    setHandwrittenReviewModal((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            rows: prev.rows.filter((r) => r.id !== row.id),
                                          }
                                        : null
                                    );
                                  }}
                                  className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                                  title="Remove row"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Inputs Grid */}
                            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
                              <div className="col-span-2">
                                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                  Shade Code *
                                </label>
                                <input
                                  type="text"
                                  value={row.shadeCode}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const { exactMatches, suggestions } = val.trim()
                                      ? resolveShadeQuery(val.trim(), allowedCatalogs)
                                      : { exactMatches: [], suggestions: [] };
                                    const picked = exactMatches[0] || (suggestions.length === 1 ? suggestions[0] : null);
                                    setHandwrittenReviewModal((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            rows: prev.rows.map((r) =>
                                              r.id === row.id
                                                ? {
                                                    ...r,
                                                    shadeCode: val,
                                                    matchedShade: picked,
                                                  }
                                                : r
                                            ),
                                          }
                                        : null
                                    );
                                  }}
                                  placeholder="e.g. 101, 8001"
                                  className="w-full px-2 py-1 text-xs font-mono font-bold bg-white border border-slate-300 rounded focus:border-blue-600 focus:outline-none"
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                  Width ({row.unit}) *
                                </label>
                                <input
                                  type="number"
                                  step="0.1"
                                  value={row.width}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setHandwrittenReviewModal((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            rows: prev.rows.map((r) =>
                                              r.id === row.id ? { ...r, width: val } : r
                                            ),
                                          }
                                        : null
                                    );
                                  }}
                                  className={`w-full px-2 py-1 text-xs font-mono font-bold bg-white border rounded focus:outline-none ${
                                    wError ? 'border-red-400 bg-red-50' : 'border-slate-300 focus:border-blue-600'
                                  }`}
                                />
                                {wError && (
                                  <p className="text-[9px] text-red-600 font-bold mt-0.5">
                                    6"–400"
                                  </p>
                                )}
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                  Height ({row.unit}) *
                                </label>
                                <input
                                  type="number"
                                  step="0.1"
                                  value={row.height}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setHandwrittenReviewModal((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            rows: prev.rows.map((r) =>
                                              r.id === row.id ? { ...r, height: val } : r
                                            ),
                                          }
                                        : null
                                    );
                                  }}
                                  className={`w-full px-2 py-1 text-xs font-mono font-bold bg-white border rounded focus:outline-none ${
                                    hError ? 'border-red-400 bg-red-50' : 'border-slate-300 focus:border-blue-600'
                                  }`}
                                />
                                {hError && (
                                  <p className="text-[9px] text-red-600 font-bold mt-0.5">
                                    0"–400"
                                  </p>
                                )}
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                  Unit / Qty
                                </label>
                                <div className="flex items-center gap-1">
                                  <select
                                    value={row.unit}
                                    onChange={(e) => {
                                      const u = e.target.value as UnitSystem;
                                      setHandwrittenReviewModal((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              rows: prev.rows.map((r) =>
                                                r.id === row.id ? { ...r, unit: u } : r
                                              ),
                                            }
                                          : null
                                      );
                                    }}
                                    className="px-1 py-1 text-[11px] font-bold border border-slate-300 rounded bg-white"
                                  >
                                    <option value="in">in</option>
                                    <option value="cm">cm</option>
                                  </select>
                                  <input
                                    type="number"
                                    min="1"
                                    max="5000"
                                    value={row.quantity}
                                    onChange={(e) => {
                                      const q = Math.max(1, parseInt(e.target.value, 10) || 1);
                                      setHandwrittenReviewModal((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              rows: prev.rows.map((r) =>
                                                r.id === row.id ? { ...r, quantity: q } : r
                                              ),
                                            }
                                          : null
                                      );
                                    }}
                                    className="w-12 px-1 py-1 text-xs font-mono font-bold border border-slate-300 rounded bg-white text-center"
                                  />
                                </div>
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                  Location / Tag
                                </label>
                                <input
                                  type="text"
                                  value={row.room}
                                  onChange={(e) => {
                                    const rm = e.target.value;
                                    setHandwrittenReviewModal((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            rows: prev.rows.map((r) =>
                                              r.id === row.id ? { ...r, room: rm } : r
                                            ),
                                          }
                                        : null
                                    );
                                  }}
                                  placeholder="Room name"
                                  className="w-full px-2 py-1 text-xs font-semibold bg-white border border-slate-300 rounded focus:border-blue-600 focus:outline-none"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-slate-600 font-semibold">
                {handwrittenReviewModal.rows.filter((r) => r.included).length > 0
                  ? `${handwrittenReviewModal.rows.filter((r) => r.included).length} line(s) ready to add`
                  : 'No lines selected'}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHandwrittenReviewModal(null)}
                  className="px-3.5 py-2 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleConfirmHandwrittenReview}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl cursor-pointer shadow-md"
                >
                  <Check className="w-4 h-4 stroke-[2.5]" />
                  <span>
                    Apply to Quick Order ({handwrittenReviewModal.rows.filter((r) => r.included).length} items)
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Scan Source Picker Modal (Camera vs Gallery) */}
      {showScanPicker && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowScanPicker(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Scan Order Sheet Photo</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Take a clear photo with Camera or pick from Gallery
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowScanPicker(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => void openLiveCamera()}
                className="flex items-center gap-3 w-full px-4 py-3.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm cursor-pointer transition shadow-sm"
              >
                <div className="h-9 w-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                  <Camera className="w-5 h-5" />
                </div>
                <div className="text-left">
                  <div>Open Camera (Take Photo)</div>
                  <div className="text-[11px] font-normal text-blue-100">
                    Click photo of printed Excel or handwritten list
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowScanPicker(false);
                  galleryInputRef.current?.click();
                }}
                className="flex items-center gap-3 w-full px-4 py-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 font-bold text-sm cursor-pointer transition"
              >
                <div className="h-9 w-9 rounded-lg bg-white flex items-center justify-center shrink-0 shadow-sm">
                  <ImageIcon className="w-5 h-5 text-slate-700" />
                </div>
                <div className="text-left">
                  <div>Choose from Gallery</div>
                  <div className="text-[11px] font-normal text-slate-500">
                    Upload an already saved photo from phone/PC
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live In-App Camera Capture Modal */}
      {cameraModalOpen && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col">
          <div className="px-4 py-3 flex items-center justify-between text-white bg-black/80">
            <span className="text-sm font-bold">Take Order Sheet Photo</span>
            <button
              type="button"
              onClick={() => {
                stopLiveCamera();
                setCameraModalOpen(false);
              }}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 relative flex items-center justify-center overflow-hidden bg-black">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="max-h-full max-w-full w-full h-full object-contain"
            />
            {cameraError && (
              <div className="absolute bottom-4 left-4 right-4 bg-red-600 text-white text-xs font-semibold px-3 py-2 rounded-xl text-center">
                {cameraError}
              </div>
            )}
          </div>
          <div className="px-5 py-5 bg-black/90 flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => {
                stopLiveCamera();
                setCameraModalOpen(false);
                cameraInputRef.current?.click();
              }}
              className="px-4 py-2.5 rounded-xl bg-white/15 text-white text-xs font-bold cursor-pointer hover:bg-white/25"
            >
              Use Phone Camera
            </button>
            <button
              type="button"
              onClick={handleCaptureFromLiveCamera}
              className="h-16 w-16 rounded-full bg-white border-4 border-slate-400 hover:scale-105 transition cursor-pointer flex items-center justify-center shadow-lg"
              aria-label="Capture photo"
            >
              <span className="h-12 w-12 rounded-full bg-[#2563EB] flex items-center justify-center text-white">
                <Camera className="w-6 h-6" />
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function parseCsvMatrix(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const clean = csvText.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim().length > 0)) rows.push(row);
  return rows;
}
