export interface ShadeAliasEntry {
  actualCode: string;
  aCode?: string;
  catalogueCode?: string;
  colorName: string;
  aliases: string[];
}

export const SHADE_ALIAS_ENTRIES: ShadeAliasEntry[] = [
  {
    actualCode: 'SSG 7041',
    aCode: 'A7041',
    catalogueCode: 'B700-2',
    colorName: 'Ivory',
    aliases: ['B700-2', 'B7002', 'B70002', 'A7041', '7041', 'SSG7041', 'IVORY'],
  },
  {
    actualCode: 'SSG 7042',
    aCode: 'A7042',
    catalogueCode: 'B700-3',
    colorName: 'Grey',
    aliases: ['B700-3', 'B7003', 'B70003', 'A7042', '7042', 'SSG7042', 'GREY'],
  },
  {
    actualCode: 'SSG 7043',
    aCode: 'A7043',
    catalogueCode: 'B700-5',
    colorName: 'Wood',
    aliases: ['B700-5', 'B7005', 'B70005', 'A7043', '7043', 'SSG7043', 'WOOD'],
  },
  {
    actualCode: 'SSG 7044',
    aCode: 'A7044',
    catalogueCode: 'B700-7',
    colorName: 'Ink Black',
    aliases: ['B700-7', 'B7007', 'B70007', 'A7044', '7044', 'SSG7044', 'INKBLACK', 'INKBLKACK'],
  },
  {
    actualCode: 'SSG 7045',
    aCode: 'A7045',
    catalogueCode: 'B700-8',
    colorName: 'Choco',
    aliases: ['B700-8', 'B7008', 'B70008', 'A7045', '7045', 'SSG7045', 'CHOCO'],
  },
  {
    actualCode: 'SSG 7046',
    aCode: 'A7046',
    catalogueCode: 'B700-12',
    colorName: 'Brown',
    aliases: ['B700-12', 'B70012', 'A7046', '7046', 'SSG7046', 'BROWN'],
  },
  {
    actualCode: 'SSG 7047',
    aCode: 'A7047',
    catalogueCode: 'B700-13',
    colorName: 'Dark Grey',
    aliases: ['B700-13', 'B70013', 'A7047', '7047', 'SSG7047', 'DARKGREY'],
  },
  {
    actualCode: 'SSG 7048',
    aCode: 'A7048',
    catalogueCode: 'B700-15',
    colorName: 'Black Coffee',
    aliases: ['B700-15', 'B70015', 'A7048', '7048', 'SSG7048', 'BLACKCOFFEE', 'BLACKCOFEE'],
  },
  {
    actualCode: 'SSG 7049',
    aCode: 'A7049',
    colorName: 'Blue',
    aliases: ['A7049', '7049', 'SSG7049', 'BLUE'],
  },
  {
    actualCode: 'B700-9',
    catalogueCode: 'B700-9',
    colorName: 'Red',
    aliases: ['B700-9', 'B7009', 'B70009', 'RED'],
  },
  {
    actualCode: 'SSG 7050',
    aCode: 'A7050',
    colorName: 'Green',
    aliases: ['A7050', '7050', 'SSG7050', 'GREEN'],
  },
  {
    actualCode: 'SSG 7051',
    aCode: 'A7051',
    colorName: 'Pink',
    aliases: ['A7051', '7051', 'SSG7051', 'PINK'],
  },
];

function normAliasToken(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

const ALIAS_LOOKUP_BY_ACTUAL = new Map<string, ShadeAliasEntry>();
const ALIAS_LOOKUP_BY_CODE = new Map<string, ShadeAliasEntry>();

for (const entry of SHADE_ALIAS_ENTRIES) {
  ALIAS_LOOKUP_BY_ACTUAL.set(normAliasToken(entry.actualCode), entry);
  ALIAS_LOOKUP_BY_CODE.set(normAliasToken(entry.actualCode), entry);
  if (entry.aCode) ALIAS_LOOKUP_BY_CODE.set(normAliasToken(entry.aCode), entry);
  if (entry.catalogueCode) ALIAS_LOOKUP_BY_CODE.set(normAliasToken(entry.catalogueCode), entry);
  for (const al of entry.aliases) {
    // Only bind unique code-like tokens (skip generic color names like "GREY" or "BROWN" for auto-transfer)
    const tok = normAliasToken(al);
    if (/\d/.test(tok)) {
      ALIAS_LOOKUP_BY_CODE.set(tok, entry);
    }
  }
}

export function getShadeAliasInfo(codeOrAlias: string): ShadeAliasEntry | null {
  const norm = normAliasToken(codeOrAlias);
  if (!norm) return null;
  return ALIAS_LOOKUP_BY_ACTUAL.get(norm) || ALIAS_LOOKUP_BY_CODE.get(norm) || null;
}

export function normalizeToActualShadeCode(rawCode: string): string {
  const trimmed = rawCode.trim();
  if (!trimmed) return trimmed;
  const norm = normAliasToken(trimmed);
  const found = ALIAS_LOOKUP_BY_CODE.get(norm);
  return found ? found.actualCode : trimmed;
}

export function matchesShadeAliasSearch(shadeCode: string, queryLower: string): boolean {
  const info = getShadeAliasInfo(shadeCode);
  if (!info) return false;
  const qNorm = normAliasToken(queryLower);
  if (info.colorName.toLowerCase().includes(queryLower)) return true;
  if (info.catalogueCode && info.catalogueCode.toLowerCase().includes(queryLower)) return true;
  if (info.aCode && info.aCode.toLowerCase().includes(queryLower)) return true;
  if (qNorm.length >= 2) {
    return info.aliases.some((al) => normAliasToken(al).includes(qNorm));
  }
  return false;
}
