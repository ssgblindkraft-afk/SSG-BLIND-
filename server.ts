import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import express, { type NextFunction, type Request, type Response } from 'express';
import nodemailer from 'nodemailer';
import { GoogleGenAI } from '@google/genai';
import { DEFAULT_CATALOGUE_SHADE_IMAGES } from './src/data/cataloguePhotos.ts';
import { normalizeToActualShadeCode } from './src/data/shadeAliases.ts';

const PORT = Number(process.env.PORT) || 3000;
const BOOTSTRAPPED_ADMIN_EMAIL = 'ssgblindkraft@gmail.com';
const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'ssg_store.json');
const SHADE_IMAGES_DIR = path.resolve(DATA_DIR, 'shade_images');
const APK_DIR = path.resolve(DATA_DIR, 'apk');
const APK_FILE_PATH = path.resolve(APK_DIR, 'ssg-window-blinds.apk');
const ARTWORK_DIR = path.resolve(DATA_DIR, 'order_artwork');
const MAX_ARTWORK_BYTES = 50 * 1024 * 1024; // 50 MB per file
const ARTWORK_COMPRESS_AFTER_MS = 30 * 24 * 60 * 60 * 1000; // Auto-compress after 30 days (1 month)
const SESSION_SECRET_PATH = path.resolve(DATA_DIR, '.session_secret');

const ENV_OR_CONFIG_PROJECT_ID = (() => {
  try {
    const p = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8')) as { projectId?: string; appId?: string };
      return `${parsed.projectId || ''}|${parsed.appId || ''}`;
    }
  } catch {
    // Ignore parse errors
  }
  return '';
})();

function deriveDeterministicFallbackSecret(): string {
  const seed = [
    process.env.APPLET_ID || '',
    ENV_OR_CONFIG_PROJECT_ID,
    BOOTSTRAPPED_ADMIN_EMAIL,
    'ssg-window-blinds-persistent-auth-v3-reset-20261216',
  ].join('::');
  return crypto.createHash('sha256').update(seed).digest('hex');
}

function loadSessionSecrets(): { primary: string; all: string[] } {
  const candidates: string[] = [];
  const envSecret = (process.env.SESSION_SECRET || '').trim();
  if (envSecret.length >= 16) {
    candidates.push(envSecret);
  }
  const deterministicSecret = deriveDeterministicFallbackSecret();
  if (!candidates.includes(deterministicSecret)) {
    candidates.push(deterministicSecret);
  }
  try {
    if (fs.existsSync(SESSION_SECRET_PATH)) {
      const existing = fs.readFileSync(SESSION_SECRET_PATH, 'utf8').trim();
      if (existing.length >= 32 && !candidates.includes(existing)) {
        candidates.push(existing);
      }
    }
  } catch {
    // Ignore filesystem read errors on stateless containers
  }
  return {
    primary: candidates[0],
    all: candidates,
  };
}

const SESSION_SECRETS = loadSessionSecrets();
const SESSION_SECRET = SESSION_SECRETS.primary;

// Verify Firebase Auth RS256 ID tokens using Google's public X.509 certs (zero-dependency, zero-IAM)
const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseProjectId = '';
let firebaseDatabaseId = '(default)';
if (fs.existsSync(firebaseConfigPath)) {
  try {
    const raw = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as {
      projectId?: string;
      firestoreDatabaseId?: string;
    };
    firebaseProjectId = raw.projectId || '';
    firebaseDatabaseId = raw.firestoreDatabaseId || '(default)';
  } catch {
    firebaseProjectId = '';
    firebaseDatabaseId = '(default)';
  }
}

function parseFirestoreField(val: Record<string, unknown> | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return String(val.stringValue ?? '');
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return String(val.timestampValue ?? '');
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = (val.arrayValue as { values?: Array<Record<string, unknown>> })?.values || [];
    return arr.map((item) => parseFirestoreField(item));
  }
  if ('mapValue' in val) {
    const fields = (val.mapValue as { fields?: Record<string, Record<string, unknown>> })?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = parseFirestoreField(v);
    }
    return out;
  }
  return undefined;
}

function sanitizeServerAllowedCatalogs(raw: unknown): string[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const id = entry.trim();
    if (!id || id.length > 80 || !/^[a-zA-Z0-9_-]+$/.test(id)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    cleaned.push(id);
    if (cleaned.length >= 100) break;
  }
  return cleaned;
}

async function readDealerFromFirestoreRest(
  uid: string,
  idToken: string
): Promise<StoredDealer | null> {
  if (!firebaseProjectId || !firebaseDatabaseId || !uid || !idToken) return null;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return null;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${encodeURIComponent(firebaseDatabaseId)}/documents/dealers/${encodeURIComponent(uid)}`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const docJson = (await resp.json()) as { fields?: Record<string, Record<string, unknown>> };
    const fields = docJson?.fields;
    if (!fields) return null;
    const parsed: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      parsed[k] = parseFirestoreField(v);
    }
    const createdAtIso = typeof parsed.createdAt === 'string' ? parsed.createdAt : '';
    const createdMs = createdAtIso ? Date.parse(createdAtIso) : 0;
    if (createdMs > 0 && createdMs < Date.parse('2026-12-16T10:15:00.000Z')) {
      return null;
    }
    const { salt, hash } = hashPassword(crypto.randomBytes(16).toString('hex'));
    const code = cleanStr(parsed.dealerCode, 40).toUpperCase();
    if (!code) return null;
    const phone = normalizePhone(parsed.phone) || '';
    const email = normalizeEmail(parsed.email) || '';
    const nowIso = new Date().toISOString();
    return {
      uid: cleanStr(parsed.uid, 128) || uid,
      dealerCode: code,
      passwordSalt: salt,
      passwordHash: hash,
      companyName: cleanStr(parsed.companyName, 120) || `Firm ${code}`,
      contactName: cleanStr(parsed.contactName, 100) || cleanStr(parsed.companyName, 100) || 'Primary Buyer',
      email,
      phone,
      authorizedPhones: Array.isArray(parsed.authorizedPhones)
        ? (parsed.authorizedPhones as DealerPhoneMember[])
        : phone
          ? [{ phone, name: cleanStr(parsed.contactName, 80) || 'Primary', role: 'primary', addedAt: nowIso }]
          : [],
      authorizedEmails: Array.isArray(parsed.authorizedEmails)
        ? (parsed.authorizedEmails as DealerEmailMember[])
        : email
          ? [{ email, name: cleanStr(parsed.contactName, 80) || 'Primary', role: 'primary', addedAt: nowIso }]
          : [],
      tradeLicenseId: cleanStr(parsed.tradeLicenseId, 60),
      shippingAddress: cleanStr(parsed.shippingAddress, 300),
      savedAddresses: Array.isArray(parsed.savedAddresses)
        ? (parsed.savedAddresses as Array<Record<string, unknown>>)
            .filter((entry) => entry && typeof entry === 'object' && typeof entry.address === 'string')
            .slice(0, 15)
            .map((entry) => ({
              id: cleanStr(entry.id, 60) || `ADDR-${crypto.randomBytes(4).toString('hex')}`,
              label: cleanStr(entry.label, 60) || 'Site Address',
              address: cleanStr(entry.address, 300),
              addedAt: cleanStr(entry.addedAt, 60) || nowIso,
            }))
            .filter((entry) => entry.address.length >= 3)
        : [],
      accountStatus:
        parsed.accountStatus === 'approved' || parsed.accountStatus === 'suspended'
          ? parsed.accountStatus
          : 'review',
      paymentTerms: parsed.paymentTerms === 'Net-60' ? 'Net-60' : 'Prepaid',
      creditLimit: Number(parsed.creditLimit) || 0,
      committedBalance: Number(parsed.committedBalance) || 0,
      tier:
        parsed.tier === 'Trade Preferred' || parsed.tier === 'Commercial Partner'
          ? parsed.tier
          : 'Trade Standard',
      discountPercent: Math.max(0, Math.min(90, Number(parsed.discountPercent) || 0)),
      gstSlab:
        parsed.gstSlab === '5' || parsed.gstSlab === '9' || parsed.gstSlab === '18'
          ? parsed.gstSlab
          : 'auto',
      ...(typeof parsed.defaultCourierCharge === 'number' && Number.isFinite(parsed.defaultCourierCharge)
        ? { defaultCourierCharge: Math.max(0, Math.min(100000, Number(parsed.defaultCourierCharge))) }
        : {}),
      ...(sanitizeServerAllowedCatalogs(parsed.allowedCatalogs) !== undefined
        ? { allowedCatalogs: sanitizeServerAllowedCatalogs(parsed.allowedCatalogs) }
        : {}),
      approvedAt: typeof parsed.approvedAt === 'string' ? parsed.approvedAt : undefined,
      approvedBy: typeof parsed.approvedBy === 'string' ? parsed.approvedBy : undefined,
      createdAt: createdAtIso || nowIso,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : nowIso,
    };
  } catch {
    return null;
  }
}

const GOOGLE_SECURETOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  if (!forceRefresh && cachedGoogleCerts && Date.now() < cachedGoogleCerts.expiresAt) {
    return cachedGoogleCerts.certs;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetch(GOOGLE_SECURETOKEN_CERTS_URL, { signal: controller.signal });
    if (!resp.ok) {
      if (cachedGoogleCerts?.certs) {
        return cachedGoogleCerts.certs;
      }
      throw new Error(`Failed to fetch Google public keys (${resp.status})`);
    }
    const certs = (await resp.json()) as Record<string, string>;
    const cc = resp.headers.get('cache-control') || '';
    const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
    const maxAgeSec = maxAgeMatch ? Math.max(60, parseInt(maxAgeMatch[1], 10)) : 3600;
    cachedGoogleCerts = { certs, expiresAt: Date.now() + maxAgeSec * 1000 };
    return certs;
  } catch (err) {
    if (cachedGoogleCerts?.certs) {
      return cachedGoogleCerts.certs;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function verifyFirebaseIdToken(
  idToken: string,
  projectId: string
): Promise<{ uid: string; email?: string; email_verified?: boolean }> {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('Invalid JWT structure');
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Invalid JWT header');
  }

  let certs = await getGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await getGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) throw new Error('Matching Google public key not found');

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  if (!verifier.verify(certPem, Buffer.from(sigB64, 'base64url'))) {
    throw new Error('Invalid JWT signature');
  }

  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
    exp?: number;
    iat?: number;
    auth_time?: number;
    aud?: string;
    iss?: string;
    sub?: string;
    email?: string;
    email_verified?: boolean;
  };
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase ID token expired');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Invalid token issued-at timestamp');
  }
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) {
    throw new Error('Invalid token auth_time timestamp');
  }
  if (payload.aud !== projectId || payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Firebase token audience/issuer mismatch');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error('Invalid token subject');
  }
  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    email_verified: payload.email_verified === true,
  };
}

interface DealerPhoneMember {
  phone: string;
  name: string;
  role: 'primary' | 'team';
  addedAt: string;
}

interface DealerEmailMember {
  email: string;
  name: string;
  role: 'primary' | 'team';
  addedAt: string;
}

interface AdminPhoneStored {
  phone: string;
  label: string;
  addedAt: string;
}

interface AdminEmailStored {
  email: string;
  label: string;
  addedAt: string;
}

interface StoredDealer {
  uid: string;
  dealerCode: string;
  passwordSalt: string;
  passwordHash: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  authorizedPhones?: DealerPhoneMember[];
  authorizedEmails?: DealerEmailMember[];
  tradeLicenseId: string;
  shippingAddress: string;
  savedAddresses?: Array<{ id: string; label: string; address: string; addedAt: string }>;
  accountStatus: 'approved' | 'review' | 'suspended';
  approvalRequestId?: string;
  approvedAt?: string;
  approvedBy?: string;
  paymentTerms: 'Net-60' | 'Prepaid';
  creditLimit: number;
  committedBalance: number;
  tier: 'Trade Standard' | 'Trade Preferred' | 'Commercial Partner';
  discountPercent?: number;
  gstSlab?: 'auto' | '5' | '9' | '18';
  defaultCourierCharge?: number;
  allowedCatalogs?: string[];
  createdAt: string;
  updatedAt: string;
}

interface StoredOrderItem {
  id: string;
  dealerId: string;
  roomTag: string;
  shadeType: string;
  productName: string;
  materialName: string;
  materialCode: string;
  swatchHex: string;
  unitSystem: 'in' | 'cm';
  width: number;
  height: number;
  widthInches: number;
  heightInches: number;
  areaSqFt: number;
  withPelmet: boolean;
  pelmetType: string;
  mountType: 'Inside Mount' | 'Outside Mount';
  controlSide: 'Left' | 'Right' | 'Motorized';
  mechanismSide?: 'Left' | 'Right';
  calculatedMoq: number;
  quantity: number;
  rrpUnitPrice?: number;
  discountPercent?: number;
  unitWholesalePrice: number;
  lineTotal: number;
  blindGstRate?: 5 | 9 | 18;
  blindGstAmount?: number;
  motorUnitPrice?: number;
  motorGstAmount?: number;
  gstAmount?: number;
  lineTotalWithGst?: number;
  unitWeightGrams?: number;
  lineWeightKg?: number;
  splitParts?: 1 | 2 | 3 | 4;
  windowQuantity?: number;
  windowWidth?: number;
  windowWidthInches?: number;
  remoteType?: 'none' | 'single' | 'dual' | 'multi';
  customSpecsText?: string;
  customDesignLink?: string;
  createdAt: string;
}

interface TransportSettingsStored {
  woodenGramsPerSqFt: number;
  romanGramsPerSqFt: number;
  rollerGramsPerSqFt: number;
  zebraGramsPerSqFt: number;
  ratePerKg: number;
  outOfGujaratRatePerKg: number;
  minimumCharge: number;
}

interface StoredOrder {
  id: string;
  orderNumber: string;
  dealerId: string;
  dealerCode: string;
  dealerCompany: string;
  dealerEmail: string;
  poNumber: string;
  projectRef: string;
  requestedDeliveryDate: string;
  paymentTerms: 'Net-60' | 'Prepaid';
  paymentDeferred: boolean;
  status: 'submitted' | 'in_production' | 'quality_check' | 'dispatched' | 'delivered' | 'cancelled';
  itemCount: number;
  totalUnits: number;
  totalSqFt?: number;
  shadeSummary?: string;
  wholesaleTotal: number;
  gst5Taxable?: number;
  gst5Amount?: number;
  gst9Taxable?: number;
  gst9Amount?: number;
  gst18Taxable?: number;
  gst18Amount?: number;
  gstTotal?: number;
  grandTotal?: number;
  totalWeightKg?: number;
  chargeableWeightKg?: number;
  transportCharge?: number;
  manualCourierCharge?: number;
  summaryPreview: string;
  shippingAddress: string;
  notes: string;
  dispatchCarrier: string;
  trackingNumber: string;
  estimatedDispatchDate: string;
  crateCount: number;
  items: StoredOrderItem[];
  gstSlab?: 'auto' | '5' | '9' | '18';
  requestedAdditionalDiscountPercent?: number;
  requestedAdditionalDiscountNote?: string;
  additionalDiscountPercent?: number;
  additionalDiscountAmount?: number;
  quoteStatus?: 'none' | 'pending_customer' | 'accepted' | 'rejected';
  quoteAdditionalDiscountPercent?: number;
  quoteMessage?: string;
  quoteSentAt?: string;
  quoteRespondedAt?: string;
  hasAttachmentPhoto?: boolean;
  hasDispatchPhoto?: boolean;
  attachmentStatus?: 'none' | 'pending' | 'confirmed' | 'unclear';
  attachmentAdminNote?: string;
  revisionNumber?: number;
  revisedAt?: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredOrderAttachment {
  orderId: string;
  dealerId: string;
  imageDataUrl: string;
  fileName: string;
  status: 'none' | 'pending' | 'confirmed' | 'unclear';
  adminNote?: string;
  updatedAt: string;
}

interface StoredOrderArtworkFile {
  id: string;
  orderId: string;
  dealerId: string;
  fileName: string;
  ext: string;
  mime: string;
  originalSizeBytes: number;
  storedSizeBytes: number;
  diskFile: string;
  isGzipped: boolean;
  isImage: boolean;
  compressedAt?: string;
  uploadedAt: string;
}

interface StoredCustomProductFieldOption {
  label: string;
  extraPrice: number;
}

interface StoredCustomProductField {
  id: string;
  label: string;
  type: 'number' | 'select' | 'toggle' | 'text' | 'photo' | 'link';
  required?: boolean;
  unitLabel?: string;
  pricePerUnit?: number;
  defaultValue?: string;
  options?: StoredCustomProductFieldOption[];
}

interface StoredCustomProduct {
  id: string;
  code: string;
  name: string;
  categoryLabel: string;
  description: string;
  pricingModel: 'per_sqft' | 'per_running_ft' | 'per_unit';
  basePrice: number;
  minChargeableSqFt: number;
  minWidthIn: number;
  maxWidthIn: number;
  minHeightIn: number;
  maxHeightIn: number;
  allowHeightZero: boolean;
  gstRate: 5 | 9 | 18;
  moq: number;
  active: boolean;
  fields: StoredCustomProductField[];
  createdAt: string;
  updatedAt: string;
}

interface StoredNotification {
  id: string;
  dealerId: string;
  orderId: string;
  orderNumber: string;
  status: StoredOrder['status'];
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

interface StoreData {
  dealers: StoredDealer[];
  orders: StoredOrder[];
  notifications: StoredNotification[];
  orderAttachments?: Record<string, StoredOrderAttachment>;
  orderArtworkFiles?: Record<string, StoredOrderArtworkFile[]>;
  dispatchPhotos?: Record<string, {
    orderId: string;
    dealerId: string;
    imageDataUrl: string;
    fileName: string;
    note?: string;
    updatedAt: string;
  }>;
  customProducts?: StoredCustomProduct[];
  lastPiSerial?: number;
  adminPhones?: AdminPhoneStored[];
  adminEmails?: AdminEmailStored[];
  transportSettings?: TransportSettingsStored;
  shadeImages?: Record<string, string>;
  seededCatalogueSets?: string[];
  androidApp?: {
    apkUrl: string;
    versionLabel: string;
    notes: string;
    updatedAt: string;
  };
  customerLeads?: StoredCustomerLead[];
}

interface StoredCustomerLead {
  id: string;
  uid?: string;
  email: string;
  phone: string;
  contactName: string;
  companyName: string;
  dealerCode: string;
  source: 'otp' | 'google' | 'firm_setup';
  status: 'new' | 'contacted' | 'registered';
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, usedSalt, 64).toString('hex');
  return { salt: usedSalt, hash: derived };
}

function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return null;
}

function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length < 5 || trimmed.length > 150) return null;
  if (/[\r\n]/.test(trimmed)) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return null;
  return trimmed;
}

const DEFAULT_TRANSPORT_SETTINGS: TransportSettingsStored = {
  woodenGramsPerSqFt: 288,
  romanGramsPerSqFt: 230,
  rollerGramsPerSqFt: 144,
  zebraGramsPerSqFt: 144,
  ratePerKg: 30,
  outOfGujaratRatePerKg: 65,
  minimumCharge: 0,
};

function sanitizeTransportSettings(raw?: Partial<TransportSettingsStored>): TransportSettingsStored {
  const num = (val: unknown, fallback: number, min: number, max: number) => {
    const parsed = Number(val);
    return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
  };
  return {
    woodenGramsPerSqFt: Math.round(num(raw?.woodenGramsPerSqFt, 288, 10, 5000)),
    romanGramsPerSqFt: Math.round(num(raw?.romanGramsPerSqFt, 230, 10, 5000)),
    rollerGramsPerSqFt: Math.round(num(raw?.rollerGramsPerSqFt, 144, 10, 5000)),
    zebraGramsPerSqFt: Math.round(num(raw?.zebraGramsPerSqFt, 144, 10, 5000)),
    ratePerKg: Number(num(raw?.ratePerKg, 30, 0, 5000).toFixed(2)),
    outOfGujaratRatePerKg: Number(num(raw?.outOfGujaratRatePerKg, 65, 0, 5000).toFixed(2)),
    minimumCharge: Number(num(raw?.minimumCharge, 0, 0, 100000).toFixed(2)),
  };
}

function getGramsPerSqFt(shadeType: string, settings: TransportSettingsStored): number {
  const lower = shadeType.toLowerCase();
  if (lower.includes('wooden')) return settings.woodenGramsPerSqFt;
  if (lower.includes('roman')) return settings.romanGramsPerSqFt;
  if (lower.includes('zebra')) return settings.zebraGramsPerSqFt;
  return settings.rollerGramsPerSqFt;
}

function getChargeableWeightKg(totalWeightKg: number): number {
  if (!Number.isFinite(totalWeightKg) || totalWeightKg <= 0) return 0;
  const normalized = Number(totalWeightKg.toFixed(3));
  return normalized <= 0 ? 0 : Math.ceil(normalized);
}

function isAhmedabadAddress(address?: string): boolean {
  if (!address || typeof address !== 'string') return false;
  const normalized = address.trim().toLowerCase();
  if (!normalized) return false;
  if (
    /(ahmedabad|ahemdabad|ahmdabad|ahamadabad|ahemadabad|amdavad|ahmedabd)/i.test(normalized) ||
    normalized.includes('અમદાવાદ') ||
    normalized.includes('अहमदाबाद')
  ) {
    return true;
  }
  return /\b380\d{3}\b/.test(normalized);
}

const GUJARAT_LOCATION_REGEX =
  /\b(gujarat|gujrat|surat|vadodara|baroda|rajkot|bhavnagar|jamnagar|junagadh|gandhinagar|anand|nadiad|bharuch|ankleshwar|vapi|valsad|navsari|morbi|mehsana|mahesana|bhuj|gandhidham|mundra|anjar|porbandar|veraval|somnath|surendranagar|patan|palanpur|deesa|himmatnagar|godhra|dahod|amreli|botad|jetpur|gondal|kalol|kadi|sanand|bavla|dholka|viramgam|khambhat|borsad|halol|karjan|bardoli|vyara|bilimora|amalsad|daman|silvassa|dwarka|okha|kutch|kachchh|saurashtra|modasa|lunawada|chhota udaipur|rajpipla|mandvi|unjha|visnagar|sidhpur|radhanpur|idar|khedbrahma|talaja|mahuva|palitana|una|kodinar|keshod|mangrol|dhoraji|upleta|wankaner|halvad|dhrangadhra|limbdi|limdi|chotila|sihor|savarkundla|padra|dabhoi|jambusar|dahej|jhagadia|kim|kosamba|kadodara|sachin|hazira|umargam|umbargam|pardi|dharampur|savli|vaghodia|anklav|petlad|tarapur|kapadvanj|balasinor|dakore|dakor|umreth|khambhalia|jamkhambhalia|bhachau|rapar|songadh|chikhli|gandevi|dholera|prantij|vadnagar|mansa|tharad|ambaji|bodeli|kheda|ahwa|saputara)\b/i;

function detectDeliveryRegion(address?: string): 'ahmedabad' | 'gujarat' | 'outside_gujarat' {
  if (isAhmedabadAddress(address)) return 'ahmedabad';
  if (!address || typeof address !== 'string') return 'gujarat';
  const normalized = address.trim().toLowerCase();
  if (!normalized || normalized === 'receiving warehouse pending') return 'gujarat';
  if (
    GUJARAT_LOCATION_REGEX.test(normalized) ||
    normalized.includes('ગુજરાત') ||
    normalized.includes('गुजरात') ||
    /\b3[6-9]\d{4}\b/.test(normalized)
  ) {
    return 'gujarat';
  }
  return 'outside_gujarat';
}

const GST_SLAB_THRESHOLD_INR = 2380;

function getRemoteRrpPriceServer(remoteType?: string): number {
  if (remoteType === 'single') return 1600;
  if (remoteType === 'dual') return 2400;
  if (remoteType === 'multi') return 4000;
  return 0;
}

function computeItemGstBreakdown(params: {
  shadeType: string;
  controlSide: 'Left' | 'Right' | 'Motorized';
  unitWholesalePrice: number;
  quantity: number;
  dealerDiscountPercent: number;
  clientMotorUnitPrice?: number;
  remoteType?: 'none' | 'single' | 'dual' | 'multi';
  gstSlab?: 'auto' | '5' | '9' | '18';
  customGstRate?: 5 | 9 | 18;
}) {
  const lower = params.shadeType.toLowerCase();
  const isWooden = lower.includes('wooden');
  const motorRrpDefault = (isWooden ? 14000 : 12000) + getRemoteRrpPriceServer(params.remoteType);
  let motorUnitPrice = 0;

  if (params.controlSide === 'Motorized') {
    if (
      typeof params.clientMotorUnitPrice === 'number' &&
      Number.isFinite(params.clientMotorUnitPrice) &&
      params.clientMotorUnitPrice >= 0 &&
      params.clientMotorUnitPrice <= params.unitWholesalePrice
    ) {
      motorUnitPrice = Number(params.clientMotorUnitPrice.toFixed(2));
    } else {
      const discountedMotor = motorRrpDefault * (1 - params.dealerDiscountPercent / 100);
      motorUnitPrice = Math.min(params.unitWholesalePrice, Number(discountedMotor.toFixed(2)));
    }
  }

  const blindUnitPrice = Number(Math.max(0, params.unitWholesalePrice - motorUnitPrice).toFixed(2));

  let blindGstRate: 5 | 9 | 18 = 18;
  let motorGstRate: 9 | 18 = 18;

  if (params.gstSlab === '18') {
    blindGstRate = 18;
    motorGstRate = 18;
  } else if (params.gstSlab === '9') {
    blindGstRate = 9;
    motorGstRate = 9;
  } else if (params.gstSlab === '5') {
    blindGstRate = 5;
    motorGstRate = 18;
  } else if (params.customGstRate === 5 || params.customGstRate === 9 || params.customGstRate === 18) {
    blindGstRate = params.customGstRate;
    motorGstRate = 18;
  } else {
    // auto / legacy
    blindGstRate = isWooden ? 5 : blindUnitPrice <= GST_SLAB_THRESHOLD_INR ? 5 : 18;
    motorGstRate = 18;
  }

  const blindTaxableTotal = Number((blindUnitPrice * params.quantity).toFixed(2));
  const motorTaxableTotal = Number((motorUnitPrice * params.quantity).toFixed(2));
  const blindGstAmount = Number(((blindTaxableTotal * blindGstRate) / 100).toFixed(2));
  const motorGstAmount = Number(((motorTaxableTotal * motorGstRate) / 100).toFixed(2));
  const gstAmount = Number((blindGstAmount + motorGstAmount).toFixed(2));
  const lineTotal = Number((params.unitWholesalePrice * params.quantity).toFixed(2));
  const lineTotalWithGst = Number((lineTotal + gstAmount).toFixed(2));

  return {
    blindGstRate,
    motorGstRate,
    blindTaxableTotal,
    motorTaxableTotal,
    motorUnitPrice,
    blindGstAmount,
    motorGstAmount,
    gstAmount,
    lineTotal,
    lineTotalWithGst,
  };
}

function loadStore(): StoreData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const initial: StoreData = {
      dealers: [],
      orders: [],
      notifications: [],
      orderAttachments: {},
      dispatchPhotos: {},
      customProducts: [],
      lastPiSerial: 0,
      adminPhones: [],
      adminEmails: [],
      transportSettings: { ...DEFAULT_TRANSPORT_SETTINGS },
      shadeImages: { ...DEFAULT_CATALOGUE_SHADE_IMAGES },
      seededCatalogueSets: ['roller-basic-v1', 'roller-souvenir-v1', 'wooden-v1', 'zebra-v1', 'souvenir-234-v1', 'zebra-7041-v1'],
    };
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }

  const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as StoreData;
  if (!Array.isArray(parsed.dealers)) parsed.dealers = [];
  if (!parsed.orderAttachments || typeof parsed.orderAttachments !== 'object') {
    parsed.orderAttachments = {};
  }
  if (!parsed.dispatchPhotos || typeof parsed.dispatchPhotos !== 'object') {
    parsed.dispatchPhotos = {};
  }
  if (!Array.isArray(parsed.customProducts)) {
    parsed.customProducts = [];
  }
  if (!Array.isArray(parsed.customerLeads)) {
    parsed.customerLeads = [];
  }
  if (!parsed.adminPhones) parsed.adminPhones = [];
  if (!parsed.adminEmails) parsed.adminEmails = [];
  if (!parsed.shadeImages) parsed.shadeImages = {};
  if (!Array.isArray(parsed.seededCatalogueSets)) parsed.seededCatalogueSets = [];
  parsed.transportSettings = sanitizeTransportSettings(parsed.transportSettings);
  let migrated = false;
  for (const setKey of ['roller-basic-v1', 'roller-souvenir-v1', 'wooden-v1', 'zebra-v1', 'souvenir-234-v1', 'zebra-7041-v1']) {
    if (!parsed.seededCatalogueSets.includes(setKey)) {
      for (const [code, url] of Object.entries(DEFAULT_CATALOGUE_SHADE_IMAGES)) {
        if (!parsed.shadeImages[code]) {
          parsed.shadeImages[code] = url;
        }
      }
      parsed.seededCatalogueSets.push(setKey);
      migrated = true;
    }
  }

  // Ensure all orders follow sequential SSG-2026/0001+ P.I. numbering
  let maxSerial = typeof parsed.lastPiSerial === 'number' ? parsed.lastPiSerial : 0;
  for (const ord of parsed.orders || []) {
    const m = /^SSG-2026\/(\d+)$/i.exec(ord.orderNumber || '');
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxSerial) maxSerial = n;
    }
  }
  const legacyOrders = (parsed.orders || [])
    .filter((o) => !/^SSG-2026\/\d+$/i.test(o.orderNumber || ''))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  if (legacyOrders.length > 0) {
    for (const ord of legacyOrders) {
      maxSerial += 1;
      const nextPi = `SSG-2026/${String(maxSerial).padStart(4, '0')}`;
      ord.orderNumber = nextPi;
      for (const notif of parsed.notifications || []) {
        if (notif.orderId === ord.id) {
          notif.orderNumber = nextPi;
        }
      }
    }
    migrated = true;
  }
  if (parsed.lastPiSerial !== maxSerial) {
    parsed.lastPiSerial = maxSerial;
    migrated = true;
  }
  for (const d of parsed.dealers || []) {
    if (d.paymentTerms !== 'Prepaid' && d.paymentTerms !== 'Net-60') {
      d.paymentTerms = 'Prepaid';
      migrated = true;
    }
  }
  for (const o of parsed.orders || []) {
    if (o.paymentTerms !== 'Prepaid' && o.paymentTerms !== 'Net-60') {
      o.paymentTerms = 'Prepaid';
      migrated = true;
    }
    if (o.transportCharge && o.transportCharge > 0 && isAhmedabadAddress(o.shippingAddress)) {
      o.transportCharge = 0;
      migrated = true;
    }
  }
  if (migrated) {
    saveStore(parsed);
  }
  return parsed;
}

function getFinancialYear(date = new Date()): { fyYear: number; prefix: string } {
  const m = date.getMonth(); // 0-11
  const y = date.getFullYear();
  const fyYear = m < 3 ? y - 1 : y; // April 1st starts financial year
  return { fyYear, prefix: `SSG-${fyYear}/` };
}

function generateNextPiNumber(store: StoreData, orderDate = new Date()): string {
  const { fyYear, prefix } = getFinancialYear(orderDate);
  const baseStartingSerial = fyYear === 2026 ? 2000 : 1;

  let maxSerial = baseStartingSerial - 1;
  const regex = new RegExp(`^SSG-${fyYear}\\/(\\d+)$`, 'i');
  for (const ord of store.orders || []) {
    const m = regex.exec(ord.orderNumber || '');
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxSerial) maxSerial = n;
    }
  }
  const nextSerial = maxSerial + 1;
  return `${prefix}${String(nextSerial).padStart(4, '0')}`;
}

function getDefaultDiscountForDealerCode(dealerCode: string): number {
  const match = dealerCode.trim().toUpperCase().match(/^AMD[-_ ]?0*(\d+)$/i);
  if (!match) return 0;
  const serial = parseInt(match[1], 10);
  if (serial >= 1 && serial <= 700) return 50;
  if (serial >= 800 && serial <= 1000) return 40;
  return 0;
}

const BACKUPS_DIR = path.join(DATA_DIR, 'backups');

function saveStore(store: StoreData) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const serialized = JSON.stringify(store, null, 2);
  const tmpPath = `${STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, serialized, 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

function createDailyStoreBackup() {
  try {
    if (!fs.existsSync(STORE_PATH)) return;
    if (!fs.existsSync(BACKUPS_DIR)) {
      fs.mkdirSync(BACKUPS_DIR, { recursive: true });
    }
    const dayKey = new Date().toISOString().slice(0, 10);
    const backupFile = path.join(BACKUPS_DIR, `store-${dayKey}.json`);
    if (!fs.existsSync(backupFile)) {
      fs.copyFileSync(STORE_PATH, backupFile);
    }
    // Keep only the 14 most recent daily backups
    const files = fs
      .readdirSync(BACKUPS_DIR)
      .filter((f) => /^store-\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .sort()
      .reverse();
    for (const old of files.slice(14)) {
      try {
        fs.unlinkSync(path.join(BACKUPS_DIR, old));
      } catch {
        // Ignore cleanup errors
      }
    }
  } catch (err) {
    console.warn('Daily backup skipped:', err instanceof Error ? err.message : String(err));
  }
}

function sanitizeDealer(d: StoredDealer) {
  const { passwordSalt: _s, passwordHash: _h, ...safe } = d;
  const discountPercent =
    typeof d.discountPercent === 'number' && Number.isFinite(d.discountPercent)
      ? d.discountPercent
      : getDefaultDiscountForDealerCode(d.dealerCode);
  const authorizedPhones = Array.isArray(d.authorizedPhones) ? d.authorizedPhones : [];
  const authorizedEmails = Array.isArray(d.authorizedEmails) ? d.authorizedEmails : [];
  const savedAddresses = Array.isArray(d.savedAddresses) ? d.savedAddresses : [];
  const allowedCatalogs = sanitizeServerAllowedCatalogs(d.allowedCatalogs);
  return {
    ...safe,
    discountPercent,
    authorizedPhones,
    authorizedEmails,
    savedAddresses,
    ...(allowedCatalogs !== undefined ? { allowedCatalogs } : {}),
  };
}

function getAdminPhoneAllowlist(store: StoreData): Array<{
  phone: string;
  label: string;
  source: 'env' | 'panel';
  addedAt: string;
}> {
  const envRaw = process.env.ADMIN_MOBILE_NUMBERS || '';
  const envPhones = envRaw
    .split(/[,;\s]+/)
    .map((s) => normalizePhone(s))
    .filter((p): p is string => Boolean(p));

  const merged = new Map<
    string,
    { phone: string; label: string; source: 'env' | 'panel'; addedAt: string }
  >();

  for (const phone of envPhones) {
    merged.set(phone, {
      phone,
      label: 'Configured Secret Admin',
      source: 'env',
      addedAt: 'Environment',
    });
  }

  for (const entry of store.adminPhones || []) {
    const p = normalizePhone(entry.phone);
    if (p && !merged.has(p)) {
      merged.set(p, {
        phone: p,
        label: entry.label || 'Authorized Admin',
        source: 'panel',
        addedAt: entry.addedAt,
      });
    }
  }

  return Array.from(merged.values());
}

function isAdminPhoneAllowed(phone: string, store: StoreData): boolean {
  const list = getAdminPhoneAllowlist(store);
  return list.some((entry) => entry.phone === phone);
}

function getAdminEmailAllowlist(store: StoreData): Array<{
  email: string;
  label: string;
  source: 'bootstrap' | 'env' | 'panel';
  addedAt: string;
}> {
  const merged = new Map<
    string,
    { email: string; label: string; source: 'bootstrap' | 'env' | 'panel'; addedAt: string }
  >();

  const boot = normalizeEmail(BOOTSTRAPPED_ADMIN_EMAIL);
  if (boot) {
    merged.set(boot, {
      email: boot,
      label: 'Owner / Primary Admin',
      source: 'bootstrap',
      addedAt: 'System Default',
    });
  }

  const envRaw = process.env.ADMIN_EMAILS || '';
  const envEmails = envRaw
    .split(/[,;\s]+/)
    .map((s) => normalizeEmail(s))
    .filter((e): e is string => Boolean(e));

  for (const email of envEmails) {
    if (!merged.has(email)) {
      merged.set(email, {
        email,
        label: 'Configured Secret Admin',
        source: 'env',
        addedAt: 'Environment',
      });
    }
  }

  for (const entry of store.adminEmails || []) {
    const email = normalizeEmail(entry.email);
    if (email && !merged.has(email)) {
      merged.set(email, {
        email,
        label: entry.label || 'Authorized Admin',
        source: 'panel',
        addedAt: entry.addedAt,
      });
    }
  }

  return Array.from(merged.values());
}

function isAdminEmailAllowed(email: string, store: StoreData): boolean {
  const list = getAdminEmailAllowlist(store);
  return list.some((entry) => entry.email === email);
}

function maskEmailAddress(email: string): string {
  const atIdx = email.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = email.slice(0, atIdx);
  const domain = email.slice(atIdx + 1);
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

function resolveDealerPrimaryEmail(dealer: StoredDealer): string | null {
  for (const member of dealer.authorizedEmails || []) {
    const normalized = normalizeEmail(member.email);
    if (normalized && !normalized.endsWith('.example')) return normalized;
  }
  const direct = normalizeEmail(dealer.email);
  if (direct && !direct.endsWith('.example')) return direct;
  return null;
}

function findDealerByPhone(store: StoreData, phone: string): StoredDealer | undefined {
  return store.dealers.find(
    (d) =>
      (d.authorizedPhones || []).some((p) => p.phone === phone) ||
      normalizePhone(d.phone) === phone
  );
}

function findDealerByEmail(store: StoreData, email: string): StoredDealer | undefined {
  return store.dealers.find(
    (d) =>
      (d.authorizedEmails || []).some((entry) => normalizeEmail(entry.email) === email) ||
      normalizeEmail(d.email) === email
  );
}

// Server-side 6-digit Email-Only OTP challenge cache (HMAC-SHA256 hashed, 5-min TTL, 5-attempt cap)
interface OtpChallenge {
  scope: 'dealer' | 'admin';
  email: string;
  phone?: string;
  dealerUid?: string;
  otpHash: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
}

const otpChallenges = new Map<string, OtpChallenge>();
const otpEmailCooldowns = new Map<string, number>();
const OTP_TTL_MS = 1000 * 60 * 5;
const OTP_RESEND_COOLDOWN_MS = 1000 * 15;
const MAX_OTP_ATTEMPTS = 5;

function hashOtp(scope: 'dealer' | 'admin', target: string, otp: string): string {
  return crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${scope}:${target}:${otp}`)
    .digest('hex');
}

function escapeHtmlServer(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getPublicBaseUrl(req?: Request): string {
  if (req) {
    const protoHeader = (req.headers['x-forwarded-proto'] || '').toString().split(',')[0].trim();
    const proto = protoHeader || (req.secure ? 'https' : 'http');
    const hostHeader = (req.headers['x-forwarded-host'] || req.headers.host || '')
      .toString()
      .split(',')[0]
      .trim();
    if (hostHeader && !/^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(hostHeader)) {
      return `${proto}://${hostHeader}`;
    }
  }
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envUrl)) {
    return envUrl;
  }
  return `http://localhost:${PORT}`;
}

async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<{ ok: true; deliveryMode: 'email' | 'preview' } | { ok: false; error: string }> {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  const smtpPort = Number(process.env.SMTP_PORT) || 587;
  const fromEmail = (process.env.EMAIL_FROM || smtpUser || '').trim();

  if (resendKey.length > 5) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail || 'SSG Window Blinds <onboarding@resend.dev>',
          to: [params.to],
          subject: params.subject,
          text: params.text,
          html: htmlOrFallback(params),
        }),
      });
      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        console.error('Resend API email failed:', resp.status, errBody);
        return { ok: false, error: 'Failed to send email via Resend API.' };
      }
      return { ok: true, deliveryMode: 'email' };
    } catch (err) {
      console.error('Resend API network error:', err);
      return { ok: false, error: 'Email service (Resend) is unreachable.' };
    }
  }

  if (smtpHost && smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 10000,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });
      await transporter.sendMail({
        from: fromEmail || smtpUser,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });
      return { ok: true, deliveryMode: 'email' };
    } catch (err) {
      console.error('SMTP email error:', err);
      const errCode =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (errCode === 'ETIMEDOUT' || errCode === 'ESOCKET' || errCode === 'ECONNECTION') {
        return {
          ok: false,
          error: 'Mail server connection timed out (SMTP port may be blocked by host). Use Resend API or Google Sign-In.',
        };
      }
      return { ok: false, error: 'Failed to send email via SMTP settings.' };
    }
  }

  return { ok: true, deliveryMode: 'preview' };
}

function htmlOrFallback(params: { html: string; text: string }): string {
  return params.html || `<pre>${escapeHtmlServer(params.text)}</pre>`;
}

function isEmailTransportConfigured(): boolean {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  return resendKey.length > 5 || Boolean(smtpHost && smtpUser && smtpPass);
}

function isWhatsAppOtpConfigured(): boolean {
  const token = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  return token.length > 10 && phoneId.length > 4;
}

async function sendWhatsAppOtp(
  phone10: string,
  otp: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const token = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const templateName = (process.env.WHATSAPP_OTP_TEMPLATE || 'otp_login').trim();
  const langCode = (process.env.WHATSAPP_OTP_LANG || 'en_US').trim();
  const apiVersion = (process.env.WHATSAPP_API_VERSION || 'v21.0').trim();

  if (!token || !phoneNumberId) {
    return { ok: false, error: 'WhatsApp Cloud API is not configured.' };
  }

  const digits = phone10.replace(/\D/g, '').slice(-10);
  if (digits.length !== 10) {
    return { ok: false, error: 'Invalid 10-digit WhatsApp number.' };
  }
  const to = `91${digits}`;
  const endpoint = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}/messages`;

  const postTemplate = async (withCopyButton: boolean) => {
    const components: Array<Record<string, unknown>> = [
      {
        type: 'body',
        parameters: [{ type: 'text', text: otp }],
      },
    ];
    if (withCopyButton) {
      components.push({
        type: 'button',
        sub_type: 'url',
        index: '0',
        parameters: [{ type: 'text', text: otp }],
      });
    }
    return fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: templateName,
          language: { code: langCode },
          components,
        },
      }),
    });
  };

  try {
    let resp = await postTemplate(true);
    let errText = '';
    if (!resp.ok) {
      errText = await resp.text().catch(() => '');
      // Retry without button component if template only uses a body parameter
      if (errText.includes('132000') || errText.includes('button') || errText.includes('parameter')) {
        resp = await postTemplate(false);
        if (!resp.ok) {
          errText = await resp.text().catch(() => '');
        }
      }
    }
    if (!resp.ok) {
      console.error('WhatsApp Cloud API OTP failed:', resp.status, errText);
      return { ok: false, error: 'Failed to send OTP on WhatsApp.' };
    }
    return { ok: true };
  } catch (err) {
    console.error('WhatsApp Cloud API network error:', err);
    return { ok: false, error: 'WhatsApp service is unreachable.' };
  }
}

async function deliverEmailOtp(
  scope: 'dealer' | 'admin',
  email: string,
  otp: string
): Promise<{ ok: true; deliveryMode: 'email' | 'preview'; previewOtp?: string } | { ok: false; error: string }> {
  const roleLabel = scope === 'admin' ? 'Admin Portal' : 'Customer Trade Portal';
  const subject = `${otp} is your SSG Window Blinds ${roleLabel} OTP`;
  const textBody = `Your one-time verification code for SSG Window Blinds (${roleLabel}) is: ${otp}\n\nThis code expires in 5 minutes. Do not share it with anyone.`;
  const htmlBody = `<div style="font-family:Arial,sans-serif;max-width:460px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:10px;"><h2 style="margin:0 0 8px;color:#11161D;font-size:18px;">SSG Window Blinds</h2><p style="margin:0 0 16px;color:#525C68;font-size:13px;">${roleLabel} Verification Code</p><div style="background:#F6F7F8;border:1px solid #D4D8DF;border-radius:8px;padding:14px;text-align:center;font-family:monospace;font-size:28px;font-weight:700;letter-spacing:6px;color:#1D4ED8;">${otp}</div><p style="margin:16px 0 0;color:#525C68;font-size:12px;">This OTP expires in 5 minutes. If you did not request this code, you can ignore this email.</p></div>`;

  const result = await sendTransactionalEmail({
    to: email,
    subject,
    text: textBody,
    html: htmlBody,
  });
  if (!result.ok) {
    return result;
  }
  if (result.deliveryMode === 'preview') {
    return { ok: true, deliveryMode: 'preview', previewOtp: otp };
  }
  return { ok: true, deliveryMode: 'email' };
}

interface DealerApprovalTokenPayload {
  purpose: 'dealer_approval';
  uid: string;
  reqId: string;
  exp: number;
}

function signDealerApprovalToken(uid: string, reqId: string): string {
  const payload: DealerApprovalTokenPayload = {
    purpose: 'dealer_approval',
    uid,
    reqId,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 30,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

function verifyHmacWithKeyRing(body: string, sig: string): boolean {
  const a = Buffer.from(sig, 'utf8');
  for (const secret of SESSION_SECRETS.all) {
    const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    const b = Buffer.from(expected, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}

function verifyDealerApprovalToken(token: string): DealerApprovalTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!verifyHmacWithKeyRing(body, sig)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8')
    ) as DealerApprovalTokenPayload;
    if (
      !parsed ||
      parsed.purpose !== 'dealer_approval' ||
      !parsed.uid ||
      !parsed.reqId ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function upsertServerCustomerLead(
  store: StoreData,
  input: {
    uid?: string;
    email: string;
    phone?: string;
    contactName?: string;
    companyName?: string;
    dealerCode?: string;
    source: StoredCustomerLead['source'];
    status?: 'new' | 'registered';
  }
): { lead: StoredCustomerLead; isNew: boolean; phoneAdded: boolean } {
  if (!Array.isArray(store.customerLeads)) store.customerLeads = [];
  const email = normalizeEmail(input.email) || '';
  const phone = input.phone ? normalizePhone(input.phone) || '' : '';
  const contactName = cleanStr(input.contactName, 100);
  const companyName = cleanStr(input.companyName, 120);
  const dealerCode = cleanStr(input.dealerCode, 40).toUpperCase();
  const now = new Date().toISOString();

  const existing = store.customerLeads.find(
    (l) =>
      (input.uid && l.uid === input.uid) ||
      (email && l.email.toLowerCase() === email) ||
      (phone && l.phone && l.phone === phone && (!email || !l.email || l.email.toLowerCase() === email))
  );

  if (existing) {
    const phoneAdded = Boolean(phone && !existing.phone);
    if (input.uid && !existing.uid) existing.uid = input.uid;
    if (email && !existing.email) existing.email = email;
    if (phone && (!existing.phone || phone !== existing.phone)) existing.phone = phone;
    if (contactName && !existing.contactName) existing.contactName = contactName;
    if (companyName && (!existing.companyName || input.source === 'firm_setup')) {
      existing.companyName = companyName;
    }
    if (dealerCode && (!existing.dealerCode || input.source === 'firm_setup')) {
      existing.dealerCode = dealerCode;
    }
    if (input.status === 'registered') {
      existing.status = 'registered';
    }
    if (input.source === 'firm_setup' || existing.source === 'google') {
      existing.source = input.source;
    }
    existing.updatedAt = now;
    store.customerLeads = store.customerLeads
      .slice()
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 500);
    saveStore(store);
    return { lead: existing, isNew: false, phoneAdded };
  }

  const safeId = (
    input.uid ||
    `lead-${email.replace(/[^a-z0-9_-]/gi, '_').slice(0, 64)}-${Date.now().toString(36)}`
  )
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);

  const created: StoredCustomerLead = {
    id: safeId || `lead-${Date.now().toString(36)}`,
    ...(input.uid ? { uid: input.uid } : {}),
    email,
    phone,
    contactName,
    companyName,
    dealerCode,
    source: input.source,
    status: input.status === 'registered' ? 'registered' : 'new',
    notes: '',
    createdAt: now,
    updatedAt: now,
  };
  store.customerLeads.unshift(created);
  store.customerLeads = store.customerLeads.slice(0, 500);
  saveStore(store);
  return { lead: created, isNew: true, phoneAdded: Boolean(phone) };
}

async function sendAdminNewLeadEmail(
  lead: StoredCustomerLead,
  store: StoreData
): Promise<void> {
  try {
    const subject = `New Login Lead: ${lead.contactName || lead.email} ${lead.phone ? `(+91 ${lead.phone})` : ''}`.trim();
    const text = [
      `New Customer Login Lead on SSG Window Blinds`,
      ``,
      `Email: ${lead.email || '—'}`,
      `Mobile: ${lead.phone ? `+91 ${lead.phone}` : 'Not entered yet'}`,
      `Name: ${lead.contactName || '—'}`,
      `Source: ${lead.source.toUpperCase()}`,
      lead.companyName ? `Firm: ${lead.companyName}` : '',
      lead.dealerCode ? `Code: ${lead.dealerCode}` : '',
      ``,
      `Open Admin Panel -> Approvals & Leads tab to call or WhatsApp immediately.`,
    ]
      .filter(Boolean)
      .join('\n');

    const adminTargets = Array.from(
      new Set(
        getAdminEmailAllowlist(store)
          .map((entry) => entry.email)
          .filter(Boolean)
      )
    );
    if (adminTargets.length === 0) adminTargets.push(BOOTSTRAPPED_ADMIN_EMAIL);

    const html = `
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:20px;border:1px solid #cbd5e1;border-radius:12px;background:#ffffff;">
      <h2 style="margin:0 0 8px;color:#0F172A;font-size:18px;">New Customer Login Lead</h2>
      <p style="margin:0 0 14px;color:#475569;font-size:13px;">A customer just started logging in to SSG Window Blinds. Follow up quickly while they are active!</p>
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <tr><td style="padding:7px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;width:32%;">Email</td><td style="padding:7px 10px;border:1px solid #e2e8f0;">${escapeHtmlServer(lead.email || '—')}</td></tr>
        <tr><td style="padding:7px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Mobile</td><td style="padding:7px 10px;border:1px solid #e2e8f0;font-family:monospace;font-weight:700;color:#15803D;">${escapeHtmlServer(lead.phone ? `+91 ${lead.phone}` : 'Pending')}</td></tr>
        <tr><td style="padding:7px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Name</td><td style="padding:7px 10px;border:1px solid #e2e8f0;">${escapeHtmlServer(lead.contactName || '—')}</td></tr>
        <tr><td style="padding:7px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Source</td><td style="padding:7px 10px;border:1px solid #e2e8f0;text-transform:uppercase;font-weight:700;">${escapeHtmlServer(lead.source)}</td></tr>
      </table>
    </div>`;

    for (const target of adminTargets) {
      await sendTransactionalEmail({ to: target, subject, text, html });
    }
  } catch {
    // Non-blocking notification
  }
}

async function sendAdminSignupApprovalEmail(
  dealer: StoredDealer,
  baseUrl: string
): Promise<'email' | 'preview' | 'failed'> {
  if (!dealer.approvalRequestId) return 'failed';
  const token = signDealerApprovalToken(dealer.uid, dealer.approvalRequestId);
  const reviewUrl = `${baseUrl}/api/auth/admin/review-dealer?token=${encodeURIComponent(token)}`;
  const rejectUrl = `${baseUrl}/api/auth/admin/review-dealer?token=${encodeURIComponent(
    token
  )}&action=reject`;

  const subject = `Approval Required: New Customer Signup — ${dealer.companyName} (${dealer.dealerCode})`;
  const text = [
    `New Customer Signup Approval Required on SSG Window Blinds`,
    ``,
    `Firm Name: ${dealer.companyName}`,
    `Unique Code: ${dealer.dealerCode}`,
    `Email ID: ${dealer.email || '—'}`,
    `Mobile No.: ${dealer.phone ? `+91 ${dealer.phone}` : '—'}`,
    `GST Details: ${dealer.tradeLicenseId || '—'}`,
    `Address: ${dealer.shippingAddress || '—'}`,
    ``,
    `Review Details, Set Discount % & Approve: ${reviewUrl}`,
    `Decline / Hold: ${rejectUrl}`,
  ].join('\n');

  const html = `
  <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:22px;border:1px solid #cbd5e1;border-radius:12px;background:#ffffff;">
    <h2 style="margin:0 0 6px;color:#11161D;font-size:19px;">New Customer Signup Approval Required</h2>
    <p style="margin:0 0 16px;color:#525C68;font-size:13px;">A customer submitted first-time signup details on SSG Window Blinds and is waiting for your approval.</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px;">
      <tr><td style="padding:7px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;width:36%;">Firm Name</td><td style="padding:7px 10px;border:1px solid #e2e8f0;font-weight:700;">${escapeHtmlServer(dealer.companyName)}</td></tr>
      <tr><td style="padding:7px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Unique Code</td><td style="padding:7px 10px;border:1px solid #e2e8f0;font-family:monospace;font-weight:700;color:#1D4ED8;">${escapeHtmlServer(dealer.dealerCode)}</td></tr>
      <tr><td style="padding:7px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Email ID</td><td style="padding:7px 10px;border:1px solid #e2e8f0;">${escapeHtmlServer(dealer.email || '—')}</td></tr>
      <tr><td style="padding:7px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Mobile No.</td><td style="padding:7px 10px;border:1px solid #e2e8f0;font-family:monospace;">${escapeHtmlServer(dealer.phone ? `+91 ${dealer.phone}` : '—')}</td></tr>
      <tr><td style="padding:7px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">GST Details</td><td style="padding:7px 10px;border:1px solid #e2e8f0;font-family:monospace;font-weight:700;">${escapeHtmlServer(dealer.tradeLicenseId || '—')}</td></tr>
      <tr><td style="padding:7px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Address</td><td style="padding:7px 10px;border:1px solid #e2e8f0;">${escapeHtmlServer(dealer.shippingAddress || '—')}</td></tr>
    </table>
    <div style="display:flex;gap:12px;flex-wrap:wrap;">
      <a href="${escapeHtmlServer(reviewUrl)}" style="display:inline-block;padding:11px 20px;background:#15803D;color:#ffffff;text-decoration:none;font-weight:700;border-radius:8px;font-size:14px;">Review, Set Discount &amp; Approve</a>
      <a href="${escapeHtmlServer(rejectUrl)}" style="display:inline-block;padding:11px 18px;background:#B91C1C;color:#ffffff;text-decoration:none;font-weight:700;border-radius:8px;font-size:14px;">Decline Account</a>
    </div>
    <p style="margin:16px 0 0;color:#64748B;font-size:11px;">Clicking Approve opens the approval page where you can verify details, assign Discount %, and activate the customer immediately.</p>
  </div>`;

  const store = loadStore();
  const adminTargets = Array.from(
    new Set(
      getAdminEmailAllowlist(store)
        .map((entry) => entry.email)
        .filter(Boolean)
    )
  );
  if (adminTargets.length === 0) {
    adminTargets.push(BOOTSTRAPPED_ADMIN_EMAIL);
  }

  let anyEmailSent = false;
  let anyPreview = false;
  for (const target of adminTargets) {
    const res = await sendTransactionalEmail({
      to: target,
      subject,
      text,
      html,
    });
    if (res.ok) {
      if (res.deliveryMode === 'email') anyEmailSent = true;
      else anyPreview = true;
    }
  }
  if (anyEmailSent) return 'email';
  if (anyPreview) return 'preview';
  return 'failed';
}

async function sendCustomerApprovedEmail(
  dealer: StoredDealer,
  baseUrl: string
): Promise<void> {
  const targetEmail = resolveDealerPrimaryEmail(dealer);
  if (!targetEmail) return;
  const subject = `Account Approved — SSG Window Blinds (${dealer.companyName})`;
  const text = [
    `Congratulations! Your account for ${dealer.companyName} (${dealer.dealerCode}) has been approved by SSG Window Blinds Admin.`,
    ``,
    `You can now log in using your registered Mobile Number (${dealer.phone ? `+91 ${dealer.phone}` : 'registered phone'}) or Email (${targetEmail}): ${baseUrl}`,
  ].join('\n');
  const html = `
  <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:22px;border:1px solid #bbf7d0;border-radius:12px;background:#ffffff;">
    <h2 style="margin:0 0 8px;color:#15803D;font-size:19px;">Account Approved</h2>
    <p style="margin:0 0 12px;color:#11161D;font-size:14px;">Your trade account for <strong>${escapeHtmlServer(dealer.companyName)}</strong> (<span style="font-family:monospace;font-weight:700;">${escapeHtmlServer(dealer.dealerCode)}</span>) has been approved.</p>
    <p style="margin:0 0 16px;color:#525C68;font-size:13px;">You can now log in with your same Email / Mobile details and start placing wholesale blind orders.</p>
    <a href="${escapeHtmlServer(baseUrl)}" style="display:inline-block;padding:11px 20px;background:#1D4ED8;color:#ffffff;text-decoration:none;font-weight:700;border-radius:8px;font-size:14px;">Log In to SSG Portal</a>
  </div>`;
  await sendTransactionalEmail({ to: targetEmail, subject, text, html });
}

function formatShortBlindFamily(shadeType: string, withPelmet?: boolean): string {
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

function buildOrderAlertMetrics(items: StoredOrderItem[]): {
  totalSqFt: number;
  shadeSummary: string;
} {
  let sqFtSum = 0;
  const seenLabels = new Set<string>();
  const labels: string[] = [];

  for (const item of items) {
    const unitSqFt =
      Number.isFinite(item.areaSqFt) && item.areaSqFt > 0
        ? Math.max(12, item.areaSqFt)
        : item.widthInches > 0 && item.heightInches > 0
          ? Math.max(12, (item.widthInches * item.heightInches) / 144)
          : 12;
    sqFtSum += unitSqFt * (Number.isFinite(item.quantity) ? item.quantity : 1);

    const code = (item.materialCode || item.materialName || '').trim();
    const fam = formatShortBlindFamily(item.shadeType || '', item.withPelmet);
    const label = code ? `${code} (${fam})` : fam;
    if (label && !seenLabels.has(label)) {
      seenLabels.add(label);
      labels.push(label);
    }
  }

  const totalSqFt = Number(sqFtSum.toFixed(2));
  let shadeSummary = labels.slice(0, 4).join(', ');
  if (labels.length > 4) {
    shadeSummary = `${shadeSummary} +${labels.length - 4} more`;
  }
  return {
    totalSqFt,
    shadeSummary: shadeSummary.slice(0, 220),
  };
}

function serializeOrderSummary(order: StoredOrder): Omit<StoredOrder, 'items'> {
  const { items, ...rest } = order;
  const derived =
    typeof order.totalSqFt === 'number' && typeof order.shadeSummary === 'string' && order.shadeSummary
      ? { totalSqFt: order.totalSqFt, shadeSummary: order.shadeSummary }
      : buildOrderAlertMetrics(items || []);
  return {
    ...rest,
    totalSqFt: derived.totalSqFt,
    shadeSummary: derived.shadeSummary,
  };
}

async function sendAdminNewOrderAlertEmail(
  order: StoredOrder,
  store: StoreData,
  baseUrl: string
): Promise<void> {
  const recipients = getAdminEmailAllowlist(store)
    .map((entry) => entry.email)
    .filter(Boolean);
  if (recipients.length === 0) return;

  const sqFtLabel =
    typeof order.totalSqFt === 'number' ? `${order.totalSqFt.toFixed(2)} sq ft` : '—';
  const subject = `New Order ${order.orderNumber} — ${order.dealerCompany} (${order.dealerCode})`;
  const text = [
    `New Wholesale Order Received on SSG Window Blinds`,
    ``,
    `Order No.: ${order.orderNumber}`,
    `Business Name: ${order.dealerCompany}`,
    `AMD / Customer Code: ${order.dealerCode}`,
    `Shade(s): ${order.shadeSummary || order.summaryPreview}`,
    `Total Sq. Ft.: ${sqFtLabel}`,
    `Total Units: ${order.totalUnits}`,
    `Order Total (Incl. GST): ₹${Math.round(Number(order.grandTotal ?? order.wholesaleTotal)).toLocaleString('en-IN')}`,
    `Shipping Address: ${order.shippingAddress}`,
    ``,
    `Open Admin Panel: ${baseUrl}`,
  ].join('\n');

  const html = `
  <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:22px;border:1px solid #cbd5e1;border-radius:12px;background:#ffffff;">
    <h2 style="margin:0 0 6px;color:#11161D;font-size:19px;">New Wholesale Order Received</h2>
    <p style="margin:0 0 16px;color:#525C68;font-size:13px;">A customer just placed an order on SSG Window Blinds.</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px;">
      <tr><td style="padding:7px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;width:38%;">Order Number</td><td style="padding:7px 10px;border:1px solid #e2e8f0;font-family:monospace;font-weight:700;color:#1D4ED8;">${escapeHtmlServer(order.orderNumber)}</td></tr>
      <tr><td style="padding:7px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Business Name</td><td style="padding:7px 10px;border:1px solid #e2e8f0;font-weight:700;">${escapeHtmlServer(order.dealerCompany)}</td></tr>
      <tr><td style="padding:7px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">AMD / Customer Code</td><td style="padding:7px 10px;border:1px solid #e2e8f0;font-family:monospace;font-weight:700;">${escapeHtmlServer(order.dealerCode)}</td></tr>
      <tr><td style="padding:7px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Shade / Blind</td><td style="padding:7px 10px;border:1px solid #e2e8f0;">${escapeHtmlServer(order.shadeSummary || order.summaryPreview)}</td></tr>
      <tr><td style="padding:7px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Total Sq. Ft.</td><td style="padding:7px 10px;border:1px solid #e2e8f0;font-family:monospace;font-weight:700;">${escapeHtmlServer(sqFtLabel)} (${escapeHtmlServer(order.totalUnits)} pcs)</td></tr>
      <tr><td style="padding:7px 10px;border:1px solid #e2e8f0;background:#f8fafc;font-weight:700;">Grand Total</td><td style="padding:7px 10px;border:1px solid #e2e8f0;font-family:monospace;font-weight:700;">₹${escapeHtmlServer(Math.round(Number(order.grandTotal ?? order.wholesaleTotal)).toLocaleString('en-IN'))}</td></tr>
    </table>
    <a href="${escapeHtmlServer(baseUrl)}" style="display:inline-block;padding:11px 20px;background:#1D4ED8;color:#ffffff;text-decoration:none;font-weight:700;border-radius:8px;font-size:14px;">Open Admin Portal</a>
  </div>`;

  await Promise.allSettled(
    recipients.map((to) => sendTransactionalEmail({ to, subject, text, html }))
  );
}

async function createAndSendEmailOtp(
  scope: 'dealer' | 'admin',
  email: string,
  meta?: { phone?: string; dealerUid?: string; fixedKey?: string }
): Promise<
  | { ok: true; challengeId: string; deliveryMode: 'email' | 'whatsapp' | 'both' | 'preview'; previewOtp?: string }
  | { ok: false; error: string }
> {
  const now = Date.now();
  for (const [k, v] of otpChallenges.entries()) {
    if (now > v.expiresAt) otpChallenges.delete(k);
  }
  const cooldownKey = `${scope}:${email}`;
  const lastSentAt = otpEmailCooldowns.get(cooldownKey) || 0;
  if (now - lastSentAt < OTP_RESEND_COOLDOWN_MS) {
    const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - lastSentAt)) / 1000);
    return { ok: false, error: `Please wait ${waitSec}s before requesting another OTP.` };
  }

  const otp = String(crypto.randomInt(100000, 1000000));
  const challengeId = meta?.fixedKey || crypto.randomBytes(16).toString('hex');

  otpEmailCooldowns.set(cooldownKey, now);
  otpChallenges.set(challengeId, {
    scope,
    email,
    ...(meta?.phone ? { phone: meta.phone } : {}),
    ...(meta?.dealerUid ? { dealerUid: meta.dealerUid } : {}),
    otpHash: hashOtp(scope, `email:${email}`, otp),
    expiresAt: now + OTP_TTL_MS,
    lastSentAt: now,
    attempts: 0,
  });

  const canSendWhatsApp = Boolean(meta?.phone && isWhatsAppOtpConfigured());
  const canSendEmail = isEmailTransportConfigured();

  const [waResult, emailResult] = await Promise.all([
    canSendWhatsApp && meta?.phone
      ? sendWhatsAppOtp(meta.phone, otp)
      : Promise.resolve(null),
    canSendEmail
      ? deliverEmailOtp(scope, email, otp)
      : Promise.resolve(null),
  ]);

  const waSent = Boolean(waResult && waResult.ok);
  const emailSent = Boolean(emailResult && emailResult.ok && emailResult.deliveryMode === 'email');

  if (waSent && emailSent) {
    return { ok: true, challengeId, deliveryMode: 'both' };
  }
  if (waSent) {
    return { ok: true, challengeId, deliveryMode: 'whatsapp' };
  }
  if (emailSent) {
    return { ok: true, challengeId, deliveryMode: 'email' };
  }

  // If at least one provider was configured and failed, surface the error
  if (waResult && !waResult.ok && !emailResult) {
    otpChallenges.delete(challengeId);
    return waResult;
  }
  if (emailResult && !emailResult.ok && !waResult) {
    otpChallenges.delete(challengeId);
    return emailResult;
  }
  if (waResult && !waResult.ok && emailResult && !emailResult.ok) {
    otpChallenges.delete(challengeId);
    return waResult;
  }

  return {
    ok: true,
    challengeId,
    deliveryMode: 'preview',
    previewOtp: otp,
  };
}

function verifyOtpChallengeByKey(
  scope: 'dealer' | 'admin',
  challengeKey: string,
  otpInput: string
): { valid: true; challenge: OtpChallenge } | { valid: false; error: string } {
  const challenge = otpChallenges.get(challengeKey);
  if (!challenge || challenge.scope !== scope) {
    return { valid: false, error: 'No active OTP found. Please request a new OTP.' };
  }
  if (Date.now() > challenge.expiresAt) {
    otpChallenges.delete(challengeKey);
    return { valid: false, error: 'OTP expired. Please request a new OTP.' };
  }
  const cleanOtp = otpInput.replace(/\D/g, '');
  if (cleanOtp.length !== 6) {
    return { valid: false, error: 'Enter a valid 6-digit OTP.' };
  }

  challenge.attempts += 1;
  const candidateHash = hashOtp(scope, `email:${challenge.email}`, cleanOtp);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(challenge.otpHash, 'hex');
  const matched = a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!matched) {
    if (challenge.attempts >= MAX_OTP_ATTEMPTS) {
      otpChallenges.delete(challengeKey);
      return { valid: false, error: 'Too many invalid attempts. Request a new OTP.' };
    }
    return { valid: false, error: 'Invalid OTP. Please check and try again.' };
  }

  otpChallenges.delete(challengeKey);
  return { valid: true, challenge };
}

const SESSION_COOKIE_NAME = 'ssg_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 365 * 10; // 10 years: persistent login until explicit logout
const COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 400; // Browser-maximum 400-day rolling cookie

interface SessionPayload {
  role: 'dealer' | 'admin' | 'pending_dealer';
  uid: string;
  dealerCode?: string;
  phone?: string;
  email?: string;
  exp: number;
}

interface DealerEnvelopePayload {
  purpose: 'dealer_envelope';
  dealer: {
    uid: string;
    dealerCode: string;
    companyName: string;
    contactName: string;
    email: string;
    phone: string;
    authorizedPhones: DealerPhoneMember[];
    authorizedEmails: DealerEmailMember[];
    tradeLicenseId: string;
    shippingAddress: string;
    savedAddresses?: Array<{ id: string; label: string; address: string; addedAt: string }>;
    paymentTerms?: StoredDealer['paymentTerms'];
    tier: StoredDealer['tier'];
    discountPercent: number;
    gstSlab?: StoredDealer['gstSlab'];
    defaultCourierCharge?: number;
    allowedCatalogs?: string[];
    approvedAt?: string;
    approvedBy?: string;
    createdAt: string;
  };
  iat: number;
}

function signSessionToken(
  payload: Omit<SessionPayload, 'exp'>,
  ttlMs: number = SESSION_TTL_MS
): string {
  const full: SessionPayload = {
    ...payload,
    exp: Date.now() + ttlMs,
  };
  const body = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!verifyHmacWithKeyRing(body, sig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function signDealerEnvelope(dealer: StoredDealer): string {
  const sanitized = sanitizeDealer(dealer);
  const baseDealer: DealerEnvelopePayload['dealer'] = {
    uid: sanitized.uid,
    dealerCode: sanitized.dealerCode,
    companyName: sanitized.companyName,
    contactName: sanitized.contactName,
    email: sanitized.email,
    phone: sanitized.phone,
    authorizedPhones: sanitized.authorizedPhones,
    authorizedEmails: sanitized.authorizedEmails,
    tradeLicenseId: sanitized.tradeLicenseId,
    shippingAddress: sanitized.shippingAddress,
    savedAddresses: Array.isArray(sanitized.savedAddresses) ? sanitized.savedAddresses.slice(0, 10) : [],
    paymentTerms: sanitized.paymentTerms === 'Net-60' ? 'Net-60' : 'Prepaid',
    tier: sanitized.tier,
    discountPercent: sanitized.discountPercent,
    gstSlab:
      sanitized.gstSlab === '5' || sanitized.gstSlab === '9' || sanitized.gstSlab === '18'
        ? sanitized.gstSlab
        : 'auto',
    ...(typeof sanitized.defaultCourierCharge === 'number' &&
    Number.isFinite(sanitized.defaultCourierCharge)
      ? { defaultCourierCharge: Math.max(0, Math.min(100000, sanitized.defaultCourierCharge)) }
      : {}),
    ...(sanitizeServerAllowedCatalogs(sanitized.allowedCatalogs) !== undefined
      ? { allowedCatalogs: sanitizeServerAllowedCatalogs(sanitized.allowedCatalogs) }
      : {}),
    approvedAt: sanitized.approvedAt,
    approvedBy: sanitized.approvedBy,
    createdAt: sanitized.createdAt,
  };
  let payload: DealerEnvelopePayload = {
    purpose: 'dealer_envelope',
    dealer: baseDealer,
    iat: Date.now(),
  };
  let body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  // Keep header-safe envelope size well below Cloud Run / proxy HTTP header limits
  if (body.length > 7500 && baseDealer.savedAddresses && baseDealer.savedAddresses.length > 0) {
    payload = {
      ...payload,
      dealer: {
        ...baseDealer,
        savedAddresses: baseDealer.savedAddresses.slice(0, 3),
      },
    };
    body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  }
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyDealerEnvelope(rawEnvelope: string): DealerEnvelopePayload['dealer'] | null {
  if (!rawEnvelope || rawEnvelope.length > 16384) return null;
  const parts = rawEnvelope.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!verifyHmacWithKeyRing(body, sig)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8')
    ) as DealerEnvelopePayload;
    if (!parsed || parsed.purpose !== 'dealer_envelope' || !parsed.dealer?.uid) {
      return null;
    }
    return parsed.dealer;
  } catch {
    return null;
  }
}

function tryRehydrateDealerFromRequest(
  req: Request,
  session: SessionPayload,
  store: StoreData
): StoredDealer | undefined {
  const existing = store.dealers.find((d) => d.uid === session.uid);
  if (existing) return existing;
  if (session.role !== 'dealer') return undefined;

  const headerEnv = cleanStr(req.headers['x-ssg-session-envelope'], 16384);
  const bodyEnv =
    typeof req.body?.sessionEnvelope === 'string'
      ? cleanStr(req.body.sessionEnvelope, 16384)
      : '';
  const rawEnvelope = headerEnv || bodyEnv;
  if (!rawEnvelope) return undefined;

  const snap = verifyDealerEnvelope(rawEnvelope);
  if (!snap || snap.uid !== session.uid) return undefined;

  const { salt, hash } = hashPassword(crypto.randomBytes(16).toString('hex'));
  const now = new Date().toISOString();
  const restored: StoredDealer = {
    uid: snap.uid,
    dealerCode: snap.dealerCode,
    passwordSalt: salt,
    passwordHash: hash,
    companyName: snap.companyName,
    contactName: snap.contactName || snap.companyName,
    email: snap.email || session.email || '',
    phone: snap.phone || session.phone || '',
    authorizedPhones: Array.isArray(snap.authorizedPhones) ? snap.authorizedPhones : [],
    authorizedEmails: Array.isArray(snap.authorizedEmails) ? snap.authorizedEmails : [],
    tradeLicenseId: snap.tradeLicenseId || '',
    shippingAddress: snap.shippingAddress || '',
    savedAddresses: Array.isArray(snap.savedAddresses) ? snap.savedAddresses.slice(0, 15) : [],
    accountStatus: 'approved',
    approvedAt: snap.approvedAt || now,
    approvedBy: snap.approvedBy || BOOTSTRAPPED_ADMIN_EMAIL,
    paymentTerms: snap.paymentTerms === 'Net-60' ? 'Net-60' : 'Prepaid',
    creditLimit: 0,
    committedBalance: 0,
    tier: snap.tier || 'Trade Standard',
    discountPercent:
      typeof snap.discountPercent === 'number'
        ? snap.discountPercent
        : getDefaultDiscountForDealerCode(snap.dealerCode),
    gstSlab:
      snap.gstSlab === '5' || snap.gstSlab === '9' || snap.gstSlab === '18'
        ? snap.gstSlab
        : 'auto',
    ...(typeof snap.defaultCourierCharge === 'number' && Number.isFinite(snap.defaultCourierCharge)
      ? { defaultCourierCharge: Math.max(0, Math.min(100000, snap.defaultCourierCharge)) }
      : {}),
    ...(sanitizeServerAllowedCatalogs(snap.allowedCatalogs) !== undefined
      ? { allowedCatalogs: sanitizeServerAllowedCatalogs(snap.allowedCatalogs) }
      : {}),
    createdAt: snap.createdAt || now,
    updatedAt: now,
  };
  store.dealers.unshift(restored);
  saveStore(store);
  return restored;
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function setSessionCookie(req: Request, res: Response, token: string) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${COOKIE_MAX_AGE_SEC}`,
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

interface AuthedRequest extends Request {
  session?: SessionPayload;
}

function verifyCsrfOnCookieMutation(req: Request): boolean {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) return true;
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const hostHeader = (req.headers['x-forwarded-host'] || req.headers.host || '')
    .toString()
    .split(',')[0]
    .trim();
  const originHeader = req.headers.origin;
  if (originHeader && hostHeader) {
    try {
      return new URL(originHeader).host === hostHeader;
    } catch {
      return false;
    }
  }
  return false;
}

function extractAuthSession(req: Request): { session: SessionPayload | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    return { session: verifySessionToken(token), viaCookie: false };
  }
  const cookies = parseCookies(req);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    return { session: verifySessionToken(cookieToken), viaCookie: true };
  }
  return { session: null, viaCookie: false };
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  let { session, viaCookie } = extractAuthSession(req);
  if (!session && firebaseProjectId) {
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      const bearerToken = authHeader.slice(7).trim();
      if (bearerToken && bearerToken.split('.').length === 3) {
        try {
          const decoded = await verifyFirebaseIdToken(bearerToken, firebaseProjectId);
          if (decoded.email_verified && decoded.email) {
            const normalized = normalizeEmail(decoded.email);
            const store = loadStore();
            if (normalized && isAdminEmailAllowed(normalized, store)) {
              session = {
                role: 'admin',
                uid: decoded.uid,
                email: normalized,
                exp: Date.now() + 3600000,
              };
              viaCookie = false;
            } else if (normalized) {
              const dealer =
                store.dealers.find((d) => d.uid === decoded.uid) ||
                findDealerByEmail(store, normalized);
              if (dealer && dealer.accountStatus === 'approved') {
                session = {
                  role: 'dealer',
                  uid: dealer.uid,
                  dealerCode: dealer.dealerCode,
                  email: normalized,
                  exp: Date.now() + 3600000,
                };
                viaCookie = false;
              }
            }
          }
        } catch {
          // Invalid or non-Firebase token; fall through to 401
        }
      }
    }
  }
  if (!session || session.role === 'pending_dealer') {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (viaCookie && !verifyCsrfOnCookieMutation(req)) {
    res.status(403).json({ error: 'Cross-site request verification failed' });
    return;
  }
  if (session.role === 'dealer') {
    const store = loadStore();
    const dealer = tryRehydrateDealerFromRequest(req, session, store);
    if (!dealer) {
      clearSessionCookie(req, res);
      res.status(401).json({ error: 'Dealer account not found' });
      return;
    }
    if (dealer.accountStatus !== 'approved') {
      clearSessionCookie(req, res);
      res.status(403).json({
        error:
          dealer.accountStatus === 'suspended'
            ? 'Your account has been suspended by SSG Admin.'
            : 'Your account is pending Main Admin approval.',
      });
      return;
    }
  }
  req.session = session;
  next();
}

async function requireSignedInUser(req: AuthedRequest, res: Response, next: NextFunction) {
  const { session, viaCookie } = extractAuthSession(req);
  if (session && session.role !== 'pending_dealer') {
    if (viaCookie && !verifyCsrfOnCookieMutation(req)) {
      res.status(403).json({ error: 'Cross-site request verification failed' });
      return;
    }
    req.session = session;
    next();
    return;
  }
  if (firebaseProjectId) {
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      const bearerToken = authHeader.slice(7).trim();
      if (bearerToken && bearerToken.split('.').length === 3) {
        try {
          const decoded = await verifyFirebaseIdToken(bearerToken, firebaseProjectId);
          if (decoded.uid && decoded.email && decoded.email_verified) {
            const normalized = normalizeEmail(decoded.email);
            const store = loadStore();
            const isAdmin = normalized ? isAdminEmailAllowed(normalized, store) : false;
            req.session = {
              role: isAdmin ? 'admin' : 'dealer',
              uid: decoded.uid,
              email: normalized || undefined,
              exp: Date.now() + 3600000,
            };
            next();
            return;
          }
        } catch {
          // Fall through to 401
        }
      }
    }
  }
  res.status(401).json({ error: 'Please sign in again to scan order sheet photos.' });
}

function requireOnboardingToken(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'OTP verification session required' });
    return;
  }
  const session = verifySessionToken(authHeader.slice(7).trim());
  if (!session || session.role !== 'pending_dealer' || (!session.phone && !session.email)) {
    res.status(401).json({ error: 'OTP verification session expired. Please verify mobile or email again.' });
    return;
  }
  req.session = session;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.session || req.session.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access required' });
    return;
  }
  next();
}

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function generateId(prefix: string): string {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return `${prefix}-${ts}-${rand}`;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  createDailyStoreBackup();
  setInterval(createDailyStoreBackup, 24 * 60 * 60 * 1000).unref?.();

  // Google Search Console domain ownership verification route
  app.get('/google7cae286a8022dbbd.html', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send('google-site-verification: google7cae286a8022dbbd.html');
  });

  if (!fs.existsSync(APK_DIR)) {
    fs.mkdirSync(APK_DIR, { recursive: true });
  }

  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = (req.headers.origin || '').trim();
    const isAllowedOrigin =
      origin === 'https://localhost' ||
      origin === 'http://localhost' ||
      origin === 'capacitor://localhost' ||
      origin === 'https://orders.ssgblindkraft.com' ||
      origin === 'https://order.ssgblindkraft.com' ||
      origin === 'https://ssgblindkraft.com' ||
      origin === 'https://www.ssgblindkraft.com' ||
      origin === 'https://ssgwindowblind.ai.studio' ||
      /^https?:\/\/localhost(:\d+)?$/i.test(origin) ||
      /^https:\/\/[a-z0-9-]+\.asia-east1\.run\.app$/i.test(origin);
    if (origin && isAllowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Methods',
        'GET, POST, PUT, PATCH, DELETE, OPTIONS'
      );
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Requested-With, X-SSG-Session-Envelope, Idempotency-Key'
      );
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  // Rolling API latency & error metrics (last 200 requests, zero PII)
  const latencySamples: number[] = [];
  const statusSamples: number[] = [];
  const MAX_METRIC_SAMPLES = 200;

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const sorted = [...latencySamples].sort((a, b) => a - b);
    const sampleCount = sorted.length;
    const p95Ms = sampleCount > 0 ? sorted[Math.min(sampleCount - 1, Math.floor(sampleCount * 0.95))] : 0;
    const avgMs =
      sampleCount > 0 ? Math.round(sorted.reduce((sum, v) => sum + v, 0) / sampleCount) : 0;
    const errCount = statusSamples.filter((s) => s >= 500).length;
    const errorRatePct = sampleCount > 0 ? Number(((errCount / sampleCount) * 100).toFixed(2)) : 0;
    res.json({
      ok: true,
      service: 'ssg-window-blinds',
      timestamp: new Date().toISOString(),
      metrics: { sampleCount, avgMs, p95Ms, errorRatePct },
    });
  });

  // Security headers (iframe-safe: omits X-Frame-Options so embedded preview works)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    next();
  });

  // Request tracing + structured JSON logging for API errors and slow requests (P95 watch)
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api/')) {
      next();
      return;
    }
    const reqId =
      cleanStr(req.headers['x-request-id'], 64) ||
      (typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : crypto.randomBytes(8).toString('hex'));
    res.setHeader('X-Request-Id', reqId);
    const startMs = Date.now();
    res.on('finish', () => {
      const durationMs = Date.now() - startMs;
      if (req.path !== '/api/health') {
        latencySamples.push(durationMs);
        statusSamples.push(res.statusCode);
        if (latencySamples.length > MAX_METRIC_SAMPLES) {
          latencySamples.shift();
          statusSamples.shift();
        }
      }
      if (res.statusCode >= 400 || durationMs >= 1000) {
        console.log(
          JSON.stringify({
            ts: new Date().toISOString(),
            level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'slow',
            requestId: reqId,
            method: req.method,
            path: req.path,
            status: res.statusCode,
            durationMs,
          })
        );
      }
    });
    next();
  });

  // Zero-dependency sliding-window rate limiter (strict on /api/auth/*, generous on /api/*)
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();
  const RATE_WINDOW_MS = 60_000;
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api/') || req.method === 'OPTIONS') {
      next();
      return;
    }
    const ip =
      String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
      req.socket.remoteAddress ||
      'unknown';
    const isAuthRoute = req.path.startsWith('/api/auth/');
    const limit = isAuthRoute ? 40 : 240;
    const key = `${isAuthRoute ? 'auth' : 'api'}:${ip}`;
    const now = Date.now();

    if (rateBuckets.size > 5000) {
      for (const [k, v] of rateBuckets) {
        if (v.resetAt <= now) rateBuckets.delete(k);
      }
    }
    let entry = rateBuckets.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 1, resetAt: now + RATE_WINDOW_MS };
      rateBuckets.set(key, entry);
    } else {
      entry.count += 1;
    }
    if (entry.count > limit) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    next();
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    const supportsBr = /\bbr\b/i.test(acceptEncoding);
    const supportsGzip = /\bgzip\b/i.test(acceptEncoding);
    if (
      (req.method !== 'GET' && req.method !== 'HEAD') ||
      (!supportsBr && !supportsGzip) ||
      req.path === '/api/public/android-app/download'
    ) {
      next();
      return;
    }
    const origSend = res.send.bind(res);
    res.send = ((body?: unknown) => {
      if (res.headersSent || res.getHeader('Content-Encoding')) {
        return origSend(body as never);
      }
      const contentType = String(res.getHeader('Content-Type') || '');
      const isCompressible =
        /^(text\/|application\/(javascript|json|manifest\+json|xml|svg\+xml))/i.test(contentType);
      if (!isCompressible) {
        return origSend(body as never);
      }
      let buf: Buffer | null = null;
      if (Buffer.isBuffer(body)) {
        buf = body;
      } else if (typeof body === 'string') {
        buf = Buffer.from(body, 'utf8');
      }
      if (!buf || buf.length < 1024) {
        return origSend(body as never);
      }
      try {
        const compressed = supportsBr
          ? zlib.brotliCompressSync(buf, {
              params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
            })
          : zlib.gzipSync(buf, { level: 6 });
        if (compressed.length < buf.length) {
          res.setHeader('Content-Encoding', supportsBr ? 'br' : 'gzip');
          res.setHeader('Vary', 'Accept-Encoding');
          res.setHeader('Content-Length', String(compressed.length));
          return origSend(compressed as never);
        }
      } catch {
        // Fall through to uncompressed response
      }
      return origSend(body as never);
    }) as Response['send'];
    next();
  });

  app.use(express.json({ limit: '16mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // Ensure initial store exists
  loadStore();

  // 1. Customer Email-Only OTP Send (Accepts Email, 10-digit Mobile lookup, Mobile+Email create/link, or resendChallengeId)
  app.post('/api/auth/dealer/send-otp', async (req: Request, res: Response) => {
    const resendChallengeId = cleanStr(req.body?.resendChallengeId, 80);
    if (resendChallengeId) {
      const existing = otpChallenges.get(resendChallengeId);
      if (!existing || existing.scope !== 'dealer') {
        res.status(400).json({ error: 'OTP session expired. Please enter your mobile or email again.' });
        return;
      }
      const resent = await createAndSendEmailOtp('dealer', existing.email, {
        phone: existing.phone,
        dealerUid: existing.dealerUid,
      });
      if (!resent.ok) {
        res.status(429).json({ error: resent.error });
        return;
      }
      res.json({
        ok: true,
        status: 'otp_sent',
        challengeId: resent.challengeId,
        maskedEmail: maskEmailAddress(existing.email),
        lookupType: existing.phone ? 'phone' : 'email',
        ...(existing.phone ? { phone: existing.phone } : {}),
        deliveryMode: resent.deliveryMode,
        ...(resent.previewOtp ? { previewOtp: resent.previewOtp } : {}),
      });
      return;
    }

    const rawIdentifier = cleanStr(req.body?.identifier, 150);
    const rawEmail = cleanStr(req.body?.email, 150);
    const rawPhone = cleanStr(req.body?.phone, 20);

    const store = loadStore();

    // Case A: Create / Link flow providing explicit Email (with optional Mobile) OR Sign-in identifier containing '@'
    const emailCandidateStr = rawEmail || (rawIdentifier.includes('@') ? rawIdentifier : '');
    if (emailCandidateStr) {
      const email = normalizeEmail(emailCandidateStr);
      if (!email) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (isAdminEmailAllowed(email, store)) {
        res.status(403).json({
          error: 'Admin accounts must use "Sign in with Google" to access the Admin Portal.',
        });
        return;
      }
      let phone: string | undefined;
      if (rawPhone) {
        const normalizedPhone = normalizePhone(rawPhone);
        if (!normalizedPhone) {
          res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
          return;
        }
        if (isAdminPhoneAllowed(normalizedPhone, store)) {
          res.status(403).json({
            error: 'Admin mobile numbers must sign in using "Sign in with Google".',
          });
          return;
        }
        phone = normalizedPhone;
        const phoneDealer = findDealerByPhone(store, phone);
        const emailDealer = findDealerByEmail(store, email);
        if (phoneDealer && (!emailDealer || phoneDealer.uid !== emailDealer.uid)) {
          res.status(409).json({
            error:
              'This mobile number is already linked to an existing firm. Use Sign In with your mobile number to verify its registered email.',
          });
          return;
        }
      }

      // Immediately capture new / unapproved customer contact lead so Sales can follow up even if OTP or firm setup is abandoned
      const existingEmailDealer = findDealerByEmail(store, email);
      if (!existingEmailDealer || existingEmailDealer.accountStatus !== 'approved') {
        const savedLead = upsertServerCustomerLead(store, {
          email,
          phone: phone || existingEmailDealer?.phone || '',
          contactName: existingEmailDealer?.contactName || '',
          companyName: existingEmailDealer?.companyName || '',
          dealerCode: existingEmailDealer?.dealerCode || '',
          source: 'otp',
          status: existingEmailDealer ? 'registered' : 'new',
        });
        if (savedLead.isNew) {
          void sendAdminNewLeadEmail(savedLead.lead, store);
        }
      }

      const result = await createAndSendEmailOtp('dealer', email, { phone });
      if (!result.ok) {
        res.status(429).json({ error: result.error });
        return;
      }

      res.json({
        ok: true,
        status: 'otp_sent',
        challengeId: result.challengeId,
        maskedEmail: maskEmailAddress(email),
        lookupType: 'email',
        ...(phone ? { phone } : {}),
        deliveryMode: result.deliveryMode,
        ...(result.previewOtp ? { previewOtp: result.previewOtp } : {}),
      });
      return;
    }

    // Case B: Returning user entering only Mobile Number -> find registered email & send Email OTP
    const phone = normalizePhone(rawPhone || rawIdentifier);
    if (!phone) {
      res.status(400).json({ error: 'Please enter a valid 10-digit mobile number or email address.' });
      return;
    }
    if (isAdminPhoneAllowed(phone, store)) {
      res.status(403).json({
        error: 'Admin mobile numbers must sign in using "Sign in with Google".',
      });
      return;
    }

    const matchedDealer = findDealerByPhone(store, phone);
    const linkedEmail = matchedDealer ? resolveDealerPrimaryEmail(matchedDealer) : null;
    if (!matchedDealer || !linkedEmail) {
      res.json({
        ok: true,
        status: 'needs_email',
        phone,
      });
      return;
    }

    const result = await createAndSendEmailOtp('dealer', linkedEmail, {
      phone,
      dealerUid: matchedDealer.uid,
    });
    if (!result.ok) {
      res.status(429).json({ error: result.error });
      return;
    }

    res.json({
      ok: true,
      status: 'otp_sent',
      challengeId: result.challengeId,
      maskedEmail: maskEmailAddress(linkedEmail),
      lookupType: 'phone',
      phone,
      deliveryMode: result.deliveryMode,
      ...(result.previewOtp ? { previewOtp: result.previewOtp } : {}),
    });
  });

  // 2. Customer Email OTP Verify (authenticates firm, auto-links newly verified phone if unconflicted, or issues onboardingToken)
  app.post('/api/auth/dealer/verify-otp', (req: Request, res: Response) => {
    const challengeId = cleanStr(req.body?.challengeId, 80);
    const otp = cleanStr(req.body?.otp, 12);
    if (!challengeId) {
      res.status(400).json({ error: 'OTP verification session is missing. Please request a new OTP.' });
      return;
    }

    const check = verifyOtpChallengeByKey('dealer', challengeId, otp);
    if (!check.valid) {
      res.status(401).json({ error: check.error });
      return;
    }

    const verifiedEmail = check.challenge.email;
    const verifiedPhone = check.challenge.phone || '';
    const store = loadStore();

    let existingDealer =
      (check.challenge.dealerUid
        ? store.dealers.find((d) => d.uid === check.challenge.dealerUid)
        : undefined) || findDealerByEmail(store, verifiedEmail);

    if (existingDealer) {
      let updatedDealer = false;
      const now = new Date().toISOString();

      // Ensure verified email is saved in authorizedEmails
      const emails = Array.isArray(existingDealer.authorizedEmails) ? existingDealer.authorizedEmails : [];
      if (!emails.some((entry) => normalizeEmail(entry.email) === verifiedEmail)) {
        existingDealer.authorizedEmails = [
          ...emails,
          {
            email: verifiedEmail,
            name: existingDealer.contactName || existingDealer.companyName,
            role: emails.length === 0 ? 'primary' : 'team',
            addedAt: now,
          },
        ];
        if (!existingDealer.email || existingDealer.email.endsWith('.example')) {
          existingDealer.email = verifiedEmail;
        }
        updatedDealer = true;
      }

      // If user also supplied an unlinked phone during this verified email session, attach it safely
      if (verifiedPhone) {
        const phoneConflict = findDealerByPhone(store, verifiedPhone);
        if (!phoneConflict) {
          const phones = Array.isArray(existingDealer.authorizedPhones) ? existingDealer.authorizedPhones : [];
          if (!phones.some((entry) => entry.phone === verifiedPhone)) {
            existingDealer.authorizedPhones = [
              ...phones,
              {
                phone: verifiedPhone,
                name: existingDealer.contactName || existingDealer.companyName,
                role: phones.length === 0 ? 'primary' : 'team',
                addedAt: now,
              },
            ];
            if (!existingDealer.phone) existingDealer.phone = verifiedPhone;
            updatedDealer = true;
          }
        }
      }

      if (updatedDealer) {
        existingDealer.updatedAt = now;
        saveStore(store);
      }

      const activePhone = verifiedPhone || existingDealer.phone || undefined;

      if (existingDealer.accountStatus === 'suspended') {
        res.status(403).json({
          error: 'Your account has been declined or suspended by SSG Admin. Please contact support.',
        });
        return;
      }

      if (existingDealer.accountStatus !== 'approved') {
        const pendingStatusToken = signSessionToken(
          {
            role: 'pending_dealer',
            uid: existingDealer.uid,
            dealerCode: existingDealer.dealerCode,
            email: verifiedEmail,
            ...(activePhone ? { phone: activePhone } : {}),
          },
          1000 * 60 * 60 * 24 * 30
        );
        res.json({
          status: 'pending_approval',
          pendingStatusToken,
          dealerCode: existingDealer.dealerCode,
          companyName: existingDealer.companyName,
          email: verifiedEmail,
          ...(activePhone ? { phone: activePhone } : {}),
          gstNo: existingDealer.tradeLicenseId,
          address: existingDealer.shippingAddress,
          adminEmail: BOOTSTRAPPED_ADMIN_EMAIL,
        });
        return;
      }

      const token = signSessionToken({
        role: 'dealer',
        uid: existingDealer.uid,
        dealerCode: existingDealer.dealerCode,
        email: verifiedEmail,
        ...(activePhone ? { phone: activePhone } : {}),
      });
      setSessionCookie(req, res, token);
      res.json({
        status: 'authenticated',
        token,
        sessionEnvelope: signDealerEnvelope(existingDealer),
        role: 'dealer',
        email: verifiedEmail,
        ...(activePhone ? { phone: activePhone } : {}),
        dealer: sanitizeDealer(existingDealer),
      });
      return;
    }

    const onboardingToken = signSessionToken(
      {
        role: 'pending_dealer',
        uid: `pending-email-${verifiedEmail}`,
        email: verifiedEmail,
        ...(verifiedPhone ? { phone: verifiedPhone } : {}),
      },
      1000 * 60 * 15
    );

    res.json({
      status: 'needs_firm_binding',
      onboardingToken,
      email: verifiedEmail,
      ...(verifiedPhone ? { phone: verifiedPhone } : {}),
    });
  });

  // Backwards-compatible Email OTP aliases delegating to Email-only flow
  app.post('/api/auth/dealer/send-email-otp', async (req: Request, res: Response) => {
    const email = normalizeEmail(req.body?.email);
    if (!email) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const phone = req.body?.phone ? normalizePhone(req.body.phone) || undefined : undefined;
    const result = await createAndSendEmailOtp('dealer', email, {
      phone,
      fixedKey: `email:dealer:${email}`,
    });
    if (!result.ok) {
      res.status(429).json({ error: result.error });
      return;
    }
    res.json({
      ok: true,
      email,
      challengeId: result.challengeId,
      maskedEmail: maskEmailAddress(email),
      deliveryMode: result.deliveryMode,
      ...(result.previewOtp ? { previewOtp: result.previewOtp } : {}),
    });
  });

  app.post('/api/auth/dealer/verify-email-otp', (req: Request, res: Response) => {
    const email = normalizeEmail(req.body?.email);
    const otp = cleanStr(req.body?.otp, 12);
    if (!email) {
      res.status(400).json({ error: 'Valid email address is required.' });
      return;
    }
    const check = verifyOtpChallengeByKey('dealer', `email:dealer:${email}`, otp);
    if (!check.valid) {
      res.status(401).json({ error: check.error });
      return;
    }

    const store = loadStore();
    const existingDealer = findDealerByEmail(store, email);

    if (existingDealer) {
      if (existingDealer.accountStatus === 'suspended') {
        res.status(403).json({
          error: 'Your account has been declined or suspended by SSG Admin. Please contact support.',
        });
        return;
      }
      if (existingDealer.accountStatus !== 'approved') {
        const pendingStatusToken = signSessionToken(
          {
            role: 'pending_dealer',
            uid: existingDealer.uid,
            dealerCode: existingDealer.dealerCode,
            email,
            ...(existingDealer.phone ? { phone: existingDealer.phone } : {}),
          },
          1000 * 60 * 60 * 24 * 30
        );
        res.json({
          status: 'pending_approval',
          pendingStatusToken,
          dealerCode: existingDealer.dealerCode,
          companyName: existingDealer.companyName,
          email,
          ...(existingDealer.phone ? { phone: existingDealer.phone } : {}),
          gstNo: existingDealer.tradeLicenseId,
          address: existingDealer.shippingAddress,
          adminEmail: BOOTSTRAPPED_ADMIN_EMAIL,
        });
        return;
      }
      const token = signSessionToken({
        role: 'dealer',
        uid: existingDealer.uid,
        dealerCode: existingDealer.dealerCode,
        email,
      });
      setSessionCookie(req, res, token);
      res.json({
        status: 'authenticated',
        token,
        sessionEnvelope: signDealerEnvelope(existingDealer),
        role: 'dealer',
        email,
        dealer: sanitizeDealer(existingDealer),
      });
      return;
    }

    const onboardingToken = signSessionToken(
      {
        role: 'pending_dealer',
        uid: `pending-email-${email}`,
        email,
        phone: '',
      },
      1000 * 60 * 30
    );

    res.json({
      status: 'needs_firm_binding',
      onboardingToken,
      email,
    });
  });

  function parseAmdSeriesCode(rawCode: string): string | null {
    const match = rawCode.trim().toUpperCase().match(/^AMD[-_ ]?0*(\d+)$/);
    if (!match) return null;
    const serial = parseInt(match[1], 10);
    if (!Number.isFinite(serial) || serial < 1 || serial > 1000) return null;
    return `AMD${serial}`;
  }

  // 3. Complete First-Time Sign Up with Unique Code + Firm Name + GST + Address (Mandatory Admin Approval)
  app.post('/api/auth/dealer/complete-firm-login', async (req: Request, res: Response) => {
    const challengeId = cleanStr(req.body?.challengeId, 80);
    const challenge = challengeId ? otpChallenges.get(challengeId) : null;
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const pendingSession = bearer ? verifySessionToken(bearer) : null;

    let fbUid: string | null = null;
    let fbEmail: string | null = null;
    if (bearer && !pendingSession && firebaseProjectId) {
      try {
        const decoded = await verifyFirebaseIdToken(bearer, firebaseProjectId);
        fbUid = decoded.uid;
        fbEmail = normalizeEmail(decoded.email);
      } catch {
        // Not a Firebase ID token
      }
    }

    if (!challenge && !pendingSession && !fbUid) {
      res.status(401).json({ error: 'Verification session expired. Please verify your Mobile or Email again.' });
      return;
    }

    const verifiedPhone =
      challenge?.phone ||
      normalizePhone(pendingSession?.phone) ||
      normalizePhone(req.body?.phone) ||
      '';
    const verifiedEmail =
      (challenge?.email && !challenge.email.endsWith('.internal') ? challenge.email : null) ||
      normalizeEmail(fbEmail) ||
      normalizeEmail(pendingSession?.email) ||
      normalizeEmail(req.body?.email) ||
      '';

      const rawDealerCode = cleanStr(req.body?.dealerCode, 40)
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '');
      const firmName = cleanStr(req.body?.firmName, 120);
      const contactName = cleanStr(req.body?.contactName, 100) || firmName;
      const gstNo = cleanStr(req.body?.gstNo, 40).toUpperCase();
      const address = cleanStr(req.body?.address, 300);

      if (rawDealerCode.length < 3 || firmName.length < 2) {
        res.status(400).json({ error: 'Unique Code (min 3 characters) and Firm Name are required.' });
        return;
      }
      if (!verifiedPhone) {
        res.status(400).json({ error: 'A valid 10-digit mobile number is required.' });
        return;
      }

      const amdCanonical = parseAmdSeriesCode(rawDealerCode);
      const effectiveCode = amdCanonical || rawDealerCode;

      const store = loadStore();
      let dealer =
        store.dealers.find(
          (d) =>
            d.dealerCode.toUpperCase() === effectiveCode ||
            d.dealerCode.toUpperCase() === rawDealerCode
        ) ||
        (verifiedPhone ? findDealerByPhone(store, verifiedPhone) : undefined) ||
        (verifiedEmail ? findDealerByEmail(store, verifiedEmail) : undefined);

      // If caller matches an existing firm via verified phone or verified email, log them straight back in!
      if (dealer) {
        const matchedByPhone = Boolean(
          verifiedPhone &&
            ((dealer.authorizedPhones || []).some((entry) => entry.phone === verifiedPhone) ||
              normalizePhone(dealer.phone) === verifiedPhone)
        );
        const matchedByEmail = Boolean(
          verifiedEmail &&
            ((dealer.authorizedEmails || []).some((entry) => normalizeEmail(entry.email) === verifiedEmail) ||
              normalizeEmail(dealer.email) === verifiedEmail)
        );
        if (matchedByPhone || matchedByEmail) {
          const nowIso = new Date().toISOString();
          let changed = false;
          if (verifiedEmail && !(dealer.authorizedEmails || []).some((e) => normalizeEmail(e.email) === verifiedEmail)) {
            dealer.authorizedEmails = [
              ...(dealer.authorizedEmails || []),
              { email: verifiedEmail, name: contactName || dealer.contactName, role: 'team', addedAt: nowIso },
            ];
            if (!dealer.email) dealer.email = verifiedEmail;
            changed = true;
          }
          if (verifiedPhone && !(dealer.authorizedPhones || []).some((p) => p.phone === verifiedPhone)) {
            dealer.authorizedPhones = [
              ...(dealer.authorizedPhones || []),
              { phone: verifiedPhone, name: contactName || dealer.contactName, role: 'team', addedAt: nowIso },
            ];
            if (!dealer.phone) dealer.phone = verifiedPhone;
            changed = true;
          }
          if (fbUid && dealer.uid.startsWith('dealer-')) {
            dealer.uid = fbUid;
            changed = true;
          }
          if (changed) {
            dealer.updatedAt = nowIso;
            saveStore(store);
          }
          if (dealer.accountStatus === 'suspended') {
            res.status(403).json({
              error: 'Your account has been declined or suspended by SSG Admin. Please contact support.',
            });
            return;
          }
          if (dealer.accountStatus === 'approved') {
            const token = signSessionToken({
              role: 'dealer',
              uid: dealer.uid,
              dealerCode: dealer.dealerCode,
              email: verifiedEmail || dealer.email,
              ...(verifiedPhone || dealer.phone ? { phone: verifiedPhone || dealer.phone } : {}),
            });
            setSessionCookie(req, res, token);
            res.json({
              status: 'approved',
              token,
              sessionEnvelope: signDealerEnvelope(dealer),
              role: 'dealer',
              dealer: sanitizeDealer(dealer),
            });
            return;
          }
          const pendingStatusToken = signSessionToken(
            {
              role: 'pending_dealer',
              uid: dealer.uid,
              dealerCode: dealer.dealerCode,
              email: verifiedEmail || dealer.email,
              ...(verifiedPhone || dealer.phone ? { phone: verifiedPhone || dealer.phone } : {}),
            },
            1000 * 60 * 60 * 24 * 30
          );
          res.json({
            status: 'pending_approval',
            pendingStatusToken,
            dealerCode: dealer.dealerCode,
            companyName: dealer.companyName,
            email: verifiedEmail || dealer.email,
            phone: verifiedPhone || dealer.phone,
            gstNo: dealer.tradeLicenseId,
            address: dealer.shippingAddress,
            dealer: sanitizeDealer(dealer),
            adminEmail: BOOTSTRAPPED_ADMIN_EMAIL,
          });
          return;
        }
      }

      if (verifiedEmail) {
        const emailConflict = store.dealers.find(
          (d) =>
            d.uid !== dealer?.uid &&
            (d.authorizedEmails || []).some((entry) => normalizeEmail(entry.email) === verifiedEmail)
        );
        if (emailConflict) {
          res.status(409).json({
            error: 'This email address is already registered with another firm.',
          });
          return;
        }
      }

      if (verifiedPhone) {
        const phoneConflict = store.dealers.find(
          (d) =>
            d.uid !== dealer?.uid &&
            (d.authorizedPhones || []).some((entry) => entry.phone === verifiedPhone)
        );
        if (phoneConflict) {
          res.status(409).json({
            error: 'This mobile number is already registered with another firm.',
          });
          return;
        }
      }

      const now = new Date().toISOString();
      let requiresAdminApproval = false;

      if (!dealer) {
        const { salt, hash } = hashPassword(crypto.randomBytes(16).toString('hex'));
        dealer = {
          uid: fbUid || `dealer-${effectiveCode}`,
          dealerCode: effectiveCode,
          passwordSalt: salt,
          passwordHash: hash,
          companyName: firmName,
          contactName,
          email: verifiedEmail,
          phone: verifiedPhone,
          authorizedPhones: verifiedPhone
            ? [
                {
                  phone: verifiedPhone,
                  name: contactName,
                  role: 'primary',
                  addedAt: now,
                },
              ]
            : [],
          authorizedEmails: verifiedEmail
            ? [
                {
                  email: verifiedEmail,
                  name: contactName,
                  role: 'primary',
                  addedAt: now,
                },
              ]
            : [],
          tradeLicenseId: gstNo,
          shippingAddress: address,
          accountStatus: 'review',
          approvalRequestId: crypto.randomBytes(16).toString('hex'),
          paymentTerms: 'Prepaid',
          creditLimit: 0,
          committedBalance: 0,
          tier: 'Trade Standard',
          discountPercent: getDefaultDiscountForDealerCode(effectiveCode),
          createdAt: now,
          updatedAt: now,
        };
        store.dealers.unshift(dealer);
        requiresAdminApproval = true;
        upsertServerCustomerLead(store, {
          uid: fbUid || undefined,
          email: verifiedEmail,
          phone: verifiedPhone,
          contactName,
          companyName: firmName,
          dealerCode: effectiveCode,
          source: 'firm_setup',
          status: 'registered',
        });
        saveStore(store);
      } else {
        if (dealer.accountStatus === 'suspended') {
          res.status(403).json({
            error: 'Your account has been declined or suspended by SSG Admin. Please contact support.',
          });
          return;
        }
        const phones = Array.isArray(dealer.authorizedPhones) ? dealer.authorizedPhones : [];
        const emails = Array.isArray(dealer.authorizedEmails) ? dealer.authorizedEmails : [];
        const primaryEmail = resolveDealerPrimaryEmail(dealer);
        const primaryPhone = normalizePhone(dealer.phone);
        const emailListed = Boolean(
          verifiedEmail && emails.some((e) => normalizeEmail(e.email) === verifiedEmail)
        );
        const phoneListed = Boolean(
          verifiedPhone && phones.some((p) => p.phone === verifiedPhone)
        );
        const preAssignedEmailMatch = Boolean(verifiedEmail && primaryEmail === verifiedEmail);
        const preAssignedPhoneMatch = Boolean(verifiedPhone && primaryPhone === verifiedPhone);
        const isUnclaimed =
          !primaryEmail &&
          !primaryPhone &&
          emails.length === 0 &&
          phones.length === 0;

        if (
          !isUnclaimed &&
          !emailListed &&
          !phoneListed &&
          !preAssignedEmailMatch &&
          !preAssignedPhoneMatch
        ) {
          res.status(403).json({
            error:
              'This Unique Code is already registered with another firm. Please choose a different code or ask SSG Admin to authorize your email/mobile.',
          });
          return;
        }

        if (verifiedEmail && !emailListed) {
          dealer.authorizedEmails = [
            ...emails,
            { email: verifiedEmail, name: contactName, role: emails.length === 0 ? 'primary' : 'team', addedAt: now },
          ];
          if (!dealer.email || dealer.email.endsWith('.example')) {
            dealer.email = verifiedEmail;
          }
        }
        if (verifiedPhone && !phoneListed) {
          dealer.authorizedPhones = [
            ...phones,
            { phone: verifiedPhone, name: contactName, role: phones.length === 0 ? 'primary' : 'team', addedAt: now },
          ];
          if (!dealer.phone) dealer.phone = verifiedPhone;
        }
        if (isUnclaimed || dealer.accountStatus === 'review') {
          dealer.companyName = firmName;
          dealer.contactName = contactName;
          if (gstNo) dealer.tradeLicenseId = gstNo;
          if (address) dealer.shippingAddress = address;
          dealer.accountStatus = 'review';
          if (!dealer.approvalRequestId) {
            dealer.approvalRequestId = crypto.randomBytes(16).toString('hex');
          }
          requiresAdminApproval = true;
        }
        dealer.updatedAt = now;
        saveStore(store);
      }

      const activePhone = verifiedPhone || dealer.phone || undefined;
      const activeEmail = verifiedEmail || resolveDealerPrimaryEmail(dealer) || undefined;

      if (dealer.accountStatus === 'suspended') {
        res.status(403).json({
          error: 'Your account has been declined or suspended by SSG Admin. Please contact support.',
        });
        return;
      }

      if (requiresAdminApproval || dealer.accountStatus !== 'approved') {
        const deliveryMode = await sendAdminSignupApprovalEmail(dealer, getPublicBaseUrl(req));
        const pendingStatusToken = signSessionToken(
          {
            role: 'pending_dealer',
            uid: dealer.uid,
            dealerCode: dealer.dealerCode,
            ...(activePhone ? { phone: activePhone } : {}),
            ...(activeEmail ? { email: activeEmail } : {}),
          },
          1000 * 60 * 60 * 24 * 30
        );
        res.json({
          status: 'pending_approval',
          pendingStatusToken,
          dealer: sanitizeDealer(dealer),
          dealerCode: dealer.dealerCode,
          companyName: dealer.companyName,
          ...(activePhone ? { phone: activePhone } : {}),
          ...(activeEmail ? { email: activeEmail } : {}),
          gstNo: dealer.tradeLicenseId,
          address: dealer.shippingAddress,
          adminEmail: BOOTSTRAPPED_ADMIN_EMAIL,
          emailDeliveryMode: deliveryMode,
        });
        return;
      }

      const token = signSessionToken({
        role: 'dealer',
        uid: dealer.uid,
        dealerCode: dealer.dealerCode,
        ...(activePhone ? { phone: activePhone } : {}),
        ...(activeEmail ? { email: activeEmail } : {}),
      });
      setSessionCookie(req, res, token);

      res.json({
        status: 'authenticated',
        token,
        sessionEnvelope: signDealerEnvelope(dealer),
        role: 'dealer',
        ...(activePhone ? { phone: activePhone } : {}),
        ...(activeEmail ? { email: activeEmail } : {}),
        dealer: sanitizeDealer(dealer),
      });
    }
  );

  // 3B. Safe Approval Status Poll for Customer Waiting Screen (Auto-logs customer in as soon as approved)
  app.get('/api/auth/dealer/approval-status', async (req: Request, res: Response) => {
    const rawToken =
      cleanStr(req.query?.token, 4096) ||
      ((req.headers.authorization || '').startsWith('Bearer ')
        ? (req.headers.authorization || '').slice(7).trim()
        : '');
    if (!rawToken) {
      res.status(401).json({ error: 'Approval status token is required.' });
      return;
    }

    let lookupUid = '';
    let lookupCode = '';
    let lookupEmail = '';
    let lookupPhone = '';

    const payload = verifySessionToken(rawToken);
    if (payload && payload.role === 'pending_dealer') {
      lookupUid = payload.uid;
      lookupCode = payload.dealerCode || '';
      lookupEmail = payload.email || '';
      lookupPhone = payload.phone || '';
    } else if (firebaseProjectId && rawToken.split('.').length === 3) {
      try {
        const decoded = await verifyFirebaseIdToken(rawToken, firebaseProjectId);
        lookupUid = decoded.uid;
        lookupEmail = normalizeEmail(decoded.email) || '';
      } catch {
        res.status(401).json({ error: 'Invalid or expired approval status token.' });
        return;
      }
    } else {
      res.status(401).json({ error: 'Invalid or expired approval status token.' });
      return;
    }

    const store = loadStore();
    const qPhone = normalizePhone(req.query?.phone);
    const qEmail = normalizeEmail(req.query?.email);
    const qCode = cleanStr(req.query?.dealerCode, 40).toUpperCase();

    const candidates = store.dealers.filter((d) => {
      if (lookupUid && d.uid === lookupUid) return true;
      if (lookupCode && d.dealerCode.toUpperCase() === lookupCode.toUpperCase()) return true;
      if (qCode && d.dealerCode.toUpperCase() === qCode) return true;
      if (lookupEmail && !lookupEmail.endsWith('.internal')) {
        const em = normalizeEmail(lookupEmail);
        if (
          em &&
          ((d.authorizedEmails || []).some((e) => normalizeEmail(e.email) === em) ||
            normalizeEmail(d.email) === em)
        ) {
          return true;
        }
      }
      if (qEmail && !qEmail.endsWith('.internal')) {
        if (
          ((d.authorizedEmails || []).some((e) => normalizeEmail(e.email) === qEmail) ||
            normalizeEmail(d.email) === qEmail)
        ) {
          return true;
        }
      }
      if (lookupPhone) {
        const ph = normalizePhone(lookupPhone);
        if (
          ph &&
          ((d.authorizedPhones || []).some((p) => p.phone === ph) ||
            normalizePhone(d.phone) === ph)
        ) {
          return true;
        }
      }
      if (qPhone) {
        if (
          ((d.authorizedPhones || []).some((p) => p.phone === qPhone) ||
            normalizePhone(d.phone) === qPhone)
        ) {
          return true;
        }
      }
      return false;
    });

    const dealer =
      candidates.find((d) => d.accountStatus === 'approved') ||
      candidates[0];

    if (!dealer) {
      res.status(404).json({ error: 'Signup request not found.' });
      return;
    }

    if (dealer.accountStatus === 'approved') {
      const resolvedEmail = lookupEmail || resolveDealerPrimaryEmail(dealer) || dealer.email;
      const resolvedPhone = lookupPhone || dealer.phone || undefined;
      const authToken = signSessionToken({
        role: 'dealer',
        uid: dealer.uid,
        dealerCode: dealer.dealerCode,
        ...(resolvedEmail ? { email: resolvedEmail } : {}),
        ...(resolvedPhone ? { phone: resolvedPhone } : {}),
      });
      setSessionCookie(req, res, authToken);
      res.json({
        status: 'approved',
        dealerCode: dealer.dealerCode,
        companyName: dealer.companyName,
        email: resolvedEmail,
        phone: resolvedPhone,
        token: authToken,
        sessionEnvelope: signDealerEnvelope(dealer),
        role: 'dealer',
        dealer: sanitizeDealer(dealer),
      });
      return;
    }

    res.json({
      status: dealer.accountStatus,
      dealerCode: dealer.dealerCode,
      companyName: dealer.companyName,
      email: dealer.email,
      phone: dealer.phone,
    });
  });

  // 3C. Email Approval Review Webpage for Main Admin (ssgblindkraft@gmail.com)
  function renderDealerReviewFormHtml(
    dealer: StoredDealer,
    rawToken: string,
    suggestedAction: 'approve' | 'reject'
  ): string {
    const currentDiscount =
      typeof dealer.discountPercent === 'number' && Number.isFinite(dealer.discountPercent)
        ? dealer.discountPercent
        : getDefaultDiscountForDealerCode(dealer.dealerCode);

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Review Customer Signup — SSG Window Blinds</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; background: #F1F5F9; color: #0F172A; padding: 28px 14px; }
    .card { max-width: 560px; margin: 0 auto; background: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 14px; overflow: hidden; box-shadow: 0 12px 30px rgba(15, 23, 42, 0.08); }
    .hdr { background: #11161D; color: #FFFFFF; padding: 18px 24px; }
    .hdr h1 { margin: 0; font-size: 18px; font-weight: 700; }
    .hdr p { margin: 4px 0 0; font-size: 12px; color: #94A3B8; }
    .body { padding: 22px 24px; }
    .grid { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 13px; }
    .grid td { padding: 8px 10px; border: 1px solid #E2E8F0; vertical-align: top; }
    .grid td.k { width: 34%; background: #F8FAFC; font-weight: 700; color: #475569; }
    .code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 700; color: #1D4ED8; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .field { margin-bottom: 14px; }
    .field label { display: block; font-size: 12px; font-weight: 700; color: #11161D; margin-bottom: 5px; }
    .field input { width: 100%; padding: 9px 12px; font-size: 14px; border: 1px solid #CBD5E1; border-radius: 8px; }
    .field input:focus { outline: none; border-color: #1D4ED8; box-shadow: 0 0 0 3px rgba(29, 78, 216, 0.12); }
    .presets { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
    .preset-btn { padding: 5px 11px; font-size: 12px; font-family: monospace; font-weight: 700; border: 1px solid #CBD5E1; background: #F8FAFC; color: #0F172A; border-radius: 6px; cursor: pointer; }
    .preset-btn:hover { border-color: #1D4ED8; background: #EFF6FF; color: #1D4ED8; }
    .actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 20px; padding-top: 16px; border-top: 1px solid #E2E8F0; }
    .btn { flex: 1; min-width: 170px; padding: 12px 18px; font-size: 14px; font-weight: 700; border: 0; border-radius: 9px; cursor: pointer; }
    .btn-approve { background: #15803D; color: #FFFFFF; }
    .btn-approve:hover { background: #166534; }
    .btn-reject { background: #FEF2F2; color: #B91C1C; border: 1px solid #FECACA; }
    .btn-reject:hover { background: #FEE2E2; }
    .warn { background: #FEF2F2; border: 1px solid #FECACA; color: #991B1B; padding: 10px 12px; border-radius: 8px; font-size: 12px; margin-bottom: 14px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="hdr">
      <h1>SSG Window Blinds · Customer Signup Review</h1>
      <p>Verify submitted customer details, set Wholesale RRP Discount %, and approve login access.</p>
    </div>
    <div class="body">
      ${
        suggestedAction === 'reject'
          ? '<div class="warn"><strong>Confirm Decline:</strong> Verify details below and click <em>Decline Account</em> if you want to block this signup request.</div>'
          : ''
      }
      <table class="grid">
        <tr><td class="k">Unique / AMD Code</td><td class="code">${escapeHtmlServer(dealer.dealerCode)}</td></tr>
        <tr><td class="k">Firm Name</td><td><strong>${escapeHtmlServer(dealer.companyName)}</strong></td></tr>
        <tr><td class="k">Email ID</td><td>${escapeHtmlServer(dealer.email || '—')}</td></tr>
        <tr><td class="k">Mobile No.</td><td class="mono">${escapeHtmlServer(dealer.phone ? `+91 ${dealer.phone}` : '—')}</td></tr>
        <tr><td class="k">GST Details</td><td class="mono"><strong>${escapeHtmlServer(dealer.tradeLicenseId || '—')}</strong></td></tr>
        <tr><td class="k">Full Address</td><td>${escapeHtmlServer(dealer.shippingAddress || '—')}</td></tr>
      </table>

      <form method="POST" action="/api/auth/admin/review-dealer">
        <input type="hidden" name="token" value="${escapeHtmlServer(rawToken)}" />
        <div class="field">
          <label for="dealerCode">AMD / Unique Code</label>
          <input id="dealerCode" name="dealerCode" type="text" required minlength="3" maxlength="40" value="${escapeHtmlServer(dealer.dealerCode)}" style="font-family:monospace;text-transform:uppercase;font-weight:700;" />
        </div>
        <div class="field">
          <label for="companyName">Firm Name</label>
          <input id="companyName" name="companyName" type="text" required minlength="2" maxlength="120" value="${escapeHtmlServer(dealer.companyName)}" />
        </div>
        <div class="field">
          <label for="discountPercent">Wholesale RRP Discount % (0% – 90%) *</label>
          <input id="discountPercent" name="discountPercent" type="number" min="0" max="90" step="0.5" required value="${escapeHtmlServer(currentDiscount)}" style="font-family:monospace;font-weight:700;font-size:16px;" />
          <div class="presets">
            <button type="button" class="preset-btn" onclick="document.getElementById('discountPercent').value='50'">50%</button>
            <button type="button" class="preset-btn" onclick="document.getElementById('discountPercent').value='45'">45%</button>
            <button type="button" class="preset-btn" onclick="document.getElementById('discountPercent').value='40'">40%</button>
            <button type="button" class="preset-btn" onclick="document.getElementById('discountPercent').value='35'">35%</button>
            <button type="button" class="preset-btn" onclick="document.getElementById('discountPercent').value='0'">0%</button>
          </div>
        </div>
        <div class="field">
          <label for="gstSlab">Customer GST Slab</label>
          <select id="gstSlab" name="gstSlab" style="width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font-size:14px;background:#fff;">
            <option value="18" ${dealer.gstSlab === '18' ? 'selected' : ''}>18% GST (All blinds &amp; motors at 18%)</option>
            <option value="9" ${dealer.gstSlab === '9' ? 'selected' : ''}>9% GST (Cash / Special 9% Slab)</option>
            <option value="5" ${dealer.gstSlab === '5' ? 'selected' : ''}>5% GST (Blinds at 5%, Motors at 18%)</option>
            <option value="auto" ${(!dealer.gstSlab || dealer.gstSlab === 'auto') ? 'selected' : ''}>Auto / Threshold (Standard SSG Rule)</option>
          </select>
        </div>
        <div class="actions">
          <button type="submit" name="action" value="approve" class="btn btn-approve">Approve &amp; Activate Account</button>
          <button type="submit" name="action" value="reject" class="btn btn-reject">Decline Account</button>
        </div>
      </form>
    </div>
  </div>
</body>
</html>`;
  }

  function renderDealerReviewResultHtml(params: {
    dealer: StoredDealer;
    action: 'approve' | 'reject';
    portalUrl: string;
  }): string {
    const heading =
      params.action === 'approve'
        ? 'Customer Account Approved'
        : 'Customer Account Declined / Suspended';
    const color = params.action === 'approve' ? '#15803D' : '#B91C1C';
    const activeDiscount =
      typeof params.dealer.discountPercent === 'number'
        ? params.dealer.discountPercent
        : getDefaultDiscountForDealerCode(params.dealer.dealerCode);

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtmlServer(heading)} — SSG Window Blinds</title>
</head>
<body style="font-family:Arial,sans-serif;background:#F6F7F8;padding:36px 14px;margin:0;">
  <div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #cbd5e1;border-radius:12px;padding:28px;text-align:center;">
    <h1 style="margin:0 0 10px;color:${color};font-size:22px;">${escapeHtmlServer(heading)}</h1>
    <p style="color:#11161D;font-size:15px;margin:0 0 6px;"><strong>${escapeHtmlServer(
      params.dealer.companyName
    )}</strong> (${escapeHtmlServer(params.dealer.dealerCode)})</p>
    <p style="color:#525C68;font-size:13px;margin:0 0 12px;">GST: ${escapeHtmlServer(
      params.dealer.tradeLicenseId
    )} · ${escapeHtmlServer(params.dealer.email || params.dealer.phone)}</p>
    ${
      params.action === 'approve'
        ? `<p style="display:inline-block;padding:6px 12px;background:#F0FDF4;border:1px solid #BBF7D0;color:#15803D;border-radius:8px;font-family:monospace;font-weight:700;font-size:13px;margin:0 0 18px;">Assigned Discount: ${escapeHtmlServer(
            activeDiscount
          )}% off RRP</p>`
        : ''
    }
    <p style="color:#334155;font-size:13px;margin:0 0 22px;">${
      params.action === 'approve'
        ? 'The customer has been activated and notified. On their waiting screen (or next refresh), they will be logged in automatically.'
        : 'This signup request has been declined/suspended and login remains blocked.'
    }</p>
    <a href="${escapeHtmlServer(
      params.portalUrl
    )}" style="display:inline-block;padding:10px 20px;background:#11161D;color:#fff;text-decoration:none;border-radius:8px;font-size:13px;font-weight:700;">Open SSG Portal</a>
  </div>
</body>
</html>`;
  }

  app.get('/api/auth/admin/review-dealer', (req: Request, res: Response) => {
    const rawToken = cleanStr(req.query?.token, 2048);
    const suggestedAction = req.query?.action === 'reject' ? 'reject' : 'approve';
    const verified = verifyDealerApprovalToken(rawToken);
    if (!verified) {
      res.status(400).send(
        `<!doctype html><html><body style="font-family:Arial,sans-serif;padding:40px;text-align:center;"><h2>Invalid or Expired Approval Link</h2><p>Please sign in to the SSG Window Blinds Admin Panel to review pending customer accounts.</p></body></html>`
      );
      return;
    }

    const store = loadStore();
    const dealer = store.dealers.find((d) => d.uid === verified.uid);
    if (!dealer) {
      res.status(404).send(
        `<!doctype html><html><body style="font-family:Arial,sans-serif;padding:40px;text-align:center;"><h2>Customer Account Not Found</h2></body></html>`
      );
      return;
    }

    if (dealer.approvalRequestId && dealer.approvalRequestId !== verified.reqId) {
      res.status(400).send(
        `<!doctype html><html><body style="font-family:Arial,sans-serif;padding:40px;text-align:center;"><h2>Link Superseded</h2><p>A newer approval request exists for this customer.</p></body></html>`
      );
      return;
    }

    if (dealer.accountStatus === 'approved' && !dealer.approvalRequestId) {
      res.send(
        renderDealerReviewResultHtml({
          dealer,
          action: 'approve',
          portalUrl: getPublicBaseUrl(req),
        })
      );
      return;
    }

    res.send(renderDealerReviewFormHtml(dealer, rawToken, suggestedAction));
  });

  app.post('/api/auth/admin/review-dealer', async (req: Request, res: Response) => {
    const rawToken = cleanStr(req.body?.token || req.query?.token, 2048);
    const action = req.body?.action === 'reject' ? 'reject' : 'approve';
    const verified = verifyDealerApprovalToken(rawToken);
    if (!verified) {
      res.status(400).send(
        `<!doctype html><html><body style="font-family:Arial,sans-serif;padding:40px;text-align:center;"><h2>Invalid or Expired Approval Link</h2><p>Please sign in to the SSG Window Blinds Admin Panel to review pending customer accounts.</p></body></html>`
      );
      return;
    }

    const store = loadStore();
    const dealer = store.dealers.find((d) => d.uid === verified.uid);
    if (!dealer) {
      res.status(404).send(
        `<!doctype html><html><body style="font-family:Arial,sans-serif;padding:40px;text-align:center;"><h2>Customer Account Not Found</h2></body></html>`
      );
      return;
    }

    if (dealer.approvalRequestId && dealer.approvalRequestId !== verified.reqId) {
      res.status(400).send(
        `<!doctype html><html><body style="font-family:Arial,sans-serif;padding:40px;text-align:center;"><h2>Link Superseded</h2><p>A newer approval request exists for this customer.</p></body></html>`
      );
      return;
    }

    const now = new Date().toISOString();
    const alreadyApproved = dealer.accountStatus === 'approved' && !dealer.approvalRequestId;
    if (!alreadyApproved) {
      if (action === 'approve') {
        const nextCompanyName = cleanStr(req.body?.companyName, 120);
        if (nextCompanyName.length >= 2) {
          dealer.companyName = nextCompanyName;
          dealer.contactName = nextCompanyName;
        }
        const nextCodeRaw = cleanStr(req.body?.dealerCode, 40)
          .toUpperCase()
          .replace(/[^A-Z0-9_-]/g, '');
        if (
          nextCodeRaw.length >= 3 &&
          nextCodeRaw !== dealer.dealerCode &&
          !store.dealers.some(
            (d) => d.uid !== dealer.uid && d.dealerCode.toUpperCase() === nextCodeRaw
          )
        ) {
          dealer.dealerCode = nextCodeRaw;
        }
        const rawDiscount = req.body?.discountPercent;
        const parsedDiscount = Number(rawDiscount);
        if (
          rawDiscount !== undefined &&
          rawDiscount !== '' &&
          Number.isFinite(parsedDiscount) &&
          parsedDiscount >= 0 &&
          parsedDiscount <= 90
        ) {
          dealer.discountPercent = Number(parsedDiscount.toFixed(2));
        }

        const rawSlab = req.body?.gstSlab;
        if (rawSlab === '5' || rawSlab === '9' || rawSlab === '18' || rawSlab === 'auto') {
          dealer.gstSlab = rawSlab;
        }
      }

      dealer.accountStatus = action === 'approve' ? 'approved' : 'suspended';
      dealer.approvalRequestId = undefined;
      dealer.approvedAt = now;
      dealer.approvedBy = BOOTSTRAPPED_ADMIN_EMAIL;
      dealer.updatedAt = now;

      if (action === 'approve') {
        store.notifications.unshift({
          id: generateId('NTF'),
          dealerId: dealer.uid,
          orderId: dealer.uid,
          orderNumber: dealer.dealerCode,
          status: 'submitted',
          title: 'Account Approved — Ready to Order',
          message: `Your account for ${dealer.companyName} (${dealer.dealerCode}) has been approved by SSG Admin. You can now place orders.`,
          read: false,
          createdAt: now,
        });
      }
      saveStore(store);

      if (action === 'approve') {
        await sendCustomerApprovedEmail(dealer, getPublicBaseUrl(req));
      }
    }

    res.send(
      renderDealerReviewResultHtml({
        dealer,
        action,
        portalUrl: getPublicBaseUrl(req),
      })
    );
  });

  // 4. Admin Phone + Email + Email-Only OTP Send
  app.post('/api/auth/admin/send-email-otp', async (req: Request, res: Response) => {
    const email = normalizeEmail(req.body?.email);
    const phone = normalizePhone(req.body?.phone);
    if (!email || !phone) {
      res.status(400).json({ error: 'Please enter both a valid mobile number and email address.' });
      return;
    }

    const store = loadStore();
    if (!isAdminPhoneAllowed(phone, store)) {
      res.status(403).json({
        error: 'Access Denied: This mobile number is not authorized as an Admin.',
      });
      return;
    }

    const result = await createAndSendEmailOtp('admin', email, {
      fixedKey: `email:admin:${email}`,
    });
    if (!result.ok) {
      res.status(429).json({ error: result.error });
      return;
    }
    res.json({
      ok: true,
      email,
      phone,
      deliveryMode: result.deliveryMode,
      ...(result.previewOtp ? { previewOtp: result.previewOtp } : {}),
    });
  });

  // 5. Admin Phone + Email + OTP Verify
  app.post('/api/auth/admin/verify-email-otp', (req: Request, res: Response) => {
    const email = normalizeEmail(req.body?.email);
    const phone = normalizePhone(req.body?.phone);
    const otp = cleanStr(req.body?.otp, 12);
    if (!email || !phone) {
      res.status(400).json({ error: 'Valid mobile number and email address are required.' });
      return;
    }

    const store = loadStore();
    if (!isAdminPhoneAllowed(phone, store)) {
      res.status(403).json({
        error: 'Access Denied: This mobile number is not authorized as an Admin.',
      });
      return;
    }

    const check = verifyOtpChallengeByKey('admin', `email:admin:${email}`, otp);
    if (!check.valid) {
      res.status(401).json({ error: check.error });
      return;
    }

    const token = signSessionToken({
      role: 'admin',
      uid: `admin-phone-${phone}-email-${email}`,
      email,
      phone,
    });
    setSessionCookie(req, res, token);
    const previewTarget = store.dealers.find((d) => d.accountStatus === 'approved') || store.dealers[0];
    const previewDealer = previewTarget ? sanitizeDealer(previewTarget) : null;

    res.json({
      token,
      role: 'admin',
      email,
      phone,
      dealer: previewDealer,
    });
  });

  // 5b. Unified OTP Send (Auto-detects Admin vs Dealer by Email / Phone)
  app.post('/api/auth/unified-send-otp', async (req: Request, res: Response) => {
    const raw = cleanStr(req.body?.identifier, 150).trim();
    if (!raw) {
      res.status(400).json({ error: 'Please enter your Mobile number or Email address.' });
      return;
    }

    const store = loadStore();
    const isEmail = raw.includes('@');
    const email = isEmail ? normalizeEmail(raw) : null;
    const phone = !isEmail ? normalizePhone(raw) : (normalizePhone(req.body?.phone) || null);

    if (isEmail && !email) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!isEmail && !phone) {
      res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
      return;
    }

    // 1. Check if identifier belongs to an authorized Admin
    const isAdmin =
      (email && isAdminEmailAllowed(email, store)) ||
      (phone && isAdminPhoneAllowed(phone, store));

    if (isAdmin) {
      const targetEmail = email || BOOTSTRAPPED_ADMIN_EMAIL;
      const challengeId = `admin:${email || phone}`;
      const result = await createAndSendEmailOtp('admin', targetEmail, {
        fixedKey: challengeId,
        phone: phone || undefined,
      });
      if (!result.ok) {
        res.status(429).json({ error: result.error });
        return;
      }
      res.json({
        ok: true,
        role: 'admin',
        challengeId,
        target: maskEmailAddress(targetEmail),
        deliveryMode: result.deliveryMode,
        phone: phone || undefined,
        email: targetEmail,
        ...(result.previewOtp ? { previewOtp: result.previewOtp } : {}),
      });
      return;
    }

    // 2. Dealer OTP Challenge
    if (email) {
      const existingDealer = findDealerByEmail(store, email);
      const challengeId = `dealer:email:${email}`;
      const result = await createAndSendEmailOtp('dealer', email, {
        fixedKey: challengeId,
        dealerUid: existingDealer?.uid,
      });
      if (!result.ok) {
        res.status(429).json({ error: result.error });
        return;
      }
      res.json({
        ok: true,
        role: 'dealer',
        challengeId,
        isRegistered: Boolean(existingDealer),
        accountStatus: existingDealer?.accountStatus || null,
        target: maskEmailAddress(email),
        email,
        deliveryMode: result.deliveryMode,
        ...(result.previewOtp ? { previewOtp: result.previewOtp } : {}),
      });
      return;
    }

    if (phone) {
      const existingDealer = findDealerByPhone(store, phone);
      const targetEmail = existingDealer ? resolveDealerPrimaryEmail(existingDealer) : null;
      if (existingDealer && targetEmail) {
        const challengeId = `dealer:phone:${phone}`;
        const result = await createAndSendEmailOtp('dealer', targetEmail, {
          fixedKey: challengeId,
          phone,
          dealerUid: existingDealer.uid,
        });
        if (!result.ok) {
          res.status(429).json({ error: result.error });
          return;
        }
        res.json({
          ok: true,
          role: 'dealer',
          challengeId,
          isRegistered: true,
          accountStatus: existingDealer.accountStatus,
          target: maskEmailAddress(targetEmail),
          phone,
          deliveryMode: result.deliveryMode,
          ...(result.previewOtp ? { previewOtp: result.previewOtp } : {}),
        });
        return;
      }

      // New dealer by phone: direct phone OTP challenge
      const now = Date.now();
      const otp = String(crypto.randomInt(100000, 1000000));
      const challengeId = `dealer:newphone:${phone}`;
      otpChallenges.set(challengeId, {
        scope: 'dealer',
        email: `${phone}@dealer.internal`,
        phone,
        otpHash: hashOtp('dealer', `phone:${phone}`, otp),
        expiresAt: now + OTP_TTL_MS,
        lastSentAt: now,
        attempts: 0,
      });
      res.json({
        ok: true,
        role: 'dealer',
        challengeId,
        isRegistered: false,
        phone,
        target: `+91 ${phone}`,
        deliveryMode: 'preview',
        previewOtp: otp,
      });
      return;
    }

    res.status(400).json({ error: 'Please enter a valid 10-digit mobile number or email address.' });
  });

  // 5c. Unified OTP Verify (Authenticates Admin or Dealer)
  app.post('/api/auth/unified-verify-otp', async (req: Request, res: Response) => {
    const challengeId = cleanStr(req.body?.challengeId, 80);
    const otp = cleanStr(req.body?.otp, 12);
    if (!challengeId || !otp) {
      res.status(400).json({ error: 'Verification session and OTP code are required.' });
      return;
    }

    const challenge = otpChallenges.get(challengeId);
    if (!challenge) {
      res.status(400).json({ error: 'OTP session expired. Please request a new OTP.' });
      return;
    }

    const cleanOtp = otp.replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      res.status(400).json({ error: 'Enter a valid 6-digit OTP code.' });
      return;
    }

    challenge.attempts += 1;
    const isNewPhone = challengeId.startsWith('dealer:newphone:');
    const targetStr = isNewPhone ? `phone:${challenge.phone}` : `email:${challenge.email}`;
    const candidateHash = hashOtp(challenge.scope, targetStr, cleanOtp);
    const a = Buffer.from(candidateHash, 'hex');
    const b = Buffer.from(challenge.otpHash, 'hex');
    const matched = a.length === b.length && crypto.timingSafeEqual(a, b);

    if (!matched) {
      if (challenge.attempts >= MAX_OTP_ATTEMPTS) {
        otpChallenges.delete(challengeId);
        res.status(401).json({ error: 'Too many invalid attempts. Request a new OTP.' });
        return;
      }
      res.status(401).json({ error: 'Invalid OTP code. Please check and try again.' });
      return;
    }

    otpChallenges.delete(challengeId);
    const store = loadStore();

    // 1. Admin Verification
    if (challenge.scope === 'admin') {
      const token = signSessionToken({
        role: 'admin',
        uid: `admin-${challenge.email || challenge.phone}`,
        email: challenge.email,
        phone: challenge.phone,
      });
      setSessionCookie(req, res, token);
      const previewTarget = store.dealers.find((d) => d.accountStatus === 'approved') || store.dealers[0];
      const previewDealer = previewTarget ? sanitizeDealer(previewTarget) : null;
      res.json({
        ok: true,
        role: 'admin',
        token,
        email: challenge.email,
        phone: challenge.phone,
        dealer: previewDealer,
      });
      return;
    }

    // 2. Dealer Verification
    let existingDealer =
      (challenge.dealerUid ? store.dealers.find((d) => d.uid === challenge.dealerUid) : undefined) ||
      (challenge.email && !challenge.email.endsWith('.internal') ? findDealerByEmail(store, challenge.email) : undefined) ||
      (challenge.phone ? findDealerByPhone(store, challenge.phone) : undefined);

    if (existingDealer) {
      if (existingDealer.accountStatus === 'suspended') {
        res.status(403).json({ error: 'This customer account has been suspended by Admin. Please contact support.' });
        return;
      }
      if (existingDealer.accountStatus === 'review') {
        const activePhone = challenge.phone || existingDealer.phone || undefined;
        const activeEmail = challenge.email && !challenge.email.endsWith('.internal') ? challenge.email : resolveDealerPrimaryEmail(existingDealer);
        const pendingStatusToken = signSessionToken(
          {
            role: 'pending_dealer',
            uid: existingDealer.uid,
            dealerCode: existingDealer.dealerCode,
            ...(activePhone ? { phone: activePhone } : {}),
            ...(activeEmail ? { email: activeEmail } : {}),
          },
          1000 * 60 * 60 * 24 * 30
        );
        res.json({
          ok: true,
          role: 'dealer',
          status: 'review',
          pendingStatusToken,
          dealer: sanitizeDealer(existingDealer),
        });
        return;
      }
      // Approved Dealer
      const token = signSessionToken({
        role: 'dealer',
        uid: existingDealer.uid,
        dealerCode: existingDealer.dealerCode,
        email: challenge.email && !challenge.email.endsWith('.internal') ? challenge.email : existingDealer.email,
        phone: challenge.phone || existingDealer.phone,
      });
      setSessionCookie(req, res, token);
      res.json({
        ok: true,
        role: 'dealer',
        status: 'approved',
        token,
        sessionEnvelope: signDealerEnvelope(existingDealer),
        dealer: sanitizeDealer(existingDealer),
      });
      return;
    }

    // New dealer needs firm registration
    const onboardingToken = signSessionToken(
      {
        role: 'pending_dealer',
        uid: `pending-${challenge.phone || challenge.email}`,
        email: challenge.email && !challenge.email.endsWith('.internal') ? challenge.email : '',
        phone: challenge.phone || '',
      },
      1000 * 60 * 30
    );

    res.json({
      ok: true,
      role: 'dealer',
      status: 'needs_firm_binding',
      onboardingToken,
      email: challenge.email && !challenge.email.endsWith('.internal') ? challenge.email : '',
      phone: challenge.phone || '',
    });
  });


  // 6. Owner & Authorized Admin Google ID Token Verification
  app.post('/api/auth/admin-google', async (req: Request, res: Response) => {
    const idToken = cleanStr(req.body?.idToken, 4096);
    if (!idToken || !firebaseProjectId) {
      res.status(400).json({ error: 'Valid Google ID token is required.' });
      return;
    }

    try {
      const decoded = await verifyFirebaseIdToken(idToken, firebaseProjectId);
      const email = normalizeEmail(decoded.email);
      const store = loadStore();
      if (!decoded.email_verified || !email || !isAdminEmailAllowed(email, store)) {
        res.status(403).json({ error: 'This Google account is not authorized as Plant Admin.' });
        return;
      }

      const previewTarget = store.dealers.find((d) => d.accountStatus === 'approved') || store.dealers[0];
      const previewDealer = previewTarget ? sanitizeDealer(previewTarget) : null;
      const token = signSessionToken({
        role: 'admin',
        uid: decoded.uid,
        email,
      });
      setSessionCookie(req, res, token);

      res.json({
        token,
        role: 'admin',
        email,
        dealer: previewDealer,
      });
    } catch {
      res.status(401).json({ error: 'Unable to verify Google administrator credentials.' });
    }
  });

  // 6b. Customer Google ID Token Verification & Pending/Approved Sync
  app.post('/api/auth/dealer/google-login', async (req: Request, res: Response) => {
    const idToken = cleanStr(req.body?.idToken, 4096);
    if (!idToken || !firebaseProjectId) {
      res.status(400).json({ error: 'Valid Google ID token is required.' });
      return;
    }

    try {
      const decoded = await verifyFirebaseIdToken(idToken, firebaseProjectId);
      const email = normalizeEmail(decoded.email);
      if (!decoded.email_verified || !email) {
        res.status(403).json({ error: 'Verified Google email is required.' });
        return;
      }

      const store = loadStore();
      let dealer =
        store.dealers.find((d) => d.uid === decoded.uid) ||
        findDealerByEmail(store, email);

      // Always reconcile against permanent Cloud Firestore profile so stale Express cache never overrides Admin edits
      const fsDealer = await readDealerFromFirestoreRest(decoded.uid, idToken);
      if (fsDealer) {
        const target =
          dealer ||
          store.dealers.find(
            (d) => d.dealerCode.toUpperCase() === fsDealer.dealerCode.toUpperCase()
          );
        if (target) {
          const fsMs = Date.parse(fsDealer.updatedAt || fsDealer.createdAt || '') || 0;
          const localMs = Date.parse(target.updatedAt || target.createdAt || '') || 0;
          if (target.uid !== fsDealer.uid && (target.uid.startsWith('dealer-') || fsMs >= localMs)) {
            target.uid = fsDealer.uid;
          }
          const fsPhones = fsDealer.authorizedPhones || [];
          if (fsPhones.length > 0) {
            const seen = new Set(target.authorizedPhones?.map((p) => p.phone) || []);
            target.authorizedPhones = [
              ...(target.authorizedPhones || []),
              ...fsPhones.filter((p) => p?.phone && !seen.has(p.phone)),
            ];
          }
          const fsEmails = fsDealer.authorizedEmails || [];
          if (fsEmails.length > 0) {
            const seen = new Set(
              target.authorizedEmails?.map((e) => normalizeEmail(e.email)) || []
            );
            target.authorizedEmails = [
              ...(target.authorizedEmails || []),
              ...fsEmails.filter((e) => e?.email && !seen.has(normalizeEmail(e.email))),
            ];
          }
          if (fsMs >= localMs) {
            target.companyName = fsDealer.companyName || target.companyName;
            target.contactName = fsDealer.contactName || target.contactName;
            target.email = fsDealer.email || target.email;
            target.phone = fsDealer.phone || target.phone;
            target.tradeLicenseId = fsDealer.tradeLicenseId || target.tradeLicenseId;
            target.shippingAddress = fsDealer.shippingAddress || target.shippingAddress;
            if (fsDealer.savedAddresses && fsDealer.savedAddresses.length > 0) {
              target.savedAddresses = fsDealer.savedAddresses;
            }
            target.accountStatus = fsDealer.accountStatus;
            target.paymentTerms = fsDealer.paymentTerms;
            target.tier = fsDealer.tier;
            target.discountPercent = fsDealer.discountPercent;
            target.gstSlab = fsDealer.gstSlab;
            if (typeof fsDealer.defaultCourierCharge === 'number') {
              target.defaultCourierCharge = fsDealer.defaultCourierCharge;
            } else {
              delete target.defaultCourierCharge;
            }
            const fsAllowed = sanitizeServerAllowedCatalogs(fsDealer.allowedCatalogs);
            if (fsAllowed !== undefined) {
              target.allowedCatalogs = fsAllowed;
            } else {
              delete target.allowedCatalogs;
            }
            target.updatedAt = fsDealer.updatedAt;
          }
          dealer = target;
        } else {
          store.dealers.unshift(fsDealer);
          dealer = fsDealer;
        }
        saveStore(store);
      }

      if (!dealer) {
        const displayName = cleanStr((decoded as { name?: string }).name, 100);
        const savedLead = upsertServerCustomerLead(store, {
          uid: decoded.uid,
          email,
          phone: '',
          contactName: displayName,
          source: 'google',
          status: 'new',
        });
        if (savedLead.isNew) {
          void sendAdminNewLeadEmail(savedLead.lead, store);
        }
        res.json({ status: 'needs_firm_binding', email });
        return;
      }

      if (dealer.accountStatus === 'suspended') {
        res.status(403).json({ error: 'This customer account has been suspended by Admin.' });
        return;
      }

      if (dealer.accountStatus !== 'approved') {
        const pendingStatusToken = signSessionToken(
          {
            role: 'pending_dealer',
            uid: dealer.uid,
            dealerCode: dealer.dealerCode,
            email,
            ...(dealer.phone ? { phone: dealer.phone } : {}),
          },
          1000 * 60 * 60 * 24 * 30
        );
        res.json({
          status: 'review',
          pendingStatusToken,
          dealer: sanitizeDealer(dealer),
        });
        return;
      }

      const token = signSessionToken({
        role: 'dealer',
        uid: dealer.uid,
        dealerCode: dealer.dealerCode,
        email,
        ...(dealer.phone ? { phone: dealer.phone } : {}),
      });
      setSessionCookie(req, res, token);
      res.json({
        status: 'approved',
        token,
        sessionEnvelope: signDealerEnvelope(dealer),
        dealer: sanitizeDealer(dealer),
      });
    } catch {
      res.status(401).json({ error: 'Unable to verify Google credentials.' });
    }
  });

  // 7. Current Session Check (Sliding persistent cookie + Cloud Run envelope recovery)
  app.get('/api/auth/session', requireAuth, (req: AuthedRequest, res: Response) => {
    const session = req.session!;
    const store = loadStore();
    const authHeader = req.headers.authorization || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const cookieToken = parseCookies(req)[SESSION_COOKIE_NAME] || '';
    const rawCurrentToken = bearerToken || cookieToken;
    const refreshedToken = signSessionToken({
      role: session.role,
      uid: session.uid,
      ...(session.dealerCode ? { dealerCode: session.dealerCode } : {}),
      ...(session.phone ? { phone: session.phone } : {}),
      ...(session.email ? { email: session.email } : {}),
    });
    const activeToken = refreshedToken || rawCurrentToken;
    setSessionCookie(req, res, activeToken);

    if (session.role === 'admin') {
      const previewTarget = store.dealers.find((d) => d.accountStatus === 'approved') || store.dealers[0];
      const previewDealer = previewTarget ? sanitizeDealer(previewTarget) : null;
      res.json({
        token: activeToken,
        role: 'admin',
        email: session.email,
        phone: session.phone,
        dealer: previewDealer,
      });
      return;
    }
    const dealer = tryRehydrateDealerFromRequest(req, session, store);
    if (!dealer) {
      clearSessionCookie(req, res);
      res.status(404).json({ error: 'Dealer account not found' });
      return;
    }
    res.json({
      token: activeToken,
      sessionEnvelope: signDealerEnvelope(dealer),
      role: 'dealer',
      phone: session.phone,
      email: session.email || dealer.email,
      dealer: sanitizeDealer(dealer),
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Resolve active dealerId for dealer routes (allows Admin to preview Dealer Portal on first dealer)
  function resolveDealerTarget(session: SessionPayload, store: StoreData): StoredDealer | undefined {
    if (session.role === 'dealer') {
      return store.dealers.find((d) => d.uid === session.uid);
    }
    return store.dealers.find((d) => d.accountStatus === 'approved') || store.dealers[0];
  }

  // 8. Dealer Profile & Same-Firm Team Mobile Numbers
  app.get('/api/dealer/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const dealer = resolveDealerTarget(req.session!, store);
    if (!dealer) {
      res.status(404).json({ error: 'Dealer account not found' });
      return;
    }
    res.json({ dealer: sanitizeDealer(dealer) });
  });

  app.patch('/api/dealer/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const dealer = resolveDealerTarget(req.session!, store);
    if (!dealer) {
      res.status(404).json({ error: 'Dealer account not found' });
      return;
    }

    const rawSavedAddresses = req.body?.savedAddresses;
    const hasSavedAddressesOnly =
      Array.isArray(rawSavedAddresses) &&
      req.body?.companyName === undefined &&
      req.body?.contactName === undefined &&
      req.body?.shippingAddress === undefined;

    if (!hasSavedAddressesOnly) {
      const companyName = cleanStr(req.body?.companyName, 120);
      const contactName = cleanStr(req.body?.contactName, 100);
      const email = cleanStr(req.body?.email, 150);
      const phone = cleanStr(req.body?.phone, 40);
      const tradeLicenseId = cleanStr(req.body?.tradeLicenseId, 60);
      const shippingAddress = cleanStr(req.body?.shippingAddress, 300);

      if (companyName.length < 2 || contactName.length < 2) {
        res.status(400).json({ error: 'Company name and contact name are required.' });
        return;
      }

      dealer.companyName = companyName;
      dealer.contactName = contactName;
      if (email) dealer.email = email;
      dealer.phone = phone;
      dealer.tradeLicenseId = tradeLicenseId;
      dealer.shippingAddress = shippingAddress;
    }

    if (Array.isArray(rawSavedAddresses)) {
      dealer.savedAddresses = rawSavedAddresses
        .filter((entry: unknown) => Boolean(entry && typeof entry === 'object'))
        .slice(0, 15)
        .map((entry: Record<string, unknown>) => ({
          id: cleanStr(entry.id, 60) || `ADDR-${crypto.randomBytes(4).toString('hex')}`,
          label: cleanStr(entry.label, 60) || 'Site Address',
          address: cleanStr(entry.address, 300),
          addedAt: cleanStr(entry.addedAt, 60) || new Date().toISOString(),
        }))
        .filter((entry: { address: string }) => entry.address.length >= 3);
    }

    dealer.updatedAt = new Date().toISOString();

    saveStore(store);
    res.json({ dealer: sanitizeDealer(dealer) });
  });

  app.post('/api/dealer/team', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const dealer = resolveDealerTarget(req.session!, store);
    if (!dealer) {
      res.status(404).json({ error: 'Dealer account not found' });
      return;
    }

    const phone = normalizePhone(req.body?.phone);
    const memberName = cleanStr(req.body?.name, 80) || 'Team Member';
    if (!phone) {
      res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
      return;
    }

    const conflict = store.dealers.find(
      (d) =>
        d.uid !== dealer.uid && (d.authorizedPhones || []).some((entry) => entry.phone === phone)
    );
    if (conflict) {
      res.status(409).json({
        error: 'This mobile number is already registered with a different firm.',
      });
      return;
    }

    const current = Array.isArray(dealer.authorizedPhones) ? dealer.authorizedPhones : [];
    if (current.some((entry) => entry.phone === phone)) {
      res.status(409).json({ error: 'This mobile number is already added to your firm.' });
      return;
    }
    if (current.length >= 25) {
      res.status(400).json({ error: 'Maximum 25 authorized mobile numbers per firm reached.' });
      return;
    }

    const now = new Date().toISOString();
    dealer.authorizedPhones = [
      ...current,
      {
        phone,
        name: memberName,
        role: current.length === 0 ? 'primary' : 'team',
        addedAt: now,
      },
    ];
    if (!dealer.phone) dealer.phone = phone;
    dealer.updatedAt = now;
    saveStore(store);
    res.status(201).json({ dealer: sanitizeDealer(dealer) });
  });

  app.delete('/api/dealer/team/:phone', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const dealer = resolveDealerTarget(req.session!, store);
    if (!dealer) {
      res.status(404).json({ error: 'Dealer account not found' });
      return;
    }

    const targetPhone = normalizePhone(req.params.phone);
    if (!targetPhone) {
      res.status(400).json({ error: 'Invalid mobile number.' });
      return;
    }

    const current = Array.isArray(dealer.authorizedPhones) ? dealer.authorizedPhones : [];
    if (!current.some((entry) => entry.phone === targetPhone)) {
      res.status(404).json({ error: 'Mobile number not found in this firm.' });
      return;
    }
    const emailCount = Array.isArray(dealer.authorizedEmails) ? dealer.authorizedEmails.length : 0;
    if (current.length <= 1 && emailCount === 0) {
      res.status(400).json({ error: 'At least one email address or mobile number must remain on the firm account.' });
      return;
    }

    dealer.authorizedPhones = current.filter((entry) => entry.phone !== targetPhone);
    if (dealer.phone === targetPhone) {
      dealer.phone = dealer.authorizedPhones[0]?.phone || '';
    }
    dealer.updatedAt = new Date().toISOString();
    saveStore(store);
    res.json({ dealer: sanitizeDealer(dealer) });
  });

  app.post('/api/dealer/team-email', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const dealer = resolveDealerTarget(req.session!, store);
    if (!dealer) {
      res.status(404).json({ error: 'Dealer account not found' });
      return;
    }

    const email = normalizeEmail(req.body?.email);
    const memberName = cleanStr(req.body?.name, 80) || 'Team Member';
    if (!email) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const conflict = store.dealers.find(
      (d) =>
        d.uid !== dealer.uid &&
        (d.authorizedEmails || []).some((entry) => normalizeEmail(entry.email) === email)
    );
    if (conflict) {
      res.status(409).json({
        error: 'This email address is already registered with a different firm.',
      });
      return;
    }

    const current = Array.isArray(dealer.authorizedEmails) ? dealer.authorizedEmails : [];
    if (current.some((entry) => normalizeEmail(entry.email) === email)) {
      res.status(409).json({ error: 'This email address is already added to your firm.' });
      return;
    }
    if (current.length >= 25) {
      res.status(400).json({ error: 'Maximum 25 authorized emails per firm reached.' });
      return;
    }

    const now = new Date().toISOString();
    dealer.authorizedEmails = [
      ...current,
      {
        email,
        name: memberName,
        role: current.length === 0 ? 'primary' : 'team',
        addedAt: now,
      },
    ];
    if (!dealer.email) dealer.email = email;
    dealer.updatedAt = now;
    saveStore(store);
    res.status(201).json({ dealer: sanitizeDealer(dealer) });
  });

  app.delete('/api/dealer/team-email/:email', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const dealer = resolveDealerTarget(req.session!, store);
    if (!dealer) {
      res.status(404).json({ error: 'Dealer account not found' });
      return;
    }

    const targetEmail = normalizeEmail(decodeURIComponent(req.params.email));
    if (!targetEmail) {
      res.status(400).json({ error: 'Invalid email address.' });
      return;
    }

    const current = Array.isArray(dealer.authorizedEmails) ? dealer.authorizedEmails : [];
    if (!current.some((entry) => normalizeEmail(entry.email) === targetEmail)) {
      res.status(404).json({ error: 'Email address not found in this firm.' });
      return;
    }
    const phoneCount = Array.isArray(dealer.authorizedPhones) ? dealer.authorizedPhones.length : 0;
    if (current.length <= 1 && phoneCount === 0) {
      res.status(400).json({
        error: 'At least one mobile number or email address must remain on the firm account.',
      });
      return;
    }

    dealer.authorizedEmails = current.filter((entry) => normalizeEmail(entry.email) !== targetEmail);
    if (normalizeEmail(dealer.email) === targetEmail) {
      dealer.email = dealer.authorizedEmails[0]?.email || '';
    }
    dealer.updatedAt = new Date().toISOString();
    saveStore(store);
    res.json({ dealer: sanitizeDealer(dealer) });
  });

  // 5. Dealer Orders & Notifications
  app.get('/api/dealer/orders', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const dealer = resolveDealerTarget(req.session!, store);
    if (!dealer) {
      res.status(404).json({ error: 'Dealer not found' });
      return;
    }
    const orders = store.orders
      .filter((o) => o.dealerId === dealer.uid)
      .map(serializeOrderSummary)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ orders });
  });

  app.get('/api/dealer/orders/:orderId/items', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const order = store.orders.find((o) => o.id === req.params.orderId);
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    if (req.session!.role !== 'admin' && order.dealerId !== req.session!.uid) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }
    res.json({ items: order.items });
  });

  const recentOrderIdempotency = new Map<string, { orderId: string; expiresAt: number }>();

  app.post('/api/dealer/orders', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const dealer = resolveDealerTarget(req.session!, store);
    if (!dealer) {
      res.status(404).json({ error: 'Dealer not found' });
      return;
    }
    if (dealer.accountStatus !== 'approved') {
      res.status(403).json({ error: `Account is currently ${dealer.accountStatus}. Only approved accounts may submit orders.` });
      return;
    }

    const poNumber = cleanStr(req.body?.poNumber, 60);
    const projectRef = cleanStr(req.body?.projectRef, 120);
    const requestedDeliveryDate = cleanStr(req.body?.requestedDeliveryDate, 30);
    const shippingAddress = cleanStr(req.body?.shippingAddress, 300);
    const notes = cleanStr(req.body?.notes, 500);
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

    if (!poNumber || !shippingAddress || rawItems.length === 0 || rawItems.length > 250) {
      res.status(400).json({ error: 'PO number, shipping address, and 1–250 configured items are required.' });
      return;
    }

    // Idempotency guard: prevent accidental double-click duplicate order creation within 60s
    const idemHeader = cleanStr(req.headers['idempotency-key'] || req.body?.idempotencyKey, 128);
    const idemKey = idemHeader
      ? `${dealer.uid}:${idemHeader}`
      : `${dealer.uid}:po:${poNumber.toUpperCase()}:${rawItems.length}`;
    const existingIdem = recentOrderIdempotency.get(idemKey);
    if (existingIdem && existingIdem.expiresAt > Date.now()) {
      const existingOrder = store.orders.find((o) => o.id === existingIdem.orderId);
      if (existingOrder) {
        res.status(200).json({
          order: serializeOrderSummary(existingOrder),
          dealer: sanitizeDealer(dealer),
          deduplicated: true,
        });
        return;
      }
    }

    const now = new Date().toISOString();
    const orderId = generateId('ORD');
    const orderNumber = generateNextPiNumber(store);

    const validatedItems: StoredOrderItem[] = [];
    for (const raw of rawItems) {
      const width = Number(raw?.width);
      const height = Number(raw?.height);
      const widthInches = Number(raw?.widthInches);
      const heightInches = Number(raw?.heightInches);
      const areaSqFt = Number(raw?.areaSqFt);
      const calculatedMoq = Number(raw?.calculatedMoq);
      const quantity = Number(raw?.quantity);
      const unitWholesalePrice = Number(raw?.unitWholesalePrice);
      const lineTotal = Number(raw?.lineTotal);
      const unitSystem = raw?.unitSystem === 'cm' ? 'cm' : 'in';
      const mountType = raw?.mountType === 'Outside Mount' ? 'Outside Mount' : 'Inside Mount';
      const controlSide =
        raw?.controlSide === 'Left' || raw?.controlSide === 'Motorized'
          ? raw.controlSide
          : 'Right';
      const mechanismSide: 'Left' | 'Right' =
        raw?.mechanismSide === 'Left' || controlSide === 'Left' ? 'Left' : 'Right';

      if (
        !Number.isFinite(width) ||
        width <= 0 ||
        !Number.isFinite(height) ||
        height < 0 ||
        !Number.isFinite(widthInches) ||
        widthInches < 6 ||
        widthInches > 400 ||
        !Number.isFinite(heightInches) ||
        heightInches < 0 ||
        heightInches > 400 ||
        !Number.isFinite(calculatedMoq) ||
        calculatedMoq < 1 ||
        !Number.isFinite(quantity) ||
        quantity < calculatedMoq ||
        !Number.isFinite(unitWholesalePrice) ||
        unitWholesalePrice < 0
      ) {
        res.status(400).json({ error: 'Dimensions must be Width 6"–400" and Height 0"–400", with valid quantity >= MOQ.' });
        return;
      }

      const rrpUnitPrice = Number(raw?.rrpUnitPrice);
      const discountPercent = Number(raw?.discountPercent);
      const shadeTypeStr = cleanStr(raw?.shadeType, 60);
      const transportCfg = sanitizeTransportSettings(store.transportSettings);
      const gramsPerSqFt = getGramsPerSqFt(shadeTypeStr, transportCfg);
      const safeSqFt = Number.isFinite(areaSqFt) && areaSqFt > 0 ? areaSqFt : 0;
      const unitWeightGrams = Math.round(safeSqFt * gramsPerSqFt);
      let totalGrams = unitWeightGrams * quantity;
      if (controlSide === 'Motorized') {
        totalGrams += quantity * 3000;
      }
      const lineWeightKg = Number((totalGrams / 1000).toFixed(2));
      const effectiveUnitGrams = Math.round(totalGrams / Math.max(1, quantity));

      const remoteType: 'single' | 'dual' | 'multi' | undefined =
        controlSide === 'Motorized' &&
        (raw?.remoteType === 'single' || raw?.remoteType === 'dual' || raw?.remoteType === 'multi')
          ? raw.remoteType
          : undefined;

      const rawMotorUnit = Number(raw?.motorUnitPrice);
      const itemDiscount = Number.isFinite(discountPercent)
        ? discountPercent
        : dealer.discountPercent ?? 0;
      const rawBlindGst = Number(raw?.blindGstRate);
      const rawProductId = String(raw?.productId || '').trim();
      if (Array.isArray(dealer.allowedCatalogs)) {
        const shadeLower = shadeTypeStr.toLowerCase();
        let effectiveCatalogId = rawProductId;
        if (!effectiveCatalogId) {
          if (shadeLower.includes('roller')) {
            effectiveCatalogId = Boolean(raw?.withPelmet)
              ? 'roller-ready-with-pelmet'
              : 'roller-ready-without-pelmet';
          } else if (shadeLower.includes('zebra')) {
            effectiveCatalogId = 'zebra-blind';
          } else if (shadeLower.includes('wooden')) {
            effectiveCatalogId = 'wooden-blind';
          } else if (shadeLower.includes('roman')) {
            effectiveCatalogId = 'roman-blind';
          }
        }
        if (effectiveCatalogId && !dealer.allowedCatalogs.includes(effectiveCatalogId)) {
          res.status(403).json({
            error: `Catalog "${cleanStr(raw?.productName || shadeTypeStr || effectiveCatalogId, 80)}" is not enabled for your account. Please contact SSG Admin.`,
          });
          return;
        }
      }
      const rawMaterialCode = cleanStr(raw?.materialCode, 40).toUpperCase();
      const rawProductNameLower = cleanStr(raw?.productName, 120).toLowerCase();
      const isCustomizedBlindServer =
        rawProductId === 'customized-printed-blind' ||
        rawMaterialCode === 'CUSTOMBLIND' ||
        /customized\s+(roller|zebra|blind)/.test(rawProductNameLower);
      const customGstRate =
        !isCustomizedBlindServer &&
        (rawProductId.startsWith('CP_') || rawProductId.startsWith('custom'))
          ? rawBlindGst === 9
            ? 9
            : rawBlindGst === 5
              ? 5
              : rawBlindGst === 18
                ? 18
                : undefined
          : undefined;
      const gstCalc = computeItemGstBreakdown({
        shadeType: shadeTypeStr,
        controlSide,
        unitWholesalePrice,
        quantity,
        dealerDiscountPercent: itemDiscount,
        clientMotorUnitPrice: Number.isFinite(rawMotorUnit) ? rawMotorUnit : undefined,
        remoteType,
        gstSlab: dealer.gstSlab,
        customGstRate,
      });

      const rawSplitParts = Number(raw?.splitParts);
      const splitParts: 1 | 2 | 3 | 4 | undefined =
        rawSplitParts === 1 || rawSplitParts === 2 || rawSplitParts === 3 || rawSplitParts === 4
          ? rawSplitParts
          : undefined;
      const rawWindowQty = Number(raw?.windowQuantity);
      const windowQuantity =
        Number.isFinite(rawWindowQty) && rawWindowQty >= 1 ? Math.floor(rawWindowQty) : undefined;
      const rawWindowWidth = Number(raw?.windowWidth);
      const windowWidth =
        Number.isFinite(rawWindowWidth) && rawWindowWidth > 0 ? rawWindowWidth : undefined;
      const rawWindowWidthIn = Number(raw?.windowWidthInches);
      const windowWidthInches =
        Number.isFinite(rawWindowWidthIn) && rawWindowWidthIn > 0 ? rawWindowWidthIn : undefined;

      validatedItems.push({
        id: generateId('ITEM'),
        dealerId: dealer.uid,
        roomTag: cleanStr(raw?.roomTag, 80),
        shadeType: shadeTypeStr,
        productName: cleanStr(raw?.productName, 120),
        materialName: cleanStr(raw?.materialName, 100),
        materialCode: normalizeToActualShadeCode(cleanStr(raw?.materialCode, 40)),
        swatchHex: cleanStr(raw?.swatchHex, 20) || '#6E6B64',
        unitSystem,
        width,
        height,
        widthInches,
        heightInches,
        areaSqFt: Math.max(12, Number.isFinite(areaSqFt) && areaSqFt > 0 ? areaSqFt : 12),
        withPelmet: Boolean(raw?.withPelmet),
        pelmetType: cleanStr(raw?.pelmetType, 80),
        mountType,
        controlSide,
        mechanismSide,
        calculatedMoq,
        quantity,
        ...(splitParts ? { splitParts } : {}),
        ...(windowQuantity ? { windowQuantity } : {}),
        ...(windowWidth ? { windowWidth } : {}),
        ...(windowWidthInches ? { windowWidthInches } : {}),
        ...(Number.isFinite(rrpUnitPrice) && rrpUnitPrice >= 0 ? { rrpUnitPrice } : {}),
        ...(Number.isFinite(discountPercent) && discountPercent >= 0 && discountPercent <= 90
          ? { discountPercent }
          : {}),
        unitWholesalePrice,
        lineTotal: Number.isFinite(lineTotal) ? lineTotal : gstCalc.lineTotal,
        blindGstRate: gstCalc.blindGstRate,
        blindGstAmount: gstCalc.blindGstAmount,
        motorUnitPrice: gstCalc.motorUnitPrice,
        motorGstAmount: gstCalc.motorGstAmount,
        gstAmount: gstCalc.gstAmount,
        lineTotalWithGst: gstCalc.lineTotalWithGst,
        unitWeightGrams: effectiveUnitGrams,
        lineWeightKg,
        ...(remoteType ? { remoteType } : {}),
        ...(cleanStr(raw?.customSpecsText, 400)
          ? { customSpecsText: cleanStr(raw?.customSpecsText, 400) }
          : {}),
        ...(cleanStr(raw?.customDesignLink, 300)
          ? { customDesignLink: cleanStr(raw?.customDesignLink, 300) }
          : {}),
        createdAt: now,
      });
    }

    const totalUnits = validatedItems.reduce((sum, i) => sum + i.quantity, 0);
    const wholesaleTotal = Number(
      validatedItems.reduce((sum, i) => sum + i.lineTotal, 0).toFixed(2)
    );
    let gst5Taxable = 0;
    let gst5Amount = 0;
    let gst9Taxable = 0;
    let gst9Amount = 0;
    let gst18Taxable = 0;
    let gst18Amount = 0;
    for (const item of validatedItems) {
      const motorTaxable = Number(((item.motorUnitPrice || 0) * item.quantity).toFixed(2));
      const blindTaxable = Number(Math.max(0, item.lineTotal - motorTaxable).toFixed(2));
      if (item.blindGstRate === 5) {
        gst5Taxable += blindTaxable;
        gst5Amount += item.blindGstAmount || 0;
      } else if (item.blindGstRate === 9) {
        gst9Taxable += blindTaxable;
        gst9Amount += item.blindGstAmount || 0;
      } else {
        gst18Taxable += blindTaxable;
        gst18Amount += item.blindGstAmount || 0;
      }
      if (motorTaxable > 0 || (item.motorGstAmount || 0) > 0) {
        if (dealer.gstSlab === '9') {
          gst9Taxable += motorTaxable;
          gst9Amount += item.motorGstAmount || 0;
        } else {
          gst18Taxable += motorTaxable;
          gst18Amount += item.motorGstAmount || 0;
        }
      }
    }
    gst5Taxable = Number(gst5Taxable.toFixed(2));
    gst5Amount = Number(gst5Amount.toFixed(2));
    gst9Taxable = Number(gst9Taxable.toFixed(2));
    gst9Amount = Number(gst9Amount.toFixed(2));
    gst18Taxable = Number(gst18Taxable.toFixed(2));
    gst18Amount = Number(gst18Amount.toFixed(2));

    const totalWeightKg = Number(
      validatedItems.reduce((sum, i) => sum + (i.lineWeightKg || 0), 0).toFixed(2)
    );
    const chargeableWeightKg = getChargeableWeightKg(totalWeightKg);
    const transportCfg = sanitizeTransportSettings(store.transportSettings);
    const deliveryRegion = detectDeliveryRegion(shippingAddress);
    const activeRatePerKg =
      deliveryRegion === 'ahmedabad'
        ? 0
        : deliveryRegion === 'outside_gujarat'
          ? transportCfg.outOfGujaratRatePerKg
          : transportCfg.ratePerKg;
    const rawTransport =
      deliveryRegion === 'ahmedabad'
        ? 0
        : activeRatePerKg > 0 && chargeableWeightKg > 0
          ? Math.max(
              transportCfg.minimumCharge || 0,
              Number((chargeableWeightKg * activeRatePerKg).toFixed(2))
            )
          : 0;
    const transportCharge =
      deliveryRegion === 'ahmedabad'
        ? 0
        : rawTransport > 1000
          ? 300
          : rawTransport;

    const gstTotal = Number((gst5Amount + gst9Amount + gst18Amount).toFixed(2));
    const grandTotal = Math.round(Number((wholesaleTotal + gstTotal).toFixed(2)));

    const first = validatedItems[0];
    const summaryPreview =
      validatedItems.length === 1
        ? `${first.quantity}× ${first.shadeType} (${first.width}×${first.height} ${first.unitSystem})`
        : `${first.quantity}× ${first.shadeType} + ${validatedItems.length - 1} more spec${
            validatedItems.length - 1 > 1 ? 's' : ''
          }`;
    const alertMetrics = buildOrderAlertMetrics(validatedItems);

    const rawReqDisc = Number(req.body?.requestedAdditionalDiscountPercent);
    const requestedAdditionalDiscountPercent =
      Number.isFinite(rawReqDisc) && rawReqDisc > 0
        ? Math.min(50, Number(rawReqDisc.toFixed(2)))
        : undefined;
    const requestedAdditionalDiscountNote =
      cleanStr(req.body?.requestedAdditionalDiscountNote, 300) || undefined;

    const newOrder: StoredOrder = {
      id: orderId,
      orderNumber,
      dealerId: dealer.uid,
      dealerCode: dealer.dealerCode,
      dealerCompany: dealer.companyName,
      dealerEmail: dealer.email,
      poNumber,
      projectRef,
      requestedDeliveryDate,
      paymentTerms: dealer.paymentTerms,
      paymentDeferred: true,
      status: 'submitted',
      itemCount: validatedItems.length,
      totalUnits,
      totalSqFt: alertMetrics.totalSqFt,
      shadeSummary: alertMetrics.shadeSummary,
      wholesaleTotal,
      gst5Taxable,
      gst5Amount,
      ...(gst9Taxable > 0 ? { gst9Taxable } : {}),
      ...(gst9Amount > 0 ? { gst9Amount } : {}),
      gst18Taxable,
      gst18Amount,
      gstTotal,
      grandTotal,
      totalWeightKg,
      chargeableWeightKg,
      transportCharge,
      summaryPreview: summaryPreview.slice(0, 200),
      shippingAddress,
      notes,
      dispatchCarrier: '',
      trackingNumber: '',
      estimatedDispatchDate: '',
      crateCount: 0,
      items: validatedItems,
      ...(dealer.gstSlab ? { gstSlab: dealer.gstSlab } : {}),
      ...(requestedAdditionalDiscountPercent ? { requestedAdditionalDiscountPercent } : {}),
      ...(requestedAdditionalDiscountNote ? { requestedAdditionalDiscountNote } : {}),
      ...(req.body?.hasAttachmentPhoto ? { hasAttachmentPhoto: true, attachmentStatus: 'pending' } : {}),
      createdAt: now,
      updatedAt: now,
    };

    store.orders.unshift(newOrder);
    if (recentOrderIdempotency.size > 2000) {
      const nowMs = Date.now();
      for (const [k, v] of recentOrderIdempotency) {
        if (v.expiresAt <= nowMs) recentOrderIdempotency.delete(k);
      }
    }
    recentOrderIdempotency.set(idemKey, { orderId: newOrder.id, expiresAt: Date.now() + 60_000 });
    dealer.committedBalance = Number((dealer.committedBalance + grandTotal).toFixed(2));
    dealer.updatedAt = now;
    saveStore(store);

    const publicBaseUrl = getPublicBaseUrl(req);
    void sendAdminNewOrderAlertEmail(newOrder, store, publicBaseUrl).catch(() => {});

    res.status(201).json({ order: serializeOrderSummary(newOrder), dealer: sanitizeDealer(dealer) });
  });

  app.post('/api/dealer/orders/:orderId/quote-response', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const order = store.orders.find((o) => o.id === req.params.orderId);
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    if (req.session!.role !== 'admin' && order.dealerId !== req.session!.uid) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }
    if (order.quoteStatus !== 'pending_customer') {
      res.status(400).json({ error: 'No pending quotation response on this order.' });
      return;
    }
    const accept = Boolean(req.body?.accept);
    const now = new Date().toISOString();
    order.quoteStatus = accept ? 'accepted' : 'rejected';
    order.quoteRespondedAt = now;
    if (accept && order.status === 'submitted') {
      order.status = 'in_production';
    }
    order.updatedAt = now;

    store.notifications.unshift({
      id: generateId('NTF'),
      dealerId: order.dealerId,
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      title: accept ? `Quotation Confirmed — ${order.orderNumber}` : `Quotation Declined — ${order.orderNumber}`,
      message: accept
        ? `Customer accepted quotation and confirmed order ${order.orderNumber} for production.`
        : `Customer declined quotation offer on order ${order.orderNumber}.`,
      read: false,
      createdAt: now,
    });

    saveStore(store);
    res.json({ order: serializeOrderSummary(order) });
  });

  app.post('/api/extract-handwritten-order', requireSignedInUser, async (req: AuthedRequest, res: Response) => {
    const rawDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';
    const match = /^data:(image\/(?:jpeg|jpg|png|webp|heic|heif));base64,([\s\S]+)$/i.exec(rawDataUrl);
    if (!match) {
      res.status(400).json({ error: 'Please upload a valid JPEG, PNG, or WEBP photo.' });
      return;
    }

    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          'Auto-read AI is unavailable until GEMINI_API_KEY is configured in Settings > Secrets. Please fill the Quick Order rows or upload an Excel file instead.',
      });
      return;
    }

    const rawMime = match[1].toLowerCase();
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const base64Data = match[2].replace(/\s+/g, '');

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const systemInstruction = [
        'The system must accept images from either live camera capture or gallery upload.',
        'Provided an image of a window (with marked/annotated measurements or visible tape/ruler), a printed 11-column SSG Excel Order Sheet, or a handwritten measurement list, analyze the image to extract precise width and height dimensions (and any shade/order details present).',
        'Output the result strictly in JSON format with keys "width" and "height" representing the numeric dimension values inside each row so the backend can auto-fill the order sheet.',
        'Never invent or guess measurements if none are legible; use 0 for unreadable values and note that clearly in summaryNote.',
      ].join(' ');

      const promptText = [
        'You are reading a customer window or blinds order image (from live camera capture or gallery upload) for SSG Window Blinds.',
        'ORIENTATION NOTE: The photo may be rotated 90°, 180° (upside down), or 270°. Mentally orient the image upright first so headers, window labels, and handwritten rows read accurately from top to bottom and left to right.',
        'The image may be EITHER:',
        '  A) A printed or hand-filled 11-column SSG Excel Order Sheet (columns: Shade Code, Width, Height, Unit (in/cm), Qty, Parts (1-4), Pelmet (Yes/No), Drive (Manual/Motorized), Side (Left/Right), Remote (none/single/dual/multi), Location / Room).',
        '  B) A handwritten notebook page or paper measurement list.',
        '  C) A photo of a window with width and height dimensions written/annotated on the image or shown via measuring tape.',
        'Extract EVERY actual customer blind row in top-to-bottom order strictly as JSON with numeric "width" and "height" keys so it can auto-fill the Quick Order Excel table.',
        'Rules:',
        '- IMPORTANT FOR PRINTED EXCEL SHEETS: Skip instruction banners, column header rows, and pre-printed sample "(Example)" rows such as "Living Room (Example)" or "Master Bedroom (Example)" UNLESS the customer clearly wrote over them with new order items.',
        '- shadeCode: Shade code or fabric name (e.g. "101", "SSG-101", "8001", "Z-104", "Blackout", "Zebra", "Wooden", "Roman"). Leave "" if blank/unreadable.',
        '- width: Numeric width (first dimension in W x H). 0 if unreadable.',
        '- height: Numeric height (second dimension in W x H). 0 if height is 0 or not given.',
        '- unit: "cm" if clearly marked cm/mm/cms, otherwise "in" (inches is standard).',
        '- quantity: Integer count of windows/pieces (e.g. "2 pcs", "x3", default 1).',
        '- parts: Integer split parts 1, 2, 3, or 4 if written (e.g. "2 part", "3P", default 1).',
        '- pelmet: false if "No", "N", "no pelmet", "w/o pelmet", or "without pelmet" is written; otherwise true.',
        '- drive: "Motorized" if motor/motorized/remote/auto is written; otherwise "Manual".',
        '- side: "Left" if L or Left chain side is written; otherwise "Right".',
        '- remote: Only applicable when drive is "Motorized". One of "none", "single", "dual", or "multi" (match remote channel column or notes like "single ch", "dual", "multi ch", "1ch", "2ch", "5ch", "15ch"; default "single" for Motorized and "none" for Manual).',
        '- room: Location or room label if written (e.g. "Living Room", "Bedroom", "Kitchen", "Office"). Strip "(Example)" if present.',
        '- rawNote: Short summary of unclear text if helpful.',
        '- summaryNote: One concise sentence summarizing what was detected (and note any unclear rows or missing dimensions).',
      ].join('\n');

      const candidateModels = ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
      let interaction: { output_text?: string } | null = null;
      let lastAiErr: Error | null = null;

      for (const candidateModel of candidateModels) {
        try {
          interaction = await ai.interactions.create({
            model: candidateModel,
            system_instruction: systemInstruction,
            input: [
              {
                type: 'image',
                mime_type: mimeType,
                data: base64Data,
              },
              {
                type: 'text',
                text: promptText,
              },
            ],
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  summaryNote: { type: 'string' },
                  rows: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        shadeCode: { type: 'string' },
                        width: { type: 'number' },
                        height: { type: 'number' },
                        unit: { type: 'string', enum: ['in', 'cm'] },
                        quantity: { type: 'integer' },
                        parts: { type: 'integer' },
                        pelmet: { type: 'boolean' },
                        drive: { type: 'string', enum: ['Manual', 'Motorized'] },
                        side: { type: 'string', enum: ['Left', 'Right'] },
                        remote: { type: 'string', enum: ['none', 'single', 'dual', 'multi'] },
                        room: { type: 'string' },
                        rawNote: { type: 'string' },
                      },
                      required: ['shadeCode', 'width', 'height', 'unit', 'quantity'],
                    },
                  },
                },
                required: ['rows'],
              },
            },
            generation_config: {
              thinking_level: 'low',
            },
            store: false,
          });
          if (interaction?.output_text) break;
        } catch (mErr) {
          lastAiErr = mErr instanceof Error ? mErr : new Error(String(mErr));
        }
      }

      if (!interaction?.output_text) {
        throw lastAiErr || new Error('No response generated by AI model.');
      }

      let rawJsonText = (interaction.output_text || '{}').trim();
      rawJsonText = rawJsonText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      const firstBrace = rawJsonText.indexOf('{');
      const lastBrace = rawJsonText.lastIndexOf('}');
      if (firstBrace >= 0 && lastBrace > firstBrace) {
        rawJsonText = rawJsonText.slice(firstBrace, lastBrace + 1);
      }
      const parsed = JSON.parse(rawJsonText) as {
        summaryNote?: string;
        rows?: Array<{
          shadeCode?: string;
          width?: number;
          height?: number;
          unit?: string;
          quantity?: number;
          parts?: number;
          pelmet?: boolean;
          drive?: string;
          side?: string;
          remote?: string;
          room?: string;
          rawNote?: string;
        }>;
      };

      const cleanedRows = (Array.isArray(parsed.rows) ? parsed.rows : [])
        .slice(0, 100)
        .map((r) => {
          const w = Number(r.width);
          const h = Number(r.height);
          const q = Math.round(Number(r.quantity));
          const p = Math.round(Number(r.parts));
          const driveVal = r.drive === 'Motorized' ? ('Motorized' as const) : ('Manual' as const);
          const rawRemote = cleanStr(r.remote, 20).toLowerCase();
          let remoteVal: 'none' | 'single' | 'dual' | 'multi' =
            driveVal === 'Motorized' ? 'single' : 'none';
          if (driveVal === 'Motorized') {
            if (rawRemote.includes('multi')) remoteVal = 'multi';
            else if (rawRemote.includes('dual')) remoteVal = 'dual';
            else if (rawRemote.includes('none')) remoteVal = 'none';
            else remoteVal = 'single';
          }
          const cleanRoom = cleanStr(r.room || r.rawNote, 80)
            .replace(/\s*\(example\)\s*$/i, '')
            .trim();
          return {
            shadeCode: cleanStr(r.shadeCode, 60),
            width: Number.isFinite(w) && w > 0 ? Number(w.toFixed(1)) : 0,
            height: Number.isFinite(h) && h >= 0 ? Number(h.toFixed(1)) : 0,
            unit: r.unit === 'cm' ? ('cm' as const) : ('in' as const),
            quantity: Number.isFinite(q) && q >= 1 ? Math.min(5000, q) : 1,
            parts: p >= 1 && p <= 4 ? (p as 1 | 2 | 3 | 4) : (1 as const),
            pelmet: r.pelmet !== false,
            drive: driveVal,
            side: r.side === 'Left' ? ('Left' as const) : ('Right' as const),
            remote: remoteVal,
            room: cleanRoom,
          };
        })
        .filter((r) => r.shadeCode || r.width > 0 || r.height > 0 || r.room);

      res.json({
        rows: cleanedRows,
        summaryNote: cleanStr(parsed.summaryNote, 240),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to read uploaded order sheet photo.';
      res.status(502).json({
        error: `Could not detect order rows automatically (${msg}). Please retry with a clearer photo or enter rows in the sheet below.`,
      });
    }
  });

  app.post('/api/dealer/orders/:orderId/attachment', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const order = store.orders.find((o) => o.id === req.params.orderId);
    const orderId = cleanStr(req.params.orderId, 128);
    if (order && req.session!.role !== 'admin' && order.dealerId !== req.session!.uid) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }
    const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';
    const fileName = cleanStr(req.body?.fileName, 120) || 'handwritten-order.jpg';
    const allowedAttachmentPrefix =
      /^data:(image\/[a-z0-9.+-]+|application\/(pdf|x-cdr|vnd\.corel-draw|postscript|zip|x-zip-compressed|octet-stream));base64,/i;
    if (!imageDataUrl || imageDataUrl.length > 260000 || !allowedAttachmentPrefix.test(imageDataUrl)) {
      res.status(400).json({
        error: 'Please upload an image or PDF/CDR/AI/EPS/SVG/ZIP file under 180 KB.',
      });
      return;
    }
    const now = new Date().toISOString();
    if (!store.orderAttachments) store.orderAttachments = {};
    const attachment: StoredOrderAttachment = {
      orderId,
      dealerId: order?.dealerId || req.session!.uid,
      imageDataUrl,
      fileName,
      status: 'pending',
      adminNote: '',
      updatedAt: now,
    };
    store.orderAttachments[orderId] = attachment;
    if (order) {
      order.hasAttachmentPhoto = true;
      order.attachmentStatus = 'pending';
      order.attachmentAdminNote = '';
      order.updatedAt = now;
    }
    saveStore(store);
    res.json({ attachment });
  });

  app.get('/api/orders/:orderId/attachment', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const orderId = cleanStr(req.params.orderId, 128);
    const order = store.orders.find((o) => o.id === orderId);
    const att = store.orderAttachments?.[orderId] || null;
    if (req.session!.role !== 'admin') {
      const ownerId = order?.dealerId || att?.dealerId;
      if (ownerId && ownerId !== req.session!.uid) {
        res.status(403).json({ error: 'Access denied' });
        return;
      }
    }
    res.json({ attachment: att });
  });

  app.get('/api/orders/:orderId/dispatch-photo', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const orderId = cleanStr(req.params.orderId, 128);
    const order = store.orders.find((o) => o.id === orderId);
    const photo = store.dispatchPhotos?.[orderId] || null;
    if (req.session!.role !== 'admin') {
      const ownerId = order?.dealerId || photo?.dealerId;
      if (ownerId && ownerId !== req.session!.uid) {
        res.status(403).json({ error: 'Access denied' });
        return;
      }
    }
    res.json({ photo });
  });

  app.post('/api/admin/orders/:orderId/dispatch-photo', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const orderId = cleanStr(req.params.orderId, 128);
    if (!orderId) {
      res.status(400).json({ error: 'Invalid order ID' });
      return;
    }
    const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';
    if (!/^data:image\/(webp|jpeg|jpg|png);base64,.+$/.test(imageDataUrl) || imageDataUrl.length > 90000) {
      res.status(400).json({ error: 'Dispatch photo must be a compressed image under ~65 KB.' });
      return;
    }
    const order = store.orders.find((o) => o.id === orderId);
    const dealerId = order?.dealerId || cleanStr(req.body?.dealerId, 128);
    const orderNumber = order?.orderNumber || cleanStr(req.body?.orderNumber, 40) || orderId;
    const fileName = cleanStr(req.body?.fileName, 120) || 'dispatch-proof.webp';
    const note = cleanStr(req.body?.note, 240);
    const notifyCustomer = req.body?.notifyCustomer !== false;
    const now = new Date().toISOString();

    if (!store.dispatchPhotos) store.dispatchPhotos = {};
    const photo = {
      orderId,
      dealerId,
      imageDataUrl,
      fileName,
      ...(note ? { note } : {}),
      updatedAt: now,
    };
    store.dispatchPhotos[orderId] = photo;

    if (order) {
      order.hasDispatchPhoto = true;
      order.updatedAt = now;
    }

    if (notifyCustomer && dealerId) {
      store.notifications.unshift({
        id: `NOTIF-${crypto.randomBytes(6).toString('hex')}`,
        dealerId,
        orderId,
        orderNumber,
        status: order?.status === 'delivered' ? 'delivered' : 'dispatched',
        title: `Order Dispatched with Photo — ${orderNumber}`,
        message: note
          ? `Aapka order dispatch ho gaya hai! Note: ${note} (Photo dekhne ke liye Order kholein.)`
          : 'Aapka item dispatch ho gaya hai! Dispatch proof photo dekhne ke liye My Orders mein ye order kholein.',
        read: false,
        createdAt: now,
      });
    }

    saveStore(store);
    res.json({ photo });
  });

  app.delete('/api/admin/orders/:orderId/dispatch-photo', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const orderId = cleanStr(req.params.orderId, 128);
    if (store.dispatchPhotos && store.dispatchPhotos[orderId]) {
      delete store.dispatchPhotos[orderId];
    }
    const order = store.orders.find((o) => o.id === orderId);
    if (order) {
      order.hasDispatchPhoto = false;
      order.updatedAt = new Date().toISOString();
    }
    saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/dealer/orders/:orderId/cancel', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const order = store.orders.find((o) => o.id === req.params.orderId);
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    if (req.session!.role !== 'admin' && order.dealerId !== req.session!.uid) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }
    if (order.status !== 'submitted') {
      res.status(400).json({ error: 'Only unscheduled submitted orders can be cancelled.' });
      return;
    }

    order.status = 'cancelled';
    order.updatedAt = new Date().toISOString();
    const dealer = store.dealers.find((d) => d.uid === order.dealerId);
    if (dealer) {
      dealer.committedBalance = Math.max(
        0,
        Number((dealer.committedBalance - (order.grandTotal ?? order.wholesaleTotal)).toFixed(2))
      );
      dealer.updatedAt = order.updatedAt;
    }
    saveStore(store);
    res.json({ status: 'cancelled' });
  });

  app.put('/api/dealer/orders/:orderId', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const order = store.orders.find((o) => o.id === req.params.orderId);
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    if (req.session!.role !== 'admin' && order.dealerId !== req.session!.uid) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }
    if (order.status !== 'submitted') {
      res.status(400).json({ error: 'Only unscheduled submitted orders can be edited.' });
      return;
    }

    const upd = req.body?.orderUpdate || {};
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Order must contain at least one item.' });
      return;
    }

    const allowedKeys = [
      'poNumber', 'projectRef', 'shippingAddress', 'notes',
      'itemCount', 'totalUnits', 'totalSqFt', 'shadeSummary', 'summaryPreview',
      'wholesaleTotal', 'gst5Taxable', 'gst5Amount', 'gst9Taxable', 'gst9Amount',
      'gst18Taxable', 'gst18Amount', 'gstTotal', 'grandTotal',
      'totalWeightKg', 'chargeableWeightKg', 'transportCharge',
      'requestedAdditionalDiscountPercent', 'requestedAdditionalDiscountNote',
      'revisionNumber', 'revisedAt',
    ] as const;
    const orderRecord = order as unknown as Record<string, unknown>;
    for (const key of allowedKeys) {
      if (upd[key] !== undefined) {
        orderRecord[key] = upd[key];
      }
    }
    order.updatedAt = new Date().toISOString();

    order.items = rawItems.map((raw: Record<string, unknown>) => ({
      ...raw,
      id: cleanStr(raw.id, 80) || generateId('LI'),
      orderId: order.id,
      dealerId: order.dealerId,
      createdAt: order.createdAt,
    })) as StoredOrderItem[];

    saveStore(store);
    res.json({ order });
  });

  app.get('/api/dealer/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const dealer = resolveDealerTarget(req.session!, store);
    if (!dealer) {
      res.json({ notifications: [] });
      return;
    }
    const notifications = store.notifications
      .filter((n) => n.dealerId === dealer.uid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 30);
    res.json({ notifications });
  });

  app.post('/api/dealer/notifications/:notifId/read', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const notif = store.notifications.find((n) => n.id === req.params.notifId);
    if (!notif) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }
    if (req.session!.role !== 'admin' && notif.dealerId !== req.session!.uid) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }
    notif.read = true;
    saveStore(store);
    res.json({ ok: true });
  });

  // 6. Admin Endpoints
  app.get('/api/admin/orders', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const orders = store.orders
      .map(serializeOrderSummary)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ orders });
  });

  app.get('/api/admin/orders/:orderId/items', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const order = store.orders.find((o) => o.id === req.params.orderId);
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    res.json({ items: Array.isArray(order.items) ? order.items : [] });
  });

  app.post('/api/admin/orders/sync', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const incoming = Array.isArray(req.body?.orders) ? req.body.orders.slice(0, 500) : [];
    const store = loadStore();
    let changed = false;
    const nowIso = new Date().toISOString();

    for (const raw of incoming) {
      if (!raw || typeof raw !== 'object') continue;
      const id = cleanStr(raw.id, 128);
      if (!id) continue;
      const validStatus: StoredOrder['status'] =
        raw.status === 'in_production' ||
        raw.status === 'quality_check' ||
        raw.status === 'dispatched' ||
        raw.status === 'delivered' ||
        raw.status === 'cancelled'
          ? raw.status
          : 'submitted';
      const existing = store.orders.find((o) => o.id === id);
      if (existing) {
        const fsUpdated = Date.parse(String(raw.updatedAt || '')) || 0;
        const srvUpdated = Date.parse(existing.updatedAt || '') || 0;
        if (fsUpdated > srvUpdated) {
          existing.status = validStatus;
          existing.additionalDiscountPercent =
            typeof raw.additionalDiscountPercent === 'number'
              ? Math.max(0, Math.min(90, raw.additionalDiscountPercent))
              : existing.additionalDiscountPercent;
          existing.additionalDiscountAmount =
            typeof raw.additionalDiscountAmount === 'number'
              ? raw.additionalDiscountAmount
              : existing.additionalDiscountAmount;
          existing.gstTotal = typeof raw.gstTotal === 'number' ? raw.gstTotal : existing.gstTotal;
          existing.grandTotal = typeof raw.grandTotal === 'number' ? raw.grandTotal : existing.grandTotal;
          existing.dispatchCarrier = cleanStr(raw.dispatchCarrier ?? existing.dispatchCarrier, 80);
          existing.trackingNumber = cleanStr(raw.trackingNumber ?? existing.trackingNumber, 80);
          existing.estimatedDispatchDate = cleanStr(
            raw.estimatedDispatchDate ?? existing.estimatedDispatchDate,
            30
          );
          existing.notes = cleanStr(raw.notes ?? existing.notes, 500);
          existing.updatedAt = cleanStr(raw.updatedAt, 60) || nowIso;
          changed = true;
        }
      } else {
        const syncedOrder: StoredOrder = {
          id,
          orderNumber: cleanStr(raw.orderNumber, 40) || id,
          dealerId: cleanStr(raw.dealerId, 128),
          dealerCode: cleanStr(raw.dealerCode, 40),
          dealerCompany: cleanStr(raw.dealerCompany, 120) || 'Customer',
          dealerEmail: normalizeEmail(raw.dealerEmail) || '',
          poNumber: cleanStr(raw.poNumber, 60) || 'PO',
          projectRef: cleanStr(raw.projectRef, 120),
          requestedDeliveryDate: cleanStr(raw.requestedDeliveryDate, 30),
          paymentTerms: raw.paymentTerms === 'Net-60' ? 'Net-60' : 'Prepaid',
          paymentDeferred: raw.paymentDeferred !== false,
          status: validStatus,
          itemCount: Number(raw.itemCount) || 1,
          totalUnits: Number(raw.totalUnits) || 1,
          totalSqFt: Number(raw.totalSqFt) || 0,
          shadeSummary: cleanStr(raw.shadeSummary, 240),
          wholesaleTotal: Number(raw.wholesaleTotal) || 0,
          gst5Taxable: Number(raw.gst5Taxable) || 0,
          gst5Amount: Number(raw.gst5Amount) || 0,
          ...(typeof raw.gst9Taxable === 'number' ? { gst9Taxable: raw.gst9Taxable } : {}),
          ...(typeof raw.gst9Amount === 'number' ? { gst9Amount: raw.gst9Amount } : {}),
          gst18Taxable: Number(raw.gst18Taxable) || 0,
          gst18Amount: Number(raw.gst18Amount) || 0,
          gstTotal: Number(raw.gstTotal) || 0,
          grandTotal: Number(raw.grandTotal) || 0,
          totalWeightKg: Number(raw.totalWeightKg) || 0,
          chargeableWeightKg: Number(raw.chargeableWeightKg) || 0,
          transportCharge: Number(raw.transportCharge) || 0,
          summaryPreview: cleanStr(raw.summaryPreview, 240),
          shippingAddress: cleanStr(raw.shippingAddress, 300),
          notes: cleanStr(raw.notes, 500),
          dispatchCarrier: cleanStr(raw.dispatchCarrier, 80),
          trackingNumber: cleanStr(raw.trackingNumber, 80),
          estimatedDispatchDate: cleanStr(raw.estimatedDispatchDate, 30),
          crateCount: Number(raw.crateCount) || 0,
          items: Array.isArray(raw.items) ? raw.items : [],
          ...(raw.gstSlab ? { gstSlab: raw.gstSlab } : {}),
          ...(typeof raw.additionalDiscountPercent === 'number'
            ? { additionalDiscountPercent: Math.max(0, Math.min(90, raw.additionalDiscountPercent)) }
            : {}),
          ...(typeof raw.additionalDiscountAmount === 'number'
            ? { additionalDiscountAmount: raw.additionalDiscountAmount }
            : {}),
          ...(raw.quoteStatus ? { quoteStatus: raw.quoteStatus } : {}),
          ...(typeof raw.quoteAdditionalDiscountPercent === 'number'
            ? { quoteAdditionalDiscountPercent: Math.max(0, Math.min(90, raw.quoteAdditionalDiscountPercent)) }
            : {}),
          ...(typeof raw.manualCourierCharge === 'number' ? { manualCourierCharge: raw.manualCourierCharge } : {}),
          createdAt: cleanStr(raw.createdAt, 60) || nowIso,
          updatedAt: cleanStr(raw.updatedAt, 60) || nowIso,
        };
        store.orders.unshift(syncedOrder);
        changed = true;
      }
    }

    if (changed) {
      saveStore(store);
    }
    const orders = store.orders
      .map(serializeOrderSummary)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ orders });
  });

  app.patch('/api/admin/orders/:orderId', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    let order = store.orders.find((o) => o.id === req.params.orderId);
    if (!order && req.body?.orderSnapshot && typeof req.body.orderSnapshot === 'object') {
      const snap = req.body.orderSnapshot as Partial<StoredOrder>;
      const nowIso = new Date().toISOString();
      const snapshotOrder: StoredOrder = {
        id: cleanStr(req.params.orderId, 128),
        orderNumber: cleanStr(snap.orderNumber, 40) || cleanStr(req.params.orderId, 40),
        dealerId: cleanStr(snap.dealerId, 128),
        dealerCode: cleanStr(snap.dealerCode, 40),
        dealerCompany: cleanStr(snap.dealerCompany, 120) || 'Customer',
        dealerEmail: normalizeEmail(snap.dealerEmail) || '',
        poNumber: cleanStr(snap.poNumber, 60) || 'PO',
        projectRef: cleanStr(snap.projectRef, 120),
        requestedDeliveryDate: cleanStr(snap.requestedDeliveryDate, 30),
        paymentTerms: snap.paymentTerms === 'Net-60' ? 'Net-60' : 'Prepaid',
        paymentDeferred: true,
        status:
          snap.status === 'in_production' ||
          snap.status === 'quality_check' ||
          snap.status === 'dispatched' ||
          snap.status === 'delivered' ||
          snap.status === 'cancelled'
            ? snap.status
            : 'submitted',
        itemCount: Number(snap.itemCount) || 1,
        totalUnits: Number(snap.totalUnits) || 1,
        totalSqFt: Number(snap.totalSqFt) || 0,
        shadeSummary: cleanStr(snap.shadeSummary, 240),
        wholesaleTotal: Number(snap.wholesaleTotal) || 0,
        gst5Taxable: Number(snap.gst5Taxable) || 0,
        gst5Amount: Number(snap.gst5Amount) || 0,
        gst9Taxable: Number(snap.gst9Taxable) || 0,
        gst9Amount: Number(snap.gst9Amount) || 0,
        gst18Taxable: Number(snap.gst18Taxable) || 0,
        gst18Amount: Number(snap.gst18Amount) || 0,
        gstTotal: Number(snap.gstTotal) || 0,
        grandTotal: Number(snap.grandTotal) || Number(snap.wholesaleTotal) || 0,
        totalWeightKg: Number(snap.totalWeightKg) || 0,
        chargeableWeightKg: Number(snap.chargeableWeightKg) || 0,
        transportCharge: Number(snap.transportCharge) || 0,
        summaryPreview: cleanStr(snap.summaryPreview, 240) || 'Order',
        shippingAddress: cleanStr(snap.shippingAddress, 300) || 'Pending',
        notes: cleanStr(snap.notes, 500),
        dispatchCarrier: cleanStr(snap.dispatchCarrier, 80),
        trackingNumber: cleanStr(snap.trackingNumber, 80),
        estimatedDispatchDate: cleanStr(snap.estimatedDispatchDate, 30),
        crateCount: Number(snap.crateCount) || 0,
        gstSlab:
          snap.gstSlab === '5' || snap.gstSlab === '9' || snap.gstSlab === '18'
            ? snap.gstSlab
            : 'auto',
        additionalDiscountPercent: Number(snap.additionalDiscountPercent) || 0,
        additionalDiscountAmount: Number(snap.additionalDiscountAmount) || 0,
        items: [],
        createdAt: snap.createdAt || nowIso,
        updatedAt: nowIso,
      };
      store.orders.unshift(snapshotOrder);
      order = snapshotOrder;
    }
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const allowedStatuses: StoredOrder['status'][] = [
      'submitted',
      'in_production',
      'quality_check',
      'dispatched',
      'delivered',
      'cancelled',
    ];
    const nextStatus = req.body?.status ? (req.body.status as StoredOrder['status']) : order.status;
    if (!allowedStatuses.includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid order status' });
      return;
    }

    const now = new Date().toISOString();
    const previousStatus = order.status;
    order.status = nextStatus;

    if (previousStatus !== nextStatus) {
      const dealer = store.dealers.find((d) => d.uid === order.dealerId);
      const orderCommitment = order.grandTotal ?? order.wholesaleTotal;
      if (dealer) {
        if (previousStatus !== 'cancelled' && nextStatus === 'cancelled') {
          dealer.committedBalance = Math.max(
            0,
            Number((dealer.committedBalance - orderCommitment).toFixed(2))
          );
          dealer.updatedAt = now;
        } else if (previousStatus === 'cancelled' && nextStatus !== 'cancelled') {
          dealer.committedBalance = Number((dealer.committedBalance + orderCommitment).toFixed(2));
          dealer.updatedAt = now;
        }
      }
    }

    // Additional discount % application and financial recalculation (0–90% for admin flexibility)
    if (req.body?.additionalDiscountPercent !== undefined) {
      const discPercent = Math.max(0, Math.min(90, Number(req.body.additionalDiscountPercent) || 0));
      const previousGrand = order.grandTotal ?? order.wholesaleTotal;
      const wholesale = order.wholesaleTotal;

      let baseGst5Taxable = 0;
      let baseGst9Taxable = 0;
      let baseGst18Taxable = 0;

      if (order.items && order.items.length > 0) {
        for (const it of order.items) {
          const motorTax = Number(((it.motorUnitPrice || 0) * it.quantity).toFixed(2));
          const blindTax = Number(Math.max(0, it.lineTotal - motorTax).toFixed(2));
          if (it.blindGstRate === 5) baseGst5Taxable += blindTax;
          else if (it.blindGstRate === 9) baseGst9Taxable += blindTax;
          else baseGst18Taxable += blindTax;

          if (motorTax > 0 || (it.motorGstAmount || 0) > 0) {
            if (order.gstSlab === '9') baseGst9Taxable += motorTax;
            else baseGst18Taxable += motorTax;
          }
        }
      } else {
        const factor =
          wholesale > 0 && order.additionalDiscountAmount
            ? Math.max(0.001, (wholesale - order.additionalDiscountAmount) / wholesale)
            : 1;
        baseGst5Taxable = (order.gst5Taxable || 0) / factor;
        baseGst9Taxable = (order.gst9Taxable || 0) / factor;
        baseGst18Taxable = (order.gst18Taxable || 0) / factor;
      }

      const additionalDiscountAmount = Number(((wholesale * discPercent) / 100).toFixed(2));
      const scaleFactor =
        wholesale > 0 ? Math.max(0, wholesale - additionalDiscountAmount) / wholesale : 1;

      const gst5Taxable = Number((baseGst5Taxable * scaleFactor).toFixed(2));
      const gst5Amount = Number(((gst5Taxable * 5) / 100).toFixed(2));
      const gst9Taxable = Number((baseGst9Taxable * scaleFactor).toFixed(2));
      const gst9Amount = Number(((gst9Taxable * 9) / 100).toFixed(2));
      const gst18Taxable = Number((baseGst18Taxable * scaleFactor).toFixed(2));
      const gst18Amount = Number(((gst18Taxable * 18) / 100).toFixed(2));
      const gstTotal = Number((gst5Amount + gst9Amount + gst18Amount).toFixed(2));
      const grandTotal = Math.round(Number((wholesale - additionalDiscountAmount + gstTotal).toFixed(2)));

      order.additionalDiscountPercent = discPercent;
      order.additionalDiscountAmount = additionalDiscountAmount;
      order.gst5Taxable = gst5Taxable;
      order.gst5Amount = gst5Amount;
      order.gst9Taxable = gst9Taxable;
      order.gst9Amount = gst9Amount;
      order.gst18Taxable = gst18Taxable;
      order.gst18Amount = gst18Amount;
      order.gstTotal = gstTotal;
      order.grandTotal = grandTotal;

      if (order.status !== 'cancelled') {
        const dealer = store.dealers.find((d) => d.uid === order.dealerId);
        if (dealer) {
          const diff = Number((grandTotal - previousGrand).toFixed(2));
          dealer.committedBalance = Math.max(0, Number((dealer.committedBalance + diff).toFixed(2)));
          dealer.updatedAt = now;
        }
      }
    }

    if (typeof req.body?.dispatchCarrier === 'string') {
      order.dispatchCarrier = cleanStr(req.body.dispatchCarrier, 80);
    }
    if (typeof req.body?.trackingNumber === 'string') {
      order.trackingNumber = cleanStr(req.body.trackingNumber, 80);
    }
    if (typeof req.body?.estimatedDispatchDate === 'string') {
      order.estimatedDispatchDate = cleanStr(req.body.estimatedDispatchDate, 30);
    }
    if (req.body?.crateCount !== undefined) {
      const c = Number(req.body.crateCount);
      if (Number.isFinite(c) && c >= 0 && c <= 1000) order.crateCount = Math.round(c);
    }
    if (typeof req.body?.notes === 'string') {
      order.notes = cleanStr(req.body.notes, 500);
    }
    if (req.body?.manualCourierCharge === null) {
      delete order.manualCourierCharge;
    } else if (req.body?.manualCourierCharge !== undefined) {
      const mc = Number(req.body.manualCourierCharge);
      if (Number.isFinite(mc) && mc >= 0 && mc <= 100000) {
        order.manualCourierCharge = Number(mc.toFixed(2));
      }
    }
    if (
      req.body?.quoteStatus === 'none' ||
      req.body?.quoteStatus === 'pending_customer' ||
      req.body?.quoteStatus === 'accepted' ||
      req.body?.quoteStatus === 'rejected'
    ) {
      order.quoteStatus = req.body.quoteStatus;
    }
    if (req.body?.quoteAdditionalDiscountPercent !== undefined) {
      const qDisc = Number(req.body.quoteAdditionalDiscountPercent);
      if (Number.isFinite(qDisc) && qDisc >= 0 && qDisc <= 90) {
        order.quoteAdditionalDiscountPercent = Number(qDisc.toFixed(2));
      }
    }
    if (typeof req.body?.quoteMessage === 'string') {
      order.quoteMessage = cleanStr(req.body.quoteMessage, 300);
    }
    if (typeof req.body?.quoteSentAt === 'string') {
      order.quoteSentAt = cleanStr(req.body.quoteSentAt, 60);
    }
    order.updatedAt = now;

    const discountGranted =
      req.body?.additionalDiscountPercent !== undefined &&
      Number(req.body.additionalDiscountPercent) > 0;
    if (req.body?.notifyClient || discountGranted) {
      const title =
        cleanStr(req.body?.notificationTitle, 120) ||
        (discountGranted
          ? `Additional ${order.additionalDiscountPercent}% Trade Discount Offered!`
          : `Order ${order.orderNumber} updated`);
      const message =
        cleanStr(req.body?.notificationMessage, 400) ||
        (discountGranted
          ? `Admin applied ${order.additionalDiscountPercent}% additional discount (-₹${order.additionalDiscountAmount}). Revised Grand Total: ₹${order.grandTotal}.`
          : `Status changed to ${nextStatus}`);

      store.notifications.unshift({
        id: generateId('NTF'),
        dealerId: order.dealerId,
        orderId: order.id,
        orderNumber: order.orderNumber,
        status: nextStatus,
        title,
        message,
        read: false,
        createdAt: now,
      });
    }

    saveStore(store);
    res.json({ order: serializeOrderSummary(order) });
  });

  app.patch('/api/admin/orders/:orderId/attachment-review', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const orderId = cleanStr(req.params.orderId, 128);
    const order = store.orders.find((o) => o.id === orderId);
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const status = req.body?.status === 'unclear' ? 'unclear' : 'confirmed';
    const adminNote = cleanStr(req.body?.adminNote, 300);
    const now = new Date().toISOString();

    order.attachmentStatus = status;
    order.attachmentAdminNote = adminNote;
    order.updatedAt = now;

    if (store.orderAttachments?.[orderId]) {
      store.orderAttachments[orderId].status = status;
      store.orderAttachments[orderId].adminNote = adminNote;
      store.orderAttachments[orderId].updatedAt = now;
    }

    store.notifications.unshift({
      id: generateId('NTF'),
      dealerId: order.dealerId,
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      title:
        status === 'unclear'
          ? `Photo Clarification Needed — ${order.orderNumber}`
          : `Handwritten Sizes Confirmed — ${order.orderNumber}`,
      message:
        adminNote ||
        (status === 'unclear'
          ? 'Photo clear nahi hai — kripya Excel template me sizes dalein ya saaf photo dobara bhejein.'
          : 'Admin confirmed your handwritten size photo.'),
      read: false,
      createdAt: now,
    });

    saveStore(store);
    res.json({ order: serializeOrderSummary(order) });
  });

  app.get('/api/custom-products', requireAuth, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const all = (store.customProducts || []).map((p) => {
      if (p.id === 'customized-printed-blind') {
        return {
          ...p,
          name: 'Customized Blind',
          categoryLabel: 'Customized Blinds',
          description:
            'Bespoke custom photo-printed blind in Roller (₹230/sq.ft, optional pelmet +₹50/sq.ft) or Zebra (₹480/sq.ft, pelmet included), with photo upload and Left/Right control.',
          pricingModel: 'per_sqft',
          basePrice: 230,
          minChargeableSqFt: 12,
          fields: [
            {
              id: 'blind_type',
              label: 'Blind Style / Type',
              type: 'select',
              required: true,
              priceMode: 'per_sqft',
              options: [
                { label: 'Roller Blind', extraPrice: 0 },
                { label: 'Zebra Blind', extraPrice: 0 },
              ],
            },
            {
              id: 'pelmet_option',
              label: 'Pelmet Option',
              type: 'select',
              required: false,
              priceMode: 'per_sqft',
              options: [
                { label: 'Without Pelmet (Standard Open Roll)', extraPrice: 0 },
                { label: 'With Pelmet (Aluminium Matching Pelmet)', extraPrice: 50 },
              ],
            },
            {
              id: 'control_side',
              label: 'Control Side',
              type: 'select',
              required: true,
              options: [
                { label: 'Right Side Control', extraPrice: 0 },
                { label: 'Left Side Control', extraPrice: 0 },
              ],
            },
            {
              id: 'design_photo',
              label: 'Custom Design / Photo Upload',
              type: 'photo',
              required: false,
            },
            {
              id: 'mount_type',
              label: 'Mounting Type',
              type: 'select',
              required: false,
              options: [
                { label: 'Inside Window Frame', extraPrice: 0 },
                { label: 'Outside Window Frame / Wall', extraPrice: 0 },
              ],
            },
            {
              id: 'design_link',
              label: 'High-Res Artwork Link (Google Drive / WeTransfer)',
              type: 'link',
              required: false,
            },
            {
              id: 'custom_note',
              label: 'Cropping / Special Instructions',
              type: 'text',
              required: false,
            },
          ],
        };
      }
      return p;
    });
    const products = req.session?.role === 'admin' ? all : all.filter((p) => p.active);
    res.json({ products });
  });

  app.post('/api/admin/custom-products', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    if (!Array.isArray(store.customProducts)) store.customProducts = [];
    const rawId = cleanStr(req.body?.id, 80).replace(/[^a-zA-Z0-9_-]/g, '');
    const id = rawId || generateId('CP');
    const now = new Date().toISOString();
    const minWidthIn = Math.max(6, Math.min(400, Number(req.body?.minWidthIn) || 6));
    const maxWidthIn = Math.max(minWidthIn, Math.min(400, Number(req.body?.maxWidthIn) || 400));
    const minHeightIn = Math.max(0, Math.min(400, Number(req.body?.minHeightIn ?? 0) || 0));
    const maxHeightIn = Math.max(minHeightIn, Math.min(400, Number(req.body?.maxHeightIn ?? 400) || 400));
    const gstRaw = Number(req.body?.gstRate);
    const gstRate: 5 | 9 | 18 = gstRaw === 9 ? 9 : gstRaw === 5 ? 5 : 18;
    const pricingModel =
      req.body?.pricingModel === 'per_running_ft' || req.body?.pricingModel === 'per_unit'
        ? req.body.pricingModel
        : 'per_sqft';

    const existing = store.customProducts.find((p) => p.id === id);
    const product: StoredCustomProduct = {
      id,
      code: cleanStr(req.body?.code, 40).toUpperCase() || id.toUpperCase(),
      name: cleanStr(req.body?.name, 120) || 'Custom Product',
      categoryLabel: cleanStr(req.body?.categoryLabel, 60) || 'Custom Line',
      description: cleanStr(req.body?.description, 400),
      pricingModel,
      basePrice: Math.max(0, Math.min(1000000, Number(req.body?.basePrice) || 0)),
      minChargeableSqFt: Math.max(0, Math.min(1000, Number(req.body?.minChargeableSqFt) || 0)),
      minWidthIn,
      maxWidthIn,
      minHeightIn,
      maxHeightIn,
      allowHeightZero: Boolean(req.body?.allowHeightZero || minHeightIn === 0),
      gstRate,
      moq: Math.max(1, Math.min(100, Math.round(Number(req.body?.moq) || 1))),
      active: req.body?.active !== false,
      fields: Array.isArray(req.body?.fields) ? req.body.fields.slice(0, 25) : [],
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    const idx = store.customProducts.findIndex((p) => p.id === id);
    if (idx >= 0) store.customProducts[idx] = product;
    else store.customProducts.unshift(product);

    saveStore(store);
    res.json({ product });
  });

  app.delete('/api/admin/custom-products/:productId', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const id = cleanStr(req.params.productId, 80);
    store.customProducts = (store.customProducts || []).filter((p) => p.id !== id);
    saveStore(store);
    res.json({ ok: true });
  });

  app.delete('/api/admin/dealers/:dealerId', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const reqIdOrCode = cleanStr(req.params.dealerId, 128);
    const targetCode = cleanStr(req.body?.dealerCode, 40).toUpperCase();
    const targetEmail = normalizeEmail(req.body?.email);

    const initialLen = store.dealers.length;
    store.dealers = store.dealers.filter(
      (d) =>
        d.uid !== reqIdOrCode &&
        (!targetCode || d.dealerCode.toUpperCase() !== targetCode) &&
        (!targetEmail || normalizeEmail(d.email) !== targetEmail)
    );

    store.notifications = store.notifications.filter(
      (n) => n.dealerId !== reqIdOrCode && (!targetCode || n.orderNumber !== targetCode)
    );

    saveStore(store);
    res.json({ ok: true, deleted: initialLen - store.dealers.length });
  });

  app.get('/api/admin/dealers', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const dealers = store.dealers
      .map(sanitizeDealer)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ dealers });
  });

  // Sales Lead Capture endpoint (authenticated via Firebase ID token or onboarding session token)
  app.post('/api/auth/dealer/capture-contact', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const session = bearer ? verifySessionToken(bearer) : null;
    let fbUid: string | null = null;
    let fbEmail: string | null = null;
    let fbName = '';
    if (bearer && !session && firebaseProjectId) {
      try {
        const decoded = await verifyFirebaseIdToken(bearer, firebaseProjectId);
        if (decoded.email_verified) {
          fbUid = decoded.uid;
          fbEmail = normalizeEmail(decoded.email);
          fbName = cleanStr((decoded as { name?: string }).name, 100);
        }
      } catch {
        // invalid token
      }
    }
    if (!session && !fbUid) {
      res.status(401).json({ error: 'Valid login session is required.' });
      return;
    }

    const email = normalizeEmail(fbEmail || session?.email || req.body?.email);
    if (!email) {
      res.status(400).json({ error: 'Valid email address is required.' });
      return;
    }
    const rawPhone = cleanStr(req.body?.phone, 20);
    const phone = rawPhone ? normalizePhone(rawPhone) || '' : '';
    if (rawPhone && !phone) {
      res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
      return;
    }
    const store = loadStore();
    if (isAdminEmailAllowed(email, store)) {
      res.json({ ok: true, skipped: 'admin' });
      return;
    }
    const rawSource = cleanStr(req.body?.source, 20);
    const source: StoredCustomerLead['source'] =
      rawSource === 'otp' || rawSource === 'firm_setup' ? rawSource : 'google';
    const rawStatus = cleanStr(req.body?.status, 20);
    const status: 'new' | 'registered' = rawStatus === 'registered' ? 'registered' : 'new';
    const saved = upsertServerCustomerLead(store, {
      uid: fbUid || undefined,
      email,
      phone,
      contactName: cleanStr(req.body?.contactName, 100) || fbName,
      companyName: cleanStr(req.body?.companyName, 120),
      dealerCode: cleanStr(req.body?.dealerCode, 40).toUpperCase(),
      source,
      status,
    });
    if (saved.isNew || (phone && saved.phoneAdded)) {
      void sendAdminNewLeadEmail(saved.lead, store);
    }
    res.json({ ok: true, lead: saved.lead });
  });

  app.get('/api/admin/leads', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const leads = (store.customerLeads || [])
      .slice()
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    res.json({ leads });
  });

  app.patch('/api/admin/leads/:leadId', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const leadId = cleanStr(req.params.leadId, 128);
    const store = loadStore();
    const leads = store.customerLeads || [];
    const target = leads.find((l) => l.id === leadId);
    if (!target) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    const rawStatus = cleanStr(req.body?.status, 20);
    if (rawStatus === 'new' || rawStatus === 'contacted' || rawStatus === 'registered') {
      target.status = rawStatus;
    }
    if (typeof req.body?.notes === 'string') {
      target.notes = cleanStr(req.body.notes, 300);
    }
    if (typeof req.body?.contactName === 'string') {
      target.contactName = cleanStr(req.body.contactName, 100);
    }
    if (typeof req.body?.companyName === 'string') {
      target.companyName = cleanStr(req.body.companyName, 120);
    }
    if (typeof req.body?.phone === 'string') {
      const normalized = normalizePhone(req.body.phone);
      target.phone = normalized ?? req.body.phone.replace(/\D/g, '').slice(0, 15);
    }
    target.updatedAt = new Date().toISOString();
    saveStore(store);
    res.json({ ok: true, lead: target });
  });

  app.delete('/api/admin/leads/:leadId', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const leadId = cleanStr(req.params.leadId, 128);
    const store = loadStore();
    const before = (store.customerLeads || []).length;
    store.customerLeads = (store.customerLeads || []).filter((l) => l.id !== leadId);
    saveStore(store);
    res.json({ ok: true, deleted: before - store.customerLeads.length });
  });

  // Two-way permanent sync: hydrate Express store from Cloud Firestore dealers so OTP logins never lose customer records after container restarts
  app.post('/api/admin/dealers/sync', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const incomingList = Array.isArray(req.body?.dealers) ? req.body.dealers.slice(0, 500) : [];
    const store = loadStore();
    const nowIso = new Date().toISOString();
    let changed = false;

    for (const raw of incomingList) {
      if (!raw || typeof raw !== 'object') continue;
      const snap = raw as Partial<StoredDealer>;
      const code = cleanStr(snap.dealerCode, 40).toUpperCase();
      const uid = cleanStr(snap.uid, 128);
      if (!code && !uid) continue;

      const phone = normalizePhone(snap.phone) || '';
      const email = normalizeEmail(snap.email) || '';
      const incomingPhones: DealerPhoneMember[] = Array.isArray(snap.authorizedPhones)
        ? snap.authorizedPhones
            .map((p) => {
              const norm = normalizePhone(p?.phone);
              if (!norm) return null;
              return {
                phone: norm,
                name: cleanStr(p?.name, 80) || 'Primary',
                role: (p?.role === 'team' ? 'team' : 'primary') as 'primary' | 'team',
                addedAt: cleanStr(p?.addedAt, 60) || nowIso,
              };
            })
            .filter((p): p is DealerPhoneMember => Boolean(p))
        : [];
      if (phone && !incomingPhones.some((p) => p.phone === phone)) {
        incomingPhones.unshift({
          phone,
          name: cleanStr(snap.contactName, 80) || cleanStr(snap.companyName, 80) || 'Primary',
          role: 'primary',
          addedAt: nowIso,
        });
      }

      const incomingEmails: DealerEmailMember[] = Array.isArray(snap.authorizedEmails)
        ? snap.authorizedEmails
            .map((e) => {
              const norm = normalizeEmail(e?.email);
              if (!norm) return null;
              return {
                email: norm,
                name: cleanStr(e?.name, 80) || 'Primary',
                role: (e?.role === 'team' ? 'team' : 'primary') as 'primary' | 'team',
                addedAt: cleanStr(e?.addedAt, 60) || nowIso,
              };
            })
            .filter((e): e is DealerEmailMember => Boolean(e))
        : [];
      if (email && !incomingEmails.some((e) => e.email === email)) {
        incomingEmails.unshift({
          email,
          name: cleanStr(snap.contactName, 80) || cleanStr(snap.companyName, 80) || 'Primary',
          role: 'primary',
          addedAt: nowIso,
        });
      }

      const existing =
        (uid ? store.dealers.find((d) => d.uid === uid) : undefined) ||
        (code ? store.dealers.find((d) => d.dealerCode.toUpperCase() === code) : undefined) ||
        (phone ? findDealerByPhone(store, phone) : undefined) ||
        (email ? findDealerByEmail(store, email) : undefined);

      if (existing) {
        const fsUpdated = Date.parse(String(snap.updatedAt || '')) || 0;
        const localUpdated = Date.parse(String(existing.updatedAt || '')) || 0;
        if (uid && !uid.startsWith('dealer-') && existing.uid.startsWith('dealer-')) {
          existing.uid = uid;
          changed = true;
        }
        const seenPhones = new Set((existing.authorizedPhones || []).map((p) => p.phone));
        for (const p of incomingPhones) {
          if (!seenPhones.has(p.phone)) {
            existing.authorizedPhones = [...(existing.authorizedPhones || []), p];
            seenPhones.add(p.phone);
            changed = true;
          }
        }
        const seenEmails = new Set((existing.authorizedEmails || []).map((e) => normalizeEmail(e.email)));
        for (const e of incomingEmails) {
          if (!seenEmails.has(e.email)) {
            existing.authorizedEmails = [...(existing.authorizedEmails || []), e];
            seenEmails.add(e.email);
            changed = true;
          }
        }
        if (!existing.phone && phone) {
          existing.phone = phone;
          changed = true;
        }
        if (!existing.email && email) {
          existing.email = email;
          changed = true;
        }
        if (fsUpdated > localUpdated) {
          existing.companyName = cleanStr(snap.companyName, 120) || existing.companyName;
          existing.contactName = cleanStr(snap.contactName, 100) || existing.contactName;
          existing.tradeLicenseId = cleanStr(snap.tradeLicenseId, 60) || existing.tradeLicenseId;
          existing.shippingAddress = cleanStr(snap.shippingAddress, 300) || existing.shippingAddress;
          if (Array.isArray(snap.savedAddresses) && snap.savedAddresses.length > 0) {
            existing.savedAddresses = snap.savedAddresses.slice(0, 15);
          }
          if (
            snap.accountStatus === 'approved' ||
            snap.accountStatus === 'review' ||
            snap.accountStatus === 'suspended'
          ) {
            existing.accountStatus = snap.accountStatus;
          }
          if (snap.paymentTerms === 'Net-60' || snap.paymentTerms === 'Prepaid') {
            existing.paymentTerms = snap.paymentTerms;
          }
          if (
            snap.tier === 'Trade Preferred' ||
            snap.tier === 'Commercial Partner' ||
            snap.tier === 'Trade Standard'
          ) {
            existing.tier = snap.tier;
          }
          if (typeof snap.discountPercent === 'number' && Number.isFinite(snap.discountPercent)) {
            existing.discountPercent = Math.max(0, Math.min(90, snap.discountPercent));
          }
          if (snap.gstSlab === 'auto' || snap.gstSlab === '5' || snap.gstSlab === '9' || snap.gstSlab === '18') {
            existing.gstSlab = snap.gstSlab;
          }
          if (typeof snap.defaultCourierCharge === 'number' && Number.isFinite(snap.defaultCourierCharge)) {
            existing.defaultCourierCharge = Math.max(0, Math.min(100000, snap.defaultCourierCharge));
          } else if (snap.defaultCourierCharge === undefined) {
            delete existing.defaultCourierCharge;
          }
          const snapAllowed = sanitizeServerAllowedCatalogs(snap.allowedCatalogs);
          if (snapAllowed !== undefined) {
            existing.allowedCatalogs = snapAllowed;
          } else if (snap.allowedCatalogs === undefined) {
            delete existing.allowedCatalogs;
          }
          existing.updatedAt = cleanStr(snap.updatedAt, 60) || nowIso;
          changed = true;
        }
      } else {
        const { salt, hash } = hashPassword(crypto.randomBytes(16).toString('hex'));
        store.dealers.unshift({
          uid: uid || `dealer-${code}`,
          dealerCode: code,
          passwordSalt: salt,
          passwordHash: hash,
          companyName: cleanStr(snap.companyName, 120) || `Firm ${code}`,
          contactName: cleanStr(snap.contactName, 100) || 'Primary Buyer',
          email,
          phone,
          authorizedPhones: incomingPhones,
          authorizedEmails: incomingEmails,
          tradeLicenseId: cleanStr(snap.tradeLicenseId, 60),
          shippingAddress: cleanStr(snap.shippingAddress, 300),
          ...(Array.isArray(snap.savedAddresses) && snap.savedAddresses.length > 0
            ? { savedAddresses: snap.savedAddresses.slice(0, 15) }
            : {}),
          accountStatus:
            snap.accountStatus === 'approved' || snap.accountStatus === 'suspended'
              ? snap.accountStatus
              : 'review',
          paymentTerms: snap.paymentTerms === 'Net-60' ? 'Net-60' : 'Prepaid',
          creditLimit: Number(snap.creditLimit) || 0,
          committedBalance: Number(snap.committedBalance) || 0,
          tier:
            snap.tier === 'Trade Preferred' || snap.tier === 'Commercial Partner'
              ? snap.tier
              : 'Trade Standard',
          discountPercent: Math.max(0, Math.min(90, Number(snap.discountPercent) || 0)),
          gstSlab:
            snap.gstSlab === '5' || snap.gstSlab === '9' || snap.gstSlab === '18'
              ? snap.gstSlab
              : 'auto',
          ...(typeof snap.defaultCourierCharge === 'number' && Number.isFinite(snap.defaultCourierCharge)
            ? { defaultCourierCharge: Math.max(0, Math.min(100000, snap.defaultCourierCharge)) }
            : {}),
          ...(sanitizeServerAllowedCatalogs(snap.allowedCatalogs) !== undefined
            ? { allowedCatalogs: sanitizeServerAllowedCatalogs(snap.allowedCatalogs) }
            : {}),
          createdAt: cleanStr(snap.createdAt, 60) || nowIso,
          updatedAt: cleanStr(snap.updatedAt, 60) || nowIso,
        });
        changed = true;
      }
    }

    if (changed) {
      saveStore(store);
    }

    const dealers = store.dealers
      .map(sanitizeDealer)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ dealers, syncedCount: incomingList.length });
  });

  app.post('/api/admin/dealers', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const dealerCode = cleanStr(req.body?.dealerCode, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const companyName = cleanStr(req.body?.companyName, 120) || `Firm ${dealerCode}`;
    const contactName = cleanStr(req.body?.contactName, 100);
    const email = cleanStr(req.body?.email, 150);
    const initialPhone = normalizePhone(req.body?.phone || req.body?.initialPhone);
    const tradeLicenseId = cleanStr(req.body?.tradeLicenseId, 60);
    const shippingAddress = cleanStr(req.body?.shippingAddress, 300);
    const paymentTerms =
      req.body?.paymentTerms === 'Net-60' ? 'Net-60' : 'Prepaid';
    const tier =
      req.body?.tier === 'Trade Preferred' || req.body?.tier === 'Commercial Partner'
        ? req.body.tier
        : 'Trade Standard';
    const creditLimit = Math.max(0, Math.min(10000000, Number(req.body?.creditLimit) || 0));
    const rawDiscount = req.body?.discountPercent;
    const parsedDiscount =
      rawDiscount !== undefined && rawDiscount !== '' && Number.isFinite(Number(rawDiscount))
        ? Math.max(0, Math.min(90, Number(Number(rawDiscount).toFixed(2))))
        : getDefaultDiscountForDealerCode(dealerCode);
    const gstSlab =
      req.body?.gstSlab === '5' || req.body?.gstSlab === '9' || req.body?.gstSlab === '18'
        ? req.body.gstSlab
        : 'auto';
    const initialAllowedCatalogs = sanitizeServerAllowedCatalogs(req.body?.allowedCatalogs);

    if (dealerCode.length < 3) {
      res.status(400).json({ error: 'Unique code (min 3 characters) is required.' });
      return;
    }

    if (store.dealers.some((d) => d.dealerCode.toUpperCase() === dealerCode)) {
      res.status(409).json({ error: `Dealer code ${dealerCode} is already assigned.` });
      return;
    }

    if (
      initialPhone &&
      store.dealers.some((d) => (d.authorizedPhones || []).some((p) => p.phone === initialPhone))
    ) {
      res.status(409).json({ error: 'That mobile number is already assigned to another firm.' });
      return;
    }

    const now = new Date().toISOString();
    const initialEmail = normalizeEmail(email);
    if (
      initialEmail &&
      store.dealers.some((d) =>
        (d.authorizedEmails || []).some((e) => normalizeEmail(e.email) === initialEmail)
      )
    ) {
      res.status(409).json({ error: 'That email address is already assigned to another firm.' });
      return;
    }
    const { salt, hash } = hashPassword(crypto.randomBytes(16).toString('hex'));
    const newDealer: StoredDealer = {
      uid: `dealer-${dealerCode}`,
      dealerCode,
      passwordSalt: salt,
      passwordHash: hash,
      companyName,
      contactName: contactName || companyName,
      email: initialEmail || email,
      phone: initialPhone || '',
      authorizedPhones: initialPhone
        ? [{ phone: initialPhone, name: contactName || companyName, role: 'primary', addedAt: now }]
        : [],
      authorizedEmails: initialEmail
        ? [{ email: initialEmail, name: contactName || companyName, role: 'primary', addedAt: now }]
        : [],
      tradeLicenseId: tradeLicenseId || `SSG-${dealerCode}`,
      shippingAddress: shippingAddress || 'Receiving Warehouse Pending',
      accountStatus: 'approved',
      paymentTerms,
      creditLimit,
      committedBalance: 0,
      tier,
      discountPercent: parsedDiscount,
      gstSlab,
      ...(initialAllowedCatalogs !== undefined ? { allowedCatalogs: initialAllowedCatalogs } : {}),
      createdAt: now,
      updatedAt: now,
    };

    store.dealers.unshift(newDealer);
    saveStore(store);
    res.status(201).json({ dealer: sanitizeDealer(newDealer) });
  });

  app.patch('/api/admin/dealers/:dealerId', requireAuth, requireAdmin, async (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const reqIdOrCode = cleanStr(req.params.dealerId, 128);
    let dealer =
      store.dealers.find((d) => d.uid === reqIdOrCode) ||
      store.dealers.find((d) => d.dealerCode.toUpperCase() === reqIdOrCode.toUpperCase());

    if (!dealer && req.body?.dealerSnapshot && typeof req.body.dealerSnapshot === 'object') {
      const snap = req.body.dealerSnapshot as Partial<StoredDealer>;
      const code = cleanStr(snap.dealerCode, 40).toUpperCase() || reqIdOrCode;
      const nowIso = new Date().toISOString();
      const { salt, hash } = hashPassword(crypto.randomBytes(16).toString('hex'));
      const snapshotDealer: StoredDealer = {
        uid: reqIdOrCode,
        dealerCode: code,
        passwordSalt: salt,
        passwordHash: hash,
        companyName: cleanStr(snap.companyName, 120) || `Firm ${code}`,
        contactName: cleanStr(snap.contactName, 100) || 'Primary Buyer',
        email: normalizeEmail(snap.email) || '',
        phone: normalizePhone(snap.phone) || '',
        authorizedPhones: Array.isArray(snap.authorizedPhones) ? snap.authorizedPhones : [],
        authorizedEmails: Array.isArray(snap.authorizedEmails) ? snap.authorizedEmails : [],
        tradeLicenseId: cleanStr(snap.tradeLicenseId, 60),
        shippingAddress: cleanStr(snap.shippingAddress, 300),
        accountStatus:
          snap.accountStatus === 'approved' || snap.accountStatus === 'suspended'
            ? snap.accountStatus
            : 'review',
        paymentTerms: snap.paymentTerms === 'Net-60' ? 'Net-60' : 'Prepaid',
        creditLimit: Number(snap.creditLimit) || 0,
        committedBalance: Number(snap.committedBalance) || 0,
        tier:
          snap.tier === 'Trade Preferred' || snap.tier === 'Commercial Partner'
            ? snap.tier
            : 'Trade Standard',
        discountPercent: Number(snap.discountPercent) || 0,
        gstSlab:
          snap.gstSlab === '5' || snap.gstSlab === '9' || snap.gstSlab === '18'
            ? snap.gstSlab
            : 'auto',
        ...(sanitizeServerAllowedCatalogs(snap.allowedCatalogs) !== undefined
          ? { allowedCatalogs: sanitizeServerAllowedCatalogs(snap.allowedCatalogs) }
          : {}),
        createdAt: snap.createdAt || nowIso,
        updatedAt: nowIso,
      };
      store.dealers.unshift(snapshotDealer);
      dealer = snapshotDealer;
    }

    if (!dealer) {
      res.status(404).json({ error: 'Dealer account not found' });
      return;
    }

    const previousStatus = dealer.accountStatus;
    const now = new Date().toISOString();

    if (
      req.body?.accountStatus === 'approved' ||
      req.body?.accountStatus === 'review' ||
      req.body?.accountStatus === 'suspended'
    ) {
      dealer.accountStatus = req.body.accountStatus;
      if (req.body.accountStatus === 'approved') {
        dealer.approvalRequestId = undefined;
        dealer.approvedAt = now;
        dealer.approvedBy = req.session?.email || BOOTSTRAPPED_ADMIN_EMAIL;
      }
    }
    if (typeof req.body?.tradeLicenseId === 'string' && req.body.tradeLicenseId.trim().length >= 3) {
      dealer.tradeLicenseId = cleanStr(req.body.tradeLicenseId, 60).toUpperCase();
    }
    if (typeof req.body?.shippingAddress === 'string' && req.body.shippingAddress.trim().length >= 4) {
      dealer.shippingAddress = cleanStr(req.body.shippingAddress, 300);
    }
    if (
      req.body?.paymentTerms === 'Net-60' ||
      req.body?.paymentTerms === 'Prepaid'
    ) {
      dealer.paymentTerms = req.body.paymentTerms;
    }
    if (
      req.body?.tier === 'Trade Standard' ||
      req.body?.tier === 'Trade Preferred' ||
      req.body?.tier === 'Commercial Partner'
    ) {
      dealer.tier = req.body.tier;
    }
    if (req.body?.creditLimit !== undefined) {
      const cl = Number(req.body.creditLimit);
      if (Number.isFinite(cl) && cl >= 0 && cl <= 10000000) {
        dealer.creditLimit = cl;
      }
    }
    if (req.body?.discountPercent !== undefined) {
      const dp = Number(req.body.discountPercent);
      if (Number.isFinite(dp) && dp >= 0 && dp <= 90) {
        dealer.discountPercent = Number(dp.toFixed(2));
      }
    }
    if (
      req.body?.gstSlab === '5' ||
      req.body?.gstSlab === '9' ||
      req.body?.gstSlab === '18' ||
      req.body?.gstSlab === 'auto'
    ) {
      dealer.gstSlab = req.body.gstSlab;
    }
    if (req.body?.defaultCourierCharge === null) {
      delete dealer.defaultCourierCharge;
    } else if (req.body?.defaultCourierCharge !== undefined) {
      const cc = Number(req.body.defaultCourierCharge);
      if (Number.isFinite(cc) && cc >= 0 && cc <= 100000) {
        dealer.defaultCourierCharge = Number(cc.toFixed(2));
      }
    }
    if (req.body?.allowedCatalogs === null) {
      delete dealer.allowedCatalogs;
    } else if (Array.isArray(req.body?.allowedCatalogs)) {
      dealer.allowedCatalogs = sanitizeServerAllowedCatalogs(req.body.allowedCatalogs) || [];
    }
    if (typeof req.body?.newPassword === 'string' && req.body.newPassword.length >= 4) {
      const { salt, hash } = hashPassword(req.body.newPassword.slice(0, 128));
      dealer.passwordSalt = salt;
      dealer.passwordHash = hash;
    }
    dealer.updatedAt = now;

    const newlyApproved = previousStatus !== 'approved' && dealer.accountStatus === 'approved';
    if (newlyApproved) {
      store.notifications.unshift({
        id: generateId('NTF'),
        dealerId: dealer.uid,
        orderId: dealer.uid,
        orderNumber: dealer.dealerCode,
        status: 'submitted',
        title: 'Account Approved — Ready to Order',
        message: `Your account for ${dealer.companyName} (${dealer.dealerCode}) has been approved by SSG Admin. You can now log in and place orders.`,
        read: false,
        createdAt: now,
      });
    }

    // Keep any matching duplicate code entries in Express synchronized
    for (const d of store.dealers) {
      if (d.uid !== dealer.uid && d.dealerCode.toUpperCase() === dealer.dealerCode.toUpperCase()) {
        d.accountStatus = dealer.accountStatus;
        d.discountPercent = dealer.discountPercent;
        d.tier = dealer.tier;
        d.gstSlab = dealer.gstSlab;
        if (dealer.allowedCatalogs !== undefined) {
          d.allowedCatalogs = [...dealer.allowedCatalogs];
        } else {
          delete d.allowedCatalogs;
        }
        d.approvedAt = dealer.approvedAt;
        d.approvedBy = dealer.approvedBy;
        d.updatedAt = now;
      }
    }

    saveStore(store);

    if (newlyApproved) {
      await sendCustomerApprovedEmail(dealer, getPublicBaseUrl(req));
    }

    res.json({ dealer: sanitizeDealer(dealer) });
  });

  // Admin Mobile Allowlist Management
  app.get('/api/admin/allowed-phones', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    const store = loadStore();
    res.json({ phones: getAdminPhoneAllowlist(store) });
  });

  app.post('/api/admin/allowed-phones', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const phone = normalizePhone(req.body?.phone);
    const label = cleanStr(req.body?.label, 80) || 'Authorized Admin';
    if (!phone) {
      res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
      return;
    }

    const store = loadStore();
    const list = getAdminPhoneAllowlist(store);
    if (list.some((entry) => entry.phone === phone)) {
      res.status(409).json({ error: 'This mobile number is already in the Admin allowlist.' });
      return;
    }

    const now = new Date().toISOString();
    store.adminPhones = [
      ...(store.adminPhones || []),
      { phone, label, addedAt: now },
    ];
    saveStore(store);
    res.status(201).json({ phones: getAdminPhoneAllowlist(store) });
  });

  app.delete('/api/admin/allowed-phones/:phone', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const phone = normalizePhone(req.params.phone);
    if (!phone) {
      res.status(400).json({ error: 'Invalid mobile number.' });
      return;
    }
    const store = loadStore();
    const existing = getAdminPhoneAllowlist(store).find((entry) => entry.phone === phone);
    if (!existing) {
      res.status(404).json({ error: 'Mobile number not found in Admin allowlist.' });
      return;
    }
    if (existing.source === 'env') {
      res.status(400).json({
        error: 'Numbers configured in ADMIN_MOBILE_NUMBERS secret must be updated in Environment Secrets.',
      });
      return;
    }
    store.adminPhones = (store.adminPhones || []).filter((entry) => normalizePhone(entry.phone) !== phone);
    saveStore(store);
    res.json({ phones: getAdminPhoneAllowlist(store) });
  });

  // Admin Email Allowlist Management
  app.get('/api/admin/allowed-emails', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    const store = loadStore();
    res.json({ emails: getAdminEmailAllowlist(store) });
  });

  app.post('/api/admin/allowed-emails', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const email = normalizeEmail(req.body?.email);
    const label = cleanStr(req.body?.label, 80) || 'Authorized Admin';
    if (!email) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const store = loadStore();
    const list = getAdminEmailAllowlist(store);
    if (list.some((entry) => entry.email === email)) {
      res.status(409).json({ error: 'This email address is already in the Admin allowlist.' });
      return;
    }

    const now = new Date().toISOString();
    store.adminEmails = [
      ...(store.adminEmails || []),
      { email, label, addedAt: now },
    ];
    saveStore(store);
    res.status(201).json({ emails: getAdminEmailAllowlist(store) });
  });

  app.delete('/api/admin/allowed-emails/:email', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const email = normalizeEmail(decodeURIComponent(req.params.email));
    if (!email) {
      res.status(400).json({ error: 'Invalid email address.' });
      return;
    }
    const store = loadStore();
    const existing = getAdminEmailAllowlist(store).find((entry) => entry.email === email);
    if (!existing) {
      res.status(404).json({ error: 'Email address not found in Admin allowlist.' });
      return;
    }
    if (existing.source === 'bootstrap' || existing.source === 'env') {
      res.status(400).json({
        error:
          existing.source === 'bootstrap'
            ? 'Primary system owner email cannot be removed.'
            : 'Emails configured in ADMIN_EMAILS secret must be updated in Environment Secrets.',
      });
      return;
    }
    store.adminEmails = (store.adminEmails || []).filter((entry) => normalizeEmail(entry.email) !== email);
    saveStore(store);
    res.json({ emails: getAdminEmailAllowlist(store) });
  });

  app.post('/api/admin/sync-allowed-emails', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const incoming = Array.isArray(req.body?.emails) ? req.body.emails : [];
    const store = loadStore();
    const now = new Date().toISOString();
    const existingSet = new Set(getAdminEmailAllowlist(store).map((e) => e.email));
    const additions: { email: string; label: string; addedAt: string }[] = [];
    for (const item of incoming) {
      const email = normalizeEmail(item?.email);
      if (!email || existingSet.has(email)) continue;
      existingSet.add(email);
      additions.push({
        email,
        label: cleanStr(item?.label, 80) || 'Authorized Admin',
        addedAt: cleanStr(item?.addedAt, 60) || now,
      });
    }
    if (additions.length > 0) {
      store.adminEmails = [...(store.adminEmails || []), ...additions];
      saveStore(store);
    }
    res.json({ emails: getAdminEmailAllowlist(store) });
  });

  app.get('/api/admin/email-status', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    const configured = isEmailTransportConfigured();
    res.json({
      configured,
      mode: configured ? 'smtp_or_resend' : 'in_app_only',
    });
  });

  // Freight Weight & Transport Charge Rules
  app.get('/api/transport-settings', requireAuth, (_req: AuthedRequest, res: Response) => {
    const store = loadStore();
    res.json({ transportSettings: sanitizeTransportSettings(store.transportSettings) });
  });

  app.patch('/api/admin/transport-settings', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const updated = sanitizeTransportSettings({
      ...store.transportSettings,
      woodenGramsPerSqFt: req.body?.woodenGramsPerSqFt,
      romanGramsPerSqFt: req.body?.romanGramsPerSqFt,
      rollerGramsPerSqFt: req.body?.rollerGramsPerSqFt,
      zebraGramsPerSqFt: req.body?.zebraGramsPerSqFt,
      ratePerKg: req.body?.ratePerKg,
      outOfGujaratRatePerKg: req.body?.outOfGujaratRatePerKg,
      minimumCharge: req.body?.minimumCharge,
    });
    store.transportSettings = updated;
    saveStore(store);
    res.json({ transportSettings: updated });
  });

  // Catalogue Shade Image Mapping & Serving
  app.get('/api/shade-images', requireAuth, (_req: AuthedRequest, res: Response) => {
    const store = loadStore();
    res.json({ images: store.shadeImages || {} });
  });

  app.get('/api/shade-images/:fileName', (req: Request, res: Response) => {
    const rawName = String(req.params.fileName || '');
    if (!/^[a-zA-Z0-9._-]+$/.test(rawName)) {
      res.status(400).send('Invalid file name');
      return;
    }
    const targetPath = path.resolve(SHADE_IMAGES_DIR, rawName);
    if (!targetPath.startsWith(SHADE_IMAGES_DIR + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).send('Not found');
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(targetPath);
  });

  app.post('/api/admin/shade-images', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0 || rawItems.length > 50) {
      res.status(400).json({ error: 'Provide between 1 and 50 shade images per upload batch.' });
      return;
    }

    if (!fs.existsSync(SHADE_IMAGES_DIR)) {
      fs.mkdirSync(SHADE_IMAGES_DIR, { recursive: true });
    }

    const store = loadStore();
    if (!store.shadeImages) store.shadeImages = {};
    const mimeToExt: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/gif': 'gif',
    };

    let savedCount = 0;
    for (const entry of rawItems) {
      const codeRaw = cleanStr(entry?.code, 60).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      const dataUrl = typeof entry?.dataUrl === 'string' ? entry.dataUrl.trim() : '';
      if (!codeRaw || !dataUrl) continue;

      const match = /^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl);
      if (!match) continue;
      const mime = match[1].toLowerCase();
      const ext = mimeToExt[mime];
      if (!ext) continue;
      const buf = Buffer.from(match[2], 'base64');
      if (buf.length === 0 || buf.length > 4 * 1024 * 1024) continue;

      const oldUrl = store.shadeImages[codeRaw];
      if (oldUrl && oldUrl.startsWith('/api/shade-images/')) {
        const oldFile = oldUrl.slice('/api/shade-images/'.length);
        if (/^[a-zA-Z0-9._-]+$/.test(oldFile)) {
          const oldPath = path.resolve(SHADE_IMAGES_DIR, oldFile);
          if (oldPath.startsWith(SHADE_IMAGES_DIR + path.sep) && fs.existsSync(oldPath)) {
            try {
              fs.unlinkSync(oldPath);
            } catch {
              // Ignore unlink failure
            }
          }
        }
      }

      const fileName = `${codeRaw}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.${ext}`;
      fs.writeFileSync(path.resolve(SHADE_IMAGES_DIR, fileName), buf);
      store.shadeImages[codeRaw] = `/api/shade-images/${fileName}`;
      savedCount += 1;
    }

    if (savedCount === 0) {
      res.status(400).json({ error: 'No valid images (JPG/PNG/WebP under 4 MB) were found.' });
      return;
    }

    saveStore(store);
    res.json({ savedCount, images: store.shadeImages });
  });

  app.delete('/api/admin/shade-images/:code', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const codeRaw = cleanStr(decodeURIComponent(req.params.code), 60)
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    if (!codeRaw) {
      res.status(400).json({ error: 'Invalid shade code.' });
      return;
    }
    const store = loadStore();
    if (!store.shadeImages || !store.shadeImages[codeRaw]) {
      res.status(404).json({ error: 'Shade image not found.' });
      return;
    }
    const oldUrl = store.shadeImages[codeRaw];
    if (oldUrl.startsWith('/api/shade-images/')) {
      const oldFile = oldUrl.slice('/api/shade-images/'.length);
      if (/^[a-zA-Z0-9._-]+$/.test(oldFile)) {
        const oldPath = path.resolve(SHADE_IMAGES_DIR, oldFile);
        if (oldPath.startsWith(SHADE_IMAGES_DIR + path.sep) && fs.existsSync(oldPath)) {
          try {
            fs.unlinkSync(oldPath);
          } catch {
            // Ignore unlink failure
          }
        }
      }
    }
    delete store.shadeImages[codeRaw];
    saveStore(store);
    res.json({ images: store.shadeImages });
  });

  // Public & Admin Android APK Distribution
  const DEFAULT_SERVER_ANDROID_APK_URL =
    'https://github.com/ssgblindkraft-afk/SSG-BLIND-/releases/latest/download/SSG-BLINDS.apk';

  const normalizeServerApkUrl = (rawUrl: string): string => {
    const input = (rawUrl || '').trim();
    if (!input) return '';
    if (input === '/api/public/android-app/download') return input;

    const embeddedUrlMatch = /https?:\/\/[^\s<>"']+/i.exec(input);
    let candidate = (embeddedUrlMatch ? embeddedUrlMatch[0] : input)
      .replace(/[),.;]+$/, '')
      .trim();

    if (!/^https?:\/\//i.test(candidate)) {
      if (/^[a-z0-9-]+(\.[a-z0-9-]+)+\/\S*/i.test(candidate)) {
        candidate = `https://${candidate}`;
      } else {
        return '';
      }
    }
    if (/^https:\/\//i.test(candidate)) {
      candidate = `https://${candidate.slice(8)}`;
    } else if (/^http:\/\//i.test(candidate)) {
      candidate = `https://${candidate.slice(7)}`;
    }
    if (candidate.length > 1500) return '';

    const driveFileMatch = /^https:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i.exec(
      candidate
    );
    if (driveFileMatch?.[1]) {
      return `https://drive.usercontent.google.com/download?id=${driveFileMatch[1]}&export=download&confirm=t`;
    }
    const driveOpenMatch = /^https:\/\/drive\.google\.com\/open\?(?:.*&)?id=([a-zA-Z0-9_-]+)/i.exec(
      candidate
    );
    if (driveOpenMatch?.[1]) {
      return `https://drive.usercontent.google.com/download?id=${driveOpenMatch[1]}&export=download&confirm=t`;
    }
    const driveUcMatch = /^https:\/\/drive\.google\.com\/uc\?(?:.*&)?id=([a-zA-Z0-9_-]+)/i.exec(
      candidate
    );
    if (driveUcMatch?.[1]) {
      return `https://drive.usercontent.google.com/download?id=${driveUcMatch[1]}&export=download&confirm=t`;
    }
    if (/^https:\/\/(?:www\.)?dropbox\.com\//i.test(candidate)) {
      if (/[?&]dl=0\b/i.test(candidate)) {
        return candidate.replace(/[?&]dl=0\b/i, (m) => `${m[0]}dl=1`);
      }
      if (!/[?&]dl=1\b/i.test(candidate)) {
        return `${candidate}${candidate.includes('?') ? '&' : '?'}dl=1`;
      }
    }
    return candidate;
  };

  let githubReleaseCache: {
    repoKey: string;
    fetchedAt: number;
    versionCode: number;
    versionLabel: string;
    directApkUrl: string;
    releaseSizeBytes: number;
  } | null = null;

  const parseVersionCode = (text?: string | null): number => {
    if (!text) return 0;
    const buildMatch = /build\s*#(\d+)/i.exec(text);
    if (buildMatch?.[1]) return Number(buildMatch[1]) || 0;
    const minorMatch = /\bv?\d+\.(\d+)\b/i.exec(text);
    if (minorMatch?.[1]) return Number(minorMatch[1]) || 0;
    return 0;
  };

  const fetchLatestGithubReleaseMeta = async (apkUrl: string) => {
    const ghMatch = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/releases\//i.exec(apkUrl);
    if (!ghMatch?.[1] || !ghMatch?.[2]) return null;
    const repoKey = `${ghMatch[1]}/${ghMatch[2]}`;
    const now = Date.now();
    if (githubReleaseCache && githubReleaseCache.repoKey === repoKey && now - githubReleaseCache.fetchedAt < 60_000) {
      return githubReleaseCache;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const resp = await fetch(`https://api.github.com/repos/${repoKey}/releases/latest`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'SSG-Window-Blinds-Server/1.0',
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!resp.ok) return githubReleaseCache?.repoKey === repoKey ? githubReleaseCache : null;
      const json = (await resp.json()) as {
        body?: string;
        assets?: Array<{ name?: string; size?: number; browser_download_url?: string }>;
      };
      const body = json.body || '';
      const versionCode = parseVersionCode(body);
      const labelMatch = /\b(v\d+\.\d+)\b/i.exec(body);
      const apkAsset = json.assets?.find((a) => /\.apk$/i.test(a.name || '')) || json.assets?.[0];
      if (!versionCode) return null;
      githubReleaseCache = {
        repoKey,
        fetchedAt: now,
        versionCode,
        versionLabel: labelMatch?.[1] || `v1.${versionCode}`,
        directApkUrl: apkAsset?.browser_download_url || apkUrl,
        releaseSizeBytes: Number(apkAsset?.size || 0),
      };
      return githubReleaseCache;
    } catch {
      clearTimeout(timer);
      return githubReleaseCache?.repoKey === repoKey ? githubReleaseCache : null;
    }
  };

  const buildAndroidAppPayload = (store: StoreData, ghMeta?: typeof githubReleaseCache) => {
    let hasUploadedApk = false;
    let uploadedFileSizeBytes = 0;
    try {
      if (fs.existsSync(APK_FILE_PATH)) {
        const stat = fs.statSync(APK_FILE_PATH);
        if (stat.isFile() && stat.size > 0) {
          hasUploadedApk = true;
          uploadedFileSizeBytes = stat.size;
        }
      }
    } catch {
      hasUploadedApk = false;
    }

    const saved = store.androidApp;
    const rawApkUrl = cleanStr(saved?.apkUrl, 1500);
    const normalizedExternal = normalizeServerApkUrl(rawApkUrl);
    const resolvedSourceUrl =
      normalizedExternal ||
      (hasUploadedApk ? '/api/public/android-app/download' : DEFAULT_SERVER_ANDROID_APK_URL);

    const savedLabel = cleanStr(saved?.versionLabel, 40);
    const savedCode = parseVersionCode(savedLabel);
    const useGithubMeta = Boolean(ghMeta && (!savedCode || ghMeta.versionCode >= savedCode));
    const versionCode = useGithubMeta ? ghMeta!.versionCode : savedCode || 6;
    const versionLabel = useGithubMeta
      ? ghMeta!.versionLabel
      : savedLabel || `v1.${versionCode}`;
    const directApkUrl =
      (useGithubMeta ? ghMeta?.directApkUrl : '') ||
      (/^https:\/\//i.test(resolvedSourceUrl) ? resolvedSourceUrl : '');

    return {
      apkUrl: rawApkUrl || resolvedSourceUrl,
      downloadUrl: resolvedSourceUrl ? '/api/public/android-app/download' : '',
      directApkUrl,
      versionCode,
      versionLabel,
      notes: cleanStr(saved?.notes, 240),
      hasUploadedApk,
      uploadedFileSizeBytes,
      releaseSizeBytes: ghMeta?.releaseSizeBytes || 0,
      updatedAt: cleanStr(saved?.updatedAt, 60),
    };
  };

  app.get('/api/public/android-app', async (_req: Request, res: Response) => {
    const store = loadStore();
    const rawExternal = normalizeServerApkUrl(cleanStr(store.androidApp?.apkUrl, 1500));
    const targetForGh = rawExternal || DEFAULT_SERVER_ANDROID_APK_URL;
    const ghMeta = await fetchLatestGithubReleaseMeta(targetForGh).catch(() => null);
    res.setHeader('Cache-Control', 'no-cache');
    res.json(buildAndroidAppPayload(store, ghMeta));
  });

  app.get('/api/public/android-app/download', async (_req: Request, res: Response) => {
    if (fs.existsSync(APK_FILE_PATH)) {
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', 'attachment; filename="SSG-BLINDS.apk"');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(APK_FILE_PATH);
      return;
    }
    const store = loadStore();
    const fallbackUrl =
      normalizeServerApkUrl(store.androidApp?.apkUrl || '') || DEFAULT_SERVER_ANDROID_APK_URL;
    if (fallbackUrl && /^https:\/\//i.test(fallbackUrl)) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);
      try {
        const upstream = await fetch(fallbackUrl, {
          redirect: 'follow',
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Linux; Android 14) SSG-Window-Blinds-Downloader/1.0',
          },
        });
        clearTimeout(timeout);
        if (!upstream.ok || !upstream.body) {
          res.redirect(fallbackUrl);
          return;
        }
        const upstreamType = (upstream.headers.get('content-type') || '').toLowerCase();
        // If upstream unexpectedly returned an HTML confirmation page instead of binary APK, let browser handle it directly
        if (upstreamType.includes('text/html')) {
          res.redirect(fallbackUrl);
          return;
        }
        res.setHeader('Content-Type', 'application/vnd.android.package-archive');
        res.setHeader('Content-Disposition', 'attachment; filename="SSG-BLINDS.apk"');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'no-store');
        const contentLen = upstream.headers.get('content-length');
        if (contentLen && /^\d+$/.test(contentLen)) {
          res.setHeader('Content-Length', contentLen);
        }
        const { Readable } = await import('node:stream');
        const nodeStream = Readable.fromWeb(upstream.body as never);
        nodeStream.on('error', () => {
          if (!res.headersSent) {
            res.redirect(fallbackUrl);
          } else {
            res.end();
          }
        });
        nodeStream.pipe(res);
        return;
      } catch {
        clearTimeout(timeout);
        if (!res.headersSent) {
          res.redirect(fallbackUrl);
          return;
        }
      }
      return;
    }
    res.status(404).json({ error: 'Android APK has not been uploaded yet.' });
  });

  app.post('/api/admin/android-app', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const rawInput = cleanStr(req.body?.apkUrl, 1500);
    const rawUrl = rawInput ? normalizeServerApkUrl(rawInput) : '';
    if (rawInput && !rawUrl) {
      res.status(400).json({ error: 'Invalid APK URL. Please paste a valid Google Drive, Dropbox, or https:// link.' });
      return;
    }
    const versionLabel = cleanStr(req.body?.versionLabel, 40);
    const notes = cleanStr(req.body?.notes, 240);
    const store = loadStore();
    store.androidApp = {
      apkUrl: rawUrl,
      versionLabel,
      notes,
      updatedAt: new Date().toISOString(),
    };
    saveStore(store);
    res.json(buildAndroidAppPayload(store));
  });

  app.post(
    '/api/admin/android-app/upload',
    requireAuth,
    requireAdmin,
    express.raw({
      type: ['application/vnd.android.package-archive', 'application/octet-stream'],
      limit: '70mb',
    }),
    (req: AuthedRequest, res: Response) => {
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length < 1024) {
        res.status(400).json({ error: 'Please select a valid Android .apk file.' });
        return;
      }
      // Valid Android APK is a ZIP archive starting with PK\x03\x04
      if (body[0] !== 0x50 || body[1] !== 0x4b) {
        res.status(400).json({ error: 'Invalid .apk archive format.' });
        return;
      }
      if (!fs.existsSync(APK_DIR)) {
        fs.mkdirSync(APK_DIR, { recursive: true });
      }
      fs.writeFileSync(APK_FILE_PATH, body);

      const store = loadStore();
      const versionHeader = cleanStr(String(req.headers['x-apk-version'] || ''), 40);
      const notesHeader = cleanStr(String(req.headers['x-apk-notes'] || ''), 240);
      store.androidApp = {
        apkUrl: '/api/public/android-app/download',
        versionLabel: versionHeader || store.androidApp?.versionLabel || 'v1.0',
        notes: notesHeader || store.androidApp?.notes || '',
        updatedAt: new Date().toISOString(),
      };
      saveStore(store);
      res.json(buildAndroidAppPayload(store));
    }
  );

  app.delete('/api/admin/android-app/upload', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    try {
      if (fs.existsSync(APK_FILE_PATH)) {
        fs.unlinkSync(APK_FILE_PATH);
      }
    } catch {
      // Ignore unlink failure
    }
    const store = loadStore();
    if (store.androidApp?.apkUrl === '/api/public/android-app/download') {
      store.androidApp = {
        ...store.androidApp,
        apkUrl: '',
        updatedAt: new Date().toISOString(),
      };
      saveStore(store);
    }
    res.json(buildAndroidAppPayload(store));
  });

  // ---------------------------------------------------------------------------
  // Order Full-Resolution Artwork Files (up to 50 MB/file, auto-compressed after 30 days)
  // ---------------------------------------------------------------------------
  const ARTWORK_MIME_BY_EXT: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    bmp: 'image/bmp',
    avif: 'image/avif',
    pdf: 'application/pdf',
    cdr: 'application/x-cdr',
    ai: 'application/postscript',
    eps: 'application/postscript',
    svg: 'image/svg+xml',
    zip: 'application/zip',
  };

  function safeArtworkDiskPath(diskFile: string): string | null {
    const base = path.basename(diskFile || '');
    if (!base || base !== diskFile) return null;
    const full = path.resolve(ARTWORK_DIR, base);
    if (!full.startsWith(ARTWORK_DIR + path.sep)) return null;
    return full;
  }

  function compressArtworkEntry(entry: StoredOrderArtworkFile): boolean {
    if (entry.isGzipped) return false;
    const rawPath = safeArtworkDiskPath(entry.diskFile);
    if (!rawPath || !fs.existsSync(rawPath)) return false;
    const rawBuf = fs.readFileSync(rawPath);
    const gzBuf = zlib.gzipSync(rawBuf, { level: 9 });
    const gzName = entry.diskFile.endsWith('.gz') ? entry.diskFile : `${entry.diskFile}.gz`;
    const gzPath = safeArtworkDiskPath(gzName);
    if (!gzPath) return false;
    fs.writeFileSync(gzPath, gzBuf);
    if (gzPath !== rawPath && fs.existsSync(rawPath)) {
      fs.unlinkSync(rawPath);
    }
    entry.diskFile = gzName;
    entry.storedSizeBytes = gzBuf.length;
    entry.isGzipped = true;
    entry.compressedAt = new Date().toISOString();
    return true;
  }

  function compressOldArtworkFiles(): number {
    try {
      const store = loadStore();
      const map = store.orderArtworkFiles;
      if (!map) return 0;
      const now = Date.now();
      let changed = 0;
      for (const orderId of Object.keys(map)) {
        const list = map[orderId];
        if (!Array.isArray(list)) continue;
        for (const entry of list) {
          if (entry.isGzipped) continue;
          const uploadedMs = Date.parse(entry.uploadedAt || '');
          if (!Number.isFinite(uploadedMs)) continue;
          if (now - uploadedMs >= ARTWORK_COMPRESS_AFTER_MS) {
            try {
              if (compressArtworkEntry(entry)) changed++;
            } catch (err) {
              console.warn('Artwork auto-compress skipped for', entry.id, err);
            }
          }
        }
      }
      if (changed > 0) {
        saveStore(store);
        console.log(`[artwork] Auto-compressed ${changed} file(s) older than 30 days.`);
      }
      return changed;
    } catch (err) {
      console.warn('[artwork] Auto-compress sweep failed:', err);
      return 0;
    }
  }

  // Run auto-compression on startup (delayed slightly) and every 6 hours
  setTimeout(() => {
    compressOldArtworkFiles();
  }, 8000).unref();
  setInterval(() => {
    compressOldArtworkFiles();
  }, 6 * 60 * 60 * 1000).unref();

  function formatArtworkFilePublic(entry: StoredOrderArtworkFile) {
    return {
      id: entry.id,
      orderId: entry.orderId,
      dealerId: entry.dealerId,
      fileName: entry.fileName,
      ext: entry.ext,
      mime: entry.mime,
      originalSizeBytes: entry.originalSizeBytes,
      storedSizeBytes: entry.storedSizeBytes,
      isGzipped: entry.isGzipped,
      isImage: entry.isImage,
      compressedAt: entry.compressedAt,
      uploadedAt: entry.uploadedAt,
      downloadUrl: `/api/orders/${encodeURIComponent(entry.orderId)}/artwork-files/${encodeURIComponent(entry.id)}/download`,
    };
  }

  app.post(
    '/api/orders/:orderId/artwork-files',
    requireAuth,
    express.raw({
      type: '*/*',
      limit: '50mb',
    }),
    (req: AuthedRequest, res: Response) => {
      const orderId = cleanStr(req.params.orderId, 128);
      if (!orderId || !/^[a-zA-Z0-9_-]+$/.test(orderId)) {
        res.status(400).json({ error: 'Invalid order ID.' });
        return;
      }
      const store = loadStore();
      const order = store.orders.find((o) => o.id === orderId);
      if (order && req.session!.role !== 'admin' && order.dealerId !== req.session!.uid) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        res.status(400).json({ error: 'Empty or invalid file upload.' });
        return;
      }
      if (body.length > MAX_ARTWORK_BYTES) {
        res.status(413).json({ error: 'File exceeds the 50 MB per-file limit.' });
        return;
      }

      let rawFileName = 'artwork.bin';
      try {
        const hdr = String(req.headers['x-file-name'] || '');
        if (hdr) rawFileName = decodeURIComponent(hdr);
      } catch {
        rawFileName = String(req.headers['x-file-name'] || 'artwork.bin');
      }
      const cleanName = cleanStr(path.basename(rawFileName).replace(/[^a-zA-Z0-9._ -]+/g, '-'), 120) || 'artwork.jpg';
      const extMatch = cleanName.toLowerCase().match(/\.([a-z0-9]+)$/);
      const ext = extMatch ? extMatch[1] : '';
      if (!ext || !(ext in ARTWORK_MIME_BY_EXT)) {
        res.status(400).json({
          error: 'Unsupported format. Allowed: JPG, PNG, WebP, GIF, BMP, AVIF, PDF, CDR, AI, EPS, SVG, ZIP.',
        });
        return;
      }

      if (!fs.existsSync(ARTWORK_DIR)) {
        fs.mkdirSync(ARTWORK_DIR, { recursive: true });
      }
      const fileId = `art_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
      const diskFile = `${fileId}.${ext}`;
      const fullPath = safeArtworkDiskPath(diskFile);
      if (!fullPath) {
        res.status(500).json({ error: 'Unable to prepare artwork storage path.' });
        return;
      }
      fs.writeFileSync(fullPath, body);

      const entry: StoredOrderArtworkFile = {
        id: fileId,
        orderId,
        dealerId: order?.dealerId || req.session!.uid,
        fileName: cleanName,
        ext,
        mime: ARTWORK_MIME_BY_EXT[ext],
        originalSizeBytes: body.length,
        storedSizeBytes: body.length,
        diskFile,
        isGzipped: false,
        isImage: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif'].includes(ext),
        uploadedAt: new Date().toISOString(),
      };
      if (!store.orderArtworkFiles) store.orderArtworkFiles = {};
      if (!Array.isArray(store.orderArtworkFiles[orderId])) {
        store.orderArtworkFiles[orderId] = [];
      }
      store.orderArtworkFiles[orderId].push(entry);
      if (order) {
        order.hasAttachmentPhoto = true;
        if (!order.attachmentStatus || order.attachmentStatus === 'none') {
          order.attachmentStatus = 'pending';
        }
        order.updatedAt = entry.uploadedAt;
      }
      saveStore(store);
      res.status(201).json({ file: formatArtworkFilePublic(entry) });
    }
  );

  // Return clean JSON error if a file exceeds 50 MB on the artwork upload route
  app.use((err: { type?: string; status?: number }, req: Request, res: Response, next: NextFunction) => {
    if (
      err &&
      (err.type === 'entity.too.large' || err.status === 413) &&
      req.path.includes('/artwork-files')
    ) {
      res.status(413).json({ error: 'File exceeds the 50 MB per-file limit.' });
      return;
    }
    next(err);
  });

  app.get('/api/orders/:orderId/artwork-files', requireAuth, (req: AuthedRequest, res: Response) => {
    const orderId = cleanStr(req.params.orderId, 128);
    const store = loadStore();
    const order = store.orders.find((o) => o.id === orderId);
    const list = store.orderArtworkFiles?.[orderId] || [];
    const ownerDealerId = order?.dealerId || list[0]?.dealerId;
    if (ownerDealerId && req.session!.role !== 'admin' && ownerDealerId !== req.session!.uid) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    res.json({ files: list.map(formatArtworkFilePublic) });
  });

  app.get('/api/orders/:orderId/artwork-files/:fileId/download', requireAuth, (req: AuthedRequest, res: Response) => {
    const orderId = cleanStr(req.params.orderId, 128);
    const fileId = cleanStr(req.params.fileId, 128);
    const store = loadStore();
    const order = store.orders.find((o) => o.id === orderId);
    const list = store.orderArtworkFiles?.[orderId] || [];
    const entry = list.find((f) => f.id === fileId);
    if (!entry) {
      res.status(404).json({ error: 'Artwork file not found.' });
      return;
    }
    const ownerDealerId = order?.dealerId || entry.dealerId;
    if (req.session!.role !== 'admin' && ownerDealerId !== req.session!.uid) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const fullPath = safeArtworkDiskPath(entry.diskFile);
    if (!fullPath || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Stored artwork file is missing from server storage.' });
      return;
    }
    try {
      const diskBuf = fs.readFileSync(fullPath);
      const outBuf = entry.isGzipped ? zlib.gunzipSync(diskBuf) : diskBuf;
      res.setHeader('Content-Type', entry.mime || 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${entry.fileName.replace(/["\\\r\n]/g, '_')}"`
      );
      res.setHeader('Content-Length', String(outBuf.length));
      res.send(outBuf);
    } catch {
      res.status(500).json({ error: 'Failed to read or decompress artwork file.' });
    }
  });

  app.post('/api/admin/orders/:orderId/artwork-files/:fileId/compress', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const orderId = cleanStr(req.params.orderId, 128);
    const fileId = cleanStr(req.params.fileId, 128);
    const store = loadStore();
    const list = store.orderArtworkFiles?.[orderId] || [];
    const entry = list.find((f) => f.id === fileId);
    if (!entry) {
      res.status(404).json({ error: 'Artwork file not found.' });
      return;
    }
    try {
      compressArtworkEntry(entry);
      saveStore(store);
      res.json({ file: formatArtworkFilePublic(entry) });
    } catch {
      res.status(500).json({ error: 'Compression failed.' });
    }
  });

  app.delete('/api/orders/:orderId/artwork-files/:fileId', requireAuth, (req: AuthedRequest, res: Response) => {
    const orderId = cleanStr(req.params.orderId, 128);
    const fileId = cleanStr(req.params.fileId, 128);
    const store = loadStore();
    const order = store.orders.find((o) => o.id === orderId);
    const list = store.orderArtworkFiles?.[orderId] || [];
    const idx = list.findIndex((f) => f.id === fileId);
    if (idx === -1) {
      res.status(404).json({ error: 'Artwork file not found.' });
      return;
    }
    const entry = list[idx];
    const ownerDealerId = order?.dealerId || entry.dealerId;
    if (req.session!.role !== 'admin' && ownerDealerId !== req.session!.uid) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const fullPath = safeArtworkDiskPath(entry.diskFile);
    if (fullPath && fs.existsSync(fullPath)) {
      try {
        fs.unlinkSync(fullPath);
      } catch {
        // Ignore unlink errors
      }
    }
    list.splice(idx, 1);
    saveStore(store);
    res.json({ ok: true });
  });

  // Vite / Static Frontend Hosting
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use((req: Request, res: Response, next: NextFunction) => {
      const reqPath = req.path;
      const isStaticAsset = /\.(js|mjs|css|html|json|webmanifest|svg)$/i.test(reqPath);
      const acceptEnc = String(req.headers['accept-encoding'] || '');
      const useBr = /\bbr\b/i.test(acceptEnc);
      const useGzip = /\bgzip\b/i.test(acceptEnc);
      if (
        !isStaticAsset ||
        req.method !== 'GET' ||
        (!useBr && !useGzip)
      ) {
        next();
        return;
      }
      const safeRel = path.normalize(reqPath).replace(/^(\.\.(\/|\\|$))+/, '');
      const fullPath = path.resolve(distDir, `.${safeRel}`);
      if (!fullPath.startsWith(distDir) || !fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
        next();
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      const mimeMap: Record<string, string> = {
        '.js': 'application/javascript; charset=utf-8',
        '.mjs': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.html': 'text/html; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.webmanifest': 'application/manifest+json; charset=utf-8',
        '.svg': 'image/svg+xml',
      };
      if (ext === '.html' || reqPath === '/sw.js' || reqPath === '/manifest.webmanifest' || reqPath.startsWith('/workbox-')) {
        res.setHeader('Cache-Control', 'no-cache');
      } else if (reqPath.startsWith('/assets/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=86400');
      }
      res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
      res.setHeader('Content-Encoding', useBr ? 'br' : 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      const compressor = useBr
        ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })
        : zlib.createGzip({ level: 6 });
      const stream = fs.createReadStream(fullPath).pipe(compressor);
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
      });
      stream.pipe(res);
    });
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'manifest.webmanifest' ||
            base.startsWith('workbox-')
          ) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`) && !filePath.includes(`${path.sep}catalogue${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SSG Window Blinds server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
