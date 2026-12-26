import type { ShadeMaterial } from '../types';

function makeSsgRange(start: number, end: number): string[] {
  const codes: string[] = [];
  for (let n = start; n <= end; n += 1) {
    codes.push(`SSG ${n}`);
  }
  return codes;
}

/**
 * SSG WINDOW BLINDS (SSG BLIND KRAFT PVT LTD, Motera Ahmedabad)
 * WOODEN READY BLINDS PRICE LIST w.e.f. 01.05.2026
 */
export const WOODEN_MATERIALS: ShadeMaterial[] = [
  {
    code: 'WD-FAUX-50',
    name: 'Faux Wood (50mm)',
    collection: 'Wooden Ready — 50mm',
    composition: '50mm Engineered Faux Wood Slats',
    opacityLabel: '50mm · SSG 8001–8012',
    swatchHex: '#7A5438',
    ratePerSqFt: 640,
    shadeCodes: makeSsgRange(8001, 8012),
  },
  {
    code: 'WD-EMBOSSED-50',
    name: 'Embossed Wood (50mm)',
    collection: 'Wooden Ready — 50mm',
    composition: '50mm Textured Embossed Wood Slats',
    opacityLabel: '50mm · SSG 8021–8025',
    swatchHex: '#63412B',
    ratePerSqFt: 540,
    shadeCodes: makeSsgRange(8021, 8025),
  },
  {
    code: 'WD-HAND-SCRUBBED-50',
    name: 'Hand Scrubbed Wood (50mm)',
    collection: 'Wooden Ready — 50mm',
    composition: '50mm Hand Scrubbed Wood Slats',
    opacityLabel: '50mm · SSG 8026–8030',
    swatchHex: '#8C6245',
    ratePerSqFt: 540,
    shadeCodes: makeSsgRange(8026, 8030),
  },
  {
    code: 'WD-PAINTED-50',
    name: 'Painted Wood (50mm)',
    collection: 'Wooden Ready — 50mm',
    composition: '50mm Matte Painted Wood Slats',
    opacityLabel: '50mm · SSG 8031–8035',
    swatchHex: '#D8CFC2',
    ratePerSqFt: 480,
    shadeCodes: makeSsgRange(8031, 8035),
  },
];
