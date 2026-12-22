import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTrailSpawnParams,
  cycleTrailStyle,
  DEFAULT_TRAIL_CONFIG,
  loadTrailConfig,
  sampleTrailRgb,
  saveTrailConfig,
  TRAIL_STORAGE_KEY,
} from './trails';

test('computeTrailSpawnParams scales rate cleanly with speed, boost, and off state', () => {
  const off = computeTrailSpawnParams({ style: 'none', color: 'cyan' }, 110, true, true);
  assert.equal(off.rate, 0);
  assert.equal(off.mode, 'none');

  const slow = computeTrailSpawnParams({ style: 'neon_sparks', color: 'cyan' }, 25, false, false);
  const fast = computeTrailSpawnParams({ style: 'neon_sparks', color: 'cyan' }, 115, false, false);
  const boosted = computeTrailSpawnParams({ style: 'neon_sparks', color: 'cyan' }, 115, true, false);

  assert.equal(slow.mode, 'additive');
  assert.ok(fast.rate > slow.rate, 'faster coaster spawns more sparks');
  assert.ok(boosted.rate > fast.rate * 1.8, 'boost significantly ramps spark trail');

  const smoke = computeTrailSpawnParams({ style: 'smoke_flare', color: 'magenta' }, 80, false, false);
  assert.equal(smoke.mode, 'smoke');
  assert.ok(smoke.rate > 25);
});

test('sampleTrailRgb produces valid normalized RGB and shifts hues for prism palette', () => {
  const c1 = sampleTrailRgb('prism', 0, 0);
  const c2 = sampleTrailRgb('prism', 1.1, 0);
  for (const ch of [c1.r, c1.g, c1.b, c2.r, c2.g, c2.b]) {
    assert.ok(ch >= 0 && ch <= 1, 'RGB channel within [0, 1]');
  }
  const diff = Math.abs(c1.r - c2.r) + Math.abs(c1.g - c2.g) + Math.abs(c1.b - c2.b);
  assert.ok(diff > 0.25, 'prism trail smoothly shifts color over time');

  const amber = sampleTrailRgb('amber', 0, 0);
  assert.ok(amber.r > amber.b, 'amber trail is warm');
});

test('trail config cycles cleanly, persists, and falls back on corrupt storage', () => {
  let style = cycleTrailStyle('none');
  assert.equal(style, 'neon_sparks');
  style = cycleTrailStyle('frost_mist');
  assert.equal(style, 'none');

  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  saveTrailConfig({ style: 'smoke_flare', color: 'magenta' }, mockStorage);
  assert.deepEqual(loadTrailConfig(mockStorage), { style: 'smoke_flare', color: 'magenta' });

  store.set(TRAIL_STORAGE_KEY, '{bad-json');
  assert.deepEqual(loadTrailConfig(mockStorage), DEFAULT_TRAIL_CONFIG);

  store.set(TRAIL_STORAGE_KEY, JSON.stringify({ style: 'lasers', color: 'ultraviolet' }));
  assert.deepEqual(loadTrailConfig(mockStorage), DEFAULT_TRAIL_CONFIG);
});
