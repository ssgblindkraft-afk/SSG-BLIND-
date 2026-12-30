import { useMemo, useState } from 'react';
import { Check, Pencil, Search, Trash2, X } from 'lucide-react';
import {
  SHADE_CATALOG,
  applyTradeDiscount,
  calculateLineGst,
  calculateUnitPriceBreakdown,
  convertToInches,
  getMinChargeableSqFt,
  parseMotorTypeFromSpecs,
  resolveMotorDpFromItem,
} from '../data/catalog';
import { reviseSubmittedOrder } from '../services/firestoreData';
import type {
  ControlSide,
  DealerAccount,
  GstSlab,
  MechanismSide,
  OrderItemRecord,
  OrderRecord,
  TransportSettings,
  UnitSystem,
} from '../types';
import { formatCurrency, formatWholeCurrency } from '../utils/formatters';
import { resolveShadeQuery, type ShadeMatch } from '../utils/shadeResolver';
import { isCustomizedBlindItem } from './ProformaInvoiceSheet';

interface EditSubmittedOrderModalProps {
  order: OrderRecord;
  items: OrderItemRecord[];
  dealer: DealerAccount;
  transportSettings: TransportSettings;
  token?: string | null;
  onClose: () => void;
  onRevised: (updatedOrder: OrderRecord, updatedItems: OrderItemRecord[]) => void;
}

function recalcOrderItem(
  item: OrderItemRecord,
  dealerDiscount: number,
  effectiveGstSlab?: GstSlab
): OrderItemRecord {
  const unitSystem: UnitSystem = item.unitSystem === 'cm' ? 'cm' : 'in';
  const rawW = Math.max(0.1, Number(item.width) || 0.1);
  const rawH = Math.max(0, Number(item.height) || 0);
  const widthInches = Number(Math.min(400, Math.max(6, convertToInches(rawW, unitSystem))).toFixed(2));
  const heightInches = Number(Math.min(400, Math.max(0, convertToInches(rawH, unitSystem))).toFixed(2));
  const qty = Math.max(Math.max(1, item.calculatedMoq || 1), Math.floor(Number(item.quantity) || 1));
  const discountPct =
    typeof item.discountPercent === 'number' ? item.discountPercent : dealerDiscount;

  // Handle Customized Roller / Zebra Blinds with exact canonical rates (no 0.50 bugs)
  if (isCustomizedBlindItem(item)) {
    const isZebra =
      (item.productName || '').toLowerCase().includes('zebra') ||
      (item.materialName || '').toLowerCase().includes('zebra') ||
      (item.shadeType || '').toLowerCase().includes('zebra');
    const areaSqFt = Number(Math.max(12, (widthInches * heightInches) / 144).toFixed(2));
    const baseRate = isZebra ? 480 : 230;
    const effectiveWithPelmet = isZebra ? true : Boolean(item.withPelmet);
    const pelmetRate = !isZebra && effectiveWithPelmet ? 50 : 0;
    const effectiveRate = baseRate + pelmetRate;
    const rrpUnitPrice = Number((areaSqFt * effectiveRate).toFixed(2));
    const unitWholesalePrice = applyTradeDiscount(rrpUnitPrice, discountPct);
    const productName = isZebra
      ? 'Customized Zebra Blind'
      : effectiveWithPelmet
        ? 'Customized Roller Blind With Pelmet'
        : 'Customized Roller Blind';
    const shadeType = isZebra ? 'Zebra Blinds' : effectiveWithPelmet ? 'Roller Ready (With Pelmet)' : 'Roller Ready (Without Pelmet)';
    const customMotorDp = item.controlSide === 'Motorized' ? resolveMotorDpFromItem(item) : 0;
    const gst = calculateLineGst({
      shadeType,
      controlSide: item.controlSide,
      unitWholesalePrice,
      motorRrpPrice: customMotorDp,
      motorDpPrice: customMotorDp,
      discountPercent: discountPct,
      quantity: qty,
      remoteType: item.controlSide === 'Motorized' ? item.remoteType : 'none',
      gstSlab: effectiveGstSlab && effectiveGstSlab !== 'auto' ? effectiveGstSlab : 'auto',
    });
    return {
      ...item,
      width: rawW,
      height: rawH,
      widthInches,
      heightInches,
      areaSqFt,
      quantity: qty,
      productName,
      shadeType,
      withPelmet: effectiveWithPelmet,
      pelmetType: isZebra ? 'Standard Pelmet Included' : effectiveWithPelmet ? 'With Pelmet' : 'Without Pelmet',
      rrpUnitPrice,
      discountPercent: discountPct,
      unitWholesalePrice,
      lineTotal: Number((unitWholesalePrice * qty).toFixed(2)),
      blindGstRate: gst.blindGstRate,
      blindGstAmount: gst.blindGstAmount,
      motorUnitPrice: gst.motorUnitPrice,
      motorGstAmount: gst.motorGstAmount,
      gstAmount: gst.gstAmount,
      lineTotalWithGst: gst.lineTotalWithGst,
    };
  }

  // Standard catalog products (Roller, Zebra, Wooden, Roman)
  let product = SHADE_CATALOG.find((p) => p.id === item.productId);
  if (product && (product.id === 'roller-ready-with-pelmet' || product.id === 'roller-ready-without-pelmet')) {
    const targetId = item.withPelmet ? 'roller-ready-with-pelmet' : 'roller-ready-without-pelmet';
    product = SHADE_CATALOG.find((p) => p.id === targetId) || product;
  }
  const material = product?.materials.find((m) =>
    m.shadeCodes.some((c) => c.toUpperCase() === (item.materialCode || '').toUpperCase())
  ) || product?.materials.find((m) => m.name === item.materialName);

  if (product && material) {
    const minSqFt = getMinChargeableSqFt(product);
    const rawSqFt = Number(Math.max(0, (widthInches * heightInches) / 144).toFixed(2));
    const areaSqFt = Math.max(minSqFt, rawSqFt);
    const motorTypeForItem = item.motorType || parseMotorTypeFromSpecs(item.customSpecsText);
    const priceBreakdown = calculateUnitPriceBreakdown(
      product,
      material,
      widthInches,
      heightInches,
      item.withPelmet,
      item.controlSide,
      item.remoteType,
      motorTypeForItem,
      discountPct
    );
    const rrpUnitPrice = priceBreakdown.rrpUnitPrice;
    const unitWholesalePrice = priceBreakdown.unitWholesalePrice;
    const pelmetType = item.withPelmet
      ? product.pelmetName && !/without/i.test(product.pelmetName)
        ? product.pelmetName
        : 'Standard Pelmet'
      : 'Without Pelmet';
    return {
      ...item,
      productId: product.id,
      productName: product.name,
      shadeType: product.category,
      width: rawW,
      height: rawH,
      widthInches,
      heightInches,
      areaSqFt,
      quantity: qty,
      pelmetType,
      rrpUnitPrice,
      discountPercent: discountPct,
      unitWholesalePrice,
      lineTotal: Number((unitWholesalePrice * qty).toFixed(2)),
    };
  }

  // Fallback for custom-builder products (e.g., Curtain Track): scale proportionally by area/width
  const prevArea = Math.max(0.1, item.areaSqFt || 12);
  const nextArea = Number(Math.max(12, (widthInches * heightInches) / 144).toFixed(2));
  const isTrack = (item.shadeType || '').toLowerCase().includes('track') || item.heightInches === 0;
  const ratio = isTrack
    ? widthInches / Math.max(1, item.widthInches || widthInches)
    : nextArea / prevArea;
  const rrpUnitPrice = Number(Math.max(0, (item.rrpUnitPrice ?? item.unitWholesalePrice) * ratio).toFixed(2));
  const unitWholesalePrice = applyTradeDiscount(rrpUnitPrice, discountPct);
  return {
    ...item,
    width: rawW,
    height: rawH,
    widthInches,
    heightInches,
    areaSqFt: isTrack ? Number((widthInches / 12).toFixed(2)) : nextArea,
    quantity: qty,
    rrpUnitPrice,
    discountPercent: discountPct,
    unitWholesalePrice,
    lineTotal: Number((unitWholesalePrice * qty).toFixed(2)),
  };
}

export function EditSubmittedOrderModal({
  order,
  items,
  dealer,
  transportSettings,
  token,
  onClose,
  onRevised,
}: EditSubmittedOrderModalProps) {
  const originalItemIds = useMemo(() => items.map((i) => i.id), [items]);
  const [draftItems, setDraftItems] = useState<OrderItemRecord[]>(() =>
    items.map((i) => ({ ...i }))
  );
  const [poNumber, setPoNumber] = useState(order.poNumber || '');
  const [projectRef, setProjectRef] = useState(order.projectRef || '');
  const [shippingAddress, setShippingAddress] = useState(
    order.shippingAddress || dealer.shippingAddress || ''
  );
  const [notes, setNotes] = useState(order.notes || '');
  const [reqDiscountPct, setReqDiscountPct] = useState<string>(
    typeof order.requestedAdditionalDiscountPercent === 'number' &&
      order.requestedAdditionalDiscountPercent > 0
      ? String(order.requestedAdditionalDiscountPercent)
      : ''
  );
  const [reqDiscountNote, setReqDiscountNote] = useState(
    order.requestedAdditionalDiscountNote || ''
  );

  const [shadeSearchIdx, setShadeSearchIdx] = useState<number | null>(null);
  const [shadeQuery, setShadeQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const shadeResults = useMemo(() => {
    if (!shadeQuery.trim()) return [];
    const res = resolveShadeQuery(shadeQuery);
    const merged = [...res.exactMatches, ...res.suggestions];
    const seen = new Set<string>();
    return merged.filter((m) => {
      if (seen.has(m.key)) return false;
      seen.add(m.key);
      return true;
    }).slice(0, 12);
  }, [shadeQuery]);

  const totals = useMemo(() => {
    let totalUnits = 0;
    let totalSqFt = 0;
    let subtotal = 0;
    for (const item of draftItems) {
      const qty = Math.max(1, Math.floor(item.quantity || 1));
      const sqFt = Math.max(12, item.areaSqFt || (item.widthInches * item.heightInches) / 144);
      totalUnits += qty;
      totalSqFt += sqFt * qty;
      subtotal += item.unitWholesalePrice * qty;
    }
    return {
      totalUnits,
      totalSqFt: Number(totalSqFt.toFixed(2)),
      subtotal: Number(subtotal.toFixed(2)),
    };
  }, [draftItems]);

  const isEligibleForAdditionalDiscount = totals.totalSqFt >= 500;

  function updateItem(idx: number, patch: Partial<OrderItemRecord>) {
    setDraftItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const merged: OrderItemRecord = { ...item, ...patch };
        return recalcOrderItem(merged, dealer.discountPercent || 0, order.gstSlab ?? dealer.gstSlab);
      })
    );
  }

  function applyShadePick(idx: number, match: ShadeMatch) {
    setDraftItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const isRoller = match.blindFamily === 'Roller';
        const targetProduct = isRoller
          ? SHADE_CATALOG.find(
              (p) => p.id === (item.withPelmet ? 'roller-ready-with-pelmet' : 'roller-ready-without-pelmet')
            ) || match.product
          : match.product;
        const merged: OrderItemRecord = {
          ...item,
          productId: targetProduct.id,
          productName: targetProduct.name,
          shadeType: targetProduct.category,
          materialCode: match.shadeCode,
          materialName: match.material.name,
          swatchHex: match.material.swatchHex || item.swatchHex,
          withPelmet: isRoller ? item.withPelmet : match.blindFamily === 'Zebra' ? item.withPelmet : false,
        };
        return recalcOrderItem(merged, dealer.discountPercent || 0, order.gstSlab ?? dealer.gstSlab);
      })
    );
    setShadeSearchIdx(null);
    setShadeQuery('');
  }

  function removeItem(idx: number) {
    if (draftItems.length <= 1) {
      setError('Kam se kam 1 item order me rehna zaroori hai. Agar poora order nahi chahiye to Cancel Order use karein.');
      return;
    }
    setError('');
    setDraftItems((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSave() {
    setError('');
    if (draftItems.length === 0) {
      setError('Order must contain at least 1 item.');
      return;
    }
    for (const item of draftItems) {
      if (!Number.isFinite(item.widthInches) || item.widthInches < 6 || item.widthInches > 400) {
        setError(`Width must be between 6" and 400" (${item.materialCode || item.productName}).`);
        return;
      }
      if (!Number.isFinite(item.heightInches) || item.heightInches < 0 || item.heightInches > 400) {
        setError(`Height must be between 0" and 400" (${item.materialCode || item.productName}).`);
        return;
      }
    }
    setSaving(true);
    try {
      const pctNum = isEligibleForAdditionalDiscount
        ? Math.max(0, Math.min(50, parseFloat(reqDiscountPct) || 0))
        : 0;
      const result = await reviseSubmittedOrder({
        order,
        items: draftItems,
        originalItemIds,
        dealer,
        transportSettings,
        poNumber: poNumber.trim() || order.poNumber,
        projectRef: projectRef.trim(),
        shippingAddress: shippingAddress.trim() || order.shippingAddress,
        notes: notes.trim(),
        requestedAdditionalDiscountPercent: pctNum,
        requestedAdditionalDiscountNote: isEligibleForAdditionalDiscount ? reqDiscountNote.trim() : '',
        token,
      });
      onRevised(result.order, result.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save order changes.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6">
      <div className="w-full max-w-4xl max-h-[92vh] bg-white rounded-2xl shadow-2xl border-2 border-[#CBD5E1] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b-2 border-[#E2E8F0] bg-[#EFF6FF] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#1D4ED8] text-white flex items-center justify-center shrink-0">
              <Pencil className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-[#0F172A] truncate">
                Edit &amp; Resubmit Order — {order.orderNumber}
              </h2>
              <p className="text-[11px] font-medium text-[#1E40AF]">
                Same PI number rahega — corrections seedhe Admin ko revised order ke roop me update ho jayengi.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#475569] hover:text-[#0F172A] hover:bg-white rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-xs font-bold text-[#B91C1C]">
              {error}
            </div>
          )}

          {/* Order Header Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
            <div>
              <label className="block text-[11px] font-bold text-[#334155] mb-1">PO Number</label>
              <input
                type="text"
                maxLength={60}
                value={poNumber}
                onChange={(e) => setPoNumber(e.target.value)}
                className="w-full px-3 py-1.5 text-xs bg-white border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#334155] mb-1">Project / Site Ref</label>
              <input
                type="text"
                maxLength={120}
                value={projectRef}
                onChange={(e) => setProjectRef(e.target.value)}
                placeholder="Optional site/project name"
                className="w-full px-3 py-1.5 text-xs bg-white border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#334155] mb-1">Delivery Address</label>
              <input
                type="text"
                maxLength={300}
                value={shippingAddress}
                onChange={(e) => setShippingAddress(e.target.value)}
                className="w-full px-3 py-1.5 text-xs bg-white border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#334155] mb-1">Notes / Special Instructions</label>
              <input
                type="text"
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional notes"
                className="w-full px-3 py-1.5 text-xs bg-white border border-[#CBD5E1] rounded-lg"
              />
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#0F172A]">
                Order Items ({draftItems.length})
              </h3>
              <span className="text-[11px] font-mono font-bold text-[#475569]">
                {totals.totalUnits} pcs · {totals.totalSqFt.toFixed(2)} sq.ft
              </span>
            </div>

            {draftItems.map((item, idx) => {
              const isCustom = isCustomizedBlindItem(item);
              const isSearching = shadeSearchIdx === idx;
              return (
                <div
                  key={item.id || idx}
                  className="p-4 bg-white border-2 border-[#E2E8F0] hover:border-[#BFDBFE] rounded-xl space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-5 h-5 rounded border border-black/20 shrink-0"
                        style={{ backgroundColor: item.swatchHex || '#64748B' }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-[#0F172A] truncate">
                          {idx + 1}. {item.productName}
                        </div>
                        <div className="text-[11px] font-mono text-[#475569]">
                          {isCustom
                            ? 'Customized Blind (design photo/link preserved)'
                            : `${item.materialCode} · ${item.materialName}`}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-extrabold text-[#0F172A]">
                        {formatWholeCurrency(item.unitWholesalePrice * Math.max(1, item.quantity || 1))}
                      </span>
                      {draftItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeItem(idx)}
                          title="Remove item"
                          className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Change Shade Code (for standard catalog blinds) */}
                  {!isCustom && (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#334155]">
                          Shade Code / Fabric
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (isSearching) {
                              setShadeSearchIdx(null);
                              setShadeQuery('');
                            } else {
                              setShadeSearchIdx(idx);
                              setShadeQuery('');
                            }
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1D4ED8] hover:underline cursor-pointer"
                        >
                          <Search className="w-3 h-3" />
                          <span>{isSearching ? 'Close Shade Picker' : 'Change Shade No'}</span>
                        </button>
                      </div>
                      {isSearching && (
                        <div className="p-2.5 bg-[#F8FAFC] border border-[#93C5FD] rounded-lg space-y-2">
                          <input
                            type="text"
                            autoFocus
                            value={shadeQuery}
                            onChange={(e) => setShadeQuery(e.target.value)}
                            placeholder="Type shade no (e.g. LM8102, 2052, DM501, wooden...)"
                            className="w-full px-3 py-1.5 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                          />
                          {shadeResults.length > 0 ? (
                            <div className="max-h-40 overflow-y-auto divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-lg bg-white">
                              {shadeResults.map((match) => (
                                <button
                                  key={match.key}
                                  type="button"
                                  onClick={() => applyShadePick(idx, match)}
                                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#EFF6FF] cursor-pointer"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className="w-4 h-4 rounded border border-black/15 shrink-0"
                                      style={{ backgroundColor: match.material.swatchHex }}
                                    />
                                    <div className="min-w-0">
                                      <div className="text-xs font-mono font-bold text-[#0F172A] truncate">
                                        {match.shadeCode} ({match.blindFamily})
                                      </div>
                                      <div className="text-[10px] text-[#475569] truncate">
                                        {match.material.name}
                                        {match.colorName ? ` · ${match.colorName}` : ''}
                                      </div>
                                    </div>
                                  </div>
                                  <span className="text-[11px] font-mono font-bold text-[#1D4ED8] shrink-0">
                                    ₹{match.material.ratePerSqFt}/sq.ft
                                  </span>
                                </button>
                              ))}
                            </div>
                          ) : shadeQuery.trim() ? (
                            <p className="text-[11px] text-[#64748B]">No matching shade code found.</p>
                          ) : null}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Editable Fields Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-[#475569] mb-1">
                        Width ({item.unitSystem === 'cm' ? 'cm' : 'inch'})
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        min={item.unitSystem === 'cm' ? 15 : 6}
                        max={item.unitSystem === 'cm' ? 1000 : 400}
                        value={item.width}
                        onChange={(e) =>
                          updateItem(idx, { width: parseFloat(e.target.value) || 0 })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-bold bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-[#475569] mb-1">
                        Height ({item.unitSystem === 'cm' ? 'cm' : 'inch'})
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        min={0}
                        max={item.unitSystem === 'cm' ? 1000 : 400}
                        value={item.height}
                        onChange={(e) =>
                          updateItem(idx, { height: parseFloat(e.target.value) || 0 })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-bold bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-[#475569] mb-1">
                        Qty (pcs)
                      </label>
                      <input
                        type="number"
                        min={Math.max(1, item.calculatedMoq || 1)}
                        max={10000}
                        value={item.quantity}
                        onChange={(e) =>
                          updateItem(idx, { quantity: parseInt(e.target.value, 10) || 1 })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-bold bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-[#475569] mb-1">
                        Pelmet
                      </label>
                      {(item.productName || '').toLowerCase().includes('zebra') ||
                      (item.shadeType || '').toLowerCase().includes('zebra') ? (
                        <div className="w-full px-2.5 py-1.5 text-xs font-semibold text-purple-900 bg-purple-50 border border-purple-200 rounded-lg">
                          Included
                        </div>
                      ) : (
                        <select
                          value={item.withPelmet ? 'yes' : 'no'}
                          onChange={(e) => updateItem(idx, { withPelmet: e.target.value === 'yes' })}
                          className="w-full px-2 py-1.5 text-xs font-semibold bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                        >
                          <option value="yes">With Pelmet</option>
                          <option value="no">Without Pelmet</option>
                        </select>
                      )}
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-[#475569] mb-1">
                        Chain / Control
                      </label>
                      <select
                        value={item.controlSide}
                        onChange={(e) => {
                          const side = e.target.value as ControlSide;
                          const mech: MechanismSide =
                            side === 'Left' ? 'Left' : side === 'Right' ? 'Right' : item.mechanismSide || 'Right';
                          updateItem(idx, { controlSide: side, mechanismSide: mech });
                        }}
                        className="w-full px-2 py-1.5 text-xs font-semibold bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                      >
                        <option value="Right">Right</option>
                        <option value="Left">Left</option>
                        <option value="Motorized">Motorized</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-[#475569] mb-1">
                        Location
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={item.roomTag}
                        onChange={(e) => updateItem(idx, { roomTag: e.target.value })}
                        placeholder="e.g. Bedroom"
                        className="w-full px-2.5 py-1.5 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#475569] pt-1 border-t border-[#F1F5F9]">
                    <span>
                      Size: {item.widthInches.toFixed(2)}&quot; × {item.heightInches.toFixed(2)}&quot; ({Math.max(12, item.areaSqFt || 0).toFixed(2)} sq.ft/pc)
                    </span>
                    <span>
                      Unit: {formatCurrency(item.unitWholesalePrice)}
                      {item.blindGstRate ? ` · GST ${item.blindGstRate}%` : ''}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 500+ sq.ft Additional Discount Request */}
          {isEligibleForAdditionalDiscount && (
            <div className="p-4 bg-[#FFFBEB] border border-[#FCD34D] rounded-xl space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#92400E]">
                  Request Additional Discount (500+ sq.ft Eligible)
                </span>
                <span className="text-[11px] font-mono font-bold text-[#15803D]">
                  {totals.totalSqFt.toFixed(2)} sq.ft
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={0.5}
                  value={reqDiscountPct}
                  onChange={(e) => setReqDiscountPct(e.target.value)}
                  placeholder="Extra % (e.g. 3)"
                  className="px-3 py-1.5 text-xs font-mono font-bold bg-white border border-[#FCD34D] rounded-lg"
                />
                <input
                  type="text"
                  maxLength={300}
                  value={reqDiscountNote}
                  onChange={(e) => setReqDiscountNote(e.target.value)}
                  placeholder="Optional note for Admin"
                  className="sm:col-span-2 px-3 py-1.5 text-xs bg-white border border-[#FCD34D] rounded-lg"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t-2 border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs">
            <span className="text-[#475569] font-semibold">Updated Subtotal (before GST/Transport): </span>
            <span className="font-mono font-extrabold text-sm text-[#0F172A]">
              {formatWholeCurrency(totals.subtotal)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-[#475569] bg-white border-2 border-[#CBD5E1] rounded-xl cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-xl cursor-pointer disabled:opacity-50 shadow-sm"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'Saving Revision...' : 'Save & Resubmit Order'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
