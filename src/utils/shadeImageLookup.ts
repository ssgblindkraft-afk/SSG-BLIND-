import { SHADE_CATALOG } from '../data/catalog';
import { normalizeToActualShadeCode } from '../data/shadeAliases';
import { resolveShadeQuery } from './shadeResolver';
import { resolveApiUrl } from '../api';

function cleanCodeKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

function stripPunct(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function stripSsgPrefix(norm: string): string {
  return norm.startsWith('SSG') ? norm.slice(3) : norm;
}

export function resolveShadeImageUrl(
  shadeImages: Record<string, string> | undefined,
  shadeCode?: string,
  materialCode?: string
): string | null {
  if (!shadeImages) return null;
  const entries = Object.entries(shadeImages);
  if (entries.length === 0) return null;

  const formatUrl = (u: string) => (u.startsWith('/api/') ? resolveApiUrl(u) : u);

  const rawCandidates = [shadeCode, materialCode].filter(
    (c): c is string => typeof c === 'string' && c.trim().length > 0
  );
  const candidates: string[] = [];
  for (const c of rawCandidates) {
    candidates.push(c);
    const mapped = normalizeToActualShadeCode(c);
    if (mapped && mapped !== c.trim()) {
      candidates.push(mapped);
    }
  }

  for (const cand of candidates) {
    const cleaned = cleanCodeKey(cand);
    if (cleaned && shadeImages[cleaned]) return formatUrl(shadeImages[cleaned]);

    const noPunct = stripPunct(cand);
    if (noPunct && shadeImages[noPunct]) return formatUrl(shadeImages[noPunct]);

    const noSsg = stripSsgPrefix(noPunct);
    if (noSsg && shadeImages[noSsg]) return formatUrl(shadeImages[noSsg]);
    if (noSsg && shadeImages[`SSG${noSsg}`]) return formatUrl(shadeImages[`SSG${noSsg}`]);

    // Normalized fallback compare against stored map keys
    for (const [k, url] of entries) {
      const kNorm = stripPunct(k);
      if (kNorm === noPunct || (noSsg.length >= 2 && stripSsgPrefix(kNorm) === noSsg)) {
        return formatUrl(url);
      }
    }
  }

  return null;
}

export function matchFilenameToShadeCode(fileName: string): {
  matchedCode: string;
  label: string;
  isCatalogMatch: boolean;
} {
  const baseName = fileName.replace(/\.[^.]+$/, '').trim();
  const res = resolveShadeQuery(baseName);
  if (res.exactMatches.length > 0) {
    const first = res.exactMatches[0];
    return {
      matchedCode: cleanCodeKey(first.shadeCode),
      label: `${first.blindFamily} · ${first.material.name}`,
      isCatalogMatch: true,
    };
  }

  const baseNoPunct = stripPunct(baseName);
  if (baseNoPunct) {
    for (const product of SHADE_CATALOG) {
      for (const mat of product.materials) {
        if (stripPunct(mat.code) === baseNoPunct) {
          return {
            matchedCode: cleanCodeKey(mat.code),
            label: `${product.name} · ${mat.name} (Design)`,
            isCatalogMatch: true,
          };
        }
      }
    }
  }

  if (res.suggestions.length > 0 && baseNoPunct.length >= 3) {
    const sug = res.suggestions[0];
    if (sug.normalizedFull === baseNoPunct || sug.normalizedNoSsg === baseNoPunct) {
      return {
        matchedCode: cleanCodeKey(sug.shadeCode),
        label: `${sug.blindFamily} · ${sug.material.name}`,
        isCatalogMatch: true,
      };
    }
  }

  return {
    matchedCode: cleanCodeKey(baseName).slice(0, 60) || 'SHADE',
    label: 'Custom / design code',
    isCatalogMatch: false,
  };
}

export async function compressImageFileToDataUrl(
  file: File,
  maxDim = 900,
  quality = 0.72,
  maxDataUrlLen = 95000
): Promise<string> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('Image processing requires browser environment');
  }

  let drawable: CanvasImageSource | null = null;
  let bitmapToClose: ImageBitmap | null = null;
  let objectUrl = '';
  let srcW = 800;
  let srcH = 800;

  try {
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        bitmapToClose = bitmap;
        drawable = bitmap;
        srcW = bitmap.width || 800;
        srcH = bitmap.height || 800;
      } catch {
        // Fallback to HTMLImageElement below
      }
    }

    if (!drawable) {
      objectUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Invalid or unsupported image file. Please try JPEG or PNG.'));
        el.src = objectUrl;
      });
      drawable = img;
      srcW = img.naturalWidth || img.width || 800;
      srcH = img.naturalHeight || img.height || 800;
    }

    let currentMaxDim = maxDim;
    let currentQuality = quality;
    let bestResult = '';

    for (let attempt = 0; attempt < 6; attempt++) {
      const scale = Math.min(1, currentMaxDim / Math.max(srcW, srcH));
      const dstW = Math.max(1, Math.round(srcW * scale));
      const dstH = Math.max(1, Math.round(srcH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = dstW;
      canvas.height = dstH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas unavailable');
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, dstW, dstH);
      ctx.drawImage(drawable, 0, 0, dstW, dstH);

      // Try WebP first (smallest format for Cloud Firestore), fallback to JPEG if unsupported or larger
      const webpCandidate = canvas.toDataURL('image/webp', currentQuality);
      const jpegCandidate = canvas.toDataURL('image/jpeg', currentQuality);
      const candidate =
        webpCandidate.startsWith('data:image/webp') && webpCandidate.length < jpegCandidate.length
          ? webpCandidate
          : jpegCandidate;

      if (!bestResult || candidate.length < bestResult.length) {
        bestResult = candidate;
      }
      if (candidate.length <= maxDataUrlLen) {
        return candidate;
      }
      currentQuality = Math.max(0.42, currentQuality - 0.1);
      currentMaxDim = Math.round(currentMaxDim * 0.78);
    }

    return bestResult;
  } finally {
    if (bitmapToClose) {
      bitmapToClose.close();
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
