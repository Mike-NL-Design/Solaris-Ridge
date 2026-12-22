import type { TrailColorId, TrailConfig, TrailStyleId } from './types';

export const TRAIL_STORAGE_KEY = 'solaris_ridge_trail_v1';

export const DEFAULT_TRAIL_CONFIG: TrailConfig = {
  style: 'neon_sparks',
  color: 'cyan',
};

export interface TrailStyleDef {
  id: TrailStyleId;
  label: string;
  shortLabel: string;
  hint: string;
  mode: 'none' | 'additive' | 'smoke';
  baseRate: number; // Particles per second at cruising speed
  boostMultiplier: number;
  gravity: number; // + rises, - falls (m/s^2)
  drag: number; // Velocity damping factor per second
  lifeMin: number;
  lifeMax: number;
  spread: number; // Lateral/vertical spread velocity (m/s)
}

export const TRAIL_STYLES: TrailStyleDef[] = [
  {
    id: 'none',
    label: 'Off',
    shortLabel: 'Off',
    hint: 'Clean steel rails with no continuous trail',
    mode: 'none',
    baseRate: 0,
    boostMultiplier: 1,
    gravity: 0,
    drag: 0,
    lifeMin: 0,
    lifeMax: 0,
    spread: 0,
  },
  {
    id: 'neon_sparks',
    label: 'Neon Sparks',
    shortLabel: 'Sparks',
    hint: 'Electric twin-wingtip spark arcs that intensify with speed',
    mode: 'additive',
    baseRate: 62,
    boostMultiplier: 2.1,
    gravity: -11.5,
    drag: 1.6,
    lifeMin: 0.36,
    lifeMax: 0.72,
    spread: 4.8,
  },
  {
    id: 'smoke_flare',
    label: 'Smoke Flares',
    shortLabel: 'Smoke',
    hint: 'Dense billowing colored smoke plumes from twin flare canisters',
    mode: 'smoke',
    baseRate: 50,
    boostMultiplier: 1.75,
    gravity: 2.8,
    drag: 2.6,
    lifeMin: 0.95,
    lifeMax: 1.85,
    spread: 2.2,
  },
  {
    id: 'comet_plasma',
    label: 'Plasma Comet',
    shortLabel: 'Plasma',
    hint: 'Concentrated high-energy glowing twin-jet ribbon',
    mode: 'additive',
    baseRate: 78,
    boostMultiplier: 1.85,
    gravity: -0.6,
    drag: 3.1,
    lifeMin: 0.42,
    lifeMax: 0.68,
    spread: 1.15,
  },
  {
    id: 'frost_mist',
    label: 'Frost Mist',
    shortLabel: 'Frost',
    hint: 'Shimmering alpine ice crystals and drifting sub-zero vapor',
    mode: 'smoke',
    baseRate: 36,
    boostMultiplier: 1.55,
    gravity: -1.4,
    drag: 2.2,
    lifeMin: 0.75,
    lifeMax: 1.4,
    spread: 3.0,
  },
];

export const TRAIL_STYLE_ORDER: TrailStyleId[] = TRAIL_STYLES.map((s) => s.id);

export interface TrailColorDef {
  id: TrailColorId;
  label: string;
  primaryHex: string;
  secondaryHex: string;
  swatch: string;
}

export const TRAIL_COLORS: TrailColorDef[] = [
  {
    id: 'cyan',
    label: 'Electric Cyan',
    primaryHex: '#22d3ee',
    secondaryHex: '#a5f3fc',
    swatch: 'linear-gradient(135deg, #06b6d4, #a5f3fc)',
  },
  {
    id: 'magenta',
    label: 'Neon Magenta',
    primaryHex: '#f43f5e',
    secondaryHex: '#e879f9',
    swatch: 'linear-gradient(135deg, #f43f5e, #e879f9)',
  },
  {
    id: 'amber',
    label: 'Solar Amber',
    primaryHex: '#f59e0b',
    secondaryHex: '#fef08a',
    swatch: 'linear-gradient(135deg, #f59e0b, #fef08a)',
  },
  {
    id: 'emerald',
    label: 'Emerald Plasma',
    primaryHex: '#10b981',
    secondaryHex: '#6ee7b7',
    swatch: 'linear-gradient(135deg, #10b981, #6ee7b7)',
  },
  {
    id: 'prism',
    label: 'Prism Rainbow',
    primaryHex: '#38bdf8',
    secondaryHex: '#f472b6',
    swatch: 'conic-gradient(#f43f5e, #f59e0b, #10b981, #06b6d4, #a855f7, #f43f5e)',
  },
];

export function getTrailStyleDef(id: TrailStyleId): TrailStyleDef {
  return TRAIL_STYLES.find((s) => s.id === id) ?? TRAIL_STYLES[1];
}

export function getTrailColorDef(id: TrailColorId): TrailColorDef {
  return TRAIL_COLORS.find((c) => c.id === id) ?? TRAIL_COLORS[0];
}

export function cycleTrailStyle(current: TrailStyleId): TrailStyleId {
  const idx = TRAIL_STYLE_ORDER.indexOf(current);
  return TRAIL_STYLE_ORDER[(idx + 1) % TRAIL_STYLE_ORDER.length];
}

/**
 * Pure HSL to normalized RGB helper for smooth zero-allocation rainbow Prism trails.
 */
export function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const hue = ((h % 1) + 1) % 1;
  if (s === 0) return { r: l, g: l, b: l };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return {
    r: channel(hue + 1 / 3),
    g: channel(hue),
    b: channel(hue - 1 / 3),
  };
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return {
    r: ((n >> 16) & 255) / 255,
    g: ((n >> 8) & 255) / 255,
    b: (n & 255) / 255,
  };
}

/**
 * Samples an RGB trail particle color for the selected palette at time `timeSec`.
 */
export function sampleTrailRgb(
  colorId: TrailColorId,
  timeSec: number,
  jitter: number
): { r: number; g: number; b: number } {
  if (colorId === 'prism') {
    const hue = timeSec * 0.42 + jitter * 0.14;
    return hslToRgb(hue, 0.92, 0.62);
  }
  const def = getTrailColorDef(colorId);
  const a = hexToRgb(def.primaryHex);
  const b = hexToRgb(def.secondaryHex);
  const mix = Math.max(0, Math.min(1, jitter));
  return {
    r: a.r + (b.r - a.r) * mix,
    g: a.g + (b.g - a.g) * mix,
    b: a.b + (b.b - a.b) * mix,
  };
}

/**
 * Computes how many particles per second should spawn for the active cart motion.
 */
export function computeTrailSpawnParams(
  config: TrailConfig,
  speedKmh: number,
  boosting: boolean,
  carving: boolean
): { rate: number; speedFactor: number; spread: number; mode: 'none' | 'additive' | 'smoke' } {
  const def = getTrailStyleDef(config.style);
  if (def.mode === 'none' || speedKmh < 4) {
    return { rate: 0, speedFactor: 0, spread: 0, mode: 'none' };
  }
  const speedFactor = Math.max(0.25, Math.min(1.85, speedKmh / 68));
  const boostMul = boosting ? def.boostMultiplier : 1;
  const carveMul = carving ? 1.25 : 1;
  return {
    rate: def.baseRate * speedFactor * boostMul * carveMul,
    speedFactor,
    spread: def.spread * (boosting ? 1.25 : 1),
    mode: def.mode,
  };
}

function isValidStyle(v: unknown): v is TrailStyleId {
  return typeof v === 'string' && TRAIL_STYLES.some((s) => s.id === v);
}

function isValidColor(v: unknown): v is TrailColorId {
  return typeof v === 'string' && TRAIL_COLORS.some((c) => c.id === v);
}

export function loadTrailConfig(storage?: Pick<Storage, 'getItem'>): TrailConfig {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!s) return { ...DEFAULT_TRAIL_CONFIG };
  try {
    const raw = s.getItem(TRAIL_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_TRAIL_CONFIG };
    const parsed = JSON.parse(raw);
    return {
      style: isValidStyle(parsed?.style) ? parsed.style : DEFAULT_TRAIL_CONFIG.style,
      color: isValidColor(parsed?.color) ? parsed.color : DEFAULT_TRAIL_CONFIG.color,
    };
  } catch {
    return { ...DEFAULT_TRAIL_CONFIG };
  }
}

export function saveTrailConfig(
  config: TrailConfig,
  storage?: Pick<Storage, 'setItem'>
): void {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!s) return;
  try {
    s.setItem(TRAIL_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota issues
  }
}
