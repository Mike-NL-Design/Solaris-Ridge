import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRideGrade,
  computeRingBonus,
  computeTickScore,
  filterScores,
  getSeedScoreEntries,
  getWeatherMultiplier,
  loadAudioMix,
  loadScores,
  saveAudioMix,
  saveScore,
  sortScores,
} from './scoring';

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

test('ring bonus scales with speed and combo', () => {
  const base = computeRingBonus(50, 1);
  const fast = computeRingBonus(140, 1);
  const combo = computeRingBonus(140, 3);
  assert.ok(fast > base);
  assert.equal(combo, fast * 3);
});

test('tick score rewards airtime, carving, and high speed', () => {
  const idle = computeTickScore({
    speedKmh: 20,
    airtimeActive: false,
    carving: false,
    boosting: false,
    verticalG: 1,
    combo: 1,
    dt: 0.1,
  });
  const thrill = computeTickScore({
    speedKmh: 130,
    airtimeActive: true,
    carving: true,
    boosting: true,
    verticalG: 3.8,
    combo: 2,
    dt: 0.1,
  });
  assert.equal(idle, 0);
  assert.ok(thrill > 50);
});

test('ride grade maps high performance to S+', () => {
  assert.equal(computeRideGrade(13000, 5, 5, 155), 'S+');
  assert.equal(computeRideGrade(3000, 1, 5, 80), 'C');
});

test('leaderboard sort, filter, and storage persistence work reliably', () => {
  const storage = makeMemoryStorage();
  const initial = loadScores(storage);
  assert.ok(initial.length >= 4);

  const saved = saveScore(
    {
      id: 'new-1',
      rider: 'ACE',
      trackId: 'solaris-hyper',
      trackName: 'Solaris Hyper',
      score: 19999,
      topSpeedKmh: 175,
      peakG: 5.1,
      airtimeSeconds: 4.8,
      ringsCollected: 5,
      ringsTotal: 5,
      grade: 'S+',
      dateIso: '2026-12-22',
    },
    storage
  );
  assert.equal(saved[0].rider, 'ACE');

  const reloaded = loadScores(storage);
  assert.equal(reloaded[0].score, 19999);

  const filtered = filterScores(reloaded, 'solaris-hyper');
  assert.ok(filtered.every((e) => e.trackId === 'solaris-hyper'));

  const bySpeed = sortScores(getSeedScoreEntries(), 'speed');
  assert.ok(bySpeed[0].topSpeedKmh >= bySpeed[1].topSpeedKmh);
});

test('weather bonus multipliers scale ring and tick scores accurately', () => {
  assert.equal(getWeatherMultiplier('clear'), 1.0);
  assert.equal(getWeatherMultiplier('rainstorm'), 1.25);
  assert.equal(getWeatherMultiplier('snowstorm'), 1.3);

  const clearRing = computeRingBonus(100, 2, 1.0);
  const rainRing = computeRingBonus(100, 2, getWeatherMultiplier('rainstorm'));
  const snowRing = computeRingBonus(100, 2, getWeatherMultiplier('snowstorm'));
  assert.ok(rainRing > clearRing);
  assert.ok(snowRing > rainRing);

  const clearTick = computeTickScore({
    speedKmh: 120,
    airtimeActive: false,
    carving: false,
    boosting: false,
    verticalG: 1.5,
    combo: 1,
    weatherMultiplier: 1.0,
    dt: 0.2,
  });
  const snowTick = computeTickScore({
    speedKmh: 120,
    airtimeActive: false,
    carving: false,
    boosting: false,
    verticalG: 1.5,
    combo: 1,
    weatherMultiplier: 1.3,
    dt: 0.2,
  });
  assert.ok(Math.abs(snowTick / clearTick - 1.3) < 0.01);
});

test('audio mix persists and clamps out-of-range values', () => {
  const storage = makeMemoryStorage();
  saveAudioMix({ master: 1.5, ride: -0.2, weather: 0.65, music: 0.2 }, storage);
  const loaded = loadAudioMix(storage);
  assert.equal(loaded.master, 1);
  assert.equal(loaded.ride, 0);
  assert.equal(loaded.weather, 0.65);
  assert.equal(loaded.music, 0.2);
});
