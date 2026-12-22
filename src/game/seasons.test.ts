import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getRockRgb,
  getTerrainHex,
  getTreeTierRgb,
  loadSeason,
  saveSeason,
  SEASON_INFO,
  SEASON_ORDER,
} from './seasons.ts';

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

test('all four seasons produce distinct meadow terrain palettes and lake states', () => {
  const meadows = SEASON_ORDER.map((s) => getTerrainHex(12, 8.5, 14, s));
  assert.equal(new Set(meadows).size, 4, 'Each season must yield a unique meadow color');

  // Winter freezes lake with near-zero waves and snow-blanketed roof cap
  assert.equal(SEASON_INFO.winter.snowCapVisible, true);
  assert.ok(SEASON_INFO.winter.lakeWaveScale < 0.2);
  assert.equal(SEASON_INFO.summer.snowCapVisible, false);
  assert.equal(SEASON_INFO.spring.snowCapVisible, false);
  assert.equal(SEASON_INFO.autumn.snowCapVisible, false);
});

test('tree foliage and boulders shift distinctly across spring, summer, autumn, and winter', () => {
  // Blossom tree in spring (tint > 0.68) has strong red/pink channel
  const springBlossom = getTreeTierRgb(0.85, 1, 'spring');
  assert.ok(springBlossom.r > springBlossom.g * 1.15);

  // Autumn maple/aspen has warm amber/orange dominance
  const autumnMaple = getTreeTierRgb(0.65, 1, 'autumn');
  assert.ok(autumnMaple.r > autumnMaple.b * 2.0);

  // Winter top cone tier is bright snow-white
  const winterTop = getTreeTierRgb(0.5, 2, 'winter');
  assert.ok(winterTop.r > 0.85 && winterTop.g > 0.9 && winterTop.b > 0.95);

  // Summer evergreen stays green-dominant
  const summerPine = getTreeTierRgb(0.5, 0, 'summer');
  assert.ok(summerPine.g > summerPine.r && summerPine.g > summerPine.b);

  // Rocks lighten with frost in winter
  const winterRock = getRockRgb(0.5, 'winter');
  const summerRock = getRockRgb(0.5, 'summer');
  assert.ok(winterRock.b > summerRock.b);
});

test('season preference persists and safely defaults to summer on invalid data', () => {
  const store = makeMemoryStorage();
  assert.equal(loadSeason(store), 'summer');
  saveSeason('autumn', store);
  assert.equal(loadSeason(store), 'autumn');
  saveSeason('winter', store);
  assert.equal(loadSeason(store), 'winter');
  store.setItem('solaris_ridge_season_v1', 'monsoon');
  assert.equal(loadSeason(store), 'summer');
});
