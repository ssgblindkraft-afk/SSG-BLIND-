import { STARTER_CUSTOM_PRODUCTS } from '../data/customProductTemplates';
import type { CustomProductDefinition } from '../types';

export interface CatalogAccessOption {
  id: string;
  label: string;
  shortLabel: string;
  group: 'standard' | 'specialty' | 'custom';
  description: string;
  active: boolean;
}

export const STANDARD_CATALOG_IDS = [
  'roller-ready-with-pelmet',
  'roller-ready-without-pelmet',
  'zebra-blind',
  'wooden-blind',
  'roman-blind',
] as const;

export const STANDARD_CATALOG_OPTIONS: CatalogAccessOption[] = [
  {
    id: 'roller-ready-with-pelmet',
    label: 'Roller Blind (With Pelmet)',
    shortLabel: 'Roller (Pelmet)',
    group: 'standard',
    description: 'Ready-made Roller shades with aluminium fascia pelmet & bracket assembly',
    active: true,
  },
  {
    id: 'roller-ready-without-pelmet',
    label: 'Roller Blind (Without Pelmet)',
    shortLabel: 'Roller (No Pelmet)',
    group: 'standard',
    description: 'Open-roll Roller shades without top fascia pelmet',
    active: true,
  },
  {
    id: 'zebra-blind',
    label: 'Zebra Blind',
    shortLabel: 'Zebra',
    group: 'standard',
    description: 'Dual-layer sheer & privacy day-night combi shades',
    active: true,
  },
  {
    id: 'wooden-blind',
    label: 'Wooden Venetian Blind',
    shortLabel: 'Wooden',
    group: 'standard',
    description: 'Real basswood 50mm slatted Venetian blinds',
    active: true,
  },
  {
    id: 'roman-blind',
    label: 'Roman Blind',
    shortLabel: 'Roman',
    group: 'standard',
    description: 'Folded architectural fabric Roman shades',
    active: true,
  },
];

const BUILTIN_SPECIALTY_IDS = new Set(STARTER_CUSTOM_PRODUCTS.map((p) => p.id));

export function getAllCatalogOptions(
  customProducts: CustomProductDefinition[] = []
): CatalogAccessOption[] {
  type CustomProductLike = Omit<CustomProductDefinition, 'createdAt' | 'updatedAt'> &
    Partial<Pick<CustomProductDefinition, 'createdAt' | 'updatedAt'>>;
  const customMap = new Map<string, CustomProductLike>();
  for (const starter of STARTER_CUSTOM_PRODUCTS) {
    customMap.set(starter.id, starter);
  }
  for (const cp of customProducts) {
    if (cp && cp.id) {
      customMap.set(cp.id, cp);
    }
  }

  const specialtyAndCustom: CatalogAccessOption[] = Array.from(customMap.values()).map((cp) => ({
    id: cp.id,
    label: cp.name,
    shortLabel: cp.code || cp.name,
    group: BUILTIN_SPECIALTY_IDS.has(cp.id) ? 'specialty' : 'custom',
    description: cp.description || cp.categoryLabel,
    active: cp.active !== false,
  }));

  return [...STANDARD_CATALOG_OPTIONS, ...specialtyAndCustom];
}

export function sanitizeAllowedCatalogs(raw: unknown): string[] | undefined {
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

export function isCatalogRestricted(allowedCatalogs?: string[] | null): boolean {
  return Array.isArray(allowedCatalogs);
}

export function isCatalogAllowed(
  catalogId: string,
  allowedCatalogs?: string[] | null
): boolean {
  if (!Array.isArray(allowedCatalogs)) return true;
  return allowedCatalogs.includes(catalogId);
}

export function getAllowedRollerPelmetOptions(allowedCatalogs?: string[] | null): {
  allowWithPelmet: boolean;
  allowWithoutPelmet: boolean;
} {
  if (!Array.isArray(allowedCatalogs)) {
    return { allowWithPelmet: true, allowWithoutPelmet: true };
  }
  return {
    allowWithPelmet: allowedCatalogs.includes('roller-ready-with-pelmet'),
    allowWithoutPelmet: allowedCatalogs.includes('roller-ready-without-pelmet'),
  };
}

export function isRollerFamilyAllowed(allowedCatalogs?: string[] | null): boolean {
  const { allowWithPelmet, allowWithoutPelmet } = getAllowedRollerPelmetOptions(allowedCatalogs);
  return allowWithPelmet || allowWithoutPelmet;
}

export function isAnyStandardCatalogAllowed(allowedCatalogs?: string[] | null): boolean {
  if (!Array.isArray(allowedCatalogs)) return true;
  return STANDARD_CATALOG_IDS.some((id) => allowedCatalogs.includes(id));
}

export function isBlindFamilyAllowed(
  blindFamily: 'Roller' | 'Zebra' | 'Wooden' | 'Roman',
  allowedCatalogs?: string[] | null
): boolean {
  if (!Array.isArray(allowedCatalogs)) return true;
  if (blindFamily === 'Roller') return isRollerFamilyAllowed(allowedCatalogs);
  if (blindFamily === 'Zebra') return allowedCatalogs.includes('zebra-blind');
  if (blindFamily === 'Wooden') return allowedCatalogs.includes('wooden-blind');
  if (blindFamily === 'Roman') return allowedCatalogs.includes('roman-blind');
  return true;
}

export function normalizeAllowedPelmetChoice(
  requestedWithPelmet: boolean,
  allowedCatalogs?: string[] | null
): boolean {
  const { allowWithPelmet, allowWithoutPelmet } = getAllowedRollerPelmetOptions(allowedCatalogs);
  if (allowWithPelmet && allowWithoutPelmet) return requestedWithPelmet;
  if (allowWithPelmet) return true;
  if (allowWithoutPelmet) return false;
  return requestedWithPelmet;
}

export function formatAllowedCatalogsSummary(
  allowedCatalogs?: string[] | null,
  customProducts: CustomProductDefinition[] = []
): string {
  if (!Array.isArray(allowedCatalogs)) return 'All Catalogs';
  if (allowedCatalogs.length === 0) return 'No Catalogs Assigned';
  const optionMap = new Map(
    getAllCatalogOptions(customProducts).map((o) => [o.id, o.shortLabel])
  );
  const labels = allowedCatalogs.map((id) => optionMap.get(id) || id);
  if (labels.length <= 2) {
    return labels.join(', ');
  }
  return `${labels.length} Catalogs (${labels.slice(0, 2).join(', ')} +${labels.length - 2})`;
}
