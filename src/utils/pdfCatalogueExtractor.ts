import { ALL_SHADE_INDEX } from './shadeResolver';

const PDFJS_CDN_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';
const PDFJS_WORKER_CDN_URL =
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';

interface PdfJsLike {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (src: { data: Uint8Array }) => {
    promise: Promise<{
      numPages: number;
      getPage: (n: number) => Promise<{
        getViewport: (opts: { scale: number }) => { width: number; height: number };
        render: (opts: {
          canvasContext: CanvasRenderingContext2D;
          viewport: { width: number; height: number };
        }) => { promise: Promise<void> };
        getTextContent: () => Promise<{ items: unknown[] }>;
      }>;
    }>;
  };
}

let pdfjsLoaderPromise: Promise<PdfJsLike> | null = null;

async function loadPdfJs(): Promise<PdfJsLike> {
  if (!pdfjsLoaderPromise) {
    pdfjsLoaderPromise = import(/* @vite-ignore */ PDFJS_CDN_URL)
      .then((mod) => {
        const lib = (mod?.default || mod) as PdfJsLike;
        if (!lib?.getDocument) {
          throw new Error('PDF reader failed to initialize.');
        }
        lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_CDN_URL;
        return lib;
      })
      .catch(() => {
        pdfjsLoaderPromise = null;
        throw new Error(
          'Unable to load the PDF reader. Please check your internet connection and try again.'
        );
      });
  }
  return pdfjsLoaderPromise;
}

export interface DetectedPdfShade {
  code: string;
  label: string;
  isCatalogMatch: boolean;
}

export interface ExtractedPdfPage {
  id: string;
  pageNumber: number;
  width: number;
  height: number;
  dataUrl: string;
  detectedShades: DetectedPdfShade[];
}

function cleanCodeKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

function stripPunct(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

const SHADE_LOOKUP_INDEX = (() => {
  const byFull = new Map<string, DetectedPdfShade>();
  const byNoSsg = new Map<string, DetectedPdfShade>();
  const byBare = new Map<string, DetectedPdfShade>();

  for (const item of ALL_SHADE_INDEX) {
    const entry: DetectedPdfShade = {
      code: cleanCodeKey(item.shadeCode),
      label: `${item.blindFamily} · ${item.material.name}`,
      isCatalogMatch: true,
    };
    if (item.normalizedFull && !byFull.has(item.normalizedFull)) {
      byFull.set(item.normalizedFull, entry);
    }
    if (item.normalizedNoSsg && item.normalizedNoSsg.length >= 3 && !byNoSsg.has(item.normalizedNoSsg)) {
      byNoSsg.set(item.normalizedNoSsg, entry);
    }
    if (item.normalizedBare && item.normalizedBare.length >= 4 && !byBare.has(item.normalizedBare)) {
      byBare.set(item.normalizedBare, entry);
    }
  }
  return { byFull, byNoSsg, byBare };
})();

function detectShadeCodesFromPageText(rawStrings: string[]): DetectedPdfShade[] {
  const found = new Map<string, DetectedPdfShade>();
  const joined = rawStrings.join(' ');
  const rawTokens = joined.split(/[\s,;|/\\()[\]{}:]+/).filter(Boolean);

  const candidates: string[] = [];
  for (let i = 0; i < rawTokens.length; i++) {
    const t = rawTokens[i];
    candidates.push(t);
    if (i + 1 < rawTokens.length) {
      candidates.push(`${t}${rawTokens[i + 1]}`);
    }
  }

  for (const cand of candidates) {
    const norm = stripPunct(cand);
    if (norm.length < 3 || norm.length > 18) continue;

    const exact = SHADE_LOOKUP_INDEX.byFull.get(norm);
    if (exact) {
      found.set(exact.code, exact);
      continue;
    }

    const noSsg = norm.startsWith('SSG') ? norm.slice(3) : norm;
    const matchedNoSsg = SHADE_LOOKUP_INDEX.byNoSsg.get(noSsg);
    if (matchedNoSsg) {
      found.set(matchedNoSsg.code, matchedNoSsg);
      continue;
    }

    if (norm.length >= 4) {
      const matchedBare = SHADE_LOOKUP_INDEX.byBare.get(noSsg);
      if (matchedBare) {
        found.set(matchedBare.code, matchedBare);
      }
    }
  }

  // Fallback: detect alphanumeric code patterns on page if nothing matched catalog
  if (found.size === 0) {
    const codeRegex = /\b(?:SSG[- ]?)?[A-Z]{1,4}[- ]?\d{2,5}\b/gi;
    const matches = joined.match(codeRegex) || [];
    for (const m of matches) {
      const code = cleanCodeKey(m);
      if (code.length >= 3 && code.length <= 16 && !found.has(code)) {
        found.set(code, {
          code,
          label: 'Detected from PDF text',
          isCatalogMatch: false,
        });
      }
      if (found.size >= 12) break;
    }
  }

  return Array.from(found.values()).slice(0, 24);
}

export async function extractPdfCataloguePages(
  file: File,
  onProgress?: (done: number, total: number) => void
): Promise<{ pages: ExtractedPdfPage[]; totalPdfPages: number }> {
  const pdfjsLib = await loadPdfJs();
  const buf = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buf) });
  const pdf = await loadingTask.promise;

  const totalPdfPages = pdf.numPages;
  const maxPagesToRead = Math.min(totalPdfPages, 120);
  const pages: ExtractedPdfPage[] = [];

  for (let pageNum = 1; pageNum <= maxPagesToRead; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    const targetMaxDim = 1400;
    const scale = Math.min(2.2, Math.max(1, targetMaxDim / Math.max(baseViewport.width, baseViewport.height)));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable for PDF rendering.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
    }).promise;

    const dataUrl = exportCanvasUnderLimit(canvas, 0.84);

    let detectedShades: DetectedPdfShade[] = [];
    try {
      const textContent = await page.getTextContent();
      const strs = (textContent.items as Array<{ str?: string }>)
        .map((it) => (typeof it?.str === 'string' ? it.str.trim() : ''))
        .filter(Boolean);
      detectedShades = detectShadeCodesFromPageText(strs);
    } catch {
      detectedShades = [];
    }

    pages.push({
      id: `pdf-p${pageNum}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pageNumber: pageNum,
      width: canvas.width,
      height: canvas.height,
      dataUrl,
      detectedShades,
    });

    onProgress?.(pageNum, maxPagesToRead);
  }

  return { pages, totalPdfPages };
}

function exportCanvasUnderLimit(
  canvas: HTMLCanvasElement,
  initialQuality = 0.84,
  maxChars = 235000
): string {
  let quality = initialQuality;
  let result = canvas.toDataURL('image/jpeg', quality);
  if (result.length <= maxChars) return result;

  let workingCanvas = canvas;
  for (let i = 0; i < 6 && result.length > maxChars; i++) {
    quality = Math.max(0.45, quality - 0.1);
    const nextW = Math.max(120, Math.round(workingCanvas.width * 0.8));
    const nextH = Math.max(120, Math.round(workingCanvas.height * 0.8));
    const shrunk = document.createElement('canvas');
    shrunk.width = nextW;
    shrunk.height = nextH;
    const sCtx = shrunk.getContext('2d');
    if (!sCtx) break;
    sCtx.fillStyle = '#FFFFFF';
    sCtx.fillRect(0, 0, nextW, nextH);
    sCtx.drawImage(workingCanvas, 0, 0, nextW, nextH);
    workingCanvas = shrunk;
    result = workingCanvas.toDataURL('image/jpeg', quality);
  }
  return result;
}

export async function cropDataUrlToJpeg(
  sourceDataUrl: string,
  cropNorm: { x: number; y: number; w: number; h: number },
  maxDim = 900,
  quality = 0.86
): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to load page image for cropping.'));
    el.src = sourceDataUrl;
  });

  const srcX = Math.max(0, Math.round(cropNorm.x * img.naturalWidth));
  const srcY = Math.max(0, Math.round(cropNorm.y * img.naturalHeight));
  const srcW = Math.max(10, Math.min(img.naturalWidth - srcX, Math.round(cropNorm.w * img.naturalWidth)));
  const srcH = Math.max(10, Math.min(img.naturalHeight - srcY, Math.round(cropNorm.h * img.naturalHeight)));

  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const dstW = Math.max(1, Math.round(srcW * scale));
  const dstH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = dstW;
  canvas.height = dstH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas unavailable.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, dstW, dstH);
  ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, dstW, dstH);

  return exportCanvasUnderLimit(canvas, quality);
}
