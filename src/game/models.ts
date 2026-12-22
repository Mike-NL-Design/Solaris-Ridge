import * as THREE from 'three';
import type { SeasonMode, ThrillRingDef, TrackDefinition, TrackSample } from './types';
import type { ProceduralTextures } from './textures';
import { LAKE_LEVEL, terrainHeightAt } from './terrain';
import { getRockRgb, getTreeTierRgb } from './seasons';

const RAIL_GAUGE_HALF = 0.72;
const RAIL_RADIUS = 0.13;
const SPINE_RADIUS = 0.34;
const SPINE_OFFSET_Y = -0.82;

/**
 * Generates a smooth swept tube BufferGeometry using explicit parallel-transported
 * track frames (tangent, normal, binormal) — guarantees zero flipping on vertical loops!
 */
function buildSweptTubeGeometry(
  samples: TrackSample[],
  closed: boolean,
  offsetRight: number,
  offsetUp: number,
  radius: number,
  radialSegments: number
): THREE.BufferGeometry {
  const count = samples.length;
  const ringCount = closed ? count + 1 : count;
  const vertsPerRing = radialSegments + 1;

  const positions = new Float32Array(ringCount * vertsPerRing * 3);
  const normals = new Float32Array(ringCount * vertsPerRing * 3);
  const uvs = new Float32Array(ringCount * vertsPerRing * 2);
  const indices: number[] = [];

  for (let i = 0; i < ringCount; i++) {
    const s = samples[i % count];
    const cx = s.pos.x + s.binormal.x * offsetRight + s.normal.x * offsetUp;
    const cy = s.pos.y + s.binormal.y * offsetRight + s.normal.y * offsetUp;
    const cz = s.pos.z + s.binormal.z * offsetRight + s.normal.z * offsetUp;
    const vCoord = s.s * 0.12;

    for (let j = 0; j < vertsPerRing; j++) {
      const ang = (j / radialSegments) * Math.PI * 2;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const nx = s.binormal.x * cos + s.normal.x * sin;
      const ny = s.binormal.y * cos + s.normal.y * sin;
      const nz = s.binormal.z * cos + s.normal.z * sin;

      const idx = i * vertsPerRing + j;
      positions[idx * 3] = cx + nx * radius;
      positions[idx * 3 + 1] = cy + ny * radius;
      positions[idx * 3 + 2] = cz + nz * radius;

      normals[idx * 3] = nx;
      normals[idx * 3 + 1] = ny;
      normals[idx * 3 + 2] = nz;

      uvs[idx * 2] = j / radialSegments;
      uvs[idx * 2 + 1] = vCoord;
    }
  }

  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * vertsPerRing + j;
      const b = (i + 1) * vertsPerRing + j;
      const c = (i + 1) * vertsPerRing + (j + 1);
      const d = i * vertsPerRing + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates a continuous rectangular ribbon strip (used for lift chain troughs, LIM boost strips, brakes).
 */
function buildSweptRibbonGeometry(
  samples: TrackSample[],
  closed: boolean,
  offsetRight: number,
  offsetUp: number,
  halfWidth: number,
  height: number,
  filterFn: (s: TrackSample) => boolean
): THREE.BufferGeometry | null {
  const positions: number[] = [];
  const indices: number[] = [];
  let vBase = 0;

  const pushBox = (a: TrackSample, b: TrackSample) => {
    const corners = [
      [-halfWidth, 0],
      [halfWidth, 0],
      [halfWidth, height],
      [-halfWidth, height],
    ];
    for (const smp of [a, b]) {
      for (const [rw, hu] of corners) {
        positions.push(
          smp.pos.x + smp.binormal.x * (offsetRight + rw) + smp.normal.x * (offsetUp + hu),
          smp.pos.y + smp.binormal.y * (offsetRight + rw) + smp.normal.y * (offsetUp + hu),
          smp.pos.z + smp.binormal.z * (offsetRight + rw) + smp.normal.z * (offsetUp + hu)
        );
      }
    }
    // Sides + top
    const faces = [
      [0, 1, 5, 4],
      [1, 2, 6, 5],
      [2, 3, 7, 6],
      [3, 0, 4, 7],
    ];
    for (const [i0, i1, i2, i3] of faces) {
      indices.push(vBase + i0, vBase + i1, vBase + i2);
      indices.push(vBase + i0, vBase + i2, vBase + i3);
    }
    vBase += 8;
  };

  const count = samples.length;
  const maxI = closed ? count : count - 1;
  for (let i = 0; i < maxI; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    if (filterFn(a) && filterFn(b)) {
      pushBox(a, b);
    }
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export interface TrackMeshBuild {
  group: THREE.Group;
  ringMeshes: Array<{ id: string; group: THREE.Group; inner: THREE.Mesh; collected: boolean }>;
  dispose: () => void;
}

/**
 * Builds the entire steel hypercoaster track:
 * - Twin chrome tubular running rails
 * - Thick painted tubular box spine
 * - Instanced steel cross-tie U-braces
 * - Chain-lift cleats, LIM glowing boost fins, brake fins
 * - Tapered cylindrical steel support columns & octagonal concrete piers planted flush on terrain
 * - Architectural golden Thrill Ring gates
 */
export function buildTrackMeshGroup(
  track: TrackDefinition,
  samples: TrackSample[],
  rings: ThrillRingDef[],
  textures: ProceduralTextures,
  castShadows: boolean
): TrackMeshBuild {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  if (samples.length < 2) {
    return { group, ringMeshes: [], dispose: () => {} };
  }

  // Materials
  const chromeRailMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6edf4,
    metalness: 0.96,
    roughness: 0.14,
    clearcoat: 0.55,
    clearcoatRoughness: 0.12,
    bumpMap: textures.steelBump,
    bumpScale: 0.008,
    roughnessMap: textures.steelRoughness,
  });
  const spineMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(track.railColor),
    metalness: 0.55,
    roughness: 0.34,
    clearcoat: 0.72,
    clearcoatRoughness: 0.18,
    bumpMap: textures.steelBump,
    bumpScale: 0.01,
  });
  const supportMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(track.supportColor),
    metalness: 0.42,
    roughness: 0.48,
    bumpMap: textures.steelBump,
    bumpScale: 0.012,
  });
  const footerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.concreteColor,
    bumpMap: textures.concreteBump,
    bumpScale: 0.04,
    roughness: 0.92,
    metalness: 0.02,
  });
  const boostMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.9,
    metalness: 0.7,
    roughness: 0.25,
  });
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0xb45309,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.55,
    metalness: 0.75,
    roughness: 0.32,
  });
  const liftMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.85,
    roughness: 0.45,
  });
  const ringGoldMat = new THREE.MeshPhysicalMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.7,
    metalness: 0.88,
    roughness: 0.18,
    clearcoat: 0.9,
  });
  const ringInnerMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfbbf24,
    emissiveIntensity: 1.45,
    metalness: 0.4,
    roughness: 0.2,
  });

  materials.push(
    chromeRailMat,
    spineMat,
    supportMat,
    footerMat,
    boostMat,
    brakeMat,
    liftMat,
    ringGoldMat,
    ringInnerMat
  );

  // 1. Running rails + central painted spine
  const leftRailGeo = buildSweptTubeGeometry(samples, track.closed, -RAIL_GAUGE_HALF, 0, RAIL_RADIUS, 10);
  const rightRailGeo = buildSweptTubeGeometry(samples, track.closed, RAIL_GAUGE_HALF, 0, RAIL_RADIUS, 10);
  const spineGeo = buildSweptTubeGeometry(samples, track.closed, 0, SPINE_OFFSET_Y, SPINE_RADIUS, 12);
  geometries.push(leftRailGeo, rightRailGeo, spineGeo);

  const leftRail = new THREE.Mesh(leftRailGeo, chromeRailMat);
  const rightRail = new THREE.Mesh(rightRailGeo, chromeRailMat);
  const spine = new THREE.Mesh(spineGeo, spineMat);
  leftRail.castShadow = castShadows;
  rightRail.castShadow = castShadows;
  spine.castShadow = castShadows;
  spine.receiveShadow = true;
  group.add(leftRail, rightRail, spine);

  // 2. Instanced cross-tie U-braces connecting spine to both running rails
  const tiePoints: TrackSample[] = [];
  let lastTieS = -10;
  for (const s of samples) {
    if (s.s - lastTieS >= 1.65) {
      tiePoints.push(s);
      lastTieS = s.s;
    }
  }

  if (tiePoints.length > 0) {
    const tieCount = tiePoints.length;
    // Cross-bar beneath rails
    const crossGeo = new THREE.BoxGeometry(RAIL_GAUGE_HALF * 2 + 0.14, 0.16, 0.22);
    // Angled strut from spine to left/right rail
    const strutGeo = new THREE.CylinderGeometry(0.085, 0.095, 0.96, 6);
    geometries.push(crossGeo, strutGeo);

    const crossMesh = new THREE.InstancedMesh(crossGeo, spineMat, tieCount);
    const strutLeftMesh = new THREE.InstancedMesh(strutGeo, spineMat, tieCount);
    const strutRightMesh = new THREE.InstancedMesh(strutGeo, spineMat, tieCount);
    crossMesh.castShadow = castShadows;

    const m = new THREE.Matrix4();
    const basis = new THREE.Matrix4();
    const localRot = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const xAxis = new THREE.Vector3();
    const yAxis = new THREE.Vector3();
    const zAxis = new THREE.Vector3();

    for (let i = 0; i < tieCount; i++) {
      const s = tiePoints[i];
      xAxis.set(-s.binormal.x, -s.binormal.y, -s.binormal.z);
      yAxis.set(s.normal.x, s.normal.y, s.normal.z);
      zAxis.set(s.tangent.x, s.tangent.y, s.tangent.z);
      basis.makeBasis(xAxis, yAxis, zAxis);

      // Horizontal tie bar slightly below rails
      pos.set(
        s.pos.x + s.normal.x * -0.18,
        s.pos.y + s.normal.y * -0.18,
        s.pos.z + s.normal.z * -0.18
      );
      m.copy(basis);
      m.setPosition(pos);
      crossMesh.setMatrixAt(i, m);

      // Left angled strut (spine -> left rail)
      pos.set(
        s.pos.x + s.binormal.x * -0.36 + s.normal.x * -0.45,
        s.pos.y + s.binormal.y * -0.36 + s.normal.y * -0.45,
        s.pos.z + s.binormal.z * -0.36 + s.normal.z * -0.45
      );
      localRot.makeRotationZ(0.76);
      m.copy(basis).multiply(localRot);
      m.setPosition(pos);
      strutLeftMesh.setMatrixAt(i, m);

      // Right angled strut (spine -> right rail)
      pos.set(
        s.pos.x + s.binormal.x * 0.36 + s.normal.x * -0.45,
        s.pos.y + s.binormal.y * 0.36 + s.normal.y * -0.45,
        s.pos.z + s.binormal.z * 0.36 + s.normal.z * -0.45
      );
      localRot.makeRotationZ(-0.76);
      m.copy(basis).multiply(localRot);
      m.setPosition(pos);
      strutRightMesh.setMatrixAt(i, m);
    }
    crossMesh.instanceMatrix.needsUpdate = true;
    strutLeftMesh.instanceMatrix.needsUpdate = true;
    strutRightMesh.instanceMatrix.needsUpdate = true;
    crossMesh.computeBoundingSphere();
    strutLeftMesh.computeBoundingSphere();
    strutRightMesh.computeBoundingSphere();
    group.add(crossMesh, strutLeftMesh, strutRightMesh);
  }

  // 3. Segment actuators (Lift chain trough, LIM boost fins, Magnetic brake fins)
  const liftGeo = buildSweptRibbonGeometry(samples, track.closed, 0, -0.14, 0.22, 0.16, (s) => s.segmentType === 'lift');
  if (liftGeo) {
    geometries.push(liftGeo);
    const liftMesh = new THREE.Mesh(liftGeo, liftMat);
    group.add(liftMesh);
  }

  const boostL = buildSweptRibbonGeometry(samples, track.closed, -0.36, -0.06, 0.065, 0.19, (s) => s.segmentType === 'boost');
  const boostR = buildSweptRibbonGeometry(samples, track.closed, 0.36, -0.06, 0.065, 0.19, (s) => s.segmentType === 'boost');
  if (boostL && boostR) {
    geometries.push(boostL, boostR);
    group.add(new THREE.Mesh(boostL, boostMat), new THREE.Mesh(boostR, boostMat));
  }

  const brakeL = buildSweptRibbonGeometry(samples, track.closed, -0.38, -0.08, 0.055, 0.16, (s) => s.segmentType === 'brake');
  const brakeR = buildSweptRibbonGeometry(samples, track.closed, 0.38, -0.08, 0.055, 0.16, (s) => s.segmentType === 'brake');
  if (brakeL && brakeR) {
    geometries.push(brakeL, brakeR);
    group.add(new THREE.Mesh(brakeL, brakeMat), new THREE.Mesh(brakeR, brakeMat));
  }

  // 4. Tapered Steel Support Columns & Grounded Concrete Footers
  const colGeo = new THREE.CylinderGeometry(0.42, 0.56, 1, 10);
  const collarGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.38, 10);
  const footerGeo = new THREE.CylinderGeometry(1.05, 1.35, 1.8, 8);
  geometries.push(colGeo, collarGeo, footerGeo);

  const supportSamples: TrackSample[] = [];
  let lastSupS = -20;
  for (const s of samples) {
    // Skip station interior & upside-down inverted loop tops
    if (s.segmentType === 'station') continue;
    if (s.normal.y < 0.25) continue;
    if (s.s - lastSupS >= 17.5) {
      supportSamples.push(s);
      lastSupS = s.s;
    }
  }

  if (supportSamples.length > 0) {
    const colMesh = new THREE.InstancedMesh(colGeo, supportMat, supportSamples.length);
    const collarMesh = new THREE.InstancedMesh(collarGeo, supportMat, supportSamples.length);
    const footerMesh = new THREE.InstancedMesh(footerGeo, footerMat, supportSamples.length);
    colMesh.castShadow = castShadows;
    colMesh.receiveShadow = true;
    footerMesh.receiveShadow = true;

    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();

    // Also add diagonal bracing struts on tall supports (> 20m)
    const bracePositions: Array<{ top: THREE.Vector3; bot: THREE.Vector3 }> = [];

    for (let i = 0; i < supportSamples.length; i++) {
      const s = supportSamples[i];
      const topX = s.pos.x + s.normal.x * SPINE_OFFSET_Y;
      const topY = s.pos.y + s.normal.y * SPINE_OFFSET_Y;
      const topZ = s.pos.z + s.normal.z * SPINE_OFFSET_Y;
      const groundY = Math.min(LAKE_LEVEL - 2.6, terrainHeightAt(topX, topZ));
      const terrainY = terrainHeightAt(topX, topZ);
      const baseY = terrainY < LAKE_LEVEL ? groundY : terrainY - 0.5;
      const colH = Math.max(0.5, topY - baseY);

      pos.set(topX, baseY + colH * 0.5, topZ);
      scl.set(1, colH, 1);
      m.compose(pos, quat, scl);
      colMesh.setMatrixAt(i, m);

      pos.set(topX, topY - 0.15, topZ);
      scl.set(1, 1, 1);
      m.compose(pos, quat, scl);
      collarMesh.setMatrixAt(i, m);

      const footerY = terrainY < LAKE_LEVEL ? LAKE_LEVEL + 0.15 : terrainY + 0.1;
      pos.set(topX, footerY, topZ);
      scl.set(1, 1, 1);
      m.compose(pos, quat, scl);
      footerMesh.setMatrixAt(i, m);

      // Add A-frame side leg on towering supports (> 20m)
      if (colH > 20) {
        const sideDir = i % 2 === 0 ? 1 : -1;
        const spread = Math.min(11, colH * 0.28);
        const legX = topX + s.binormal.x * sideDir * spread;
        const legZ = topZ + s.binormal.z * sideDir * spread;
        const legGround = terrainHeightAt(legX, legZ);
        const legBaseY = legGround < LAKE_LEVEL ? LAKE_LEVEL - 2.2 : legGround - 0.4;
        bracePositions.push({
          top: new THREE.Vector3(topX, topY - 1.2, topZ),
          bot: new THREE.Vector3(legX, legBaseY, legZ),
        });
      }
    }
    colMesh.instanceMatrix.needsUpdate = true;
    collarMesh.instanceMatrix.needsUpdate = true;
    footerMesh.instanceMatrix.needsUpdate = true;
    colMesh.computeBoundingSphere();
    collarMesh.computeBoundingSphere();
    footerMesh.computeBoundingSphere();
    group.add(colMesh, collarMesh, footerMesh);

    if (bracePositions.length > 0) {
      const braceGeo = new THREE.CylinderGeometry(0.28, 0.36, 1, 8);
      const braceFooterGeo = new THREE.CylinderGeometry(0.75, 1.0, 1.4, 8);
      geometries.push(braceGeo, braceFooterGeo);
      const braceMesh = new THREE.InstancedMesh(braceGeo, supportMat, bracePositions.length);
      const bfMesh = new THREE.InstancedMesh(braceFooterGeo, footerMat, bracePositions.length);
      const up = new THREE.Vector3(0, 1, 0);
      const dir = new THREE.Vector3();
      for (let i = 0; i < bracePositions.length; i++) {
        const bp = bracePositions[i];
        dir.subVectors(bp.top, bp.bot);
        const len = dir.length();
        dir.normalize();
        quat.setFromUnitVectors(up, dir);
        pos.lerpVectors(bp.bot, bp.top, 0.5);
        scl.set(1, len, 1);
        m.compose(pos, quat, scl);
        braceMesh.setMatrixAt(i, m);

        quat.identity();
        const tY = terrainHeightAt(bp.bot.x, bp.bot.z);
        pos.set(bp.bot.x, tY < LAKE_LEVEL ? LAKE_LEVEL + 0.1 : tY + 0.05, bp.bot.z);
        scl.set(1, 1, 1);
        m.compose(pos, quat, scl);
        bfMesh.setMatrixAt(i, m);
      }
      braceMesh.instanceMatrix.needsUpdate = true;
      bfMesh.instanceMatrix.needsUpdate = true;
      braceMesh.computeBoundingSphere();
      bfMesh.computeBoundingSphere();
      group.add(braceMesh, bfMesh);
    }
  }

  // 5. Collectible Golden Thrill Ring Gates
  const ringMeshes: TrackMeshBuild['ringMeshes'] = [];
  const outerTorusGeo = new THREE.TorusGeometry(3.6, 0.22, 12, 36);
  const innerTorusGeo = new THREE.TorusGeometry(3.05, 0.07, 8, 28);
  const pylonGeo = new THREE.BoxGeometry(0.32, 0.72, 0.32);
  geometries.push(outerTorusGeo, innerTorusGeo, pylonGeo);

  for (const r of rings) {
    const rGroup = new THREE.Group();
    rGroup.position.set(
      r.pos.x + r.normal.x * 1.45,
      r.pos.y + r.normal.y * 1.45,
      r.pos.z + r.normal.z * 1.45
    );
    const basis = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(-r.binormal.x, -r.binormal.y, -r.binormal.z),
      new THREE.Vector3(r.normal.x, r.normal.y, r.normal.z),
      new THREE.Vector3(r.tangent.x, r.tangent.y, r.tangent.z)
    );
    rGroup.quaternion.setFromRotationMatrix(basis);

    const outer = new THREE.Mesh(outerTorusGeo, ringGoldMat);
    const inner = new THREE.Mesh(innerTorusGeo, ringInnerMat);
    rGroup.add(outer, inner);

    // 4 architectural diamond pylons around the ring perimeter
    for (let k = 0; k < 4; k++) {
      const ang = (k / 4) * Math.PI * 2 + Math.PI / 4;
      const p = new THREE.Mesh(pylonGeo, ringGoldMat);
      p.position.set(Math.cos(ang) * 3.82, Math.sin(ang) * 3.82, 0);
      p.rotation.z = ang + Math.PI / 2;
      rGroup.add(p);
    }

    group.add(rGroup);
    ringMeshes.push({ id: r.id, group: rGroup, inner, collected: false });
  }

  return {
    group,
    ringMeshes,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

export interface TrainRig {
  cars: THREE.Group[];
  headlightGlows: THREE.Sprite[];
  headlightSpot: THREE.SpotLight;
  cockpitGroup: THREE.Group;
  frontPassengerMeshes: THREE.Object3D[];
  dispose: () => void;
}

/**
 * Builds a sleek, composite 5-car articulated hypercoaster train.
 * Every car is a multi-part THREE.Group (fiberglass shell, dark bogie chassis,
 * steel wheels gripping the rails, tinted canopy glass, seats, lap bars,
 * twin headlights, taillights, and stylized passengers).
 */
export function buildCoasterTrain(textures: ProceduralTextures, accentHex: string): TrainRig {
  const cars: THREE.Group[] = [];
  const headlightGlows: THREE.Sprite[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(accentHex),
    metalness: 0.72,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x1e252e,
    metalness: 0.85,
    roughness: 0.48,
    bumpMap: textures.steelBump,
    bumpScale: 0.015,
  });
  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xedf2f7,
    metalness: 0.96,
    roughness: 0.14,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.1,
    roughness: 0.06,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.72,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x22262c,
    roughness: 0.86,
    metalness: 0.04,
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.7,
    roughness: 0.38,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: 0xffd580,
    emissiveIntensity: 3.2,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xff3b30,
    emissive: 0xef4444,
    emissiveIntensity: 2.2,
  });
  const passengerSkinMat = new THREE.MeshStandardMaterial({
    color: 0xe6b89c,
    roughness: 0.72,
  });
  const jacketPalette = [0xf8fafc, 0x0ea5e9, 0x10b981, 0xf97316, 0x6366f1, 0xf43f5e];
  const jacketMats = jacketPalette.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.68, metalness: 0.05 })
  );

  materials.push(
    bodyMat,
    chassisMat,
    chromeMat,
    glassMat,
    seatMat,
    wheelMat,
    headlightMat,
    taillightMat,
    passengerSkinMat,
    ...jacketMats
  );

  // Shared sub-geometries
  const chassisGeo = new THREE.BoxGeometry(1.78, 0.28, 2.7);
  const hullGeo = new THREE.BoxGeometry(1.92, 0.72, 2.45);
  const noseGeo = new THREE.BoxGeometry(1.88, 0.62, 1.35);
  const noseTipGeo = new THREE.CylinderGeometry(0.42, 0.86, 0.92, 12);
  const trimGeo = new THREE.BoxGeometry(2.02, 0.12, 2.55);
  const wheelGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.12, 14);
  const seatBackGeo = new THREE.BoxGeometry(0.64, 0.82, 0.16);
  const seatBaseGeo = new THREE.BoxGeometry(0.64, 0.16, 0.54);
  const restraintGeo = new THREE.TorusGeometry(0.24, 0.055, 8, 16, Math.PI);
  const canopyGeo = new THREE.BoxGeometry(1.68, 0.42, 0.9);
  const lightGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12);
  const headGeo = new THREE.SphereGeometry(0.17, 10, 10);
  const torsoGeo = new THREE.BoxGeometry(0.36, 0.48, 0.24);
  const armGeo = new THREE.CylinderGeometry(0.055, 0.05, 0.42, 6);

  geometries.push(
    chassisGeo,
    hullGeo,
    noseGeo,
    noseTipGeo,
    trimGeo,
    wheelGeo,
    seatBackGeo,
    seatBaseGeo,
    restraintGeo,
    canopyGeo,
    lightGeo,
    headGeo,
    torsoGeo,
    armGeo
  );

  const carCount = 5;
  const frontPassengerMeshes: THREE.Object3D[] = [];
  const cockpitGroup = new THREE.Group();
  cockpitGroup.visible = false;

  const headlightSpot = new THREE.SpotLight(0xffe6b0, 4.5, 65, Math.PI / 5, 0.55, 1.2);
  headlightSpot.position.set(0, 0.95, 2.2);
  headlightSpot.target.position.set(0, 0.35, 24);

  for (let c = 0; c < carCount; c++) {
    const isLead = c === 0;
    const isTail = c === carCount - 1;
    const car = new THREE.Group();

    // Heavy steel bogie chassis sitting right above rails
    const chassis = new THREE.Mesh(chassisGeo, chassisMat);
    chassis.position.set(0, 0.24, 0);
    chassis.castShadow = true;
    car.add(chassis);

    // 4 wheel bogies gripping left & right chrome rails
    for (const wx of [-RAIL_GAUGE_HALF, RAIL_GAUGE_HALF]) {
      for (const wz of [-0.95, 0.95]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(wx, 0.14, wz);
        car.add(w);
        // Upstop lower wheel hugging bottom of rail
        const uw = new THREE.Mesh(wheelGeo, wheelMat);
        uw.scale.setScalar(0.72);
        uw.rotation.z = Math.PI / 2;
        uw.position.set(wx, -0.18, wz);
        car.add(uw);
      }
    }

    // Clearcoat metallic fiberglass side hull
    const hull = new THREE.Mesh(hullGeo, bodyMat);
    hull.position.set(0, 0.66, -0.08);
    hull.castShadow = true;
    car.add(hull);

    // Brushed chrome racing stripe wrap
    const trim = new THREE.Mesh(trimGeo, chromeMat);
    trim.position.set(0, 0.64, -0.08);
    car.add(trim);

    // Dual contoured bucket seats + passengers
    for (const sx of [-0.46, 0.46]) {
      const seatBack = new THREE.Mesh(seatBackGeo, seatMat);
      seatBack.position.set(sx, 1.15, -0.58);
      seatBack.rotation.x = -0.16;
      car.add(seatBack);

      const seatBase = new THREE.Mesh(seatBaseGeo, seatMat);
      seatBase.position.set(sx, 0.78, -0.32);
      car.add(seatBase);

      const lapBar = new THREE.Mesh(restraintGeo, chromeMat);
      lapBar.position.set(sx, 1.04, -0.12);
      lapBar.rotation.x = 0.55;
      car.add(lapBar);
      if (isLead) {
        frontPassengerMeshes.push(lapBar, seatBack);
      }

      // Stylized passenger sitting inside seat
      const pIdx = (c * 2 + (sx > 0 ? 1 : 0)) % jacketMats.length;
      const torso = new THREE.Mesh(torsoGeo, jacketMats[pIdx]);
      torso.position.set(sx, 1.1, -0.4);
      car.add(torso);
      const head = new THREE.Mesh(headGeo, passengerSkinMat);
      head.position.set(sx, 1.48, -0.4);
      car.add(head);
      if (isLead) {
        frontPassengerMeshes.push(torso, head);
      }

      // Raised cheering arms
      for (const side of [-1, 1]) {
        const arm = new THREE.Mesh(armGeo, jacketMats[pIdx]);
        arm.position.set(sx + side * 0.24, 1.38, -0.32);
        arm.rotation.z = side * -0.45;
        arm.rotation.x = 0.35;
        car.add(arm);
        if (isLead) {
          frontPassengerMeshes.push(arm);
        }
      }
    }

    // Lead car aerodynamic fairing + canopy glass + twin headlights
    if (isLead) {
      const nose = new THREE.Mesh(noseGeo, bodyMat);
      nose.position.set(0, 0.56, 1.38);
      nose.rotation.x = 0.16;
      nose.castShadow = true;
      car.add(nose);

      const tip = new THREE.Mesh(noseTipGeo, bodyMat);
      tip.rotation.x = Math.PI / 2;
      tip.scale.set(1.05, 1.0, 0.62);
      tip.position.set(0, 0.44, 2.25);
      car.add(tip);

      const canopy = new THREE.Mesh(canopyGeo, glassMat);
      canopy.position.set(0, 1.02, 0.85);
      canopy.rotation.x = -0.38;
      car.add(canopy);
      frontPassengerMeshes.push(canopy);

      // Twin warm headlights + additive sprites
      for (const hx of [-0.58, 0.58]) {
        const lamp = new THREE.Mesh(lightGeo, headlightMat);
        lamp.rotation.x = Math.PI / 2;
        lamp.position.set(hx, 0.58, 2.35);
        car.add(lamp);

        const spriteMat = new THREE.SpriteMaterial({
          map: textures.glowSprite,
          color: 0xffe49c,
          blending: THREE.AdditiveBlending,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        });
        materials.push(spriteMat);
        const sprite = new THREE.Sprite(spriteMat);
        sprite.scale.set(1.9, 1.9, 1);
        sprite.position.set(hx, 0.58, 2.52);
        car.add(sprite);
        headlightGlows.push(sprite);
      }

      car.add(headlightSpot, headlightSpot.target);

      // Dedicated seated first-person wagon cockpit frame (shown only in Wagon Seat POV)
      // Eye sits at local (0, 1.50, -0.24) looking forward along +Z with symmetric left/right framing.
      const hoodShellGeo = new THREE.BoxGeometry(1.74, 0.22, 0.86);
      const dashPadGeo = new THREE.BoxGeometry(1.66, 0.11, 0.42);
      const dashLipGeo = new THREE.BoxGeometry(1.6, 0.04, 0.08);
      const sideBolsterGeo = new THREE.BoxGeometry(0.14, 0.42, 1.48);
      const sideCapGeo = new THREE.BoxGeometry(0.16, 0.085, 1.38);
      const grabBarGeo = new THREE.CylinderGeometry(0.036, 0.036, 1.08, 14);
      const grabGripGeo = new THREE.CylinderGeometry(0.046, 0.046, 0.28, 12);
      const gripCollarGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.025, 12);
      const grabElbowGeo = new THREE.SphereGeometry(0.038, 10, 10);
      const grabStrutGeo = new THREE.CylinderGeometry(0.028, 0.032, 0.34, 10);
      const windshieldLipGeo = new THREE.BoxGeometry(1.56, 0.13, 0.025);
      const windshieldRimGeo = new THREE.BoxGeometry(1.6, 0.036, 0.048);
      const pillarGeo = new THREE.CylinderGeometry(0.02, 0.022, 0.14, 10);
      const padMat = new THREE.MeshStandardMaterial({
        color: 0x161b22,
        roughness: 0.78,
        metalness: 0.12,
      });
      const gripMat = new THREE.MeshStandardMaterial({
        color: 0x262d38,
        roughness: 0.94,
        metalness: 0.04,
      });
      const visorGlassMat = new THREE.MeshPhysicalMaterial({
        color: 0xdbeafe,
        roughness: 0.08,
        metalness: 0.05,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      });
      geometries.push(
        hoodShellGeo,
        dashPadGeo,
        dashLipGeo,
        sideBolsterGeo,
        sideCapGeo,
        grabBarGeo,
        grabGripGeo,
        gripCollarGeo,
        grabElbowGeo,
        grabStrutGeo,
        windshieldLipGeo,
        windshieldRimGeo,
        pillarGeo
      );
      materials.push(padMat, gripMat, visorGlassMat);

      // Painted fiberglass inner hood cowling curving forward toward the nose cone
      const hoodShell = new THREE.Mesh(hoodShellGeo, bodyMat);
      hoodShell.position.set(0, 0.93, 0.96);
      hoodShell.rotation.x = 0.15;
      cockpitGroup.add(hoodShell);

      // Padded matte-charcoal leather dash cowling beneath the sightline
      const dashPad = new THREE.Mesh(dashPadGeo, padMat);
      dashPad.position.set(0, 1.0, 0.74);
      dashPad.rotation.x = 0.12;
      cockpitGroup.add(dashPad);

      // Brushed-chrome nose rim strip right along the front dash crease
      const dashLip = new THREE.Mesh(dashLipGeo, chromeMat);
      dashLip.position.set(0, 1.045, 0.95);
      cockpitGroup.add(dashLip);

      // Low clear-tinted aerodynamic wind deflector lip catching sky/storm glare
      const visor = new THREE.Mesh(windshieldLipGeo, visorGlassMat);
      visor.position.set(0, 1.11, 0.96);
      visor.rotation.x = -0.34;
      cockpitGroup.add(visor);

      const visorRim = new THREE.Mesh(windshieldRimGeo, chromeMat);
      visorRim.position.set(0, 1.168, 0.938);
      cockpitGroup.add(visorRim);

      // Contoured painted side walls, padded armrests & low corner A-pillars
      for (const side of [-1, 1]) {
        const wall = new THREE.Mesh(sideBolsterGeo, bodyMat);
        wall.position.set(side * 0.78, 1.02, 0.42);
        cockpitGroup.add(wall);

        const cap = new THREE.Mesh(sideCapGeo, padMat);
        cap.position.set(side * 0.78, 1.23, 0.36);
        cockpitGroup.add(cap);

        // Flush chrome corner brackets locking the wind deflector rim to the front cowling
        const pillar = new THREE.Mesh(pillarGeo, chromeMat);
        pillar.position.set(side * 0.78, 1.11, 0.95);
        pillar.rotation.x = -0.34;
        pillar.rotation.z = 0;
        cockpitGroup.add(pillar);

        // Clean grab-bar side elbows + mounting struts anchored down into the dash
        const elbow = new THREE.Mesh(grabElbowGeo, chromeMat);
        elbow.position.set(side * 0.54, 1.15, 0.56);
        cockpitGroup.add(elbow);

        const strut = new THREE.Mesh(grabStrutGeo, chromeMat);
        strut.position.set(side * 0.54, 1.0, 0.62);
        strut.rotation.x = -0.34;
        cockpitGroup.add(strut);
      }

      // Classic open-air rollercoaster grab bar with dual textured rubber hand grips
      const grabBar = new THREE.Mesh(grabBarGeo, chromeMat);
      grabBar.rotation.z = Math.PI / 2;
      grabBar.position.set(0, 1.15, 0.56);
      cockpitGroup.add(grabBar);

      for (const gx of [-0.31, 0.31]) {
        const grip = new THREE.Mesh(grabGripGeo, gripMat);
        grip.rotation.z = Math.PI / 2;
        grip.position.set(gx, 1.15, 0.56);
        cockpitGroup.add(grip);

        for (const offset of [-0.145, 0.145]) {
          const collar = new THREE.Mesh(gripCollarGeo, chromeMat);
          collar.rotation.z = Math.PI / 2;
          collar.position.set(gx + offset, 1.15, 0.56);
          cockpitGroup.add(collar);
        }
      }

      car.add(cockpitGroup);
    }

    // Rear tail light bar on tail car
    if (isTail) {
      const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.12, 0.08), taillightMat);
      geometries.push(tailBar.geometry);
      tailBar.position.set(0, 0.78, -1.34);
      car.add(tailBar);
    }

    cars.push(car);
  }

  return {
    cars,
    headlightGlows,
    headlightSpot,
    cockpitGroup,
    frontPassengerMeshes,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

export interface GhostTrainRig {
  cars: THREE.Group[];
  setColor: (hex: number) => void;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

/**
 * Builds a translucent holographic 5-car ghost coaster train (cyan for Track Pace, gold for Personal Best).
 */
export function buildGhostTrain(initialHex = 0x38bdf8): GhostTrainRig {
  const cars: THREE.Group[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const bodyMat = new THREE.MeshBasicMaterial({
    color: initialHex,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const wireMat = new THREE.MeshBasicMaterial({
    color: initialHex,
    wireframe: true,
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  materials.push(bodyMat, wireMat);

  const hullGeo = new THREE.BoxGeometry(1.88, 0.72, 2.45);
  const canopyGeo = new THREE.BoxGeometry(1.62, 0.42, 1.3);
  const noseGeo = new THREE.BoxGeometry(1.8, 0.56, 1.3);
  const noseTipGeo = new THREE.CylinderGeometry(0.38, 0.8, 0.88, 10);
  geometries.push(hullGeo, canopyGeo, noseGeo, noseTipGeo);

  const carCount = 5;
  for (let c = 0; c < carCount; c++) {
    const car = new THREE.Group();
    const hull = new THREE.Mesh(hullGeo, bodyMat);
    hull.position.set(0, 0.68, -0.08);
    const hullWire = new THREE.Mesh(hullGeo, wireMat);
    hullWire.position.copy(hull.position);
    car.add(hull, hullWire);

    const canopy = new THREE.Mesh(canopyGeo, bodyMat);
    canopy.position.set(0, 1.18, -0.22);
    car.add(canopy);

    if (c === 0) {
      const nose = new THREE.Mesh(noseGeo, bodyMat);
      nose.position.set(0, 0.56, 1.38);
      nose.rotation.x = 0.16;
      const tip = new THREE.Mesh(noseTipGeo, bodyMat);
      tip.rotation.x = Math.PI / 2;
      tip.scale.set(1.05, 1.0, 0.62);
      tip.position.set(0, 0.44, 2.25);
      car.add(nose, tip);
    }

    car.visible = false;
    cars.push(car);
  }

  return {
    cars,
    setColor: (hex: number) => {
      bodyMat.color.setHex(hex);
      wireMat.color.setHex(hex);
    },
    setVisible: (visible: boolean) => {
      cars.forEach((c) => {
        c.visible = visible;
      });
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

/**
 * Builds the grand alpine timber-and-steel boarding Station House pavilion
 * positioned symmetrically around the track start (-12..8, y=7.5, z=0).
 */
export interface StationHouseBuild {
  group: THREE.Group;
  roofMat: THREE.MeshStandardMaterial;
  snowCap: THREE.Group;
}

export function buildStationHouse(
  textures: ProceduralTextures,
  castShadows: boolean
): StationHouseBuild {
  const station = new THREE.Group();
  const snowCap = new THREE.Group();
  snowCap.visible = false;

  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.concreteColor,
    bumpMap: textures.concreteBump,
    bumpScale: 0.04,
    roughness: 0.9,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.deckColor,
    roughness: 0.82,
    metalness: 0.06,
  });
  const timberMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.timberColor,
    bumpMap: textures.timberBump,
    bumpScale: 0.035,
    roughness: 0.78,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x26323f,
    roughness: 0.54,
    metalness: 0.45,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.4,
    metalness: 0.75,
  });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.4,
  });

  // Grounded concrete foundation piers extending down to terrain (y=2.2), recessed below rails (y=6.25)
  const base = new THREE.Mesh(new THREE.BoxGeometry(27, 4.15, 12.6), plinthMat);
  base.position.set(-2, 4.05, 0);
  base.receiveShadow = true;
  base.castShadow = castShadows;
  station.add(base);

  // Dark recessed track pit deck under rails so steel spine & ties read crisply
  const pitDeck = new THREE.Mesh(new THREE.BoxGeometry(27.2, 0.2, 4.2), steelMat);
  pitDeck.position.set(-2, 6.22, 0);
  pitDeck.receiveShadow = true;
  station.add(pitDeck);

  // Side boarding platforms flanking the coaster track cleanly (leaving center trough open)
  for (const side of [-1, 1]) {
    const plat = new THREE.Mesh(new THREE.BoxGeometry(27.6, 1.35, 4.2), deckMat);
    plat.position.set(-2, 6.8, side * 3.8);
    plat.receiveShadow = true;
    plat.castShadow = castShadows;
    station.add(plat);

    // Safety railings along platform edge with vertical posts
    const rail = new THREE.Mesh(new THREE.BoxGeometry(26.8, 0.09, 0.09), steelMat);
    rail.position.set(-2, 8.35, side * 1.9);
    station.add(rail);
    for (let rx = -14; rx <= 10; rx += 6) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, 0.1), steelMat);
      post.position.set(rx, 7.9, side * 1.9);
      station.add(post);
    }
  }

  // Timber structural columns supporting the grand pitched canopy
  for (const px of [-13.5, -5.8, 1.8, 9.5]) {
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, 5.8, 0.55), timberMat);
      col.position.set(px, 10.2, side * 5.2);
      col.castShadow = castShadows;
      station.add(col);

      // Warm station lantern globe
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), lanternMat);
      lantern.position.set(px, 11.4, side * 4.55);
      station.add(lantern);
    }
  }

  // Pitched gabled roof planes + winter snowcap overlay
  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xeef5fc,
    roughness: 0.9,
    metalness: 0.02,
  });
  for (const side of [-1, 1]) {
    const roofSlope = new THREE.Mesh(new THREE.BoxGeometry(29.8, 0.36, 7.4), roofMat);
    roofSlope.position.set(-2, 13.7, side * 3.05);
    roofSlope.rotation.x = side * 0.34;
    roofSlope.castShadow = castShadows;
    roofSlope.receiveShadow = true;
    station.add(roofSlope);

    const snowSlope = new THREE.Mesh(new THREE.BoxGeometry(30.1, 0.24, 7.55), snowMat);
    snowSlope.position.set(-2, 13.98, side * 3.05);
    snowSlope.rotation.x = side * 0.34;
    snowSlope.receiveShadow = true;
    snowCap.add(snowSlope);
  }
  station.add(snowCap);
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(30.2, 0.48, 0.55), timberMat);
  ridge.position.set(-2, 14.95, 0);
  station.add(ridge);

  // Iconic steel exit arch gantry with solid vertical legs planted flush into the platforms
  const archGeo = new THREE.TorusGeometry(3.8, 0.24, 10, 24, Math.PI);
  const arch = new THREE.Mesh(archGeo, steelMat);
  arch.position.set(11.6, 9.5, 0);
  arch.rotation.y = Math.PI / 2;
  station.add(arch);
  for (const side of [-1, 1]) {
    const archLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 2.35, 10), steelMat);
    archLeg.position.set(11.6, 8.38, side * 3.8);
    station.add(archLeg);
  }

  return { group: station, roofMat, snowCap };
}

/**
 * Builds the scenic rotating Ferris Wheel landmark on the far lakeshore.
 */
export function buildFerrisWheel(
  x: number,
  z: number,
  castShadows: boolean
): { group: THREE.Group; wheel: THREE.Group } {
  const groundY = Math.max(LAKE_LEVEL + 0.5, terrainHeightAt(x, z));
  const group = new THREE.Group();
  group.position.set(x, groundY, z);

  const legMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.45, roughness: 0.45 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.65, roughness: 0.3 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: 0xfbbf24,
    emissiveIntensity: 1.9,
  });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(16, 1.4, 10), baseMat);
  base.position.y = 0.2;
  group.add(base);

  const hubY = 23.5;
  for (const sz of [-2.4, 2.4]) {
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, 26, 8), legMat);
      leg.position.set(sx * 5.2, hubY * 0.48, sz);
      leg.rotation.z = sx * 0.22;
      leg.castShadow = castShadows;
      group.add(leg);
    }
  }

  const wheel = new THREE.Group();
  wheel.position.set(0, hubY, 0);
  const r = 18.5;

  for (const sz of [-1.4, 1.4]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.42, 10, 48), rimMat);
    rim.position.z = sz;
    wheel.add(rim);
  }
  const innerRim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.62, 0.22, 8, 36), legMat);
  wheel.add(innerRim);

  const cabinColors = [0xef4444, 0xf59e0b, 0x0ea5e9, 0x10b981, 0xf43f5e, 0xeab308];
  const gondolaCount = 14;
  for (let i = 0; i < gondolaCount; i++) {
    const ang = (i / gondolaCount) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, r * 2, 6), legMat);
    spoke.rotation.z = ang;
    wheel.add(spoke);

    const gx = Math.cos(ang) * r;
    const gy = Math.sin(ang) * r;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 6, 6), bulbMat);
    bulb.position.set(gx, gy, 1.75);
    wheel.add(bulb);

    const gondola = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 0.92, 1.9, 8),
      new THREE.MeshStandardMaterial({
        color: cabinColors[i % cabinColors.length],
        roughness: 0.42,
        metalness: 0.25,
      })
    );
    gondola.position.set(gx, gy, 0);
    wheel.add(gondola);
  }

  group.add(wheel);
  return { group, wheel };
}

/**
 * Generates instanced multi-tier alpine pine forests & mossy boulders
 * across the valley perimeter while keeping the station & lake clear.
 */
export interface AlpineSceneryBuild {
  group: THREE.Group;
  applySeason: (season: SeasonMode) => void;
}

export function buildAlpineScenery(
  trackSamples: TrackSample[],
  castShadows: boolean,
  initialSeason: SeasonMode = 'summer'
): AlpineSceneryBuild {
  const group = new THREE.Group();

  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Spatial clearance check against station and track spline
  const isClearOfTrack = (x: number, z: number, minD: number): boolean => {
    if (x > -24 && x < 24 && z > -18 && z < 18) return false; // Station plaza
    if (Math.hypot(x - 76, z - 44) < 18) return false; // Ferris wheel pad
    for (let i = 0; i < trackSamples.length; i += 3) {
      const s = trackSamples[i];
      if (Math.hypot(s.pos.x - x, s.pos.z - z) < minD) return false;
    }
    return true;
  };

  const treeTransforms: Array<{ x: number; y: number; z: number; scale: number; rot: number; tint: number }> = [];
  for (let i = 0; i < 620 && treeTransforms.length < 240; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 28 + rand() * 145;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const y = terrainHeightAt(x, z);
    if (y < LAKE_LEVEL + 0.8 || y > 36) continue;
    if (!isClearOfTrack(x, z, 9.5)) continue;
    treeTransforms.push({
      x,
      y,
      z,
      scale: 0.78 + rand() * 0.65,
      rot: rand() * Math.PI * 2,
      tint: rand(),
    });
  }

  const treeTierMeshes: THREE.InstancedMesh[] = [];
  const treeTints = treeTransforms.map((t) => t.tint);

  if (treeTransforms.length > 0) {
    const count = treeTransforms.length;
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.45, 3.6, 6);
    const cone1Geo = new THREE.ConeGeometry(3.2, 5.2, 7);
    const cone2Geo = new THREE.ConeGeometry(2.45, 4.6, 7);
    const cone3Geo = new THREE.ConeGeometry(1.65, 3.8, 7);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3324, roughness: 0.92 });
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.02 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const c1 = new THREE.InstancedMesh(cone1Geo, foliageMat, count);
    const c2 = new THREE.InstancedMesh(cone2Geo, foliageMat, count);
    const c3 = new THREE.InstancedMesh(cone3Geo, foliageMat, count);
    trunks.castShadow = castShadows;
    c1.castShadow = castShadows;
    c2.castShadow = castShadows;
    treeTierMeshes.push(c1, c2, c3);

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const yUp = new THREE.Vector3(0, 1, 0);

    for (let i = 0; i < count; i++) {
      const t = treeTransforms[i];
      q.setFromAxisAngle(yUp, t.rot);
      s.setScalar(t.scale);

      p.set(t.x, t.y + 1.5 * t.scale, t.z);
      m.compose(p, q, s);
      trunks.setMatrixAt(i, m);

      p.set(t.x, t.y + 4.4 * t.scale, t.z);
      m.compose(p, q, s);
      c1.setMatrixAt(i, m);

      p.set(t.x, t.y + 7.1 * t.scale, t.z);
      m.compose(p, q, s);
      c2.setMatrixAt(i, m);

      p.set(t.x, t.y + 9.4 * t.scale, t.z);
      m.compose(p, q, s);
      c3.setMatrixAt(i, m);
    }

    [trunks, c1, c2, c3].forEach((im) => {
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      group.add(im);
    });
  }

  // Grounded alpine boulders near shoreline & ridges
  const rockGeo = new THREE.DodecahedronGeometry(1.6, 1);
  const rPos = rockGeo.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const vx = rPos.getX(i);
    const vy = rPos.getY(i);
    const vz = rPos.getZ(i);
    const n = 0.85 + Math.sin(vx * 2.1 + vz * 1.7) * 0.15;
    rPos.setXYZ(i, vx * n, vy * n * 0.72, vz * n);
  }
  rockGeo.computeVertexNormals();
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0.02 });

  const rockCount = 72;
  const rockTints: number[] = [];
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const e = new THREE.Euler();

  for (let i = 0; i < rockCount; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 24 + rand() * 125;
    const rx = Math.cos(ang) * rad;
    const rz = Math.sin(ang) * rad;
    const ry = terrainHeightAt(rx, rz);
    const sc = 0.65 + rand() * 2.2;
    e.set(rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4);
    q.setFromEuler(e);
    p.set(rx, ry + sc * 0.15, rz);
    s.set(sc * (0.85 + rand() * 0.4), sc * (0.65 + rand() * 0.4), sc);
    m.compose(p, q, s);
    rocks.setMatrixAt(i, m);
    rockTints.push(rand());
  }
  rocks.instanceMatrix.needsUpdate = true;
  rocks.computeBoundingSphere();
  group.add(rocks);

  const colorScratch = new THREE.Color();
  const applySeason = (season: SeasonMode) => {
    for (let tier = 0; tier < treeTierMeshes.length; tier++) {
      const im = treeTierMeshes[tier];
      for (let i = 0; i < treeTints.length; i++) {
        const rgb = getTreeTierRgb(treeTints[i], tier as 0 | 1 | 2, season);
        colorScratch.setRGB(rgb.r, rgb.g, rgb.b);
        im.setColorAt(i, colorScratch);
      }
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    for (let i = 0; i < rockTints.length; i++) {
      const rgb = getRockRgb(rockTints[i], season);
      colorScratch.setRGB(rgb.r, rgb.g, rgb.b);
      rocks.setColorAt(i, colorScratch);
    }
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  };

  applySeason(initialSeason);
  return { group, applySeason };
}
