import type { GhostFrame, GhostRun, PhotoFilterId, TrackSample, WeatherMode } from './types';
import { createInitialSimState, stepCoasterPhysics } from './trackMath';

export const GHOST_STORAGE_KEY = 'solaris_ridge_ghosts_v1';
export const GHOST_SAMPLE_INTERVAL = 0.12;

export const PHOTO_FILTERS: Array<{
  id: PhotoFilterId;
  label: string;
  cssFilter: string;
}> = [
  { id: 'natural', label: 'Natural', cssFilter: 'none' },
  {
    id: 'vivid',
    label: 'Vivid',
    cssFilter: 'contrast(1.12) saturate(1.32) brightness(1.03)',
  },
  {
    id: 'vintage',
    label: 'Film',
    cssFilter: 'sepia(0.32) contrast(1.06) saturate(0.88) brightness(0.98)',
  },
  {
    id: 'noir',
    label: 'Noir',
    cssFilter: 'grayscale(1) contrast(1.24) brightness(0.98)',
  },
  {
    id: 'frost',
    label: 'Alpine',
    cssFilter: 'contrast(1.08) saturate(0.85) hue-rotate(-10deg) brightness(1.05)',
  },
];

export function getPhotoFilterCss(filterId: PhotoFilterId): string {
  return PHOTO_FILTERS.find((f) => f.id === filterId)?.cssFilter ?? 'none';
}

/**
 * Computes signed along-track distance delta (player - ghost), wrapping cleanly for closed loops.
 * Positive = player is ahead of ghost; negative = player is behind.
 */
export function computeGhostDeltaM(
  playerDistanceM: number,
  ghostDistanceM: number,
  totalLength: number,
  closed: boolean
): number {
  let diff = playerDistanceM - ghostDistanceM;
  if (closed && totalLength > 0) {
    if (diff > totalLength * 0.5) diff -= totalLength;
    if (diff < -totalLength * 0.5) diff += totalLength;
  }
  return diff;
}

/**
 * Linearly interpolates a recorded GhostRun at elapsed time `elapsedSeconds`.
 */
export function sampleGhostAtTime(
  ghost: GhostRun | null,
  elapsedSeconds: number,
  totalLength: number,
  closed: boolean
): { distanceM: number; velocityMs: number; active: boolean; finished: boolean } {
  if (!ghost || ghost.frames.length < 2 || totalLength <= 0) {
    return { distanceM: 0, velocityMs: 0, active: false, finished: true };
  }
  const frames = ghost.frames;
  if (elapsedSeconds <= frames[0].t) {
    return {
      distanceM: frames[0].d,
      velocityMs: frames[0].v,
      active: true,
      finished: false,
    };
  }
  const last = frames[frames.length - 1];
  if (elapsedSeconds >= last.t) {
    return {
      distanceM: last.d,
      velocityMs: last.v,
      active: false,
      finished: true,
    };
  }

  // Binary search for bracketing frames
  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= elapsedSeconds) lo = mid;
    else hi = mid;
  }

  const a = frames[lo];
  const b = frames[hi];
  const span = Math.max(0.0001, b.t - a.t);
  const f = (elapsedSeconds - a.t) / span;

  let dB = b.d;
  if (closed && dB < a.d - totalLength * 0.5) {
    dB += totalLength;
  }
  let dist = a.d + (dB - a.d) * f;
  if (closed) {
    dist = ((dist % totalLength) + totalLength) % totalLength;
  }

  return {
    distanceM: dist,
    velocityMs: a.v + (b.v - a.v) * f,
    active: true,
    finished: false,
  };
}

/**
 * Generates a real physics-simulated Pace Ghost for any track before the player sets a Personal Best.
 */
export function generatePaceGhostRun(
  trackId: string,
  samples: TrackSample[],
  totalLength: number,
  closed: boolean,
  weather: WeatherMode = 'clear'
): GhostRun {
  const sim = createInitialSimState();
  const frames: GhostFrame[] = [{ t: 0, d: 0, v: sim.velocityMs }];
  const dt = 0.05;
  let nextSampleT = GHOST_SAMPLE_INTERVAL;
  const maxSeconds = 95;

  for (let i = 0; i < Math.ceil(maxSeconds / dt); i++) {
    stepCoasterPhysics(sim, samples, totalLength, closed, dt, {
      boostHeld: false,
      brakeHeld: false,
      lean: 0,
      autoPilot: true,
      weather,
      windGust: 0,
    });

    if (sim.elapsedSeconds >= nextSampleT || sim.lapCompleted) {
      frames.push({
        t: Number(sim.elapsedSeconds.toFixed(2)),
        d: Number(sim.distanceM.toFixed(2)),
        v: Number(sim.velocityMs.toFixed(2)),
      });
      nextSampleT += GHOST_SAMPLE_INTERVAL;
    }

    if (sim.lapCompleted) break;
  }

  return {
    trackId,
    kind: 'pace',
    score: 0,
    topSpeedKmh: Math.round(sim.topSpeedKmh),
    elapsedSeconds: Number(sim.elapsedSeconds.toFixed(2)),
    grade: 'A',
    recordedAtIso: new Date().toISOString().slice(0, 10),
    frames,
  };
}

export function loadGhostMap(
  storage?: Pick<Storage, 'getItem'>
): Record<string, GhostRun> {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!s) return {};
  try {
    const raw = s.getItem(GHOST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, GhostRun>;
  } catch {
    return {};
  }
}

export function getSavedGhostForTrack(
  trackId: string,
  storage?: Pick<Storage, 'getItem'>
): GhostRun | null {
  const map = loadGhostMap(storage);
  const found = map[trackId];
  if (!found || !Array.isArray(found.frames) || found.frames.length < 2) return null;
  return found;
}

export function saveBestGhostRun(
  candidate: GhostRun,
  storage?: Pick<Storage, 'getItem' | 'setItem'>
): { saved: boolean; ghost: GhostRun } {
  const map = loadGhostMap(storage);
  const existing = map[candidate.trackId];
  const isBetter =
    !existing ||
    candidate.score > existing.score ||
    (candidate.score === existing.score && candidate.elapsedSeconds < existing.elapsedSeconds);

  if (!isBetter) {
    return { saved: false, ghost: existing };
  }

  const pbRun: GhostRun = { ...candidate, kind: 'pb' };
  // Downsample gently if run somehow exceeded 450 frames to stay light in localStorage
  if (pbRun.frames.length > 450) {
    const step = Math.ceil(pbRun.frames.length / 400);
    const trimmed = pbRun.frames.filter((_, i) => i % step === 0);
    const last = pbRun.frames[pbRun.frames.length - 1];
    if (trimmed[trimmed.length - 1]?.t !== last.t) trimmed.push(last);
    pbRun.frames = trimmed;
  }

  map[candidate.trackId] = pbRun;
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (s) {
    try {
      s.setItem(GHOST_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // Ignore storage quota issues
    }
  }
  return { saved: true, ghost: pbRun };
}
