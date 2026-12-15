export const SHEET_URL =
  'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261130_145413_b1274d7e-45d1-4518-8e49-1b8a462c65e3.png&w=2200&q=85';

export const INTRO_VIDEO_URL =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261130_143639_716cfa91-d23b-466b-abc0-358ce9355913.mp4';

export const SHEET_W = 2688;
export const SHEET_H = 1520;

export const BH = (754 + 8) / (486 + 8);
export const HS = 0.84;

export type Box = [number, number, number, number];

export interface Recipe {
  index: number;
  name: string;
  cardLines: [string, string];
  box: Box;
  color: string;
  bit: number;
  ingredients: string;
  barcode: string;
}

export const RECIPES: Recipe[] = [
  {
    index: 0,
    name: 'Salmon & Sweet Potato',
    cardLines: ['Salmon &', 'Sweet Potato'],
    box: [55, 206, 486, 754],
    color: '#f2a98a',
    bit: 0,
    ingredients: 'Salmon, sweet potato, chickpea flour, egg, flaxseed.',
    barcode: '5 060192 840014',
  },
  {
    index: 1,
    name: 'Blueberry Oat',
    cardLines: ['Blueberry', 'Oat'],
    box: [579, 208, 486, 754],
    color: '#a7b4e3',
    bit: 1,
    ingredients: 'Blueberries, gluten-free oats, chickpea flour, egg, coconut oil.',
    barcode: '5 060192 840021',
  },
  {
    index: 2,
    name: 'Peanut Butter Banana',
    cardLines: ['Peanut Butter', 'Banana'],
    box: [1104, 208, 486, 754],
    color: '#e9c98a',
    bit: 2,
    ingredients: 'Peanut butter, banana, chickpea flour, egg, honey.',
    barcode: '5 060192 840038',
  },
  {
    index: 3,
    name: 'Pumpkin Spice',
    cardLines: ['Pumpkin', 'Spice'],
    box: [1623, 209, 486, 754],
    color: '#ee9e5c',
    bit: 3,
    ingredients: 'Pumpkin, chickpea flour, egg, cinnamon, coconut oil.',
    barcode: '5 060192 840045',
  },
  {
    index: 4,
    name: 'Beef & Beet',
    cardLines: ['Beef &', 'Beet'],
    box: [2144, 210, 486, 754],
    color: '#c98d9c',
    bit: 4,
    ingredients: 'Beef, beetroot, chickpea flour, egg, parsley.',
    barcode: '5 060192 840052',
  },
];

export const BIT_BOXES: Box[] = [
  [80, 1056, 402, 327],
  [603, 1081, 426, 308],
  [1138, 1061, 394, 325],
  [1661, 1063, 403, 323],
  [2176, 1061, 394, 337],
];

export const HERO_BITS: Array<{
  x: number;
  y: number;
  size: number;
  rot: number;
  bit: number;
}> = [
  { x: 0.12, y: 0.2, size: 120, rot: -18, bit: 0 },
  { x: 0.86, y: 0.18, size: 96, rot: 22, bit: 2 },
  { x: 0.07, y: 0.74, size: 84, rot: 12, bit: 3 },
  { x: 0.655, y: 0.15, size: 78, rot: -10, bit: 4 },
  { x: 0.205, y: 0.885, size: 70, rot: 30, bit: 1 },
];

export const ANALYSIS_ROWS: Array<[string, string, boolean]> = [
  ['Protein', '24%', true],
  ['Fat', '9%', true],
  ['Fibre', '4%', false],
  ['Moisture', '12%', false],
  ['Ash', '6%', false],
  ['Treats / day', '3–5', false],
  ['Grain', 'none', false],
];

export const PAW_PATH =
  'M18 17.5c3.6 0 6.6 3.3 6.6 6.1 0 2.3-2 3-3.6 3-1.3 0-2-.7-3-.7s-1.7.7-3 .7c-1.6 0-3.6-.7-3.6-3 0-2.8 3-6.1 6.6-6.1z M11 12.2a2.3 2.9 0 1 1 0 5.8 2.3 2.9 0 0 1 0-5.8z M25 12.2a2.3 2.9 0 1 1 0 5.8 2.3 2.9 0 0 1 0-5.8z M15.4 7.8a2.3 2.9 0 1 1 0 5.8 2.3 2.9 0 0 1 0-5.8z M20.6 7.8a2.3 2.9 0 1 1 0 5.8 2.3 2.9 0 0 1 0-5.8z';

export function spriteStyle(box: Box, pad = 0): {
  backgroundSize: string;
  backgroundPosition: string;
} {
  const x = box[0] - pad;
  const y = box[1] - pad;
  const w = box[2] + 2 * pad;
  const h = box[3] + 2 * pad;
  const sx = (SHEET_W / w) * 100;
  const sy = (SHEET_H / h) * 100;
  const px = (x / (SHEET_W - w)) * 100;
  const py = (y / (SHEET_H - h)) * 100;
  return {
    backgroundSize: `${sx.toFixed(4)}% ${sy.toFixed(4)}%`,
    backgroundPosition: `${px.toFixed(4)}% ${py.toFixed(4)}%`,
  };
}

export function clamp(v: number, min = 0, max = 1): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

export function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u;
  const sampleDX = (u: number) => (3 * ax * u + 2 * bx) * u + cx;
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u;

  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let u = x;
    for (let i = 0; i < 6; i++) {
      const err = sampleX(u) - x;
      if (Math.abs(err) < 1e-5) break;
      const d = sampleDX(u);
      if (Math.abs(d) < 1e-6) break;
      u -= err / d;
    }
    if (u < 0 || u > 1) {
      let lo = 0;
      let hi = 1;
      u = x;
      for (let i = 0; i < 12; i++) {
        const xm = sampleX(u);
        if (Math.abs(xm - x) < 1e-5) break;
        if (x > xm) lo = u;
        else hi = u;
        u = 0.5 * (lo + hi);
      }
    }
    return sampleY(clamp(u, 0, 1));
  };
}

export const GLIDE_EASE = cubicBezier(0.25, 0.75, 0.2, 1);
export const ENTRANCE_EASE = cubicBezier(0.16, 1, 0.3, 1);

export function modRecipe(j: number): number {
  return ((j % 5) + 5) % 5;
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mixHex(hexA: string, hexB: string, ratioB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const r = Math.round(lerp(r1, r2, ratioB));
  const g = Math.round(lerp(g1, g2, ratioB));
  const b = Math.round(lerp(b1, b2, ratioB));
  return `rgb(${r}, ${g}, ${b})`;
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
