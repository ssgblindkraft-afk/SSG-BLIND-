import { useEffect, useRef, useState } from 'react';
import { CheckMorph, CometSpinner } from './MotionPrimitives';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  FileText,
  MapPin,
  Minus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_TRANSPORT_SETTINGS,
  aggregateOrderGst,
  calculateLineGst,
  calculateLineWeight,
  calculateTransportCharge,
  detectDeliveryRegion,
  getChargeableWeightKg,
  getGstSlabLabel,
  getSplitPartMechanismSides,
  parseMotorTypeFromSpecs,
  resolveMotorDpFromItem,
} from '../data/catalog';
import { apiRequest } from '../api';
import { auth } from '../firebase';
import { createOrderInFirestore, saveOrderAttachment } from '../services/firestoreData';
import { useI18n } from '../i18n/I18nContext';
import type {
  ConfiguredLineItem,
  DealerAccount,
  GstSlab,
  OrderRecord,
  TransportSettings,
} from '../types';
import { formatCurrency, formatWholeCurrency, generateSafeId } from '../utils/formatters';
import { downloadPrintableOrderHtml } from '../utils/printOrder';
import { loadDraftPoMeta, saveDraftPoMeta } from '../utils/draftStorage';
import { saveDealerSavedAddresses } from '../utils/dealerAddressActions';
import { EditableBuyerDetails, formatPiCustomSpecs, getInitialBuyerDetails, ProformaInvoiceSheet } from './ProformaInvoiceSheet';
import {
  formatFileSizeBytes,
  getAttachmentFileMeta,
  getPendingArtworkFile,
  removePendingArtworkFile,
} from '../utils/artworkShare';
import { uploadOrderArtworkFile } from '../services/artworkUpload';

interface DraftPoDrawerProps {
  open: boolean;
  onClose: () => void;
  items: ConfiguredLineItem[];
  onRemoveItem: (localId: string) => void;
  onUpdateItemQty?: (localId: string, nextQty: number) => void;
  onClearItems: () => void;
  dealer: DealerAccount;
  token: string;
  transportSettings?: TransportSettings;
  onOrderSubmitted: (orderNumber: string, updatedDealer: DealerAccount) => void;
  onDealerUpdated?: (updatedDealer: DealerAccount) => void;
}

type DraftPoStep = 'form' | 'confirm_proforma';

export function DraftPoDrawer({
  open,
  onClose,
  items,
  onRemoveItem,
  onUpdateItemQty,
  onClearItems,
  dealer,
  token,
  transportSettings = DEFAULT_TRANSPORT_SETTINGS,
  onOrderSubmitted,
  onDealerUpdated,
}: DraftPoDrawerProps) {
  const { lang, t } = useI18n();
  const [step, setStep] = useState<DraftPoStep>('form');
  const [poNumber, setPoNumber] = useState(
    `PO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`
  );
  const [projectRef, setProjectRef] = useState('');
  const [requestedDeliveryDate, setRequestedDeliveryDate] = useState('');
  const [shippingAddress, setShippingAddress] = useState(
    dealer.shippingAddress?.trim() || dealer.savedAddresses?.[0]?.address?.trim() || ''
  );
  const [notes, setNotes] = useState('');
  const [reqDiscountPct, setReqDiscountPct] = useState('');
  const [reqDiscountNote, setReqDiscountNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [orderPlacedMorph, setOrderPlacedMorph] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [buyerDraft, setBuyerDraft] = useState<EditableBuyerDetails | null>(null);
  const [saveSiteMode, setSaveSiteMode] = useState(false);
  const [newSiteLabel, setNewSiteLabel] = useState('');
  const [savingSiteAddr, setSavingSiteAddr] = useState(false);
  const submitIdempotencyRef = useRef<{ sig: string; key: string } | null>(null);
  const [siteSavedToast, setSiteSavedToast] = useState(false);
  const hydratedMetaUidRef = useRef<string | null>(null);
  const prevSavedMetaUidRef = useRef<string>('');

  useEffect(() => {
    const uid = dealer.uid || '';
    if (!uid) return;
    const saved = loadDraftPoMeta(uid);
    hydratedMetaUidRef.current = uid;
    const defaultShowroomAddr =
      dealer.shippingAddress?.trim() || dealer.savedAddresses?.[0]?.address?.trim() || '';
    if (saved) {
      if (saved.poNumber) setPoNumber(saved.poNumber);
      setProjectRef(saved.projectRef || '');
      setRequestedDeliveryDate(saved.requestedDeliveryDate || '');
      setShippingAddress(
        saved.shippingAddress?.trim() ? saved.shippingAddress : defaultShowroomAddr
      );
      setNotes(saved.notes || '');
    } else {
      setShippingAddress(defaultShowroomAddr);
    }
  }, [dealer.uid, dealer.shippingAddress, dealer.savedAddresses]);

  useEffect(() => {
    const uid = dealer.uid || '';
    if (!uid || hydratedMetaUidRef.current !== uid) {
      prevSavedMetaUidRef.current = '';
      return;
    }
    if (prevSavedMetaUidRef.current !== uid) {
      prevSavedMetaUidRef.current = uid;
      return;
    }
    saveDraftPoMeta(uid, {
      poNumber,
      projectRef,
      requestedDeliveryDate,
      shippingAddress,
      notes,
    });
  }, [dealer.uid, poNumber, projectRef, requestedDeliveryDate, shippingAddress, notes]);

  useEffect(() => {
    if (open) {
      setSubmitError('');
    }
  }, [open, step]);

  if (!open) return null;

  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);
  const totalSqFt = Number(
    items.reduce((sum, item) => sum + Math.max(12, item.areaSqFt || 0) * item.quantity, 0).toFixed(2)
  );
  const isEligibleForAdditionalDiscount = totalSqFt >= 500;
  const rrpTotal = Number(
    items
      .reduce(
        (sum, item) => sum + (item.rrpUnitPrice ?? item.unitWholesalePrice) * item.quantity,
        0
      )
      .toFixed(2)
  );
  const wholesaleTotal = Number(
    items.reduce((sum, item) => sum + item.lineTotal, 0).toFixed(2)
  );
  const totalWeightKg = Number(
    items
      .reduce(
        (sum, item) =>
          sum +
          (typeof item.lineWeightKg === 'number'
            ? item.lineWeightKg
            : calculateLineWeight(
                item.shadeType,
                item.areaSqFt,
                item.quantity,
                transportSettings,
                item.controlSide
              ).lineWeightKg),
        0
      )
      .toFixed(2)
  );
  const chargeableWeightKg = getChargeableWeightKg(totalWeightKg);
  const deliveryRegion = detectDeliveryRegion(shippingAddress);
  const isAhmedabad = deliveryRegion === 'ahmedabad';
  const rawEstimatedTransport = calculateTransportCharge(
    totalWeightKg,
    transportSettings,
    shippingAddress
  );
  const estimatedTransport = isAhmedabad
    ? 0
    : rawEstimatedTransport > 1000
      ? 300
      : rawEstimatedTransport;
  const gstSummary = aggregateOrderGst(items, { gstSlab: dealer.gstSlab });
  const isApproved = dealer.accountStatus === 'approved';
  const dealerDiscount = dealer.discountPercent ?? 0;

  async function handleSaveAddressForFuture() {
    const cleanAddr = shippingAddress.trim();
    if (cleanAddr.length < 3) return;
    setSavingSiteAddr(true);
    setSubmitError('');
    try {
      const existing = dealer.savedAddresses || [];
      const nextAddresses = [
        ...existing,
        {
          id: generateSafeId('ADDR'),
          label: (newSiteLabel.trim() || projectRef.trim() || 'Site Address').slice(0, 60),
          address: cleanAddr.slice(0, 300),
          addedAt: new Date().toISOString(),
        },
      ];
      const updated = await saveDealerSavedAddresses({
        dealer,
        token,
        nextAddresses,
        ...(!dealer.shippingAddress.trim() ? { alsoSetPrimaryAddress: cleanAddr } : {}),
      });
      onDealerUpdated?.(updated);
      setSaveSiteMode(false);
      setNewSiteLabel('');
      setSiteSavedToast(true);
      setTimeout(() => setSiteSavedToast(false), 2500);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to save site address.');
    } finally {
      setSavingSiteAddr(false);
    }
  }

  function handleOpenProformaPreview(e: React.FormEvent) {
    e.preventDefault();
    if (!isApproved || items.length === 0) return;
    if (!poNumber.trim() || !shippingAddress.trim()) {
      setSubmitError(t.poSubmitRequiredError);
      return;
    }
    setSubmitError('');
    setBuyerDraft(getInitialBuyerDetails({
      id: 'DRAFT',
      orderNumber: 'ESTIMATE / PROFORMA',
      dealerId: dealer.uid,
      dealerCode: dealer.dealerCode,
      dealerCompany: dealer.companyName,
      dealerEmail: dealer.email,
      poNumber: poNumber.trim(),
      projectRef: projectRef.trim(),
      requestedDeliveryDate,
      paymentTerms: dealer.paymentTerms,
      paymentDeferred: true,
      status: 'submitted',
      itemCount: items.length,
      totalUnits,
      totalSqFt: items.reduce((sum, i) => sum + Math.max(12, i.areaSqFt || 0) * i.quantity, 0),
      wholesaleTotal,
      gstSlab: dealer.gstSlab,
      gst5Taxable: gstSummary.gst5Taxable,
      gst5Amount: gstSummary.gst5Amount,
      gst9Taxable: gstSummary.gst9Taxable,
      gst9Amount: gstSummary.gst9Amount,
      gst18Taxable: gstSummary.gst18Taxable,
      gst18Amount: gstSummary.gst18Amount,
      gstTotal: gstSummary.gstTotal,
      grandTotal: gstSummary.grandTotal,
      totalWeightKg,
      chargeableWeightKg,
      transportCharge: estimatedTransport,
      summaryPreview: 'Draft Proforma',
      shippingAddress: shippingAddress.trim(),
      notes,
      dispatchCarrier: '',
      trackingNumber: '',
      estimatedDispatchDate: '',
      crateCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }, dealer));
    setStep('confirm_proforma');
  }

  async function handleConfirmAndPlaceOrder() {
    if (!isApproved || items.length === 0) return;
    setSubmitError('');
    setSubmitting(true);
    try {
      const parsedReqPct = parseFloat(reqDiscountPct);
      const reqDiscPct =
        isEligibleForAdditionalDiscount && Number.isFinite(parsedReqPct) && parsedReqPct > 0
          ? Math.min(50, parsedReqPct)
          : undefined;
      const reqDiscNote =
        isEligibleForAdditionalDiscount && reqDiscPct && reqDiscountNote.trim()
          ? reqDiscountNote.trim().slice(0, 300)
          : undefined;

      const customArtworkItem = items.find((i) =>
        Boolean(i.customDesignPhotoDataUrl && i.customDesignPhotoDataUrl.startsWith('data:'))
      );
      const effectivePendingPhoto = customArtworkItem?.customDesignPhotoDataUrl
        ? {
            dataUrl: customArtworkItem.customDesignPhotoDataUrl,
            fileName:
              customArtworkItem.customDesignPhotoName ||
              `${(customArtworkItem.roomTag || 'custom-blind').replace(/[^a-zA-Z0-9_-]/g, '-')}-artwork.jpg`,
          }
        : null;

      let orderNumber = '';
      let createdOrderId = '';
      let updatedDealer = dealer;

      if (auth.currentUser) {
        try {
          await auth.currentUser.getIdToken(false).catch(() => null);
          const fsRes = await createOrderInFirestore({
            dealer,
            poNumber: poNumber.trim(),
            projectRef: projectRef.trim(),
            requestedDeliveryDate: requestedDeliveryDate.trim(),
            shippingAddress: shippingAddress.trim(),
            notes: notes.trim(),
            items,
            transportSettings,
            hasAttachmentPhoto: Boolean(effectivePendingPhoto),
            ...(reqDiscPct !== undefined && reqDiscPct > 0 ? { requestedAdditionalDiscountPercent: reqDiscPct } : {}),
            ...(reqDiscNote ? { requestedAdditionalDiscountNote: reqDiscNote } : {}),
          });
          orderNumber = fsRes.orderNumber;
          createdOrderId = fsRes.orderId;
          updatedDealer = fsRes.updatedDealer;
        } catch (fsErr) {
          console.error('Firestore order creation failed:', fsErr);
          const rawMsg = fsErr instanceof Error ? fsErr.message : String(fsErr);
          let parsedMsg = rawMsg;
          if (rawMsg.trim().startsWith('{')) {
            try {
              const parsed = JSON.parse(rawMsg) as { error?: string };
              if (parsed?.error) parsedMsg = parsed.error;
            } catch {
              // keep rawMsg
            }
          }
          const lower = parsedMsg.toLowerCase();
          if (
            lower.includes('permission-denied') ||
            lower.includes('missing or insufficient permissions') ||
            lower.includes('insufficient permissions')
          ) {
            throw new Error(
              'Order could not be saved permanently to cloud database. Please refresh, sign in again, or contact SSG Admin.'
            );
          }
          if (
            lower.includes('client is offline') ||
            lower.includes('unavailable') ||
            lower.includes('network')
          ) {
            throw new Error(
              'Internet connection lost while confirming order. Please check your network and tap Confirm & Place Order again.'
            );
          }
          throw new Error(parsedMsg || t.poSubmitGenericError);
        }
      }

      if (!orderNumber) {
        const draftSig = `${dealer.uid}|${poNumber.trim()}|${items.map((i) => `${i.localId}:${i.quantity}:${i.lineTotal}`).join(',')}`;
        if (!submitIdempotencyRef.current || submitIdempotencyRef.current.sig !== draftSig) {
          const newKey =
            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID()
              : `po-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
          submitIdempotencyRef.current = { sig: draftSig, key: newKey };
        }
        const idempotencyKey = submitIdempotencyRef.current.key;

        try {
          const srvRes = await apiRequest<{ order: OrderRecord; dealer: DealerAccount }>(
            '/api/dealer/orders',
            token || null,
            {
              method: 'POST',
              headers: { 'Idempotency-Key': idempotencyKey },
              body: JSON.stringify({
                idempotencyKey,
                poNumber: poNumber.trim(),
                projectRef: projectRef.trim(),
                requestedDeliveryDate: requestedDeliveryDate.trim(),
                shippingAddress: shippingAddress.trim(),
                notes: notes.trim(),
                items,
                hasAttachmentPhoto: Boolean(effectivePendingPhoto),
                ...(reqDiscPct !== undefined && reqDiscPct > 0 ? { requestedAdditionalDiscountPercent: reqDiscPct } : {}),
                ...(reqDiscNote ? { requestedAdditionalDiscountNote: reqDiscNote } : {}),
              }),
            }
          );
          orderNumber = srvRes.order.orderNumber;
          createdOrderId = srvRes.order.id;
          updatedDealer = srvRes.dealer || dealer;
        } catch (srvErr) {
          const srvStatus =
            srvErr && typeof srvErr === 'object' && 'status' in srvErr
              ? Number((srvErr as { status?: unknown }).status)
              : 0;
          if (srvStatus === 405 || srvStatus === 404) {
            throw new Error(
              'Please sign in with Google once to confirm and save your order directly on this domain.'
            );
          }
          throw srvErr;
        }
      }

      if (effectivePendingPhoto && createdOrderId) {
        await saveOrderAttachment({
          orderId: createdOrderId,
          dealerId: dealer.uid,
          imageDataUrl: effectivePendingPhoto.dataUrl,
          fileName: effectivePendingPhoto.fileName,
          token: token || null,
          skipOrderHeaderUpdate: true,
        }).catch(() => null);
      }

      if (createdOrderId) {
        for (const item of items) {
          if (!item.customDesignPendingFileId) continue;
          const rawFile = getPendingArtworkFile(item.customDesignPendingFileId);
          if (rawFile) {
            await uploadOrderArtworkFile(createdOrderId, rawFile, token || null).catch((err) => {
              console.warn('Full-res artwork upload failed:', err);
            });
            removePendingArtworkFile(item.customDesignPendingFileId);
          }
        }
      }

      saveDraftPoMeta(dealer.uid, null);
      submitIdempotencyRef.current = null;
      setPoNumber(`PO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`);
      setProjectRef('');
      setRequestedDeliveryDate('');
      setShippingAddress(
        updatedDealer.shippingAddress?.trim() ||
          updatedDealer.savedAddresses?.[0]?.address?.trim() ||
          ''
      );
      setNotes('');
      setReqDiscountPct('');
      setReqDiscountNote('');
      setOrderPlacedMorph(true);
      await new Promise((resolve) => setTimeout(resolve, 680));
      setOrderPlacedMorph(false);
      onClearItems();
      setStep('form');
      onOrderSubmitted(orderNumber, updatedDealer);
    } catch (err) {
      setOrderPlacedMorph(false);
      setSubmitError(err instanceof Error ? err.message : t.poSubmitGenericError);
    } finally {
      setSubmitting(false);
    }
  }

  // Build temporary OrderRecord for Proforma preview sheet
  const previewOrder: OrderRecord = {
    id: 'PREVIEW-DRAFT',
    orderNumber: 'SSG-ESTIMATE/PROFORMA',
    dealerId: dealer.uid,
    dealerCode: dealer.dealerCode,
    dealerCompany: dealer.companyName,
    dealerEmail: dealer.email,
    poNumber: poNumber.trim() || 'PO-DRAFT',
    projectRef: projectRef.trim(),
    requestedDeliveryDate,
    paymentTerms: dealer.paymentTerms,
    paymentDeferred: true,
    status: 'submitted',
    itemCount: items.length,
    totalUnits,
    totalSqFt: items.reduce((sum, i) => sum + Math.max(12, i.areaSqFt || 0) * i.quantity, 0),
    shadeSummary: items.map((i) => i.materialCode || i.shadeType).slice(0, 3).join(', '),
    wholesaleTotal,
    gstSlab: dealer.gstSlab,
    gst5Taxable: gstSummary.gst5Taxable,
    gst5Amount: gstSummary.gst5Amount,
    gst9Taxable: gstSummary.gst9Taxable,
    gst9Amount: gstSummary.gst9Amount,
    gst18Taxable: gstSummary.gst18Taxable,
    gst18Amount: gstSummary.gst18Amount,
    gstTotal: gstSummary.gstTotal,
    grandTotal: gstSummary.grandTotal,
    totalWeightKg,
    chargeableWeightKg,
    transportCharge: estimatedTransport,
    summaryPreview: 'Proforma Invoice Preview',
    shippingAddress: shippingAddress.trim(),
    notes: notes.trim(),
    dispatchCarrier: '',
    trackingNumber: '',
    estimatedDispatchDate: '',
    crateCount: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const previewItems = items.map((item, idx) => ({
    id: `item-${idx}`,
    dealerId: dealer.uid,
    roomTag: item.roomTag,
    shadeType: item.shadeType,
    productName: item.productName,
    materialName: item.materialName,
    materialCode: item.materialCode,
    swatchHex: item.swatchHex,
    unitSystem: item.unitSystem,
    width: item.width,
    height: item.height,
    widthInches: item.widthInches,
    heightInches: item.heightInches,
    areaSqFt: Math.max(12, item.areaSqFt || 0),
    withPelmet: item.withPelmet,
    pelmetType: item.pelmetType,
    mountType: item.mountType,
    controlSide: item.controlSide,
    mechanismSide: item.mechanismSide,
    calculatedMoq: item.calculatedMoq,
    quantity: item.quantity,
    rrpUnitPrice: item.rrpUnitPrice ?? item.unitWholesalePrice,
    discountPercent: item.discountPercent ?? dealerDiscount,
    unitWholesalePrice: item.unitWholesalePrice,
    lineTotal: item.lineTotal,
    blindGstRate: item.blindGstRate ?? 5,
    blindGstAmount: item.blindGstAmount ?? 0,
    motorUnitPrice: item.motorUnitPrice ?? 0,
    motorGstAmount: item.motorGstAmount ?? 0,
    gstAmount: item.gstAmount ?? 0,
    lineTotalWithGst: item.lineTotalWithGst ?? item.lineTotal,
    unitWeightGrams: item.unitWeightGrams ?? 100,
    lineWeightKg: item.lineWeightKg ?? 1,
    splitParts: item.splitParts ?? 1,
    windowQuantity: item.windowQuantity ?? item.quantity,
    windowWidth: item.windowWidth ?? item.width,
    windowWidthInches: item.windowWidthInches ?? item.widthInches,
    remoteType: item.remoteType ?? 'none',
    customSpecsText: item.customSpecsText,
    customDesignLink: item.customDesignLink,
    createdAt: new Date().toISOString(),
  }));

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-[#11161D]/45 backdrop-blur-[1px]">
      <div className="w-full max-w-3xl bg-white h-full flex flex-col border-l border-[#E2E5E9] shadow-2xl">
        <div className="px-3 sm:px-6 py-2 sm:py-4 border-b border-[#E2E5E9] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <p className="text-[11px] font-mono font-bold text-slate-700 truncate">
              {dealer.dealerCode} · {dealer.companyName}
              {dealerDiscount > 0 ? ` · ${t.discountBadgeShort(dealerDiscount)}` : ''}
            </p>
            <h2 className="text-sm sm:text-lg font-extrabold text-[#0F172A] truncate">
              {step === 'confirm_proforma' ? 'Proforma Invoice Confirmation' : t.poScheduleTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close purchase order drawer"
            className="p-1.5 sm:p-2 text-slate-700 hover:text-slate-950 rounded-lg hover:bg-slate-200 border border-slate-300 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 sm:p-6 space-y-3 sm:space-y-5">
          {step === 'confirm_proforma' ? (
            <div className="space-y-2.5 sm:space-y-4">
              <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-2.5 py-2 text-[#92400E] flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#D97706] mt-0.5" />
                <p className="text-[11px] sm:text-xs leading-snug">
                  <strong>Review PI before placing order:</strong> Once Admin starts production, cancellation is locked.
                </p>
              </div>

              {isEligibleForAdditionalDiscount && Number(reqDiscountPct) > 0 && (
                <div className="bg-[#EFF6FF] border border-[#93C5FD] rounded-lg px-2.5 py-2 text-[11px] sm:text-xs text-[#1E3A8A] flex items-center justify-between gap-2">
                  <div className="truncate">
                    <strong className="font-bold">Extra Discount Requested:</strong>{' '}
                    <span className="font-mono font-extrabold">+{Number(reqDiscountPct)}%</span>
                    {reqDiscountNote.trim() ? ` — "${reqDiscountNote.trim()}"` : ''}
                  </div>
                  <span className="font-mono font-bold text-[#1D4ED8] bg-white px-2 py-0.5 rounded border border-[#BFDBFE] shrink-0">
                    {totalSqFt.toFixed(2)} sq.ft
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 no-print">
                <button
                  type="button"
                  onClick={() => setStep('form')}
                  className="inline-flex items-center gap-1 px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-bold text-[#0F172A] bg-white hover:bg-[#F1F5F9] border border-[#CBD5E1] rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Edit Details</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadPrintableOrderHtml({
                      order: previewOrder,
                      items: previewItems,
                      companyName: dealer.companyName,
                      dealerCode: dealer.dealerCode,
                      dealer,
                      buyerOverride: buyerDraft ?? undefined,
                      transportSettings,
                      lang,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-1.5 text-[11px] sm:text-xs font-bold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="sm:hidden">HTML / PDF</span>
                  <span className="hidden sm:inline">Download Proforma Invoice (HTML/PDF)</span>
                </button>
              </div>

              <div className="bg-white border border-[#CBD5E1] rounded-xl p-1 sm:p-4 overflow-x-hidden shadow-inner">
                <ProformaInvoiceSheet
                  order={previewOrder}
                  items={previewItems}
                  dealer={dealer}
                  buyerOverride={buyerDraft ?? undefined}
                  onBuyerChange={setBuyerDraft}
                  transportSettings={transportSettings}
                />
              </div>
            </div>
          ) : items.length === 0 ? (
            <div className="py-16 text-center">
              <FileText className="w-8 h-8 text-[#94A3B8] mx-auto mb-3" />
              <p className="text-sm font-semibold text-[#0F172A] mb-1">
                {t.poEmptyTitle}
              </p>
              <p className="text-xs text-[#525C68] mb-5">
                {t.poEmptyDesc}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-white bg-[#0F172A] rounded-xl cursor-pointer"
              >
                {t.poReturnWorkspace}
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold text-[#334155]">
                  <span>{t.poConfiguredItems(items.length)}</span>
                  <span className="font-mono tabular-nums">{t.poTotalUnitsLabel(totalUnits)}</span>
                </div>

                {items.map((item) => (
                  <div
                    key={item.localId}
                    className="p-4 bg-[#F8FAFC] border-2 border-[#CBD5E1] rounded-xl flex items-start justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3.5 h-3.5 rounded-sm border-2 border-black/20 shrink-0"
                          style={{ backgroundColor: item.swatchHex }}
                        />
                        <span className="text-sm font-bold text-[#0F172A] truncate">
                          {item.roomTag || t.productCopy[item.productId]?.name || item.productName}
                        </span>
                      </div>
                      <p className="text-xs text-[#475569]">
                        {t.productCopy[item.productId]?.name || item.productName} · {item.materialName} ({item.materialCode})
                      </p>
                      {formatPiCustomSpecs(item) && (
                        <p className="text-[11px] font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] rounded px-2 py-0.5 inline-block">
                          {formatPiCustomSpecs(item)}
                        </p>
                      )}
                      {item.customDesignLink && (
                        <p className="text-[11px] font-mono text-[#0F172A] break-all">
                          Design Link: {item.customDesignLink}
                        </p>
                      )}
                      {(item.customDesignPhotoDataUrl || item.customDesignPendingFileId) && (() => {
                        const attMeta = getAttachmentFileMeta(
                          item.customDesignPhotoDataUrl,
                          item.customDesignPhotoName
                        );
                        const sizeLabel = item.customDesignFileSizeBytes
                          ? formatFileSizeBytes(item.customDesignFileSizeBytes)
                          : `${attMeta.sizeKb} KB`;
                        return (
                          <div className="flex items-center gap-2 pt-1">
                            {item.customDesignPhotoDataUrl && attMeta.isImage ? (
                              <img
                                src={item.customDesignPhotoDataUrl}
                                alt={item.customDesignPhotoName || 'Custom Artwork'}
                                className="h-12 w-12 rounded border border-[#CBD5E1] bg-white object-cover shrink-0"
                              />
                            ) : (
                              <div className="h-12 w-12 rounded border border-[#BFDBFE] bg-[#EFF6FF] flex flex-col items-center justify-center shrink-0">
                                <FileText className="w-4 h-4 text-[#1D4ED8]" />
                                <span className="text-[9px] font-extrabold text-[#1E3A8A] uppercase">
                                  {attMeta.badgeLabel}
                                </span>
                              </div>
                            )}
                            <span className="text-[11px] font-semibold text-[#15803D]">
                              {attMeta.isImage ? 'Artwork photo attached:' : `${attMeta.badgeLabel} file attached:`}{' '}
                              {item.customDesignPhotoName || `custom-artwork.${attMeta.ext}`} ({sizeLabel})
                            </span>
                          </div>
                        );
                      })()}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono font-bold text-[#0F172A] tabular-nums pt-1">
                        <span>
                          {item.width}×{item.height} {item.unitSystem}
                          {(item.splitParts ?? 1) > 1 ? '/pc' : ''}
                        </span>
                        {(item.splitParts ?? 1) > 1 && (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] rounded">
                            {item.splitParts} Parts
                          </span>
                        )}
                        <span>{item.withPelmet ? t.cfgWithPelmet : t.cfgWithoutPelmet}</span>
                        <span>
                          {(() => {
                            const parts = item.splitParts ?? 1;
                            if (parts > 1) {
                              const sidesStr = getSplitPartMechanismSides(
                                parts,
                                item.mechanismSide || (item.controlSide === 'Left' ? 'Left' : 'Right')
                              )
                                .map((s) => (s === 'Left' ? 'L' : 'R'))
                                .join('·');
                              return item.controlSide === 'Motorized' ? `Motorized (${sidesStr})` : `Auto (${sidesStr})`;
                            }
                            return item.controlSide === 'Motorized' ? t.cfgMotorised : t.cfgRightChain;
                          })()}
                        </span>
                        <span>
                          {t.poQtyMoq(item.quantity, item.calculatedMoq)}
                        </span>
                        {onUpdateItemQty && (() => {
                          const stepVal = Math.max(1, item.splitParts || 1);
                          const minAllowed = Math.max(stepVal, item.calculatedMoq || 1);
                          return (
                            <div className="inline-flex items-stretch bg-white border-2 border-[#94A3B8] rounded-lg overflow-hidden ml-1">
                              <button
                                type="button"
                                aria-label="Decrease quantity"
                                disabled={item.quantity - stepVal < minAllowed}
                                onClick={() => onUpdateItemQty(item.localId, item.quantity - stepVal)}
                                className="px-2 py-0.5 bg-[#F1F5F9] text-[#0F172A] hover:bg-[#E2E8F0] disabled:opacity-35 disabled:cursor-not-allowed border-r border-[#CBD5E1] cursor-pointer flex items-center justify-center font-bold"
                              >
                                <Minus className="w-3 h-3 stroke-[3]" />
                              </button>
                              <span className="px-2 py-0.5 text-xs font-mono font-bold text-[#0F172A] tabular-nums">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                aria-label="Increase quantity"
                                disabled={item.quantity + stepVal > 5000}
                                onClick={() => onUpdateItemQty(item.localId, item.quantity + stepVal)}
                                className="px-2 py-0.5 bg-[#F1F5F9] text-[#0F172A] hover:bg-[#E2E8F0] disabled:opacity-35 disabled:cursor-not-allowed border-l border-[#CBD5E1] cursor-pointer flex items-center justify-center font-bold"
                              >
                                <Plus className="w-3 h-3 stroke-[3]" />
                              </button>
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex flex-col items-end gap-1">
                      <span className="text-sm font-mono font-bold text-[#0F172A] tabular-nums">
                        {formatCurrency(item.lineTotal)}
                      </span>
                      {(() => {
                        const isStdProduct =
                          item.productId === 'roller-ready-with-pelmet' ||
                          item.productId === 'roller-ready-without-pelmet' ||
                          item.productId === 'zebra-blind' ||
                          item.productId === 'wooden-blind' ||
                          item.productId === 'roman-blind';
                        const itemGstSlab: GstSlab =
                          dealer.gstSlab && dealer.gstSlab !== 'auto'
                            ? dealer.gstSlab
                            : !isStdProduct &&
                                (item.blindGstRate === 5 || item.blindGstRate === 9 || item.blindGstRate === 18)
                              ? (String(item.blindGstRate) as GstSlab)
                              : dealer.gstSlab || 'auto';
                        const motorDp = item.controlSide === 'Motorized' ? resolveMotorDpFromItem(item) : 0;
                        const fallbackGst = calculateLineGst({
                          shadeType: item.shadeType,
                          controlSide: item.controlSide,
                          unitWholesalePrice: item.unitWholesalePrice,
                          motorRrpPrice: motorDp,
                          motorDpPrice: motorDp,
                          discountPercent: item.discountPercent ?? dealerDiscount,
                          quantity: item.quantity,
                          remoteType: item.controlSide === 'Motorized' ? item.remoteType : 'none',
                          motorType: item.motorType || parseMotorTypeFromSpecs(item.customSpecsText),
                          gstSlab: itemGstSlab,
                        });
                        return (
                          <span className="text-xs font-mono font-bold text-[#1D4ED8] tabular-nums">
                            +{formatCurrency(fallbackGst.gstAmount)} ({fallbackGst.blindGstRate}%)
                          </span>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.localId)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#B91C1C] hover:underline cursor-pointer mt-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t.poRemove}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <form id="po-submit-form" onSubmit={handleOpenProformaPreview} className="space-y-4 pt-5 border-t-2 border-[#CBD5E1]">
                <h3 className="text-sm font-bold text-[#0F172A]">
                  {t.poDetailsTitle}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1">
                      {t.poNumberLabel} *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={poNumber}
                      onChange={(e) => setPoNumber(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm font-bold font-mono bg-white border-2 border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1">
                      {t.poProjectRefLabel}
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={projectRef}
                      onChange={(e) => setProjectRef(e.target.value)}
                      placeholder={t.poProjectRefPlaceholder}
                      className="w-full px-3.5 py-2 text-sm font-bold bg-white border-2 border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    {t.poDeliveryDateLabel}
                  </label>
                  <input
                    type="date"
                    value={requestedDeliveryDate}
                    onChange={(e) => setRequestedDeliveryDate(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-bold bg-white border-2 border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-bold text-[#0F172A]">
                      {t.poAddressLabel} *
                    </label>
                    <div className="flex items-center gap-2">
                      {dealer.shippingAddress.trim() &&
                        shippingAddress.trim().toLowerCase() !==
                          dealer.shippingAddress.trim().toLowerCase() && (
                          <button
                            type="button"
                            onClick={() => {
                              setShippingAddress(dealer.shippingAddress.trim());
                              setSaveSiteMode(false);
                            }}
                            className="text-[11px] font-bold text-[#1D4ED8] hover:underline cursor-pointer"
                          >
                            Reset to Showroom (Default)
                          </button>
                        )}
                      {siteSavedToast && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#15803D]">
                          <Check className="w-3.5 h-3.5" />
                          Address Saved!
                        </span>
                      )}
                    </div>
                  </div>

                  {(() => {
                    const presets: Array<{ id: string; label: string; address: string }> = [];
                    if (dealer.shippingAddress.trim()) {
                      presets.push({
                        id: 'primary',
                        label: 'Showroom (Default)',
                        address: dealer.shippingAddress.trim(),
                      });
                    }
                    for (const sa of dealer.savedAddresses || []) {
                      if (
                        !presets.some(
                          (p) => p.address.toLowerCase() === sa.address.trim().toLowerCase()
                        )
                      ) {
                        presets.push({ id: sa.id, label: sa.label, address: sa.address });
                      }
                    }
                    if (presets.length === 0) return null;
                    return (
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {presets.map((preset) => {
                          const isSelected =
                            shippingAddress.trim().toLowerCase() ===
                            preset.address.trim().toLowerCase();
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => {
                                setShippingAddress(preset.address);
                                setSaveSiteMode(false);
                              }}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                                  : 'bg-[#F8FAFC] text-[#334155] border-[#CBD5E1] hover:border-[#1D4ED8] hover:text-[#1D4ED8]'
                              }`}
                            >
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span>{preset.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}

                  <input
                    type="text"
                    required
                    maxLength={300}
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    placeholder="Showroom address (default) — or edit for site delivery"
                    className="w-full px-3.5 py-2 text-sm font-bold bg-white border-2 border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#1D4ED8]"
                  />
                  {dealer.shippingAddress.trim() &&
                    shippingAddress.trim().toLowerCase() ===
                      dealer.shippingAddress.trim().toLowerCase() && (
                      <p className="mt-1 text-[11px] font-semibold text-[#15803D]">
                        Default: Showroom address selected. Edit above only if delivering to a different site.
                      </p>
                    )}

                  {(() => {
                    const cleanTyped = shippingAddress.trim().toLowerCase();
                    const alreadySaved =
                      cleanTyped.length < 3 ||
                      dealer.shippingAddress.trim().toLowerCase() === cleanTyped ||
                      (dealer.savedAddresses || []).some(
                        (a) => a.address.trim().toLowerCase() === cleanTyped
                      );
                    if (alreadySaved) return null;
                    if (!saveSiteMode) {
                      return (
                        <button
                          type="button"
                          onClick={() => setSaveSiteMode(true)}
                          className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#1D4ED8] hover:underline cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Save this delivery address for future orders</span>
                        </button>
                      );
                    }
                    return (
                      <div className="mt-2 p-2.5 bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          maxLength={60}
                          value={newSiteLabel}
                          onChange={(e) => setNewSiteLabel(e.target.value)}
                          placeholder="Site Label (e.g. Bopal Site)"
                          className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs font-bold bg-white border border-[#93C5FD] rounded-lg focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={savingSiteAddr}
                          onClick={() => void handleSaveAddressForFuture()}
                          className="px-3 py-1.5 text-xs font-bold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg cursor-pointer"
                        >
                          {savingSiteAddr ? 'Saving...' : 'Save Site'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSaveSiteMode(false)}
                          className="px-2 py-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    );
                  })()}
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    {t.poNotesLabel}
                  </label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={t.poNotesPlaceholder}
                    className="w-full px-3.5 py-2 text-sm font-bold bg-white border-2 border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>

                {isEligibleForAdditionalDiscount && (
                  <div className="p-4 bg-[#EFF6FF] border-2 border-[#93C5FD] rounded-xl space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-bold text-[#1E3A8A]">
                        Request Additional Discount % (Optional)
                      </label>
                      <span className="text-[11px] font-mono font-bold text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] px-2 py-0.5 rounded">
                        {totalSqFt.toFixed(0)} sq.ft · Eligible (500+ sq.ft)
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <input
                          type="number"
                          min="0"
                          max="50"
                          step="0.5"
                          value={reqDiscountPct}
                          onChange={(e) => setReqDiscountPct(e.target.value)}
                          placeholder="e.g. 2 or 5"
                          className="w-full px-3 py-2 text-sm font-mono font-bold bg-white border-2 border-[#93C5FD] rounded-xl focus:outline-none focus:border-[#1D4ED8]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <input
                          type="text"
                          maxLength={300}
                          value={reqDiscountNote}
                          onChange={(e) => setReqDiscountNote(e.target.value)}
                          placeholder="Reason / Note for additional discount (optional)"
                          className="w-full px-3 py-2 text-sm bg-white border-2 border-[#93C5FD] rounded-xl focus:outline-none focus:border-[#1D4ED8]"
                        />
                      </div>
                    </div>
                  </div>
                )}



                {!isApproved && (
                  <p className="text-xs font-bold text-[#B91C1C]">
                    {t.poNotApprovedWarning(dealer.accountStatus)}
                  </p>
                )}
              </form>
            </>
          )}
        </div>

        {items.length > 0 && (
          <div className="px-4 sm:px-6 py-3 sm:py-4 pb-[calc(0.85rem+env(safe-area-inset-bottom,0px))] border-t-2 border-[#CBD5E1] bg-[#F8FAFC] flex flex-col gap-2.5">
            {submitError && (
              <div
                role="alert"
                className="w-full rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-xs font-bold text-[#B91C1C]"
              >
                {submitError}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <span className="text-xs font-bold text-[#334155] block">
                {t.gstGrandTotalInclLabel} ({items.length} / {totalUnits} {t.cfgUnitsWord(totalUnits)})
              </span>
              <div className="flex flex-wrap items-baseline gap-2">
                {rrpTotal > wholesaleTotal && (
                  <span className="text-xs font-mono font-bold text-[#64748B] line-through tabular-nums">
                    {formatCurrency(rrpTotal)}
                  </span>
                )}
                <span className="text-lg font-mono font-bold text-[#0F172A] tabular-nums">
                  {formatWholeCurrency(gstSummary.grandTotal)}
                </span>
                {dealerDiscount > 0 && (
                  <span className="text-xs font-mono font-bold text-[#15803D]">
                    (-{dealerDiscount}%)
                  </span>
                )}
              </div>
              <div className="text-[11px] font-mono font-bold text-[#475569] tabular-nums">
                {t.gstTaxableSubtotalLabel}: {formatCurrency(wholesaleTotal)} + GST: {formatCurrency(gstSummary.gstTotal)}
                {gstSummary.shortAndExcess !== 0 &&
                  ` · Short & Excess: ${gstSummary.shortAndExcess > 0 ? `+${formatCurrency(gstSummary.shortAndExcess)}` : `-${formatCurrency(Math.abs(gstSummary.shortAndExcess))}`}`}
              </div>
            </div>

            {step === 'confirm_proforma' ? (
              <button
                type="button"
                disabled={submitting || orderPlacedMorph || !isApproved}
                onClick={handleConfirmAndPlaceOrder}
                className={`inline-flex items-center justify-center gap-2 min-w-[205px] px-6 py-3 text-sm font-bold text-white rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap shadow-lg active:scale-[0.98] disabled:cursor-not-allowed ${
                  orderPlacedMorph
                    ? 'bg-[#16A34A] ring-4 ring-[#16A34A]/25 scale-[1.02]'
                    : 'bg-[#15803D] hover:bg-[#166534] disabled:bg-[#94A3B8]'
                }`}
              >
                {orderPlacedMorph ? (
                  <>
                    <CheckMorph size={18} />
                    <span>Order Placed!</span>
                  </>
                ) : submitting ? (
                  <>
                    <CometSpinner size={16} />
                    <span>Placing Order...</span>
                  </>
                ) : (
                  <span>Confirm &amp; Place Order</span>
                )}
              </button>
            ) : (
              <button
                type="submit"
                form="po-submit-form"
                disabled={!isApproved}
                className="px-6 py-3 text-sm font-bold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#94A3B8] disabled:cursor-not-allowed rounded-xl transition-all cursor-pointer whitespace-nowrap shadow-lg"
              >
                Preview Proforma &amp; Confirm →
              </button>
            )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
