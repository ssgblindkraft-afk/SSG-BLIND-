import type { CustomProductDefinition } from '../types';

export const STANDARD_CATALOG_PRODUCT_IDS = new Set([
  'roller-ready-with-pelmet',
  'roller-ready-without-pelmet',
  'zebra-blind',
  'wooden-blind',
  'roman-blind',
]);

export const SPECIALTY_PRODUCT_IDS = {
  CUSTOMIZED_ROLLER: 'customized-printed-blind',
  CURTAIN_TRACK: 'curtain-track-system',
  HONEYCOMB: 'honeycomb-cellular-blind',
} as const;

export const STARTER_CUSTOM_PRODUCTS: Array<
  Omit<CustomProductDefinition, 'createdAt' | 'updatedAt'>
> = [
  {
    id: 'curtain-track-system',
    code: 'CTRACK',
    name: 'Motorized Curtain Track',
    categoryLabel: 'Curtain Tracks',
    description:
      'Motorized aluminium curtain track in Arabian or 3-Pleat style. Center or Side opening with Ceiling or Wall clamp. Motors: 3-Wire ₹6,000 DP, 4-Wire ₹6,000 DP (no remote), 5-Wire ₹7,500 DP.',
    pricingModel: 'per_running_ft',
    basePrice: 180,
    minChargeableSqFt: 0,
    minWidthIn: 0,
    maxWidthIn: 999999,
    minHeightIn: 0,
    maxHeightIn: 999999,
    allowHeightZero: true,
    gstRate: 18,
    moq: 1,
    active: true,
    fields: [
      {
        id: 'track_style',
        label: 'Track Type',
        type: 'select',
        required: true,
        options: [
          { label: 'Motorized Track — Arabian', extraPrice: 0 },
          { label: 'Motorized Track — 3-Pleat', extraPrice: 0 },
        ],
      },
      {
        id: 'opening_type',
        label: 'Opening Direction',
        type: 'select',
        required: true,
        options: [
          { label: 'Center Opening', extraPrice: 0 },
          { label: 'Side Opening', extraPrice: 0 },
        ],
      },
      {
        id: 'motorization',
        label: 'Track Motor Option',
        type: 'select',
        required: true,
        options: [
          { label: '3-Wire Motor (DP + Remote)', extraPrice: 6000 },
          { label: '4-Wire Motor (DP · No Remote Included)', extraPrice: 6000 },
          { label: '5-Wire Motor (DP + Remote)', extraPrice: 7500 },
        ],
      },
      {
        id: 'remote_channel',
        label: 'Remote Control Type',
        type: 'select',
        required: true,
        options: [
          { label: 'Single Channel Remote (1-Channel)', extraPrice: 1600 },
          { label: 'Dual Channel Remote (2-Channel)', extraPrice: 2400 },
          { label: 'Multi-Channel Remote (15-Channel)', extraPrice: 4000 },
        ],
      },
      {
        id: 'wall_clamp',
        label: 'Clamp Type',
        type: 'select',
        required: true,
        options: [
          { label: 'Ceiling Clamp', extraPrice: 0 },
          { label: 'Wall Clamp', extraPrice: 0 },
        ],
      },
    ],
  },
  {
    id: 'customized-printed-blind',
    code: 'CUSTOMBLIND',
    name: 'Customized Blind',
    categoryLabel: 'Customized Blinds',
    description:
      'Bespoke custom photo-printed blind in Roller (₹230/sq.ft, optional pelmet +₹50/sq.ft) or Zebra (₹480/sq.ft, pelmet included), Manual or Motorized (DP motors + remotes).',
    pricingModel: 'per_sqft',
    basePrice: 230,
    minChargeableSqFt: 12,
    minWidthIn: 6,
    maxWidthIn: 400,
    minHeightIn: 0,
    maxHeightIn: 400,
    allowHeightZero: false,
    gstRate: 18,
    moq: 1,
    active: true,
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
  },
  {
    id: 'honeycomb-cellular-blind',
    code: 'HONEYCOMB',
    name: 'Honeycomb Cellular Blind',
    categoryLabel: 'Honeycomb Blinds',
    description:
      'Insulated hexagonal honeycomb blinds with Top-Down Bottom-Up and Double Cell options.',
    pricingModel: 'per_sqft',
    basePrice: 295,
    minChargeableSqFt: 12,
    minWidthIn: 6,
    maxWidthIn: 400,
    minHeightIn: 0,
    maxHeightIn: 400,
    allowHeightZero: false,
    gstRate: 5,
    moq: 1,
    active: false,
    fields: [
      {
        id: 'cell_structure',
        label: 'Cell Structure',
        type: 'select',
        required: true,
        options: [
          { label: 'Single Cell 25mm Light Filtering', extraPrice: 0 },
          { label: 'Single Cell 25mm Blackout', extraPrice: 45 },
          { label: 'Double Cell Thermal Acoustic', extraPrice: 85 },
        ],
      },
      {
        id: 'tdbu_mode',
        label: 'Top-Down Bottom-Up (TDBU)',
        type: 'toggle',
        pricePerUnit: 650,
      },
      {
        id: 'shade_color_ref',
        label: 'Shade Colour / Code',
        type: 'text',
        required: true,
      },
    ],
  },
];

/**
 * Sanitizes any customized-printed-blind definition so fabric selection (PVC-free, sunscreen, etc.)
 * is completely removed, and replaced with Roller vs Zebra (2x rate) selection.
 */
export function sanitizeCustomizedBlindDefinition(
  product: CustomProductDefinition
): CustomProductDefinition {
  if (product.id !== SPECIALTY_PRODUCT_IDS.CUSTOMIZED_ROLLER) {
    return product;
  }

  const starter = STARTER_CUSTOM_PRODUCTS.find(
    (t) => t.id === SPECIALTY_PRODUCT_IDS.CUSTOMIZED_ROLLER
  );

  return {
    ...product,
    name: 'Customized Blind',
    categoryLabel: 'Customized Blinds',
    description:
      'Bespoke custom photo-printed blind in Roller (₹230/sq.ft, optional pelmet +₹50/sq.ft) or Zebra (₹480/sq.ft, pelmet included), Manual or Motorized (DP motors + remotes).',
    basePrice: 230,
    minChargeableSqFt: 12,
    pricingModel: 'per_sqft',
    fields: starter ? starter.fields : (product.fields || []),
  };
}

export function sanitizeCurtainTrackDefinition(
  product: CustomProductDefinition
): CustomProductDefinition {
  if (product.id !== SPECIALTY_PRODUCT_IDS.CURTAIN_TRACK) {
    return product;
  }

  const starter = STARTER_CUSTOM_PRODUCTS.find(
    (t) => t.id === SPECIALTY_PRODUCT_IDS.CURTAIN_TRACK
  );

  return {
    ...product,
    name: starter?.name || product.name,
    categoryLabel: 'Curtain Tracks',
    description: starter?.description || product.description,
    pricingModel: 'per_running_ft',
    minWidthIn: 0,
    maxWidthIn: 999999,
    minHeightIn: 0,
    maxHeightIn: 999999,
    allowHeightZero: true,
    fields: starter ? starter.fields : (product.fields || []),
  };
}

/**
 * Returns the live Admin-saved custom product definition when present,
 * otherwise falls back to the built-in starter template so Quick Order
 * tabs always remain ready to use.
 */
export function resolveSpecialtyProduct(
  productId: string,
  customProducts: CustomProductDefinition[] = []
): CustomProductDefinition | null {
  const saved = customProducts.find((p) => p.id === productId);
  if (saved) {
    if (productId === SPECIALTY_PRODUCT_IDS.CUSTOMIZED_ROLLER) {
      return sanitizeCustomizedBlindDefinition(saved);
    }
    if (productId === SPECIALTY_PRODUCT_IDS.CURTAIN_TRACK) {
      return sanitizeCurtainTrackDefinition(saved);
    }
    return saved;
  }
  const tpl = STARTER_CUSTOM_PRODUCTS.find((t) => t.id === productId);
  if (!tpl) return null;
  const nowIso = new Date().toISOString();
  const created: CustomProductDefinition = {
    ...tpl,
    active: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  if (productId === SPECIALTY_PRODUCT_IDS.CUSTOMIZED_ROLLER) {
    return sanitizeCustomizedBlindDefinition(created);
  }
  if (productId === SPECIALTY_PRODUCT_IDS.CURTAIN_TRACK) {
    return sanitizeCurtainTrackDefinition(created);
  }
  return created;
}
