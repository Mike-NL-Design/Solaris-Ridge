import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeTrack,
  appendBuilderPiece,
  createInitialSimState,
  getPresetTracks,
  sampleAtDistance,
  sampleTrack,
  stepCoasterPhysics,
} from './trackMath';
import { LAKE_LEVEL, terrainHeightAt } from './terrain';

test('all 4 preset tracks are closed, smooth, and stay safely above terrain and lake', () => {
  const presets = getPresetTracks();
  assert.equal(presets.length, 4);

  for (const track of presets) {
    assert.equal(track.closed, true, `${track.name} should be closed`);
    const { samples, totalLength, rings } = sampleTrack(track, 12);
    assert.ok(totalLength > 260, `${track.name} length (${totalLength}) too short`);
    assert.ok(rings.length >= 3, `${track.name} should have thrill rings`);

    // Check monotonic arc length
    for (let i = 1; i < samples.length; i++) {
      assert.ok(samples[i].s > samples[i - 1].s, `${track.name} arc length not monotonic at ${i}`);
      // Orthonormal frame check
      const t = samples[i].tangent;
      const n = samples[i].normal;
      const b = samples[i].binormal;
      const dotTN = Math.abs(t.x * n.x + t.y * n.y + t.z * n.z);
      const dotTB = Math.abs(t.x * b.x + t.y * b.y + t.z * b.z);
      const dotNB = Math.abs(n.x * b.x + n.y * b.y + n.z * b.z);
      assert.ok(dotTN < 0.01 && dotTB < 0.01 && dotNB < 0.01, `${track.name} frame not orthogonal`);
    }

    // Check terrain / lake clearance
    let minClearance = Infinity;
    for (const s of samples) {
      const floor = Math.max(LAKE_LEVEL, terrainHeightAt(s.pos.x, s.pos.z));
      minClearance = Math.min(minClearance, s.pos.y - floor);
    }
    assert.ok(
      minClearance >= 2.0,
      `${track.name} clearance too low: ${minClearance.toFixed(2)}m`
    );

    const analysis = analyzeTrack(track);
    assert.ok(
      analysis.estimatedTopSpeedKmh >= 100,
      `${track.name} too slow: ${analysis.estimatedTopSpeedKmh} km/h`
    );
    assert.ok(analysis.excitement >= 6.0, `${track.name} excitement too low: ${analysis.excitement}`);
  }
});

test('Crimson Loop has twin vertical inversions and Alpine Tempest has a corkscrew inversion', () => {
  const presets = getPresetTracks();
  const crimson = presets.find((t) => t.id === 'crimson-loop');
  assert.ok(crimson);
  const crimsonAnalysis = analyzeTrack(crimson);
  assert.ok(
    crimsonAnalysis.inversionCount >= 2,
    `Expected >= 2 inversions on Crimson Loop, got ${crimsonAnalysis.inversionCount}`
  );

  const alpine = presets.find((t) => t.id === 'alpine-tempest');
  assert.ok(alpine);
  const alpineAnalysis = analyzeTrack(alpine);
  assert.ok(
    alpineAnalysis.inversionCount >= 1,
    `Expected >= 1 corkscrew inversion on Alpine Tempest, got ${alpineAnalysis.inversionCount}`
  );
});

test('physics accelerates downhill, slows under braking, and wraps closed loop', () => {
  const solaris = getPresetTracks()[0];
  const { samples, totalLength } = sampleTrack(solaris, 12);

  // Boost drains charge and increases velocity over coasting
  const coast = createInitialSimState();
  const boost = createInitialSimState();
  coast.distanceM = 120;
  boost.distanceM = 120;
  coast.velocityMs = 15;
  boost.velocityMs = 15;
  for (let i = 0; i < 20; i++) {
    stepCoasterPhysics(coast, samples, totalLength, true, 0.03, {
      boostHeld: false,
      brakeHeld: false,
      lean: 0,
    });
    stepCoasterPhysics(boost, samples, totalLength, true, 0.03, {
      boostHeld: true,
      brakeHeld: false,
      lean: 0,
    });
  }
  assert.ok(boost.velocityMs > coast.velocityMs + 4, 'Boost should significantly increase speed');
  assert.ok(boost.boostCharge < coast.boostCharge, 'Boost should consume charge');

  // Braking slows down
  const brake = createInitialSimState();
  brake.distanceM = 180;
  brake.velocityMs = 28;
  stepCoasterPhysics(brake, samples, totalLength, true, 0.05, {
    boostHeld: false,
    brakeHeld: true,
    lean: 0,
  });
  assert.ok(brake.velocityMs < 28, 'Braking should reduce speed on flat/gentle grade');

  // Wrapping check
  const wrapSim = createInitialSimState();
  wrapSim.distanceM = totalLength - 0.5;
  wrapSim.velocityMs = 20;
  const res = stepCoasterPhysics(wrapSim, samples, totalLength, true, 0.05, {
    boostHeld: false,
    brakeHeld: false,
    lean: 0,
  });
  assert.equal(res.wrapped, true);
  assert.equal(wrapSim.lapCompleted, true);
});

test('sampleAtDistance interpolates smoothly near the closed seam', () => {
  const solaris = getPresetTracks()[0];
  const { samples, totalLength } = sampleTrack(solaris, 10);
  const sNearEnd = sampleAtDistance(samples, totalLength, true, totalLength - 0.05);
  const sStart = sampleAtDistance(samples, totalLength, true, 0.05);
  const dist = Math.hypot(
    sNearEnd.pos.x - sStart.pos.x,
    sNearEnd.pos.y - sStart.pos.y,
    sNearEnd.pos.z - sStart.pos.z
  );
  assert.ok(dist < 0.8, `Seam gap too large: ${dist}`);
});

test('appendBuilderPiece adds sculpted nodes safely for all builder piece types', () => {
  const baseNodes = [
    { id: 'n0', x: -10, y: 8, z: 0, bankDeg: 0, segmentType: 'station' as const },
    { id: 'n1', x: 10, y: 8, z: 0, bankDeg: 0, segmentType: 'normal' as const },
  ];
  const pieces = [
    'straight',
    'climb',
    'drop',
    'hill',
    'turn_left',
    'turn_right',
    'banked_turn_left',
    'banked_turn_right',
    'boost',
    'loop',
    'double_loop',
    'corkscrew',
    'helix_up',
    'brake',
  ] as const;

  for (const p of pieces) {
    const out = appendBuilderPiece(baseNodes, p);
    assert.ok(out.length > baseNodes.length, `Piece ${p} should append nodes`);
    for (const node of out) {
      assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y) && Number.isFinite(node.z));
    }
  }

  // Verify double_loop produces >= 2 true inversions and corkscrew produces >= 1
  const dlTrack = {
    id: 'test-dl',
    name: 'Test Double Loop',
    subtitle: '',
    accentColor: '#fff',
    railColor: '#f00',
    supportColor: '#333',
    closed: false,
    isCustom: true,
    nodes: appendBuilderPiece(baseNodes, 'double_loop'),
  };
  assert.ok(analyzeTrack(dlTrack).inversionCount >= 2, 'double_loop must yield >= 2 inversions');

  const csTrack = {
    id: 'test-cs',
    name: 'Test Corkscrew',
    subtitle: '',
    accentColor: '#fff',
    railColor: '#0af',
    supportColor: '#333',
    closed: false,
    isCustom: true,
    nodes: appendBuilderPiece(baseNodes, 'corkscrew'),
  };
  assert.ok(analyzeTrack(csTrack).inversionCount >= 1, 'corkscrew must yield >= 1 inversion');
});

test('rainstorm and snowstorm alter speed, braking, and lateral wind gust forces', () => {
  const solaris = getPresetTracks()[0];
  const { samples, totalLength } = sampleTrack(solaris, 12);

  // Rain reduces rolling friction compared to snowstorm
  const rain = createInitialSimState();
  const snow = createInitialSimState();
  rain.distanceM = 180;
  snow.distanceM = 180;
  rain.velocityMs = 30;
  snow.velocityMs = 30;
  for (let i = 0; i < 15; i++) {
    stepCoasterPhysics(rain, samples, totalLength, true, 0.04, {
      boostHeld: false,
      brakeHeld: false,
      lean: 0,
      weather: 'rainstorm',
      windGust: 0.8,
    });
    stepCoasterPhysics(snow, samples, totalLength, true, 0.04, {
      boostHeld: false,
      brakeHeld: false,
      lean: 0,
      weather: 'snowstorm',
      windGust: 0.8,
    });
  }
  assert.ok(rain.velocityMs > snow.velocityMs, 'Wet rails should roll faster than heavy snow');

  // Braking is stronger on dry clear rails than on wet rails
  const dryBrake = createInitialSimState();
  const wetBrake = createInitialSimState();
  dryBrake.distanceM = 180;
  wetBrake.distanceM = 180;
  dryBrake.velocityMs = 30;
  wetBrake.velocityMs = 30;
  stepCoasterPhysics(dryBrake, samples, totalLength, true, 0.05, {
    boostHeld: false,
    brakeHeld: true,
    lean: 0,
    weather: 'clear',
  });
  stepCoasterPhysics(wetBrake, samples, totalLength, true, 0.05, {
    boostHeld: false,
    brakeHeld: true,
    lean: 0,
    weather: 'rainstorm',
  });
  assert.ok(dryBrake.velocityMs < wetBrake.velocityMs, 'Dry rails should brake harder than rainstorm');

  // Crosswind gust shifts felt lateral G
  const calmLat = createInitialSimState();
  const gustLat = createInitialSimState();
  calmLat.distanceM = 200;
  gustLat.distanceM = 200;
  calmLat.velocityMs = 24;
  gustLat.velocityMs = 24;
  stepCoasterPhysics(calmLat, samples, totalLength, true, 0.03, {
    boostHeld: false,
    brakeHeld: false,
    lean: 0,
    weather: 'snowstorm',
    windGust: 0,
  });
  stepCoasterPhysics(gustLat, samples, totalLength, true, 0.03, {
    boostHeld: false,
    brakeHeld: false,
    lean: 0,
    weather: 'snowstorm',
    windGust: 1.0,
  });
  assert.ok(gustLat.lateralG > calmLat.lateralG, 'Crosswind gust should increase lateral G');
});
