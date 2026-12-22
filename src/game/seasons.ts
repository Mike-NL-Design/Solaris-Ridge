import { LAKE_LEVEL } from './terrain';
import type { SeasonMode } from './types';

export const SEASON_STORAGE_KEY = 'solaris_ridge_season_v1';

export const SEASON_ORDER: SeasonMode[] = ['spring', 'summer', 'autumn', 'winter'];

export interface SeasonInfo {
  id: SeasonMode;
  label: string;
  hint: string;
  swatch: string;
  lakeHex: number;
  lakeOpacity: number;
  lakeRoughness: number;
  lakeMetalness: number;
  lakeWaveScale: number;
  roofHex: number;
  snowCapVisible: boolean;
  fogTintHex: number;
  fogTintStrength: number;
  sunWarmthHex: number;
  sunTintStrength: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiTintStrength: number;
  ambientParticleCount: number;
  ambientParticleSize: number;
  ambientParticleOpacity: number;
  ambientParticleColors: number[];
  ambientFallSpeed: number;
  ambientDriftSpeed: number;
}

export const SEASON_INFO: Record<SeasonMode, SeasonInfo> = {
  spring: {
    id: 'spring',
    label: 'Spring',
    hint: 'Blossom meadows & snowmelt',
    swatch: '#f472b6',
    lakeHex: 0x0f5f73,
    lakeOpacity: 0.9,
    lakeRoughness: 0.34,
    lakeMetalness: 0.06,
    lakeWaveScale: 0.85,
    roofHex: 0x2b3a4a,
    snowCapVisible: false,
    fogTintHex: 0xdcebf2,
    fogTintStrength: 0.22,
    sunWarmthHex: 0xfff5ea,
    sunTintStrength: 0.14,
    hemiSkyHex: 0xaad8ff,
    hemiGroundHex: 0x455c3c,
    hemiTintStrength: 0.25,
    ambientParticleCount: 380,
    ambientParticleSize: 0.56,
    ambientParticleOpacity: 0.85,
    ambientParticleColors: [0xf9a8d4, 0xfce7f3, 0xf472b6],
    ambientFallSpeed: 2.3,
    ambientDriftSpeed: 4.4,
  },
  summer: {
    id: 'summer',
    label: 'Summer',
    hint: 'Emerald alpine pines',
    swatch: '#22c55e',
    lakeHex: 0x094456,
    lakeOpacity: 0.9,
    lakeRoughness: 0.36,
    lakeMetalness: 0.06,
    lakeWaveScale: 0.8,
    roofHex: 0x26323f,
    snowCapVisible: false,
    fogTintHex: 0xd4a97d,
    fogTintStrength: 0,
    sunWarmthHex: 0xffcb8c,
    sunTintStrength: 0,
    hemiSkyHex: 0x8cb1e0,
    hemiGroundHex: 0x3a3228,
    hemiTintStrength: 0,
    ambientParticleCount: 160,
    ambientParticleSize: 0.34,
    ambientParticleOpacity: 0.45,
    ambientParticleColors: [0xfef08a, 0xfde68a, 0xffffff],
    ambientFallSpeed: 0.55,
    ambientDriftSpeed: 1.9,
  },
  autumn: {
    id: 'autumn',
    label: 'Autumn',
    hint: 'Golden larch & crimson leaves',
    swatch: '#f97316',
    lakeHex: 0x163c4c,
    lakeOpacity: 0.91,
    lakeRoughness: 0.38,
    lakeMetalness: 0.05,
    lakeWaveScale: 0.9,
    roofHex: 0x342a26,
    snowCapVisible: false,
    fogTintHex: 0xd8a87e,
    fogTintStrength: 0.32,
    sunWarmthHex: 0xffb36b,
    sunTintStrength: 0.34,
    hemiSkyHex: 0xd9a77e,
    hemiGroundHex: 0x543822,
    hemiTintStrength: 0.3,
    ambientParticleCount: 420,
    ambientParticleSize: 0.62,
    ambientParticleOpacity: 0.9,
    ambientParticleColors: [0xea580c, 0xf59e0b, 0xb91c1c, 0xd97706],
    ambientFallSpeed: 3.1,
    ambientDriftSpeed: 5.2,
  },
  winter: {
    id: 'winter',
    label: 'Winter',
    hint: 'Frozen lake & snowpack',
    swatch: '#bae6fd',
    lakeHex: 0x8fb8d1,
    lakeOpacity: 0.96,
    lakeRoughness: 0.58,
    lakeMetalness: 0.04,
    lakeWaveScale: 0.06,
    roofHex: 0x313f4d,
    snowCapVisible: true,
    fogTintHex: 0xcbdbe8,
    fogTintStrength: 0.52,
    sunWarmthHex: 0xe3efff,
    sunTintStrength: 0.45,
    hemiSkyHex: 0xc5dcf2,
    hemiGroundHex: 0x7b8ea3,
    hemiTintStrength: 0.55,
    ambientParticleCount: 520,
    ambientParticleSize: 0.54,
    ambientParticleOpacity: 0.82,
    ambientParticleColors: [0xffffff, 0xe0f2fe, 0xdbeafe],
    ambientFallSpeed: 3.6,
    ambientDriftSpeed: 3.8,
  },
};

function lerpHex(hexA: number, hexB: number, t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const rA = (hexA >> 16) & 255;
  const gA = (hexA >> 8) & 255;
  const bA = hexA & 255;
  const rB = (hexB >> 16) & 255;
  const gB = (hexB >> 8) & 255;
  const bB = hexB & 255;
  const r = Math.round(rA + (rB - rA) * c);
  const g = Math.round(gA + (gB - gA) * c);
  const b = Math.round(bA + (bB - bA) * c);
  return (r << 16) | (g << 8) | b;
}

export function blendHexColor(baseHex: number, tintHex: number, strength: number): number {
  if (strength <= 0) return baseHex;
  return lerpHex(baseHex, tintHex, strength);
}

/**
 * Pure vertex-color biome mapping for terrain height & position across all four seasons.
 */
export function getTerrainHex(x: number, y: number, z: number, season: SeasonMode): number {
  const n = 0.5 + 0.5 * Math.sin(x * 0.08 + z * 0.06);
  const patch = 0.5 + 0.5 * Math.cos(x * 0.14 - z * 0.11);

  if (y < LAKE_LEVEL - 0.5) {
    if (season === 'winter') return 0x5c7c92;
    if (season === 'autumn') return 0x1e2c33;
    return 0x16323a;
  }

  if (y < LAKE_LEVEL + 0.95) {
    if (season === 'winter') return lerpHex(0x9fb5c9, 0xd8e6f2, n);
    if (season === 'autumn') return lerpHex(0x7c5e42, 0x947252, n);
    if (season === 'spring') return lerpHex(0x7f795e, 0x6f8054, n);
    return 0x7c7158;
  }

  if (season === 'spring') {
    if (y < 14) {
      let base = lerpHex(0x3a6e2d, 0x598c3a, n);
      // Subtle spring wildflower & blossom petal drifts on open flat meadows
      if (patch > 0.78 && y > LAKE_LEVEL + 1.5 && y < 9.5) {
        base = lerpHex(base, patch > 0.9 ? 0xc27c9d : 0xbcb054, 0.42);
      }
      return base;
    }
    if (y < 30) {
      return lerpHex(0x3f6b33, 0x555b56, (y - 14) / 16);
    }
    if (y < 46) {
      return lerpHex(0x555b56, 0x7a838c, (y - 30) / 16);
    }
    return lerpHex(0x88939e, 0xedf4fa, Math.min(1, (y - 46) / 16));
  }

  if (season === 'autumn') {
    if (y < 14) {
      const base = lerpHex(0x6e5422, 0x9c6d27, n);
      return patch > 0.72 ? lerpHex(base, 0x8f431f, 0.35) : base;
    }
    if (y < 31) {
      return lerpHex(0x7f4c23, 0x575049, (y - 14) / 17);
    }
    if (y < 49) {
      return lerpHex(0x575049, 0x757472, (y - 31) / 18);
    }
    return lerpHex(0x7a7e82, 0xe8eff5, Math.min(1, (y - 49) / 18));
  }

  if (season === 'winter') {
    if (y < 16) {
      return lerpHex(0xd2e0eb, 0xf1f6fb, n * 0.65 + patch * 0.35);
    }
    if (y < 34) {
      const t = (y - 16) / 18;
      return lerpHex(0xc8d8e6, 0x8a9aa8, t * 0.62);
    }
    if (y < 50) {
      return lerpHex(0x7c8a96, 0xd8e6f2, (y - 34) / 16);
    }
    return lerpHex(0xdce8f4, 0xffffff, Math.min(1, (y - 50) / 14));
  }

  // Summer (classic emerald alpine landscape)
  if (y < 14) {
    return lerpHex(0x264821, 0x3b6127, n);
  }
  if (y < 32) {
    return lerpHex(0x2c4a26, 0x474c48, (y - 14) / 18);
  }
  if (y < 52) {
    return lerpHex(0x474c48, 0x646b73, (y - 32) / 20);
  }
  return lerpHex(0x737b85, 0xe6edf5, Math.min(1, (y - 52) / 18));
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const hue = ((h % 1) + 1) % 1;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return { r: f(hue + 1 / 3), g: f(hue), b: f(hue - 1 / 3) };
}

/**
 * Computes seasonal tree canopy RGB (0..1 linear-ready sRGB) for each tree instance and tier (0=base, 2=top).
 */
export function getTreeTierRgb(
  tint: number,
  tier: 0 | 1 | 2,
  season: SeasonMode
): { r: number; g: number; b: number } {
  const boost = 1 + tier * 0.11;
  let rgb: { r: number; g: number; b: number };

  if (season === 'spring') {
    if (tint > 0.68) {
      // Soft flowering cherry-blossom pink & pearl white
      rgb = hslToRgb(0.92 + (tint - 0.68) * 0.1, 0.58, 0.62 + (tint - 0.68) * 0.3);
    } else {
      // Bright fresh young alpine foliage
      rgb = hslToRgb(0.28 + (tint - 0.34) * 0.08, 0.46 + tint * 0.14, 0.18 + tint * 0.09);
    }
  } else if (season === 'autumn') {
    if (tint < 0.22) {
      // Deep alpine evergreen contrast
      rgb = hslToRgb(0.32 + tint * 0.1, 0.38, 0.1 + tint * 0.06);
    } else if (tint < 0.55) {
      // Golden aspen & larch
      rgb = hslToRgb(0.1 + (tint - 0.22) * 0.08, 0.78, 0.3 + (tint - 0.22) * 0.16);
    } else if (tint < 0.82) {
      // Vibrant burnt-orange maple
      rgb = hslToRgb(0.055 + (tint - 0.55) * 0.05, 0.82, 0.27 + (tint - 0.55) * 0.14);
    } else {
      // Deep crimson autumn oak
      rgb = hslToRgb(0.01 + (tint - 0.82) * 0.04, 0.74, 0.21 + (tint - 0.82) * 0.12);
    }
  } else if (season === 'winter') {
    if (tier === 2) {
      // Snow-covered top pine tier
      return { r: 0.88 + tint * 0.1, g: 0.92 + tint * 0.07, b: 0.97 + tint * 0.03 };
    }
    if (tier === 1) {
      // Frosted snow-dusted mid pine tier
      const base = hslToRgb(0.5 + (tint - 0.5) * 0.06, 0.24, 0.26 + tint * 0.1);
      return {
        r: base.r * 0.48 + 0.86 * 0.52,
        g: base.g * 0.48 + 0.91 * 0.52,
        b: base.b * 0.48 + 0.96 * 0.52,
      };
    }
    // Cold deep blue-spruce lower boughs
    return hslToRgb(0.47 + (tint - 0.5) * 0.06, 0.26, 0.12 + tint * 0.06);
  } else {
    // Summer classic deep evergreen
    rgb = hslToRgb(0.31 + (tint - 0.5) * 0.06, 0.42 + tint * 0.14, 0.095 + tint * 0.065);
  }

  return {
    r: Math.min(1, rgb.r * boost),
    g: Math.min(1, rgb.g * boost),
    b: Math.min(1, rgb.b * boost),
  };
}

export function getRockRgb(
  tint: number,
  season: SeasonMode
): { r: number; g: number; b: number } {
  if (season === 'winter') {
    return hslToRgb(0.58 + tint * 0.03, 0.1, 0.58 + tint * 0.18);
  }
  if (season === 'autumn') {
    return hslToRgb(0.08 + tint * 0.04, 0.16, 0.24 + tint * 0.12);
  }
  if (season === 'spring') {
    return hslToRgb(0.36 + tint * 0.08, 0.09, 0.26 + tint * 0.12);
  }
  return hslToRgb(0.58 + tint * 0.04, 0.07, 0.22 + tint * 0.12);
}

export function loadSeason(storage?: Pick<Storage, 'getItem'>): SeasonMode {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!s) return 'summer';
  try {
    const raw = s.getItem(SEASON_STORAGE_KEY);
    if (raw === 'spring' || raw === 'summer' || raw === 'autumn' || raw === 'winter') {
      return raw;
    }
    return 'summer';
  } catch {
    return 'summer';
  }
}

export function saveSeason(
  season: SeasonMode,
  storage?: Pick<Storage, 'setItem'>
): void {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!s) return;
  try {
    s.setItem(SEASON_STORAGE_KEY, season);
  } catch {
    // Ignore storage quota errors
  }
}
