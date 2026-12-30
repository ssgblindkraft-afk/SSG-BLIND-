import { GST_SLAB_THRESHOLD_INR } from '../data/catalog';
import type {
  BracketClampType,
  ConfiguredLineItem,
  DriveType,
  MechanismSide,
  MotorType,
  RemoteType,
  SplitParts,
  UnitSystem,
  WoodenSlatSize,
} from '../types';

const DRAFT_ITEMS_PREFIX = 'ssg_draft_po_items_v1:';
const DRAFT_PHOTO_PREFIX = 'ssg_draft_po_photo_v1:';
const DRAFT_META_PREFIX = 'ssg_draft_po_meta_v1:';
const QUICK_ORDER_PREFIX = 'ssg_quick_order_rows_v1:';

export interface StoredPendingOrderPhoto {
  dataUrl: string;
  fileName: string;
}

export interface StoredDraftPoMeta {
  poNumber?: string;
  projectRef?: string;
  requestedDeliveryDate?: string;
  shippingAddress?: string;
  notes?: string;
}

export interface StoredQuickOrderRow {
  id: string;
  shadeQuery: string;
  selectedMatchKey: string | null;
  withPelmet: boolean;
  unitSystem: UnitSystem;
  width: string;
  height: string;
  driveType: DriveType;
  motorType?: MotorType;
  remoteType: RemoteType;
  mechanismSide: MechanismSide;
  woodenSlatSize?: WoodenSlatSize;
  bracketType?: BracketClampType;
  splitParts: SplitParts;
  quantity: number;
  roomTag: string;
}

export interface StoredQuickOrderState {
  defaultUnit: UnitSystem;
  rows: StoredQuickOrderRow[];
}

function safeUidKey(dealerUid?: string | null): string {
  const clean = (dealerUid || '').trim();
  return clean || '';
}

export function loadDraftPoItems(dealerUid?: string | null): ConfiguredLineItem[] {
  const uid = safeUidKey(dealerUid);
  if (!uid || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${DRAFT_ITEMS_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ConfiguredLineItem =>
          Boolean(item && typeof item === 'object' && typeof item.localId === 'string')
      )
      .map((item) => {
        const isCustom =
          item.productId === 'customized-printed-blind' ||
          (item.materialCode || '').toUpperCase() === 'CUSTOMBLIND';
        if (!isCustom || !item.customSpecsText) return item;
        const match = item.customSpecsText.match(
          /pelmet\s*\/\s*without\s*pelmet:\s*yes\s*\(\+\s*₹?\s*(\d+(?:\.\d+)?)\)/i
        );
        if (!match) return item;
        const rawFlatRrp = Number(match[1]);
        if (!Number.isFinite(rawFlatRrp) || rawFlatRrp <= 0) return item;
        const qty = Math.max(1, Math.round(item.quantity || 1));
        const discountPct = typeof item.discountPercent === 'number' ? item.discountPercent : 0;
        const netFlatCharge = Number((rawFlatRrp * (1 - discountPct / 100)).toFixed(2));
        const nextRrp = Math.max(0, Number(((item.rrpUnitPrice || 0) - rawFlatRrp).toFixed(2)));
        const nextUnitNet = Math.max(0, Number(((item.unitWholesalePrice || 0) - netFlatCharge).toFixed(2)));
        const nextLineTotal = Math.max(0, Number((nextUnitNet * qty).toFixed(2)));
        const gstRate: 5 | 18 = nextUnitNet <= GST_SLAB_THRESHOLD_INR ? 5 : 18;
        const nextGstAmount = Number(((nextLineTotal * gstRate) / 100).toFixed(2));
        return {
          ...item,
          rrpUnitPrice: nextRrp,
          unitWholesalePrice: nextUnitNet,
          lineTotal: nextLineTotal,
          blindGstRate: gstRate,
          blindGstAmount: nextGstAmount,
          gstAmount: nextGstAmount,
          lineTotalWithGst: Number((nextLineTotal + nextGstAmount).toFixed(2)),
          customSpecsText: '',
        };
      });
  } catch {
    return [];
  }
}

export function saveDraftPoItems(
  dealerUid: string | null | undefined,
  items: ConfiguredLineItem[]
): void {
  const uid = safeUidKey(dealerUid);
  if (!uid || typeof window === 'undefined') return;
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(`${DRAFT_ITEMS_PREFIX}${uid}`);
    } else {
      window.localStorage.setItem(`${DRAFT_ITEMS_PREFIX}${uid}`, JSON.stringify(items));
    }
  } catch {
    // Ignore localStorage quota or private-browsing errors
  }
}

export function loadDraftPoPhoto(dealerUid?: string | null): StoredPendingOrderPhoto | null {
  const uid = safeUidKey(dealerUid);
  if (!uid || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${DRAFT_PHOTO_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPendingOrderPhoto>;
    if (typeof parsed?.dataUrl === 'string' && typeof parsed?.fileName === 'string') {
      return { dataUrl: parsed.dataUrl, fileName: parsed.fileName };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveDraftPoPhoto(
  dealerUid: string | null | undefined,
  photo: StoredPendingOrderPhoto | null
): void {
  const uid = safeUidKey(dealerUid);
  if (!uid || typeof window === 'undefined') return;
  try {
    if (!photo) {
      window.localStorage.removeItem(`${DRAFT_PHOTO_PREFIX}${uid}`);
    } else {
      window.localStorage.setItem(`${DRAFT_PHOTO_PREFIX}${uid}`, JSON.stringify(photo));
    }
  } catch {
    // Ignore localStorage quota errors (photos can be large)
  }
}

export function loadDraftPoMeta(dealerUid?: string | null): StoredDraftPoMeta | null {
  const uid = safeUidKey(dealerUid);
  if (!uid || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${DRAFT_META_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as StoredDraftPoMeta) : null;
  } catch {
    return null;
  }
}

export function saveDraftPoMeta(
  dealerUid: string | null | undefined,
  meta: StoredDraftPoMeta | null
): void {
  const uid = safeUidKey(dealerUid);
  if (!uid || typeof window === 'undefined') return;
  try {
    if (!meta) {
      window.localStorage.removeItem(`${DRAFT_META_PREFIX}${uid}`);
    } else {
      window.localStorage.setItem(`${DRAFT_META_PREFIX}${uid}`, JSON.stringify(meta));
    }
  } catch {
    // Ignore localStorage errors
  }
}

export function loadQuickOrderState(dealerUid?: string | null): StoredQuickOrderState | null {
  const uid = safeUidKey(dealerUid);
  if (!uid || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${QUICK_ORDER_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredQuickOrderState>;
    if (!parsed || !Array.isArray(parsed.rows) || parsed.rows.length === 0) return null;
    const defaultUnit: UnitSystem = parsed.defaultUnit === 'cm' ? 'cm' : 'in';
    const rows = parsed.rows.filter(
      (r): r is StoredQuickOrderRow =>
        Boolean(r && typeof r === 'object' && typeof r.id === 'string')
    );
    if (rows.length === 0) return null;
    return { defaultUnit, rows };
  } catch {
    return null;
  }
}

export function saveQuickOrderState(
  dealerUid: string | null | undefined,
  state: StoredQuickOrderState | null
): void {
  const uid = safeUidKey(dealerUid);
  if (!uid || typeof window === 'undefined') return;
  try {
    if (!state || state.rows.length === 0) {
      window.localStorage.removeItem(`${QUICK_ORDER_PREFIX}${uid}`);
    } else {
      window.localStorage.setItem(`${QUICK_ORDER_PREFIX}${uid}`, JSON.stringify(state));
    }
  } catch {
    // Ignore localStorage errors
  }
}

export function clearAllDraftPersistence(dealerUid?: string | null): void {
  const uid = safeUidKey(dealerUid);
  if (!uid || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${DRAFT_ITEMS_PREFIX}${uid}`);
    window.localStorage.removeItem(`${DRAFT_PHOTO_PREFIX}${uid}`);
    window.localStorage.removeItem(`${DRAFT_META_PREFIX}${uid}`);
    window.localStorage.removeItem(`${QUICK_ORDER_PREFIX}${uid}`);
  } catch {
    // Ignore localStorage errors
  }
}
