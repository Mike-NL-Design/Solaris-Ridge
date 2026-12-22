import type { GameMode } from './types';

export interface SpeedFxParams {
  /** Normalized radial zoom motion blur intensity [0..0.9] */
  motionBlur: number;
  /** UV-space radial RGB chromatic aberration offset [0..0.011] */
  chromaticAberration: number;
  /** Subtle peripheral tunnel vignette darkening [0..0.30] */
  vignette: number;
  /** Combined normalized rush intensity for lightweight DOM overlay [0..1] */
  rush: number;
}

const ZERO_FX: SpeedFxParams = {
  motionBlur: 0,
  chromaticAberration: 0,
  vignette: 0,
  rush: 0,
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Computes smooth, physically motivated radial motion blur & chromatic aberration
 * parameters from live rollercoaster speed, boost state, and vertical G-force.
 * Suppressed to zero outside active riding so menus, builder, and Photo Mode stay razor-sharp.
 */
export function computeSpeedFxParams(
  speedKmh: number,
  boosting: boolean,
  verticalG: number,
  mode: GameMode
): SpeedFxParams {
  if (mode !== 'playing') {
    return ZERO_FX;
  }

  const speedNorm = clamp01((speedKmh - 52) / 118); // Starts softly around 52 km/h, peaks ~170 km/h
  const curved = speedNorm * speedNorm * (3 - 2 * speedNorm); // Smoothstep curve
  const boostGate = clamp01((speedKmh - 38) / 44);
  const boostSurge = boosting ? 0.24 * boostGate : 0;
  const gSurge = clamp01((Math.abs(verticalG) - 2.6) / 3.2) * 0.14 * boostGate;
  const rush = clamp01(curved * 0.88 + boostSurge + gSurge);

  if (rush <= 0.005) {
    return ZERO_FX;
  }

  const caNorm = clamp01((speedKmh - 62) / 115);
  const caCurved = caNorm * caNorm * 0.85 + (boosting ? 0.22 * boostGate : 0) + gSurge * 0.45;
  const chromaticAberration = Math.min(0.011, clamp01(caCurved) * 0.0105);

  return {
    motionBlur: Math.min(0.9, rush * 0.86),
    chromaticAberration,
    vignette: Math.min(0.3, rush * 0.28),
    rush,
  };
}

/**
 * Custom GLSL post-processing shader pass combining periphery-weighted radial zoom
 * motion blur, radial RGB chromatic aberration split, and subtle high-speed vignette.
 * Keeps the central horizon focal point crisp for rider readability.
 */
export const SpeedFxShader = {
  uniforms: {
    tDiffuse: { value: null },
    uBlurAmount: { value: 0.0 },
    uChromaticAmount: { value: 0.0 },
    uVignette: { value: 0.0 },
    uCenter: { value: { x: 0.5, y: 0.5 } },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uBlurAmount;
    uniform float uChromaticAmount;
    uniform float uVignette;
    uniform vec2 uCenter;
    varying vec2 vUv;

    void main() {
      vec2 dir = vUv - uCenter;
      float dist = length(dir);

      // Weight blur & aberration strongly toward screen edges so the center track stays crisp
      float edgeMask = smoothstep(0.14, 0.78, dist);
      float blurLen = uBlurAmount * edgeMask * 0.038;
      float caShift = uChromaticAmount * (0.28 + edgeMask * 1.15);

      vec3 accum = vec3(0.0);
      if (blurLen > 0.0005) {
        // 8-tap radial zoom motion blur with radial RGB channel split on outer taps
        const int TAPS = 8;
        float totalW = 0.0;
        for (int i = 0; i < TAPS; i++) {
          float fi = float(i) / float(TAPS - 1);
          float w = 1.0 - fi * 0.55;
          vec2 uv = vUv - dir * (fi * blurLen);
          float r = texture2D(tDiffuse, clamp(uv + dir * caShift, 0.0, 1.0)).r;
          float g = texture2D(tDiffuse, clamp(uv, 0.0, 1.0)).g;
          float b = texture2D(tDiffuse, clamp(uv - dir * caShift, 0.0, 1.0)).b;
          accum += vec3(r, g, b) * w;
          totalW += w;
        }
        accum /= totalW;
      } else if (caShift > 0.0001) {
        float r = texture2D(tDiffuse, clamp(vUv + dir * caShift, 0.0, 1.0)).r;
        float g = texture2D(tDiffuse, vUv).g;
        float b = texture2D(tDiffuse, clamp(vUv - dir * caShift, 0.0, 1.0)).b;
        accum = vec3(r, g, b);
      } else {
        accum = texture2D(tDiffuse, vUv).rgb;
      }

      // Subtle speed-tunnel vignette darkening at extreme corners
      float vig = 1.0 - smoothstep(0.38, 0.92, dist) * uVignette;
      gl_FragColor = vec4(accum * vig, 1.0);
    }
  `,
};
