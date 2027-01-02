import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_TRANSPORT_SETTINGS,
  aggregateOrderGst,
  calculateLineGst,
  calculateLineWeight,
  calculateTransportCharge,
  detectDeliveryRegion,
  getChargeableWeightKg,
  getDefaultDiscountForDealerCode,
  parseMotorTypeFromSpecs,
  resolveMotorDpFromItem,
} from '../data/catalog';
import { sanitizeCurtainTrackDefinition, sanitizeCustomizedBlindDefinition } from '../data/customProductTemplates';
import { sanitizeAllowedCatalogs } from '../utils/catalogAccess';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  handleFirestoreError,
  isTransientFirestoreOfflineError,
} from '../firebase';
import { apiRequest } from '../api';
import type {
  AccountStatus,
  AdminEmailEntry,
  AttachmentStatus,
  ConfiguredLineItem,
  CustomProductDefinition,
  DispatchPhotoRecord,
  CustomProductField,
  CustomerLead,
  CustomerLeadSource,
  CustomerLeadStatus,
  DealerAccount,
  DealerEmailMember,
  DealerPhoneMember,
  DealerTier,
  NotificationRecord,
  OrderAttachmentRecord,
  OrderItemRecord,
  OrderRecord,
  OrderStatus,
  PaymentTerms,
  QuoteStatus,
  SavedDeliveryAddress,
  TransportSettings,
  GstSlab,
} from '../types';
import { generateSafeId } from '../utils/formatters';

export function toFirestoreEmailKey(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/@/g, '_AT_')
    .replace(/\./g, '_DOT_')
    .replace(/[^a-z0-9_-]/g, '_');
}

export function normalizeEmail(raw?: string | null): string {
  return (raw || '').trim().toLowerCase();
}

export function normalizePhone10(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return null;
}

export function isBootstrappedAdminEmail(email?: string | null): boolean {
  const lower = normalizeEmail(email);
  return lower === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
}

export const ACCOUNT_RESET_EPOCH_MS = Date.parse('2026-12-16T10:15:00.000Z');
const FIRESTORE_PURGE_STORAGE_KEY = 'ssg_firestore_purge_v20261216_2';

function isPreResetTimestamp(val: unknown): boolean {
  if (val === null || val === undefined) return false;
  const iso = tsToIso(val, '');
  if (!iso) return false;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms) || ms <= Date.parse('2020-01-01T00:00:00.000Z')) return false;
  return ms < ACCOUNT_RESET_EPOCH_MS;
}

function tsToIso(value: unknown, fallback?: string): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string' && value.trim()) {
    return value;
  }
  return fallback ?? new Date().toISOString();
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : fallback;
  return s.slice(0, maxLen);
}

function clampNum(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function mapDealerDoc(id: string, data: Record<string, unknown>): DealerAccount {
  const dealerCode = clampStr(data.dealerCode, 40, 'AMD000');
  const discountPercent =
    typeof data.discountPercent === 'number' && Number.isFinite(data.discountPercent)
      ? clampNum(data.discountPercent, 0, 90, 0)
      : getDefaultDiscountForDealerCode(dealerCode);
  const rawGstSlab = data.gstSlab;
  const gstSlab: GstSlab =
    rawGstSlab === '5' || rawGstSlab === '9' || rawGstSlab === '18' || rawGstSlab === 'auto'
      ? rawGstSlab
      : 'auto';

  return {
    uid: clampStr(data.uid, 128, id),
    dealerCode,
    companyName: clampStr(data.companyName, 120, 'Registered Dealer'),
    contactName: clampStr(data.contactName, 100, 'Primary Buyer'),
    email: clampStr(data.email, 150, ''),
    phone: clampStr(data.phone, 40, ''),
    authorizedPhones: Array.isArray(data.authorizedPhones)
      ? (data.authorizedPhones as DealerPhoneMember[])
      : [],
    authorizedEmails: Array.isArray(data.authorizedEmails)
      ? (data.authorizedEmails as DealerEmailMember[])
      : [],
    tradeLicenseId: clampStr(data.tradeLicenseId, 60, ''),
    shippingAddress: clampStr(data.shippingAddress, 300, ''),
    savedAddresses: Array.isArray(data.savedAddresses)
      ? (data.savedAddresses as Array<Record<string, unknown>>)
          .filter((entry) => entry && typeof entry === 'object' && typeof entry.address === 'string')
          .slice(0, 15)
          .map((entry) => ({
            id: clampStr(entry.id, 60) || generateSafeId('ADDR'),
            label: clampStr(entry.label, 60) || 'Site Address',
            address: clampStr(entry.address, 300),
            addedAt: clampStr(entry.addedAt, 60) || new Date().toISOString(),
          }))
          .filter((entry) => entry.address.length >= 3)
      : [],
    accountStatus: (data.accountStatus as AccountStatus) || 'review',
    paymentTerms: data.paymentTerms === 'Net-60' ? 'Net-60' : 'Prepaid',
    creditLimit: clampNum(data.creditLimit, 0, 10000000, 0),
    committedBalance: clampNum(data.committedBalance, 0, 10000000, 0),
    tier:
      data.tier === 'Trade Preferred' || data.tier === 'Commercial Partner'
        ? data.tier
        : 'Trade Standard',
    discountPercent,
    gstSlab,
    defaultCourierCharge:
      typeof data.defaultCourierCharge === 'number' && Number.isFinite(data.defaultCourierCharge)
        ? clampNum(data.defaultCourierCharge, 0, 100000, 0)
        : undefined,
    ...(sanitizeAllowedCatalogs(data.allowedCatalogs) !== undefined
      ? { allowedCatalogs: sanitizeAllowedCatalogs(data.allowedCatalogs) }
      : {}),
    approvedAt: clampStr(data.approvedAt, 60, '') || undefined,
    approvedBy: clampStr(data.approvedBy, 150, '') || undefined,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapOrderDoc(id: string, data: Record<string, unknown>): OrderRecord {
  const rawGstSlab = data.gstSlab;
  const gstSlab: GstSlab | undefined =
    rawGstSlab === '5' || rawGstSlab === '9' || rawGstSlab === '18' || rawGstSlab === 'auto'
      ? rawGstSlab
      : undefined;

  return {
    id,
    orderNumber: clampStr(data.orderNumber, 40, id),
    dealerId: clampStr(data.dealerId, 128, ''),
    dealerCode: clampStr(data.dealerCode, 40, ''),
    dealerCompany: clampStr(data.dealerCompany, 120, ''),
    dealerEmail: clampStr(data.dealerEmail, 150, ''),
    poNumber: clampStr(data.poNumber, 60, ''),
    projectRef: clampStr(data.projectRef, 120, ''),
    requestedDeliveryDate: clampStr(data.requestedDeliveryDate, 30, ''),
    paymentTerms: data.paymentTerms === 'Net-60' ? 'Net-60' : 'Prepaid',
    paymentDeferred: Boolean(data.paymentDeferred),
    status: (data.status as OrderStatus) || 'submitted',
    itemCount: clampNum(data.itemCount, 1, 300, 1),
    totalUnits: clampNum(data.totalUnits, 1, 50000, 1),
    totalSqFt: clampNum(data.totalSqFt, 0, 1000000, 0),
    shadeSummary: clampStr(data.shadeSummary, 240, ''),
    wholesaleTotal: clampNum(data.wholesaleTotal, 0, 100000000, 0),
    gst5Taxable: clampNum(data.gst5Taxable, 0, 100000000, 0),
    gst5Amount: clampNum(data.gst5Amount, 0, 100000000, 0),
    gst9Taxable:
      typeof data.gst9Taxable === 'number'
        ? clampNum(data.gst9Taxable, 0, 100000000, 0)
        : undefined,
    gst9Amount:
      typeof data.gst9Amount === 'number'
        ? clampNum(data.gst9Amount, 0, 100000000, 0)
        : undefined,
    gst18Taxable: clampNum(data.gst18Taxable, 0, 100000000, 0),
    gst18Amount: clampNum(data.gst18Amount, 0, 100000000, 0),
    gstTotal: clampNum(data.gstTotal, 0, 100000000, 0),
    grandTotal: clampNum(data.grandTotal, 0, 100000000, 0),
    totalWeightKg: clampNum(data.totalWeightKg, 0, 1000000, 0),
    chargeableWeightKg: clampNum(data.chargeableWeightKg, 0, 1000000, 0),
    transportCharge: clampNum(data.transportCharge, 0, 1000000, 0),
    manualCourierCharge:
      typeof data.manualCourierCharge === 'number' && Number.isFinite(data.manualCourierCharge)
        ? clampNum(data.manualCourierCharge, 0, 100000, 0)
        : undefined,
    summaryPreview: clampStr(data.summaryPreview, 240, ''),
    shippingAddress: clampStr(data.shippingAddress, 300, ''),
    notes: clampStr(data.notes, 500, ''),
    dispatchCarrier: clampStr(data.dispatchCarrier, 80, ''),
    trackingNumber: clampStr(data.trackingNumber, 80, ''),
    estimatedDispatchDate: clampStr(data.estimatedDispatchDate, 30, ''),
    crateCount: clampNum(data.crateCount, 0, 1000, 0),
    gstSlab,
    requestedAdditionalDiscountPercent:
      typeof data.requestedAdditionalDiscountPercent === 'number'
        ? clampNum(data.requestedAdditionalDiscountPercent, 0, 50, 0)
        : undefined,
    requestedAdditionalDiscountNote:
      typeof data.requestedAdditionalDiscountNote === 'string'
        ? clampStr(data.requestedAdditionalDiscountNote, 300, '')
        : undefined,
    additionalDiscountPercent:
      typeof data.additionalDiscountPercent === 'number'
        ? clampNum(data.additionalDiscountPercent, 0, 90, 0)
        : undefined,
    additionalDiscountAmount:
      typeof data.additionalDiscountAmount === 'number'
        ? clampNum(data.additionalDiscountAmount, 0, 100000000, 0)
        : undefined,
    quoteStatus:
      data.quoteStatus === 'pending_customer' ||
      data.quoteStatus === 'accepted' ||
      data.quoteStatus === 'rejected' ||
      data.quoteStatus === 'none'
        ? (data.quoteStatus as QuoteStatus)
        : undefined,
    quoteAdditionalDiscountPercent:
      typeof data.quoteAdditionalDiscountPercent === 'number'
        ? clampNum(data.quoteAdditionalDiscountPercent, 0, 90, 0)
        : undefined,
    quoteMessage:
      typeof data.quoteMessage === 'string'
        ? clampStr(data.quoteMessage, 300, '')
        : undefined,
    quoteSentAt:
      typeof data.quoteSentAt === 'string' ? clampStr(data.quoteSentAt, 60, '') : undefined,
    quoteRespondedAt:
      typeof data.quoteRespondedAt === 'string'
        ? clampStr(data.quoteRespondedAt, 60, '')
        : undefined,
    hasAttachmentPhoto: Boolean(data.hasAttachmentPhoto),
    attachmentStatus:
      data.attachmentStatus === 'pending' ||
      data.attachmentStatus === 'confirmed' ||
      data.attachmentStatus === 'unclear' ||
      data.attachmentStatus === 'none'
        ? (data.attachmentStatus as AttachmentStatus)
        : undefined,
    attachmentAdminNote:
      typeof data.attachmentAdminNote === 'string'
        ? clampStr(data.attachmentAdminNote, 300, '')
        : undefined,
    revisionNumber:
      typeof data.revisionNumber === 'number'
        ? clampNum(data.revisionNumber, 0, 100, 0)
        : undefined,
    revisedAt:
      typeof data.revisedAt === 'string' ? clampStr(data.revisedAt, 60, '') : undefined,
    hasDispatchPhoto: data.hasDispatchPhoto === true ? true : undefined,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapOrderItemDoc(id: string, data: Record<string, unknown>): OrderItemRecord {
  const rawGstRate = Number(data.blindGstRate);
  const blindGstRate: 5 | 9 | 18 = rawGstRate === 18 ? 18 : rawGstRate === 9 ? 9 : 5;

  return {
    id,
    dealerId: clampStr(data.dealerId, 128, ''),
    roomTag: clampStr(data.roomTag, 80, ''),
    shadeType: clampStr(data.shadeType, 60, ''),
    productId: clampStr(data.productId, 80, '') || undefined,
    productName: clampStr(data.productName, 120, ''),
    materialName: clampStr(data.materialName, 120, ''),
    materialCode: clampStr(data.materialCode, 40, ''),
    swatchHex: clampStr(data.swatchHex, 20, '#64748B'),
    unitSystem: data.unitSystem === 'cm' ? 'cm' : 'in',
    width: clampNum(data.width, 0.1, 2000, 48),
    height: clampNum(data.height, 0, 2000, 0),
    widthInches: clampNum(data.widthInches, 6, 400, 48),
    heightInches: clampNum(data.heightInches, 0, 400, 0),
    areaSqFt: clampNum(data.areaSqFt, 0, 2000, 0),
    withPelmet: Boolean(data.withPelmet),
    pelmetType: clampStr(data.pelmetType, 80, 'Standard'),
    mountType: data.mountType === 'Outside Mount' ? 'Outside Mount' : 'Inside Mount',
    controlSide:
      data.controlSide === 'Left' || data.controlSide === 'Motorized'
        ? data.controlSide
        : 'Right',
    mechanismSide: data.mechanismSide === 'Left' ? 'Left' : 'Right',
    calculatedMoq: clampNum(data.calculatedMoq, 1, 100, 1),
    quantity: clampNum(data.quantity, 1, 10000, 1),
    rrpUnitPrice: clampNum(data.rrpUnitPrice, 0, 1000000, 0),
    discountPercent: clampNum(data.discountPercent, 0, 90, 0),
    unitWholesalePrice: clampNum(data.unitWholesalePrice, 0, 1000000, 0),
    lineTotal: clampNum(data.lineTotal, 0, 100000000, 0),
    blindGstRate,
    blindGstAmount: clampNum(data.blindGstAmount, 0, 10000000, 0),
    motorUnitPrice: clampNum(data.motorUnitPrice, 0, 100000, 0),
    motorGstAmount: clampNum(data.motorGstAmount, 0, 10000000, 0),
    gstAmount: clampNum(data.gstAmount, 0, 10000000, 0),
    lineTotalWithGst: clampNum(data.lineTotalWithGst, 0, 100000000, 0),
    unitWeightGrams: clampNum(data.unitWeightGrams, 0, 100000, 0),
    lineWeightKg: clampNum(data.lineWeightKg, 0, 100000, 0),
    splitParts: ([1, 2, 3, 4].includes(Number(data.splitParts))
      ? Number(data.splitParts)
      : 1) as 1 | 2 | 3 | 4,
    windowQuantity: clampNum(data.windowQuantity, 1, 10000, 1),
    windowWidth: clampNum(data.windowWidth, 0, 2000, 0),
    windowWidthInches: clampNum(data.windowWidthInches, 0, 500, 0),
    remoteType:
      data.remoteType === 'single' ||
      data.remoteType === 'dual' ||
      data.remoteType === 'multi'
        ? data.remoteType
        : 'none',
    customSpecsText:
      typeof data.customSpecsText === 'string'
        ? clampStr(data.customSpecsText, 400, '')
        : undefined,
    customDesignLink:
      typeof data.customDesignLink === 'string'
        ? clampStr(data.customDesignLink, 300, '')
        : undefined,
    createdAt: tsToIso(data.createdAt),
  };
}

// ---------------------------------------------------------------------------
// Admin Verification & Email Allowlist
// ---------------------------------------------------------------------------

export async function checkIsAdminUser(_uid: string, email?: string | null): Promise<boolean> {
  const normalized = normalizeEmail(email);
  if (isBootstrappedAdminEmail(normalized)) return true;

  if (normalized) {
    const key = toFirestoreEmailKey(normalized);
    try {
      const snap = await getDoc(doc(db, 'adminEmails', key));
      if (
        snap.exists() &&
        normalizeEmail(snap.data()?.email) === normalized &&
        !isPreResetTimestamp(snap.data()?.createdAt)
      ) {
        return true;
      }
    } catch {
      // Non-admin users won't match doc or will continue cleanly
    }
  }

  return false;
}

export async function fetchAllowedAdminEmails(): Promise<AdminEmailEntry[]> {
  const path = 'adminEmails';
  const bootstrapList: AdminEmailEntry[] = [
    {
      email: BOOTSTRAPPED_ADMIN_EMAIL,
      label: 'Owner / Primary Admin (SSG Blindkraft)',
      source: 'bootstrap',
      addedAt: 'System Default',
    },
  ];
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    const seen = new Set(bootstrapList.map((e) => e.email.toLowerCase()));
    const panelEntries: AdminEmailEntry[] = [];
    for (const d of snap.docs) {
      const data = d.data();
      if (isPreResetTimestamp(data.createdAt)) continue;
      const email = normalizeEmail(data.email);
      if (!email || seen.has(email)) continue;
      seen.add(email);
      panelEntries.push({
        email,
        label: clampStr(data.label, 80, 'Authorized Admin'),
        source: data.source === 'bootstrap' ? 'bootstrap' : 'panel',
        addedAt: clampStr(data.addedAt, 60, '') || tsToIso(data.createdAt),
      });
    }
    return [...bootstrapList, ...panelEntries];
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addAllowedAdminEmail(
  emailInput: string,
  labelInput: string
): Promise<AdminEmailEntry[]> {
  const email = normalizeEmail(emailInput);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Enter a valid Gmail / Google email address.');
  }
  const key = toFirestoreEmailKey(email);
  const path = `adminEmails/${key}`;
  try {
    await setDoc(doc(db, 'adminEmails', key), {
      email: clampStr(email, 150),
      label: clampStr(labelInput, 80, 'Authorized Admin') || 'Authorized Admin',
      source: 'panel',
      addedAt: new Date().toISOString(),
      createdAt: serverTimestamp(),
    });
    return fetchAllowedAdminEmails();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function removeAllowedAdminEmail(emailInput: string): Promise<AdminEmailEntry[]> {
  const email = normalizeEmail(emailInput);
  if (isBootstrappedAdminEmail(email)) {
    throw new Error('Primary owner Admin email cannot be removed.');
  }
  const key = toFirestoreEmailKey(email);
  const path = `adminEmails/${key}`;
  try {
    await deleteDoc(doc(db, 'adminEmails', key));
    return fetchAllowedAdminEmails();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function purgePreResetAccountsFromFirestore(): Promise<void> {
  if (!auth.currentUser || !isBootstrappedAdminEmail(auth.currentUser.email)) return;
  try {
    if (window.localStorage.getItem(FIRESTORE_PURGE_STORAGE_KEY) === 'done') return;
  } catch {
    // Ignore storage read errors
  }

  try {
    const [dealersSnap, invitesSnap, adminEmailsSnap] = await Promise.all([
      getDocs(query(collection(db, 'dealers'), limit(300))),
      getDocs(query(collection(db, 'dealerInvites'), limit(300))),
      getDocs(query(collection(db, 'adminEmails'), limit(200))),
    ]);

    const deletions: Array<Promise<unknown>> = [];
    for (const d of dealersSnap.docs) {
      if (isPreResetTimestamp(d.data()?.createdAt)) {
        deletions.push(deleteDoc(d.ref).catch(() => null));
      }
    }
    for (const d of invitesSnap.docs) {
      if (isPreResetTimestamp(d.data()?.createdAt)) {
        deletions.push(deleteDoc(d.ref).catch(() => null));
      }
    }
    for (const d of adminEmailsSnap.docs) {
      const email = normalizeEmail(d.data()?.email);
      if (!isBootstrappedAdminEmail(email) && isPreResetTimestamp(d.data()?.createdAt)) {
        deletions.push(deleteDoc(d.ref).catch(() => null));
      }
    }

    if (deletions.length > 0) {
      await Promise.allSettled(deletions);
    }

    try {
      window.localStorage.setItem(FIRESTORE_PURGE_STORAGE_KEY, 'done');
    } catch {
      // Ignore storage write errors
    }
  } catch {
    // Retry on next admin sign-in if network/permission check fails transiently
  }
}

function sanitizeFirestoreId(raw: string, fallback = 'DEALER'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return cleaned || fallback;
}

function buildFirestoreDealerCreatePayload(
  dealer: DealerAccount,
  fallbackUid: string,
  approvedByEmail: string
): Record<string, unknown> {
  const nowIso = new Date().toISOString();
  const safeUid = sanitizeFirestoreId(dealer.uid || fallbackUid);
  const phoneDigits = String(dealer.phone || '').replace(/\D/g, '').slice(-10);
  const rawEmail = normalizeEmail(dealer.email || '');
  const safeEmail =
    rawEmail.length >= 3 && rawEmail.includes('@')
      ? clampStr(rawEmail, 150)
      : clampStr(`${phoneDigits || safeUid.toLowerCase()}@phone.ssgblinds.local`, 150);
  const rawCode = String(dealer.dealerCode || '')
    .trim()
    .toUpperCase();
  const safeCode = clampStr(rawCode.length >= 2 ? rawCode : `AMD${phoneDigits.slice(-4) || '001'}`, 40);
  const rawCompany = String(dealer.companyName || '').trim();
  const safeCompany = clampStr(rawCompany.length >= 2 ? rawCompany : 'Registered Dealer', 120);
  const rawContact = String(dealer.contactName || '').trim();
  const safeContact = clampStr(rawContact.length >= 2 ? rawContact : safeCompany, 100);
  const rawStatus = String(dealer.accountStatus || 'review');
  const safeStatus: AccountStatus =
    rawStatus === 'approved' || rawStatus === 'suspended' ? rawStatus : 'review';
  const safeTier =
    dealer.tier === 'Trade Preferred' || dealer.tier === 'Commercial Partner'
      ? dealer.tier
      : 'Trade Standard';
  const safePaymentTerms = dealer.paymentTerms === 'Net-60' ? 'Net-60' : 'Prepaid';
  const safeGstSlab: GstSlab =
    dealer.gstSlab === '5' || dealer.gstSlab === '9' || dealer.gstSlab === '18'
      ? dealer.gstSlab
      : 'auto';

  const authPhones = Array.isArray(dealer.authorizedPhones)
    ? dealer.authorizedPhones
        .filter((p) => p && typeof p === 'object')
        .slice(0, 25)
    : [];
  const authEmails = Array.isArray(dealer.authorizedEmails)
    ? dealer.authorizedEmails
        .filter((e) => e && typeof e === 'object')
        .slice(0, 25)
    : [];

  const savedAddresses = Array.isArray(dealer.savedAddresses)
    ? dealer.savedAddresses
        .filter((entry) => entry && typeof entry === 'object' && typeof entry.address === 'string')
        .slice(0, 15)
        .map((entry) => ({
          id: clampStr(entry.id, 60) || generateSafeId('ADDR'),
          label: clampStr(entry.label, 60) || 'Site Address',
          address: clampStr(entry.address, 300),
          addedAt: clampStr(entry.addedAt, 60) || nowIso,
        }))
        .filter((entry) => entry.address.length >= 3)
    : [];

  return {
    uid: safeUid,
    dealerCode: safeCode,
    companyName: safeCompany,
    contactName: safeContact,
    email: safeEmail,
    phone: clampStr(dealer.phone || '', 40),
    authorizedPhones: authPhones,
    authorizedEmails: authEmails,
    tradeLicenseId: clampStr((dealer.tradeLicenseId || '').toUpperCase(), 60),
    shippingAddress: clampStr(dealer.shippingAddress || '', 300),
    ...(savedAddresses.length > 0 ? { savedAddresses } : {}),
    accountStatus: safeStatus,
    paymentTerms: safePaymentTerms,
    creditLimit: clampNum(dealer.creditLimit, 0, 10000000, 0),
    committedBalance: clampNum(dealer.committedBalance, 0, 10000000, 0),
    tier: safeTier,
    discountPercent: clampNum(dealer.discountPercent, 0, 90, 0),
    gstSlab: safeGstSlab,
    ...(typeof dealer.defaultCourierCharge === 'number' &&
    Number.isFinite(dealer.defaultCourierCharge)
      ? {
          defaultCourierCharge: Number(
            clampNum(dealer.defaultCourierCharge, 0, 100000, 0).toFixed(2)
          ),
        }
      : {}),
    ...(sanitizeAllowedCatalogs(dealer.allowedCatalogs) !== undefined
      ? { allowedCatalogs: sanitizeAllowedCatalogs(dealer.allowedCatalogs) }
      : {}),
    approvedAt: clampStr(dealer.approvedAt || (safeStatus === 'approved' ? nowIso : ''), 60),
    approvedBy: clampStr(
      dealer.approvedBy || (safeStatus === 'approved' ? approvedByEmail : ''),
      150
    ),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export async function adminMirrorDealerToFirestore(dealer: DealerAccount): Promise<boolean> {
  if (!auth.currentUser || !dealer?.uid) return false;
  const safeUid = sanitizeFirestoreId(dealer.uid);
  try {
    const ref = doc(db, 'dealers', safeUid);
    const existing = await getDoc(ref).catch(() => null);
    let wrote = false;
    if (!existing || !existing.exists()) {
      const payload = buildFirestoreDealerCreatePayload(
        { ...dealer, uid: safeUid },
        safeUid,
        normalizeEmail(auth.currentUser.email) || BOOTSTRAPPED_ADMIN_EMAIL
      );
      await setDoc(ref, payload);
      wrote = true;
    }

    const email = normalizeEmail(dealer.email || '');
    if (
      email &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
      !email.endsWith('@phone.ssgblinds.local')
    ) {
      const inviteKey = toFirestoreEmailKey(email);
      const inviteRef = doc(db, 'dealerInvites', inviteKey);
      const inviteSnap = await getDoc(inviteRef).catch(() => null);
      if (!inviteSnap || !inviteSnap.exists()) {
        const cleanCode = clampStr(
          (dealer.dealerCode || 'AMD001').toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
          40
        );
        const rawStatus = String(dealer.accountStatus || 'review');
        const safeStatus: AccountStatus =
          rawStatus === 'approved' || rawStatus === 'suspended' ? rawStatus : 'review';
        await setDoc(inviteRef, {
          dealerCode: cleanCode.length >= 2 ? cleanCode : 'AMD001',
          companyName: clampStr(dealer.companyName || 'Registered Dealer', 120),
          contactName: clampStr(dealer.contactName || dealer.companyName || 'Primary Buyer', 100),
          email: clampStr(email, 150),
          phone: clampStr(dealer.phone || '', 40),
          tradeLicenseId: clampStr((dealer.tradeLicenseId || '').toUpperCase(), 60),
          shippingAddress: clampStr(dealer.shippingAddress || '', 300),
          accountStatus: safeStatus,
          paymentTerms: dealer.paymentTerms === 'Net-60' ? 'Net-60' : 'Prepaid',
          tier:
            dealer.tier === 'Trade Preferred' || dealer.tier === 'Commercial Partner'
              ? dealer.tier
              : 'Trade Standard',
          discountPercent: clampNum(dealer.discountPercent, 0, 90, 0),
          gstSlab:
            dealer.gstSlab === '5' || dealer.gstSlab === '9' || dealer.gstSlab === '18'
              ? dealer.gstSlab
              : 'auto',
          ...(typeof dealer.defaultCourierCharge === 'number' &&
          Number.isFinite(dealer.defaultCourierCharge)
            ? {
                defaultCourierCharge: Number(
                  clampNum(dealer.defaultCourierCharge, 0, 100000, 0).toFixed(2)
                ),
              }
            : {}),
          ...(sanitizeAllowedCatalogs(dealer.allowedCatalogs) !== undefined
            ? { allowedCatalogs: sanitizeAllowedCatalogs(dealer.allowedCatalogs) }
            : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch(() => null);
      }
    }
    return wrote;
  } catch (err) {
    console.warn(`Firestore mirror skipped for dealer ${safeUid}:`, err);
    return false;
  }
}

export async function ensureAdminPreviewDealer(
  uid: string,
  email: string
): Promise<DealerAccount> {
  const nowIso = new Date().toISOString();
  const normalizedEmail = clampStr(normalizeEmail(email) || BOOTSTRAPPED_ADMIN_EMAIL, 150);

  // Return existing saved Admin dealer profile so Admin's own discount/details persist permanently
  try {
    const ref = doc(db, 'dealers', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      if (!isPreResetTimestamp(data.createdAt)) {
        return mapDealerDoc(snap.id, data);
      }
    }

    const initialPayload = {
      uid,
      dealerCode: 'ADMIN-PREVIEW',
      companyName: 'SSG Admin Portal Preview',
      contactName: 'SSG Operations Admin',
      email: normalizedEmail,
      phone: '',
      authorizedPhones: [],
      authorizedEmails: [
        {
          email: normalizedEmail,
          name: 'Admin Preview',
          role: 'primary',
          addedAt: nowIso,
        },
      ],
      tradeLicenseId: 'SSG-ADMIN-PREVIEW',
      shippingAddress: 'SSG Manufacturing Plant, Ahmedabad, Gujarat 380015',
      accountStatus: 'approved',
      paymentTerms: 'Prepaid',
      creditLimit: 0,
      committedBalance: 0,
      tier: 'Trade Standard',
      discountPercent: 50,
      gstSlab: 'auto',
      approvedAt: nowIso,
      approvedBy: normalizedEmail,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, initialPayload);
    const createdSnap = await getDoc(ref).catch(() => null);
    if (createdSnap && createdSnap.exists()) {
      return mapDealerDoc(createdSnap.id, createdSnap.data());
    }
  } catch (err) {
    console.warn('Admin preview dealer persistence fallback:', err);
  }

  return {
    uid,
    dealerCode: 'ADMIN-PREVIEW',
    companyName: 'SSG Admin Portal Preview',
    contactName: 'SSG Operations Admin',
    email: normalizedEmail,
    phone: '',
    authorizedPhones: [],
    authorizedEmails: normalizedEmail
      ? [
          {
            email: normalizedEmail,
            name: 'Admin Preview',
            role: 'primary',
            addedAt: nowIso,
          },
        ]
      : [],
    tradeLicenseId: 'SSG-ADMIN-PREVIEW',
    shippingAddress: 'SSG Manufacturing Plant, Ahmedabad, Gujarat 380015',
    accountStatus: 'approved',
    paymentTerms: 'Prepaid',
    creditLimit: 0,
    committedBalance: 0,
    tier: 'Trade Standard',
    discountPercent: 50,
    gstSlab: 'auto',
    approvedAt: nowIso,
    approvedBy: normalizedEmail,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

// ---------------------------------------------------------------------------
// Dealer Accounts & Pre-Approved Invites
// ---------------------------------------------------------------------------

export async function fetchDealerProfile(uid: string): Promise<DealerAccount | null> {
  const path = `dealers/${uid}`;
  try {
    const ref = doc(db, 'dealers', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data();
    if (isPreResetTimestamp(data.createdAt)) {
      return null;
    }
    return mapDealerDoc(snap.id, data);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export interface DealerInviteRecord {
  dealerCode: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  tradeLicenseId: string;
  shippingAddress: string;
  accountStatus: AccountStatus;
  paymentTerms: PaymentTerms;
  tier: DealerTier;
  discountPercent: number;
  gstSlab?: GstSlab;
  defaultCourierCharge?: number;
  allowedCatalogs?: string[];
  createdAt: string;
  updatedAt: string;
}

export async function fetchDealerInviteByEmail(
  emailInput: string
): Promise<DealerInviteRecord | null> {
  const email = normalizeEmail(emailInput);
  if (!email) return null;
  const key = toFirestoreEmailKey(email);
  try {
    const snap = await getDoc(doc(db, 'dealerInvites', key));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (isPreResetTimestamp(data.createdAt)) return null;
    const rawGstSlab = data.gstSlab;
    const gstSlab: GstSlab =
      rawGstSlab === '5' || rawGstSlab === '9' || rawGstSlab === '18' || rawGstSlab === 'auto'
        ? rawGstSlab
        : 'auto';
    return {
      dealerCode: clampStr(data.dealerCode, 40),
      companyName: clampStr(data.companyName, 120),
      contactName: clampStr(data.contactName, 100),
      email: clampStr(data.email, 150),
      phone: clampStr(data.phone, 40),
      tradeLicenseId: clampStr(data.tradeLicenseId, 60),
      shippingAddress: clampStr(data.shippingAddress, 300),
      accountStatus: (data.accountStatus as AccountStatus) || 'approved',
      paymentTerms: data.paymentTerms === 'Net-60' ? 'Net-60' : 'Prepaid',
      tier:
        data.tier === 'Trade Preferred' || data.tier === 'Commercial Partner'
          ? data.tier
          : 'Trade Standard',
      discountPercent: clampNum(data.discountPercent, 0, 90, 0),
      gstSlab,
      defaultCourierCharge:
        typeof data.defaultCourierCharge === 'number' && Number.isFinite(data.defaultCourierCharge)
          ? clampNum(data.defaultCourierCharge, 0, 100000, 0)
          : undefined,
      ...(sanitizeAllowedCatalogs(data.allowedCatalogs) !== undefined
        ? { allowedCatalogs: sanitizeAllowedCatalogs(data.allowedCatalogs) }
        : {}),
      createdAt: tsToIso(data.createdAt),
      updatedAt: tsToIso(data.updatedAt),
    };
  } catch {
    return null;
  }
}

const inFlightDealerClaims = new Map<string, Promise<DealerAccount>>();
const inFlightDealerSignups = new Map<string, Promise<DealerAccount>>();

export async function claimDealerFromInvite(
  uid: string,
  emailInput: string,
  displayName: string,
  invite: DealerInviteRecord
): Promise<DealerAccount> {
  const inflight = inFlightDealerClaims.get(uid);
  if (inflight) return inflight;

  const task = (async (): Promise<DealerAccount> => {
    const email = normalizeEmail(emailInput);
    const path = `dealers/${uid}`;
    const nowIso = new Date().toISOString();
    const cleanPhone = normalizePhone10(invite.phone) || clampStr(invite.phone, 40);
    const rawCode = clampStr(invite.dealerCode.toUpperCase(), 40);
    const safeDealerCode = rawCode.length >= 2 ? rawCode : 'AMD100';
    const rawCompany = clampStr(invite.companyName, 120);
    const safeCompany = rawCompany.length >= 2 ? rawCompany : 'Registered Business';
    const rawContact = clampStr(invite.contactName || displayName, 100);
    const safeContact =
      rawContact.length >= 2
        ? rawContact
        : safeCompany.length >= 2
          ? safeCompany
          : 'Primary Buyer';

    try {
      const ref = doc(db, 'dealers', uid);
      const existingSnap = await getDoc(ref).catch(() => null);
      if (existingSnap && existingSnap.exists()) {
        const existingData = existingSnap.data();
        if (!isPreResetTimestamp(existingData?.createdAt)) {
          if (existingData?.accountStatus === 'approved') {
            return mapDealerDoc(existingSnap.id, existingData);
          }
          if (existingData?.accountStatus === 'suspended') {
            throw new Error('This customer account has been suspended by Admin.');
          }
        }
        await deleteDoc(ref);
      }

      await setDoc(ref, {
        uid,
        dealerCode: safeDealerCode,
        companyName: safeCompany,
        contactName: safeContact,
        email: clampStr(email, 150),
        phone: cleanPhone,
        authorizedPhones: cleanPhone
          ? [
              {
                phone: cleanPhone,
                name: safeContact.slice(0, 80),
                role: 'primary',
                addedAt: nowIso,
              },
            ]
          : [],
        authorizedEmails: [
          {
            email,
            name: safeContact.slice(0, 80),
            role: 'primary',
            addedAt: nowIso,
          },
        ],
        tradeLicenseId: clampStr(invite.tradeLicenseId, 60),
        shippingAddress: clampStr(invite.shippingAddress, 300),
        accountStatus: invite.accountStatus,
        paymentTerms: invite.paymentTerms,
        creditLimit: 0,
        committedBalance: 0,
        tier: invite.tier,
        discountPercent: clampNum(invite.discountPercent, 0, 90, 0),
        gstSlab: invite.gstSlab || 'auto',
        ...(typeof invite.defaultCourierCharge === 'number' &&
        Number.isFinite(invite.defaultCourierCharge)
          ? { defaultCourierCharge: clampNum(invite.defaultCourierCharge, 0, 100000, 0) }
          : {}),
        ...(sanitizeAllowedCatalogs(invite.allowedCatalogs) !== undefined
          ? { allowedCatalogs: sanitizeAllowedCatalogs(invite.allowedCatalogs) }
          : {}),
        approvedAt: invite.accountStatus === 'approved' ? nowIso : '',
        approvedBy: invite.accountStatus === 'approved' ? BOOTSTRAPPED_ADMIN_EMAIL : '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const created = await fetchDealerProfile(uid);
      if (!created) throw new Error('Unable to read created dealer profile.');
      return created;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  })();

  inFlightDealerClaims.set(uid, task);
  try {
    return await task;
  } finally {
    inFlightDealerClaims.delete(uid);
  }
}

export async function submitNewDealerSignup(params: {
  uid: string;
  email: string;
  contactName: string;
  dealerCode: string;
  companyName: string;
  phone: string;
  gstNo?: string;
  address?: string;
}): Promise<DealerAccount> {
  const email = normalizeEmail(params.email);
  const cleanPhone = normalizePhone10(params.phone);
  if (!cleanPhone) {
    throw new Error('Please enter a valid 10-digit mobile number.');
  }
  const cleanCode = params.dealerCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (cleanCode.length < 3) {
    throw new Error('Unique Code must be at least 3 characters (e.g. AMD123).');
  }
  const cleanCompany = clampStr(params.companyName, 120);
  if (cleanCompany.length < 2) {
    throw new Error('Please enter your Firm / Business Name.');
  }
  const rawContact = clampStr(params.contactName, 100);
  const cleanContact = rawContact.length >= 2 ? rawContact : cleanCompany;
  const cleanGst = clampStr((params.gstNo || '').toUpperCase(), 60);
  const cleanAddress = clampStr(params.address || '', 300);

  const inflight = inFlightDealerSignups.get(params.uid);
  if (inflight) return inflight;

  const task = (async (): Promise<DealerAccount> => {
    const nowIso = new Date().toISOString();
    const path = `dealers/${params.uid}`;
    try {
      const ref = doc(db, 'dealers', params.uid);
      const existingSnap = await getDoc(ref).catch(() => null);
      if (existingSnap && existingSnap.exists()) {
        const existingData = existingSnap.data();
        if (!isPreResetTimestamp(existingData?.createdAt)) {
          if (existingData?.accountStatus === 'approved') {
            return mapDealerDoc(existingSnap.id, existingData);
          }
          if (existingData?.accountStatus === 'suspended') {
            throw new Error('This customer account has been suspended by Admin.');
          }
          if (existingData?.accountStatus === 'review' && existingData?.dealerCode === clampStr(cleanCode, 40)) {
            await updateDoc(ref, {
              companyName: cleanCompany,
              contactName: cleanContact,
              phone: cleanPhone,
              authorizedPhones: [
                {
                  phone: cleanPhone,
                  name: cleanContact.slice(0, 80),
                  role: 'primary',
                  addedAt: nowIso,
                },
              ],
              authorizedEmails: [
                {
                  email,
                  name: cleanContact.slice(0, 80),
                  role: 'primary',
                  addedAt: nowIso,
                },
              ],
              ...(cleanGst ? { tradeLicenseId: cleanGst } : {}),
              ...(cleanAddress ? { shippingAddress: cleanAddress } : {}),
              updatedAt: serverTimestamp(),
            });
            const updated = await fetchDealerProfile(params.uid);
            return updated || mapDealerDoc(existingSnap.id, existingData);
          }
        }
        await deleteDoc(ref);
      }

      await setDoc(ref, {
        uid: params.uid,
        dealerCode: clampStr(cleanCode, 40),
        companyName: cleanCompany,
        contactName: cleanContact,
        email: clampStr(email, 150),
        phone: cleanPhone,
        authorizedPhones: [
          {
            phone: cleanPhone,
            name: cleanContact.slice(0, 80),
            role: 'primary',
            addedAt: nowIso,
          },
        ],
        authorizedEmails: [
          {
            email,
            name: cleanContact.slice(0, 80),
            role: 'primary',
            addedAt: nowIso,
          },
        ],
        tradeLicenseId: cleanGst,
        shippingAddress: cleanAddress,
        accountStatus: 'review',
        paymentTerms: 'Prepaid',
        creditLimit: 0,
        committedBalance: 0,
        tier: 'Trade Standard',
        discountPercent: 0,
        approvedAt: '',
        approvedBy: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const created = await fetchDealerProfile(params.uid);
      if (!created) throw new Error('Could not save signup profile.');
      return created;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  })();

  inFlightDealerSignups.set(params.uid, task);
  try {
    return await task;
  } finally {
    inFlightDealerSignups.delete(params.uid);
  }
}

export function subscribeDealerProfile(
  uid: string,
  onChange: (dealer: DealerAccount | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'dealers', uid),
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }
      onChange(mapDealerDoc(snap.id, snap.data()));
    },
    (error) => {
      console.warn('Dealer profile listener notice:', error?.message || error);
    }
  );
}

export async function updateDealerSelfProfile(
  uid: string,
  updates: {
    companyName?: string;
    contactName?: string;
    phone?: string;
    tradeLicenseId?: string;
    shippingAddress?: string;
    savedAddresses?: SavedDeliveryAddress[];
    authorizedPhones?: DealerPhoneMember[];
    authorizedEmails?: DealerEmailMember[];
  }
): Promise<DealerAccount> {
  const path = `dealers/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.companyName !== undefined) {
      payload.companyName = clampStr(updates.companyName, 120);
    }
    if (updates.contactName !== undefined) {
      payload.contactName = clampStr(updates.contactName, 100);
    }
    if (updates.phone !== undefined) {
      payload.phone = clampStr(updates.phone, 40);
    }
    if (updates.tradeLicenseId !== undefined) {
      payload.tradeLicenseId = clampStr(updates.tradeLicenseId, 60);
    }
    if (updates.shippingAddress !== undefined) {
      payload.shippingAddress = clampStr(updates.shippingAddress, 300);
    }
    if (updates.savedAddresses !== undefined) {
      payload.savedAddresses = updates.savedAddresses
        .slice(0, 15)
        .map((entry) => ({
          id: clampStr(entry.id, 60) || generateSafeId('ADDR'),
          label: clampStr(entry.label, 60) || 'Site Address',
          address: clampStr(entry.address, 300),
          addedAt: clampStr(entry.addedAt, 60) || new Date().toISOString(),
        }))
        .filter((entry) => entry.address.length >= 3);
    }
    if (updates.authorizedPhones !== undefined) {
      payload.authorizedPhones = updates.authorizedPhones.slice(0, 25);
    }
    if (updates.authorizedEmails !== undefined) {
      payload.authorizedEmails = updates.authorizedEmails.slice(0, 25);
    }
    const shouldSyncKeys =
      updates.authorizedPhones !== undefined || updates.phone !== undefined;
    let previousPhones: string[] = [];
    if (shouldSyncKeys) {
      const prevSnap = await getDoc(doc(db, 'dealers', uid)).catch(() => null);
      if (prevSnap && prevSnap.exists()) {
        const prevData = prevSnap.data();
        const prevPrimary = normalizePhone10(
          typeof prevData?.phone === 'string' ? prevData.phone : ''
        );
        if (prevPrimary) previousPhones.push(prevPrimary);
        if (Array.isArray(prevData?.authorizedPhones)) {
          for (const entry of prevData.authorizedPhones as Array<{ phone?: string }>) {
            const p = normalizePhone10(entry?.phone);
            if (p) previousPhones.push(p);
          }
        }
      }
    }
    await updateDoc(doc(db, 'dealers', uid), payload);
    const updated = await fetchDealerProfile(uid);
    if (!updated) throw new Error('Dealer account not found.');
    if (shouldSyncKeys) {
      await syncDealerPhoneKeys(updated, previousPhones);
    }
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

function normalizeDealerCodeKey(raw?: string | null): string {
  return (raw || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
}

function buildDealerPhoneKeyId(dealerCode: string, phone10: string): string {
  return `${normalizeDealerCodeKey(dealerCode)}_${phone10}`;
}

export async function syncDealerPhoneKeys(
  dealer: DealerAccount,
  previousPhones?: string[]
): Promise<void> {
  if (!auth.currentUser) return;
  const cleanCode = normalizeDealerCodeKey(dealer.dealerCode);
  const safeUid = clampStr(dealer.uid, 128);
  if (cleanCode.length < 2 || !safeUid) return;

  const activePhones = new Set<string>();
  const primaryPhone = normalizePhone10(dealer.phone);
  if (primaryPhone) activePhones.add(primaryPhone);
  for (const entry of dealer.authorizedPhones || []) {
    const p = normalizePhone10(entry?.phone);
    if (p) activePhones.add(p);
  }

  const tasks: Promise<unknown>[] = [];
  for (const phone of activePhones) {
    const keyId = buildDealerPhoneKeyId(cleanCode, phone);
    tasks.push(
      setDoc(doc(db, 'dealerPhoneKeys', keyId), {
        dealerUid: safeUid,
        dealerCode: cleanCode,
        phone,
        accountStatus:
          dealer.accountStatus === 'approved' || dealer.accountStatus === 'suspended'
            ? dealer.accountStatus
            : 'review',
        updatedAt: serverTimestamp(),
      }).catch(() => null)
    );
  }

  for (const oldPhone of previousPhones || []) {
    const normOld = normalizePhone10(oldPhone);
    if (normOld && !activePhones.has(normOld)) {
      const oldKeyId = buildDealerPhoneKeyId(cleanCode, normOld);
      tasks.push(deleteDoc(doc(db, 'dealerPhoneKeys', oldKeyId)).catch(() => null));
    }
  }

  await Promise.allSettled(tasks);
}

export async function fetchLinkedDealerProfile(memberUid: string): Promise<DealerAccount | null> {
  if (!auth.currentUser) return null;
  try {
    const linkSnap = await getDoc(doc(db, 'dealerMemberLinks', memberUid));
    if (!linkSnap.exists()) return null;
    const linkData = linkSnap.data();
    const targetDealerUid = clampStr(linkData?.dealerUid, 128);
    if (!targetDealerUid) return null;
    const dealer = await fetchDealerProfile(targetDealerUid);
    if (!dealer || dealer.accountStatus === 'suspended') return null;
    return dealer;
  } catch {
    return null;
  }
}

export async function linkMemberByAmdAndPhone(params: {
  amdCode: string;
  phone: string;
}): Promise<DealerAccount> {
  const curUser = auth.currentUser;
  if (!curUser) {
    throw new Error('Please sign in with Google first to link your account.');
  }
  const cleanCode = normalizeDealerCodeKey(params.amdCode);
  const cleanPhone = normalizePhone10(params.phone);
  if (cleanCode.length < 2) {
    throw new Error('Please enter a valid AMD Dealer Code (e.g. AMD001).');
  }
  if (!cleanPhone) {
    throw new Error('Please enter a valid 10-digit mobile number.');
  }

  const keyId = buildDealerPhoneKeyId(cleanCode, cleanPhone);
  const keySnap = await getDoc(doc(db, 'dealerPhoneKeys', keyId)).catch((err) => {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || '').toLowerCase()
        : '';
    if (code.includes('unavailable') || code.includes('offline')) {
      throw new Error('Internet connection slow. Please try again in a moment.');
    }
    throw new Error(
      `Could not check AMD Code "${cleanCode}" right now. Please try again or use Google Login.`
    );
  });

  if (!keySnap || !keySnap.exists()) {
    throw new Error(
      `AMD Code "${cleanCode}" aur Mobile "+91 ${cleanPhone}" match nahi hua. Main firm owner se apna mobile number Authorized Team mein add karwayein.`
    );
  }

  const keyData = keySnap.data();
  const dealerUid = clampStr(keyData?.dealerUid, 128);
  const accountStatus = String(keyData?.accountStatus || 'review');
  if (!dealerUid) {
    throw new Error('Firm record incomplete. Please contact SSG Admin.');
  }
  if (accountStatus === 'suspended') {
    throw new Error('This firm account has been suspended by SSG Admin.');
  }

  const email = normalizeEmail(curUser.email) || `${curUser.uid}@member.ssg`;
  await setDoc(doc(db, 'dealerMemberLinks', curUser.uid), {
    dealerUid,
    dealerCode: cleanCode,
    phone: cleanPhone,
    verifiedKeyId: keyId,
    email: clampStr(email, 150),
    updatedAt: serverTimestamp(),
  });

  const dealer = await fetchDealerProfile(dealerUid);
  if (!dealer) {
    throw new Error('Could not load firm details after linking. Please refresh and try again.');
  }
  if (dealer.accountStatus === 'suspended') {
    throw new Error('This firm account has been suspended by SSG Admin.');
  }
  return dealer;
}

export async function fetchAllDealers(): Promise<DealerAccount[]> {
  const path = 'dealers';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(300));
    const snap = await getDocs(q);
    return snap.docs
      .filter((d) => !isPreResetTimestamp(d.data()?.createdAt))
      .map((d) => mapDealerDoc(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeAllDealers(
  onChange: (dealers: DealerAccount[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'dealers'), orderBy('createdAt', 'desc'), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      onChange(
        snap.docs
          .filter((d) => !isPreResetTimestamp(d.data()?.createdAt))
          .map((d) => mapDealerDoc(d.id, d.data()))
      );
    },
    (err) => {
      if (onError) onError(err);
      else console.warn('Dealers subscription warning:', err?.message || err);
    }
  );
}

export function mergeDealersLists(
  firestoreList: DealerAccount[],
  serverList: DealerAccount[]
): DealerAccount[] {
  const byKey = new Map<string, DealerAccount>();

  const pickKey = (d: DealerAccount) => {
    const code = (d.dealerCode || '').trim().toUpperCase();
    return code || d.uid;
  };

  const pickNewer = (a: DealerAccount, b: DealerAccount): DealerAccount => {
    const tA = Date.parse(a.updatedAt || a.createdAt || '') || 0;
    const tB = Date.parse(b.updatedAt || b.createdAt || '') || 0;
    return tB >= tA ? b : a;
  };

  for (const d of firestoreList) {
    const key = pickKey(d);
    const existing = byKey.get(key);
    byKey.set(key, existing ? pickNewer(existing, d) : d);
  }
  for (const d of serverList) {
    const key = pickKey(d);
    const existing = byKey.get(key);
    byKey.set(key, existing ? pickNewer(existing, d) : d);
  }

  return Array.from(byKey.values()).sort((a, b) => {
    // Pending review requests always sorted first by newest createdAt
    if (a.accountStatus === 'review' && b.accountStatus !== 'review') return -1;
    if (b.accountStatus === 'review' && a.accountStatus !== 'review') return 1;
    const ta = Date.parse(a.createdAt || '') || 0;
    const tb = Date.parse(b.createdAt || '') || 0;
    return tb - ta;
  });
}

export function reconcileServerAndFirestoreDealer(
  fsDealer: DealerAccount | null,
  srvDealer: DealerAccount | null
): DealerAccount | null {
  if (!fsDealer) return srvDealer;
  if (!srvDealer) return fsDealer;
  const fsMs = Date.parse(fsDealer.updatedAt || fsDealer.createdAt || '') || 0;
  const srvMs = Date.parse(srvDealer.updatedAt || srvDealer.createdAt || '') || 0;
  const primary = fsMs >= srvMs ? fsDealer : srvDealer;
  const secondary = primary === fsDealer ? srvDealer : fsDealer;
  return {
    ...primary,
    savedAddresses:
      primary.savedAddresses && primary.savedAddresses.length > 0
        ? primary.savedAddresses
        : secondary.savedAddresses || [],
    authorizedPhones:
      primary.authorizedPhones && primary.authorizedPhones.length > 0
        ? primary.authorizedPhones
        : secondary.authorizedPhones || [],
    authorizedEmails:
      primary.authorizedEmails && primary.authorizedEmails.length > 0
        ? primary.authorizedEmails
        : secondary.authorizedEmails || [],
  };
}

export async function adminUpdateDealer(
  dealerId: string,
  updates: {
    accountStatus?: AccountStatus;
    tier?: DealerTier;
    paymentTerms?: PaymentTerms;
    discountPercent?: number;
    gstSlab?: GstSlab;
    defaultCourierCharge?: number | null;
    allowedCatalogs?: string[] | null;
    tradeLicenseId?: string;
    shippingAddress?: string;
    companyName?: string;
    contactName?: string;
    phone?: string;
    dealerCode?: string;
  },
  token?: string | null,
  dealerSnapshot?: DealerAccount
): Promise<DealerAccount> {
  const path = `dealers/${dealerId}`;
  let firestoreUpdated: DealerAccount | null = null;
  let serverUpdated: DealerAccount | null = null;

  if (auth.currentUser) {
    try {
      const payload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (updates.accountStatus !== undefined) {
        payload.accountStatus = updates.accountStatus;
        if (updates.accountStatus === 'approved') {
          payload.approvedAt = new Date().toISOString();
          payload.approvedBy = normalizeEmail(auth.currentUser?.email) || BOOTSTRAPPED_ADMIN_EMAIL;
        }
      }
      if (updates.tier !== undefined) payload.tier = updates.tier;
      if (updates.paymentTerms !== undefined) payload.paymentTerms = updates.paymentTerms;
      if (updates.discountPercent !== undefined) {
        payload.discountPercent = clampNum(updates.discountPercent, 0, 90, 0);
      }
      if (updates.gstSlab !== undefined) {
        payload.gstSlab = updates.gstSlab;
      }
      if (updates.defaultCourierCharge === null) {
        payload.defaultCourierCharge = deleteField();
      } else if (
        typeof updates.defaultCourierCharge === 'number' &&
        Number.isFinite(updates.defaultCourierCharge)
      ) {
        payload.defaultCourierCharge = Number(
          clampNum(updates.defaultCourierCharge, 0, 100000, 0).toFixed(2)
        );
      }
      if (updates.allowedCatalogs === null) {
        payload.allowedCatalogs = deleteField();
      } else if (Array.isArray(updates.allowedCatalogs)) {
        payload.allowedCatalogs = sanitizeAllowedCatalogs(updates.allowedCatalogs) || [];
      }
      if (updates.tradeLicenseId !== undefined) {
        payload.tradeLicenseId = clampStr(updates.tradeLicenseId.toUpperCase(), 60);
      }
      if (updates.shippingAddress !== undefined) {
        payload.shippingAddress = clampStr(updates.shippingAddress, 300);
      }
      if (updates.companyName !== undefined) {
        payload.companyName = clampStr(updates.companyName, 120);
      }
      if (updates.contactName !== undefined) {
        payload.contactName = clampStr(updates.contactName, 100);
      }
      if (updates.phone !== undefined) {
        payload.phone = clampStr(updates.phone, 40);
      }
      if (updates.dealerCode !== undefined) {
        payload.dealerCode = clampStr(updates.dealerCode.toUpperCase(), 40);
      }

      const safeDocId = sanitizeFirestoreId(dealerId);
      const ref = doc(db, 'dealers', safeDocId);
      const existingSnap = await getDoc(ref).catch(() => null);
      const updatedIds = new Set<string>();
      if (existingSnap && existingSnap.exists()) {
        await updateDoc(ref, payload);
        updatedIds.add(safeDocId);
        firestoreUpdated = await fetchDealerProfile(safeDocId);
      } else if (dealerSnapshot) {
        const basePayload = buildFirestoreDealerCreatePayload(
          { ...dealerSnapshot, uid: safeDocId },
          safeDocId,
          normalizeEmail(auth.currentUser?.email) || BOOTSTRAPPED_ADMIN_EMAIL
        );
        const upsertPayload: Record<string, unknown> = {
          ...basePayload,
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (updates.defaultCourierCharge === null) {
          delete upsertPayload.defaultCourierCharge;
        }
        if (updates.allowedCatalogs === null) {
          delete upsertPayload.allowedCatalogs;
        }
        await setDoc(ref, upsertPayload);
        updatedIds.add(safeDocId);
        firestoreUpdated = await fetchDealerProfile(safeDocId);
      }
      const targetCode = (
        dealerSnapshot?.dealerCode ||
        (existingSnap?.exists() ? String(existingSnap.data()?.dealerCode || '') : '')
      )
        .trim()
        .toUpperCase();
      if (targetCode) {
        const byCodeSnap = await getDocs(
          query(collection(db, 'dealers'), where('dealerCode', '==', targetCode), limit(10))
        ).catch(() => null);
        if (byCodeSnap && !byCodeSnap.empty) {
          for (const d of byCodeSnap.docs) {
            if (updatedIds.has(d.id)) continue;
            await updateDoc(d.ref, payload);
            updatedIds.add(d.id);
            if (!firestoreUpdated) {
              firestoreUpdated = mapDealerDoc(d.id, { ...d.data(), ...payload });
            }
          }
        }
      }
      if (firestoreUpdated) {
        await syncDealerPhoneKeys(firestoreUpdated);
      }
    } catch (err) {
      console.warn(`Firestore update skipped/failed for ${path}:`, err);
    }
  }

  try {
    const res = await apiRequest<{ dealer: DealerAccount }>(
      `/api/admin/dealers/${encodeURIComponent(dealerId)}`,
      token || null,
      {
        method: 'PATCH',
        body: JSON.stringify({
          ...updates,
          ...(dealerSnapshot ? { dealerSnapshot } : {}),
        }),
      }
    );
    if (res?.dealer) {
      serverUpdated = res.dealer;
    }
  } catch (err) {
    if (!firestoreUpdated) {
      throw err instanceof Error ? err : new Error('Unable to update dealer account.');
    }
  }

  const finalDealer = serverUpdated || firestoreUpdated;
  if (!finalDealer) {
    throw new Error('Dealer account not found.');
  }
  return finalDealer;
}

export async function adminDeleteDealer(
  dealerId: string,
  dealerSnapshot?: DealerAccount,
  token?: string | null
): Promise<void> {
  const targetCode = (dealerSnapshot?.dealerCode || '').trim().toUpperCase();
  const targetEmail = dealerSnapshot?.email ? normalizeEmail(dealerSnapshot.email) : '';

  if (auth.currentUser) {
    try {
      const ref = doc(db, 'dealers', dealerId);
      await deleteDoc(ref).catch(() => null);

      if (targetCode) {
        const byCodeSnap = await getDocs(
          query(collection(db, 'dealers'), where('dealerCode', '==', targetCode), limit(10))
        ).catch(() => null);
        if (byCodeSnap && !byCodeSnap.empty) {
          for (const d of byCodeSnap.docs) {
            await deleteDoc(d.ref).catch(() => null);
          }
        }
      }

      if (targetEmail) {
        const inviteKey = toFirestoreEmailKey(targetEmail);
        await deleteDoc(doc(db, 'dealerInvites', inviteKey)).catch(() => null);
      }
    } catch (err) {
      console.warn('Firestore deletion of dealer encountered an issue:', err);
    }
  }

  await apiRequest(
    `/api/admin/dealers/${encodeURIComponent(dealerId)}`,
    token || null,
    {
      method: 'DELETE',
      body: JSON.stringify({
        dealerCode: targetCode,
        email: targetEmail,
      }),
    }
  );
}

export async function adminCreateDealerInvite(params: {
  dealerCode: string;
  companyName: string;
  contactName: string;
  email: string;
  initialPhone: string;
  tradeLicenseId: string;
  shippingAddress: string;
  discountPercent: number;
  gstSlab?: GstSlab;
  defaultCourierCharge?: number | null;
  allowedCatalogs?: string[] | null;
}): Promise<DealerInviteRecord> {
  const email = normalizeEmail(params.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Customer Google Email ID is required so they can log in instantly.');
  }
  const cleanCode = clampStr(params.dealerCode.toUpperCase().replace(/[^A-Z0-9_-]/g, ''), 40);
  if (cleanCode.length < 2) {
    throw new Error('Unique Code is required (e.g. AMD125).');
  }
  const cleanPhone = normalizePhone10(params.initialPhone) || clampStr(params.initialPhone, 40);
  const key = toFirestoreEmailKey(email);
  const path = `dealerInvites/${key}`;
  try {
    await setDoc(doc(db, 'dealerInvites', key), {
      dealerCode: cleanCode,
      companyName: clampStr(params.companyName, 120),
      contactName: clampStr(params.contactName || params.companyName, 100),
      email: clampStr(email, 150),
      phone: cleanPhone,
      tradeLicenseId: clampStr(params.tradeLicenseId.toUpperCase(), 60),
      shippingAddress: clampStr(params.shippingAddress, 300),
      accountStatus: 'approved',
      paymentTerms: 'Prepaid',
      tier: 'Trade Standard',
      discountPercent: clampNum(params.discountPercent, 0, 90, 0),
      gstSlab: params.gstSlab || 'auto',
      ...(typeof params.defaultCourierCharge === 'number' &&
      Number.isFinite(params.defaultCourierCharge)
        ? {
            defaultCourierCharge: Number(
              clampNum(params.defaultCourierCharge, 0, 100000, 0).toFixed(2)
            ),
          }
        : {}),
      ...(Array.isArray(params.allowedCatalogs)
        ? { allowedCatalogs: sanitizeAllowedCatalogs(params.allowedCatalogs) || [] }
        : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const created = await fetchDealerInviteByEmail(email);
    if (!created) throw new Error('Failed to verify created invite.');
    return created;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchAllDealerInvites(): Promise<DealerInviteRecord[]> {
  const path = 'dealerInvites';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('createdAt', 'desc'), limit(200)));
    return snap.docs
      .filter((d) => !isPreResetTimestamp(d.data()?.createdAt))
      .map((d) => {
        const data = d.data();
        const rawGstSlab = data.gstSlab;
        const gstSlab: GstSlab =
          rawGstSlab === '5' || rawGstSlab === '9' || rawGstSlab === '18' || rawGstSlab === 'auto'
            ? rawGstSlab
            : 'auto';
        return {
          dealerCode: clampStr(data.dealerCode, 40),
          companyName: clampStr(data.companyName, 120),
          contactName: clampStr(data.contactName, 100),
          email: clampStr(data.email, 150),
          phone: clampStr(data.phone, 40),
          tradeLicenseId: clampStr(data.tradeLicenseId, 60),
          shippingAddress: clampStr(data.shippingAddress, 300),
          accountStatus: (data.accountStatus as AccountStatus) || 'approved',
          paymentTerms: data.paymentTerms === 'Net-60' ? 'Net-60' : 'Prepaid',
          tier:
            data.tier === 'Trade Preferred' || data.tier === 'Commercial Partner'
              ? data.tier
              : 'Trade Standard',
          discountPercent: clampNum(data.discountPercent, 0, 90, 0),
          gstSlab,
          defaultCourierCharge:
            typeof data.defaultCourierCharge === 'number' &&
            Number.isFinite(data.defaultCourierCharge)
              ? clampNum(data.defaultCourierCharge, 0, 100000, 0)
              : undefined,
          ...(sanitizeAllowedCatalogs(data.allowedCatalogs) !== undefined
            ? { allowedCatalogs: sanitizeAllowedCatalogs(data.allowedCatalogs) }
            : {}),
          createdAt: tsToIso(data.createdAt),
          updatedAt: tsToIso(data.updatedAt),
        };
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// ---------------------------------------------------------------------------
// Orders & Subcollection Line Items
// ---------------------------------------------------------------------------

function getCurrentFinancialYear(date = new Date()): number {
  return date.getMonth() < 3 ? date.getFullYear() - 1 : date.getFullYear();
}

function formatShortFamily(shadeType: string, withPelmet?: boolean): string {
  const lower = shadeType.toLowerCase();
  if (lower.includes('wooden')) return 'Wooden';
  if (lower.includes('zebra')) return 'Zebra';
  if (lower.includes('roman')) return 'Roman';
  if (lower.includes('roller')) {
    if (lower.includes('without pelmet') || withPelmet === false) return 'Roller · No Pelmet';
    return 'Roller · Pelmet';
  }
  return shadeType || 'Blind';
}

export async function createOrderInFirestore(params: {
  dealer: DealerAccount;
  poNumber: string;
  projectRef: string;
  requestedDeliveryDate: string;
  shippingAddress: string;
  notes: string;
  items: ConfiguredLineItem[];
  transportSettings: TransportSettings;
  requestedAdditionalDiscountPercent?: number;
  requestedAdditionalDiscountNote?: string;
  hasAttachmentPhoto?: boolean;
}): Promise<{ orderNumber: string; orderId: string; updatedDealer: DealerAccount }> {
  const authUid = auth.currentUser?.uid;
  if (!authUid) throw new Error('Authentication session expired. Please sign in again.');
  let uid = clampStr(params.dealer.uid, 128) || authUid;
  if (uid !== authUid) {
    const linkSnap = await getDoc(doc(db, 'dealerMemberLinks', authUid)).catch(() => null);
    const linkedDealerUid =
      linkSnap && linkSnap.exists() ? clampStr(linkSnap.data()?.dealerUid, 128) : '';
    if (!linkedDealerUid || linkedDealerUid !== uid) {
      uid = authUid;
    }
  }
  if (params.items.length === 0) throw new Error('Add at least one blind line item.');
  if (params.items.length > 300) {
    throw new Error('Maximum 300 line items per purchase order.');
  }

  const dealerDiscount = clampNum(
    params.dealer.discountPercent,
    0,
    90,
    getDefaultDiscountForDealerCode(params.dealer.dealerCode)
  );
  const fyYear = getCurrentFinancialYear();
  const orderId = generateSafeId('ORD');

  let totalUnits = 0;
  let totalSqFtSum = 0;
  let wholesaleTotal = 0;
  let totalWeightKg = 0;
  const shadeLabels: string[] = [];
  const seenLabels = new Set<string>();

  const normalizedItems = params.items.map((item) => {
    const safeMoq = Math.max(1, Math.floor(clampNum(item.calculatedMoq, 1, 100, 1)));
    const qty = Math.floor(clampNum(Math.max(safeMoq, Math.floor(item.quantity || 1)), safeMoq, 10000, safeMoq));
    const unitWholesale = clampNum(item.unitWholesalePrice, 0, 1000000, 0);
    const lineTotal = Number((unitWholesale * qty).toFixed(2));
    const isStdProduct =
      item.productId === 'roller-ready-with-pelmet' ||
      item.productId === 'roller-ready-without-pelmet' ||
      item.productId === 'zebra-blind' ||
      item.productId === 'wooden-blind' ||
      item.productId === 'roman-blind';
    const isCustomBlind =
      item.productId === 'customized-printed-blind' ||
      (item.materialCode || '').toUpperCase() === 'CUSTOMBLIND';
    const effectiveItemGstSlab =
      params.dealer.gstSlab && params.dealer.gstSlab !== 'auto'
        ? params.dealer.gstSlab
        : !isStdProduct &&
            !isCustomBlind &&
            (item.blindGstRate === 5 || item.blindGstRate === 9 || item.blindGstRate === 18)
          ? (String(item.blindGstRate) as '5' | '9' | '18')
          : params.dealer.gstSlab;
    const itemMotorDp = item.controlSide === 'Motorized' ? resolveMotorDpFromItem(item) : 0;
    const gst = calculateLineGst({
      shadeType: item.shadeType,
      controlSide: item.controlSide,
      unitWholesalePrice: unitWholesale,
      motorRrpPrice: itemMotorDp,
      motorDpPrice: itemMotorDp,
      discountPercent: item.discountPercent ?? dealerDiscount,
      quantity: qty,
      remoteType: item.controlSide === 'Motorized' ? item.remoteType : 'none',
      motorType: item.motorType || parseMotorTypeFromSpecs(item.customSpecsText),
      gstSlab: effectiveItemGstSlab,
    });
    const wt = calculateLineWeight(
      item.shadeType,
      item.areaSqFt,
      qty,
      params.transportSettings,
      item.controlSide
    );

    totalUnits += qty;
    const safeWinWIn = Number.isFinite(item.widthInches) && item.widthInches > 0 ? item.widthInches : 48;
    const safeWinHIn = Number.isFinite(item.heightInches) && item.heightInches >= 0 ? item.heightInches : 0;
    const sqFtPerUnit =
      Number.isFinite(item.areaSqFt) && item.areaSqFt > 0
        ? Math.max(12, item.areaSqFt)
        : Math.max(12, (safeWinWIn * safeWinHIn) / 144);
    totalSqFtSum += sqFtPerUnit * qty;
    wholesaleTotal += lineTotal;
    totalWeightKg += wt.lineWeightKg;

    const code = clampStr(item.materialCode || item.materialName, 40);
    const fam = formatShortFamily(item.shadeType, item.withPelmet);
    const label = code ? `${code} (${fam})` : fam;
    if (label && !seenLabels.has(label)) {
      seenLabels.add(label);
      shadeLabels.push(label);
    }

    const parts = ([1, 2, 3, 4].includes(Number(item.splitParts))
      ? Number(item.splitParts)
      : 1) as 1 | 2 | 3 | 4;

    const safeSwatchHex = (() => {
      const raw = clampStr(item.swatchHex, 20, '#64748B');
      if (raw.length >= 4) return raw;
      return '#64748B';
    })();

    return {
      itemId: generateSafeId('LI'),
      payload: {
        dealerId: uid,
        roomTag: clampStr(item.roomTag, 80, ''),
        shadeType: clampStr(item.shadeType, 60, 'Roller Ready (With Pelmet)') || 'Roller Ready (With Pelmet)',
        productId: clampStr(item.productId, 80, 'roller-ready-with-pelmet') || 'roller-ready-with-pelmet',
        productName: clampStr(item.productName, 120, 'Roller Blind') || 'Roller Blind',
        materialName: clampStr(item.materialName, 120, 'Standard Fabric') || 'Standard Fabric',
        materialCode: clampStr(item.materialCode, 40, 'STD') || 'STD',
        swatchHex: safeSwatchHex,
        unitSystem: item.unitSystem === 'cm' ? 'cm' : 'in',
        width: clampNum(item.width, 0.1, 2000, 48),
        height: clampNum(item.height, 0, 2000, 0),
        widthInches: clampNum(item.widthInches, 6, 400, 48),
        heightInches: clampNum(item.heightInches, 0, 400, 0),
        areaSqFt: clampNum(Math.max(12, item.areaSqFt || 0), 0, 2000, 12),
        withPelmet: Boolean(item.withPelmet),
        pelmetType: clampStr(item.pelmetType, 80, 'Standard Pelmet') || 'Standard Pelmet',
        mountType: item.mountType === 'Outside Mount' ? 'Outside Mount' : 'Inside Mount',
        controlSide:
          item.controlSide === 'Left' || item.controlSide === 'Motorized'
            ? item.controlSide
            : 'Right',
        mechanismSide: item.mechanismSide === 'Left' ? 'Left' : 'Right',
        calculatedMoq: safeMoq,
        quantity: qty,
        rrpUnitPrice: clampNum(item.rrpUnitPrice ?? unitWholesale, 0, 1000000, 0),
        discountPercent: clampNum(item.discountPercent ?? dealerDiscount, 0, 90, 0),
        unitWholesalePrice: unitWholesale,
        lineTotal: clampNum(lineTotal, 0, 100000000, 0),
        blindGstRate: gst.blindGstRate,
        blindGstAmount: clampNum(gst.blindGstAmount, 0, 10000000, 0),
        motorUnitPrice: clampNum(gst.motorUnitPrice, 0, 100000, 0),
        motorGstAmount: clampNum(gst.motorGstAmount, 0, 10000000, 0),
        gstAmount: clampNum(gst.gstAmount, 0, 10000000, 0),
        lineTotalWithGst: clampNum(gst.lineTotalWithGst, 0, 100000000, 0),
        unitWeightGrams: clampNum(wt.unitWeightGrams, 0, 100000, 0),
        lineWeightKg: clampNum(wt.lineWeightKg, 0, 100000, 0),
        splitParts: parts,
        windowQuantity: clampNum(
          item.windowQuantity ?? Math.max(1, Math.round(qty / parts)),
          1,
          10000,
          1
        ),
        windowWidth: clampNum(item.windowWidth ?? item.width, 0, 2000, 0),
        windowWidthInches: clampNum(item.windowWidthInches ?? item.widthInches, 0, 500, 0),
        remoteType:
          item.controlSide === 'Motorized' &&
          (item.remoteType === 'single' ||
            item.remoteType === 'dual' ||
            item.remoteType === 'multi')
            ? item.remoteType
            : 'none',
        ...(item.customSpecsText
          ? { customSpecsText: clampStr(item.customSpecsText, 400) }
          : {}),
        ...(item.customDesignLink
          ? { customDesignLink: clampStr(item.customDesignLink, 300) }
          : {}),
        createdAt: serverTimestamp(),
      },
      gstPayload: gst,
    };
  });

  const roundedWeightKg = Number(totalWeightKg.toFixed(2));
  const chargeableWeightKg = getChargeableWeightKg(roundedWeightKg);
  const region = detectDeliveryRegion(params.shippingAddress);
  const rawTransport = calculateTransportCharge(
    roundedWeightKg,
    params.transportSettings,
    params.shippingAddress
  );
  const transportCharge =
    region === 'ahmedabad' ? 0 : rawTransport > 1000 ? 300 : rawTransport;

  const gstSummary = aggregateOrderGst(
    normalizedItems.map((ni) => ({
      ...ni.payload,
      localId: ni.itemId,
      moqBreakdown: {
        baseCategoryMoq: 1,
        dimensionAdjustment: 0,
        dimensionRuleLabel: '',
        pelmetAdjustment: 0,
        pelmetRuleLabel: '',
        finalMoq: ni.payload.calculatedMoq,
      },
      shadeType: ni.payload.shadeType as ConfiguredLineItem['shadeType'],
      unitSystem: ni.payload.unitSystem as ConfiguredLineItem['unitSystem'],
      mountType: ni.payload.mountType as ConfiguredLineItem['mountType'],
      controlSide: ni.payload.controlSide as ConfiguredLineItem['controlSide'],
      mechanismSide: ni.payload.mechanismSide as ConfiguredLineItem['mechanismSide'],
      remoteType: ni.payload.remoteType as ConfiguredLineItem['remoteType'],
      splitParts: ni.payload.splitParts as ConfiguredLineItem['splitParts'],
    })),
    { gstSlab: params.dealer.gstSlab }
  );

  const totalSqFt = Number(totalSqFtSum.toFixed(2));
  let shadeSummary = shadeLabels.slice(0, 4).join(', ');
  if (shadeLabels.length > 4) {
    shadeSummary = `${shadeSummary} +${shadeLabels.length - 4} more`;
  }
  shadeSummary = clampStr(shadeSummary, 240);
  const summaryPreview = clampStr(
    shadeSummary || `${normalizedItems.length} item(s), ${totalUnits} pcs`,
    240,
    'Custom Blind Order'
  );

  const counterRef = doc(db, 'counters', 'orders');
  const orderRef = doc(db, 'orders', orderId);
  const dealerRef = doc(db, 'dealers', uid);

  const safeDealerGstSlab: GstSlab | undefined =
    params.dealer.gstSlab === 'auto' ||
    params.dealer.gstSlab === '5' ||
    params.dealer.gstSlab === '9' ||
    params.dealer.gstSlab === '18'
      ? params.dealer.gstSlab
      : undefined;

  const buildOrderDocPayload = (orderNumber: string) => ({
    orderNumber: clampStr(orderNumber, 40) || orderId,
    dealerId: uid,
    dealerCode: clampStr(params.dealer.dealerCode, 40),
    dealerCompany: clampStr(params.dealer.companyName, 120, 'Registered Dealer') || 'Registered Dealer',
    dealerEmail:
      clampStr(
        normalizeEmail(params.dealer.email || auth.currentUser?.email),
        150,
        'dealer@ssgwindowblinds.in'
      ) || 'dealer@ssgwindowblinds.in',
    poNumber: clampStr(params.poNumber, 60, orderNumber) || orderNumber,
    projectRef: clampStr(params.projectRef, 120, ''),
    requestedDeliveryDate: clampStr(params.requestedDeliveryDate, 30, ''),
    paymentTerms: params.dealer.paymentTerms === 'Net-60' ? 'Net-60' : 'Prepaid',
    paymentDeferred: true,
    status: 'submitted',
    itemCount: clampNum(normalizedItems.length, 1, 300, 1),
    totalUnits: clampNum(Math.floor(totalUnits), 1, 50000, 1),
    totalSqFt: clampNum(totalSqFt, 0, 1000000, 0),
    shadeSummary,
    wholesaleTotal: clampNum(Number(wholesaleTotal.toFixed(2)), 0, 100000000, 0),
    gst5Taxable: clampNum(gstSummary.gst5Taxable, 0, 100000000, 0),
    gst5Amount: clampNum(gstSummary.gst5Amount, 0, 100000000, 0),
    ...(gstSummary.gst9Taxable > 0
      ? { gst9Taxable: clampNum(gstSummary.gst9Taxable, 0, 100000000, 0) }
      : {}),
    ...(gstSummary.gst9Amount > 0
      ? { gst9Amount: clampNum(gstSummary.gst9Amount, 0, 100000000, 0) }
      : {}),
    gst18Taxable: clampNum(gstSummary.gst18Taxable, 0, 100000000, 0),
    gst18Amount: clampNum(gstSummary.gst18Amount, 0, 100000000, 0),
    gstTotal: clampNum(gstSummary.gstTotal, 0, 100000000, 0),
    grandTotal: clampNum(gstSummary.grandTotal, 0, 100000000, 0),
    totalWeightKg: clampNum(roundedWeightKg, 0, 1000000, 0),
    chargeableWeightKg: clampNum(chargeableWeightKg, 0, 1000000, 0),
    transportCharge: clampNum(transportCharge, 0, 1000000, 0),
    summaryPreview,
    shippingAddress:
      clampStr(
        params.shippingAddress || params.dealer.shippingAddress,
        300,
        'Receiving Warehouse'
      ) || 'Receiving Warehouse',
    notes: clampStr(params.notes, 500, ''),
    dispatchCarrier: '',
    trackingNumber: '',
    estimatedDispatchDate: '',
    crateCount: 0,
    ...(safeDealerGstSlab ? { gstSlab: safeDealerGstSlab } : {}),
    ...(typeof params.requestedAdditionalDiscountPercent === 'number' &&
    params.requestedAdditionalDiscountPercent > 0
      ? {
          requestedAdditionalDiscountPercent: clampNum(
            params.requestedAdditionalDiscountPercent,
            0,
            50,
            0
          ),
        }
      : {}),
    ...(params.requestedAdditionalDiscountNote
      ? {
          requestedAdditionalDiscountNote: clampStr(
            params.requestedAdditionalDiscountNote,
            300,
            ''
          ),
        }
      : {}),
    ...(params.hasAttachmentPhoto
      ? {
          hasAttachmentPhoto: true,
          attachmentStatus: 'pending',
        }
      : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  let assignedOrderNumber = '';

  const commitOrderBatch = async () => {
    const fallbackSerial =
      5000 + (Math.floor(Date.now() / 1000) % 90000) + Math.floor(Math.random() * 9);
    assignedOrderNumber = `SSG-${fyYear}/${String(fallbackSerial).padStart(5, '0')}`;
    const batch = writeBatch(db);
    batch.set(orderRef, buildOrderDocPayload(assignedOrderNumber));
    for (const ni of normalizedItems) {
      const itemRef = doc(db, 'orders', orderId, 'items', ni.itemId);
      batch.set(itemRef, ni.payload);
    }
    await batch.commit();
  };

  try {
    try {
      await runTransaction(db, async (tx) => {
        const counterSnap = await tx.get(counterRef);
        const nextSerial = counterSnap.exists()
          ? Math.floor(clampNum(counterSnap.data()?.lastSerial, 0, 9999999, 2000)) + 1
          : 2001;
        assignedOrderNumber = `SSG-${fyYear}/${String(nextSerial).padStart(4, '0')}`;

        if (counterSnap.exists()) {
          tx.update(counterRef, {
            lastSerial: nextSerial,
            fyYear,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(counterRef, {
            lastSerial: 2001,
            fyYear,
            updatedAt: serverTimestamp(),
          });
        }

        tx.set(orderRef, buildOrderDocPayload(assignedOrderNumber));

        for (const ni of normalizedItems) {
          const itemRef = doc(db, 'orders', orderId, 'items', ni.itemId);
          tx.set(itemRef, ni.payload);
        }
      });
    } catch (txErr) {
      // If counter contention or counter rule failed, still commit the order + items atomically in Firestore
      console.warn('Order counter transaction failed; retrying via direct Firestore batch:', txErr);
      try {
        await commitOrderBatch();
      } catch (batchErr) {
        const errCode =
          batchErr && typeof batchErr === 'object' && 'code' in batchErr
            ? String((batchErr as { code?: unknown }).code || '').toLowerCase()
            : '';
        const errMsg = batchErr instanceof Error ? batchErr.message.toLowerCase() : '';
        if (
          auth.currentUser &&
          (errCode.includes('permission-denied') ||
            errCode.includes('unauthenticated') ||
            errMsg.includes('missing or insufficient permissions'))
        ) {
          // Force-refresh Firebase ID token and auto-claim missing dealer profile from invite if needed
          await auth.currentUser.getIdToken(true).catch(() => null);
          if (uid === authUid && auth.currentUser.email) {
            const existingProfileSnap = await getDoc(doc(db, 'dealers', authUid)).catch(() => null);
            if (!existingProfileSnap || !existingProfileSnap.exists()) {
              const invite = await fetchDealerInviteByEmail(auth.currentUser.email).catch(() => null);
              if (invite) {
                await claimDealerFromInvite(
                  authUid,
                  auth.currentUser.email,
                  auth.currentUser.displayName || invite.companyName,
                  invite
                ).catch(() => null);
              }
            }
          }
          await commitOrderBatch();
        } else {
          throw batchErr;
        }
      }
    }

    // Update dealer committed balance non-fatally so legacy/imperfect dealer docs never abort an order
    try {
      const dealerSnap = await getDoc(dealerRef);
      if (dealerSnap.exists()) {
        const currentCommitted = clampNum(dealerSnap.data()?.committedBalance, 0, 10000000, 0);
        await updateDoc(dealerRef, {
          committedBalance: Number(
            Math.min(10000000, currentCommitted + gstSummary.grandTotal).toFixed(2)
          ),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (balErr) {
      console.warn('Non-fatal dealer committedBalance update skipped:', balErr);
    }

    const refreshedDealer = (await fetchDealerProfile(uid).catch(() => null)) || params.dealer;
    return {
      orderNumber: assignedOrderNumber,
      orderId,
      updatedDealer: refreshedDealer,
    };
  } catch (err) {
    const errCode =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || '').toLowerCase()
        : '';
    const errMsg = err instanceof Error ? err.message.toLowerCase() : '';
    if (
      errCode.includes('permission-denied') ||
      errMsg.includes('missing or insufficient permissions')
    ) {
      const reasons: string[] = [];
      const curUser = auth.currentUser;
      let tokenVerified: boolean | null = null;
      if (!curUser) {
        reasons.push('not-signed-in');
      } else {
        if (!curUser.emailVerified) {
          reasons.push('email-unverified');
        }
        const tokenRes = await curUser.getIdTokenResult(false).catch(() => null);
        tokenVerified =
          typeof tokenRes?.claims?.email_verified === 'boolean'
            ? tokenRes.claims.email_verified
            : null;
        if (tokenVerified === false) {
          reasons.push('token-email-unverified');
        }
      }

      // Check local payload against firestore.rules constraints
      const sampleOrder = buildOrderDocPayload(assignedOrderNumber || `SSG-${fyYear}/9999`);
      const strCheck = (val: unknown, min: number, max: number) =>
        typeof val === 'string' && val.length >= min && val.length <= max;
      const numCheck = (val: unknown, min: number, max: number) =>
        typeof val === 'number' && Number.isFinite(val) && val >= min && val <= max;

      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(orderId)) reasons.push('bad-order-id');
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) reasons.push('bad-uid');
      if (!strCheck(sampleOrder.orderNumber, 3, 40)) reasons.push('order.orderNumber');
      if (!strCheck(sampleOrder.dealerCode, 0, 40)) reasons.push('order.dealerCode');
      if (!strCheck(sampleOrder.dealerCompany, 1, 120)) reasons.push('order.dealerCompany');
      if (!strCheck(sampleOrder.dealerEmail, 3, 150)) reasons.push('order.dealerEmail');
      if (!strCheck(sampleOrder.poNumber, 1, 60)) reasons.push('order.poNumber');
      if (!strCheck(sampleOrder.projectRef, 0, 120)) reasons.push('order.projectRef');
      if (!strCheck(sampleOrder.requestedDeliveryDate, 0, 30)) reasons.push('order.requestedDeliveryDate');
      if (!strCheck(sampleOrder.shadeSummary, 0, 240)) reasons.push('order.shadeSummary');
      if (!strCheck(sampleOrder.summaryPreview, 1, 240)) reasons.push('order.summaryPreview');
      if (!strCheck(sampleOrder.shippingAddress, 1, 300)) reasons.push('order.shippingAddress');
      if (!strCheck(sampleOrder.notes, 0, 500)) reasons.push('order.notes');
      if (!numCheck(sampleOrder.itemCount, 1, 300)) reasons.push('order.itemCount');
      if (!numCheck(sampleOrder.totalUnits, 1, 50000)) reasons.push('order.totalUnits');
      if (!numCheck(sampleOrder.totalSqFt, 0, 1000000)) reasons.push('order.totalSqFt');
      if (!numCheck(sampleOrder.wholesaleTotal, 0, 100000000)) reasons.push('order.wholesaleTotal');
      if (!numCheck(sampleOrder.gst5Taxable, 0, 100000000)) reasons.push('order.gst5Taxable');
      if (!numCheck(sampleOrder.gst5Amount, 0, 100000000)) reasons.push('order.gst5Amount');
      if (!numCheck(sampleOrder.gst18Taxable, 0, 100000000)) reasons.push('order.gst18Taxable');
      if (!numCheck(sampleOrder.gst18Amount, 0, 100000000)) reasons.push('order.gst18Amount');
      if (!numCheck(sampleOrder.gstTotal, 0, 100000000)) reasons.push('order.gstTotal');
      if (!numCheck(sampleOrder.grandTotal, 0, 100000000)) reasons.push('order.grandTotal');
      if (!numCheck(sampleOrder.totalWeightKg, 0, 1000000)) reasons.push('order.totalWeightKg');
      if (!numCheck(sampleOrder.chargeableWeightKg, 0, 1000000)) reasons.push('order.chargeableWeightKg');
      if (!numCheck(sampleOrder.transportCharge, 0, 1000000)) reasons.push('order.transportCharge');

      normalizedItems.forEach((ni, idx) => {
        const p = ni.payload;
        if (!/^[a-zA-Z0-9_-]{1,128}$/.test(ni.itemId)) reasons.push(`item${idx}.id`);
        if (!strCheck(p.roomTag, 0, 80)) reasons.push(`item${idx}.roomTag`);
        if (!strCheck(p.shadeType, 1, 60)) reasons.push(`item${idx}.shadeType`);
        if (!strCheck(p.productId, 1, 80)) reasons.push(`item${idx}.productId`);
        if (!strCheck(p.productName, 1, 120)) reasons.push(`item${idx}.productName`);
        if (!strCheck(p.materialName, 1, 120)) reasons.push(`item${idx}.materialName`);
        if (!strCheck(p.materialCode, 1, 40)) reasons.push(`item${idx}.materialCode`);
        if (!strCheck(p.swatchHex, 4, 20)) reasons.push(`item${idx}.swatchHex`);
        if (!strCheck(p.pelmetType, 1, 80)) reasons.push(`item${idx}.pelmetType`);
        if (!numCheck(p.width, 0.0001, 2000)) reasons.push(`item${idx}.width`);
        if (!numCheck(p.height, 0, 2000)) reasons.push(`item${idx}.height`);
        if (!numCheck(p.widthInches, 6, 400)) reasons.push(`item${idx}.widthInches`);
        if (!numCheck(p.heightInches, 0, 400)) reasons.push(`item${idx}.heightInches`);
        if (!numCheck(p.areaSqFt, 0, 2000)) reasons.push(`item${idx}.areaSqFt`);
        if (!numCheck(p.calculatedMoq, 1, 100)) reasons.push(`item${idx}.moq`);
        if (!numCheck(p.quantity, p.calculatedMoq, 10000)) reasons.push(`item${idx}.qty`);
        if (!numCheck(p.rrpUnitPrice, 0, 1000000)) reasons.push(`item${idx}.rrp`);
        if (!numCheck(p.discountPercent, 0, 90)) reasons.push(`item${idx}.disc`);
        if (!numCheck(p.unitWholesalePrice, 0, 1000000)) reasons.push(`item${idx}.unitPrice`);
        if (!numCheck(p.lineTotal, 0, 100000000)) reasons.push(`item${idx}.lineTotal`);
        if (![5, 9, 18].includes(p.blindGstRate)) reasons.push(`item${idx}.gstRate`);
        if (!numCheck(p.blindGstAmount, 0, 10000000)) reasons.push(`item${idx}.blindGst`);
        if (!numCheck(p.motorUnitPrice, 0, 100000)) reasons.push(`item${idx}.motorPrice`);
        if (!numCheck(p.motorGstAmount, 0, 10000000)) reasons.push(`item${idx}.motorGst`);
        if (!numCheck(p.gstAmount, 0, 10000000)) reasons.push(`item${idx}.gstAmt`);
        if (!numCheck(p.lineTotalWithGst, 0, 100000000)) reasons.push(`item${idx}.totalWithGst`);
        if (!numCheck(p.unitWeightGrams, 0, 100000)) reasons.push(`item${idx}.unitWt`);
        if (!numCheck(p.lineWeightKg, 0, 100000)) reasons.push(`item${idx}.lineWt`);
        if (![1, 2, 3, 4].includes(p.splitParts)) reasons.push(`item${idx}.splitParts`);
        if (!numCheck(p.windowQuantity, 1, 10000)) reasons.push(`item${idx}.winQty`);
        if (!numCheck(p.windowWidth, 0, 2000)) reasons.push(`item${idx}.winW`);
        if (!numCheck(p.windowWidthInches, 0, 500)) reasons.push(`item${idx}.winWIn`);
        if (!['none', 'single', 'dual', 'multi'].includes(p.remoteType)) reasons.push(`item${idx}.remoteType`);
        if (p.customSpecsText !== undefined && !strCheck(p.customSpecsText, 0, 400)) reasons.push(`item${idx}.customSpecs`);
        if (p.customDesignLink !== undefined && !strCheck(p.customDesignLink, 0, 300)) reasons.push(`item${idx}.customLink`);
      });

      const dealerSnap = await getDocFromServer(dealerRef).catch(() => getDoc(dealerRef)).catch((dErr) => {
        reasons.push(`dealer-read-err:${dErr instanceof Error ? dErr.message.slice(0, 40) : 'fail'}`);
        return null;
      });
      let serverStatus = 'unknown';
      if (!dealerSnap || !dealerSnap.exists()) {
        if (!reasons.some((r) => r.startsWith('dealer-read-err'))) {
          throw new Error(
            'Your dealer profile was not found in the cloud database for this login account. Please sign in with your Google account and complete firm registration.'
          );
        }
      } else {
        const dData = dealerSnap.data();
        serverStatus = String(dData?.accountStatus || 'empty');
        if (serverStatus === 'suspended') {
          throw new Error(
            'Your account has been suspended by SSG Admin. Please contact support before placing orders.'
          );
        }
        if (serverStatus !== 'approved' && serverStatus !== 'review') {
          reasons.push(`dealer.status=${serverStatus}`);
        }
        const rawCreatedAt = dData?.createdAt;
        if (!(rawCreatedAt instanceof Timestamp)) {
          reasons.push(`dealer.createdAt-not-timestamp(${typeof rawCreatedAt})`);
        } else if (rawCreatedAt.toMillis() < ACCOUNT_RESET_EPOCH_MS) {
          throw new Error(
            'Your account requires re-verification by SSG Admin before placing new orders. Please contact support.'
          );
        }
      }

      const diagTag =
        reasons.length > 0
          ? reasons.join(', ')
          : `rules-denied(email=${curUser?.email || 'none'},verified=${String(curUser?.emailVerified)},tokenVerified=${String(tokenVerified)},status=${serverStatus})`;
      throw new Error(`Order save rejected by cloud security rules [${diagTag}].`);
    }
    handleFirestoreError(err, OperationType.WRITE, `orders/${orderId}`);
  }
}

export async function fetchDealerOrders(uid: string): Promise<OrderRecord[]> {
  const path = 'orders';
  try {
    // Query without orderBy to avoid composite-index failures that silently hide orders on customer phones
    const q = query(
      collection(db, path),
      where('dealerId', '==', uid),
      limit(500)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapOrderDoc(d.id, d.data()))
      .sort((a, b) => {
        const ta = Date.parse(a.createdAt || '') || 0;
        const tb = Date.parse(b.createdAt || '') || 0;
        return tb - ta;
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeDealerOrders(
  uid: string,
  onOrders: (orders: OrderRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'orders';
  const q = query(collection(db, path), where('dealerId', '==', uid), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const mapped = snap.docs
        .map((d) => mapOrderDoc(d.id, d.data()))
        .sort((a, b) => {
          const ta = Date.parse(a.createdAt || '') || 0;
          const tb = Date.parse(b.createdAt || '') || 0;
          return tb - ta;
        });
      onOrders(mapped);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        console.error('Dealer orders listener error:', error);
      }
    }
  );
}

export async function fetchOrderItems(orderId: string): Promise<OrderItemRecord[]> {
  const path = `orders/${orderId}/items`;
  try {
    const q = query(collection(db, path), limit(300));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapOrderItemDoc(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function cancelSubmittedOrder(orderId: string, token?: string | null): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
    // Non-blocking sync to Express store so cancelled order stays visible across both stores
    void apiRequest(`/api/dealer/orders/${encodeURIComponent(orderId)}/cancel`, token || null, {
      method: 'POST',
    }).catch(() => null);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export interface ReviseOrderParams {
  order: OrderRecord;
  items: OrderItemRecord[];
  originalItemIds: string[];
  dealer: DealerAccount;
  transportSettings: TransportSettings;
  poNumber: string;
  projectRef: string;
  shippingAddress: string;
  notes: string;
  requestedAdditionalDiscountPercent?: number;
  requestedAdditionalDiscountNote?: string;
  token?: string | null;
}

export async function reviseSubmittedOrder(
  params: ReviseOrderParams
): Promise<{ order: OrderRecord; items: OrderItemRecord[] }> {
  const { order, items, originalItemIds, dealer, transportSettings } = params;
  if (order.status !== 'submitted') {
    throw new Error('Only submitted orders not yet in production can be edited.');
  }
  if (!items.length) {
    throw new Error('Order must have at least 1 line item.');
  }

  const uid = auth.currentUser?.uid || order.dealerId;
  const dealerDiscount = clampNum(dealer.discountPercent, 0, 90, 0);
  const nextRevision = Math.min(100, (order.revisionNumber ?? 0) + 1);
  const revisedAtIso = new Date().toISOString();

  let totalUnits = 0;
  let totalSqFtSum = 0;
  let wholesaleTotal = 0;
  let totalWeightKg = 0;
  const shadeLabels: string[] = [];
  const seenLabels = new Set<string>();

  const normalized = items.map((item) => {
    const qty = Math.max(Math.max(1, item.calculatedMoq || 1), Math.floor(item.quantity || 1));
    const unitWholesale = clampNum(item.unitWholesalePrice, 0, 1000000, 0);
    const lineTotal = Number((unitWholesale * qty).toFixed(2));
    const sqFtPerUnit =
      Number.isFinite(item.areaSqFt) && item.areaSqFt > 0
        ? Math.max(12, item.areaSqFt)
        : Math.max(12, (item.widthInches * item.heightInches) / 144);
    const isStdProduct =
      item.productId === 'roller-ready-with-pelmet' ||
      item.productId === 'roller-ready-without-pelmet' ||
      item.productId === 'zebra-blind' ||
      item.productId === 'wooden-blind' ||
      item.productId === 'roman-blind';
    const isCustomBlind =
      item.productId === 'customized-printed-blind' ||
      (item.materialCode || '').toUpperCase() === 'CUSTOMBLIND';
    const effectiveItemGstSlab =
      dealer.gstSlab && dealer.gstSlab !== 'auto'
        ? dealer.gstSlab
        : !isStdProduct &&
            !isCustomBlind &&
            (item.blindGstRate === 5 || item.blindGstRate === 9 || item.blindGstRate === 18)
          ? (String(item.blindGstRate) as '5' | '9' | '18')
          : dealer.gstSlab;
    const revisedMotorDp = item.controlSide === 'Motorized' ? resolveMotorDpFromItem(item) : 0;
    const gst = calculateLineGst({
      shadeType: item.shadeType,
      controlSide: item.controlSide,
      unitWholesalePrice: unitWholesale,
      motorRrpPrice: revisedMotorDp,
      motorDpPrice: revisedMotorDp,
      discountPercent: item.discountPercent ?? dealerDiscount,
      quantity: qty,
      remoteType: item.controlSide === 'Motorized' ? item.remoteType : 'none',
      motorType: item.motorType || parseMotorTypeFromSpecs(item.customSpecsText),
      gstSlab: effectiveItemGstSlab,
    });
    const wt = calculateLineWeight(
      item.shadeType,
      sqFtPerUnit,
      qty,
      transportSettings,
      item.controlSide
    );

    totalUnits += qty;
    totalSqFtSum += sqFtPerUnit * qty;
    wholesaleTotal += lineTotal;
    totalWeightKg += wt.lineWeightKg;

    const code = clampStr(item.materialCode || item.materialName, 40);
    const fam = formatShortFamily(item.shadeType, item.withPelmet);
    const label = code ? `${code} (${fam})` : fam;
    if (label && !seenLabels.has(label)) {
      seenLabels.add(label);
      shadeLabels.push(label);
    }

    const parts = ([1, 2, 3, 4].includes(Number(item.splitParts))
      ? Number(item.splitParts)
      : 1) as 1 | 2 | 3 | 4;

    const basePayload = {
      dealerId: uid,
      roomTag: clampStr(item.roomTag, 80, ''),
      shadeType: clampStr(item.shadeType, 60, 'Roller Ready (With Pelmet)'),
      productId: clampStr(item.productId, 80, 'roller-ready-with-pelmet'),
      productName: clampStr(item.productName, 120, 'Roller Blind'),
      materialName: clampStr(item.materialName, 120, 'Standard Fabric'),
      materialCode: clampStr(item.materialCode, 40, 'STD'),
      swatchHex: clampStr(item.swatchHex, 20, '#64748B') || '#64748B',
      unitSystem: (item.unitSystem === 'cm' ? 'cm' : 'in') as 'in' | 'cm',
      width: clampNum(item.width, 0.1, 2000, 48),
      height: clampNum(item.height, 0, 2000, 0),
      widthInches: clampNum(item.widthInches, 6, 400, 48),
      heightInches: clampNum(item.heightInches, 0, 400, 0),
      areaSqFt: clampNum(sqFtPerUnit, 0, 2000, 12),
      withPelmet: Boolean(item.withPelmet),
      pelmetType: clampStr(item.pelmetType, 80, 'Standard Pelmet') || 'Standard Pelmet',
      mountType: (item.mountType === 'Outside Mount' ? 'Outside Mount' : 'Inside Mount') as
        | 'Inside Mount'
        | 'Outside Mount',
      controlSide: (item.controlSide === 'Left' || item.controlSide === 'Motorized'
        ? item.controlSide
        : 'Right') as 'Left' | 'Right' | 'Motorized',
      mechanismSide: (item.mechanismSide === 'Left' ? 'Left' : 'Right') as 'Left' | 'Right',
      calculatedMoq: clampNum(item.calculatedMoq, 1, 100, 1),
      quantity: clampNum(qty, 1, 10000, 1),
      rrpUnitPrice: clampNum(item.rrpUnitPrice ?? unitWholesale, 0, 1000000, 0),
      discountPercent: clampNum(item.discountPercent ?? dealerDiscount, 0, 90, 0),
      unitWholesalePrice: unitWholesale,
      lineTotal,
      blindGstRate: gst.blindGstRate,
      blindGstAmount: gst.blindGstAmount,
      motorUnitPrice: gst.motorUnitPrice,
      motorGstAmount: gst.motorGstAmount,
      gstAmount: gst.gstAmount,
      lineTotalWithGst: gst.lineTotalWithGst,
      unitWeightGrams: wt.unitWeightGrams,
      lineWeightKg: wt.lineWeightKg,
      splitParts: parts,
      windowQuantity: clampNum(
        item.windowQuantity ?? Math.max(1, Math.round(qty / parts)),
        1,
        10000,
        1
      ),
      windowWidth: clampNum(item.windowWidth ?? item.width, 0, 2000, 0),
      windowWidthInches: clampNum(item.windowWidthInches ?? item.widthInches, 0, 500, 0),
      remoteType: (item.controlSide === 'Motorized' &&
      (item.remoteType === 'single' || item.remoteType === 'dual' || item.remoteType === 'multi')
        ? item.remoteType
        : 'none') as 'none' | 'single' | 'dual' | 'multi',
      ...(item.customSpecsText
        ? { customSpecsText: clampStr(item.customSpecsText, 400) }
        : {}),
      ...(item.customDesignLink
        ? { customDesignLink: clampStr(item.customDesignLink, 300) }
        : {}),
    };

    const isExisting = Boolean(item.id) && originalItemIds.includes(item.id);
    const itemId = isExisting ? item.id : generateSafeId('LI');
    return {
      itemId,
      isExisting,
      payload: basePayload,
      record: {
        ...basePayload,
        id: itemId,
        orderId: order.id,
        createdAt: item.createdAt || revisedAtIso,
      } as OrderItemRecord,
    };
  });

  const roundedWeightKg = Number(totalWeightKg.toFixed(2));
  const chargeableWeightKg = getChargeableWeightKg(roundedWeightKg);
  const safeAddress = clampStr(
    params.shippingAddress || order.shippingAddress || dealer.shippingAddress,
    300,
    'Receiving Warehouse'
  );
  const region = detectDeliveryRegion(safeAddress);
  const rawTransport = calculateTransportCharge(roundedWeightKg, transportSettings, safeAddress);
  const transportCharge = region === 'ahmedabad' ? 0 : rawTransport > 1000 ? 300 : rawTransport;

  const gstSummary = aggregateOrderGst(
    normalized.map((ni) => ({
      ...ni.payload,
      localId: ni.itemId,
      moqBreakdown: {
        baseCategoryMoq: 1,
        dimensionAdjustment: 0,
        dimensionRuleLabel: '',
        pelmetAdjustment: 0,
        pelmetRuleLabel: '',
        finalMoq: ni.payload.calculatedMoq,
      },
      shadeType: ni.payload.shadeType as ConfiguredLineItem['shadeType'],
      unitSystem: ni.payload.unitSystem as ConfiguredLineItem['unitSystem'],
      mountType: ni.payload.mountType as ConfiguredLineItem['mountType'],
      controlSide: ni.payload.controlSide as ConfiguredLineItem['controlSide'],
      mechanismSide: ni.payload.mechanismSide as ConfiguredLineItem['mechanismSide'],
      remoteType: ni.payload.remoteType as ConfiguredLineItem['remoteType'],
      splitParts: ni.payload.splitParts as ConfiguredLineItem['splitParts'],
    })),
    { gstSlab: order.gstSlab ?? dealer.gstSlab }
  );

  const totalSqFt = Number(totalSqFtSum.toFixed(2));
  let shadeSummary = shadeLabels.slice(0, 4).join(', ');
  if (shadeLabels.length > 4) {
    shadeSummary = `${shadeSummary} +${shadeLabels.length - 4} more`;
  }
  shadeSummary = clampStr(shadeSummary, 240);
  const summaryPreview = clampStr(
    shadeSummary || `${normalized.length} item(s), ${totalUnits} pcs`,
    240,
    'Window Blinds Order'
  );

  const reqDiscPct =
    totalSqFt >= 500
      ? clampNum(params.requestedAdditionalDiscountPercent ?? 0, 0, 50, 0)
      : 0;
  const reqDiscNote =
    totalSqFt >= 500 ? clampStr(params.requestedAdditionalDiscountNote ?? '', 300, '') : '';

  const orderUpdate: Record<string, unknown> = {
    poNumber: clampStr(params.poNumber || order.poNumber, 60, order.orderNumber),
    projectRef: clampStr(params.projectRef, 120, ''),
    shippingAddress: safeAddress,
    notes: clampStr(params.notes, 500, ''),
    itemCount: normalized.length,
    totalUnits,
    totalSqFt,
    shadeSummary,
    summaryPreview,
    wholesaleTotal: Number(wholesaleTotal.toFixed(2)),
    gst5Taxable: gstSummary.gst5Taxable,
    gst5Amount: gstSummary.gst5Amount,
    gst9Taxable: gstSummary.gst9Taxable,
    gst9Amount: gstSummary.gst9Amount,
    gst18Taxable: gstSummary.gst18Taxable,
    gst18Amount: gstSummary.gst18Amount,
    gstTotal: gstSummary.gstTotal,
    grandTotal: gstSummary.grandTotal,
    totalWeightKg: roundedWeightKg,
    chargeableWeightKg,
    transportCharge,
    requestedAdditionalDiscountPercent: reqDiscPct,
    requestedAdditionalDiscountNote: reqDiscNote,
    revisionNumber: nextRevision,
    revisedAt: revisedAtIso,
  };

  if (auth.currentUser) {
    const path = `orders/${order.id}`;
    try {
      const batch = writeBatch(db);
      const orderRef = doc(db, 'orders', order.id);
      batch.update(orderRef, {
        ...orderUpdate,
        updatedAt: serverTimestamp(),
      });

      const keptIds = new Set(normalized.map((n) => n.itemId));
      for (const oldId of originalItemIds) {
        if (!keptIds.has(oldId)) {
          batch.delete(doc(db, 'orders', order.id, 'items', oldId));
        }
      }
      for (const ni of normalized) {
        const itemRef = doc(db, 'orders', order.id, 'items', ni.itemId);
        if (ni.isExisting) {
          batch.update(itemRef, ni.payload);
        } else {
          batch.set(itemRef, {
            ...ni.payload,
            createdAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  } else if (params.token) {
    await apiRequest(`/api/dealer/orders/${encodeURIComponent(order.id)}`, params.token, {
      method: 'PUT',
      body: JSON.stringify({
        orderUpdate,
        items: normalized.map((n) => ({ ...n.payload, id: n.itemId })),
      }),
    });
  }

  const updatedOrder: OrderRecord = {
    ...order,
    ...(orderUpdate as Partial<OrderRecord>),
    updatedAt: revisedAtIso,
  };
  return {
    order: updatedOrder,
    items: normalized.map((n) => n.record),
  };
}

export function subscribeAdminOrders(
  onOrders: (orders: OrderRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'orders';
  // Query without orderBy so no order doc is ever silently dropped by missing timestamp/index
  const q = query(collection(db, path), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const mapped = snap.docs
        .map((d) => mapOrderDoc(d.id, d.data()))
        .sort((a, b) => {
          const ta = Date.parse(a.createdAt || '') || 0;
          const tb = Date.parse(b.createdAt || '') || 0;
          return tb - ta;
        });
      onOrders(mapped);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

export async function fetchAdminOrdersOnce(): Promise<OrderRecord[]> {
  const path = 'orders';
  try {
    const q = query(collection(db, path), limit(500));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapOrderDoc(d.id, d.data()))
      .sort((a, b) => {
        const ta = Date.parse(a.createdAt || '') || 0;
        const tb = Date.parse(b.createdAt || '') || 0;
        return tb - ta;
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function adminMirrorOrderToFirestore(
  order: OrderRecord,
  items: OrderItemRecord[] = []
): Promise<boolean> {
  if (!auth.currentUser || !order?.id) return false;
  const safeOrderId = sanitizeFirestoreId(order.id);
  try {
    const orderRef = doc(db, 'orders', safeOrderId);
    const existing = await getDoc(orderRef).catch(() => null);
    if (existing && existing.exists()) return false;

    const validStatus: OrderStatus =
      order.status === 'in_production' ||
      order.status === 'quality_check' ||
      order.status === 'dispatched' ||
      order.status === 'delivered' ||
      order.status === 'cancelled'
        ? order.status
        : 'submitted';
    const safeDealerId = sanitizeFirestoreId(order.dealerId, 'DEALER');
    const safeEmail = normalizeEmail(order.dealerEmail || '');
    const orderPayload: Record<string, unknown> = {
      orderNumber: clampStr(order.orderNumber || safeOrderId, 40, safeOrderId),
      dealerId: safeDealerId,
      dealerCode: clampStr(order.dealerCode || '', 40, ''),
      dealerCompany: clampStr(order.dealerCompany || 'Registered Dealer', 120, 'Registered Dealer'),
      dealerEmail:
        safeEmail.length >= 3 && safeEmail.includes('@')
          ? clampStr(safeEmail, 150)
          : 'dealer@ssgwindowblinds.in',
      poNumber: clampStr(order.poNumber || order.orderNumber || safeOrderId, 60, 'PO'),
      projectRef: clampStr(order.projectRef || '', 120, ''),
      requestedDeliveryDate: clampStr(order.requestedDeliveryDate || '', 30, ''),
      paymentTerms: order.paymentTerms === 'Net-60' ? 'Net-60' : 'Prepaid',
      paymentDeferred: order.paymentDeferred !== false,
      status: validStatus,
      itemCount: clampNum(Math.max(1, items.length || order.itemCount || 1), 1, 300, 1),
      totalUnits: clampNum(Math.max(1, order.totalUnits || 1), 1, 50000, 1),
      totalSqFt: clampNum(order.totalSqFt, 0, 1000000, 0),
      shadeSummary: clampStr(order.shadeSummary || '', 240, ''),
      wholesaleTotal: clampNum(order.wholesaleTotal, 0, 100000000, 0),
      gst5Taxable: clampNum(order.gst5Taxable, 0, 100000000, 0),
      gst5Amount: clampNum(order.gst5Amount, 0, 100000000, 0),
      ...(typeof order.gst9Taxable === 'number' && order.gst9Taxable >= 0
        ? { gst9Taxable: clampNum(order.gst9Taxable, 0, 100000000, 0) }
        : {}),
      ...(typeof order.gst9Amount === 'number' && order.gst9Amount >= 0
        ? { gst9Amount: clampNum(order.gst9Amount, 0, 100000000, 0) }
        : {}),
      gst18Taxable: clampNum(order.gst18Taxable, 0, 100000000, 0),
      gst18Amount: clampNum(order.gst18Amount, 0, 100000000, 0),
      gstTotal: clampNum(order.gstTotal, 0, 100000000, 0),
      grandTotal: clampNum(order.grandTotal, 0, 100000000, 0),
      totalWeightKg: clampNum(order.totalWeightKg, 0, 1000000, 0),
      chargeableWeightKg: clampNum(order.chargeableWeightKg, 0, 1000000, 0),
      transportCharge: clampNum(order.transportCharge, 0, 1000000, 0),
      summaryPreview: clampStr(order.summaryPreview || order.shadeSummary || 'Custom Blind Order', 240, 'Custom Blind Order'),
      shippingAddress: clampStr(order.shippingAddress || 'Receiving Warehouse', 300, 'Receiving Warehouse'),
      notes: clampStr(order.notes || '', 500, ''),
      dispatchCarrier: clampStr(order.dispatchCarrier || '', 80, ''),
      trackingNumber: clampStr(order.trackingNumber || '', 80, ''),
      estimatedDispatchDate: clampStr(order.estimatedDispatchDate || '', 30, ''),
      crateCount: clampNum(order.crateCount, 0, 1000, 0),
      ...(order.gstSlab ? { gstSlab: order.gstSlab } : {}),
      ...(typeof order.requestedAdditionalDiscountPercent === 'number'
        ? { requestedAdditionalDiscountPercent: clampNum(order.requestedAdditionalDiscountPercent, 0, 50, 0) }
        : {}),
      ...(order.requestedAdditionalDiscountNote
        ? { requestedAdditionalDiscountNote: clampStr(order.requestedAdditionalDiscountNote, 300, '') }
        : {}),
      ...(typeof order.additionalDiscountPercent === 'number'
        ? { additionalDiscountPercent: clampNum(order.additionalDiscountPercent, 0, 90, 0) }
        : {}),
      ...(typeof order.additionalDiscountAmount === 'number'
        ? { additionalDiscountAmount: clampNum(order.additionalDiscountAmount, 0, 100000000, 0) }
        : {}),
      ...(order.quoteStatus ? { quoteStatus: order.quoteStatus } : {}),
      ...(typeof order.quoteAdditionalDiscountPercent === 'number'
        ? { quoteAdditionalDiscountPercent: clampNum(order.quoteAdditionalDiscountPercent, 0, 90, 0) }
        : {}),
      ...(order.quoteMessage ? { quoteMessage: clampStr(order.quoteMessage, 300, '') } : {}),
      ...(order.quoteSentAt ? { quoteSentAt: clampStr(order.quoteSentAt, 60, '') } : {}),
      ...(order.quoteRespondedAt ? { quoteRespondedAt: clampStr(order.quoteRespondedAt, 60, '') } : {}),
      ...(typeof order.hasAttachmentPhoto === 'boolean' ? { hasAttachmentPhoto: order.hasAttachmentPhoto } : {}),
      ...(order.attachmentStatus ? { attachmentStatus: order.attachmentStatus } : {}),
      ...(order.attachmentAdminNote ? { attachmentAdminNote: clampStr(order.attachmentAdminNote, 300, '') } : {}),
      ...(typeof order.manualCourierCharge === 'number' && Number.isFinite(order.manualCourierCharge)
        ? { manualCourierCharge: clampNum(order.manualCourierCharge, 0, 100000, 0) }
        : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const batch = writeBatch(db);
    batch.set(orderRef, orderPayload);
    for (const item of items.slice(0, 250)) {
      const safeItemId = sanitizeFirestoreId(item.id || generateSafeId('LI'));
      const itemRef = doc(db, 'orders', safeOrderId, 'items', safeItemId);
      const parts = ([1, 2, 3, 4].includes(Number(item.splitParts)) ? Number(item.splitParts) : 1) as 1 | 2 | 3 | 4;
      batch.set(itemRef, {
        dealerId: safeDealerId,
        roomTag: clampStr(item.roomTag || '', 80, ''),
        shadeType: clampStr(item.shadeType || 'Roller Ready (With Pelmet)', 60, 'Roller Ready (With Pelmet)'),
        productId: clampStr(item.productId || 'roller-ready-with-pelmet', 80, 'roller-ready-with-pelmet'),
        productName: clampStr(item.productName || 'Roller Blind', 120, 'Roller Blind'),
        materialName: clampStr(item.materialName || 'Standard Fabric', 120, 'Standard Fabric'),
        materialCode: clampStr(item.materialCode || 'STD', 40, 'STD'),
        swatchHex: clampStr(item.swatchHex && item.swatchHex.length >= 4 ? item.swatchHex : '#64748B', 20, '#64748B'),
        unitSystem: item.unitSystem === 'cm' ? 'cm' : 'in',
        width: clampNum(item.width, 0.1, 2000, 48),
        height: clampNum(item.height, 0, 2000, 0),
        widthInches: clampNum(item.widthInches, 6, 400, 48),
        heightInches: clampNum(item.heightInches, 0, 400, 0),
        areaSqFt: clampNum(Math.max(12, item.areaSqFt || 0), 0, 2000, 12),
        withPelmet: Boolean(item.withPelmet),
        pelmetType: clampStr(item.pelmetType || 'Standard Pelmet', 80, 'Standard Pelmet'),
        mountType: item.mountType === 'Outside Mount' ? 'Outside Mount' : 'Inside Mount',
        controlSide: item.controlSide === 'Left' || item.controlSide === 'Motorized' ? item.controlSide : 'Right',
        mechanismSide: item.mechanismSide === 'Left' ? 'Left' : 'Right',
        calculatedMoq: clampNum(item.calculatedMoq, 1, 100, 1),
        quantity: clampNum(item.quantity, 1, 10000, 1),
        rrpUnitPrice: clampNum(item.rrpUnitPrice ?? item.unitWholesalePrice, 0, 1000000, 0),
        discountPercent: clampNum(item.discountPercent, 0, 90, 0),
        unitWholesalePrice: clampNum(item.unitWholesalePrice, 0, 1000000, 0),
        lineTotal: clampNum(item.lineTotal, 0, 100000000, 0),
        blindGstRate: item.blindGstRate === 5 || item.blindGstRate === 9 || item.blindGstRate === 18 ? item.blindGstRate : 5,
        blindGstAmount: clampNum(item.blindGstAmount, 0, 10000000, 0),
        motorUnitPrice: clampNum(item.motorUnitPrice, 0, 100000, 0),
        motorGstAmount: clampNum(item.motorGstAmount, 0, 10000000, 0),
        gstAmount: clampNum(item.gstAmount, 0, 10000000, 0),
        lineTotalWithGst: clampNum(item.lineTotalWithGst, 0, 100000000, 0),
        unitWeightGrams: clampNum(item.unitWeightGrams, 0, 100000, 0),
        lineWeightKg: clampNum(item.lineWeightKg, 0, 100000, 0),
        splitParts: parts,
        windowQuantity: clampNum(item.windowQuantity, 1, 10000, 1),
        windowWidth: clampNum(item.windowWidth ?? item.width, 0, 2000, 0),
        windowWidthInches: clampNum(item.windowWidthInches ?? item.widthInches, 0, 500, 0),
        remoteType: item.remoteType === 'single' || item.remoteType === 'dual' || item.remoteType === 'multi' ? item.remoteType : 'none',
        ...(item.customSpecsText ? { customSpecsText: clampStr(item.customSpecsText, 400) } : {}),
        ...(item.customDesignLink ? { customDesignLink: clampStr(item.customDesignLink, 300) } : {}),
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return true;
  } catch (err) {
    console.warn(`Firestore order mirror skipped for ${safeOrderId}:`, err);
    return false;
  }
}

export function mergeOrdersLists(
  firestoreList: OrderRecord[],
  serverList: OrderRecord[]
): OrderRecord[] {
  const byKey = new Map<string, OrderRecord>();

  const pickKey = (o: OrderRecord) => (o.id || o.orderNumber || '').trim();
  const pickNewer = (a: OrderRecord, b: OrderRecord): OrderRecord => {
    const tA = Date.parse(a.updatedAt || a.createdAt || '') || 0;
    const tB = Date.parse(b.updatedAt || b.createdAt || '') || 0;
    return tB >= tA ? b : a;
  };

  for (const o of firestoreList) {
    const key = pickKey(o);
    const existing = byKey.get(key);
    byKey.set(key, existing ? pickNewer(existing, o) : o);
  }
  for (const o of serverList) {
    const key = pickKey(o);
    const existing = byKey.get(key);
    byKey.set(key, existing ? pickNewer(existing, o) : o);
  }

  return Array.from(byKey.values()).sort((a, b) => {
    const ta = Date.parse(a.createdAt || '') || 0;
    const tb = Date.parse(b.createdAt || '') || 0;
    return tb - ta;
  });
}

export async function adminUpdateOrder(params: {
  order: OrderRecord;
  status: OrderStatus;
  dispatchCarrier?: string;
  trackingNumber?: string;
  estimatedDispatchDate?: string;
  crateCount?: number;
  notes?: string;
  manualCourierCharge?: number | null;
  additionalDiscountPercent?: number;
  items?: OrderItemRecord[];
  notifyClient?: boolean;
  notificationTitle?: string;
  notificationMessage?: string;
  token?: string | null;
}): Promise<OrderRecord> {
  const path = `orders/${params.order.id}`;

  let discountFields: Record<string, unknown> = {};
  if (params.additionalDiscountPercent !== undefined) {
    const discPercent = clampNum(params.additionalDiscountPercent, 0, 90, 0);
    const wholesale = params.order.wholesaleTotal;
    const discAmount = Number(((wholesale * discPercent) / 100).toFixed(2));
    if (params.items && params.items.length > 0) {
      const summary = aggregateOrderGst(
        params.items.map((i) => ({
          ...i,
          localId: i.id,
          moqBreakdown: {
            baseCategoryMoq: 1,
            dimensionAdjustment: 0,
            dimensionRuleLabel: '',
            pelmetAdjustment: 0,
            pelmetRuleLabel: '',
            finalMoq: i.calculatedMoq,
          },
          shadeType: i.shadeType as ConfiguredLineItem['shadeType'],
          unitSystem: i.unitSystem as ConfiguredLineItem['unitSystem'],
          mountType: i.mountType as ConfiguredLineItem['mountType'],
          controlSide: i.controlSide as ConfiguredLineItem['controlSide'],
          mechanismSide: (i.mechanismSide || 'Right') as ConfiguredLineItem['mechanismSide'],
          remoteType: (i.remoteType || 'none') as ConfiguredLineItem['remoteType'],
          splitParts: (i.splitParts || 1) as ConfiguredLineItem['splitParts'],
        })),
        {
          gstSlab: params.order.gstSlab,
          additionalDiscountPercent: discPercent,
        }
      );

      discountFields = {
        additionalDiscountPercent: discPercent,
        additionalDiscountAmount: discAmount,
        quoteAdditionalDiscountPercent: discPercent,
        gst5Taxable: summary.gst5Taxable,
        gst5Amount: summary.gst5Amount,
        gst9Taxable: summary.gst9Taxable,
        gst9Amount: summary.gst9Amount,
        gst18Taxable: summary.gst18Taxable,
        gst18Amount: summary.gst18Amount,
        gstTotal: summary.gstTotal,
        grandTotal: summary.grandTotal,
      };
    } else {
      const prevAmt = params.order.additionalDiscountAmount || 0;
      const prevScale =
        wholesale > 0 && prevAmt > 0 ? Math.max(0.001, (wholesale - prevAmt) / wholesale) : 1;
      const nextScale =
        wholesale > 0 ? Math.max(0, wholesale - discAmount) / wholesale : 1;
      const ratio = nextScale / prevScale;
      const gst5Taxable = Number(((params.order.gst5Taxable || 0) * ratio).toFixed(2));
      const gst5Amount = Number(((gst5Taxable * 5) / 100).toFixed(2));
      const gst9Taxable = Number(((params.order.gst9Taxable || 0) * ratio).toFixed(2));
      const gst9Amount = Number(((gst9Taxable * 9) / 100).toFixed(2));
      const gst18Taxable = Number(((params.order.gst18Taxable || 0) * ratio).toFixed(2));
      const gst18Amount = Number(((gst18Taxable * 18) / 100).toFixed(2));
      const gstTotal = Number((gst5Amount + gst9Amount + gst18Amount).toFixed(2));
      const grandTotal = Math.round(
        Number((Math.max(0, wholesale - discAmount) + gstTotal).toFixed(2))
      );

      discountFields = {
        additionalDiscountPercent: discPercent,
        additionalDiscountAmount: discAmount,
        quoteAdditionalDiscountPercent: discPercent,
        gst5Taxable,
        gst5Amount,
        gst9Taxable,
        gst9Amount,
        gst18Taxable,
        gst18Amount,
        gstTotal,
        grandTotal,
      };
    }
  }

  try {
    await updateDoc(doc(db, 'orders', params.order.id), {
      status: params.status,
      dispatchCarrier: clampStr(
        params.dispatchCarrier ?? params.order.dispatchCarrier,
        80,
        ''
      ),
      trackingNumber: clampStr(
        params.trackingNumber ?? params.order.trackingNumber,
        80,
        ''
      ),
      estimatedDispatchDate: clampStr(
        params.estimatedDispatchDate ?? params.order.estimatedDispatchDate,
        30,
        ''
      ),
      crateCount: clampNum(params.crateCount ?? params.order.crateCount, 0, 1000, 0),
      notes: clampStr(params.notes ?? params.order.notes, 500, ''),
      ...(params.manualCourierCharge === null
        ? { manualCourierCharge: deleteField() }
        : typeof params.manualCourierCharge === 'number' &&
            Number.isFinite(params.manualCourierCharge)
          ? {
              manualCourierCharge: Number(
                clampNum(params.manualCourierCharge, 0, 100000, 0).toFixed(2)
              ),
            }
          : {}),
      ...discountFields,
      updatedAt: serverTimestamp(),
    });

    if (params.notifyClient) {
      const notifId = generateSafeId('NOTIF');
      try {
        await setDoc(doc(db, 'notifications', notifId), {
          dealerId: params.order.dealerId,
          orderId: params.order.id,
          orderNumber: clampStr(params.order.orderNumber, 40),
          status: params.status,
          title: clampStr(
            params.notificationTitle || `Order ${params.order.orderNumber} updated`,
            120
          ),
          message: clampStr(
            params.notificationMessage || `Order status updated to ${params.status}.`,
            400
          ),
          read: false,
          createdAt: serverTimestamp(),
        });
      } catch (notifErr) {
        handleFirestoreError(notifErr, OperationType.CREATE, `notifications/${notifId}`);
      }
    }

    // Call server to keep Express store and dealer balance in sync
    try {
      await apiRequest(
        `/api/admin/orders/${encodeURIComponent(params.order.id)}`,
        params.token || null,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: params.status,
            dispatchCarrier: params.dispatchCarrier,
            trackingNumber: params.trackingNumber,
            estimatedDispatchDate: params.estimatedDispatchDate,
            crateCount: params.crateCount,
            notes: params.notes,
            ...(params.manualCourierCharge !== undefined
              ? { manualCourierCharge: params.manualCourierCharge }
              : {}),
            additionalDiscountPercent: params.additionalDiscountPercent,
            ...(params.additionalDiscountPercent !== undefined
              ? { quoteAdditionalDiscountPercent: clampNum(params.additionalDiscountPercent, 0, 90, 0) }
              : {}),
            notifyClient: params.notifyClient,
            notificationTitle: params.notificationTitle,
            notificationMessage: params.notificationMessage,
            orderSnapshot: params.order,
          }),
        }
      );
    } catch (apiErr) {
      console.warn('Express order sync notice:', apiErr);
    }

    const updatedSnap = await getDoc(doc(db, 'orders', params.order.id));
    if (!updatedSnap.exists()) throw new Error('Order not found after update.');
    return mapOrderDoc(updatedSnap.id, updatedSnap.data());
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminApplyOrderDiscount(params: {
  order: OrderRecord;
  additionalDiscountPercent: number;
  dealerGstSlab?: GstSlab;
  items?: OrderItemRecord[];
  token?: string | null;
}): Promise<OrderRecord> {
  const path = `orders/${params.order.id}`;
  const discPercent = Number(clampNum(params.additionalDiscountPercent, 0, 90, 0).toFixed(2));
  const wholesale = params.order.wholesaleTotal || 0;
  const discAmount = Number(((wholesale * discPercent) / 100).toFixed(2));
  const effectiveSlab = params.order.gstSlab ?? params.dealerGstSlab;

  let discountFields: Record<string, number>;
  if (params.items && params.items.length > 0) {
    const summary = aggregateOrderGst(
      params.items.map((i) => ({
        ...i,
        localId: i.id,
        moqBreakdown: {
          baseCategoryMoq: 1,
          dimensionAdjustment: 0,
          dimensionRuleLabel: '',
          pelmetAdjustment: 0,
          pelmetRuleLabel: '',
          finalMoq: i.calculatedMoq,
        },
        shadeType: i.shadeType as ConfiguredLineItem['shadeType'],
        unitSystem: i.unitSystem as ConfiguredLineItem['unitSystem'],
        mountType: i.mountType as ConfiguredLineItem['mountType'],
        controlSide: i.controlSide as ConfiguredLineItem['controlSide'],
        mechanismSide: (i.mechanismSide || 'Right') as ConfiguredLineItem['mechanismSide'],
        remoteType: (i.remoteType || 'none') as ConfiguredLineItem['remoteType'],
        splitParts: (i.splitParts || 1) as ConfiguredLineItem['splitParts'],
      })),
      {
        gstSlab: effectiveSlab,
        additionalDiscountPercent: discPercent,
        additionalDiscountAmount: discAmount,
      }
    );

    discountFields = {
      additionalDiscountPercent: discPercent,
      additionalDiscountAmount: summary.additionalDiscountAmount,
      quoteAdditionalDiscountPercent: discPercent,
      gst5Taxable: summary.gst5Taxable,
      gst5Amount: summary.gst5Amount,
      gst9Taxable: summary.gst9Taxable,
      gst9Amount: summary.gst9Amount,
      gst18Taxable: summary.gst18Taxable,
      gst18Amount: summary.gst18Amount,
      gstTotal: summary.gstTotal,
      grandTotal: summary.grandTotal,
    };
  } else {
    const prevAmt = params.order.additionalDiscountAmount || 0;
    const prevSumTaxable =
      (params.order.gst5Taxable || 0) +
      (params.order.gst9Taxable || 0) +
      (params.order.gst18Taxable || 0);
    const alreadyDiscounted =
      prevAmt > 0 && wholesale > 0 && Math.abs(prevSumTaxable - (wholesale - prevAmt)) <= 2;
    const prevScale =
      alreadyDiscounted && wholesale > 0
        ? Math.max(0.001, (wholesale - prevAmt) / wholesale)
        : 1;
    const nextScale =
      wholesale > 0 ? Math.max(0, wholesale - discAmount) / wholesale : 1;
    const ratio = nextScale / prevScale;
    const gst5Taxable = Number(((params.order.gst5Taxable || 0) * ratio).toFixed(2));
    const gst5Amount = Number(((gst5Taxable * 5) / 100).toFixed(2));
    const gst9Taxable = Number(((params.order.gst9Taxable || 0) * ratio).toFixed(2));
    const gst9Amount = Number(((gst9Taxable * 9) / 100).toFixed(2));
    const gst18Taxable = Number(((params.order.gst18Taxable || 0) * ratio).toFixed(2));
    const gst18Amount = Number(((gst18Taxable * 18) / 100).toFixed(2));
    const gstTotal = Number((gst5Amount + gst9Amount + gst18Amount).toFixed(2));
    const grandTotal = Math.round(
      Number((Math.max(0, wholesale - discAmount) + gstTotal).toFixed(2))
    );

    discountFields = {
      additionalDiscountPercent: discPercent,
      additionalDiscountAmount: discAmount,
      quoteAdditionalDiscountPercent: discPercent,
      gst5Taxable,
      gst5Amount,
      gst9Taxable,
      gst9Amount,
      gst18Taxable,
      gst18Amount,
      gstTotal,
      grandTotal,
    };
  }

  try {
    await updateDoc(doc(db, 'orders', params.order.id), {
      ...discountFields,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.error(`Firestore discount update failed at ${path}:`, {
      err,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      discountFields,
    });
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (rawMsg.toLowerCase().includes('insufficient permissions')) {
      const acct = auth.currentUser?.email || 'current account';
      throw new Error(`Permission denied for ${acct} on ${path}. Re-sign in as Admin and retry.`);
    }
    throw new Error(rawMsg || 'Permission denied while updating discount.');
  }

  // Keep Express store in sync in the background (non-blocking for Firestore-only orders)
  void apiRequest(
    `/api/admin/orders/${encodeURIComponent(params.order.id)}`,
    params.token || null,
    {
      method: 'PATCH',
      body: JSON.stringify({
        status: params.order.status,
        additionalDiscountPercent: discPercent,
        quoteAdditionalDiscountPercent: discPercent,
        orderSnapshot: params.order,
      }),
    }
  ).catch((apiErr) => {
    console.warn('Express discount sync notice:', apiErr);
  });

  return {
    ...params.order,
    ...discountFields,
    updatedAt: new Date().toISOString(),
  };
}

export async function adminSendOrderQuote(params: {
  order: OrderRecord;
  additionalDiscountPercent: number;
  quoteMessage: string;
  items?: OrderItemRecord[];
  token?: string | null;
}): Promise<OrderRecord> {
  const path = `orders/${params.order.id}`;
  const discPercent = clampNum(params.additionalDiscountPercent, 0, 90, 0);
  const wholesale = params.order.wholesaleTotal;
  const discAmount = Number(((wholesale * discPercent) / 100).toFixed(2));
  const nowIso = new Date().toISOString();
  const cleanMsg = clampStr(
    params.quoteMessage ||
      (discPercent > 0
        ? `Special additional ${discPercent}% trade discount offered on your order.`
        : 'Final quotation ready for your confirmation.'),
    300
  );

  let discountFields: Record<string, unknown> = {
    additionalDiscountPercent: discPercent,
    additionalDiscountAmount: discAmount,
    quoteStatus: 'pending_customer',
    quoteAdditionalDiscountPercent: discPercent,
    quoteMessage: cleanMsg,
    quoteSentAt: nowIso,
  };

  if (params.items && params.items.length > 0) {
    const summary = aggregateOrderGst(
      params.items.map((i) => ({
        ...i,
        localId: i.id,
        moqBreakdown: {
          baseCategoryMoq: 1,
          dimensionAdjustment: 0,
          dimensionRuleLabel: '',
          pelmetAdjustment: 0,
          pelmetRuleLabel: '',
          finalMoq: i.calculatedMoq,
        },
        shadeType: i.shadeType as ConfiguredLineItem['shadeType'],
        unitSystem: i.unitSystem as ConfiguredLineItem['unitSystem'],
        mountType: i.mountType as ConfiguredLineItem['mountType'],
        controlSide: i.controlSide as ConfiguredLineItem['controlSide'],
        mechanismSide: (i.mechanismSide || 'Right') as ConfiguredLineItem['mechanismSide'],
        remoteType: (i.remoteType || 'none') as ConfiguredLineItem['remoteType'],
        splitParts: (i.splitParts || 1) as ConfiguredLineItem['splitParts'],
      })),
      {
        gstSlab: params.order.gstSlab,
        additionalDiscountPercent: discPercent,
      }
    );

    discountFields = {
      ...discountFields,
      gst5Taxable: summary.gst5Taxable,
      gst5Amount: summary.gst5Amount,
      gst9Taxable: summary.gst9Taxable,
      gst9Amount: summary.gst9Amount,
      gst18Taxable: summary.gst18Taxable,
      gst18Amount: summary.gst18Amount,
      gstTotal: summary.gstTotal,
      grandTotal: summary.grandTotal,
    };
  } else {
    const prevAmt = params.order.additionalDiscountAmount || 0;
    const prevScale =
      wholesale > 0 && prevAmt > 0 ? Math.max(0.001, (wholesale - prevAmt) / wholesale) : 1;
    const nextScale =
      wholesale > 0 ? Math.max(0, wholesale - discAmount) / wholesale : 1;
    const ratio = nextScale / prevScale;
    const gst5Taxable = Number(((params.order.gst5Taxable || 0) * ratio).toFixed(2));
    const gst5Amount = Number(((gst5Taxable * 5) / 100).toFixed(2));
    const gst9Taxable = Number(((params.order.gst9Taxable || 0) * ratio).toFixed(2));
    const gst9Amount = Number(((gst9Taxable * 9) / 100).toFixed(2));
    const gst18Taxable = Number(((params.order.gst18Taxable || 0) * ratio).toFixed(2));
    const gst18Amount = Number(((gst18Taxable * 18) / 100).toFixed(2));
    const gstTotal = Number((gst5Amount + gst9Amount + gst18Amount).toFixed(2));
    const grandTotal = Math.round(
      Number((Math.max(0, wholesale - discAmount) + gstTotal).toFixed(2))
    );

    discountFields = {
      ...discountFields,
      gst5Taxable,
      gst5Amount,
      gst9Taxable,
      gst9Amount,
      gst18Taxable,
      gst18Amount,
      gstTotal,
      grandTotal,
    };
  }

  let firestoreResult: OrderRecord | null = null;
  if (auth.currentUser) {
    try {
      const snap = await getDoc(doc(db, 'orders', params.order.id));
      if (snap.exists()) {
        await updateDoc(doc(db, 'orders', params.order.id), {
          ...discountFields,
          updatedAt: serverTimestamp(),
        });

        const notifId = generateSafeId('NOTIF');
        await setDoc(doc(db, 'notifications', notifId), {
          dealerId: params.order.dealerId,
          orderId: params.order.id,
          orderNumber: clampStr(params.order.orderNumber, 40),
          status: params.order.status,
          title: clampStr(
            `Quotation Ready — ${discPercent > 0 ? `${discPercent}% Extra Discount` : params.order.orderNumber}`,
            120
          ),
          message: clampStr(
            `${cleanMsg} Open Order History to Accept & Confirm for production.`,
            400
          ),
          read: false,
          createdAt: serverTimestamp(),
        });

        const updatedSnap = await getDoc(doc(db, 'orders', params.order.id));
        if (updatedSnap.exists()) {
          firestoreResult = mapOrderDoc(updatedSnap.id, updatedSnap.data());
        }
      }
    } catch (err) {
      if (!params.token) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    }
  }

  let serverResult: OrderRecord | null = null;
  try {
    const res = await apiRequest<{ order: OrderRecord }>(
      `/api/admin/orders/${encodeURIComponent(params.order.id)}`,
      params.token || null,
      {
        method: 'PATCH',
        body: JSON.stringify({
          status: params.order.status,
          additionalDiscountPercent: discPercent,
          quoteStatus: 'pending_customer',
          quoteAdditionalDiscountPercent: discPercent,
          quoteMessage: cleanMsg,
          quoteSentAt: nowIso,
          notifyClient: true,
          notificationTitle: `Quotation Sent — ${discPercent > 0 ? `${discPercent}% Extra Discount` : params.order.orderNumber}`,
          notificationMessage: `${cleanMsg} Open Order History to Accept & Confirm.`,
        }),
      }
    );
    if (res?.order) serverResult = res.order;
  } catch (err) {
    if (!firestoreResult) throw err instanceof Error ? err : new Error('Failed to send quotation.');
  }

  return firestoreResult || serverResult!;
}

export async function dealerRespondToOrderQuote(
  order: OrderRecord,
  accept: boolean,
  token?: string | null
): Promise<OrderRecord> {
  const nowIso = new Date().toISOString();
  const nextQuoteStatus: QuoteStatus = accept ? 'accepted' : 'rejected';
  const nextOrderStatus: OrderStatus = accept ? 'in_production' : order.status;

  let firestoreResult: OrderRecord | null = null;
  let firestoreError: unknown = null;
  if (auth.currentUser) {
    const runQuoteUpdate = async () => {
      const snap = await getDoc(doc(db, 'orders', order.id));
      if (snap.exists()) {
        await updateDoc(doc(db, 'orders', order.id), {
          quoteStatus: nextQuoteStatus,
          quoteRespondedAt: nowIso,
          ...(accept ? { status: nextOrderStatus } : {}),
          updatedAt: serverTimestamp(),
        });
        const updatedSnap = await getDoc(doc(db, 'orders', order.id));
        if (updatedSnap.exists()) {
          firestoreResult = mapOrderDoc(updatedSnap.id, updatedSnap.data());
        }
      }
    };
    try {
      await auth.currentUser.getIdToken(false).catch(() => null);
      await runQuoteUpdate();
    } catch (err) {
      const errCode =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '').toLowerCase()
          : '';
      const errMsg = err instanceof Error ? err.message.toLowerCase() : '';
      if (
        errCode.includes('permission-denied') ||
        errCode.includes('unauthenticated') ||
        errMsg.includes('missing or insufficient permissions')
      ) {
        try {
          await auth.currentUser.getIdToken(true).catch(() => null);
          await runQuoteUpdate();
        } catch (retryErr) {
          firestoreError = retryErr;
          if (!token) {
            handleFirestoreError(retryErr, OperationType.UPDATE, `orders/${order.id}`);
          }
        }
      } else {
        firestoreError = err;
        if (!token) {
          handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
        }
      }
    }
  }

  let serverResult: OrderRecord | null = null;
  try {
    const res = await apiRequest<{ order: OrderRecord }>(
      `/api/dealer/orders/${encodeURIComponent(order.id)}/quote-response`,
      token || null,
      {
        method: 'POST',
        body: JSON.stringify({ accept }),
      }
    );
    if (res?.order) serverResult = res.order;
  } catch (err) {
    if (!firestoreResult) {
      const srvStatus =
        err && typeof err === 'object' && 'status' in err
          ? Number((err as { status?: unknown }).status)
          : 0;
      if ((srvStatus === 405 || srvStatus === 404) && firestoreError) {
        const raw = firestoreError instanceof Error ? firestoreError.message : String(firestoreError);
        const lower = raw.toLowerCase();
        if (lower.includes('permission') || lower.includes('insufficient')) {
          throw new Error(
            'Unable to confirm quotation right now. Please refresh, sign in again, or contact SSG Admin.'
          );
        }
        throw new Error(raw || 'Failed to update quotation response.');
      }
      throw err instanceof Error ? err : new Error('Failed to update quotation response.');
    }
  }

  return firestoreResult || serverResult!;
}

// ---------------------------------------------------------------------------
// Order Handwritten Photo Attachments & Admin Review
// ---------------------------------------------------------------------------

export async function saveOrderAttachment(params: {
  orderId: string;
  dealerId: string;
  imageDataUrl: string;
  fileName: string;
  token?: string | null;
  skipOrderHeaderUpdate?: boolean;
}): Promise<OrderAttachmentRecord> {
  const cleanFileName = clampStr(params.fileName || 'handwritten-order.jpg', 120);
  if (!params.imageDataUrl || params.imageDataUrl.length > 255000) {
    throw new Error('Preview copy is too large. Full-quality files up to 50 MB are uploaded separately.');
  }
  const nowIso = new Date().toISOString();

  if (auth.currentUser) {
    try {
      await setDoc(doc(db, 'orderAttachments', params.orderId), {
        orderId: params.orderId,
        dealerId: params.dealerId,
        imageDataUrl: params.imageDataUrl,
        fileName: cleanFileName,
        status: 'pending',
        adminNote: '',
        updatedAt: serverTimestamp(),
      });
      if (!params.skipOrderHeaderUpdate) {
        const orderSnap = await getDoc(doc(db, 'orders', params.orderId)).catch(() => null);
        if (orderSnap && orderSnap.exists()) {
          await updateDoc(doc(db, 'orders', params.orderId), {
            hasAttachmentPhoto: true,
            attachmentStatus: 'pending',
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (err) {
      if (!params.token) {
        handleFirestoreError(err, OperationType.WRITE, `orderAttachments/${params.orderId}`);
      }
    }
  }

  try {
    const res = await apiRequest<{ attachment: OrderAttachmentRecord }>(
      `/api/dealer/orders/${encodeURIComponent(params.orderId)}/attachment`,
      params.token || null,
      {
        method: 'POST',
        body: JSON.stringify({
          imageDataUrl: params.imageDataUrl,
          fileName: cleanFileName,
        }),
      }
    );
    if (res?.attachment) return res.attachment;
  } catch {
    // Firestore succeeded
  }

  return {
    orderId: params.orderId,
    dealerId: params.dealerId,
    imageDataUrl: params.imageDataUrl,
    fileName: cleanFileName,
    status: 'pending',
    adminNote: '',
    updatedAt: nowIso,
  };
}

export async function fetchOrderAttachment(
  orderId: string,
  token?: string | null
): Promise<OrderAttachmentRecord | null> {
  if (auth.currentUser) {
    try {
      const snap = await getDoc(doc(db, 'orderAttachments', orderId));
      if (snap.exists()) {
        const data = snap.data();
        return {
          orderId: clampStr(data.orderId, 128, orderId),
          dealerId: clampStr(data.dealerId, 128, ''),
          imageDataUrl: typeof data.imageDataUrl === 'string' ? data.imageDataUrl : '',
          fileName: clampStr(data.fileName, 120, 'handwritten-order.jpg'),
          status:
            data.status === 'confirmed' || data.status === 'unclear' || data.status === 'pending'
              ? (data.status as AttachmentStatus)
              : 'pending',
          adminNote: clampStr(data.adminNote, 300, '') || undefined,
          updatedAt: tsToIso(data.updatedAt),
        };
      }
    } catch {
      // Fallback to Express
    }
  }

  try {
    const res = await apiRequest<{ attachment: OrderAttachmentRecord | null }>(
      `/api/orders/${encodeURIComponent(orderId)}/attachment`,
      token || null
    );
    return res?.attachment || null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Admin Ultra-Compact Dispatch Proof Photos (~35–55 KB WebP) + Notification
// ---------------------------------------------------------------------------

export async function saveDispatchPhoto(params: {
  order: OrderRecord;
  imageDataUrl: string;
  fileName: string;
  note?: string;
  notifyCustomer?: boolean;
  token?: string | null;
}): Promise<DispatchPhotoRecord> {
  const cleanFileName = clampStr(params.fileName || 'dispatch-proof.webp', 120);
  const cleanNote = clampStr(params.note || '', 240, '');
  if (!params.imageDataUrl || !/^data:image\/(webp|jpeg|jpg|png);base64,.+$/.test(params.imageDataUrl)) {
    throw new Error('Invalid image format. Please select a valid photo.');
  }
  if (params.imageDataUrl.length > 88000) {
    throw new Error('Dispatch photo is too large. Please pick a clearer photo compressed under ~65 KB.');
  }
  const nowIso = new Date().toISOString();
  const shouldNotify = params.notifyCustomer !== false;

  if (auth.currentUser) {
    try {
      const payload: Record<string, unknown> = {
        orderId: params.order.id,
        dealerId: params.order.dealerId,
        imageDataUrl: params.imageDataUrl,
        fileName: cleanFileName,
        updatedAt: serverTimestamp(),
      };
      if (cleanNote) payload.note = cleanNote;
      await setDoc(doc(db, 'dispatchPhotos', params.order.id), payload);

      const orderSnap = await getDoc(doc(db, 'orders', params.order.id)).catch(() => null);
      if (orderSnap && orderSnap.exists()) {
        await updateDoc(doc(db, 'orders', params.order.id), {
          hasDispatchPhoto: true,
          updatedAt: serverTimestamp(),
        });
      }

      if (shouldNotify) {
        const notifId = generateSafeId('NOTIF');
        await setDoc(doc(db, 'notifications', notifId), {
          dealerId: params.order.dealerId,
          orderId: params.order.id,
          orderNumber: clampStr(params.order.orderNumber, 40),
          status: params.order.status === 'delivered' ? 'delivered' : 'dispatched',
          title: clampStr(`Order Dispatched with Photo — ${params.order.orderNumber}`, 120),
          message: clampStr(
            cleanNote
              ? `Aapka order dispatch ho gaya hai! Note: ${cleanNote} (Photo dekhne ke liye Order kholein.)`
              : 'Aapka item dispatch ho gaya hai! Dispatch proof photo dekhne ke liye My Orders mein ye order kholein.',
            400
          ),
          read: false,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      if (!params.token) {
        handleFirestoreError(err, OperationType.WRITE, `dispatchPhotos/${params.order.id}`);
      }
    }
  }

  try {
    const res = await apiRequest<{ photo: DispatchPhotoRecord }>(
      `/api/admin/orders/${encodeURIComponent(params.order.id)}/dispatch-photo`,
      params.token || null,
      {
        method: 'POST',
        body: JSON.stringify({
          imageDataUrl: params.imageDataUrl,
          fileName: cleanFileName,
          note: cleanNote,
          notifyCustomer: shouldNotify,
          dealerId: params.order.dealerId,
          orderNumber: params.order.orderNumber,
          status: params.order.status,
        }),
      }
    );
    if (res?.photo) return res.photo;
  } catch {
    // Firestore succeeded
  }

  return {
    orderId: params.order.id,
    dealerId: params.order.dealerId,
    imageDataUrl: params.imageDataUrl,
    fileName: cleanFileName,
    note: cleanNote || undefined,
    updatedAt: nowIso,
  };
}

export async function fetchDispatchPhoto(
  orderId: string,
  token?: string | null
): Promise<DispatchPhotoRecord | null> {
  if (auth.currentUser) {
    try {
      const snap = await getDoc(doc(db, 'dispatchPhotos', orderId));
      if (snap.exists()) {
        const data = snap.data();
        return {
          orderId: clampStr(data.orderId, 128, orderId),
          dealerId: clampStr(data.dealerId, 128, ''),
          imageDataUrl: typeof data.imageDataUrl === 'string' ? data.imageDataUrl : '',
          fileName: clampStr(data.fileName, 120, 'dispatch-proof.webp'),
          note: clampStr(data.note, 240, '') || undefined,
          updatedAt: tsToIso(data.updatedAt),
        };
      }
    } catch {
      // Fallback to Express
    }
  }

  try {
    const res = await apiRequest<{ photo: DispatchPhotoRecord | null }>(
      `/api/orders/${encodeURIComponent(orderId)}/dispatch-photo`,
      token || null
    );
    return res?.photo || null;
  } catch {
    return null;
  }
}

export async function deleteDispatchPhoto(
  orderId: string,
  token?: string | null
): Promise<void> {
  if (auth.currentUser) {
    try {
      await deleteDoc(doc(db, 'dispatchPhotos', orderId));
      const orderSnap = await getDoc(doc(db, 'orders', orderId)).catch(() => null);
      if (orderSnap && orderSnap.exists()) {
        await updateDoc(doc(db, 'orders', orderId), {
          hasDispatchPhoto: false,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      if (!paramsOrNull(token)) {
        handleFirestoreError(err, OperationType.DELETE, `dispatchPhotos/${orderId}`);
      }
    }
  }
  await apiRequest(`/api/admin/orders/${encodeURIComponent(orderId)}/dispatch-photo`, token || null, {
    method: 'DELETE',
  }).catch(() => null);
}

function paramsOrNull(val?: string | null): string | null {
  return val && val.trim() ? val : null;
}

export async function adminReviewOrderAttachment(params: {
  order: OrderRecord;
  status: 'confirmed' | 'unclear';
  adminNote: string;
  token?: string | null;
}): Promise<OrderRecord> {
  const cleanNote = clampStr(params.adminNote, 300, '');
  let firestoreResult: OrderRecord | null = null;

  if (auth.currentUser) {
    try {
      const orderSnap = await getDoc(doc(db, 'orders', params.order.id));
      if (orderSnap.exists()) {
        await updateDoc(doc(db, 'orders', params.order.id), {
          attachmentStatus: params.status,
          attachmentAdminNote: cleanNote,
          updatedAt: serverTimestamp(),
        });
        const attSnap = await getDoc(doc(db, 'orderAttachments', params.order.id)).catch(() => null);
        if (attSnap && attSnap.exists()) {
          await updateDoc(doc(db, 'orderAttachments', params.order.id), {
            status: params.status,
            adminNote: cleanNote,
            updatedAt: serverTimestamp(),
          });
        }

        const notifId = generateSafeId('NOTIF');
        await setDoc(doc(db, 'notifications', notifId), {
          dealerId: params.order.dealerId,
          orderId: params.order.id,
          orderNumber: clampStr(params.order.orderNumber, 40),
          status: params.order.status,
          title:
            params.status === 'unclear'
              ? `Photo Clarification Needed — ${params.order.orderNumber}`
              : `Handwritten Sizes Verified — ${params.order.orderNumber}`,
          message: clampStr(
            cleanNote ||
              (params.status === 'unclear'
                ? 'Photo clear nahi hai — kripya Excel template me sizes dalein ya saaf photo dobara bhejein.'
                : 'Admin verified your handwritten size sheet photo.'),
            400
          ),
          read: false,
          createdAt: serverTimestamp(),
        });

        const updated = await getDoc(doc(db, 'orders', params.order.id));
        if (updated.exists()) {
          firestoreResult = mapOrderDoc(updated.id, updated.data());
        }
      }
    } catch (err) {
      if (!params.token) {
        handleFirestoreError(err, OperationType.UPDATE, `orders/${params.order.id}`);
      }
    }
  }

  let serverResult: OrderRecord | null = null;
  try {
    const res = await apiRequest<{ order: OrderRecord }>(
      `/api/admin/orders/${encodeURIComponent(params.order.id)}/attachment-review`,
      params.token || null,
      {
        method: 'PATCH',
        body: JSON.stringify({
          status: params.status,
          adminNote: cleanNote,
        }),
      }
    );
    if (res?.order) serverResult = res.order;
  } catch (err) {
    if (!firestoreResult) throw err instanceof Error ? err : new Error('Failed to review attachment.');
  }

  return firestoreResult || serverResult!;
}

// ---------------------------------------------------------------------------
// Dynamic Custom Products & Component Builder
// ---------------------------------------------------------------------------

function mapCustomProductDoc(id: string, data: Record<string, unknown>): CustomProductDefinition {
  const gstRaw = Number(data.gstRate);
  const gstRate: 5 | 9 | 18 = gstRaw === 9 ? 9 : gstRaw === 5 ? 5 : 18;
  const pricingModel =
    data.pricingModel === 'per_running_ft' || data.pricingModel === 'per_unit'
      ? data.pricingModel
      : 'per_sqft';

  const rawFields = Array.isArray(data.fields) ? (data.fields as CustomProductField[]) : [];

  const product: CustomProductDefinition = {
    id: clampStr(data.id, 80, id) || id,
    code: clampStr(data.code, 40, id.toUpperCase()),
    name: clampStr(data.name, 120, 'Custom Product'),
    categoryLabel: clampStr(data.categoryLabel, 60, 'Custom Line'),
    description: clampStr(data.description, 400, ''),
    pricingModel,
    basePrice: clampNum(data.basePrice, 0, 1000000, 0),
    minChargeableSqFt: clampNum(data.minChargeableSqFt, 0, 1000, 0),
    minWidthIn: clampNum(data.minWidthIn, 6, 400, 6),
    maxWidthIn: clampNum(data.maxWidthIn, 6, 400, 400),
    minHeightIn: clampNum(data.minHeightIn, 0, 400, 0),
    maxHeightIn: clampNum(data.maxHeightIn, 0, 400, 400),
    allowHeightZero: Boolean(data.allowHeightZero),
    gstRate,
    moq: clampNum(data.moq, 1, 100, 1),
    active: data.active !== false,
    fields: rawFields.slice(0, 25),
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };

  return sanitizeCurtainTrackDefinition(sanitizeCustomizedBlindDefinition(product));
}

export async function fetchCustomProducts(
  token?: string | null
): Promise<CustomProductDefinition[]> {
  const byId = new Map<string, CustomProductDefinition>();

  if (auth.currentUser) {
    try {
      const snap = await getDocs(query(collection(db, 'customProducts'), limit(100)));
      for (const d of snap.docs) {
        const mapped = mapCustomProductDoc(d.id, d.data());
        byId.set(mapped.id, mapped);
      }
    } catch {
      // Continue to Express fallback
    }
  }

  try {
    const res = await apiRequest<{ products: CustomProductDefinition[] }>(
      '/api/custom-products',
      token || null
    );
    for (const p of res?.products || []) {
      const existing = byId.get(p.id);
      if (!existing || Date.parse(p.updatedAt || '') > Date.parse(existing.updatedAt || '')) {
        byId.set(p.id, p);
      }
    }
  } catch {
    // Ignore if unavailable
  }

  return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function subscribeCustomProducts(
  onProducts: (products: CustomProductDefinition[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'customProducts'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onProducts(snap.docs.map((d) => mapCustomProductDoc(d.id, d.data())));
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export async function saveCustomProduct(
  product: CustomProductDefinition,
  token?: string | null
): Promise<CustomProductDefinition> {
  const cleanId =
    clampStr(product.id.replace(/[^a-zA-Z0-9_-]/g, ''), 80) || generateSafeId('CP');
  const minW = clampNum(product.minWidthIn, 6, 400, 6);
  const maxW = Math.max(minW, clampNum(product.maxWidthIn, 6, 400, 400));
  const minH = clampNum(product.minHeightIn, 0, 400, 0);
  const maxH = Math.max(minH, clampNum(product.maxHeightIn, 0, 400, 400));
  const nowIso = new Date().toISOString();

  const normalized: CustomProductDefinition = {
    id: cleanId,
    code: clampStr(product.code.toUpperCase().replace(/[^A-Z0-9_-]/g, ''), 40, cleanId.toUpperCase()),
    name: clampStr(product.name, 120, 'Custom Product'),
    categoryLabel: clampStr(product.categoryLabel, 60, 'Custom Line'),
    description: clampStr(product.description, 400, ''),
    pricingModel:
      product.pricingModel === 'per_running_ft' || product.pricingModel === 'per_unit'
        ? product.pricingModel
        : 'per_sqft',
    basePrice: clampNum(product.basePrice, 0, 1000000, 0),
    minChargeableSqFt: clampNum(product.minChargeableSqFt, 0, 1000, 0),
    minWidthIn: minW,
    maxWidthIn: maxW,
    minHeightIn: minH,
    maxHeightIn: maxH,
    allowHeightZero: Boolean(product.allowHeightZero || minH === 0),
    gstRate: product.gstRate === 9 ? 9 : product.gstRate === 5 ? 5 : 18,
    moq: Math.max(1, Math.round(clampNum(product.moq, 1, 100, 1))),
    active: product.active !== false,
    fields: (product.fields || []).slice(0, 25),
    createdAt: product.createdAt || nowIso,
    updatedAt: nowIso,
  };

  if (auth.currentUser) {
    try {
      const ref = doc(db, 'customProducts', cleanId);
      const existing = await getDoc(ref).catch(() => null);
      await setDoc(ref, {
        ...normalized,
        createdAt: existing && existing.exists() ? existing.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      if (!token) {
        handleFirestoreError(err, OperationType.WRITE, `customProducts/${cleanId}`);
      }
    }
  }

  try {
    const res = await apiRequest<{ product: CustomProductDefinition }>(
      '/api/admin/custom-products',
      token || null,
      {
        method: 'POST',
        body: JSON.stringify(normalized),
      }
    );
    if (res?.product) return res.product;
  } catch {
    // Firestore persisted
  }

  return normalized;
}

export async function deleteCustomProduct(
  productId: string,
  token?: string | null
): Promise<void> {
  const cleanId = clampStr(productId.replace(/[^a-zA-Z0-9_-]/g, ''), 80);
  if (!cleanId) return;

  if (auth.currentUser) {
    try {
      await deleteDoc(doc(db, 'customProducts', cleanId));
    } catch {
      // Continue to Express delete
    }
  }

  await apiRequest(`/api/admin/custom-products/${encodeURIComponent(cleanId)}`, token || null, {
    method: 'DELETE',
  });
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export async function fetchDealerNotifications(uid: string): Promise<NotificationRecord[]> {
  const path = 'notifications';
  try {
    const q = query(
      collection(db, path),
      where('dealerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          dealerId: clampStr(data.dealerId, 128),
          orderId: clampStr(data.orderId, 128),
          orderNumber: clampStr(data.orderNumber, 40),
          status: (data.status as OrderStatus) || 'submitted',
          title: clampStr(data.title, 120),
          message: clampStr(data.message, 400),
          read: Boolean(data.read),
          createdAt: tsToIso(data.createdAt),
        };
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  const path = `notifications/${notifId}`;
  try {
    await updateDoc(doc(db, 'notifications', notifId), {
      read: true,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Global Transport & Courier Settings
// ---------------------------------------------------------------------------

const TRANSPORT_SETTINGS_CACHE_KEY = 'ssg_transport_settings_cache_v1';

function sanitizeTransportSettingsRecord(
  data?: Partial<TransportSettings> | null
): TransportSettings {
  return {
    woodenGramsPerSqFt: clampNum(
      data?.woodenGramsPerSqFt,
      10,
      5000,
      DEFAULT_TRANSPORT_SETTINGS.woodenGramsPerSqFt
    ),
    romanGramsPerSqFt: clampNum(
      data?.romanGramsPerSqFt,
      10,
      5000,
      DEFAULT_TRANSPORT_SETTINGS.romanGramsPerSqFt
    ),
    rollerGramsPerSqFt: clampNum(
      data?.rollerGramsPerSqFt,
      10,
      5000,
      DEFAULT_TRANSPORT_SETTINGS.rollerGramsPerSqFt
    ),
    zebraGramsPerSqFt: clampNum(
      data?.zebraGramsPerSqFt,
      10,
      5000,
      DEFAULT_TRANSPORT_SETTINGS.zebraGramsPerSqFt
    ),
    ratePerKg: clampNum(data?.ratePerKg, 0, 5000, DEFAULT_TRANSPORT_SETTINGS.ratePerKg),
    outOfGujaratRatePerKg: clampNum(
      data?.outOfGujaratRatePerKg,
      0,
      5000,
      DEFAULT_TRANSPORT_SETTINGS.outOfGujaratRatePerKg ?? 65
    ),
    minimumCharge: clampNum(data?.minimumCharge, 0, 100000, DEFAULT_TRANSPORT_SETTINGS.minimumCharge),
  };
}

function readCachedTransportSettings(): TransportSettings | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(TRANSPORT_SETTINGS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TransportSettings>;
    return sanitizeTransportSettingsRecord(parsed);
  } catch {
    return null;
  }
}

function writeCachedTransportSettings(settings: TransportSettings): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(TRANSPORT_SETTINGS_CACHE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / restricted mode errors
  }
}

export async function fetchTransportSettings(token?: string | null): Promise<TransportSettings> {
  const path = 'settings/transport';
  try {
    const snap = await getDoc(doc(db, 'settings', 'transport'));
    if (!snap.exists()) {
      const cached = readCachedTransportSettings();
      return cached || DEFAULT_TRANSPORT_SETTINGS;
    }
    const clean = sanitizeTransportSettingsRecord(snap.data() as Partial<TransportSettings>);
    writeCachedTransportSettings(clean);
    return clean;
  } catch (err) {
    if (!isTransientFirestoreOfflineError(err)) {
      handleFirestoreError(err, OperationType.GET, path);
    }
    const fallbackToken =
      token || (await auth.currentUser?.getIdToken().catch(() => null)) || null;
    if (fallbackToken) {
      try {
        const res = await apiRequest<{ transportSettings?: Partial<TransportSettings> }>(
          '/api/transport-settings',
          fallbackToken
        );
        if (res?.transportSettings) {
          const clean = sanitizeTransportSettingsRecord(res.transportSettings);
          writeCachedTransportSettings(clean);
          return clean;
        }
      } catch {
        // Fall through to cached or default settings
      }
    }
    return readCachedTransportSettings() || DEFAULT_TRANSPORT_SETTINGS;
  }
}

export async function saveTransportSettings(
  draft: TransportSettings
): Promise<TransportSettings> {
  const path = 'settings/transport';
  const clean: TransportSettings = {
    woodenGramsPerSqFt: Math.round(clampNum(draft.woodenGramsPerSqFt, 10, 5000, 288)),
    romanGramsPerSqFt: Math.round(clampNum(draft.romanGramsPerSqFt, 10, 5000, 230)),
    rollerGramsPerSqFt: Math.round(clampNum(draft.rollerGramsPerSqFt, 10, 5000, 144)),
    zebraGramsPerSqFt: Math.round(clampNum(draft.zebraGramsPerSqFt, 10, 5000, 144)),
    ratePerKg: Number(clampNum(draft.ratePerKg, 0, 5000, 30).toFixed(2)),
    outOfGujaratRatePerKg: Number(
      clampNum(draft.outOfGujaratRatePerKg ?? 65, 0, 5000, 65).toFixed(2)
    ),
    minimumCharge: Number(clampNum(draft.minimumCharge, 0, 100000, 0).toFixed(2)),
  };
  try {
    await setDoc(doc(db, 'settings', 'transport'), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    writeCachedTransportSettings(clean);
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// Custom Shade Images (1 Doc per Shade Code to keep well under 1MB limit)
// ---------------------------------------------------------------------------

export async function fetchCustomShadeImages(): Promise<Record<string, string>> {
  const path = 'shadeImages';
  try {
    const q = query(
      collection(db, path),
      where('isPublicCatalogue', '==', true),
      limit(500)
    );
    const snap = await getDocs(q);
    const map: Record<string, string> = {};
    for (const d of snap.docs) {
      const data = d.data();
      if (typeof data.code === 'string' && typeof data.dataUrl === 'string') {
        map[data.code] = data.dataUrl;
      }
    }
    return map;
  } catch {
    return {};
  }
}

export async function saveCustomShadeImages(
  items: Array<{ code: string; dataUrl: string }>
): Promise<number> {
  let savedCount = 0;
  for (const item of items) {
    const cleanCode = item.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40);
    if (!cleanCode || !item.dataUrl) continue;
    if (item.dataUrl.length > 245000) {
      throw new Error(`Shade ${cleanCode} photo is too large; compress below 240 KB.`);
    }
    const path = `shadeImages/${cleanCode}`;
    try {
      await setDoc(doc(db, 'shadeImages', cleanCode), {
        code: cleanCode,
        dataUrl: item.dataUrl,
        isPublicCatalogue: true,
        updatedAt: serverTimestamp(),
      });
      savedCount += 1;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }
  return savedCount;
}

export async function deleteCustomShadeImage(code: string): Promise<void> {
  const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40);
  if (!cleanCode) return;
  const path = `shadeImages/${cleanCode}`;
  try {
    await deleteDoc(doc(db, 'shadeImages', cleanCode));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Public Android APK Distribution Config (Readable on AuthGate before login)
// ---------------------------------------------------------------------------

export interface AndroidAppFirestoreConfig {
  apkUrl: string;
  versionLabel: string;
  notes: string;
  updatedAt: string;
}

export async function fetchPublicAndroidAppConfig(): Promise<AndroidAppFirestoreConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'publicConfig', 'androidApp'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      apkUrl: typeof data.apkUrl === 'string' ? data.apkUrl.trim() : '',
      versionLabel: typeof data.versionLabel === 'string' ? data.versionLabel.trim() : '',
      notes: typeof data.notes === 'string' ? data.notes.trim() : '',
      updatedAt: tsToIso(data.updatedAt),
    };
  } catch {
    return null;
  }
}

export async function saveAdminAndroidAppConfig(draft: {
  apkUrl: string;
  versionLabel: string;
  notes?: string;
}): Promise<AndroidAppFirestoreConfig> {
  const path = 'publicConfig/androidApp';
  const clean = {
    apkUrl: draft.apkUrl.trim().slice(0, 1500),
    versionLabel: (draft.versionLabel || '').trim().slice(0, 40),
    notes: (draft.notes || '').trim().slice(0, 240),
  };
  try {
    await setDoc(doc(db, 'publicConfig', 'androidApp'), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    return {
      ...clean,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

function mapCustomerLeadDoc(id: string, data: Record<string, unknown>): CustomerLead {
  const rawSource = String(data.source || 'google');
  const source: CustomerLeadSource =
    rawSource === 'otp' || rawSource === 'firm_setup' ? rawSource : 'google';
  const rawStatus = String(data.status || 'new');
  const status: CustomerLeadStatus =
    rawStatus === 'contacted' || rawStatus === 'registered' ? rawStatus : 'new';
  return {
    id,
    uid: typeof data.uid === 'string' && data.uid ? data.uid : undefined,
    email: typeof data.email === 'string' ? data.email : '',
    phone: typeof data.phone === 'string' ? data.phone : '',
    contactName: typeof data.contactName === 'string' ? data.contactName : '',
    companyName: typeof data.companyName === 'string' ? data.companyName : '',
    dealerCode: typeof data.dealerCode === 'string' ? data.dealerCode : '',
    source,
    status,
    notes: typeof data.notes === 'string' ? data.notes : '',
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export async function upsertCustomerLead(params: {
  uid: string;
  email: string;
  phone?: string;
  contactName?: string;
  companyName?: string;
  dealerCode?: string;
  source: CustomerLeadSource;
  status?: 'new' | 'registered';
}): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || fbUser.uid !== params.uid) return;
  const email = normalizeEmail(params.email || fbUser.email || '');
  if (!email) return;
  const cleanPhone = params.phone ? normalizePhone10(params.phone) || '' : '';
  const safeId = params.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!safeId) return;

  const ref = doc(db, 'customerLeads', safeId);
  const path = `customerLeads/${safeId}`;
  try {
    const existingSnap = await getDoc(ref).catch(() => null);
    const contactName = clampStr(params.contactName || fbUser.displayName || '', 100);
    const companyName = clampStr(params.companyName || '', 120);
    const dealerCode = clampStr((params.dealerCode || '').toUpperCase(), 40);
    const targetStatus: 'new' | 'registered' = params.status === 'registered' ? 'registered' : 'new';

    if (existingSnap && existingSnap.exists()) {
      const ex = existingSnap.data() || {};
      const nextPhone = cleanPhone || (typeof ex.phone === 'string' ? ex.phone : '');
      const nextContact = contactName || (typeof ex.contactName === 'string' ? ex.contactName : '');
      const nextCompany = companyName || (typeof ex.companyName === 'string' ? ex.companyName : '');
      const nextCode = dealerCode || (typeof ex.dealerCode === 'string' ? ex.dealerCode : '');
      const exStatus = String(ex.status || 'new');
      const nextStatus: 'new' | 'registered' =
        targetStatus === 'registered' || exStatus === 'registered' ? 'registered' : 'new';
      // Skip no-op update if nothing meaningful changed
      if (
        nextPhone === (ex.phone || '') &&
        nextContact === (ex.contactName || '') &&
        nextCompany === (ex.companyName || '') &&
        nextCode === (ex.dealerCode || '') &&
        nextStatus === exStatus
      ) {
        return;
      }
      await updateDoc(ref, {
        phone: nextPhone,
        contactName: nextContact,
        companyName: nextCompany,
        dealerCode: nextCode,
        source: params.source,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    await setDoc(ref, {
      id: safeId,
      uid: params.uid,
      email: clampStr(email, 150),
      phone: cleanPhone,
      contactName,
      companyName,
      dealerCode,
      source: params.source,
      status: targetStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    // Non-blocking warning so login flow never breaks on transient Firestore rules/network delay
    console.warn('Customer lead capture warning:', path, err);
  }
}

export function subscribeCustomerLeads(
  onChange: (leads: CustomerLead[]) => void
): Unsubscribe {
  const q = query(collection(db, 'customerLeads'), orderBy('updatedAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapCustomerLeadDoc(d.id, d.data() as Record<string, unknown>));
      onChange(list);
    },
    (err) => {
      console.warn('Customer leads subscription warning:', err);
    }
  );
}

export async function fetchCustomerLeads(): Promise<CustomerLead[]> {
  try {
    const q = query(collection(db, 'customerLeads'), orderBy('updatedAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapCustomerLeadDoc(d.id, d.data() as Record<string, unknown>));
  } catch (err) {
    console.warn('Customer leads fetch warning:', err);
    return [];
  }
}

export async function updateCustomerLeadAdmin(
  leadId: string,
  patch: Partial<Pick<CustomerLead, 'status' | 'notes' | 'contactName' | 'companyName' | 'dealerCode' | 'phone'>>
): Promise<void> {
  const safeId = leadId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!safeId) return;
  const path = `customerLeads/${safeId}`;
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.status) updatePayload.status = patch.status;
  if (typeof patch.notes === 'string') updatePayload.notes = clampStr(patch.notes, 300);
  if (typeof patch.contactName === 'string') updatePayload.contactName = clampStr(patch.contactName, 100);
  if (typeof patch.companyName === 'string') updatePayload.companyName = clampStr(patch.companyName, 120);
  if (typeof patch.dealerCode === 'string') updatePayload.dealerCode = clampStr(patch.dealerCode.toUpperCase(), 40);
  if (typeof patch.phone === 'string') {
    const p = normalizePhone10(patch.phone);
    updatePayload.phone = p ?? patch.phone.replace(/\D/g, '').slice(0, 15);
  }
  try {
    await updateDoc(doc(db, 'customerLeads', safeId), updatePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCustomerLeadAdmin(leadId: string): Promise<void> {
  const safeId = leadId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!safeId) return;
  const path = `customerLeads/${safeId}`;
  try {
    await deleteDoc(doc(db, 'customerLeads', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}


