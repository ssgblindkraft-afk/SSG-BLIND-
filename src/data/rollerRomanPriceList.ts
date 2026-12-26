import type { ShadeMaterial } from '../types';

function makePrefixCodes(prefix: string, nums: Array<number | string>): string[] {
  return nums.map((n) => `${prefix}${n}`);
}

interface Souvenir20Row {
  id: string;
  label: string;
  description: 'Translucent' | 'Black Out';
  shadeCodes: string[];
  rollerRate: number;
  romanRate?: number;
  swatchHex: string;
}

/**
 * 1. ROLLER Basic READY BLINDS w.e.f. 01.05.26 (10 Designs)
 */
const ROLLER_BASIC_MATERIALS: ShadeMaterial[] = [
  {
    code: 'RL-BASIC-ECO-BO',
    name: 'Eco Black Out',
    collection: 'Roller Basic',
    composition: 'Black Out Polyester Coated Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#373C42',
    ratePerSqFt: 110,
    shadeCodes: makePrefixCodes('SSG ', [1011, 1012, 1013, 1014, 1015, 1016]),
  },
  {
    code: 'RL-BASIC-JUTE-2',
    name: 'Jute-2',
    collection: 'Roller Basic',
    composition: 'Textured Translucent Jute Weave',
    opacityLabel: 'Translucent',
    swatchHex: '#C2B299',
    ratePerSqFt: 150,
    shadeCodes: makePrefixCodes('SSG ', [1031, 1032, 1033, 1034]),
  },
  {
    code: 'RL-BASIC-JUTE',
    name: 'Jute',
    collection: 'Roller Basic',
    composition: 'Translucent Jute Weave',
    opacityLabel: 'Translucent',
    swatchHex: '#B6A48A',
    ratePerSqFt: 120,
    shadeCodes: makePrefixCodes('SSG ', [1041, 1042, 1043]),
  },
  {
    code: 'RL-BASIC-FOLDED',
    name: 'Folded',
    collection: 'Roller Basic',
    composition: 'Translucent Folded Texture',
    opacityLabel: 'Translucent',
    swatchHex: '#D8CFC2',
    ratePerSqFt: 140,
    shadeCodes: makePrefixCodes('SSG ', [1051, 1052, 1053, 1054, 1055]),
  },
  {
    code: 'RL-BASIC-SUNSCREEN-3',
    name: 'Sunscreen 3%',
    collection: 'Roller Basic',
    composition: '3% Openness Solar Screen Mesh',
    opacityLabel: '3% Openness',
    swatchHex: '#8D9399',
    ratePerSqFt: 120,
    shadeCodes: makePrefixCodes('SSG ', [1241, 1243, 1245]),
  },
  {
    code: 'RL-BASIC-SUNSCREEN-5',
    name: 'Sunscreen 5%',
    collection: 'Roller Basic',
    composition: '5% Openness Solar Screen Mesh',
    opacityLabel: '5% Openness',
    swatchHex: '#A7ACB2',
    ratePerSqFt: 120,
    shadeCodes: makePrefixCodes('SSG ', [1242, 1244, 1246]),
  },
  {
    code: 'RL-BASIC-FLORAL',
    name: 'Floral',
    collection: 'Roller Basic',
    composition: 'Translucent Floral Jacquard',
    opacityLabel: 'Translucent',
    swatchHex: '#DDD3C7',
    ratePerSqFt: 100,
    shadeCodes: ['SSG 1271'],
  },
  {
    code: 'RL-BASIC-BLIND-MAGIC',
    name: 'Blind Magic Roller',
    collection: 'Roller Basic',
    composition: 'Room Darkening Roller Fabric',
    opacityLabel: 'Room Darkening',
    swatchHex: '#63686E',
    ratePerSqFt: 260,
    shadeCodes: ['SSG 2601', 'SSG 2602', 'SSG 2603', 'SSG 2605', 'SSG 2607', 'SSG 2610 (STEEL)'],
  },
  {
    code: 'RL-BASIC-OPERA',
    name: 'Opera Roller',
    collection: 'Roller Basic',
    composition: 'Room Darkening Opera Roller Fabric',
    opacityLabel: 'Room Darkening',
    swatchHex: '#7A6351',
    ratePerSqFt: 260,
    shadeCodes: ['SSG 2609', 'SSG 2610 (WOOD)', 'SSG 2611'],
  },
  {
    code: 'RL-BASIC-GRANULAR',
    name: 'Granular',
    collection: 'Roller Basic',
    composition: 'Black Out Granular Weave',
    opacityLabel: 'Black Out',
    swatchHex: '#4F545A',
    ratePerSqFt: 160,
    shadeCodes: ['SSG 1262'],
  },
];

/**
 * 2. ROLLER SOUVENIER READY BLINDS w.e.f. 01.05.2026 (11 Designs — Both Roller & Roman RRP)
 */
interface SouvenirRollerRow {
  id: string;
  name: string;
  shadeCodes: string[];
  rollerRate: number;
  romanRate: number;
  swatchHex: string;
}

const SOUVENIR_ROLLER_ROWS: SouvenirRollerRow[] = [
  {
    id: 'CCIRCLE',
    name: 'Circle (Printed)',
    shadeCodes: ['1062', '1063', '1065', '1066', '1067'],
    rollerRate: 140,
    romanRate: 280,
    swatchHex: '#B6AEA2',
  },
  {
    id: 'CHESS',
    name: 'Chess Pattern',
    shadeCodes: ['1112', '1113', '1114', '1115'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#4F5258',
  },
  {
    id: 'TIMBRA',
    name: 'Timbra Magic',
    shadeCodes: ['1124', '1125', '1126', '1127'],
    rollerRate: 150,
    romanRate: 290,
    swatchHex: '#8E735B',
  },
  {
    id: 'WEAVE',
    name: 'Weave',
    shadeCodes: ['1141', '1142', '1143', '1144'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#706B64',
  },
  {
    id: 'LINEN-PLAIN',
    name: 'Linen Plain',
    shadeCodes: ['1181', '1182', '1183', '1184'],
    rollerRate: 150,
    romanRate: 290,
    swatchHex: '#D5CBBF',
  },
  {
    id: 'LINEN-FLOWER',
    name: 'Linen Flower',
    shadeCodes: ['1191', '1192', '1193', '1194'],
    rollerRate: 150,
    romanRate: 290,
    swatchHex: '#C7BBB0',
  },
  {
    id: 'BIG-CIRCLE',
    name: 'Big Circle',
    shadeCodes: ['1231', '1232', '1233', '1234'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#63605B',
  },
  {
    id: 'HIEROGLYPHIC',
    name: 'Hieroglyphic',
    shadeCodes: ['1211', '1212', '1213'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#59554F',
  },
  {
    id: 'ZIGZAG-MAGIC',
    name: 'Zigzag Magic',
    shadeCodes: ['1081', '1082', '1084'],
    rollerRate: 150,
    romanRate: 290,
    swatchHex: '#9E968A',
  },
  {
    id: 'SUEDE-SQUARE',
    name: 'Suede Square',
    shadeCodes: ['1161', '1162', '1163', '1164', '1165'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#7B6D61',
  },
  {
    id: 'NEW-CIRCLE',
    name: 'New Circle',
    shadeCodes: ['1135'],
    rollerRate: 150,
    romanRate: 290,
    swatchHex: '#8C8479',
  },
];

/**
 * 3. ROLLER SOUVENIER 2.0 READY BLINDS w.e.f. 01-05-26 (16 Designs — Translucent Roller only, Black Out Roller + Roman)
 */
const SOUVENIR_20_ROWS: Souvenir20Row[] = [
  {
    id: '1501TL',
    label: 'Souvenir 2.0 — 1501TL Series',
    description: 'Translucent',
    shadeCodes: ['SSG 1501TL', 'SSG 1502TL'],
    rollerRate: 130,
    swatchHex: '#E5DFD3',
  },
  {
    id: '1501BO',
    label: 'Souvenir 2.0 — 1501BO Series',
    description: 'Black Out',
    shadeCodes: ['SSG 1501BO', 'SSG 1502BO', 'SSG 1503BO'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#3D4249',
  },
  {
    id: '1511BO',
    label: 'Souvenir 2.0 — 1511BO Series',
    description: 'Black Out',
    shadeCodes: ['SSG 1511BO', 'SSG 1512BO', 'SSG 1513BO', 'SSG 1514BO'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#4E4A45',
  },
  {
    id: '1521BO',
    label: 'Souvenir 2.0 — 1521BO Series',
    description: 'Black Out',
    shadeCodes: ['SSG 1521BO', 'SSG 1522BO', 'SSG 1523BO'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#5C5852',
  },
  {
    id: '1531BO',
    label: 'Souvenir 2.0 — 1531BO Series',
    description: 'Black Out',
    shadeCodes: ['SSG 1531BO', 'SSG 1532BO', 'SSG 1533BO'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#6B665F',
  },
  {
    id: '1541BO',
    label: 'Souvenir 2.0 — 1541BO Series',
    description: 'Black Out',
    shadeCodes: ['SSG 1541BO', 'SSG 1542BO', 'SSG 1543BO'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#464C53',
  },
  {
    id: '1551BO',
    label: 'Souvenir 2.0 — 1551BO Series',
    description: 'Black Out',
    shadeCodes: ['SSG 1551BO', 'SSG 1552BO', 'SSG 1553BO', 'SSG 1554BO'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#59534C',
  },
  {
    id: '1561BO',
    label: 'Souvenir 2.0 — 1561BO Series',
    description: 'Black Out',
    shadeCodes: ['SSG 1561BO', 'SSG 1562BO', 'SSG 1563BO', 'SSG 1564BO'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#35383E',
  },
  {
    id: '1571BO',
    label: 'Souvenir 2.0 — 1571BO Series',
    description: 'Black Out',
    shadeCodes: ['SSG 1571BO', 'SSG 1572BO', 'SSG 1573BO', 'SSG 1574BO'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#635D55',
  },
  {
    id: '1581TL',
    label: 'Souvenir 2.0 — 1581TL Series',
    description: 'Translucent',
    shadeCodes: ['SSG 1581TL', 'SSG 1582TL'],
    rollerRate: 130,
    swatchHex: '#DED7C9',
  },
  {
    id: '1581BO',
    label: 'Souvenir 2.0 — 1581BO Series',
    description: 'Black Out',
    shadeCodes: ['SSG 1581BO', 'SSG 1582BO', 'SSG 1583BO', 'SSG 1584BO', 'SSG 1585BO'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#43464B',
  },
  {
    id: '1591TL',
    label: 'Souvenir 2.0 — 1591TL Series',
    description: 'Translucent',
    shadeCodes: ['SSG 1591TL', 'SSG 1592TL'],
    rollerRate: 130,
    swatchHex: '#D8D1C4',
  },
  {
    id: '1591BO',
    label: 'Souvenir 2.0 — 1591BO Series',
    description: 'Black Out',
    shadeCodes: ['SSG 1591BO', 'SSG 1592BO', 'SSG 1593BO', 'SSG 1594BO'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#544F48',
  },
  {
    id: '1601BO',
    label: 'Souvenir 2.0 — 1601BO Series',
    description: 'Black Out',
    shadeCodes: ['SSG 1601BO', 'SSG 1602BO', 'SSG 1603BO', 'SSG 1604BO'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#4A4E54',
  },
  {
    id: '1611BO',
    label: 'Souvenir 2.0 — 1611BO Series',
    description: 'Black Out',
    shadeCodes: ['SSG 1611BO', 'SSG 1612BO', 'SSG 1613BO', 'SSG 1614BO', 'SSG 1615BO'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#3B3E44',
  },
  {
    id: '1623BO',
    label: 'Souvenir 2.0 — 1623BO Series',
    description: 'Black Out',
    shadeCodes: ['SSG 1623BO', 'SSG 1624BO', 'SSG 1625BO', 'SSG 1626BO'],
    rollerRate: 170,
    romanRate: 310,
    swatchHex: '#5F5951',
  },
];

/**
 * 4. ROLLER SOUVENIER 3.0 READY BLINDS w.e.f. 01-05-26 (11 Designs)
 */
const SOUVENIR_30_MATERIALS: ShadeMaterial[] = [
  {
    code: 'RL-S30-1701',
    name: 'Souvenir 3.0 — SSG1701 Series',
    collection: 'Souvenir 3.0',
    composition: 'Black Out Souvenir 3.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#45484E',
    ratePerSqFt: 190,
    shadeCodes: makePrefixCodes('SSG', [1701, 1702, 1703]),
  },
  {
    code: 'RL-S30-1711',
    name: 'Souvenir 3.0 — SSG1711 Series',
    collection: 'Souvenir 3.0',
    composition: 'Black Out Souvenir 3.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#55514B',
    ratePerSqFt: 170,
    shadeCodes: makePrefixCodes('SSG', [1711, 1712, 1713]),
  },
  {
    code: 'RL-S30-1721',
    name: 'Souvenir 3.0 — SSG1721 Series',
    collection: 'Souvenir 3.0',
    composition: 'Black Out Souvenir 3.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#635D55',
    ratePerSqFt: 170,
    shadeCodes: makePrefixCodes('SSG', [1721, 1722, 1723]),
  },
  {
    code: 'RL-S30-1731',
    name: 'Souvenir 3.0 — SSG1731 Series',
    collection: 'Souvenir 3.0',
    composition: 'Black Out Souvenir 3.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#6F6A62',
    ratePerSqFt: 160,
    shadeCodes: makePrefixCodes('SSG', [1731, 1732, 1733]),
  },
  {
    code: 'RL-S30-1741',
    name: 'Souvenir 3.0 — SSG1741 Series',
    collection: 'Souvenir 3.0',
    composition: 'Black Out Souvenir 3.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#7B756B',
    ratePerSqFt: 160,
    shadeCodes: makePrefixCodes('SSG', [1741, 1742, 1743, 1744, 1745, 1746]),
  },
  {
    code: 'RL-S30-1751',
    name: 'Souvenir 3.0 — SSG1751 Series',
    collection: 'Souvenir 3.0',
    composition: 'Black Out Souvenir 3.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#534F49',
    ratePerSqFt: 170,
    shadeCodes: makePrefixCodes('SSG', [1751, 1752, 1753, 1754]),
  },
  {
    code: 'RL-S30-1761',
    name: 'Souvenir 3.0 — SSG1761 Series',
    collection: 'Souvenir 3.0',
    composition: 'Black Out Souvenir 3.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#474A50',
    ratePerSqFt: 170,
    shadeCodes: makePrefixCodes('SSG', [1761, 1762, 1763, 1764, 1765]),
  },
  {
    code: 'RL-S30-1771',
    name: 'Souvenir 3.0 — SSG1771 Series',
    collection: 'Souvenir 3.0',
    composition: 'Black Out Souvenir 3.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#847D72',
    ratePerSqFt: 150,
    shadeCodes: makePrefixCodes('SSG', [1771, 1772, 1773, 1774, 1775, 1776, 1777]),
  },
  {
    code: 'RL-S30-1781',
    name: 'Souvenir 3.0 — SSG1781 Series',
    collection: 'Souvenir 3.0',
    composition: 'Black Out Souvenir 3.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#69645C',
    ratePerSqFt: 160,
    shadeCodes: makePrefixCodes('SSG', [1781, 1782, 1783, 1784, 1785, 1786, 1787]),
  },
  {
    code: 'RL-S30-1791',
    name: 'Souvenir 3.0 — SSG1791 Series',
    collection: 'Souvenir 3.0',
    composition: 'Black Out Souvenir 3.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#4E5258',
    ratePerSqFt: 170,
    shadeCodes: makePrefixCodes('SSG', [1791, 1792, 1793, 1794, 1795, 1796]),
  },
  {
    code: 'RL-S30-1801',
    name: 'Souvenir 3.0 — SSG1801 Series',
    collection: 'Souvenir 3.0',
    composition: 'Black Out Souvenir 3.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#59554E',
    ratePerSqFt: 170,
    shadeCodes: makePrefixCodes('SSG', [1801, 1802, 1803, 1804, 1805]),
  },
];

/**
 * 5. ROLLER SOUVENIER 4.0 READY BLINDS w.e.f. 01.05.2026 (8 Designs)
 */
const SOUVENIR_40_MATERIALS: ShadeMaterial[] = [
  {
    code: 'RL-S40-2001',
    name: 'Souvenir 4.0 — SSG2001 Series',
    collection: 'Souvenir 4.0',
    composition: 'Black Out Souvenir 4.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#54585E',
    ratePerSqFt: 160,
    shadeCodes: makePrefixCodes('SSG', [2001, 2002, 2003, 2004, 2005, 2006]),
  },
  {
    code: 'RL-S40-2011',
    name: 'Souvenir 4.0 — SSG2011 Series',
    collection: 'Souvenir 4.0',
    composition: 'Black Out Souvenir 4.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#615D57',
    ratePerSqFt: 160,
    shadeCodes: makePrefixCodes('SSG', [2011, 2012, 2013, 2014, 2015, 2016]),
  },
  {
    code: 'RL-S40-2021',
    name: 'Souvenir 4.0 — SSG2021 Series',
    collection: 'Souvenir 4.0',
    composition: 'Black Out Souvenir 4.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#7A746B',
    ratePerSqFt: 150,
    shadeCodes: makePrefixCodes('SSG', [2021, 2022, 2023, 2024, 2025]),
  },
  {
    code: 'RL-S40-2031',
    name: 'Souvenir 4.0 — SSG2031 Series',
    collection: 'Souvenir 4.0',
    composition: 'Black Out Souvenir 4.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#847D74',
    ratePerSqFt: 150,
    shadeCodes: makePrefixCodes('SSG', [2031, 2032, 2033, 2034, 2035, 2036]),
  },
  {
    code: 'RL-S40-2041',
    name: 'Souvenir 4.0 — SSG2041 Series',
    collection: 'Souvenir 4.0',
    composition: 'Black Out Souvenir 4.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#5D5A54',
    ratePerSqFt: 160,
    shadeCodes: makePrefixCodes('SSG', [2041, 2042, 2043, 2044, 2045, 2046, 2047, 2048]),
  },
  {
    code: 'RL-S40-2051',
    name: 'Souvenir 4.0 — SSG2051 Series',
    collection: 'Souvenir 4.0',
    composition: 'Black Out Souvenir 4.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#4F5359',
    ratePerSqFt: 160,
    shadeCodes: makePrefixCodes('SSG', [2051, 2052, 2053, 2054]),
  },
  {
    code: 'RL-S40-2061',
    name: 'Souvenir 4.0 — SSG2061 Series',
    collection: 'Souvenir 4.0',
    composition: 'Black Out Souvenir 4.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#69635B',
    ratePerSqFt: 160,
    shadeCodes: makePrefixCodes('SSG', [2061, 2062, 2063, 2064]),
  },
  {
    code: 'RL-S40-2071',
    name: 'Souvenir 4.0 — SSG2071 Series',
    collection: 'Souvenir 4.0',
    composition: 'Black Out Souvenir 4.0 Fabric',
    opacityLabel: 'Black Out',
    swatchHex: '#736D64',
    ratePerSqFt: 150,
    shadeCodes: makePrefixCodes('SSG', [2071, 2072, 2073, 2074]),
  },
];

const SOUVENIR_ROLLER_FOR_ROLLER: ShadeMaterial[] = SOUVENIR_ROLLER_ROWS.map((row) => ({
  code: `RL-SR-${row.id}`,
  name: row.name,
  collection: 'Souvenir Roller',
  composition: 'Black Out Souvenir Designer Roller Fabric',
  opacityLabel: 'Black Out',
  swatchHex: row.swatchHex,
  ratePerSqFt: row.rollerRate,
  shadeCodes: row.shadeCodes,
}));

const SOUVENIR_ROLLER_FOR_ROMAN: ShadeMaterial[] = SOUVENIR_ROLLER_ROWS.map((row) => ({
  code: `RM-SR-${row.id}`,
  name: row.name,
  collection: 'Souvenir Roller',
  composition: 'Black Out Souvenir Roman Fabric',
  opacityLabel: 'Black Out',
  swatchHex: row.swatchHex,
  ratePerSqFt: row.romanRate,
  shadeCodes: row.shadeCodes,
}));

const SOUVENIR_20_FOR_ROLLER: ShadeMaterial[] = SOUVENIR_20_ROWS.map((row) => ({
  code: `RL-S20-${row.id}`,
  name: row.label,
  collection: 'Souvenir 2.0',
  composition: `Souvenir 2.0 ${row.description} Fabric`,
  opacityLabel: row.description,
  swatchHex: row.swatchHex,
  ratePerSqFt: row.rollerRate,
  shadeCodes: row.shadeCodes,
}));

const SOUVENIR_20_FOR_ROMAN: ShadeMaterial[] = SOUVENIR_20_ROWS.filter(
  (row): row is Souvenir20Row & { romanRate: number } => typeof row.romanRate === 'number'
).map((row) => ({
  code: `RM-S20-${row.id}`,
  name: row.label,
  collection: 'Souvenir 2.0',
  composition: `Souvenir 2.0 ${row.description} Roman Fabric`,
  opacityLabel: row.description,
  swatchHex: row.swatchHex,
  ratePerSqFt: row.romanRate,
  shadeCodes: row.shadeCodes,
}));

// Roller Ready Blinds (With Pelmet & Without Pelmet): 56 designs across 5 series
export const ROLLER_MATERIALS: ShadeMaterial[] = [
  ...ROLLER_BASIC_MATERIALS,
  ...SOUVENIR_ROLLER_FOR_ROLLER,
  ...SOUVENIR_20_FOR_ROLLER,
  ...SOUVENIR_30_MATERIALS,
  ...SOUVENIR_40_MATERIALS,
];

// Roman Blinds: 24 Black Out designs across Souvenir Roller & Souvenir 2.0
export const ROMAN_MATERIALS: ShadeMaterial[] = [
  ...SOUVENIR_ROLLER_FOR_ROMAN,
  ...SOUVENIR_20_FOR_ROMAN,
];
