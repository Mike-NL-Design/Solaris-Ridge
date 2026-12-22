import type {
  BuilderPieceId,
  CoasterSimState,
  SegmentType,
  ThrillRingDef,
  TrackAnalysis,
  TrackDefinition,
  TrackNode,
  TrackSample,
  Vec3,
  WeatherMode,
} from './types';
import { LAKE_LEVEL, terrainHeightAt } from './terrain';

export const GRAVITY = 9.81;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

// ---- Minimal vector helpers (pure, zero Three.js dependency) ----

function vAdd(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function vSub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function vScale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

function vDot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function vCross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function vLen(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

function vNorm(a: Vec3): Vec3 {
  const len = Math.hypot(a.x, a.y, a.z);
  if (len < 1e-8) return { x: 0, y: 1, z: 0 };
  return { x: a.x / len, y: a.y / len, z: a.z / len };
}

function rotateAroundAxis(v: Vec3, axis: Vec3, angleRad: number): Vec3 {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const dot = vDot(axis, v);
  const cross = vCross(axis, v);
  return {
    x: v.x * cos + cross.x * sin + axis.x * dot * (1 - cos),
    y: v.y * cos + cross.y * sin + axis.y * dot * (1 - cos),
    z: v.z * cos + cross.z * sin + axis.z * dot * (1 - cos),
  };
}

/**
 * Centripetal-ish Catmull-Rom interpolation between p1 and p2 with tension tau = 0.5
 */
function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function shortestAngleLerpDeg(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Samples a track definition into evenly-spaced-ish dense samples with smooth
 * parallel-transported (Bishop) frames plus explicit banking (roll) angles.
 * Safe for vertical loops and corkscrews without Frenet frame flips.
 */
export function sampleTrack(
  track: TrackDefinition,
  subdivisionsPerSegment = 14
): { samples: TrackSample[]; totalLength: number; rings: ThrillRingDef[] } {
  const nodes = track.nodes;
  if (nodes.length < 2) {
    return { samples: [], totalLength: 0, rings: [] };
  }

  const n = nodes.length;
  const segCount = track.closed ? n : n - 1;
  const getNode = (idx: number): TrackNode => {
    if (track.closed) {
      return nodes[((idx % n) + n) % n];
    }
    return nodes[Math.max(0, Math.min(n - 1, idx))];
  };

  interface RawSample {
    pos: Vec3;
    bankDeg: number;
    segmentType: SegmentType;
    nodeIdx: number;
    localT: number;
  }

  const raw: RawSample[] = [];
  for (let i = 0; i < segCount; i++) {
    const p0 = getNode(i - 1);
    const p1 = getNode(i);
    const p2 = getNode(i + 1);
    const p3 = getNode(i + 2);
    const steps = subdivisionsPerSegment;
    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      raw.push({
        pos: {
          x: catmullRom(p0.x, p1.x, p2.x, p3.x, t),
          y: catmullRom(p0.y, p1.y, p2.y, p3.y, t),
          z: catmullRom(p0.z, p1.z, p2.z, p3.z, t),
        },
        bankDeg: shortestAngleLerpDeg(p1.bankDeg, p2.bankDeg, t * t * (3 - 2 * t)),
        segmentType: t < 0.85 ? p1.segmentType : p2.segmentType,
        nodeIdx: i,
        localT: t,
      });
    }
  }
  if (!track.closed) {
    const last = nodes[n - 1];
    raw.push({
      pos: { x: last.x, y: last.y, z: last.z },
      bankDeg: last.bankDeg,
      segmentType: last.segmentType,
      nodeIdx: n - 1,
      localT: 0,
    });
  }

  const count = raw.length;
  const arcLengths: number[] = new Array(count).fill(0);
  let totalLength = 0;
  for (let i = 1; i < count; i++) {
    totalLength += vLen(vSub(raw[i].pos, raw[i - 1].pos));
    arcLengths[i] = totalLength;
  }
  if (track.closed && count > 1) {
    totalLength += vLen(vSub(raw[0].pos, raw[count - 1].pos));
  }

  // Compute tangents
  const tangents: Vec3[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const prev = track.closed ? raw[(i - 1 + count) % count].pos : raw[Math.max(0, i - 1)].pos;
    const next = track.closed ? raw[(i + 1) % count].pos : raw[Math.min(count - 1, i + 1)].pos;
    tangents[i] = vNorm(vSub(next, prev));
  }

  // Parallel transport frame starting upright at station
  const baseNormals: Vec3[] = new Array(count);
  const worldUp: Vec3 = { x: 0, y: 1, z: 0 };
  let startNormal = vSub(worldUp, vScale(tangents[0], vDot(worldUp, tangents[0])));
  if (vLen(startNormal) < 1e-4) {
    startNormal = { x: 0, y: 0, z: -1 };
  }
  baseNormals[0] = vNorm(startNormal);

  for (let i = 1; i < count; i++) {
    const tPrev = tangents[i - 1];
    const tCurr = tangents[i];
    const dot = Math.max(-1, Math.min(1, vDot(tPrev, tCurr)));
    const angle = Math.acos(dot);
    if (angle < 1e-5) {
      baseNormals[i] = baseNormals[i - 1];
    } else {
      const axis = vCross(tPrev, tCurr);
      const axisLen = vLen(axis);
      if (axisLen < 1e-5) {
        baseNormals[i] = baseNormals[i - 1];
      } else {
        baseNormals[i] = vNorm(rotateAroundAxis(baseNormals[i - 1], vScale(axis, 1 / axisLen), angle));
      }
    }
    // Re-orthogonalize against current tangent to prevent drift
    const ortho = vSub(baseNormals[i], vScale(tCurr, vDot(baseNormals[i], tCurr)));
    baseNormals[i] = vNorm(ortho);
  }

  // Close seam twist seamlessly if track is closed
  if (track.closed && count > 4) {
    const lastN = baseNormals[count - 1];
    const firstN = baseNormals[0];
    const t0 = tangents[0];
    const cosA = Math.max(-1, Math.min(1, vDot(lastN, firstN)));
    let seamError = Math.acos(cosA);
    const sign = vDot(vCross(lastN, firstN), t0);
    if (sign < 0) seamError = -seamError;
    // Distribute correction gently around the whole loop
    for (let i = 1; i < count; i++) {
      const frac = i / count;
      baseNormals[i] = vNorm(rotateAroundAxis(baseNormals[i], tangents[i], seamError * frac));
    }
  }

  // Apply explicit banking roll angle on top of parallel-transport frame
  const samples: TrackSample[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const t = tangents[i];
    const bankRad = raw[i].bankDeg * DEG_TO_RAD;
    // Positive bank tilts right side down -> rotate up vector toward right (binormal)
    const normal = vNorm(rotateAroundAxis(baseNormals[i], t, bankRad));
    const binormal = vNorm(vCross(t, normal));
    samples[i] = {
      u: totalLength > 0 ? arcLengths[i] / totalLength : 0,
      s: arcLengths[i],
      pos: raw[i].pos,
      tangent: t,
      normal,
      binormal,
      segmentType: raw[i].segmentType,
      curvature: 0,
      verticalCurvature: 0,
      lateralCurvature: 0,
      bankDeg: raw[i].bankDeg,
    };
  }

  // Estimate signed curvature components for realistic G-force physics
  for (let i = 0; i < count; i++) {
    const idxPrev = track.closed ? (i - 2 + count) % count : Math.max(0, i - 2);
    const idxNext = track.closed ? (i + 2) % count : Math.min(count - 1, i + 2);
    const sPrev = samples[idxPrev];
    const sNext = samples[idxNext];
    let ds = sNext.s - sPrev.s;
    if (track.closed && ds < 0) ds += totalLength;
    if (ds < 0.05) ds = 0.05;
    const dT = vScale(vSub(sNext.tangent, sPrev.tangent), 1 / ds);
    samples[i].curvature = vLen(dT);
    // Projection of dT/ds onto local up (+ means pulling upward into seat, - means cresting airtime)
    samples[i].verticalCurvature = vDot(dT, samples[i].normal);
    // Projection onto local right (+ turning right)
    samples[i].lateralCurvature = vDot(dT, samples[i].binormal);
  }

  // Place collectible golden thrill rings at marked nodes
  const rings: ThrillRingDef[] = [];
  for (let i = 0; i < nodes.length; i++) {
    if (!nodes[i].hasRing) continue;
    const sIdx = Math.min(count - 1, i * subdivisionsPerSegment);
    const smp = samples[sIdx];
    rings.push({
      id: `ring-${nodes[i].id}`,
      sampleIndex: sIdx,
      s: smp.s,
      pos: smp.pos,
      tangent: smp.tangent,
      normal: smp.normal,
      binormal: smp.binormal,
    });
  }

  return { samples, totalLength, rings };
}

/**
 * Interpolates a smooth TrackSample at arbitrary arc-length distance `dist`.
 */
export function sampleAtDistance(
  samples: TrackSample[],
  totalLength: number,
  closed: boolean,
  dist: number
): TrackSample {
  if (samples.length === 0) {
    return {
      u: 0,
      s: 0,
      pos: { x: 0, y: 7, z: 0 },
      tangent: { x: 1, y: 0, z: 0 },
      normal: { x: 0, y: 1, z: 0 },
      binormal: { x: 0, y: 0, z: 1 },
      segmentType: 'station',
      curvature: 0,
      verticalCurvature: 0,
      lateralCurvature: 0,
      bankDeg: 0,
    };
  }
  if (totalLength <= 0.001 || samples.length === 1) return samples[0];

  let s = dist;
  if (closed) {
    s = ((dist % totalLength) + totalLength) % totalLength;
  } else {
    s = Math.max(0, Math.min(totalLength, dist));
  }

  // Binary search for bracketing sample
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= s) lo = mid;
    else hi = mid - 1;
  }

  const i0 = lo;
  const i1 = closed ? (lo + 1) % samples.length : Math.min(samples.length - 1, lo + 1);
  const a = samples[i0];
  const b = samples[i1];

  const s0 = a.s;
  let s1 = b.s;
  if (closed && i1 === 0) s1 = totalLength;
  const span = Math.max(1e-5, s1 - s0);
  const t = Math.max(0, Math.min(1, (s - s0) / span));

  const tangent = vNorm({
    x: a.tangent.x + (b.tangent.x - a.tangent.x) * t,
    y: a.tangent.y + (b.tangent.y - a.tangent.y) * t,
    z: a.tangent.z + (b.tangent.z - a.tangent.z) * t,
  });
  let normal = {
    x: a.normal.x + (b.normal.x - a.normal.x) * t,
    y: a.normal.y + (b.normal.y - a.normal.y) * t,
    z: a.normal.z + (b.normal.z - a.normal.z) * t,
  };
  normal = vNorm(vSub(normal, vScale(tangent, vDot(normal, tangent))));
  const binormal = vNorm(vCross(tangent, normal));

  return {
    u: s / totalLength,
    s,
    pos: {
      x: a.pos.x + (b.pos.x - a.pos.x) * t,
      y: a.pos.y + (b.pos.y - a.pos.y) * t,
      z: a.pos.z + (b.pos.z - a.pos.z) * t,
    },
    tangent,
    normal,
    binormal,
    segmentType: t < 0.5 ? a.segmentType : b.segmentType,
    curvature: a.curvature + (b.curvature - a.curvature) * t,
    verticalCurvature: a.verticalCurvature + (b.verticalCurvature - a.verticalCurvature) * t,
    lateralCurvature: a.lateralCurvature + (b.lateralCurvature - a.lateralCurvature) * t,
    bankDeg: a.bankDeg + (b.bankDeg - a.bankDeg) * t,
  };
}

/**
 * Creates a fresh simulation state starting at the station platform.
 */
export function createInitialSimState(): CoasterSimState {
  return {
    distanceM: 4,
    velocityMs: 8.5,
    elapsedSeconds: 0,
    boostCharge: 100,
    verticalG: 1,
    lateralG: 0,
    smoothVerticalG: 1,
    smoothLateralG: 0,
    topSpeedKmh: 0,
    maxVerticalG: 1,
    minVerticalG: 1,
    airtimeSeconds: 0,
    airtimeCurrent: 0,
    gStress: 0,
    boosting: false,
    braking: false,
    carving: false,
    leanInput: 0,
    lapCompleted: false,
  };
}

export interface PhysicsInput {
  boostHeld: boolean;
  brakeHeld: boolean;
  lean: number; // -1 left, +1 right
  autoPilot?: boolean; // For title screen camera tour
  weather?: WeatherMode;
  windGust?: number; // -1..1 signed lateral gust strength
}

/**
 * Advances coaster energy-based physics by clamped dt.
 * Computes realistic gravity slope force, aero drag, rolling resistance,
 * chain lift, LIM magnetic boosts, brakes, and vertical/lateral G-forces.
 */
export function stepCoasterPhysics(
  state: CoasterSimState,
  samples: TrackSample[],
  totalLength: number,
  closed: boolean,
  dtRaw: number,
  input: PhysicsInput
): { current: TrackSample; wrapped: boolean; hitAirtimeStart: boolean } {
  const dt = Math.min(Math.max(dtRaw, 0), 0.05);
  if (samples.length < 2 || totalLength <= 1) {
    return { current: sampleAtDistance(samples, totalLength, closed, 0), wrapped: false, hitAirtimeStart: false };
  }

  const prevAirtime = state.airtimeCurrent > 0.05;

  // Sub-step integration for silky precision on high-speed loops and drops
  const subSteps = 3;
  const h = dt / subSteps;
  let current = sampleAtDistance(samples, totalLength, closed, state.distanceM);

  const canBoost = input.boostHeld && state.boostCharge > 2 && !input.autoPilot;
  const isBraking = input.brakeHeld && !canBoost && !input.autoPilot;
  state.boosting = canBoost;
  state.braking = isBraking;
  state.leanInput = input.lean;

  const weather: WeatherMode = input.weather ?? 'clear';
  const windGust = input.windGust ?? 0;

  // Weather-adjusted rail traction, aero drag, braking effectiveness, and top speed cap
  const aeroCoeff = weather === 'rainstorm' ? 0.0005 : weather === 'snowstorm' ? 0.00068 : 0.00058;
  const rollingFriction = weather === 'rainstorm' ? 0.085 : weather === 'snowstorm' ? 0.175 : 0.14;
  const trimBrakeAccel = weather === 'rainstorm' ? 8.5 : weather === 'snowstorm' ? 7.8 : 11.5;
  const playerBrakeAccel = weather === 'rainstorm' ? 12.2 : weather === 'snowstorm' ? 11.2 : 16.5;
  const maxSpeed = weather === 'rainstorm' ? 56.5 : weather === 'snowstorm' ? 52.5 : 54.0;
  const gustLatG =
    weather === 'rainstorm'
      ? windGust * 0.65
      : weather === 'snowstorm'
        ? windGust * 0.82
        : 0;

  for (let i = 0; i < subSteps; i++) {
    current = sampleAtDistance(samples, totalLength, closed, state.distanceM);

    // Gravity tangential acceleration (downhill speeds up, uphill slows down)
    let accel = -GRAVITY * current.tangent.y;

    // Aerodynamic drag (~v^2) and steel-wheel rolling friction
    const v = state.velocityMs;
    const aeroDrag = aeroCoeff * v * Math.abs(v);
    if (v > 0.01) {
      accel -= aeroDrag + rollingFriction;
    }

    // Track segment mechanical actuators
    if (current.segmentType === 'lift') {
      const targetLiftSpeed = weather === 'snowstorm' ? 11.5 : 12.2;
      if (v < targetLiftSpeed) {
        accel += (targetLiftSpeed - v) * 4.5 + 3.2;
      } else {
        accel += 0.4;
      }
    } else if (current.segmentType === 'boost') {
      const targetBoostSpeed = weather === 'rainstorm' ? 40.5 : 38.5; // ~138-146 km/h
      if (v < targetBoostSpeed) {
        accel += 22.0;
      } else {
        accel += 3.0;
      }
    } else if (current.segmentType === 'brake') {
      if (v > 14) {
        accel -= trimBrakeAccel;
      }
    } else if (current.segmentType === 'station') {
      const targetStation = input.autoPilot ? 11.5 : 10.5;
      if (v < targetStation) {
        accel += 6.5;
      } else if (v > 16) {
        accel -= 4.5;
      }
    }

    // Player Surge Boost (rechargeable Thrill Boost)
    if (canBoost) {
      accel += 14.5;
      state.boostCharge = Math.max(0, state.boostCharge - 32 * h);
    }

    // Player Air Brakes (weaker on wet or icy rails)
    if (isBraking && v > 5.0) {
      accel -= playerBrakeAccel;
    }

    state.velocityMs += accel * h;

    // Minimum anti-stall momentum so riders never get stuck backward mid-loop
    const minSpeed = current.segmentType === 'station' ? 7.5 : 6.2;
    if (state.velocityMs < minSpeed) {
      state.velocityMs = minSpeed;
    } else if (state.velocityMs > maxSpeed) {
      state.velocityMs = maxSpeed;
    }

    state.distanceM += state.velocityMs * h;
  }

  let wrapped = false;
  if (closed && state.distanceM >= totalLength) {
    state.distanceM -= totalLength;
    wrapped = true;
    if (!input.autoPilot) {
      state.lapCompleted = true;
    }
  } else if (!closed && state.distanceM >= totalLength - 1) {
    state.distanceM = totalLength - 1;
    if (!input.autoPilot) {
      state.lapCompleted = true;
    }
  }

  current = sampleAtDistance(samples, totalLength, closed, state.distanceM);

  // Compute physical felt G-forces in the coaster car's local frame
  const v2 = state.velocityMs * state.velocityMs;
  // Normal component of gravity projected on car's local up vector
  const gravNormal = current.normal.y; // +1 upright flat, -1 inverted top of loop
  const centripetalNormal = (v2 * current.verticalCurvature) / GRAVITY;
  const rawVertG = gravNormal + centripetalNormal;

  // Crosswind gusts push riders laterally in storms (even stronger high above valley floor)
  const heightExposure = Math.max(0.25, Math.min(1.25, current.pos.y / 38));
  const rawLatG =
    (v2 * current.lateralCurvature) / GRAVITY - current.binormal.y + gustLatG * heightExposure;

  // Player leaning into a turn reduces perceived lateral G and grants Clean Carve
  const leaningRightWay =
    Math.abs(rawLatG) > 0.45 &&
    ((rawLatG > 0 && input.lean > 0.1) || (rawLatG < 0 && input.lean < -0.1));
  state.carving = leaningRightWay;
  const effectiveLatG = leaningRightWay ? rawLatG * 0.65 : rawLatG;

  state.verticalG = Math.max(-2.6, Math.min(6.4, rawVertG));
  state.lateralG = Math.max(-3.6, Math.min(3.6, effectiveLatG));

  // Smooth for HUD / camera response
  const smoothK = 1 - Math.exp(-10 * dt);
  state.smoothVerticalG += (state.verticalG - state.smoothVerticalG) * smoothK;
  state.smoothLateralG += (state.lateralG - state.smoothLateralG) * smoothK;

  // Stats & Recharge
  state.elapsedSeconds += dt;
  const speedKmh = state.velocityMs * 3.6;
  if (speedKmh > state.topSpeedKmh) state.topSpeedKmh = speedKmh;
  if (state.verticalG > state.maxVerticalG) state.maxVerticalG = state.verticalG;
  if (state.verticalG < state.minVerticalG) state.minVerticalG = state.verticalG;

  // Airtime detector (< 0.45G floater/ejector airtime)
  const inAirtime = state.verticalG < 0.45 && current.segmentType !== 'station' && speedKmh > 35;
  if (inAirtime) {
    state.airtimeSeconds += dt;
    state.airtimeCurrent += dt;
    state.boostCharge = Math.min(100, state.boostCharge + 18 * dt);
  } else {
    state.airtimeCurrent = 0;
  }

  // Passive boost trickle from speed + carving
  if (!canBoost) {
    const carveBonus = leaningRightWay ? 14 : 0;
    const speedBonus = speedKmh > 90 ? 5.5 : 2.5;
    state.boostCharge = Math.min(100, state.boostCharge + (speedBonus + carveBonus) * dt);
  }

  // Stress meter if slamming lateral G > 2.2G without leaning/braking
  if (Math.abs(state.lateralG) > 2.15 || state.verticalG > 5.2) {
    state.gStress = Math.min(1, state.gStress + dt * 1.4);
  } else {
    state.gStress = Math.max(0, state.gStress - dt * 1.6);
  }

  const hitAirtimeStart = inAirtime && !prevAirtime;
  return { current, wrapped, hitAirtimeStart };
}

/**
 * Deterministic physics & thrill rating analyzer for any track.
 * Powers both the Builder Dock engineering readout and post-ride grading.
 */
export function analyzeTrack(track: TrackDefinition): TrackAnalysis {
  const { samples, totalLength, rings } = sampleTrack(track, 12);
  if (samples.length < 4 || totalLength < 10) {
    return {
      lengthMeters: Math.round(totalLength),
      maxHeightMeters: 0,
      maxDropMeters: 0,
      estimatedTopSpeedKmh: 0,
      maxVerticalG: 1,
      minVerticalG: 1,
      maxLateralG: 0,
      airtimeSeconds: 0,
      inversionCount: 0,
      boostCount: 0,
      ringCount: rings.length,
      excitement: 1,
      intensity: 1,
      comfort: 10,
      grade: 'C',
      estimatedRideSeconds: 0,
      warnings: ['Add more track segments to complete a rideable circuit.'],
    };
  }

  let maxH = -Infinity;
  let minH = Infinity;
  let inversions = 0;
  let wasInverted = false;
  let boostCount = 0;
  let prevSeg: SegmentType = 'normal';

  for (const s of samples) {
    if (s.pos.y > maxH) maxH = s.pos.y;
    if (s.pos.y < minH) minH = s.pos.y;
    const isInverted = s.normal.y < -0.55;
    if (isInverted && !wasInverted) inversions++;
    wasInverted = isInverted;
    if (s.segmentType === 'boost' && prevSeg !== 'boost') boostCount++;
    prevSeg = s.segmentType;
  }

  // Run fast simulated autopilot lap
  const sim = createInitialSimState();
  let maxLatG = 0;
  let safetyCounter = 0;
  while (safetyCounter < 1800 && !sim.lapCompleted) {
    stepCoasterPhysics(sim, samples, totalLength, track.closed, 0.045, {
      boostHeld: false,
      brakeHeld: false,
      lean: 0,
      autoPilot: false,
    });
    if (Math.abs(sim.lateralG) > maxLatG) maxLatG = Math.abs(sim.lateralG);
    safetyCounter++;
  }

  const maxDrop = Math.max(0, maxH - minH);
  const warnings: string[] = [];

  // Ground clearance check
  let minClearance = Infinity;
  for (const s of samples) {
    const floor = Math.max(LAKE_LEVEL, terrainHeightAt(s.pos.x, s.pos.z));
    const clearance = s.pos.y - floor;
    if (clearance < minClearance) minClearance = clearance;
  }
  if (minClearance < 1.5) {
    warnings.push('Track dips close to terrain or lake — raise low nodes slightly.');
  }
  if (sim.maxVerticalG > 5.4) {
    warnings.push(`High peak pull-up (${sim.maxVerticalG.toFixed(1)}G) — soften drop transitions.`);
  }
  if (maxLatG > 2.4) {
    warnings.push(`Sharp lateral forces (${maxLatG.toFixed(1)}G) — add banking to tight turns.`);
  }
  if (!track.closed) {
    warnings.push('Circuit is open — click Close Loop for continuous laps.');
  }

  // Compute balanced Excitement / Intensity / Comfort ratings (0..10)
  const rawExcitement =
    2.4 +
    Math.min(2.6, sim.topSpeedKmh / 62) +
    Math.min(2.2, maxDrop / 30) +
    Math.min(1.6, sim.airtimeSeconds * 0.48) +
    inversions * 0.85 +
    boostCount * 0.4;
  const excitement = Math.min(10, Math.max(1, Number(rawExcitement.toFixed(1))));

  const rawIntensity =
    1.8 +
    Math.min(3.5, Math.max(0, sim.maxVerticalG - 1.2) * 0.88) +
    Math.min(2.4, maxLatG * 0.9) +
    inversions * 0.9 +
    Math.min(1.6, Math.max(0, 0.5 - sim.minVerticalG) * 1.1);
  const intensity = Math.min(10, Math.max(1, Number(rawIntensity.toFixed(1))));

  const gPenalty = Math.max(0, sim.maxVerticalG - 4.5) * 1.4 + Math.max(0, maxLatG - 1.7) * 1.8;
  const clearancePenalty = minClearance < 1.5 ? 1.5 : 0;
  const comfort = Math.min(10, Math.max(1.5, Number((9.6 - gPenalty - clearancePenalty).toFixed(1))));

  const composite = excitement * 0.55 + comfort * 0.25 + intensity * 0.2;
  let grade: TrackAnalysis['grade'] = 'C';
  if (composite >= 8.7) grade = 'S+';
  else if (composite >= 7.8) grade = 'S';
  else if (composite >= 6.8) grade = 'A';
  else if (composite >= 5.6) grade = 'B';

  return {
    lengthMeters: Math.round(totalLength),
    maxHeightMeters: Math.round(maxH),
    maxDropMeters: Math.round(maxDrop),
    estimatedTopSpeedKmh: Math.round(sim.topSpeedKmh),
    maxVerticalG: Number(sim.maxVerticalG.toFixed(1)),
    minVerticalG: Number(sim.minVerticalG.toFixed(1)),
    maxLateralG: Number(maxLatG.toFixed(1)),
    airtimeSeconds: Number(sim.airtimeSeconds.toFixed(1)),
    inversionCount: inversions,
    boostCount,
    ringCount: rings.length,
    excitement,
    intensity,
    comfort,
    grade,
    estimatedRideSeconds: Math.round(sim.elapsedSeconds),
    warnings,
  };
}

// ---- Track Builder Append Helpers ----

let nextNodeSeq = 1;
export function makeNodeId(prefix = 'n'): string {
  nextNodeSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${nextNodeSeq}`;
}

export interface BuilderPieceMeta {
  id: BuilderPieceId;
  label: string;
  shortHint: string;
}

export const BUILDER_PIECES: BuilderPieceMeta[] = [
  { id: 'straight', label: 'Straight', shortHint: 'Flat run' },
  { id: 'climb', label: 'Lift Hill', shortHint: 'Chain climb' },
  { id: 'drop', label: 'Plunge', shortHint: 'Steep drop' },
  { id: 'hill', label: 'Airtime Hill', shortHint: 'Camelback pop' },
  { id: 'turn_left', label: 'Turn Left', shortHint: 'Banked sweep' },
  { id: 'turn_right', label: 'Turn Right', shortHint: 'Banked sweep' },
  { id: 'banked_turn_left', label: 'Overbank L', shortHint: '65° carve' },
  { id: 'banked_turn_right', label: 'Overbank R', shortHint: '65° carve' },
  { id: 'boost', label: 'LIM Boost', shortHint: 'Launch strip' },
  { id: 'loop', label: '360° Loop', shortHint: 'Vertical loop' },
  { id: 'double_loop', label: 'Double Loop', shortHint: 'Twin 360° loops' },
  { id: 'corkscrew', label: 'Corkscrew', shortHint: 'Barrel inversion' },
  { id: 'helix_up', label: 'Helix Up', shortHint: 'Spiral climb' },
  { id: 'brake', label: 'Brakes', shortHint: 'Magnetic trim' },
];

/**
 * Computes the horizontal forward unit heading (xz plane) at the end of a node list.
 */
function getEndHeading(nodes: TrackNode[]): { dx: number; dz: number } {
  if (nodes.length < 2) return { dx: 1, dz: 0 };
  const a = nodes[nodes.length - 2];
  const b = nodes[nodes.length - 1];
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.01) return { dx: 1, dz: 0 };
  return { dx: dx / len, dz: dz / len };
}

function rotate2D(dx: number, dz: number, angleRad: number): { dx: number; dz: number } {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  return { dx: dx * c - dz * s, dz: dx * s + dz * c };
}

/**
 * Appends a sculpted track piece onto the end of a node array,
 * returning a new TrackNode[] with ground safety clamping.
 */
export function appendBuilderPiece(nodes: TrackNode[], piece: BuilderPieceId): TrackNode[] {
  const next = nodes.map((n) => ({ ...n }));
  const last = next[next.length - 1] ?? {
    id: makeNodeId('start'),
    x: 0,
    y: 7,
    z: 0,
    bankDeg: 0,
    segmentType: 'station' as SegmentType,
  };
  const h = getEndHeading(next);
  const right = { dx: -h.dz, dz: h.dx };

  const pushRel = (
    fwd: number,
    lat: number,
    yAbs: number,
    bankDeg: number,
    segmentType: SegmentType,
    hasRing = false
  ) => {
    const x = last.x + h.dx * fwd + right.dx * lat;
    const z = last.z + h.dz * fwd + right.dz * lat;
    const floor = Math.max(LAKE_LEVEL, terrainHeightAt(x, z));
    next.push({
      id: makeNodeId('b'),
      x: Math.round(x * 10) / 10,
      y: Math.round(Math.max(floor + 3.2, Math.min(92, yAbs)) * 10) / 10,
      z: Math.round(z * 10) / 10,
      bankDeg,
      segmentType,
      hasRing,
    });
  };

  switch (piece) {
    case 'straight':
      pushRel(22, 0, last.y, 0, 'normal');
      break;
    case 'climb':
      pushRel(18, 0, last.y + 11, 0, 'lift');
      pushRel(36, 0, last.y + 24, 0, 'lift');
      break;
    case 'drop': {
      const targetLow = Math.max(5.5, last.y - 28);
      pushRel(14, 0, last.y - (last.y - targetLow) * 0.45, 0, 'normal', true);
      pushRel(28, 0, targetLow, 0, 'normal');
      break;
    }
    case 'hill': {
      const peak = Math.min(82, last.y + 16);
      pushRel(16, 0, peak, 0, 'normal', true);
      pushRel(34, 0, Math.max(6, last.y - 2), 0, 'normal');
      break;
    }
    case 'turn_left': {
      const d1 = rotate2D(h.dx, h.dz, -0.55);
      const d2 = rotate2D(h.dx, h.dz, -1.15);
      const p1x = last.x + d1.dx * 20;
      const p1z = last.z + d1.dz * 20;
      next.push({
        id: makeNodeId('b'),
        x: Math.round(p1x * 10) / 10,
        y: Math.max(terrainHeightAt(p1x, p1z) + 3.5, last.y),
        z: Math.round(p1z * 10) / 10,
        bankDeg: -38,
        segmentType: 'normal',
      });
      const p2x = p1x + d2.dx * 20;
      const p2z = p1z + d2.dz * 20;
      next.push({
        id: makeNodeId('b'),
        x: Math.round(p2x * 10) / 10,
        y: Math.max(terrainHeightAt(p2x, p2z) + 3.5, last.y),
        z: Math.round(p2z * 10) / 10,
        bankDeg: -20,
        segmentType: 'normal',
        hasRing: true,
      });
      break;
    }
    case 'turn_right': {
      const d1 = rotate2D(h.dx, h.dz, 0.55);
      const d2 = rotate2D(h.dx, h.dz, 1.15);
      const p1x = last.x + d1.dx * 20;
      const p1z = last.z + d1.dz * 20;
      next.push({
        id: makeNodeId('b'),
        x: Math.round(p1x * 10) / 10,
        y: Math.max(terrainHeightAt(p1x, p1z) + 3.5, last.y),
        z: Math.round(p1z * 10) / 10,
        bankDeg: 38,
        segmentType: 'normal',
      });
      const p2x = p1x + d2.dx * 20;
      const p2z = p1z + d2.dz * 20;
      next.push({
        id: makeNodeId('b'),
        x: Math.round(p2x * 10) / 10,
        y: Math.max(terrainHeightAt(p2x, p2z) + 3.5, last.y),
        z: Math.round(p2z * 10) / 10,
        bankDeg: 20,
        segmentType: 'normal',
        hasRing: true,
      });
      break;
    }
    case 'banked_turn_left': {
      const d1 = rotate2D(h.dx, h.dz, -0.78);
      const d2 = rotate2D(h.dx, h.dz, -1.57);
      const p1x = last.x + d1.dx * 22;
      const p1z = last.z + d1.dz * 22;
      next.push({
        id: makeNodeId('b'),
        x: Math.round(p1x * 10) / 10,
        y: Math.max(terrainHeightAt(p1x, p1z) + 4, last.y + 4),
        z: Math.round(p1z * 10) / 10,
        bankDeg: -68,
        segmentType: 'normal',
        hasRing: true,
      });
      const p2x = p1x + d2.dx * 22;
      const p2z = p1z + d2.dz * 22;
      next.push({
        id: makeNodeId('b'),
        x: Math.round(p2x * 10) / 10,
        y: Math.max(terrainHeightAt(p2x, p2z) + 4, last.y),
        z: Math.round(p2z * 10) / 10,
        bankDeg: -32,
        segmentType: 'normal',
      });
      break;
    }
    case 'banked_turn_right': {
      const d1 = rotate2D(h.dx, h.dz, 0.78);
      const d2 = rotate2D(h.dx, h.dz, 1.57);
      const p1x = last.x + d1.dx * 22;
      const p1z = last.z + d1.dz * 22;
      next.push({
        id: makeNodeId('b'),
        x: Math.round(p1x * 10) / 10,
        y: Math.max(terrainHeightAt(p1x, p1z) + 4, last.y + 4),
        z: Math.round(p1z * 10) / 10,
        bankDeg: 68,
        segmentType: 'normal',
        hasRing: true,
      });
      const p2x = p1x + d2.dx * 22;
      const p2z = p1z + d2.dz * 22;
      next.push({
        id: makeNodeId('b'),
        x: Math.round(p2x * 10) / 10,
        y: Math.max(terrainHeightAt(p2x, p2z) + 4, last.y),
        z: Math.round(p2z * 10) / 10,
        bankDeg: 32,
        segmentType: 'normal',
      });
      break;
    }
    case 'boost':
      pushRel(18, 0, last.y, 0, 'boost', true);
      pushRel(36, 0, last.y, 0, 'boost');
      break;
    case 'loop': {
      // Crisp teardrop vertical loop with gentle lateral offset so steel tracks clear cleanly
      const base = last.y;
      const r = 13.0;
      pushRel(10, 0, base + 1.0, 0, 'normal');
      pushRel(19, 0.4, base + r * 0.55, 0, 'normal');
      pushRel(20, 1.0, base + r * 1.45, 0, 'normal');
      pushRel(10, 1.8, base + r * 2.15, 0, 'normal', true);
      pushRel(0, 2.6, base + r * 1.45, 0, 'normal');
      pushRel(1, 3.2, base + r * 0.55, 0, 'normal');
      pushRel(11, 3.6, base + 0.8, 0, 'normal');
      pushRel(26, 3.8, base + 0.8, 0, 'normal');
      break;
    }
    case 'double_loop': {
      // Twin consecutive vertical 360° teardrop loops for high-speed inversion chains
      const base = last.y;
      const r1 = 12.2;
      const r2 = 10.6;
      pushRel(10, 0, base + 0.8, 0, 'normal');
      pushRel(18.5, 0.5, base + r1 * 0.6, 0, 'normal');
      pushRel(19, 1.1, base + r1 * 1.45, 0, 'normal');
      pushRel(10, 1.9, base + r1 * 2.15, 0, 'normal', true);
      pushRel(1, 2.6, base + r1 * 1.45, 0, 'normal');
      pushRel(1.5, 3.2, base + r1 * 0.6, 0, 'normal');
      pushRel(11, 3.6, base + 0.8, 0, 'normal');
      pushRel(25, 3.8, base + 0.8, 0, 'normal');
      // Loop 2
      pushRel(35, 3.9, base + 0.8, 0, 'normal');
      pushRel(42.5, 4.4, base + r2 * 0.6, 0, 'normal');
      pushRel(43, 5.0, base + r2 * 1.45, 0, 'normal');
      pushRel(35, 5.8, base + r2 * 2.12, 0, 'normal', true);
      pushRel(27, 6.5, base + r2 * 1.45, 0, 'normal');
      pushRel(27.5, 7.1, base + r2 * 0.6, 0, 'normal');
      pushRel(36, 7.5, base + 0.8, 0, 'normal');
      pushRel(49, 7.6, base + 0.8, 0, 'normal');
      break;
    }
    case 'corkscrew': {
      // Sweeping 360° inline barrel-roll / corkscrew inversion using smooth bankDeg twist
      const base = last.y;
      pushRel(12, 0.5, base + 2.8, 45, 'normal');
      pushRel(24, 2.2, base + 8.5, 115, 'normal');
      pushRel(36, 4.5, base + 12.2, 180, 'normal', true);
      pushRel(48, 6.8, base + 8.5, 255, 'normal');
      pushRel(60, 8.2, base + 2.8, 325, 'normal');
      pushRel(74, 8.6, base + 0.6, 360, 'normal');
      break;
    }
    case 'helix_up': {
      let cx = last.x;
      let cz = last.z;
      let ang = Math.atan2(h.dz, h.dx);
      const radiusStep = 17;
      for (let k = 1; k <= 4; k++) {
        ang += Math.PI * 0.42;
        cx += Math.cos(ang) * radiusStep;
        cz += Math.sin(ang) * radiusStep;
        next.push({
          id: makeNodeId('b'),
          x: Math.round(cx * 10) / 10,
          y: Math.round(Math.min(88, last.y + k * 5.2) * 10) / 10,
          z: Math.round(cz * 10) / 10,
          bankDeg: 42,
          segmentType: 'normal',
          hasRing: k === 2,
        });
      }
      break;
    }
    case 'brake':
      pushRel(18, 0, last.y, 0, 'brake');
      pushRel(34, 0, Math.max(7, last.y), 0, 'brake');
      break;
  }

  return next;
}

/**
 * Helper to generate a clean vertical loop node sequence aligned along +X/-X/+Z/-Z.
 */
function buildLoopNodes(
  entry: Vec3,
  dir: { x: number; z: number },
  radius: number,
  lateralOffset: number,
  prefix: string
): TrackNode[] {
  const dLen = Math.hypot(dir.x, dir.z) || 1;
  const nd = { x: dir.x / dLen, z: dir.z / dLen };
  const right = { x: -nd.z, z: nd.x };
  // Parametric teardrop vertical loop: entry -> bottom -> vertical up -> inverted apex -> vertical down -> exit
  const pts: Array<[number, number, number, boolean?]> = [
    [0, 0, 0, false],
    [11, 0.25, 0.8, false],
    [20, 0.7, radius * 0.65, false],
    [20.5, 1.3, radius * 1.48, false],
    [10, lateralOffset * 0.5, radius * 2.18, true],
    [-0.5, lateralOffset * 0.72, radius * 1.48, false],
    [0, lateralOffset * 0.88, radius * 0.65, false],
    [9, lateralOffset, 0.8, false],
    [24, lateralOffset, 0.8, false],
  ];
  return pts.map(([fwd, lat, dy, ring], idx) => ({
    id: `${prefix}-${idx}`,
    x: Math.round((entry.x + nd.x * fwd + right.x * lat) * 10) / 10,
    y: Math.round((entry.y + dy) * 10) / 10,
    z: Math.round((entry.z + nd.z * fwd + right.z * lat) * 10) / 10,
    bankDeg: 0,
    segmentType: 'normal' as SegmentType,
    hasRing: ring,
  }));
}

/**
 * Helper to generate a smooth 360° inline corkscrew / barrel-roll inversion.
 */
function buildCorkscrewNodes(
  entry: Vec3,
  dir: { x: number; z: number },
  length: number,
  height: number,
  lateralSweep: number,
  prefix: string
): TrackNode[] {
  const dLen = Math.hypot(dir.x, dir.z) || 1;
  const nd = { x: dir.x / dLen, z: dir.z / dLen };
  const right = { x: -nd.z, z: nd.x };
  const pts: Array<[number, number, number, number, boolean?]> = [
    [0.0, 0.0, 0.0, 0, false],
    [0.18, 0.1, 0.32, 62, false],
    [0.36, 0.35, 0.82, 130, false],
    [0.5, 0.55, 1.0, 180, true],
    [0.64, 0.78, 0.82, 238, false],
    [0.82, 0.96, 0.32, 305, false],
    [1.0, 1.0, 0.0, 360, false],
  ];
  return pts.map(([f, latF, hF, bankDeg, ring], idx) => ({
    id: `${prefix}-${idx}`,
    x: Math.round((entry.x + nd.x * length * f + right.x * lateralSweep * latF) * 10) / 10,
    y: Math.round((entry.y + height * hF) * 10) / 10,
    z: Math.round((entry.z + nd.z * length * f + right.z * lateralSweep * latF) * 10) / 10,
    bankDeg,
    segmentType: 'normal' as SegmentType,
    hasRing: ring,
  }));
}

/**
 * Four handcrafted, verified high-thrill steel rollercoaster presets set across Solaris Ridge.
 */
export function getPresetTracks(): TrackDefinition[] {
  // 1. Solaris Hyper — Signature golden-hour mega hypercoaster circling the alpine lake
  const solarisHyper: TrackDefinition = {
    id: 'solaris-hyper',
    name: 'Solaris Hyper',
    subtitle: '62m Lift · Twin Camelbacks · Lake Overbank',
    accentColor: '#f59e0b',
    railColor: '#c8342b',
    supportColor: '#98a6b5',
    closed: true,
    isCustom: false,
    nodes: [
      { id: 'sh-0', x: -12, y: 7.5, z: 0, bankDeg: 0, segmentType: 'station' },
      { id: 'sh-1', x: 8, y: 7.5, z: 0, bankDeg: 0, segmentType: 'station' },
      { id: 'sh-2', x: 26, y: 12, z: 0, bankDeg: 0, segmentType: 'lift' },
      { id: 'sh-3', x: 50, y: 31, z: -2, bankDeg: 0, segmentType: 'lift' },
      { id: 'sh-4', x: 74, y: 50, z: -6, bankDeg: 0, segmentType: 'lift' },
      { id: 'sh-5', x: 96, y: 58, z: -12, bankDeg: 0, segmentType: 'normal', hasRing: true },
      { id: 'sh-6', x: 112, y: 40, z: -28, bankDeg: -22, segmentType: 'normal' },
      { id: 'sh-7', x: 108, y: 18, z: -50, bankDeg: -42, segmentType: 'normal', hasRing: true },
      { id: 'sh-8', x: 82, y: 12, z: -68, bankDeg: -48, segmentType: 'normal' },
      { id: 'sh-9', x: 48, y: 29, z: -66, bankDeg: -10, segmentType: 'normal', hasRing: true },
      { id: 'sh-10', x: 14, y: 10.0, z: -56, bankDeg: 18, segmentType: 'boost' },
      { id: 'sh-11', x: -18, y: 25, z: -48, bankDeg: 36, segmentType: 'normal', hasRing: true },
      { id: 'sh-12', x: -50, y: 14, z: -34, bankDeg: -56, segmentType: 'normal' },
      { id: 'sh-13', x: -64, y: 22, z: -8, bankDeg: -62, segmentType: 'normal', hasRing: true },
      { id: 'sh-14', x: -56, y: 12, z: 22, bankDeg: -42, segmentType: 'normal' },
      { id: 'sh-15', x: -34, y: 8.0, z: 14, bankDeg: -12, segmentType: 'brake' },
    ],
  };

  // 2. Crimson Loop — High-speed DOUBLE vertical looping coaster above the shoreline
  const crimsonLoopNodes: TrackNode[] = [
    { id: 'cl-0', x: -12, y: 7.5, z: 0, bankDeg: 0, segmentType: 'station' },
    { id: 'cl-1', x: 8, y: 7.5, z: 0, bankDeg: 0, segmentType: 'station' },
    { id: 'cl-2', x: 26, y: 14, z: 2, bankDeg: 0, segmentType: 'lift' },
    { id: 'cl-3', x: 48, y: 36, z: 12, bankDeg: 0, segmentType: 'lift' },
    { id: 'cl-4', x: 64, y: 50, z: 22, bankDeg: 12, segmentType: 'normal', hasRing: true },
    { id: 'cl-5', x: 78, y: 26, z: 12, bankDeg: 38, segmentType: 'normal' },
    { id: 'cl-6', x: 76, y: 8.5, z: -16, bankDeg: 0, segmentType: 'boost' },
    { id: 'cl-7', x: 68, y: 8.5, z: -40, bankDeg: 0, segmentType: 'boost' },
    ...buildLoopNodes({ x: 56, y: 8.5, z: -48 }, { x: -1, z: -0.1 }, 11.8, 3.8, 'cl-loop-a'),
    ...buildLoopNodes({ x: 24, y: 9.3, z: -55 }, { x: -1, z: -0.1 }, 10.6, 3.8, 'cl-loop-b'),
    { id: 'cl-8', x: -14, y: 14, z: -60, bankDeg: 28, segmentType: 'normal', hasRing: true },
    { id: 'cl-9', x: -42, y: 25, z: -48, bankDeg: 52, segmentType: 'normal' },
    { id: 'cl-10', x: -64, y: 18, z: -24, bankDeg: 46, segmentType: 'normal', hasRing: true },
    { id: 'cl-11', x: -56, y: 15, z: 8, bankDeg: 26, segmentType: 'normal' },
    { id: 'cl-12', x: -32, y: 8.2, z: 6, bankDeg: 0, segmentType: 'brake' },
  ];

  const crimsonLoop: TrackDefinition = {
    id: 'crimson-loop',
    name: 'Crimson Loop',
    subtitle: 'Double 360° Loops · Overbank Horseshoe · Lake Boost',
    accentColor: '#ef4444',
    railColor: '#e11d48',
    supportColor: '#1f2937',
    closed: true,
    isCustom: false,
    nodes: crimsonLoopNodes,
  };

  // 3. Alpine Tempest — Double LIM launch coaster with a 360° inline corkscrew inversion
  const alpineTempest: TrackDefinition = {
    id: 'alpine-tempest',
    name: 'Alpine Tempest',
    subtitle: 'Double LIM Launch · 360° Corkscrew · Canyon Slalom',
    accentColor: '#06b6d4',
    railColor: '#0284c7',
    supportColor: '#cbd5e1',
    closed: true,
    isCustom: false,
    nodes: [
      { id: 'at-0', x: -12, y: 7.5, z: 0, bankDeg: 0, segmentType: 'station' },
      { id: 'at-1', x: 10, y: 7.5, z: 0, bankDeg: 0, segmentType: 'boost' },
      { id: 'at-2', x: 38, y: 7.5, z: 0, bankDeg: 0, segmentType: 'boost', hasRing: true },
      { id: 'at-3', x: 64, y: 20, z: -6, bankDeg: -38, segmentType: 'normal' },
      { id: 'at-4', x: 88, y: 44, z: -22, bankDeg: -14, segmentType: 'normal', hasRing: true },
      { id: 'at-5', x: 98, y: 12, z: -48, bankDeg: -56, segmentType: 'normal' },
      { id: 'at-6', x: 74, y: 8.2, z: -62, bankDeg: 0, segmentType: 'boost' },
      ...buildCorkscrewNodes({ x: 52, y: 8.6, z: -62 }, { x: -1, z: 0.08 }, 62, 11.5, 8.5, 'at-cork'),
      { id: 'at-9', x: -28, y: 12.0, z: -50, bankDeg: 342, segmentType: 'normal' },
      { id: 'at-10', x: -60, y: 29, z: -36, bankDeg: 348, segmentType: 'normal', hasRing: true },
      { id: 'at-11', x: -72, y: 18, z: -4, bankDeg: 315, segmentType: 'normal' },
      { id: 'at-12', x: -56, y: 18, z: 22, bankDeg: 332, segmentType: 'normal' },
      { id: 'at-13', x: -32, y: 7.8, z: 12, bankDeg: 360, segmentType: 'brake' },
    ],
  };

  // 4. Skyline Spire — Colossal 74m giga coaster & 270° helix tower
  const skylineSpire: TrackDefinition = {
    id: 'skyline-spire',
    name: 'Skyline Spire',
    subtitle: '74m Giga Drop · High-G Helix Tower · Speed Run',
    accentColor: '#eab308',
    railColor: '#d97706',
    supportColor: '#334155',
    closed: true,
    isCustom: false,
    nodes: [
      { id: 'ss-0', x: -12, y: 7.5, z: 0, bankDeg: 0, segmentType: 'station' },
      { id: 'ss-1', x: 8, y: 7.5, z: 0, bankDeg: 0, segmentType: 'station' },
      { id: 'ss-2', x: 30, y: 18, z: 4, bankDeg: 0, segmentType: 'lift' },
      { id: 'ss-3', x: 58, y: 42, z: 14, bankDeg: 0, segmentType: 'lift' },
      { id: 'ss-4', x: 86, y: 66, z: 22, bankDeg: 0, segmentType: 'lift' },
      { id: 'ss-5', x: 106, y: 74, z: 18, bankDeg: -10, segmentType: 'normal', hasRing: true },
      { id: 'ss-6', x: 118, y: 34, z: -6, bankDeg: -26, segmentType: 'normal' },
      { id: 'ss-7', x: 112, y: 7.5, z: -38, bankDeg: -50, segmentType: 'normal', hasRing: true },
      { id: 'ss-8', x: 78, y: 38, z: -68, bankDeg: -22, segmentType: 'normal', hasRing: true },
      { id: 'ss-9', x: 34, y: 10, z: -72, bankDeg: 18, segmentType: 'boost' },
      { id: 'ss-10', x: -8, y: 34, z: -60, bankDeg: 45, segmentType: 'normal', hasRing: true },
      { id: 'ss-11', x: -46, y: 26, z: -38, bankDeg: -62, segmentType: 'normal' },
      { id: 'ss-12', x: -64, y: 18, z: -12, bankDeg: -62, segmentType: 'normal', hasRing: true },
      { id: 'ss-13', x: -48, y: 12, z: 12, bankDeg: -54, segmentType: 'normal' },
      { id: 'ss-14', x: -66, y: 9.5, z: 28, bankDeg: -24, segmentType: 'normal' },
      { id: 'ss-15', x: -34, y: 7.8, z: 14, bankDeg: 0, segmentType: 'brake' },
    ],
  };

  return [solarisHyper, crimsonLoop, alpineTempest, skylineSpire];
}

export function radToDeg(rad: number): number {
  return rad * RAD_TO_DEG;
}
