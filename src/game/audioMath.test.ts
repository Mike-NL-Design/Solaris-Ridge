import test from 'node:test';
import assert from 'node:assert/strict';
import { computeRailSqueakParams, computeWindHowlParams } from './audioMath.ts';

test('wind howling ramps strongly with real-time vehicle speed and storm gusts', () => {
  const slow = computeWindHowlParams(4, 0, 'clear', 1.0);
  const fast = computeWindHowlParams(42, 0, 'clear', 1.0);
  const stormFast = computeWindHowlParams(42, 0.9, 'snowstorm', 1.0);

  assert.equal(slow.howlGainA, 0);
  assert.ok(fast.howlGainA > 0.1);
  assert.ok(fast.howlFreqA > slow.howlFreqA + 300);
  assert.ok(fast.howlGainB > slow.howlGainB);
  assert.ok(stormFast.howlGainA > fast.howlGainA);
  assert.ok(stormFast.rushGain > fast.rushGain);
});

test('steel rail squeak activates under lateral curve G-forces, heavy pull-ups, and braking', () => {
  const parked = computeRailSqueakParams(0.5, 0, 1.0, 'station', false, 'clear', 2.0);
  const straightCruise = computeRailSqueakParams(28, 0.1, 1.0, 'normal', false, 'clear', 2.0);
  const airborne = computeRailSqueakParams(34, 1.4, -0.2, 'normal', false, 'clear', 2.0);
  const carvingTurn = computeRailSqueakParams(34, 1.8, 1.4, 'normal', false, 'clear', 2.0);
  const brakingHard = computeRailSqueakParams(22, 0.1, 1.0, 'brake', true, 'clear', 2.0);

  assert.equal(parked.active, false);
  assert.equal(straightCruise.active, false);
  assert.equal(airborne.active, false);
  assert.equal(carvingTurn.active, true);
  assert.ok(carvingTurn.toneGain > 0.005);
  assert.ok(carvingTurn.noiseGain > 0.005);
  assert.equal(brakingHard.active, true);
  assert.ok(brakingHard.freq1 < carvingTurn.freq1, 'Brake squeak sits lower than high-speed flange squeal');
});

test('weather modifies steel rail squeak hiss and icy pitch shimmer safely within bounds', () => {
  const clear = computeRailSqueakParams(30, 1.6, 1.2, 'normal', false, 'clear', 1.2);
  const rain = computeRailSqueakParams(30, 1.6, 1.2, 'normal', false, 'rainstorm', 1.2);
  const snow = computeRailSqueakParams(30, 1.6, 1.2, 'normal', false, 'snowstorm', 1.2);

  assert.ok(rain.noiseGain > clear.noiseGain, 'Wet rails raise friction hiss');
  assert.ok(snow.freq1 > clear.freq1, 'Icy rails brighten squeak pitch');
  assert.ok(rain.toneGain <= 0.06 && snow.toneGain <= 0.06, 'Tone stays tastefully capped');
});
