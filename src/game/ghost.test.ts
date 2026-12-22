import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeGhostDeltaM,
  generatePaceGhostRun,
  getPhotoFilterCss,
  getSavedGhostForTrack,
  sampleGhostAtTime,
  saveBestGhostRun,
} from './ghost.ts';
import { getPresetTracks, sampleTrack } from './trackMath.ts';
import type { GhostRun } from './types.ts';

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

test('sampleGhostAtTime interpolates smoothly including closed-loop seam wrap', () => {
  const ghost: GhostRun = {
    trackId: 'test',
    kind: 'pb',
    score: 9000,
    topSpeedKmh: 150,
    elapsedSeconds: 10,
    grade: 'S',
    recordedAtIso: '2026-12-22',
    frames: [
      { t: 0, d: 10, v: 20 },
      { t: 2, d: 50, v: 30 },
      { t: 4, d: 90, v: 40 },
    ],
  };

  const mid = sampleGhostAtTime(ghost, 1.0, 200, true);
  assert.equal(mid.active, true);
  assert.equal(mid.finished, false);
  assert.equal(Math.round(mid.distanceM), 30);
  assert.equal(Math.round(mid.velocityMs), 25);

  const after = sampleGhostAtTime(ghost, 5.0, 200, true);
  assert.equal(after.finished, true);
  assert.equal(after.active, false);

  assert.equal(Math.round(computeGhostDeltaM(10, 195, 200, true)), 15);
  assert.equal(Math.round(computeGhostDeltaM(195, 10, 200, true)), -15);
});

test('generatePaceGhostRun builds a physics-accurate lap ghost for Solaris Hyper', () => {
  const track = getPresetTracks()[0];
  const sampled = sampleTrack(track, 14);
  const pace = generatePaceGhostRun(track.id, sampled.samples, sampled.totalLength, track.closed, 'clear');

  assert.equal(pace.kind, 'pace');
  assert.ok(pace.frames.length >= 20);
  assert.ok(pace.topSpeedKmh > 90);
  assert.ok(pace.elapsedSeconds > 10);
});

test('saveBestGhostRun persists only higher-scoring personal bests and photo filters resolve cleanly', () => {
  const store = makeMemoryStorage();
  const base: GhostRun = {
    trackId: 'solaris-hyper',
    kind: 'pb',
    score: 8000,
    topSpeedKmh: 140,
    elapsedSeconds: 32,
    grade: 'A',
    recordedAtIso: '2026-12-22',
    frames: [
      { t: 0, d: 0, v: 8 },
      { t: 10, d: 220, v: 24 },
    ],
  };

  const first = saveBestGhostRun(base, store);
  assert.equal(first.saved, true);
  assert.equal(getSavedGhostForTrack('solaris-hyper', store)?.score, 8000);

  const worse = saveBestGhostRun({ ...base, score: 6200 }, store);
  assert.equal(worse.saved, false);
  assert.equal(getSavedGhostForTrack('solaris-hyper', store)?.score, 8000);

  const better = saveBestGhostRun({ ...base, score: 11200 }, store);
  assert.equal(better.saved, true);
  assert.equal(getSavedGhostForTrack('solaris-hyper', store)?.score, 11200);

  assert.equal(getPhotoFilterCss('natural'), 'none');
  assert.ok(getPhotoFilterCss('noir').includes('grayscale'));
});
