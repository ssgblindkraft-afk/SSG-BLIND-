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
    name: 'Curtain Track & Runner System (Arabian & 3-Pleat)',
    categoryLabel: 'Curtain Tracks',
    description:
      'Extruded aluminium curtain track runner system measured in running feet (Height not required). Available in Arabian Wave and 3-Pleat styles with manual or motorized single/double remote options.',
    pricingModel: 'per_running_ft',
    basePrice: 180,
    minChargeableSqFt: 0,
    minWidthIn: 6,
    maxWidthIn: 400,
    minHeightIn: 0,
    maxHeightIn: 0,
    allowHeightZero: true,
    gstRate: 18,
    moq: 1,
    active: false,
    fields: [
      {
        id: 'track_style',
        label: 'Runner Style / Type',
        type: 'select',
        required: true,
        options: [
          { label: 'Arabian (Ripple Fold / Wave Track)', extraPrice: 0 },
          { label: '3-Pleat (Pinch Pleat Runner)', extraPrice: 35 },
        ],
      },
      {
        id: 'runners_count',
        label: 'Number of Runners / Gliders',
        type: 'number',
        unitLabel: 'runners',
        defaultValue: '12',
        pricePerUnit: 10,
      },
      {
        id: 'motorization',
        label: 'Motorization / Drive Option',
        type: 'select',
        required: true,
        options: [
          { label: 'Manual Track (Without Motor)', extraPrice: 0 },
          { label: 'Heavy Duty Motorized Track Motor', extraPrice: 3800 },
        ],
      },
      {
        id: 'remote_channel',
        label: 'Remote Control Type',
        type: 'select',
        required: false,
        options: [
          { label: 'No Remote', extraPrice: 0 },
          { label: 'Single Channel Remote (1-Channel)', extraPrice: 850 },
          { label: 'Double Channel Remote (2-Channel)', extraPrice: 1200 },
          { label: 'Multi-Channel Remote (15-Channel)', extraPrice: 1800 },
        ],
      },
      {
        id: 'remote_quantity',
        label: 'Number of Remotes Required',
        type: 'number',
        unitLabel: 'pcs',
        defaultValue: '0',
        pricePerUnit: 0,
      },
      {
        id: 'bend_type',
        label: 'Track Profile & Bends',
        type: 'select',
        required: false,
        options: [
          { label: 'Straight Linear Track', extraPrice: 0 },
          { label: 'Single 90° L-Bend Curve', extraPrice: 450 },
          { label: 'Bay Window U-Bend Curve', extraPrice: 850 },
        ],
      },
      {
        id: 'wall_clamp',
        label: 'Mounting Clamps',
        type: 'select',
        required: false,
        options: [
          { label: 'Ceiling Mount Clamps (Standard)', extraPrice: 0 },
          { label: 'Heavy Duty Wall L-Clamps', extraPrice: 160 },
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
      'Bespoke custom photo-printed blind in Roller (₹230/sq.ft, optional pelmet +₹50/sq.ft) or Zebra (₹480/sq.ft, pelmet included), with photo upload and Left/Right control.',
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
        id: 'mount_type',
        label: 'Mounting Type',
        type: 'select',
        required: false,
        options: [
          { label: 'Inside Window Frame', extraPrice: 0 },
          { label: 'Outside Window Frame / Wall', extraPrice: 0 },
        ],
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
      'Bespoke custom photo-printed blind in Roller (₹230/sq.ft, optional pelmet +₹50/sq.ft) or Zebra (₹480/sq.ft, pelmet included), with photo upload and Left/Right control.',
    basePrice: 230,
    minChargeableSqFt: 12,
    pricingModel: 'per_sqft',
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
    return productId === SPECIALTY_PRODUCT_IDS.CUSTOMIZED_ROLLER
      ? sanitizeCustomizedBlindDefinition(saved)
      : saved;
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
  return productId === SPECIALTY_PRODUCT_IDS.CUSTOMIZED_ROLLER
    ? sanitizeCustomizedBlindDefinition(created)
    : created;
}
