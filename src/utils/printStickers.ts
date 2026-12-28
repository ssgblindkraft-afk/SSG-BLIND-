import { jsPDF } from 'jspdf';
import { COMPANY_LOGO_URL, getPartMechanismSide } from '../data/catalog';
import type { OrderItemRecord, OrderRecord } from '../types';
import { hasNativeFilesPlugin, isNativeAndroid, printHtmlNatively, saveOrDownloadBlob } from './nativeFiles';

export interface StickerItem {
  id: string;
  orderNumber: string;
  poNumber: string;
  dateStr: string;
  sizeStr: string;
  widthInches: number;
  heightInches: number;
  shadeCode: string;
  shadeName: string;
  shadeType: string;
  withPelmet: boolean;
  blindTypeBadge: 'R' | 'P' | 'Z' | 'W' | 'RM';
  roomTag: string;
  partLabel?: string;
  controlSideCode: 'L' | 'R';
  pieceNumber: number;
  totalPieces: number;
}

export type StickerPrintTemplate = 'fill_only' | 'full';

// Exact physical setup for 15 cm x 30 cm (150 mm x 300 mm) sticker sheet fed DEAD-CENTER in manual tray:
// Standard Print Paper = LEGAL Portrait (8.5" x 14" = 215.9 mm x 355.6 mm)
//   - Why Legal? A4 (297 mm) is 3 mm shorter than 300 mm (30 cm); Letter (279.4 mm) is 20.6 mm shorter.
//   - Legal (355.6 mm) fits the full 30 cm height cleanly with ZERO clipping and ZERO page error.
// Sticker Grid = 2 cols x 12 rows = 24 stickers
//   - Each sticker = 75.0 mm x 25.0 mm (7.5 cm x 2.5 cm)
//   - Total grid = 150.0 mm x 300.0 mm (15 cm x 30 cm)
// Margins on Legal page:
//   - Top = 0 mm (starts right at top edge)
//   - Bottom = 0 mm (unused space below 30 cm stays completely blank)
//   - Left = (215.9 - 150.0) / 2 = 32.95 mm
//   - Right = (215.9 - 150.0) / 2 = 32.95 mm
export const GRID_COLS = 2;
export const GRID_ROWS = 12;
export const SLOTS_PER_SHEET = GRID_COLS * GRID_ROWS; // 24

export const LEGAL_WIDTH_MM = 215.9; // 8.5 inches
export const LEGAL_HEIGHT_MM = 355.6; // 14 inches
export const STICKER_WIDTH_MM = 75.0; // 7.5 cm
export const STICKER_HEIGHT_MM = 25.0; // 2.5 cm
export const SHEET_GRID_WIDTH_MM = STICKER_WIDTH_MM * GRID_COLS; // 150.0 mm (15 cm)
export const SHEET_GRID_HEIGHT_MM = STICKER_HEIGHT_MM * GRID_ROWS; // 300.0 mm (30 cm)
export const SIDE_MARGIN_MM = Number(((LEGAL_WIDTH_MM - SHEET_GRID_WIDTH_MM) / 2).toFixed(2)); // 32.95 mm
export const TOP_MARGIN_MM = 0;
export const BOTTOM_MARGIN_MM = 0;

export function getBlindTypeBadge(
  shadeType: string,
  withPelmet?: boolean
): 'R' | 'P' | 'Z' | 'W' | 'RM' {
  const lower = (shadeType || '').toLowerCase();
  if (lower.includes('wooden')) return 'W';
  if (lower.includes('zebra')) return 'Z';
  if (lower.includes('roman')) return 'RM';
  if (lower.includes('pelmet') && !lower.includes('without pelmet')) {
    return withPelmet === false ? 'R' : 'P';
  }
  return withPelmet ? 'P' : 'R';
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatDateDdMmYyyy(isoOrDate?: string): string {
  if (!isoOrDate) return '';
  const dt = new Date(isoOrDate);
  if (Number.isNaN(dt.getTime())) return isoOrDate;
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const yyyy = dt.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

let cachedLogoDataUrl: string | null = null;

export async function getEmbeddedLogoSrc(): Promise<string> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  try {
    const resp = await fetch(COMPANY_LOGO_URL);
    if (!resp.ok) throw new Error('logo fetch failed');
    const blob = await resp.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('read failed'));
      reader.readAsDataURL(blob);
    });
    if (dataUrl.startsWith('data:image/')) {
      cachedLogoDataUrl = dataUrl;
      return dataUrl;
    }
  } catch {
    // Fallback to origin URL if fetch fails
  }
  return `${window.location.origin}${COMPANY_LOGO_URL}`;
}

async function getLogoPngForPdf(): Promise<{ dataUrl: string; width: number; height: number } | null> {
  try {
    const src = await getEmbeddedLogoSrc();
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('image load failed'));
      el.src = src;
    });
    const w = img.naturalWidth || 200;
    const h = img.naturalHeight || 80;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return { dataUrl: canvas.toDataURL('image/png'), width: w, height: h };
  } catch {
    return null;
  }
}

function formatDim(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return '0';
  if (Number.isInteger(num)) return String(num);
  const fixed = num.toFixed(2);
  return fixed.endsWith('.00')
    ? fixed.slice(0, -3)
    : fixed.endsWith('0')
      ? fixed.slice(0, -1)
      : fixed;
}

export function buildStickersFromOrder(
  order: OrderRecord,
  items: OrderItemRecord[]
): StickerItem[] {
  const stickers: StickerItem[] = [];
  const dateStr = formatDateDdMmYyyy(
    order.estimatedDispatchDate || order.requestedDeliveryDate || order.createdAt
  );

  let globalPieceIdx = 0;
  const totalCount = items.reduce((sum, it) => sum + Math.max(1, it.quantity || 1), 0);

  items.forEach((item, itemIdx) => {
    const qty = Math.max(1, item.quantity || 1);
    const splitParts = item.splitParts && item.splitParts > 1 ? item.splitParts : 1;
    const windowQty = item.windowQuantity || Math.max(1, Math.round(qty / splitParts));
    const fallbackSide: 'Left' | 'Right' =
      item.mechanismSide === 'Left' || item.controlSide === 'Left' ? 'Left' : 'Right';

    for (let q = 0; q < qty; q++) {
      globalPieceIdx++;
      const partZeroIdx = splitParts > 1 ? q % splitParts : 0;
      const partSide = getPartMechanismSide(splitParts, partZeroIdx, fallbackSide);
      const controlSideCode: 'L' | 'R' = partSide === 'Left' ? 'L' : 'R';
      let partLabel = '';
      if (splitParts > 1) {
        const windowIdx = Math.floor(q / splitParts) + 1;
        const partIdx = partZeroIdx + 1;
        partLabel =
          windowQty > 1
            ? `W${windowIdx} P${partIdx}/${splitParts}`
            : `Part ${partIdx}/${splitParts}`;
      } else if (qty > 1) {
        partLabel = `Pc ${q + 1}/${qty}`;
      }

      const wStr = formatDim(item.widthInches);
      const hStr = formatDim(item.heightInches);
      const sizeStr = `${wStr} * ${hStr}`;
      const shadeCode = item.materialCode || '';
      const shadeName = item.materialName || item.shadeType || '';
      const blindTypeBadge = getBlindTypeBadge(item.shadeType, Boolean(item.withPelmet));

      stickers.push({
        id: `${item.id || itemIdx}-${q}`,
        orderNumber: order.orderNumber,
        poNumber: order.poNumber,
        dateStr,
        sizeStr,
        widthInches: item.widthInches,
        heightInches: item.heightInches,
        shadeCode,
        shadeName,
        shadeType: item.shadeType,
        withPelmet: Boolean(item.withPelmet),
        blindTypeBadge,
        roomTag: item.roomTag || '',
        partLabel: partLabel || undefined,
        controlSideCode,
        pieceNumber: globalPieceIdx,
        totalPieces: totalCount,
      });
    }
  });

  return stickers;
}

export function renderStickerContent(st: StickerItem, logoSrc: string): string {
  const roomTagText = st.roomTag?.trim() || '';
  const partText = st.partLabel?.trim() || '';
  const locationTag = [roomTagText, partText].filter(Boolean).join(' · ').slice(0, 22);

  const shadeValue = st.shadeCode
    ? st.shadeCode.trim()
    : (st.shadeName || '').trim().slice(0, 20);

  return `
    <div class="sticker-left-brand">
      <div class="sticker-top-meta">
        <span class="sticker-serial">#${escapeHtml(st.pieceNumber)}</span>
        ${locationTag ? `<span class="sticker-roomtag">${escapeHtml(locationTag)}</span>` : ''}
      </div>
      <div class="preprinted-logo-zone">
        <div class="logo-row">
          <img src="${escapeHtml(logoSrc)}" alt="SSG" class="logo-img" />
          <span class="reg-mark">&reg;</span>
        </div>
        <div class="brand-tagline">SATISFIES YOUR TASTE</div>
        <div class="brand-name">SSG WINDOW BLINDS</div>
      </div>
    </div>

    <div class="sticker-right-details">
      <div class="sticker-row size-row">
        <span class="sticker-label">Size</span>
        <span class="sticker-colon">:</span>
        <span class="sticker-field">
          <span class="sticker-dots" aria-hidden="true">..................................................</span>
          <span class="sticker-value size-val">${escapeHtml(st.sizeStr)}</span>
        </span>
      </div>
      <div class="sticker-row shade-row">
        <span class="sticker-label">Shade</span>
        <span class="sticker-colon">:</span>
        <span class="sticker-field shade-field">
          <span class="sticker-dots" aria-hidden="true">..................................................</span>
          <span class="sticker-value shade-val">${escapeHtml(shadeValue)}</span>
          <span class="shade-type-circle" title="${escapeHtml(st.shadeType)}">${escapeHtml(st.blindTypeBadge)}</span>
        </span>
      </div>
      <div class="sticker-row date-row">
        <span class="sticker-label">Date</span>
        <span class="sticker-colon">:</span>
        <span class="sticker-field">
          <span class="sticker-dots" aria-hidden="true">..................................................</span>
          <span class="sticker-value date-val">${escapeHtml(st.dateStr)}</span>
        </span>
      </div>
      <div class="sticker-row order-row">
        <span class="sticker-label">Order No.</span>
        <span class="sticker-colon">:</span>
        <span class="sticker-field">
          <span class="sticker-dots" aria-hidden="true">..................................................</span>
          <span class="sticker-value order-val">${escapeHtml(st.orderNumber)}</span>
        </span>
      </div>
      <div class="sticker-row qc-row">
        <span class="sticker-label">Q.C. Sign</span>
        <span class="sticker-colon">:</span>
        <span class="sticker-field">
          <span class="sticker-dots" aria-hidden="true">..................................................</span>
          <span class="sticker-value qc-code">${escapeHtml(st.controlSideCode)}</span>
        </span>
      </div>
    </div>`;
}

export interface GenerateStickersOptions {
  order: OrderRecord;
  stickers: StickerItem[];
  logoSrc: string;
  template?: StickerPrintTemplate;
  startSlot?: number; // 1 to 24
  showCutBorders?: boolean;
}

/**
 * Generates exact 1:1 Legal Portrait (8.5" x 14" = 215.9mm x 355.6mm) HTML
 * with ZERO top/bottom margin and 32.95mm left/right margin so the
 * 15cm x 30cm (150mm x 300mm) 2x12 sticker sheet sits DEAD CENTER in the manual tray.
 */
export function generateStickersHtml(params: GenerateStickersOptions): string {
  const {
    order,
    stickers,
    logoSrc,
    template = 'fill_only',
    startSlot = 1,
    showCutBorders = false,
  } = params;

  const isFillOnly = template === 'fill_only';
  const safeStartSlot = Math.max(1, Math.min(SLOTS_PER_SHEET, Number(startSlot) || 1));

  let stickerIdx = 0;
  let pageNum = 1;
  const pagesHtml: string[] = [];

  while (stickerIdx < stickers.length || pagesHtml.length === 0) {
    const isFirstPage = pageNum === 1;
    const slotStart = isFirstPage ? safeStartSlot : 1;
    const slotsHtml: string[] = [];

    for (let slot = 1; slot <= SLOTS_PER_SHEET; slot++) {
      if (isFirstPage && slot < slotStart) {
        slotsHtml.push(`<div class="sticker-slot blank-slot" data-slot="${slot}" aria-hidden="true"></div>`);
      } else if (stickerIdx < stickers.length) {
        const st = stickers[stickerIdx];
        const borderClass = showCutBorders && !isFillOnly ? 'with-border' : 'no-border';
        slotsHtml.push(`
          <div class="sticker-slot active-slot ${borderClass}" data-slot="${slot}">
            <div class="sticker-card">
              ${renderStickerContent(st, logoSrc)}
            </div>
          </div>`);
        stickerIdx++;
      } else {
        slotsHtml.push(`<div class="sticker-slot blank-slot" data-slot="${slot}" aria-hidden="true"></div>`);
      }
    }

    pagesHtml.push(`
      <div class="legal-page template-${template}">
        <div class="sticker-grid">
          ${slotsHtml.join('\n')}
        </div>
      </div>`);
    pageNum++;
  }

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Size Stickers Legal - ${escapeHtml(order.orderNumber)}</title>
  <style>
    @page {
      size: legal portrait;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: ${LEGAL_WIDTH_MM}mm;
      height: auto;
      font-family: Arial, Helvetica, sans-serif;
      background: #ffffff;
      color: #000000;
    }

    /* Legal 8.5"x14" container: Top 0, Bottom 0, Left/Right 32.95mm dead center */
    .legal-page {
      width: ${LEGAL_WIDTH_MM}mm;
      height: ${SHEET_GRID_HEIGHT_MM}mm;
      margin: 0;
      padding: ${TOP_MARGIN_MM}mm ${SIDE_MARGIN_MM}mm ${BOTTOM_MARGIN_MM}mm ${SIDE_MARGIN_MM}mm;
      background: #ffffff;
      overflow: hidden;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .legal-page:not(:last-child) {
      page-break-after: always;
      break-after: page;
    }
    .legal-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }

    /* Exact 15 cm x 30 cm (150mm x 300mm) 2x12 sticker sheet grid */
    .sticker-grid {
      width: ${SHEET_GRID_WIDTH_MM}mm;
      height: ${SHEET_GRID_HEIGHT_MM}mm;
      display: grid;
      grid-template-columns: repeat(${GRID_COLS}, ${STICKER_WIDTH_MM}mm);
      grid-template-rows: repeat(${GRID_ROWS}, ${STICKER_HEIGHT_MM}mm);
      gap: 0;
    }

    .sticker-slot {
      width: ${STICKER_WIDTH_MM}mm;
      height: ${STICKER_HEIGHT_MM}mm;
      overflow: hidden;
      display: flex;
      align-items: stretch;
      justify-content: stretch;
    }
    .blank-slot {
      visibility: hidden;
    }
    .sticker-slot.with-border .sticker-card {
      border: 0.25mm solid #94a3b8;
    }
    .sticker-slot.no-border .sticker-card {
      border: none;
    }

    .sticker-card {
      width: 100%;
      height: 100%;
      background: transparent;
      padding: 0.4mm 1.2mm 0.8mm 1.2mm;
      display: flex;
      flex-direction: row;
      align-items: stretch;
      justify-content: space-between;
      overflow: hidden;
    }

    /* LEFT SIDE (~37%): Serial + Location above SSG Logo */
    .sticker-left-brand {
      width: 37%;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      justify-content: space-between;
      padding-right: 0.8mm;
      overflow: hidden;
    }
    .sticker-top-meta {
      width: 100%;
      height: 3.3mm;
      padding-left: 4.5mm;
      display: flex;
      align-items: flex-start;
      gap: 2.5px;
      line-height: 1;
      overflow: hidden;
    }
    .sticker-serial {
      font-size: 8.2pt;
      font-weight: 900;
      color: #000000;
      flex-shrink: 0;
    }
    .sticker-roomtag {
      font-size: 6.8pt;
      font-weight: 800;
      color: #1D4ED8;
      text-transform: uppercase;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }
    .preprinted-logo-zone {
      width: 100%;
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      line-height: 1.06;
    }
    .logo-row {
      display: flex;
      align-items: flex-start;
      justify-content: center;
      gap: 1px;
    }
    .logo-img {
      height: 9.2mm;
      max-width: 22mm;
      object-fit: contain;
    }
    .reg-mark {
      font-size: 4.8pt;
      font-weight: 800;
      color: #000000;
    }
    .brand-tagline {
      font-size: 4.2pt;
      font-weight: 800;
      letter-spacing: 0.03em;
      color: #000000;
      margin-top: 0.3mm;
      white-space: nowrap;
    }
    .brand-name {
      font-size: 4.8pt;
      font-weight: 900;
      letter-spacing: 0.02em;
      color: #000000;
      white-space: nowrap;
    }

    /* RIGHT SIDE (~63%): Size, Shade (+ R/P/Z/W circle), Date, Order No., Q.C. Sign */
    .sticker-right-details {
      width: 63%;
      display: flex;
      flex-direction: column;
      justify-content: flex-start;
      gap: 0.25mm;
      padding: 0.2mm 0 0.8mm 0.8mm;
      overflow: hidden;
    }
    .sticker-row {
      display: flex;
      align-items: baseline;
      white-space: nowrap;
      line-height: 1.08;
      height: 3.7mm;
    }
    .sticker-label {
      width: 15.2mm;
      flex-shrink: 0;
      font-size: 6.4pt;
      font-weight: 600;
      color: #111111;
    }
    .sticker-colon {
      width: 1.8mm;
      flex-shrink: 0;
      font-size: 6.4pt;
      font-weight: 700;
      text-align: center;
      color: #111111;
    }
    .sticker-field {
      flex: 1;
      min-width: 0;
      position: relative;
      display: flex;
      align-items: center;
      padding-left: 1.2mm;
      overflow: hidden;
    }
    .sticker-dots {
      position: absolute;
      left: 1.4mm;
      right: 0;
      bottom: 0;
      font-size: 5.8pt;
      color: #94a3b8;
      letter-spacing: 0.6px;
      white-space: nowrap;
      overflow: hidden;
      pointer-events: none;
    }
    .sticker-value {
      position: relative;
      z-index: 2;
      font-weight: 900;
      font-size: 8.6pt;
      color: #000000;
      white-space: nowrap;
      line-height: 1;
    }
    .size-val { font-size: 9.5pt; font-weight: 900; }
    .shade-field { gap: 1.5mm; }
    .shade-val { font-size: 8.5pt; font-weight: 900; }
    .shade-type-circle {
      position: relative;
      z-index: 2;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 3.8mm;
      height: 3.8mm;
      border-radius: 50%;
      border: 1.4px solid #000000;
      font-size: 7pt;
      font-weight: 900;
      line-height: 1;
      color: #000000;
      flex-shrink: 0;
    }
    .date-val { font-size: 8.4pt; font-weight: 800; }
    .order-val { font-size: 8pt; font-weight: 800; }
    .qc-code { font-size: 9.5pt; font-weight: 900; padding-left: 5.5mm; }

    /* Pre-Printed (Fill Blanks Only) hides labels, colons, dots & logo */
    .template-fill_only .sticker-label,
    .template-fill_only .sticker-colon,
    .template-fill_only .sticker-dots,
    .template-fill_only .preprinted-logo-zone {
      visibility: hidden !important;
    }
    .template-fill_only .sticker-card {
      border: none !important;
      background: transparent !important;
    }
  </style>
</head>
<body>
  ${pagesHtml.join('\n')}
</body>
</html>`;
}

/**
 * Generates an exact 1:1 Legal Portrait PDF (8.5" x 14" = 215.9mm x 355.6mm)
 * with Top = 0mm, Bottom = 0mm, Left = 32.95mm, Right = 32.95mm so the
 * 15cm x 30cm (150mm x 300mm) sticker sheet prints dead center from the top edge.
 */
export async function downloadStickersLegalPdf(params: {
  order: OrderRecord;
  items: OrderItemRecord[];
  template?: StickerPrintTemplate;
  startSlot?: number;
  showCutBorders?: boolean;
}): Promise<void> {
  const {
    order,
    items,
    template = 'fill_only',
    startSlot = 1,
    showCutBorders = false,
  } = params;

  const isFillOnly = template === 'fill_only';
  const stickers = buildStickersFromOrder(order, items);
  const safeStartSlot = Math.max(1, Math.min(SLOTS_PER_SHEET, Number(startSlot) || 1));
  const logo = isFillOnly ? null : await getLogoPngForPdf();

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'legal',
    compress: true,
  });

  let stickerIdx = 0;
  let pageNum = 1;

  while (stickerIdx < stickers.length || pageNum === 1) {
    if (pageNum > 1) {
      doc.addPage('legal', 'portrait');
    }

    const isFirstPage = pageNum === 1;
    const slotStart = isFirstPage ? safeStartSlot : 1;

    for (let slot = 1; slot <= SLOTS_PER_SHEET; slot++) {
      if (isFirstPage && slot < slotStart) continue;
      if (stickerIdx >= stickers.length) break;

      const st = stickers[stickerIdx];
      stickerIdx++;

      const row = Math.floor((slot - 1) / GRID_COLS);
      const col = (slot - 1) % GRID_COLS;
      const x = SIDE_MARGIN_MM + col * STICKER_WIDTH_MM;
      const y = TOP_MARGIN_MM + row * STICKER_HEIGHT_MM;

      if (!isFillOnly && showCutBorders) {
        doc.setDrawColor(148, 163, 184);
        doc.setLineWidth(0.2);
        doc.rect(x, y, STICKER_WIDTH_MM, STICKER_HEIGHT_MM);
      }

      // LEFT BRAND ZONE (~37%)
      const leftX = x + 4.5;
      const locationTag = [st.roomTag?.trim(), st.partLabel?.trim()]
        .filter(Boolean)
        .join(' · ')
        .toUpperCase()
        .slice(0, 18);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(0, 0, 0);
      const serialText = `#${st.pieceNumber}`;
      doc.text(serialText, leftX, y + 3.2);

      if (locationTag) {
        const serialW = doc.getTextWidth(serialText);
        doc.setFontSize(6.2);
        doc.setTextColor(29, 78, 216);
        doc.text(locationTag, leftX + serialW + 1.2, y + 3.1, {
          maxWidth: 23.0 - serialW,
        });
      }

      if (!isFillOnly) {
        if (logo) {
          const maxW = 21.5;
          const maxH = 9.0;
          const scale = Math.min(maxW / logo.width, maxH / logo.height);
          const drawW = logo.width * scale;
          const drawH = logo.height * scale;
          const imgX = x + 1 + (26.5 - drawW) / 2;
          const imgY = y + 5.8 + (maxH - drawH) / 2;
          doc.addImage(logo.dataUrl, 'PNG', imgX, imgY, drawW, drawH);
        } else {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(10);
          doc.setTextColor(0, 0, 0);
          doc.text('SSG', x + 14.2, y + 12, { align: 'center' });
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(4.2);
        doc.setTextColor(0, 0, 0);
        doc.text('SATISFIES YOUR TASTE', x + 14.2, y + 17.5, { align: 'center' });
        doc.setFontSize(4.8);
        doc.text('SSG WINDOW BLINDS', x + 14.2, y + 19.9, { align: 'center' });
      }

      // RIGHT DETAILS ZONE (~63%)
      const labelX = x + 29.0;
      const colonX = x + 44.2;
      const valueX = x + 46.2;
      const rowEndX = x + STICKER_WIDTH_MM - 1.5;

      const shadeValue = (st.shadeCode ? st.shadeCode.trim() : (st.shadeName || '').trim()).slice(0, 18);

      const rows: Array<{ label: string; value: string; fontSize: number; badge?: string }> = [
        { label: 'Size', value: st.sizeStr, fontSize: 9.5 },
        { label: 'Shade', value: shadeValue, fontSize: 8.5, badge: st.blindTypeBadge },
        { label: 'Date', value: st.dateStr, fontSize: 8.3 },
        { label: 'Order No.', value: st.orderNumber, fontSize: 7.9 },
        { label: 'Q.C. Sign', value: st.controlSideCode, fontSize: 9.5 },
      ];

      rows.forEach((r, rIdx) => {
        const baselineY = y + 4.2 + rIdx * 4.18;

        if (!isFillOnly) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.3);
          doc.setTextColor(17, 24, 39);
          doc.text(r.label, labelX, baselineY);
          doc.text(':', colonX, baselineY);

          doc.setDrawColor(148, 163, 184);
          doc.setLineWidth(0.15);
          doc.setLineDashPattern([0.5, 0.7], 0);
          doc.line(valueX, baselineY + 0.5, rowEndX, baselineY + 0.5);
          doc.setLineDashPattern([], 0);
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(r.fontSize);
        doc.setTextColor(0, 0, 0);
        const textX = r.label === 'Q.C. Sign' ? valueX + 5.2 : valueX;
        const maxValW = r.badge ? rowEndX - textX - 5.4 : rowEndX - textX;
        doc.text(r.value, textX, baselineY, { maxWidth: Math.max(8, maxValW) });

        if (r.badge) {
          const valW = Math.min(maxValW, doc.getTextWidth(r.value));
          const cx = textX + valW + 3.1;
          const cy = baselineY - 1.15;
          doc.setDrawColor(0, 0, 0);
          doc.setLineWidth(0.35);
          doc.circle(cx, cy, 1.9, 'S');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.8);
          doc.text(r.badge, cx, cy + 0.8, { align: 'center' });
        }
      });
    }

    pageNum++;
  }

  const safePo = (order.poNumber || order.orderNumber || 'Order').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `SSG_Size_Stickers_LEGAL_${safePo}_${order.orderNumber.replace(/\//g, '-')}.pdf`;
  if (hasNativeFilesPlugin()) {
    const pdfBlob = doc.output('blob');
    await saveOrDownloadBlob(pdfBlob, filename, 'application/pdf', true);
    return;
  }
  doc.save(filename);
}

/**
 * Clean zero-size hidden iframe printing (web) or native Android PrintManager (APK).
 */
export function printStickersHtmlInIframe(html: string, jobName = 'SSG Size Stickers'): Promise<void> {
  if (isNativeAndroid()) {
    if (hasNativeFilesPlugin()) {
      return printHtmlNatively(html, jobName, 'legal').then(() => undefined);
    }
    return Promise.reject(new Error('Native Android printing requires the updated APK'));
  }

  return new Promise((resolve, reject) => {
    try {
      const existing = document.getElementById('ssg-sticker-print-iframe');
      if (existing?.parentNode) {
        existing.parentNode.removeChild(existing);
      }

      const iframe = document.createElement('iframe');
      iframe.id = 'ssg-sticker-print-iframe';
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.setAttribute('aria-hidden', 'true');
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document || iframe.contentDocument;
      if (!doc || !iframe.contentWindow) {
        document.body.removeChild(iframe);
        reject(new Error('Iframe print unavailable'));
        return;
      }

      doc.open();
      doc.write(html);
      doc.close();

      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1500);
      };

      iframe.contentWindow.onafterprint = cleanup;

      let printed = false;
      const triggerPrint = () => {
        if (printed) return;
        printed = true;
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          resolve();
          setTimeout(cleanup, 60000);
        } catch (err) {
          cleanup();
          reject(err);
        }
      };

      const images = Array.from(doc.images || []);
      const waitImages = images.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((res) => {
              img.onload = () => res();
              img.onerror = () => res();
              setTimeout(res, 600);
            })
      );

      Promise.all(waitImages).then(() => {
        setTimeout(triggerPrint, 200);
      });
    } catch (err) {
      reject(err);
    }
  });
}
