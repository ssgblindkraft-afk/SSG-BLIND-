import { SHADE_CATALOG } from '../data/catalog';
import { getShadeAliasInfo } from '../data/shadeAliases';
import { isBlindFamilyAllowed } from './catalogAccess';
import type { ShadeCategory, ShadeMaterial, ShadeProduct } from '../types';

export type BlindFamily = 'Roller' | 'Zebra' | 'Wooden' | 'Roman';

export interface ShadeMatch {
  key: string;
  shadeCode: string;
  normalizedFull: string;
  normalizedNoSsg: string;
  normalizedBare: string;
  aliasTokens: string[];
  catalogueCode?: string;
  colorName?: string;
  blindFamily: BlindFamily;
  defaultProductId: string;
  category: ShadeCategory;
  material: ShadeMaterial;
  product: ShadeProduct;
}

export interface ShadeResolutionResult {
  exactMatches: ShadeMatch[];
  suggestions: ShadeMatch[];
}

function normalizeToken(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function stripSsg(norm: string): string {
  return norm.startsWith('SSG') ? norm.slice(3) : norm;
}

function stripLeadingLetters(norm: string): string {
  return norm.replace(/^[A-Z]+/, '');
}

function getFamilyForProduct(productId: string): BlindFamily {
  if (productId.startsWith('roller-ready')) return 'Roller';
  if (productId === 'zebra-blind') return 'Zebra';
  if (productId === 'wooden-blind') return 'Wooden';
  return 'Roman';
}

// Build flat index once from catalog (deduplicating With/Without Pelmet roller copies under 'Roller')
export const ALL_SHADE_INDEX: ShadeMatch[] = (() => {
  const entries: ShadeMatch[] = [];
  const seenKeys = new Set<string>();

  for (const product of SHADE_CATALOG) {
    // Only index Roller once via roller-ready-with-pelmet; user picks pelmet option dynamically when Roller
    if (product.id === 'roller-ready-without-pelmet') continue;
    const blindFamily = getFamilyForProduct(product.id);

    for (const material of product.materials) {
      for (const shadeCode of material.shadeCodes) {
        const normalizedFull = normalizeToken(shadeCode);
        const normalizedNoSsg = stripSsg(normalizedFull);
        const normalizedBare = stripLeadingLetters(normalizedNoSsg);
        const key = `${blindFamily}:${material.code}:${normalizedFull}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        const aliasInfo = getShadeAliasInfo(shadeCode);
        const aliasTokens = aliasInfo
          ? Array.from(new Set(aliasInfo.aliases.map(normalizeToken).filter(Boolean)))
          : [];

        entries.push({
          key,
          shadeCode,
          normalizedFull,
          normalizedNoSsg,
          normalizedBare,
          aliasTokens,
          ...(aliasInfo?.catalogueCode ? { catalogueCode: aliasInfo.catalogueCode } : {}),
          ...(aliasInfo?.colorName ? { colorName: aliasInfo.colorName } : {}),
          blindFamily,
          defaultProductId: product.id,
          category: product.category,
          material,
          product,
        });
      }
    }
  }
  return entries;
})();

export function resolveShadeQuery(
  rawQuery: string,
  allowedCatalogs?: string[] | null
): ShadeResolutionResult {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return { exactMatches: [], suggestions: [] };
  }

  const qFull = normalizeToken(trimmed);
  const qNoSsg = stripSsg(qFull);
  if (!qFull) {
    return { exactMatches: [], suggestions: [] };
  }

  const searchableIndex = Array.isArray(allowedCatalogs)
    ? ALL_SHADE_INDEX.filter((m) => isBlindFamilyAllowed(m.blindFamily, allowedCatalogs))
    : ALL_SHADE_INDEX;

  if (searchableIndex.length === 0) {
    return { exactMatches: [], suggestions: [] };
  }

  // Tier 1: Exact full normalized match or exact code-alias match (e.g. "B700-2", "A7041", "SSG 7041")
  const tier1 = searchableIndex.filter(
    (m) => m.normalizedFull === qFull || (/\d/.test(qFull) && m.aliasTokens.includes(qFull))
  );

  // Tier 2: Exact match ignoring optional "SSG" prefix (e.g. "2052" -> "SSG2052", "1501BO" -> Roller+Roman)
  const tier2 =
    tier1.length > 0
      ? []
      : searchableIndex.filter(
          (m) => m.normalizedNoSsg === qNoSsg || m.normalizedNoSsg === qFull
        );

  // Tier 3: Exact numeric/bare suffix match if user typed e.g. "501" for "DM501" or "2601"
  const tier3 =
    tier1.length > 0 || tier2.length > 0 || qNoSsg.length < 2
      ? []
      : searchableIndex.filter((m) => m.normalizedBare === qNoSsg && m.normalizedBare.length >= 2);

  const exactMatches = tier1.length > 0 ? tier1 : tier2.length > 0 ? tier2 : tier3;

  // Build compact autocomplete suggestions when searching/typing
  const qLower = trimmed.toLowerCase();
  const suggestionMatches: ShadeMatch[] = [];
  const seenSuggestionKey = new Set<string>(exactMatches.map((m) => m.key));

  for (const m of searchableIndex) {
    if (seenSuggestionKey.has(m.key)) continue;
    const prefixMatch =
      m.normalizedFull.startsWith(qFull) ||
      m.normalizedNoSsg.startsWith(qNoSsg) ||
      m.normalizedBare.startsWith(qNoSsg) ||
      m.aliasTokens.some((tok) => tok.startsWith(qFull));
    const nameMatch =
      qLower.length >= 2 &&
      (m.material.name.toLowerCase().includes(qLower) ||
        m.material.collection.toLowerCase().includes(qLower) ||
        m.shadeCode.toLowerCase().includes(qLower) ||
        (m.colorName ? m.colorName.toLowerCase().includes(qLower) : false) ||
        (m.catalogueCode ? m.catalogueCode.toLowerCase().includes(qLower) : false));

    if (prefixMatch || nameMatch) {
      suggestionMatches.push(m);
      seenSuggestionKey.add(m.key);
      if (suggestionMatches.length >= 12) break;
    }
  }

  return {
    exactMatches,
    suggestions: [...exactMatches, ...suggestionMatches].slice(0, 14),
  };
}

export function getRollerProductVariant(withPelmet: boolean): ShadeProduct {
  return (
    SHADE_CATALOG.find(
      (p) => p.id === (withPelmet ? 'roller-ready-with-pelmet' : 'roller-ready-without-pelmet')
    ) || SHADE_CATALOG[0]
  );
}
