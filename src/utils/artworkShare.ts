import type { OrderItemRecord, OrderRecord } from '../types';
import { saveOrDownloadDataUrl } from './nativeFiles';
import { compressImageFileToDataUrl } from './shadeImageLookup';

/**
 * Only allow http(s) URLs to prevent javascript: or data: link injection.
 */
export function getSafeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}


export const DESIGN_FILE_ACCEPT =
  'image/*,.pdf,.cdr,.ai,.eps,.svg,.zip,application/pdf,application/x-cdr,application/vnd.corel-draw,application/postscript,image/svg+xml,application/zip';

export const DESIGN_FILE_MAX_DATA_URL_LEN = 250000;
export const MAX_ARTWORK_FILE_BYTES = 50 * 1024 * 1024; // 50 MB per file

const pendingArtworkFileMap = new Map<string, File>();

export function storePendingArtworkFile(file: File): string {
  const id = `pf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  pendingArtworkFileMap.set(id, file);
  return id;
}

export function getPendingArtworkFile(id?: string | null): File | null {
  if (!id) return null;
  return pendingArtworkFileMap.get(id) || null;
}

export function removePendingArtworkFile(id?: string | null): void {
  if (!id) return;
  pendingArtworkFileMap.delete(id);
}

export function formatFileSizeBytes(bytes?: number | null): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function isSupportedArtworkFile(file: File): { ok: boolean; ext: string; isRasterImage: boolean } {
  const lowerName = (file.name || '').toLowerCase();
  const extMatch = lowerName.match(/\.([a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : '';
  const isRasterImage =
    ((file.type || '').startsWith('image/') && file.type !== 'image/svg+xml' && ext !== 'svg') ||
    ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif'].includes(ext);
  const allowedDesignExts = ['pdf', 'cdr', 'ai', 'eps', 'svg', 'zip'];
  return {
    ok: isRasterImage || allowedDesignExts.includes(ext),
    ext: ext || (isRasterImage ? 'jpg' : ''),
    isRasterImage,
  };
}

const ALLOWED_EXTENSION_MIMES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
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

export interface AttachmentFileMeta {
  kind: 'image' | 'pdf' | 'cdr' | 'vector' | 'archive';
  ext: string;
  badgeLabel: string;
  mime: string;
  isImage: boolean;
  sizeKb: number;
}

export function isImageDataUrl(dataUrl?: string | null): boolean {
  if (!dataUrl) return false;
  return /^data:image\/(?!svg\+xml)[a-z0-9.+-]+;base64,/i.test(dataUrl);
}

export function getAttachmentFileMeta(dataUrl?: string | null, fileName?: string | null): AttachmentFileMeta {
  const safeName = (fileName || '').toLowerCase();
  const extMatch = safeName.match(/\.([a-z0-9]+)$/);
  const extFromName = extMatch ? extMatch[1] : '';
  const mimeMatch = (dataUrl || '').match(/^data:([^;]+);base64/i);
  const rawMime = (mimeMatch ? mimeMatch[1] : '').toLowerCase();

  let ext = extFromName;
  if (!ext || !(ext in ALLOWED_EXTENSION_MIMES)) {
    if (rawMime === 'application/pdf') ext = 'pdf';
    else if (rawMime === 'application/x-cdr' || rawMime === 'application/vnd.corel-draw') ext = 'cdr';
    else if (rawMime === 'application/postscript') ext = 'ai';
    else if (rawMime === 'image/svg+xml') ext = 'svg';
    else if (rawMime === 'application/zip' || rawMime === 'application/x-zip-compressed') ext = 'zip';
    else if (rawMime.includes('png')) ext = 'png';
    else if (rawMime.includes('webp')) ext = 'webp';
    else if (rawMime.includes('gif')) ext = 'gif';
    else if (rawMime.includes('bmp')) ext = 'bmp';
    else ext = 'jpg';
  }

  const mime = ALLOWED_EXTENSION_MIMES[ext] || rawMime || 'application/octet-stream';
  const kind: AttachmentFileMeta['kind'] =
    ext === 'pdf'
      ? 'pdf'
      : ext === 'cdr'
        ? 'cdr'
        : ext === 'ai' || ext === 'eps' || ext === 'svg'
          ? 'vector'
          : ext === 'zip'
            ? 'archive'
            : 'image';

  const commaIdx = (dataUrl || '').indexOf(',');
  const base64Len = commaIdx >= 0 ? (dataUrl || '').length - commaIdx - 1 : 0;
  const sizeKb = Math.max(1, Math.round((base64Len * 3) / 4 / 1024));

  return {
    kind,
    ext,
    badgeLabel: ext.toUpperCase(),
    mime,
    isImage: kind === 'image' && isImageDataUrl(dataUrl),
    sizeKb,
  };
}

/**
 * Validate a picked artwork file (up to 50 MB).
 * Raster images also generate a compact thumbnail data URL for instant preview & permanent backup.
 */
export async function readDesignFileToDataUrl(
  file: File,
  maxImgDim = 900,
  quality = 0.78,
  maxDataUrlLen = DESIGN_FILE_MAX_DATA_URL_LEN
): Promise<string> {
  const check = isSupportedArtworkFile(file);
  if (!check.ok) {
    throw new Error(
      'Unsupported file format. Please upload JPG, PNG, WebP, GIF, BMP, AVIF, PDF, CDR, AI, EPS, SVG, or ZIP.'
    );
  }
  if (file.size > MAX_ARTWORK_FILE_BYTES) {
    const fileMb = (file.size / (1024 * 1024)).toFixed(2);
    throw new Error(`This file is ${fileMb} MB. Maximum allowed size is 50 MB per file.`);
  }

  if (check.isRasterImage) {
    return compressImageFileToDataUrl(file, maxImgDim, quality, Math.min(95000, maxDataUrlLen));
  }

  // Non-image design files under ~180 KB can also keep a compact base64 preview copy
  const maxRawBytes = Math.floor((maxDataUrlLen * 3) / 4) - 2048;
  if (file.size <= maxRawBytes) {
    const rawDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Could not read file data.'));
      };
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.readAsDataURL(file);
    });
    const commaIdx = rawDataUrl.indexOf(',');
    const base64Part = commaIdx >= 0 ? rawDataUrl.slice(commaIdx + 1) : '';
    const targetMime = ALLOWED_EXTENSION_MIMES[check.ext] || 'application/octet-stream';
    return `data:${targetMime};base64,${base64Part}`;
  }

  return '';
}

/**
 * Convert a base64 data URL (e.g. from orderAttachments) into a File object
 * suitable for navigator.share({ files: [file] }).
 */
export function dataUrlToFile(dataUrl: string, fileName: string): File | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length !== 2) return null;
    const meta = getAttachmentFileMeta(dataUrl, fileName);
    const binary = atob(parts[1]);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const safeName = (fileName || `custom-artwork.${meta.ext}`).replace(/[^a-zA-Z0-9._-]+/g, '-');
    const finalName = /\.[a-z0-9]+$/i.test(safeName) ? safeName : `${safeName}.${meta.ext}`;
    return new File([bytes], finalName, { type: meta.mime });
  } catch {
    return null;
  }
}

/**
 * Trigger a browser download of a data URL image or design file (PDF/CDR/AI/EPS/SVG/ZIP) without popups.
 */
export function downloadDataUrlFile(dataUrl: string, fileName: string): void {
  const meta = getAttachmentFileMeta(dataUrl, fileName);
  const safeName = (fileName || `custom-artwork.${meta.ext}`).replace(/[^a-zA-Z0-9._-]+/g, '-');
  const finalName = /\.(png|jpe?g|webp|gif|bmp|avif|pdf|cdr|ai|eps|svg|zip)$/i.test(safeName)
    ? safeName
    : `${safeName}.${meta.ext}`;
  void saveOrDownloadDataUrl(dataUrl, finalName, meta.mime, true);
}

/**
 * Convert a base64 image data URL into a PNG Blob (required by ClipboardItem in Chromium).
 */
async function dataUrlToPngBlob(dataUrl: string): Promise<Blob | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((blob) => resolve(blob), 'image/png');
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/**
 * Copy an image data URL directly to the system clipboard so desktop users
 * can press Ctrl+V / Cmd+V inside WhatsApp Web/Desktop to attach the photo.
 */
export async function copyImageDataUrlToClipboard(dataUrl: string): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function' ||
    typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }
  try {
    const pngBlob = await dataUrlToPngBlob(dataUrl);
    if (!pngBlob) return false;
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Open an external URL in a new tab using a temporary anchor element.
 */
export function openExternalLinkSafe(href: string): void {
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export function getBlindTypeLabel(item: OrderItemRecord): string {
  const combined =
    `${item.productName || ''} ${item.materialName || ''} ${item.customSpecsText || ''} ${item.shadeType || ''}`.toLowerCase();
  if (combined.includes('zebra')) return 'Zebra Blind';
  if (combined.includes('roller')) return 'Roller Blind';
  if (combined.includes('wooden')) return 'Wooden Blind';
  if (combined.includes('roman')) return 'Roman Blind';
  if (combined.includes('honeycomb')) return 'Honeycomb Blind';
  return (item.productName || item.materialName || 'Customized Blind').trim();
}

export function getPelmetLabel(item: OrderItemRecord): 'With Pelmet' | 'Without Pelmet' {
  if (item.withPelmet) return 'With Pelmet';
  const pt = (item.pelmetType || '').toLowerCase();
  const specs = (item.customSpecsText || '').toLowerCase();
  if (
    (pt && pt.includes('with pelmet') && !pt.includes('without pelmet')) ||
    (specs.includes('with pelmet') && !specs.includes('without pelmet'))
  ) {
    return 'With Pelmet';
  }
  return 'Without Pelmet';
}

function formatDimension(item: OrderItemRecord): string {
  if (item.widthInches > 0 && item.heightInches > 0) {
    return `${item.widthInches}" x ${item.heightInches}"`;
  }
  return '';
}

/**
 * Build a clean WhatsApp/Design Dept caption:
 * PI No, Blind Type (Roller/Zebra) — With/Without Pelmet, and Size (Width x Height) (+ link if present).
 */
export function buildDesignDeptShareText(
  order: OrderRecord,
  items: OrderItemRecord[]
): string {
  const customItems = items.filter(
    (i) =>
      Boolean(i.customDesignLink) ||
      /customiz/i.test(i.productName || '') ||
      /customiz/i.test(i.materialName || '') ||
      /customiz/i.test(i.customSpecsText || '')
  );
  const relevant = customItems.length > 0 ? customItems : items;
  const lines: string[] = [`PI No: ${order.orderNumber}`];

  if (relevant.length === 1) {
    const item = relevant[0];
    lines.push(`${getBlindTypeLabel(item)} — ${getPelmetLabel(item)}`);
    const dim = formatDimension(item);
    if (dim) lines.push(`Size: ${dim}`);
    const safeUrl = getSafeExternalUrl(item.customDesignLink);
    if (safeUrl) lines.push(safeUrl);
  } else {
    relevant.forEach((item, idx) => {
      const dim = formatDimension(item);
      lines.push(
        `${idx + 1}. ${getBlindTypeLabel(item)} — ${getPelmetLabel(item)}${dim ? ` | Size: ${dim}` : ''}`
      );
      const safeUrl = getSafeExternalUrl(item.customDesignLink);
      if (safeUrl) lines.push(safeUrl);
    });
  }

  return lines.join('\n');
}

export function buildDesignDeptItemShareText(
  order: OrderRecord,
  item: OrderItemRecord,
  safeUrl?: string | null
): string {
  const lines: string[] = [
    `PI No: ${order.orderNumber}`,
    `${getBlindTypeLabel(item)} — ${getPelmetLabel(item)}`,
  ];
  const dim = formatDimension(item);
  if (dim) lines.push(`Size: ${dim}`);
  const link = safeUrl ?? getSafeExternalUrl(item.customDesignLink);
  if (link) lines.push(link);
  return lines.join('\n');
}

export type DesignDeptWhatsAppTarget =
  | { kind: 'group'; href: string; label: string }
  | { kind: 'phone'; phone: string; label: string };

const DESIGN_DEPT_WA_STORAGE_KEY = 'ssg_design_dept_whatsapp';

export function loadDesignDeptWhatsApp(): string {
  try {
    return typeof localStorage !== 'undefined'
      ? localStorage.getItem(DESIGN_DEPT_WA_STORAGE_KEY) || ''
      : '';
  } catch {
    return '';
  }
}

export function saveDesignDeptWhatsApp(raw: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const trimmed = raw.trim();
    if (!trimmed) {
      localStorage.removeItem(DESIGN_DEPT_WA_STORAGE_KEY);
    } else {
      localStorage.setItem(DESIGN_DEPT_WA_STORAGE_KEY, trimmed);
    }
  } catch {
    // ignore storage errors
  }
}

export function parseDesignDeptWhatsAppTarget(raw?: string | null): DesignDeptWhatsAppTarget | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;

  // WhatsApp Group Invite link: https://chat.whatsapp.com/...
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : trimmed.startsWith('chat.whatsapp.com/') ? `https://${trimmed}` : '';
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        /(^|\.)chat\.whatsapp\.com$/i.test(parsed.hostname) &&
        parsed.pathname.length > 1
      ) {
        return { kind: 'group', href: parsed.toString(), label: 'Design Group' };
      }
    } catch {
      // fall through to phone check
    }
  }

  // Phone number (e.g., 9876543210, +91 98765 43210, 919876543210)
  const digits = trimmed.replace(/\D+/g, '');
  if (digits.length === 10) {
    return { kind: 'phone', phone: `91${digits}`, label: `+91 ${digits}` };
  }
  if (digits.length >= 11 && digits.length <= 15) {
    return { kind: 'phone', phone: digits, label: `+${digits}` };
  }
  return null;
}

export function buildWhatsAppShareHref(
  text: string,
  target?: DesignDeptWhatsAppTarget | null
): string {
  if (target?.kind === 'group') {
    // WhatsApp group invite URLs open the exact group directly (WhatsApp does not support ?text= on group links)
    return target.href;
  }
  if (target?.kind === 'phone') {
    return `https://wa.me/${target.phone}?text=${encodeURIComponent(text)}`;
  }
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/**
 * Detect whether an order item looks like a customized printed blind item.
 */
export function isCustomArtworkOrder(
  items: OrderItemRecord[],
  attachmentFileName?: string | null
): boolean {
  if (attachmentFileName && /artwork|custom|design|blind/i.test(attachmentFileName)) {
    return true;
  }
  return items.some(
    (i) =>
      Boolean(i.customDesignLink) ||
      /customiz/i.test(i.productName || '') ||
      /customiz/i.test(i.materialName || '') ||
      /customiz/i.test(i.customSpecsText || '')
  );
}
