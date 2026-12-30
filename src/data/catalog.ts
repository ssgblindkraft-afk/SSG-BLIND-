import type {
  BracketClampType,
  GstSlab,
  MoqBreakdown,
  MotorType,
  RemoteType,
  ShadeCategory,
  ShadeMaterial,
  ShadeProduct,
  TransportSettings,
  UnitSystem,
  WoodenSlatSize,
} from '../types';
import { ROLLER_MATERIALS, ROMAN_MATERIALS } from './rollerRomanPriceList';
import { WOODEN_MATERIALS } from './woodenPriceList';
import { ZEBRA_MATERIALS } from './zebraPriceList';

export const HERO_BANNER_URL = '/src/assets/images/interior_room_blinds_backdrop_1796841611585.jpg';
export const COMPANY_LOGO_URL = '/assets/ssg-logo-white.png';
export const COMPANY_NAME = 'SSG BLIND KRAFT PVT LTD';
export const COMPANY_ADDRESS =
  '73/74 Near Thakor Vas, Koteshwar Gam, Motera, Gandhinagar, Gujarat 380005';
export const COMPANY_DISPATCH_LOCATION = 'Koteshwar Gam, Motera, Gandhinagar';
export const COMPANY_PHONE = '91-9724040908';
export const COMPANY_EMAIL = 'ssgblindkraft@gmail.com';
export const COMPANY_WEBSITE_URL = 'https://ssgblindkraft.com';
export const COMPANY_LOCATION_CARD_URL =
  '/assets/aistudio/Picsart_26-08-18_20-02-15-161_d3b47143.png';

export const MIN_CHARGEABLE_SQFT = 12;

export const SHADE_CATEGORIES: ShadeCategory[] = [
  'Roller Ready (With Pelmet)',
  'Roller Ready (Without Pelmet)',
  'Zebra Blind',
  'Wooden Blind',
  'Roman Blind',
];

export const SHADE_CATALOG: ShadeProduct[] = [
  {
    id: 'roller-ready-with-pelmet',
    category: 'Roller Ready (With Pelmet)',
    name: 'Roller Ready Blind — With Pelmet',
    seriesCode: 'SSG-RR-WP',
    shortDesc:
      'Roller Basic & Souvenir 1.0–4.0 series (₹100–₹260/sq ft RRP) supplied complete with anodised aluminium pelmet (+₹60/sq ft).',
    leadTimeDays: '5–7 working days',
    imageUrl: '/src/assets/images/shade_roller_solar_1796669424852.jpg',
    minWidthIn: 6,
    maxWidthIn: 400,
    minHeightIn: 0,
    maxHeightIn: 400,
    baseMoq: 1,
    defaultWithPelmet: true,
    pelmetName: '4" Anodised Aluminium Pelmet Fascia Box',
    pelmetPricePerUnit: 0,
    pelmetRatePerSqFt: 60,
    motorPricePerUnit: 6000,
    noPelmetLabel: 'Exposed Roll & Steel Brackets',
    materials: ROLLER_MATERIALS,
  },
  {
    id: 'roller-ready-without-pelmet',
    category: 'Roller Ready (Without Pelmet)',
    name: 'Roller Ready Blind — Without Pelmet',
    seriesCode: 'SSG-RR-NP',
    shortDesc:
      'Minimalist open-roll Roller Basic & Souvenir 1.0–4.0 blinds (₹100–₹260/sq ft RRP); configurable with or without pelmet.',
    leadTimeDays: '4–6 working days',
    minWidthIn: 6,
    maxWidthIn: 400,
    minHeightIn: 0,
    maxHeightIn: 400,
    baseMoq: 1,
    defaultWithPelmet: false,
    pelmetName: '4" Anodised Aluminium Pelmet Fascia Box',
    pelmetPricePerUnit: 0,
    pelmetRatePerSqFt: 60,
    motorPricePerUnit: 6000,
    noPelmetLabel: 'Open Roll & Heavy-Duty Steel Brackets',
    materials: ROLLER_MATERIALS,
  },
  {
    id: 'zebra-blind',
    category: 'Zebra Blind',
    name: 'Zebra Blind',
    seriesCode: 'SSG-ZB-200',
    shortDesc:
      'Zebra Ready (Xera), Jacquard Zebra & Third Wave series (₹200–₹420/sq ft RRP); available with or without pelmet.',
    leadTimeDays: '6–8 working days',
    imageUrl: '/src/assets/images/shade_zebra_dual_1796669424548.jpg',
    minWidthIn: 6,
    maxWidthIn: 400,
    minHeightIn: 0,
    maxHeightIn: 400,
    baseMoq: 1,
    defaultWithPelmet: true,
    pelmetName: 'Colour-Matched Aluminium Pelmet Cassette',
    pelmetPricePerUnit: 0,
    motorPricePerUnit: 6000,
    noPelmetLabel: 'Open Dual-Roller Bracket Channel',
    materials: ZEBRA_MATERIALS,
  },
  {
    id: 'wooden-blind',
    category: 'Wooden Blind',
    name: 'Wooden Blind',
    seriesCode: 'SSG-WD-50',
    shortDesc:
      '50mm Wooden Blinds: Faux Wood, Embossed Wood, Hand Scrubbed Wood & Painted Wood (SSG 8001–8035). Manual or Motorized with Ceiling/Wall clamp.',
    leadTimeDays: '8–11 working days',
    imageUrl: '/src/assets/images/shade_venetian_basswood_1796669424367.jpg',
    minWidthIn: 6,
    maxWidthIn: 400,
    minHeightIn: 0,
    maxHeightIn: 400,
    baseMoq: 1,
    defaultWithPelmet: true,
    pelmetName: 'Matching Timber Pelmet Valance (Motor Pelmet ₹325/running ft)',
    pelmetPricePerUnit: 0,
    pelmetRatePerRunningFtWidth: 325,
    motorPricePerUnit: 7000,
    noPelmetLabel: 'Exposed Steel Trapezoid Headrail',
    materials: WOODEN_MATERIALS,
  },
  {
    id: 'roman-blind',
    category: 'Roman Blind',
    name: 'Roman Blind',
    seriesCode: 'SSG-RM-400',
    shortDesc:
      'Tailored flat-fold Roman blind across Souvenir Roller & Souvenir 2.0 Black Out series (₹280–₹310/sq ft RRP); with or without pelmet.',
    leadTimeDays: '9–12 working days',
    imageUrl: '/src/assets/images/shade_roman_linen_1796669424851.jpg',
    minWidthIn: 6,
    maxWidthIn: 400,
    minHeightIn: 0,
    maxHeightIn: 400,
    baseMoq: 1,
    defaultWithPelmet: false,
    pelmetName: 'Fabric-Wrapped Hardwood Pelmet Box',
    pelmetPricePerUnit: 0,
    motorPricePerUnit: 6000,
    noPelmetLabel: 'Direct Velcro Header Track',
    materials: ROMAN_MATERIALS,
  },
];

export function getCatalogFabricStats(product: ShadeProduct) {
  const collections = Array.from(new Set(product.materials.map((m) => m.collection)));
  const totalShades = product.materials.reduce((sum, m) => sum + m.shadeCodes.length, 0);
  return {
    collectionCount: collections.length,
    collections,
    designCount: product.materials.length,
    shadeCount: totalShades,
  };
}

export function convertToInches(value: number, unit: UnitSystem): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  if (value === 0) return 0;
  return unit === 'in' ? value : value / 2.54;
}

export function convertFromInches(inches: number, targetUnit: UnitSystem): number {
  if (!Number.isFinite(inches) || inches < 0) return 0;
  if (inches === 0) return 0;
  return targetUnit === 'in' ? Number(inches.toFixed(1)) : Number((inches * 2.54).toFixed(1));
}

export function calculateWholesaleMoq(
  product: ShadeProduct,
  widthInches: number,
  heightInches: number,
  withPelmet: boolean
): MoqBreakdown {
  const areaSqFt = Math.max(1, (widthInches * heightInches) / 144);
  let dimensionAdjustment = 0;
  let dimensionRuleLabel = 'Standard Custom Span (≥4 sq ft): +0 units';

  if (areaSqFt < 4) {
    dimensionAdjustment = 1;
    dimensionRuleLabel = 'Micro-Cut Batch (<4 sq ft): +1 unit';
  }

  const pelmetAdjustment = 0;
  const pelmetRuleLabel = withPelmet
    ? 'With Pelmet (single-unit custom fascia): +0 units'
    : 'Without Pelmet (open bracket): +0 units';

  const finalMoq = Math.max(1, product.baseMoq + dimensionAdjustment + pelmetAdjustment);

  return {
    baseCategoryMoq: product.baseMoq,
    dimensionAdjustment,
    dimensionRuleLabel,
    pelmetAdjustment,
    pelmetRuleLabel,
    finalMoq,
  };
}

export function getMinChargeableSqFt(product: ShadeProduct): number {
  return product.minChargeableSqFt ?? MIN_CHARGEABLE_SQFT;
}

export const MOTORIZED_PELMET_RATE_PER_RUNNING_FT = 325;

export interface MotorOption {
  key: MotorType;
  label: string;
  shortLabel: string;
  /** Dealer Price (DP) — net motor charge, NOT subject to trade discount. */
  dpPrice: number;
  requiresRemote: boolean;
  isStepControl?: boolean;
  note?: string;
}

export interface RemoteOption {
  key: Exclude<RemoteType, 'none'>;
  label: string;
  rrpPrice: number;
}

export function getMotorOptionsForProduct(productIdOrCategory?: string): MotorOption[] {
  const lower = (productIdOrCategory || '').toLowerCase();
  if (lower.includes('wooden')) {
    return [
      { key: '3_wire', label: '3-Wire Motor', shortLabel: '3-Wire', dpPrice: 7000, requiresRemote: true, note: 'DP + Remote charge' },
      { key: '4_wire', label: '4-Wire Motor', shortLabel: '4-Wire', dpPrice: 7000, requiresRemote: false, note: 'DP · No remote included' },
      { key: '5_wire', label: '5-Wire Motor', shortLabel: '5-Wire', dpPrice: 8000, requiresRemote: true, note: 'DP + Remote charge' },
      { key: '5_wire_wifi', label: '5-Wire + Wi-Fi Motor', shortLabel: '5-Wire Wi-Fi', dpPrice: 9000, requiresRemote: true, note: 'DP + Remote charge' },
      { key: '3_wire_step', label: '3-Wire Step Control Motor', shortLabel: '3-Wire Step', dpPrice: 8000, requiresRemote: true, isStepControl: true, note: 'DP + Step Remote' },
    ];
  }
  if (lower.includes('zebra')) {
    return [
      { key: '3_wire', label: '3-Wire Motor', shortLabel: '3-Wire', dpPrice: 6000, requiresRemote: true, note: 'DP + Remote charge' },
      { key: '4_wire', label: '4-Wire Motor', shortLabel: '4-Wire', dpPrice: 6000, requiresRemote: false, note: 'DP · No remote included' },
      { key: '5_wire', label: '5-Wire Motor', shortLabel: '5-Wire', dpPrice: 7500, requiresRemote: true, note: 'DP + Remote charge' },
      { key: '5_wire_wifi', label: '5-Wire + Wi-Fi Motor', shortLabel: '5-Wire Wi-Fi', dpPrice: 8000, requiresRemote: true, note: 'DP + Remote charge' },
      { key: '3_wire_step', label: '3-Wire Step Control Motor', shortLabel: '3-Wire Step', dpPrice: 7000, requiresRemote: true, isStepControl: true, note: 'DP + Step Remote' },
    ];
  }
  // Roller, Roman & default blinds
  return [
    { key: '3_wire', label: '3-Wire Motor', shortLabel: '3-Wire', dpPrice: 6000, requiresRemote: true, note: 'DP + Remote charge' },
    { key: '4_wire', label: '4-Wire Motor', shortLabel: '4-Wire', dpPrice: 6000, requiresRemote: false, note: 'DP · No remote included' },
    { key: '5_wire', label: '5-Wire Motor', shortLabel: '5-Wire', dpPrice: 7500, requiresRemote: true, note: 'DP + Remote charge' },
    { key: '5_wire_wifi', label: '5-Wire + Wi-Fi Motor', shortLabel: '5-Wire Wi-Fi', dpPrice: 8000, requiresRemote: true, note: 'DP + Remote charge' },
  ];
}

export function getMotorOption(productIdOrCategory: string | undefined, motorType?: MotorType): MotorOption {
  const options = getMotorOptionsForProduct(productIdOrCategory);
  return options.find((o) => o.key === motorType) || options[0];
}

export function getMotorDpPrice(productIdOrCategory: string | undefined, motorType?: MotorType): number {
  return getMotorOption(productIdOrCategory, motorType).dpPrice;
}

/** Kept as alias returning DP price for backward compatibility where imported. */
export function getMotorRrpPrice(productIdOrCategory: string | undefined, motorType?: MotorType): number {
  return getMotorDpPrice(productIdOrCategory, motorType);
}

/** Grosses up a DP (net dealer) motor price so `applyTradeDiscount(gross, discountPercent) === dpPrice`. */
export function getMotorGrossRrpForDiscount(dpPrice: number, discountPercent: number): number {
  const safeDp = Number.isFinite(dpPrice) ? Math.max(0, dpPrice) : 0;
  const safeDiscount = Number.isFinite(discountPercent)
    ? Math.min(90, Math.max(0, discountPercent))
    : 0;
  if (safeDiscount <= 0) return safeDp;
  return Number((safeDp / (1 - safeDiscount / 100)).toFixed(2));
}

export function getRemoteOptionsForMotor(motorType?: MotorType): RemoteOption[] {
  if (motorType === '4_wire') return [];
  if (motorType === '3_wire_step') {
    return [
      { key: 'single', label: 'Single Channel Remote (Step Control)', rrpPrice: 1000 },
      { key: 'dual', label: 'Double Channel Remote (Step Control)', rrpPrice: 1500 },
    ];
  }
  return [
    { key: 'single', label: 'Single Channel Remote', rrpPrice: 1600 },
    { key: 'dual', label: 'Dual Channel Remote', rrpPrice: 2400 },
    { key: 'multi', label: 'Multi-Channel Remote', rrpPrice: 4000 },
  ];
}

export function getRemoteRrpPrice(remoteType?: RemoteType, motorType?: MotorType): number {
  if (!remoteType || remoteType === 'none' || motorType === '4_wire') return 0;
  if (motorType === '3_wire_step') {
    if (remoteType === 'single') return 1000;
    if (remoteType === 'dual') return 1500;
    return 1500;
  }
  if (remoteType === 'single') return 1600;
  if (remoteType === 'dual') return 2400;
  if (remoteType === 'multi') return 4000;
  return 0;
}

export function parseMotorTypeFromSpecs(specsText?: string): MotorType | undefined {
  if (!specsText) return undefined;
  const lower = specsText.toLowerCase();
  if (lower.includes('step control') || lower.includes('3-wire step')) return '3_wire_step';
  if (lower.includes('5-wire') && (lower.includes('wi-fi') || lower.includes('wifi'))) return '5_wire_wifi';
  if (lower.includes('5-wire')) return '5_wire';
  if (lower.includes('4-wire')) return '4_wire';
  if (lower.includes('3-wire')) return '3_wire';
  return undefined;
}

export function resolveMotorDpFromItem(item: {
  productId?: string;
  shadeType?: string;
  motorType?: MotorType;
  motorRrpPrice?: number;
  customSpecsText?: string;
}): number {
  const motorType = item.motorType || parseMotorTypeFromSpecs(item.customSpecsText);
  if (motorType) {
    return getMotorDpPrice(item.productId || item.shadeType, motorType);
  }
  if (typeof item.motorRrpPrice === 'number' && Number.isFinite(item.motorRrpPrice) && item.motorRrpPrice > 0) {
    // Guard against legacy pre-DP stored gross RRP values (12000/14000)
    if (item.motorRrpPrice === 14000) return 7000;
    if (item.motorRrpPrice === 12000) return 6000;
    return item.motorRrpPrice;
  }
  return getMotorDpPrice(item.productId || item.shadeType, undefined);
}

export function resolveMotorRrpFromItem(item: {
  productId?: string;
  shadeType?: string;
  motorType?: MotorType;
  motorRrpPrice?: number;
  customSpecsText?: string;
}): number {
  return resolveMotorDpFromItem(item);
}

export function buildBlindSpecsText(params: {
  isWooden?: boolean;
  woodenSlatSize?: WoodenSlatSize;
  bracketType?: BracketClampType;
  controlSide: 'Left' | 'Right' | 'Motorized';
  productIdOrCategory?: string;
  motorType?: MotorType;
  remoteType?: RemoteType;
  withPelmet?: boolean;
  widthInches?: number;
}): string {
  const parts: string[] = [];
  if (params.isWooden) {
    if (params.woodenSlatSize) parts.push(`Slat: ${params.woodenSlatSize}`);
    if (params.bracketType) parts.push(`Bracket: ${params.bracketType}`);
  }
  if (params.controlSide === 'Motorized') {
    const motorOpt = getMotorOption(params.productIdOrCategory, params.motorType);
    parts.push(
      motorOpt.requiresRemote
        ? `Motor: ${motorOpt.label} (₹${motorOpt.dpPrice.toLocaleString('en-IN')} DP)`
        : `Motor: ${motorOpt.label} (₹${motorOpt.dpPrice.toLocaleString('en-IN')} DP · No Remote)`
    );
    if (motorOpt.isStepControl && params.remoteType && params.remoteType !== 'none') {
      const remotePrice = getRemoteRrpPrice(params.remoteType, motorOpt.key);
      const rLabel = params.remoteType === 'dual' ? 'Double Channel' : 'Single Channel';
      parts.push(`Step Remote: ${rLabel} (₹${remotePrice.toLocaleString('en-IN')})`);
    }
    if (params.isWooden && params.withPelmet && (params.widthInches || 0) > 0) {
      const rft = Number(((params.widthInches || 0) / 12).toFixed(2));
      const pCost = Number((rft * MOTORIZED_PELMET_RATE_PER_RUNNING_FT).toFixed(0));
      parts.push(`Motor Pelmet: ${rft} r.ft × ₹${MOTORIZED_PELMET_RATE_PER_RUNNING_FT} (+₹${pCost})`);
    }
  }
  return parts.join(' · ');
}

export function isWoodenBlindProduct(productIdOrCategory?: string): boolean {
  return (productIdOrCategory || '').toLowerCase().includes('wooden');
}

export function calculatePelmetAddonPrice(
  product: ShadeProduct,
  widthInches: number,
  heightInches: number,
  withPelmet: boolean,
  controlSide: 'Left' | 'Right' | 'Motorized' = 'Right'
): number {
  if (!withPelmet) return 0;
  if (controlSide === 'Motorized' && isWoodenBlindProduct(product.id || product.category)) {
    const runningFtWidth = Math.max(0, widthInches / 12);
    const rate = product.pelmetRatePerRunningFtWidth ?? MOTORIZED_PELMET_RATE_PER_RUNNING_FT;
    return Number((runningFtWidth * rate).toFixed(2));
  }
  const minSqFt = getMinChargeableSqFt(product);
  const areaSqFt = Number(Math.max(0, (widthInches * heightInches) / 144).toFixed(2));
  const billableSqFt = Math.max(minSqFt, areaSqFt);
  if (product.pelmetRatePerSqFt && product.pelmetRatePerSqFt > 0) {
    return Number((billableSqFt * product.pelmetRatePerSqFt).toFixed(2));
  }
  return product.pelmetPricePerUnit;
}

export function calculateUnitPriceBreakdown(
  product: ShadeProduct,
  material: ShadeMaterial | undefined,
  widthInches: number,
  heightInches: number,
  withPelmet: boolean,
  controlSide: 'Left' | 'Right' | 'Motorized',
  remoteType: RemoteType | undefined,
  motorType: MotorType | undefined,
  discountPercent: number
): {
  blindRrpUnitPrice: number;
  motorDpPrice: number;
  remoteRrpPrice: number;
  motorGrossRrp: number;
  rrpUnitPrice: number;
  unitWholesalePrice: number;
} {
  if (!material) {
    return {
      blindRrpUnitPrice: 0,
      motorDpPrice: 0,
      remoteRrpPrice: 0,
      motorGrossRrp: 0,
      rrpUnitPrice: 0,
      unitWholesalePrice: 0,
    };
  }
  const minSqFt = getMinChargeableSqFt(product);
  const areaSqFt = Number(Math.max(0, (widthInches * heightInches) / 144).toFixed(2));
  const billableSqFt = Math.max(minSqFt, areaSqFt);
  const fabricBase = Number((billableSqFt * material.ratePerSqFt).toFixed(2));
  const pelmetAdder = calculatePelmetAddonPrice(
    product,
    widthInches,
    heightInches,
    withPelmet,
    controlSide
  );
  const blindRrpUnitPrice = Number((fabricBase + pelmetAdder).toFixed(2));
  const effectiveMotor = controlSide === 'Motorized' ? getMotorOption(product.id || product.category, motorType) : null;
  const motorDpPrice = effectiveMotor ? effectiveMotor.dpPrice : 0;
  const remoteRrpPrice = effectiveMotor && effectiveMotor.requiresRemote
    ? getRemoteRrpPrice(remoteType, effectiveMotor.key)
    : 0;
  const motorGrossRrp = getMotorGrossRrpForDiscount(motorDpPrice, discountPercent);
  const rrpUnitPrice = Number((blindRrpUnitPrice + remoteRrpPrice + motorGrossRrp).toFixed(2));
  const unitWholesalePrice = Number(
    (applyTradeDiscount(blindRrpUnitPrice + remoteRrpPrice, discountPercent) + motorDpPrice).toFixed(2)
  );
  return {
    blindRrpUnitPrice,
    motorDpPrice,
    remoteRrpPrice,
    motorGrossRrp,
    rrpUnitPrice,
    unitWholesalePrice,
  };
}

export function calculateUnitWholesalePrice(
  product: ShadeProduct,
  material: ShadeMaterial | undefined,
  widthInches: number,
  heightInches: number,
  withPelmet: boolean,
  controlSide: 'Left' | 'Right' | 'Motorized',
  remoteType?: RemoteType,
  motorType?: MotorType,
  discountPercent = 0
): number {
  return calculateUnitPriceBreakdown(
    product,
    material,
    widthInches,
    heightInches,
    withPelmet,
    controlSide,
    remoteType,
    motorType,
    discountPercent
  ).rrpUnitPrice;
}

export function getDefaultDiscountForDealerCode(dealerCode: string): number {
  const match = dealerCode.trim().toUpperCase().match(/^AMD[-_ ]?0*(\d+)$/i);
  if (!match) return 0;
  const serial = parseInt(match[1], 10);
  if (serial >= 1 && serial <= 700) return 50;
  if (serial >= 800 && serial <= 1000) return 40;
  return 0;
}

export function applyTradeDiscount(rrpAmount: number, discountPercent: number): number {
  const safeRrp = Number.isFinite(rrpAmount) ? Math.max(0, rrpAmount) : 0;
  const safeDiscount = Number.isFinite(discountPercent)
    ? Math.min(90, Math.max(0, discountPercent))
    : 0;
  return Number((safeRrp * (1 - safeDiscount / 100)).toFixed(2));
}

export const DEFAULT_TRANSPORT_SETTINGS: TransportSettings = {
  woodenGramsPerSqFt: 288,
  romanGramsPerSqFt: 230,
  rollerGramsPerSqFt: 144,
  zebraGramsPerSqFt: 144,
  ratePerKg: 30,
  outOfGujaratRatePerKg: 65,
  minimumCharge: 0,
};

export function getGramsPerSqFtForShade(
  shadeType: string,
  settings: TransportSettings = DEFAULT_TRANSPORT_SETTINGS
): number {
  const lower = shadeType.toLowerCase();
  if (lower.includes('wooden')) return settings.woodenGramsPerSqFt;
  if (lower.includes('roman')) return settings.romanGramsPerSqFt;
  if (lower.includes('zebra')) return settings.zebraGramsPerSqFt;
  return settings.rollerGramsPerSqFt;
}

export function calculateLineWeight(
  shadeType: string,
  areaSqFt: number,
  quantity: number,
  settings: TransportSettings = DEFAULT_TRANSPORT_SETTINGS,
  controlSide?: string
): { gramsPerSqFt: number; unitWeightGrams: number; lineWeightKg: number } {
  const gramsPerSqFt = getGramsPerSqFtForShade(shadeType, settings);
  const safeArea = Number.isFinite(areaSqFt) && areaSqFt > 0 ? areaSqFt : 0;
  const safeQty = Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
  const unitWeightGrams = Math.round(safeArea * gramsPerSqFt);
  let totalGrams = unitWeightGrams * safeQty;
  if (controlSide === 'Motorized') {
    totalGrams += safeQty * 3000;
  }
  const lineWeightKg = Number((totalGrams / 1000).toFixed(2));
  return { gramsPerSqFt, unitWeightGrams: Math.round(totalGrams / safeQty), lineWeightKg };
}

export function getChargeableWeightKg(totalWeightKg: number): number {
  if (!Number.isFinite(totalWeightKg) || totalWeightKg <= 0) return 0;
  const normalized = Number(totalWeightKg.toFixed(3));
  return normalized <= 0 ? 0 : Math.ceil(normalized);
}

export function isAhmedabadAddress(address?: string): boolean {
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

export type DeliveryRegion = 'ahmedabad' | 'gujarat' | 'outside_gujarat';

export function detectDeliveryRegion(address?: string): DeliveryRegion {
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

export function getTransportRatePerKgForAddress(
  address?: string,
  settings: TransportSettings = DEFAULT_TRANSPORT_SETTINGS
): number {
  const region = detectDeliveryRegion(address);
  if (region === 'ahmedabad') return 0;
  if (region === 'outside_gujarat') {
    return typeof settings?.outOfGujaratRatePerKg === 'number'
      ? settings.outOfGujaratRatePerKg
      : 65;
  }
  return typeof settings?.ratePerKg === 'number' ? settings.ratePerKg : 30;
}

export function calculateTransportCharge(
  totalWeightKg: number,
  settings: TransportSettings = DEFAULT_TRANSPORT_SETTINGS,
  address?: string
): number {
  const chargeableKg = getChargeableWeightKg(totalWeightKg);
  const rate = address
    ? getTransportRatePerKgForAddress(address, settings)
    : settings?.ratePerKg ?? 30;
  if (!settings || rate <= 0 || chargeableKg <= 0) return 0;
  const raw = chargeableKg * rate;
  return Math.max(settings.minimumCharge || 0, Number(raw.toFixed(2)));
}

export const GST_LOW_RATE = 5;
export const GST_MID_RATE = 9;
export const GST_HIGH_RATE = 18;
export const GST_SLAB_THRESHOLD_INR = 2380;

export interface LineGstBreakdown {
  blindUnitPrice: number;
  motorUnitPrice: number;
  blindGstRate: 5 | 9 | 18;
  blindTaxableTotal: number;
  motorTaxableTotal: number;
  blindGstAmount: number;
  motorGstAmount: number;
  gstAmount: number;
  lineTotalWithGst: number;
}

export function calculateLineGst(params: {
  shadeType: string;
  controlSide: 'Left' | 'Right' | 'Motorized';
  unitWholesalePrice: number;
  motorRrpPrice: number;
  /** Net Dealer Price (DP) for the motor — NOT discounted by discountPercent. */
  motorDpPrice?: number;
  discountPercent: number;
  quantity: number;
  remoteType?: RemoteType;
  motorType?: MotorType;
  gstSlab?: GstSlab;
}): LineGstBreakdown {
  const safeQty = Math.max(0, Number.isFinite(params.quantity) ? params.quantity : 0);
  const safeUnitPrice = Math.max(0, Number.isFinite(params.unitWholesalePrice) ? params.unitWholesalePrice : 0);
  const remoteRrp = getRemoteRrpPrice(params.remoteType, params.motorType);
  const motorNet =
    params.controlSide === 'Motorized'
      ? typeof params.motorDpPrice === 'number' && Number.isFinite(params.motorDpPrice)
        ? Math.min(safeUnitPrice, Math.max(0, params.motorDpPrice) + applyTradeDiscount(remoteRrp, params.discountPercent))
        : Math.min(safeUnitPrice, applyTradeDiscount(params.motorRrpPrice + remoteRrp, params.discountPercent))
      : 0;
  const motorUnitPrice = Number(motorNet.toFixed(2));
  const blindUnitPrice = Number(Math.max(0, safeUnitPrice - motorUnitPrice).toFixed(2));

  let blindGstRate: 5 | 9 | 18;
  if (params.gstSlab === '18') {
    blindGstRate = GST_HIGH_RATE;
  } else if (params.gstSlab === '9') {
    blindGstRate = GST_MID_RATE;
  } else if (params.gstSlab === '5') {
    blindGstRate = GST_LOW_RATE;
  } else {
    const isWooden = params.shadeType.toLowerCase().includes('wooden');
    blindGstRate = isWooden
      ? GST_LOW_RATE
      : blindUnitPrice <= GST_SLAB_THRESHOLD_INR
        ? GST_LOW_RATE
        : GST_HIGH_RATE;
  }

  const motorGstRate = params.gstSlab === '9' ? GST_MID_RATE : GST_HIGH_RATE;

  const blindTaxableTotal = Number((blindUnitPrice * safeQty).toFixed(2));
  const motorTaxableTotal = Number((motorUnitPrice * safeQty).toFixed(2));
  const blindGstAmount = Number(((blindTaxableTotal * blindGstRate) / 100).toFixed(2));
  const motorGstAmount = Number(((motorTaxableTotal * motorGstRate) / 100).toFixed(2));
  const gstAmount = Number((blindGstAmount + motorGstAmount).toFixed(2));
  const lineTotal = Number((safeUnitPrice * safeQty).toFixed(2));
  const lineTotalWithGst = Number((lineTotal + gstAmount).toFixed(2));

  return {
    blindUnitPrice,
    motorUnitPrice,
    blindGstRate,
    blindTaxableTotal,
    motorTaxableTotal,
    blindGstAmount,
    motorGstAmount,
    gstAmount,
    lineTotalWithGst,
  };
}

export interface OrderGstSummary {
  taxableSubtotal: number;
  additionalDiscountPercent: number;
  additionalDiscountAmount: number;
  taxableAfterDiscount: number;
  gst5Taxable: number;
  gst5Amount: number;
  gst9Taxable: number;
  gst9Amount: number;
  gst18Taxable: number;
  gst18Amount: number;
  gstTotal: number;
  rawGrandTotal: number;
  shortAndExcess: number;
  grandTotal: number;
}

export function aggregateOrderGst(
  items: Array<{
    shadeType: string;
    controlSide: 'Left' | 'Right' | 'Motorized';
    unitWholesalePrice: number;
    quantity: number;
    lineTotal: number;
    blindGstRate?: number;
    blindGstAmount?: number;
    motorUnitPrice?: number;
    motorGstAmount?: number;
    gstAmount?: number;
  }>,
  options?: {
    gstSlab?: GstSlab;
    additionalDiscountPercent?: number;
    additionalDiscountAmount?: number;
  }
): OrderGstSummary {
  let taxableSubtotal = 0;
  let raw5Taxable = 0;
  let raw9Taxable = 0;
  let raw18Taxable = 0;

  for (const item of items) {
    taxableSubtotal += item.lineTotal;
    const motorUnit =
      typeof item.motorUnitPrice === 'number'
        ? item.motorUnitPrice
        : 0;
    const motorTaxable = Number((motorUnit * item.quantity).toFixed(2));
    const blindTaxable = Number(Math.max(0, item.lineTotal - motorTaxable).toFixed(2));

    let rate: 5 | 9 | 18;
    if (options?.gstSlab === '18') {
      rate = 18;
    } else if (options?.gstSlab === '9') {
      rate = 9;
    } else if (options?.gstSlab === '5') {
      rate = 5;
    } else if (
      item.blindGstRate === 5 ||
      item.blindGstRate === 9 ||
      item.blindGstRate === 18
    ) {
      rate = item.blindGstRate;
    } else {
      rate = item.shadeType.toLowerCase().includes('wooden')
        ? 5
        : item.unitWholesalePrice - motorUnit <= GST_SLAB_THRESHOLD_INR
          ? 5
          : 18;
    }

    if (rate === 5) {
      raw5Taxable += blindTaxable;
    } else if (rate === 9) {
      raw9Taxable += blindTaxable;
    } else {
      raw18Taxable += blindTaxable;
    }

    if (motorTaxable > 0) {
      if (options?.gstSlab === '9') {
        raw9Taxable += motorTaxable;
      } else {
        raw18Taxable += motorTaxable;
      }
    }
  }

  taxableSubtotal = Number(taxableSubtotal.toFixed(2));
  const pct = Math.min(90, Math.max(0, Number(options?.additionalDiscountPercent || 0)));
  const explicitAmt =
    typeof options?.additionalDiscountAmount === 'number' &&
    Number.isFinite(options.additionalDiscountAmount)
      ? Math.min(taxableSubtotal, Math.max(0, Number(options.additionalDiscountAmount.toFixed(2))))
      : undefined;
  const additionalDiscountAmount =
    explicitAmt !== undefined
      ? explicitAmt
      : Number(((taxableSubtotal * pct) / 100).toFixed(2));
  const taxableAfterDiscount = Number(
    Math.max(0, taxableSubtotal - additionalDiscountAmount).toFixed(2)
  );
  const scale = taxableSubtotal > 0 ? taxableAfterDiscount / taxableSubtotal : 1;

  const gst5Taxable = Number((raw5Taxable * scale).toFixed(2));
  const gst9Taxable = Number((raw9Taxable * scale).toFixed(2));
  const gst18Taxable = Number((raw18Taxable * scale).toFixed(2));
  const gst5Amount = Number(((gst5Taxable * GST_LOW_RATE) / 100).toFixed(2));
  const gst9Amount = Number(((gst9Taxable * GST_MID_RATE) / 100).toFixed(2));
  const gst18Amount = Number(((gst18Taxable * GST_HIGH_RATE) / 100).toFixed(2));
  const gstTotal = Number((gst5Amount + gst9Amount + gst18Amount).toFixed(2));
  const rawGrandTotal = Number((taxableAfterDiscount + gstTotal).toFixed(2));
  const grandTotal = Math.round(rawGrandTotal);
  const shortAndExcess = Number((grandTotal - rawGrandTotal).toFixed(2));

  return {
    taxableSubtotal,
    additionalDiscountPercent: pct,
    additionalDiscountAmount,
    taxableAfterDiscount,
    gst5Taxable,
    gst5Amount,
    gst9Taxable,
    gst9Amount,
    gst18Taxable,
    gst18Amount,
    gstTotal,
    rawGrandTotal,
    shortAndExcess,
    grandTotal,
  };
}

/**
 * Automatic chain/motor side pattern for multi-part split blinds:
 * - 1 Part: uses selected side (defaults to Right)
 * - 2 Parts: [Left, Right]
 * - 3 Parts: [Left, Left, Right]
 * - 4 Parts: [Left, Right, Right, Right]
 */
export function getSplitPartMechanismSides(
  splitParts: number | undefined,
  singleSide: 'Left' | 'Right' = 'Right'
): ('Left' | 'Right')[] {
  const parts = splitParts && splitParts > 1 ? Math.min(4, Math.floor(splitParts)) : 1;
  if (parts === 2) return ['Left', 'Right'];
  if (parts === 3) return ['Left', 'Left', 'Right'];
  if (parts === 4) return ['Left', 'Right', 'Right', 'Right'];
  return [singleSide === 'Left' ? 'Left' : 'Right'];
}

export function getPartMechanismSide(
  splitParts: number | undefined,
  partIndexZeroBased: number,
  singleSide: 'Left' | 'Right' = 'Right'
): 'Left' | 'Right' {
  const sides = getSplitPartMechanismSides(splitParts, singleSide);
  const idx = ((partIndexZeroBased % sides.length) + sides.length) % sides.length;
  return sides[idx];
}

export function getGstSlabLabel(slab?: GstSlab): string {
  if (slab === '9') return '9% Cash Billing';
  if (slab === '18') return '18% GST Billing';
  if (slab === '5') return '5% Fixed GST';
  return 'Auto GST (5% / 18%)';
}
