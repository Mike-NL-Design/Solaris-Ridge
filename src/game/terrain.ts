/**
 * Deterministic procedural alpine valley terrain heightfield.
 * Lake surface sits at y = LAKE_LEVEL (0.0m).
 * Playable valley sits roughly in [-140, 140] with outer mountain ridges rising up to 85m.
 */
export const LAKE_LEVEL = 0;

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    value += amp * (smoothNoise(x * freq, z * freq) * 2 - 1);
    freq *= 2.02;
    amp *= 0.48;
  }
  return value;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Returns terrain ground elevation at world (x, z).
 * Carefully sculpted so:
 * - Station plaza near (0, 0) is flat at y = 2.0m
 * - Scenic emerald lake occupies the eastern-southern basin around (48, -32) below y = 0
 * - Surrounding alpine ridges rise organically past radius 125m to form a natural outdoor perimeter
 */
export function terrainHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);

  // Broad gentle rolling meadow base
  let h = 2.4 + fbm(x * 0.012, z * 0.012) * 3.8 + fbm(x * 0.032 + 7, z * 0.032 - 3) * 1.1;

  // Flat station & plaza pad centered around (-20..28, -16..18)
  const dxStation = (x - 4) / 34;
  const dzStation = (z - 0) / 22;
  const stationDist = Math.hypot(dxStation, dzStation);
  const stationBlend = 1 - smoothstep(0.6, 1.35, stationDist);
  h = h * (1 - stationBlend) + 2.2 * stationBlend;

  // Scenic alpine lake basin in the center-east valley
  const lakeDx = (x - 56) / 48;
  const lakeDz = (z + 24) / 34;
  const lakeDist = Math.hypot(lakeDx, lakeDz);
  const lakeFactor = 1 - smoothstep(0.55, 1.18, lakeDist);
  // Secondary cove extending south-west
  const coveDx = (x - 24) / 28;
  const coveDz = (z + 52) / 24;
  const coveFactor = 1 - smoothstep(0.45, 1.12, Math.hypot(coveDx, coveDz));
  const waterDepression = Math.max(lakeFactor, coveFactor * 0.85);
  h -= waterDepression * 7.2;

  // Elevated western hillock for drama behind the station
  const hillDx = (x + 86) / 46;
  const hillDz = (z + 36) / 44;
  const hillFactor = 1 - smoothstep(0.3, 1.15, Math.hypot(hillDx, hillDz));
  h += hillFactor * 14.5;

  // Outer dramatic alpine mountain ring (natural outdoor boundary)
  const mountainMask = smoothstep(118, 225, r);
  const ridgeDetail =
    Math.abs(fbm(x * 0.011 + 13.4, z * 0.011 - 8.2)) * 1.15 +
    0.55 * (1 - Math.abs(fbm(x * 0.006 - 4.1, z * 0.006 + 5.7)));
  const radialHeight = smoothstep(125, 310, r) * 76 + mountainMask * ridgeDetail * 42;
  h += radialHeight;

  // Distant jagged northern peaks for cinematic title backdrop
  if (z < -120) {
    const northBias = smoothstep(-120, -260, z);
    h += northBias * (18 + Math.abs(Math.sin(x * 0.028)) * 26);
  }

  return h;
}

export function isWaterAt(x: number, z: number): boolean {
  return terrainHeightAt(x, z) < LAKE_LEVEL - 0.15;
}

export function isTrackSupportValid(x: number, z: number): boolean {
  const h = terrainHeightAt(x, z);
  return h >= -5.5;
}
