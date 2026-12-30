import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Maximize2, ZoomIn } from 'lucide-react';
import {
  COMPANY_EMAIL,
  COMPANY_LOGO_URL,
  DEFAULT_TRANSPORT_SETTINGS,
  GST_SLAB_THRESHOLD_INR,
  aggregateOrderGst,
  applyTradeDiscount,
  calculateTransportCharge,
  detectDeliveryRegion,
  getPartMechanismSide,
  getRemoteRrpPrice,
  getSplitPartMechanismSides,
  parseMotorTypeFromSpecs,
} from '../data/catalog';
import { getShadeAliasInfo } from '../data/shadeAliases';
import type { DealerAccount, GstSlab, OrderItemRecord, OrderRecord, TransportSettings } from '../types';
import { formatCurrency, formatWholeCurrency } from '../utils/formatters';

export interface EditableBuyerDetails {
  companyName: string;
  address: string;
  gstNo: string;
  contactPerson: string;
  contactNo: string;
  email: string;
}

export function getInitialBuyerDetails(
  order: OrderRecord,
  dealer?: DealerAccount | null
): EditableBuyerDetails {
  const rawEmail = (dealer?.email || order.dealerEmail || '').trim();
  const safeEmail = rawEmail.toLowerCase().endsWith('.example') ? '' : rawEmail;
  return {
    companyName: dealer?.companyName || order.dealerCompany || '',
    address: order.shippingAddress || dealer?.shippingAddress || '',
    gstNo: dealer?.tradeLicenseId || '',
    contactPerson: dealer?.contactName || '',
    contactNo: dealer?.phone || '',
    email: safeEmail,
  };
}

interface ProformaInvoiceSheetProps {
  order: OrderRecord;
  items: OrderItemRecord[];
  dealer?: DealerAccount | null;
  buyerOverride?: EditableBuyerDetails;
  onBuyerChange?: (next: EditableBuyerDetails) => void;
  transportSettings?: TransportSettings;
  dispatchLabel?: string;
  notes?: string;
  discountPercentInput?: number;
  onDiscountPercentInputChange?: (pct: number) => void;
  onApplyDiscount?: (pct: number) => void;
  applyingDiscount?: boolean;
  discountApplyStatus?: 'idle' | 'applying' | 'applied' | 'error';
  discountApplyError?: string;
}

function formatDateDdMmYyyy(isoOrDate?: string): string {
  if (!isoOrDate) return '';
  const dt = new Date(isoOrDate);
  if (Number.isNaN(dt.getTime())) return isoOrDate;
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const yyyy = dt.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

export function isCustomizedBlindItem(
  item: Pick<OrderItemRecord, 'materialCode' | 'productName' | 'materialName'> & { productId?: string }
): boolean {
  const pid = (item.productId || '').toLowerCase();
  const code = (item.materialCode || '').trim().toUpperCase();
  const pName = (item.productName || '').toLowerCase();
  const mName = (item.materialName || '').toLowerCase();
  return (
    pid === 'customized-printed-blind' ||
    code === 'CUSTOMBLIND' ||
    /customized\s+(roller|zebra|blind)/.test(pName) ||
    mName.includes('custom roller & zebra') ||
    mName === 'customized blinds'
  );
}

export function formatPiCustomSpecs(
  item: Pick<OrderItemRecord, 'materialCode' | 'productName' | 'materialName' | 'customSpecsText'> & {
    productId?: string;
  }
): string {
  const raw = (item.customSpecsText || '').trim();
  if (!raw) return '';
  if ((item.materialCode || '').trim().toUpperCase() === 'PHOTO-ORDER') return raw;
  const isCustom = isCustomizedBlindItem(item);
  const filtered = raw
    .split(/\s*·\s*/)
    .map((s) => s.trim())
    .filter((part) => {
      if (!part) return false;
      const lower = part.toLowerCase();
      // Never leak design photo filenames, artwork links, or design details in the PI
      if (
        lower.includes('custom design') ||
        lower.includes('logo photo') ||
        lower.includes('photo upload') ||
        lower.includes('photo attached') ||
        lower.includes('artwork') ||
        lower.includes('design link') ||
        lower.includes('high-res') ||
        lower.includes('google drive') ||
        lower.includes('wetransfer') ||
        lower.includes('cropping') ||
        lower.includes('special instructions') ||
        /https?:\/\//i.test(part)
      ) {
        return false;
      }
      if (!isCustom) return true;
      if (lower.includes('blind style') || lower.includes('blind type')) return false;
      if (lower.includes('pelmet') || lower.includes('helmet')) return false;
      if (lower.includes('control side') || lower.includes('mechanism side')) return false;
      if (lower.includes('mounting type') || lower.includes('mount type')) return false;
      if (lower.includes('base fabric') || lower.includes('fabric type')) return false;
      return true;
    });
  return filtered.join(' · ');
}

export function formatRatePerSqFt(rate: number): string {
  const safe = Number.isFinite(rate) ? rate : 0;
  const rounded = Math.round(safe);
  if (Math.abs(safe - rounded) < 0.005) return String(rounded);
  return safe.toFixed(2);
}

const LEGACY_PELMET_TOGGLE_CHARGE_RE =
  /pelmet\s*\/\s*without\s*pelmet:\s*yes\s*\(\+\s*₹?\s*(\d+(?:\.\d+)?)\)/i;

function normalizeLegacyCustomBlindItem(item: OrderItemRecord): OrderItemRecord {
  if (!isCustomizedBlindItem(item) || !item.customSpecsText) return item;
  const match = item.customSpecsText.match(LEGACY_PELMET_TOGGLE_CHARGE_RE);
  if (!match) return item;
  const rawFlatRrp = Number(match[1]);
  if (!Number.isFinite(rawFlatRrp) || rawFlatRrp <= 0) return item;
  const qty = Math.max(1, Math.round(item.quantity || 1));
  const discountPct = typeof item.discountPercent === 'number' ? item.discountPercent : 0;
  const netFlatCharge = Number((rawFlatRrp * (1 - discountPct / 100)).toFixed(2));
  const nextRrp = Math.max(0, Number(((item.rrpUnitPrice || 0) - rawFlatRrp).toFixed(2)));
  const nextUnitNet = Math.max(0, Number(((item.unitWholesalePrice || 0) - netFlatCharge).toFixed(2)));
  const nextLineTotal = Math.max(0, Number((nextUnitNet * qty).toFixed(2)));
  return {
    ...item,
    rrpUnitPrice: nextRrp,
    unitWholesalePrice: nextUnitNet,
    lineTotal: nextLineTotal,
  };
}

export function formatDescriptionOfGoods(item: OrderItemRecord): string {
  const lower = (item.shadeType || item.productName || '').toLowerCase();
  const pLower = (item.productName || '').toLowerCase();
  let base = item.productName ? item.productName.toUpperCase() : 'WINDOW READY BLINDS';
  if (isCustomizedBlindItem(item)) {
    const isZebra = lower.includes('zebra') || pLower.includes('zebra');
    const hasPelmet = Boolean(item.withPelmet);
    if (isZebra) {
      base = hasPelmet
        ? 'CUSTOMIZED ZEBRA READY BLINDS WITH PELMET'
        : 'CUSTOMIZED ZEBRA READY BLINDS';
    } else {
      base = hasPelmet
        ? 'CUSTOMIZED ROLLER READY BLINDS WITH PELMET'
        : 'CUSTOMIZED ROLLER READY BLINDS';
    }
  } else if (lower.includes('roller') || pLower.includes('roller')) {
    base = item.withPelmet ? 'ROLLER READY BLINDS WITH PELMET' : 'ROLLER READY BLINDS';
  } else if (lower.includes('zebra') || pLower.includes('zebra')) {
    base = item.withPelmet ? 'ZEBRA READY BLINDS WITH PELMET' : 'ZEBRA READY BLINDS';
  } else if (lower.includes('wooden') || pLower.includes('wooden')) {
    base = item.withPelmet ? 'WOODEN READY BLINDS WITH PELMET' : 'WOODEN READY BLINDS';
  } else if (lower.includes('roman') || pLower.includes('roman')) {
    base = item.withPelmet ? 'ROMAN READY BLINDS WITH PELMET' : 'ROMAN READY BLINDS';
  } else if (item.customSpecsText && item.productName) {
    base = item.productName.toUpperCase();
  }
  if (!/\bREADY\s+BLINDS?\b/.test(base) && /\bBLINDS?\b/.test(base)) {
    base = base.replace(/\bBLINDS?\b/, 'READY BLINDS');
  }
  return item.controlSide === 'Motorized' ? `${base} (MOTORIZED)` : base;
}

export function formatChainSetShort(
  item: OrderItemRecord,
  partIndexZeroBased?: number,
  isCombinedMultiPart?: boolean
): string {
  const fallbackSide: 'Left' | 'Right' =
    item.mechanismSide === 'Left' || item.controlSide === 'Left' ? 'Left' : 'Right';
  const prefix = item.controlSide === 'Motorized' ? 'M-' : '';
  if (isCombinedMultiPart && item.splitParts && item.splitParts > 1) {
    return getSplitPartMechanismSides(item.splitParts, fallbackSide)
      .map((s) => `${prefix}${s === 'Left' ? 'L' : 'R'}`)
      .join('/');
  }
  const side =
    partIndexZeroBased !== undefined
      ? getPartMechanismSide(item.splitParts, partIndexZeroBased, fallbackSide)
      : fallbackSide;
  return `${prefix}${side === 'Left' ? 'L' : 'R'}`;
}

export function formatRemoteDescription(remoteType?: string): string {
  if (remoteType === 'single') return 'SSG SINGLE CHANNEL REMOTE';
  if (remoteType === 'dual') return 'SSG DUAL CHANNEL REMOTE';
  if (remoteType === 'multi') return 'SSG MULTI CHANNEL REMOTE';
  return '';
}

export function formatPiShadeNo(rawCode?: string): string {
  const code = (rawCode || '').trim().toUpperCase();
  if (!code || code === 'PHOTO-ORDER' || code === 'STD') return code;
  if (code === 'CUSTOMBLIND') return '';
  if (/^SSG[\s-]*/i.test(code)) {
    const rest = code.replace(/^SSG[\s-]*/i, '').trim();
    return rest ? `SSG ${rest}` : 'SSG';
  }
  return `SSG ${code}`;
}

const PI_COLLECTION_NOISE_RE =
  /^(souvenir\s*(?:2\.0|3\.0|4\.0|roller)|roller\s*basic|zebra\s*ready\s*\(xera\)|jacquard\s*zebra(?:\s*third\s*wave)?|wooden\s*ready|50mm|custom\s*line|curtain\s*tracks?)$/i;
const PI_SERIES_CODE_NOISE_RE =
  /^(?:(?:jacquard|third\s*wave|souvenir(?:\s*\d+(?:\.\d+)?)?)\s+)?(?:ssg[\s-]*)?\d+[a-z0-9–\-/\s()]*$/i;

export function formatPiShadeName(
  item: Pick<OrderItemRecord, 'materialCode' | 'materialName' | 'productName'> & { productId?: string }
): string {
  if (isCustomizedBlindItem(item)) return '';

  const aliasColor = getShadeAliasInfo(item.materialCode || '')?.colorName;
  if (aliasColor) return aliasColor.toUpperCase();

  const rawName = (item.materialName || '').trim();
  if (!rawName) return '';
  if (/custom\s*roller\s*&\s*zebra/i.test(rawName)) return '';

  const parts = rawName
    .split(/\s*[—–]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  const meaningful = parts.filter((part) => {
    if (PI_COLLECTION_NOISE_RE.test(part)) return false;
    if (/series$/i.test(part)) return false;
    if (PI_SERIES_CODE_NOISE_RE.test(part)) return false;
    return true;
  });

  if (meaningful.length === 0) return '';
  return meaningful[meaningful.length - 1].toUpperCase();
}

export interface ProformaExpandedRow {
  key: string;
  kind: 'blind' | 'motor' | 'remote';
  description: string;
  item?: OrderItemRecord;
  pieceIndex: number;
  pieceTotal: number;
  partIndex?: number;
  qty: number;
  unitAmount: number;
  lineAmount: number;
  billableSqFt?: number;
  displayWidthInches?: number;
  isCombinedMultiPart?: boolean;
  ratePerSqFt: number;
  splitLabel?: string;
}

export function expandProformaRows(items: OrderItemRecord[]): ProformaExpandedRow[] {
  const blindRows: ProformaExpandedRow[] = [];
  const motorBuckets = new Map<number, { qty: number; unitRate: number; totalAmount: number }>();
  const remoteBuckets = new Map<
    string,
    { description: string; qty: number; unitRate: number; totalAmount: number }
  >();

  const normalizedItems = items.map(normalizeLegacyCustomBlindItem);
  for (const item of normalizedItems) {
    const qty = Math.max(1, Math.round(item.quantity || 1));
    const parts = item.splitParts && item.splitParts > 1 ? item.splitParts : 1;
    const totalForItem = Number(
      (item.lineTotal || (item.unitWholesalePrice > 0 ? item.unitWholesalePrice * qty : 0)).toFixed(2)
    );
    const motorAndRemoteUnit =
      item.controlSide === 'Motorized'
        ? Math.max(0, Number((item.motorUnitPrice || 0).toFixed(2)))
        : 0;
    const discountPct = typeof item.discountPercent === 'number' ? item.discountPercent : 0;

    const motorTypeForItem = item.motorType || parseMotorTypeFromSpecs(item.customSpecsText);
    const remoteDesc = formatRemoteDescription(item.remoteType);
    const rawRemoteNet =
      item.controlSide === 'Motorized' && remoteDesc
        ? applyTradeDiscount(getRemoteRrpPrice(item.remoteType, motorTypeForItem), discountPct)
        : 0;
    const unitRemoteNet =
      motorAndRemoteUnit > 0 ? Number(Math.min(motorAndRemoteUnit, rawRemoteNet).toFixed(2)) : 0;
    const unitMotorNet = Number(Math.max(0, motorAndRemoteUnit - unitRemoteNet).toFixed(2));

    const motorTotalForItem = Number(Math.min(totalForItem, unitMotorNet * qty).toFixed(2));
    const remainingAfterMotor = Number(Math.max(0, totalForItem - motorTotalForItem).toFixed(2));
    const remoteTotalForItem = Number(Math.min(remainingAfterMotor, unitRemoteNet * qty).toFixed(2));
    const blindTotalForItem = Number(
      Math.max(0, totalForItem - motorTotalForItem - remoteTotalForItem).toFixed(2)
    );

    const baseBlindUnit = Number((blindTotalForItem / qty).toFixed(2));
    const pieceBillableSqFt = Number(
      Math.max(
        12,
        Number.isFinite(item.areaSqFt) && item.areaSqFt > 0
          ? item.areaSqFt
          : (item.widthInches * item.heightInches) / 144
      ).toFixed(2)
    );
    const rawRatePerSqFt = pieceBillableSqFt > 0 ? baseBlindUnit / pieceBillableSqFt : baseBlindUnit;
    const nearestHalfRate = Math.round(rawRatePerSqFt * 2) / 2;
    const ratePerSqFt =
      Math.abs(rawRatePerSqFt - nearestHalfRate) <= 0.03 ? nearestHalfRate : rawRatePerSqFt;
    let runningBlind = 0;

    const canCombineParts = parts > 1 && qty >= parts && qty % parts === 0;
    const windowCount = canCombineParts ? Math.round(qty / parts) : qty;
    const rawWindowWidth =
      canCombineParts && item.windowWidthInches && item.windowWidthInches > item.widthInches
        ? item.windowWidthInches
        : canCombineParts
          ? item.widthInches * parts
          : item.widthInches;
    const displayWidthInches = Number(rawWindowWidth.toFixed(2));
    const combinedBillableSqFt = canCombineParts
      ? Number((pieceBillableSqFt * parts).toFixed(2))
      : pieceBillableSqFt;

    if (canCombineParts) {
      const baseWindowAmount = Number((blindTotalForItem / windowCount).toFixed(2));
      for (let winIdx = 0; winIdx < windowCount; winIdx++) {
        const isLast = winIdx === windowCount - 1;
        const winAmount = isLast
          ? Number((blindTotalForItem - runningBlind).toFixed(2))
          : baseWindowAmount;
        runningBlind = Number((runningBlind + winAmount).toFixed(2));

        blindRows.push({
          key: `${item.id}-w${winIdx + 1}`,
          kind: 'blind',
          description: formatDescriptionOfGoods(item),
          item,
          pieceIndex: winIdx + 1,
          pieceTotal: windowCount,
          qty: 1,
          unitAmount: winAmount,
          lineAmount: winAmount,
          billableSqFt: combinedBillableSqFt,
          displayWidthInches,
          isCombinedMultiPart: true,
          ratePerSqFt,
          splitLabel: `${parts} PART`,
        });
      }
    } else {
      for (let pieceIdx = 0; pieceIdx < qty; pieceIdx++) {
        const isLast = pieceIdx === qty - 1;
        const pieceAmount = isLast
          ? Number((blindTotalForItem - runningBlind).toFixed(2))
          : baseBlindUnit;
        runningBlind = Number((runningBlind + pieceAmount).toFixed(2));
        const partIndex = parts > 1 ? pieceIdx % parts : 0;
        const splitLabel = parts > 1 ? `${parts} PART` : undefined;

        blindRows.push({
          key: `${item.id}-p${pieceIdx + 1}`,
          kind: 'blind',
          description: formatDescriptionOfGoods(item),
          item,
          pieceIndex: pieceIdx + 1,
          pieceTotal: qty,
          partIndex,
          qty: 1,
          unitAmount: pieceAmount,
          lineAmount: pieceAmount,
          billableSqFt: pieceBillableSqFt,
          displayWidthInches: item.widthInches,
          ratePerSqFt,
          splitLabel,
        });
      }
    }

    if (unitMotorNet > 0 && motorTotalForItem > 0) {
      const existing = motorBuckets.get(unitMotorNet);
      if (existing) {
        existing.qty += qty;
        existing.totalAmount = Number((existing.totalAmount + motorTotalForItem).toFixed(2));
      } else {
        motorBuckets.set(unitMotorNet, {
          qty,
          unitRate: unitMotorNet,
          totalAmount: motorTotalForItem,
        });
      }
    }

    if (unitRemoteNet > 0 && remoteTotalForItem > 0 && remoteDesc) {
      const bucketKey = `${item.remoteType}:${unitRemoteNet}`;
      const existing = remoteBuckets.get(bucketKey);
      if (existing) {
        existing.qty += qty;
        existing.totalAmount = Number((existing.totalAmount + remoteTotalForItem).toFixed(2));
      } else {
        remoteBuckets.set(bucketKey, {
          description: remoteDesc,
          qty,
          unitRate: unitRemoteNet,
          totalAmount: remoteTotalForItem,
        });
      }
    }
  }

  const motorRows: ProformaExpandedRow[] = Array.from(motorBuckets.entries()).map(
    ([rate, b], idx) => ({
      key: `tubular-motor-${idx}-${rate}`,
      kind: 'motor',
      description: 'TUBULAR MOTOR',
      pieceIndex: 1,
      pieceTotal: b.qty,
      qty: b.qty,
      unitAmount: b.unitRate,
      lineAmount: b.totalAmount,
      ratePerSqFt: b.unitRate,
    })
  );

  const remoteRows: ProformaExpandedRow[] = Array.from(remoteBuckets.entries()).map(
    ([bucketKey, r], idx) => ({
      key: `ssg-remote-${idx}-${bucketKey}`,
      kind: 'remote',
      description: r.description,
      pieceIndex: 1,
      pieceTotal: r.qty,
      qty: r.qty,
      unitAmount: r.unitRate,
      lineAmount: r.totalAmount,
      ratePerSqFt: r.unitRate,
    })
  );

  return [...blindRows, ...motorRows, ...remoteRows];
}

export function computeProformaBreakdown(
  order: OrderRecord,
  items: OrderItemRecord[],
  buyerAddressOverride?: string,
  transportSettings: TransportSettings = DEFAULT_TRANSPORT_SETTINGS,
  dealerGstSlab?: GstSlab,
  dealerDefaultCourierCharge?: number
) {
  const effectiveSlab = order.gstSlab ?? dealerGstSlab;
  const normalizedItems = items.map((it) => {
    const cleaned = normalizeLegacyCustomBlindItem(it);
    if (
      isCustomizedBlindItem(cleaned) &&
      effectiveSlab !== '5' &&
      effectiveSlab !== '9' &&
      effectiveSlab !== '18'
    ) {
      const motorUnit = Number(cleaned.motorUnitPrice || 0);
      const blindUnit = Math.max(0, Number(cleaned.unitWholesalePrice || 0) - motorUnit);
      const autoRate: 5 | 18 = blindUnit <= GST_SLAB_THRESHOLD_INR ? 5 : 18;
      if (cleaned.blindGstRate !== autoRate) {
        return { ...cleaned, blindGstRate: autoRate };
      }
    }
    return cleaned;
  });
  const totalQty = normalizedItems.reduce((sum, it) => sum + it.quantity, 0) || order.totalUnits || 0;
  const totalSqFt = items.reduce(
    (sum, it) =>
      sum +
      Math.max(
        12,
        Number.isFinite(it.areaSqFt) && it.areaSqFt > 0
          ? it.areaSqFt
          : (it.widthInches * it.heightInches) / 144
      ) *
        it.quantity,
    0
  );
  const hasExplicitAddDiscPct =
    typeof order.additionalDiscountPercent === 'number' &&
    Number.isFinite(order.additionalDiscountPercent) &&
    order.additionalDiscountPercent >= 0;
  const directAddDiscPct =
    hasExplicitAddDiscPct && order.additionalDiscountPercent! > 0
      ? order.additionalDiscountPercent!
      : 0;
  const quotedAddDiscPct =
    !hasExplicitAddDiscPct &&
    order.quoteStatus !== 'rejected' &&
    typeof order.quoteAdditionalDiscountPercent === 'number' &&
    order.quoteAdditionalDiscountPercent > 0
      ? order.quoteAdditionalDiscountPercent
      : 0;
  const addDiscPct = hasExplicitAddDiscPct ? directAddDiscPct : quotedAddDiscPct;
  const addDiscAmt = (() => {
    if (addDiscPct <= 0) return 0;
    const baseSub =
      typeof order.wholesaleTotal === 'number' && order.wholesaleTotal > 0
        ? order.wholesaleTotal
        : items.reduce((s, it) => s + (it.lineTotal || 0), 0);
    const expectedAmt = Number(((baseSub * addDiscPct) / 100).toFixed(2));
    if (
      hasExplicitAddDiscPct &&
      typeof order.additionalDiscountAmount === 'number' &&
      order.additionalDiscountAmount > 0 &&
      Math.abs(order.additionalDiscountAmount - expectedAmt) <= Math.max(1, baseSub * 0.005)
    ) {
      return order.additionalDiscountAmount;
    }
    return expectedAmt;
  })();

  let blind5Taxable = 0;
  let blind9Taxable = 0;
  let blind18Taxable = 0;
  let accessoriesTaxable = 0;
  let gst5Amount = 0;
  let gst9Amount = 0;
  let gst18Amount = 0;
  let additionalDiscountAmount = 0;
  let taxableAfterDiscount = 0;
  let subtotal = 0;
  let grandTotal = 0;

  if (normalizedItems.length > 0) {
    const agg = aggregateOrderGst(normalizedItems, {
      gstSlab: effectiveSlab,
      additionalDiscountPercent: addDiscPct,
      additionalDiscountAmount: addDiscAmt > 0 ? addDiscAmt : undefined,
    });
    const discountScale =
      agg.taxableSubtotal > 0 ? agg.taxableAfterDiscount / agg.taxableSubtotal : 1;
    for (const item of normalizedItems) {
      const motorLineTaxable = Number(((item.motorUnitPrice || 0) * item.quantity).toFixed(2));
      const blindLineTaxable = Number(Math.max(0, item.lineTotal - motorLineTaxable).toFixed(2));
      const rate =
        effectiveSlab === '18'
          ? 18
          : effectiveSlab === '9'
            ? 9
            : effectiveSlab === '5'
              ? 5
              : item.blindGstRate === 18
                ? 18
                : item.blindGstRate === 9
                  ? 9
                  : 5;
      if (rate === 5) blind5Taxable += blindLineTaxable;
      else if (rate === 9) blind9Taxable += blindLineTaxable;
      else blind18Taxable += blindLineTaxable;
      if (motorLineTaxable > 0) accessoriesTaxable += motorLineTaxable;
    }
    blind5Taxable = Number((blind5Taxable * discountScale).toFixed(2));
    blind9Taxable = Number((blind9Taxable * discountScale).toFixed(2));
    blind18Taxable = Number((blind18Taxable * discountScale).toFixed(2));
    accessoriesTaxable = Number((accessoriesTaxable * discountScale).toFixed(2));
    gst5Amount = agg.gst5Amount;
    gst9Amount = agg.gst9Amount;
    gst18Amount = agg.gst18Amount;
    additionalDiscountAmount = agg.additionalDiscountAmount;
    subtotal = Number((order.wholesaleTotal || agg.taxableSubtotal).toFixed(2));
    taxableAfterDiscount = Number(Math.max(0, subtotal - additionalDiscountAmount).toFixed(2));
    grandTotal = Number((taxableAfterDiscount + gst5Amount + gst9Amount + gst18Amount).toFixed(2));
  } else {
    let raw5 = Number((order.gst5Taxable || 0).toFixed(2));
    let raw9 = Number((order.gst9Taxable || 0).toFixed(2));
    let raw18 = Number((order.gst18Taxable || 0).toFixed(2));
    subtotal = Number((order.wholesaleTotal || raw5 + raw9 + raw18).toFixed(2));
    additionalDiscountAmount = Number(
      (addDiscAmt ?? (addDiscPct > 0 ? (subtotal * addDiscPct) / 100 : 0)).toFixed(2)
    );
    taxableAfterDiscount = Number(Math.max(0, subtotal - additionalDiscountAmount).toFixed(2));
    const sumRaw = raw5 + raw9 + raw18;
    const needsScaling =
      subtotal > 0 &&
      sumRaw > 0 &&
      Math.abs(sumRaw - taxableAfterDiscount) > 1 &&
      Math.abs(sumRaw - subtotal) <= Math.max(2, subtotal * 0.02);
    if (needsScaling) {
      const scale = taxableAfterDiscount / sumRaw;
      blind5Taxable = Number((raw5 * scale).toFixed(2));
      blind9Taxable = Number((raw9 * scale).toFixed(2));
      blind18Taxable = Number((raw18 * scale).toFixed(2));
      gst5Amount = Number(((blind5Taxable * 5) / 100).toFixed(2));
      gst9Amount = Number(((blind9Taxable * 9) / 100).toFixed(2));
      gst18Amount = Number(((blind18Taxable * 18) / 100).toFixed(2));
    } else {
      blind5Taxable = raw5;
      blind9Taxable = raw9;
      blind18Taxable = raw18;
      gst5Amount = Number((order.gst5Amount || 0).toFixed(2));
      gst9Amount = Number((order.gst9Amount || 0).toFixed(2));
      gst18Amount = Number((order.gst18Amount || 0).toFixed(2));
    }
    grandTotal = Number((taxableAfterDiscount + gst5Amount + gst9Amount + gst18Amount).toFixed(2));
  }

  const effectiveAddress =
    buyerAddressOverride !== undefined ? buyerAddressOverride : order.shippingAddress || '';
  const deliveryRegion = detectDeliveryRegion(effectiveAddress);
  const isAhmedabad = deliveryRegion === 'ahmedabad';
  const fallbackWeightKg =
    order.totalWeightKg ||
    items.reduce((sum, it) => sum + (it.lineWeightKg || 0), 0) ||
    0;
  const computedRegionalFreight = calculateTransportCharge(
    fallbackWeightKg,
    transportSettings,
    effectiveAddress
  );
  const addressWasEdited =
    buyerAddressOverride !== undefined &&
    buyerAddressOverride.trim().toLowerCase() !== (order.shippingAddress || '').trim().toLowerCase();
  const hasOrderManualCourier =
    typeof order.manualCourierCharge === 'number' &&
    Number.isFinite(order.manualCourierCharge) &&
    order.manualCourierCharge >= 0;
  const hasDealerDefaultCourier =
    typeof dealerDefaultCourierCharge === 'number' &&
    Number.isFinite(dealerDefaultCourierCharge) &&
    dealerDefaultCourierCharge >= 0;
  const hasManualCourierOverride = hasOrderManualCourier || hasDealerDefaultCourier;
  const manualCourierAmount = hasOrderManualCourier
    ? Number(order.manualCourierCharge!.toFixed(2))
    : hasDealerDefaultCourier
      ? Number(dealerDefaultCourierCharge!.toFixed(2))
      : 0;
  const rawFreight = isAhmedabad
    ? 0
    : addressWasEdited
      ? computedRegionalFreight
      : Number(
          (order.transportCharge && order.transportCharge > 0
            ? deliveryRegion === 'outside_gujarat' && computedRegionalFreight > order.transportCharge
              ? computedRegionalFreight
              : order.transportCharge
            : computedRegionalFreight) || 0
        );
  const isLocalFreight = !hasManualCourierOverride && !isAhmedabad && rawFreight > 1000;
  const freightLabel = hasManualCourierOverride
    ? 'Courier Charge'
    : isLocalFreight
      ? 'Local Freight Charge'
      : 'Courier Charge';
  const freightAmount = hasManualCourierOverride
    ? manualCourierAmount
    : isAhmedabad
      ? 0
      : isLocalFreight
        ? 300
        : rawFreight;
  const freightDisplay = hasManualCourierOverride
    ? manualCourierAmount > 0
      ? formatCurrency(manualCourierAmount)
      : '—'
    : isAhmedabad
      ? 'At Actual'
      : freightAmount > 0
        ? formatCurrency(freightAmount)
        : '—';

  const rawGrandTotal = hasManualCourierOverride
    ? Number((grandTotal + manualCourierAmount).toFixed(2))
    : grandTotal;
  const roundedGrandTotal = Math.round(rawGrandTotal);
  const shortAndExcess = Number((roundedGrandTotal - rawGrandTotal).toFixed(2));
  grandTotal = roundedGrandTotal;

  const discountPcts = items
    .map((it) => it.discountPercent || 0)
    .filter((d) => d > 0);
  const is50PctTrade =
    discountPcts.length > 0 && discountPcts.every((d) => Math.abs(d - 50) < 0.01);
  const discountLabel =
    !is50PctTrade && discountPcts.length > 0 ? `${discountPcts[0]}% RRP` : '';

  return {
    totalQty,
    totalSqFt,
    blind5Taxable,
    blind9Taxable,
    blind18Taxable,
    accessoriesTaxable,
    gst5Amount,
    gst9Amount,
    gst18Amount,
    additionalDiscountPercent: addDiscPct,
    additionalDiscountAmount,
    taxableAfterDiscount,
    subtotal,
    rawGrandTotal,
    shortAndExcess,
    grandTotal,
    isAhmedabad,
    freightLabel,
    freightAmount,
    freightDisplay,
    hasManualCourierOverride,
    discountLabel,
    is50PctTrade,
    effectiveSlab,
  };
}

export function ProformaInvoiceSheet({
  order,
  items,
  dealer,
  buyerOverride,
  onBuyerChange,
  transportSettings = DEFAULT_TRANSPORT_SETTINGS,
  dispatchLabel,
  notes,
  discountPercentInput,
  onDiscountPercentInputChange,
  onApplyDiscount,
  applyingDiscount = false,
  discountApplyStatus = 'idle',
  discountApplyError = '',
}: ProformaInvoiceSheetProps) {
  const inlineDiscountValue =
    typeof discountPercentInput === 'number' && Number.isFinite(discountPercentInput)
      ? discountPercentInput
      : order.additionalDiscountPercent ?? 0;
  const [draftDiscountText, setDraftDiscountText] = useState<string>(
    inlineDiscountValue === 0 ? '' : String(inlineDiscountValue)
  );
  useEffect(() => {
    setDraftDiscountText((prev) => {
      const parsedPrev = prev.trim() === '' ? 0 : parseFloat(prev);
      if (Number.isFinite(parsedPrev) && Math.abs(parsedPrev - inlineDiscountValue) < 0.0001) {
        return prev;
      }
      return inlineDiscountValue === 0 ? '' : String(inlineDiscountValue);
    });
  }, [inlineDiscountValue, order.id]);
  const handleInlineDiscountChange = (raw: string) => {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    setDraftDiscountText(cleaned);
    const num = cleaned === '' || cleaned === '.' ? 0 : parseFloat(cleaned);
    const clamped = Number.isFinite(num) ? Math.max(0, Math.min(90, num)) : 0;
    onDiscountPercentInputChange?.(clamped);
  };
  const submitInlineDiscount = () => {
    if (!onApplyDiscount) return;
    const num = draftDiscountText.trim() === '' ? 0 : parseFloat(draftDiscountText);
    const clamped = Number.isFinite(num)
      ? Number(Math.max(0, Math.min(90, num)).toFixed(2))
      : 0;
    setDraftDiscountText(clamped === 0 ? '0' : String(clamped));
    onApplyDiscount(clamped);
  };
  const buyer = buyerOverride ?? getInitialBuyerDetails(order, dealer);
  const {
    totalQty,
    totalSqFt,
    blind5Taxable,
    blind9Taxable,
    blind18Taxable,
    accessoriesTaxable,
    gst5Amount,
    gst9Amount,
    gst18Amount,
    additionalDiscountPercent,
    additionalDiscountAmount,
    subtotal,
    shortAndExcess,
    grandTotal,
    freightLabel,
    freightDisplay,
    discountLabel,
    is50PctTrade,
    effectiveSlab,
  } = computeProformaBreakdown(
    order,
    items,
    buyer.address,
    transportSettings,
    dealer?.gstSlab,
    dealer?.defaultCourierCharge
  );
  const isCash9Only = effectiveSlab === '9';
  const expandedRows = expandProformaRows(items);
  const totalTableQty =
    expandedRows.length > 0 ? expandedRows.reduce((sum, r) => sum + r.qty, 0) : totalQty;
  const updateBuyerField = (field: keyof EditableBuyerDetails, value: string) => {
    if (!onBuyerChange) return;
    onBuyerChange({ ...buyer, [field]: value });
  };

  const effectiveDispatch =
    dispatchLabel ||
    (order.trackingNumber
      ? `${order.dispatchCarrier || 'Freight'} · ${order.trackingNumber}`
      : order.dispatchCarrier || '');
  const effectiveNotes = notes !== undefined ? notes : order.notes;

  const PI_DESIGN_WIDTH = 790;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [zoom100, setZoom100] = useState(false);
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(280, window.innerWidth - 20) : PI_DESIGN_WIDTH
  );
  const [sheetHeight, setSheetHeight] = useState<number>(0);

  useLayoutEffect(() => {
    const containerEl = containerRef.current;
    const sheetEl = sheetRef.current;
    if (!containerEl || !sheetEl) return;

    const measure = () => {
      const w = containerEl.clientWidth;
      if (w > 0) setContainerWidth(w);
      const h = sheetEl.offsetHeight || sheetEl.scrollHeight;
      if (h > 0) setSheetHeight(h);
    };

    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(() => measure());
    ro.observe(containerEl);
    ro.observe(sheetEl);
    return () => ro.disconnect();
  }, [items.length, expandedRows.length, order.id, order.updatedAt, subtotal, grandTotal]);

  const isMobileViewport = containerWidth > 0 && containerWidth < PI_DESIGN_WIDTH - 12;
  const isScaledFit = isMobileViewport && !zoom100;
  const scale = isScaledFit ? Number((containerWidth / PI_DESIGN_WIDTH).toFixed(4)) : 1;

  return (
    <div className="w-full space-y-1.5">
      {isMobileViewport && (
        <div className="flex items-center justify-between gap-2 px-1 no-print">
          <span className="text-[10.5px] font-semibold text-slate-600">
            {zoom100 ? '100% Zoom (Swipe / Pinch)' : 'Full Proforma Fit View'}
          </span>
          <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-300/80 rounded-lg">
            <button
              type="button"
              onClick={() => setZoom100(false)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-bold rounded-md cursor-pointer transition-all ${
                !zoom100
                  ? 'bg-white text-[#1D4ED8] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Maximize2 className="w-3 h-3" />
              <span>Full PI</span>
            </button>
            <button
              type="button"
              onClick={() => setZoom100(true)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-bold rounded-md cursor-pointer transition-all ${
                zoom100
                  ? 'bg-white text-[#1D4ED8] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ZoomIn className="w-3 h-3" />
              <span>Zoom 100%</span>
            </button>
          </div>
        </div>
      )}

      <div
        ref={containerRef}
        className={`proforma-fit-stage w-full ${
          isScaledFit ? 'overflow-hidden' : 'overflow-x-auto'
        }`}
        style={
          isScaledFit && sheetHeight > 0
            ? { height: `${Math.ceil(sheetHeight * scale) + 2}px` }
            : undefined
        }
      >
        <div
          ref={sheetRef}
          className="proforma-sheet bg-white text-black border-[1.5px] border-black text-[11px] font-bold leading-tight select-text"
          style={
            isScaledFit
              ? {
                  width: `${PI_DESIGN_WIDTH}px`,
                  transform: `scale(${scale})`,
                  transformOrigin: 'top left',
                }
              : isMobileViewport && zoom100
                ? { width: `${PI_DESIGN_WIDTH}px` }
                : { width: '100%' }
          }
        >
          {/* Top Seller Header */}
          <div className="grid grid-cols-12 border-b-[1.5px] border-black">
            <div
              className="col-span-2 p-2 flex items-center justify-center border-r border-black bg-white"
              style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
            >
              <img
                src={COMPANY_LOGO_URL}
                alt="SSG Window Blinds Logo"
                loading="eager"
                decoding="sync"
                referrerPolicy="no-referrer"
                className="h-14 w-14 sm:h-16 sm:w-16 rounded bg-white object-contain p-1 block"
                style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
              />
            </div>
            <div className="col-span-10 py-2 px-3 text-center flex flex-col justify-center relative">
              <span className="self-end text-[9px] font-bold uppercase tracking-wider text-black border border-black px-1.5 py-0.5 mb-0.5">
                Partner Gujarat
              </span>
              <h2 className="text-lg sm:text-xl font-bold tracking-wide text-black uppercase leading-tight">
                SSG BLIND KRAFT PVT LTD
              </h2>
              <p className="text-[11px] font-bold text-black mt-0.5 leading-snug">
                73/74 Near Thakor Vas, Koteshwar Gam, Motera, Gandhinagar, Gujarat 380005
              </p>
              <p className="text-[11px] font-bold text-black mt-0.5">
                Mob. :91-9724040908 &nbsp;&nbsp;&nbsp; Email Id : {COMPANY_EMAIL}
              </p>
            </div>
          </div>

          {/* Document Title */}
          <div className="py-1.5 text-center border-b-[1.5px] border-black bg-white">
            <span className="text-sm font-bold underline underline-offset-2 text-black">
              Proforma Invoice
            </span>
          </div>

          {/* Buyer's Details & Seller/PI Metadata (Always Side-by-Side like A4 PDF) */}
          <div className="grid grid-cols-12 border-b-[1.5px] border-black">
            {/* Left 7 columns: Editable Buyer's Details */}
            <div className="col-span-7 border-r border-black">
          <div className="px-2 py-1 font-bold border-b border-black text-xs flex items-center justify-between">
            <span className="flex-1 text-center">Buyer&apos;s Details</span>
            {onBuyerChange && (
              <span className="text-[10px] font-medium text-[#1D4ED8] bg-[#EFF6FF] px-1.5 py-0.5 rounded no-print">
                Editable
              </span>
            )}
          </div>
          <div className="px-2 py-1 font-bold text-xs border-b border-black uppercase">
            {onBuyerChange ? (
              <>
                <input
                  type="text"
                  value={buyer.companyName}
                  onChange={(e) => updateBuyerField('companyName', e.target.value)}
                  placeholder="Buyer Firm / Company Name"
                  className="w-full font-bold text-xs uppercase bg-[#F8FAFC] px-1.5 py-0.5 border border-dashed border-[#94A3B8] rounded focus:outline-none focus:border-[#1D4ED8] focus:bg-white no-print"
                />
                <span className="print-only">{buyer.companyName.toUpperCase() || '—'}</span>
              </>
            ) : (
              buyer.companyName.toUpperCase() || '—'
            )}
          </div>
          <div className="px-2 py-1 font-bold border-b border-black min-h-[24px] uppercase">
            {onBuyerChange ? (
              <>
                <textarea
                  rows={2}
                  value={buyer.address}
                  onChange={(e) => updateBuyerField('address', e.target.value)}
                  placeholder="Buyer Shipping Address"
                  className="w-full font-bold text-[11px] uppercase bg-[#F8FAFC] px-1.5 py-0.5 border border-dashed border-[#94A3B8] rounded focus:outline-none focus:border-[#1D4ED8] focus:bg-white resize-y no-print"
                />
                <span className="print-only whitespace-pre-wrap">{buyer.address.toUpperCase() || '—'}</span>
              </>
            ) : (
              buyer.address.toUpperCase() || '—'
            )}
          </div>
          <div className="grid grid-cols-12 border-b border-black">
            <div className="col-span-4 px-2 py-1 font-bold border-r border-black">GST No.</div>
            <div className="col-span-8 px-2 py-1 font-bold tabular-nums">
              {onBuyerChange ? (
                <>
                  <input
                    type="text"
                    value={buyer.gstNo}
                    onChange={(e) => updateBuyerField('gstNo', e.target.value)}
                    placeholder="24XXXXX0000X1Z5"
                    className="w-full font-bold tabular-nums text-[11px] uppercase bg-[#F8FAFC] px-1.5 py-0.5 border border-dashed border-[#94A3B8] rounded focus:outline-none focus:border-[#1D4ED8] focus:bg-white no-print"
                  />
                  <span className="print-only">{buyer.gstNo.toUpperCase() || '—'}</span>
                </>
              ) : (
                buyer.gstNo.toUpperCase() || '—'
              )}
            </div>
          </div>
          <div className="grid grid-cols-12 border-b border-black">
            <div className="col-span-4 px-2 py-1 font-bold border-r border-black">Contact Person</div>
            <div className="col-span-8 px-2 py-1 font-bold">
              {onBuyerChange ? (
                <>
                  <input
                    type="text"
                    value={buyer.contactPerson}
                    onChange={(e) => updateBuyerField('contactPerson', e.target.value)}
                    placeholder="Contact Person Name"
                    className="w-full font-bold text-[11px] bg-[#F8FAFC] px-1.5 py-0.5 border border-dashed border-[#94A3B8] rounded focus:outline-none focus:border-[#1D4ED8] focus:bg-white no-print"
                  />
                  <span className="print-only">{buyer.contactPerson || '—'}</span>
                </>
              ) : (
                buyer.contactPerson || '—'
              )}
            </div>
          </div>
          <div className="grid grid-cols-12 border-b border-black">
            <div className="col-span-4 px-2 py-1 font-bold border-r border-black">Contact No.</div>
            <div className="col-span-8 px-2 py-1 font-bold tabular-nums">
              {onBuyerChange ? (
                <>
                  <input
                    type="text"
                    value={buyer.contactNo}
                    onChange={(e) => updateBuyerField('contactNo', e.target.value)}
                    placeholder="Mobile / Phone"
                    className="w-full font-bold tabular-nums text-[11px] bg-[#F8FAFC] px-1.5 py-0.5 border border-dashed border-[#94A3B8] rounded focus:outline-none focus:border-[#1D4ED8] focus:bg-white no-print"
                  />
                  <span className="print-only">{buyer.contactNo || '—'}</span>
                </>
              ) : (
                buyer.contactNo || '—'
              )}
            </div>
          </div>
          <div className="grid grid-cols-12">
            <div className="col-span-4 px-2 py-1 font-bold border-r border-black">Email Id :-</div>
            <div className="col-span-8 px-2 py-1 font-bold break-all">
              {onBuyerChange ? (
                <>
                  <input
                    type="email"
                    value={buyer.email}
                    onChange={(e) => updateBuyerField('email', e.target.value)}
                    placeholder="buyer@company.com"
                    className="w-full font-bold text-[11px] bg-[#F8FAFC] px-1.5 py-0.5 border border-dashed border-[#94A3B8] rounded focus:outline-none focus:border-[#1D4ED8] focus:bg-white no-print"
                  />
                  <span className="print-only">{buyer.email || '—'}</span>
                </>
              ) : (
                buyer.email || '—'
              )}
            </div>
          </div>
        </div>

        {/* Right 5 columns: Invoice Meta */}
        <div className="col-span-5">
          <div className="grid grid-cols-12 border-b border-black">
            <div className="col-span-5 px-2 py-1 font-bold border-r border-black">GST No. :</div>
            <div className="col-span-7 px-2 py-1 font-bold tabular-nums">24ABOCS2966D1Z5</div>
          </div>
          <div className="grid grid-cols-12 border-b border-black">
            <div className="col-span-5 px-2 py-1 font-bold border-r border-black">Date :</div>
            <div className="col-span-7 px-2 py-1 font-bold tabular-nums">
              {formatDateDdMmYyyy(order.createdAt)}
            </div>
          </div>
          <div className="grid grid-cols-12 border-b border-black">
            <div className="col-span-5 px-2 py-1 font-bold border-r border-black">P.I No. :</div>
            <div className="col-span-7 px-2 py-1 font-bold tabular-nums">{order.orderNumber}</div>
          </div>
          <div className="grid grid-cols-12 border-b border-black">
            <div className="col-span-5 px-2 py-1 font-bold border-r border-black">PO / Ref :</div>
            <div className="col-span-7 px-2 py-1 font-bold tabular-nums break-words">
              {order.poNumber}
              {order.projectRef ? ` · ${order.projectRef}` : ''}
            </div>
          </div>
          <div className="grid grid-cols-12 border-b border-black">
            <div className="col-span-5 px-2 py-1 font-bold border-r border-black">Dispatch via :</div>
            <div className="col-span-7 px-2 py-1 font-bold break-words">{effectiveDispatch || '—'}</div>
          </div>
          <div className="grid grid-cols-12 border-b border-black">
            <div className="col-span-5 px-2 py-1 font-bold border-r border-black">Dispatch From:</div>
            <div className="col-span-7 px-2 py-1 font-bold">Koteshwar Gam, Motera, Gandhinagar</div>
          </div>
          <div className="grid grid-cols-12">
            <div className="col-span-5 px-2 py-1 font-bold border-r border-black">
              Order confirm date
            </div>
            <div className="col-span-7 px-2 py-1 font-bold tabular-nums">
              {formatDateDdMmYyyy(order.estimatedDispatchDate || order.requestedDeliveryDate || order.createdAt)}
            </div>
          </div>
        </div>
      </div>

      {/* Formal 12-Column Items Table */}
      <div className="w-full proforma-table-wrap border-b-[1.5px] border-black">
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr className="border-b border-black font-bold text-center bg-white">
              <th rowSpan={2} className="border-r border-black px-1 py-1 w-7">
                S. No.
              </th>
              <th rowSpan={2} className="border-r border-black px-1.5 py-1 min-w-[160px]">
                Description of Goods
              </th>
              <th rowSpan={2} className="border-r border-black px-1 py-1 w-16">
                Shade Name
              </th>
              <th rowSpan={2} className="border-r border-black px-1 py-1 w-14">
                Shade No
              </th>
              <th rowSpan={2} className="border-r border-black px-1 py-1 w-14">
                LOCATION
              </th>
              <th rowSpan={2} className="border-r border-black px-1 py-1 w-9">
                Chain Set
              </th>
              <th rowSpan={2} className="border-r border-black px-1 py-1 w-8">
                Qty
              </th>
              <th colSpan={3} className="border-r border-black border-b border-black px-1 py-0.5">
                Size
              </th>
              <th rowSpan={2} className="border-r border-black px-1 py-1 w-14">
                Price per SQ.Ft.
              </th>
              <th rowSpan={2} className="px-1.5 py-1 w-[72px]">
                Amount
              </th>
            </tr>
            <tr className="border-b border-black font-bold text-center bg-white">
              <th className="border-r border-black px-1 py-1 w-11">Width (Inch)</th>
              <th className="border-r border-black px-1 py-1 w-11">Length (Inch)</th>
              <th className="border-r border-black px-1 py-1 w-11">SQ.FT</th>
            </tr>
          </thead>
          <tbody>
            {expandedRows.map((row, idx) => {
              const { key, kind, description, item, qty, lineAmount, ratePerSqFt, splitLabel } = row;
              if (kind !== 'blind' || !item) {
                return (
                  <tr key={key} className="border-b border-black text-center font-bold print-order-item">
                    <td className="border-r border-black px-1 py-1 font-bold tabular-nums">{idx + 1}</td>
                    <td className="border-r border-black px-1.5 py-1 font-bold uppercase text-left break-words">
                      {description}
                    </td>
                    <td className="border-r border-black px-1 py-1" />
                    <td className="border-r border-black px-1 py-1" />
                    <td className="border-r border-black px-1 py-1" />
                    <td className="border-r border-black px-1 py-1" />
                    <td className="border-r border-black px-1 py-1 font-bold tabular-nums">
                      {qty}
                    </td>
                    <td className="border-r border-black px-1 py-1" />
                    <td className="border-r border-black px-1 py-1" />
                    <td className="border-r border-black px-1 py-1" />
                    <td className="border-r border-black px-1 py-1 font-bold tabular-nums text-right">
                      {formatRatePerSqFt(ratePerSqFt)}
                    </td>
                    <td className="px-1.5 py-1 font-bold tabular-nums text-right whitespace-nowrap">
                      {formatCurrency(lineAmount)}
                    </td>
                  </tr>
                );
              }
              const filteredSpecs = formatPiCustomSpecs(item);
              const shadeName = formatPiShadeName(item);
              return (
                <tr key={key} className="border-b border-black text-center font-bold print-order-item">
                  <td className="border-r border-black px-1 py-1 font-bold tabular-nums">{idx + 1}</td>
                  <td className="border-r border-black px-1.5 py-1 font-bold uppercase text-left break-words">
                    <div>{description}</div>
                    {filteredSpecs && (
                      <div className="text-[9px] font-bold text-black normal-case mt-0.5 leading-snug">
                        {filteredSpecs}
                      </div>
                    )}
                  </td>
                  <td className="border-r border-black px-1 py-1 font-bold uppercase break-words">
                    {shadeName && <div>{shadeName}</div>}
                    {splitLabel && (
                      <div
                        className={`font-bold text-black whitespace-nowrap ${
                          shadeName ? 'text-[9px] mt-0.5' : ''
                        }`}
                      >
                        {splitLabel}
                      </div>
                    )}
                  </td>
                  <td className="border-r border-black px-1 py-1 font-bold tabular-nums break-words">
                    {isCustomizedBlindItem(item) ? '' : formatPiShadeNo(item.materialCode)}
                  </td>
                  <td className="border-r border-black px-1 py-1 font-bold uppercase break-words">{item.roomTag}</td>
                  <td className="border-r border-black px-1 py-1 font-bold whitespace-nowrap">
                    {formatChainSetShort(item, row.partIndex, row.isCombinedMultiPart)}
                  </td>
                  <td className="border-r border-black px-1 py-1 font-bold tabular-nums">
                    {qty}
                  </td>
                  <td className="border-r border-black px-1 py-1 font-bold tabular-nums">
                    {(row.displayWidthInches ?? item.widthInches).toFixed(2)}
                  </td>
                  <td className="border-r border-black px-1 py-1 font-bold tabular-nums">
                    {item.heightInches.toFixed(2)}
                  </td>
                  <td className="border-r border-black px-1 py-1 font-bold tabular-nums">
                    {(row.billableSqFt ?? Math.max(12, item.areaSqFt || 0)).toFixed(2)}
                  </td>
                  <td className="border-r border-black px-1 py-1 font-bold tabular-nums text-right">
                    {formatRatePerSqFt(ratePerSqFt)}
                  </td>
                  <td className="px-1.5 py-1 font-bold tabular-nums text-right whitespace-nowrap">
                    {formatCurrency(lineAmount)}
                  </td>
                </tr>
              );
            })}
            {/* Totals Row */}
            <tr className="font-bold bg-white">
              <td className="border-r border-black px-1 py-1.5" colSpan={6} />
              <td className="border-r border-black px-1 py-1.5 text-center font-bold tabular-nums">
                {totalTableQty}
              </td>
              <td className="border-r border-black px-1 py-1.5" colSpan={2} />
              <td className="border-r border-black px-1 py-1.5 text-center font-bold tabular-nums">
                {totalSqFt.toFixed(2)}
              </td>
              <td className="border-r border-black px-1.5 py-1.5" />
              <td className="px-1.5 py-1.5" />
            </tr>
          </tbody>
        </table>
      </div>

      {/* Bank Details (Left) & Charges/GST Summary (Right) */}
      <div className="grid grid-cols-12 border-b-[1.5px] border-black print-order-summary">
        {/* Left 7 columns */}
        <div className="col-span-7 border-r border-black flex flex-col justify-between">
          <div>
            <div className="px-2 py-1.5 font-bold border-b border-black">
              Payment should be payable to :-
            </div>
            <div className="p-2 space-y-1">
              <div className="grid grid-cols-12">
                <div className="col-span-4 font-bold">A/c Name</div>
                <div className="col-span-8 font-bold">SSG BLIND KRAFT PVT LTD</div>
              </div>
              <div className="grid grid-cols-12">
                <div className="col-span-4 font-bold">A/c No.</div>
                <div className="col-span-8 font-bold tabular-nums">062505500918</div>
              </div>
              <div className="grid grid-cols-12">
                <div className="col-span-4 font-bold">IFSC Code</div>
                <div className="col-span-8 font-bold tabular-nums">ICIC0000625</div>
              </div>
              <div className="grid grid-cols-12">
                <div className="col-span-4 font-bold">Branch</div>
                <div className="col-span-8 font-bold">NEW C. G. ROAD BRANCH</div>
              </div>
              <div className="grid grid-cols-12">
                <div className="col-span-4 font-bold">Bank Name</div>
                <div className="col-span-8 font-bold">ICICI BANK</div>
              </div>
            </div>
          </div>
          <div className="px-2 py-1.5 border-t border-black flex items-center justify-between gap-2">
            <span className="font-bold">Order Notes:</span>
            <span className="font-bold">
              {effectiveNotes || '—'}
            </span>
          </div>
        </div>

        {/* Right 5 columns */}
        <div className="col-span-5 text-[10.5px]">
          <div className="grid grid-cols-12 border-b border-black">
            <div className="col-span-8 px-2 py-1 font-bold text-right border-r border-black">
              Total
            </div>
            <div className="col-span-4 px-2 py-1 font-bold tabular-nums text-right tabular-nums">
              {formatCurrency(subtotal)}
            </div>
          </div>
          <div className="grid grid-cols-12 border-b border-black">
            <div className="col-span-8 px-2 py-1 font-bold border-r border-black">
              PELMET CHARGE-@ 60 RRP/sq.ft
            </div>
            <div className="col-span-4 px-2 py-1 font-bold tabular-nums text-right">
              {items.some((i) => i.withPelmet) ? 'Incl.' : '—'}
            </div>
          </div>
          {is50PctTrade ? (
            <div
              className={`grid grid-cols-12 border-b border-black ${
                additionalDiscountAmount > 0 ? 'bg-[#F0FDF4]' : ''
              }`}
            >
              <div
                className={`col-span-8 px-2 py-1 font-bold border-r border-black flex flex-wrap items-center justify-between gap-1 ${
                  additionalDiscountAmount > 0 ? 'text-[#15803D]' : ''
                }`}
              >
                <span>
                  {additionalDiscountAmount > 0 && additionalDiscountPercent > 0
                    ? `DISCOUNT (${additionalDiscountPercent}%)`
                    : 'DISCOUNT'}
                </span>
                {onApplyDiscount && (
                  <span className="inline-flex flex-col items-end gap-0.5 no-print">
                    <span className="inline-flex items-center gap-1">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={draftDiscountText}
                        placeholder="0"
                        onChange={(e) => handleInlineDiscountChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            submitInlineDiscount();
                          }
                        }}
                        className="w-14 px-1 py-0.5 text-[10px] font-bold text-[#0F172A] bg-white border border-[#93C5FD] rounded text-center tabular-nums"
                        aria-label="Discount percent"
                      />
                      <span className="text-[10px] text-[#334155]">%</span>
                      <button
                        type="button"
                        disabled={applyingDiscount}
                        onClick={submitInlineDiscount}
                        className="px-1.5 py-0.5 text-[9.5px] font-bold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 rounded cursor-pointer leading-tight"
                      >
                        {applyingDiscount ? '...' : 'Apply'}
                      </button>
                      {discountApplyStatus === 'applied' && (
                        <span className="text-[9.5px] font-bold text-[#15803D]">✓ Applied</span>
                      )}
                    </span>
                    {discountApplyStatus === 'error' && discountApplyError && (
                      <span className="text-[9px] font-bold text-[#B91C1C] leading-tight text-right max-w-[200px]">
                        {discountApplyError}
                      </span>
                    )}
                  </span>
                )}
              </div>
              <div
                className={`col-span-4 px-2 py-1 font-bold tabular-nums text-right tabular-nums ${
                  additionalDiscountAmount > 0 ? 'text-[#15803D]' : ''
                }`}
              >
                {additionalDiscountAmount > 0 ? `-${formatCurrency(additionalDiscountAmount)}` : '—'}
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-8 px-2 py-1 font-bold border-r border-black">
                  SAMPLE / TRADE DISCOUNT
                </div>
                <div className="col-span-4 px-2 py-1 font-bold tabular-nums text-right">
                  {discountLabel || '—'}
                </div>
              </div>
              {(additionalDiscountAmount > 0 || Boolean(onApplyDiscount)) && (
                <div
                  className={`grid grid-cols-12 border-b border-black ${
                    additionalDiscountAmount > 0 ? 'bg-[#F0FDF4]' : ''
                  }`}
                >
                  <div
                    className={`col-span-8 px-2 py-1 font-bold border-r border-black flex flex-wrap items-center justify-between gap-1 ${
                      additionalDiscountAmount > 0 ? 'text-[#15803D]' : ''
                    }`}
                  >
                    <span>
                      {additionalDiscountAmount > 0
                        ? `ADDITIONAL QUOTATION DISCOUNT (${additionalDiscountPercent}%)`
                        : 'ADDITIONAL DISCOUNT'}
                    </span>
                    {onApplyDiscount && (
                      <span className="inline-flex flex-col items-end gap-0.5 no-print">
                        <span className="inline-flex items-center gap-1">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={draftDiscountText}
                            placeholder="0"
                            onChange={(e) => handleInlineDiscountChange(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                submitInlineDiscount();
                              }
                            }}
                            className="w-14 px-1 py-0.5 text-[10px] font-bold text-[#0F172A] bg-white border border-[#93C5FD] rounded text-center tabular-nums"
                            aria-label="Additional discount percent"
                          />
                          <span className="text-[10px] text-[#334155]">%</span>
                          <button
                            type="button"
                            disabled={applyingDiscount}
                            onClick={submitInlineDiscount}
                            className="px-1.5 py-0.5 text-[9.5px] font-bold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 rounded cursor-pointer leading-tight"
                          >
                            {applyingDiscount ? '...' : 'Apply'}
                          </button>
                          {discountApplyStatus === 'applied' && (
                            <span className="text-[9.5px] font-bold text-[#15803D]">✓ Applied</span>
                          )}
                        </span>
                        {discountApplyStatus === 'error' && discountApplyError && (
                          <span className="text-[9px] font-bold text-[#B91C1C] leading-tight text-right max-w-[200px]">
                            {discountApplyError}
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                  <div
                    className={`col-span-4 px-2 py-1 font-bold tabular-nums text-right tabular-nums ${
                      additionalDiscountAmount > 0 ? 'text-[#15803D]' : ''
                    }`}
                  >
                    {additionalDiscountAmount > 0 ? `-${formatCurrency(additionalDiscountAmount)}` : '—'}
                  </div>
                </div>
              )}
            </>
          )}
          <div className="grid grid-cols-12 border-b border-black">
            <div className="col-span-8 px-2 py-1 font-bold border-r border-black">
              Measurements/ inst charge
            </div>
            <div className="col-span-4 px-2 py-1 font-bold tabular-nums text-right">—</div>
          </div>
          <div className="grid grid-cols-12 border-b border-black">
            <div className="col-span-8 px-2 py-1 font-bold border-r border-black">
              {freightLabel}
            </div>
            <div className="col-span-4 px-2 py-1 font-bold tabular-nums text-right tabular-nums">
              {freightDisplay}
            </div>
          </div>
          {!isCash9Only && (
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-8 px-2 py-1 font-bold border-r border-black">
                Assessable Value (Blind) 5%
              </div>
              <div className="col-span-4 px-2 py-1 font-bold tabular-nums text-right tabular-nums">
                {blind5Taxable > 0 ? formatCurrency(blind5Taxable) : '—'}
              </div>
            </div>
          )}
          {(isCash9Only || blind9Taxable > 0) && (
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-8 px-2 py-1 font-bold border-r border-black">
                Assessable Value (Cash Billing) 9%
              </div>
              <div className="col-span-4 px-2 py-1 font-bold tabular-nums text-right tabular-nums">
                {blind9Taxable > 0 ? formatCurrency(blind9Taxable) : '—'}
              </div>
            </div>
          )}
          {!isCash9Only && (
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-8 px-2 py-1 font-bold border-r border-black">
                Assessable Value (Blind) 18%
              </div>
              <div className="col-span-4 px-2 py-1 font-bold tabular-nums text-right tabular-nums">
                {blind18Taxable > 0 ? formatCurrency(blind18Taxable) : '—'}
              </div>
            </div>
          )}
          {(!isCash9Only || accessoriesTaxable > 0) && (
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-8 px-2 py-1 font-bold border-r border-black">
                Assessable Value Accessories
              </div>
              <div className="col-span-4 px-2 py-1 font-bold tabular-nums text-right tabular-nums">
                {accessoriesTaxable > 0 ? formatCurrency(accessoriesTaxable) : '—'}
              </div>
            </div>
          )}
          {!isCash9Only && (
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 px-2 py-1 font-bold border-r border-black">GST</div>
              <div className="col-span-2 px-1 py-1 text-center border-r border-black">(+) @</div>
              <div className="col-span-2 px-1 py-1 font-bold tabular-nums text-center border-r border-black">
                5%
              </div>
              <div className="col-span-4 px-2 py-1 font-bold tabular-nums text-right tabular-nums">
                {gst5Amount > 0 ? formatCurrency(gst5Amount) : '—'}
              </div>
            </div>
          )}
          {(isCash9Only || gst9Amount > 0) && (
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 px-2 py-1 font-bold border-r border-black">GST</div>
              <div className="col-span-2 px-1 py-1 text-center border-r border-black">(+) @</div>
              <div className="col-span-2 px-1 py-1 font-bold tabular-nums text-center border-r border-black">
                9%
              </div>
              <div className="col-span-4 px-2 py-1 font-bold tabular-nums text-right tabular-nums">
                {gst9Amount > 0 ? formatCurrency(gst9Amount) : '—'}
              </div>
            </div>
          )}
          {!isCash9Only && (
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 px-2 py-1 font-bold border-r border-black">GST</div>
              <div className="col-span-2 px-1 py-1 text-center border-r border-black">(+) @</div>
              <div className="col-span-2 px-1 py-1 font-bold tabular-nums text-center border-r border-black">
                18%
              </div>
              <div className="col-span-4 px-2 py-1 font-bold tabular-nums text-right tabular-nums">
                {gst18Amount > 0 ? formatCurrency(gst18Amount) : '—'}
              </div>
            </div>
          )}
          <div className="grid grid-cols-12 border-b border-black">
            <div className="col-span-8 px-2 py-1 font-bold border-r border-black">
              Short &amp; Excess
            </div>
            <div className="col-span-4 px-2 py-1 font-bold tabular-nums text-right tabular-nums">
              {shortAndExcess > 0
                ? `+${formatCurrency(shortAndExcess)}`
                : shortAndExcess < 0
                  ? `-${formatCurrency(Math.abs(shortAndExcess))}`
                  : '—'}
            </div>
          </div>
          <div className="grid grid-cols-12 bg-white">
            <div className="col-span-8 px-2 py-1.5 font-bold text-xs border-r border-black">
              Total Payment to be Paid
            </div>
            <div className="col-span-4 px-2 py-1.5 font-bold tabular-nums text-xs text-right tabular-nums">
              {formatWholeCurrency(grandTotal)}
            </div>
          </div>
        </div>
      </div>

      {/* Terms & Conditions */}
      <div className="border-b-[1.5px] border-black text-[10px]">
        <div className="px-2 py-1 font-bold border-b border-black">Terms &amp; Conditions</div>
        <div className="grid grid-cols-12 border-b border-black">
          <div className="col-span-1 px-2 py-1 font-bold text-center border-r border-black">1</div>
          <div className="col-span-11 px-2 py-1 font-bold">
            The above mentioned price is ex-warehouse Koteshwar Gam, Motera, Gandhinagar
          </div>
        </div>
        <div className="grid grid-cols-12 border-b border-black">
          <div className="col-span-1 px-2 py-1 font-bold text-center border-r border-black">2</div>
          <div className="col-span-11 px-2 py-1 font-bold">
            In case of any discrepancies, please inform us within (07) days upon receiving the
            material. Material will not be taken back in any condition if it crosses seven (07) days.
          </div>
        </div>
        <div className="grid grid-cols-12 border-b border-black">
          <div className="col-span-1 px-2 py-1 font-bold text-center border-r border-black">3</div>
          <div className="col-span-11 px-2 py-1 font-bold">Freight will be charged extra</div>
        </div>
        <div className="grid grid-cols-12">
          <div className="col-span-1 px-2 py-1 font-bold text-center border-r border-black">4</div>
          <div className="col-span-11 px-2 py-1 font-bold space-y-0.5">
            <div>GST will be charged extra :-</div>
            {isCash9Only ? (
              <div>a) @9% Cash Billing GST applicable on this order.</div>
            ) : (
              <>
                <div>a) @5% on Wooden blinds and Roller/Roman/Zebra blinds up to ₹2,380.</div>
                <div>
                  b) @18% on Roller/Roman/Zebra blinds (₹2,381 to ₹50,000) and all motorized components.
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Plant Assembly Strip */}
      <div>
        <div className="bg-[#CBD5E1] text-black text-center font-bold py-1 border-b border-black tracking-wide">
          IN ASSEMBLY
        </div>
        <div className="grid grid-cols-12 border-b border-black font-bold">
          <div className="col-span-4 px-2 py-1.5 border-r border-black">DATE :</div>
          <div className="col-span-4 px-2 py-1.5 border-r border-black">TIME :</div>
          <div className="col-span-4 px-2 py-1.5">CHECKED BY :</div>
        </div>
        <div className="grid grid-cols-12 border-b border-black font-bold text-[10px]">
          <div className="col-span-4 px-2 py-2 border-r border-black">1. ASSEMBLY DEPARTMENT</div>
          <div className="col-span-4 px-2 py-2 border-r border-black">2. SALES DEPARTMENT</div>
          <div className="col-span-4 px-2 py-2">3. ACCOUNT DEPARTMENT</div>
        </div>
        <div className="px-2 py-1 text-right font-bold tabular-nums text-sm text-[#DC2626]">
          {order.orderNumber}
        </div>
      </div>
        </div>
      </div>
    </div>
  );
}
