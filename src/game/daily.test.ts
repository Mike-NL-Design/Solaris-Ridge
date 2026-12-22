import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDailyResult,
  applyPaintToTrack,
  createEmptyDailyProgress,
  evaluateDailyMedal,
  getDailyChallengeForDate,
  loadDailyProgress,
  saveDailyProgress,
} from './daily';
import { getPresetTracks } from './trackMath';
import { filterScores, getSeedScoreEntries } from './scoring';

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

test('getDailyChallengeForDate is deterministic and creates ascending medal thresholds', () => {
  const a = getDailyChallengeForDate('2026-12-22');
  const b = getDailyChallengeForDate('2026-12-22');
  assert.deepEqual(a, b);
  assert.ok(a.bronzeTarget < a.silverTarget);
  assert.ok(a.silverTarget < a.goldTarget);
  assert.ok(['clear', 'rainstorm', 'snowstorm'].includes(a.weather));
  assert.ok(['golden', 'noon', 'twilight'].includes(a.timeOfDay));
});

test('evaluateDailyMedal accurately grades none, bronze, silver, and gold', () => {
  const c = getDailyChallengeForDate('2026-12-22');
  if (c.goalType === 'score') {
    assert.equal(evaluateDailyMedal(c, c.bronzeTarget - 1, 100), 'none');
    assert.equal(evaluateDailyMedal(c, c.bronzeTarget, 100), 'bronze');
    assert.equal(evaluateDailyMedal(c, c.silverTarget, 100), 'silver');
    assert.equal(evaluateDailyMedal(c, c.goldTarget + 200, 100), 'gold');
  } else {
    assert.equal(evaluateDailyMedal(c, 5000, c.bronzeTarget - 1), 'none');
    assert.equal(evaluateDailyMedal(c, 5000, c.bronzeTarget), 'bronze');
    assert.equal(evaluateDailyMedal(c, 5000, c.silverTarget), 'silver');
    assert.equal(evaluateDailyMedal(c, 5000, c.goldTarget + 5), 'gold');
  }
});

test('daily streak increments across consecutive days and unlocks paint rewards', () => {
  const d1 = getDailyChallengeForDate('2026-12-20');
  const d2 = getDailyChallengeForDate('2026-12-21');
  const start = createEmptyDailyProgress();

  const res1 = applyDailyResult(start, d1, d1.silverTarget + 100, d1.silverTarget + 10);
  assert.equal(res1.medal === 'silver' || res1.medal === 'gold', true);
  assert.equal(res1.next.streak, 1);
  assert.ok(res1.next.unlockedPaintIds.includes('aurora_teal'));
  assert.ok(res1.next.unlockedPaintIds.includes('obsidian_gold'));

  // Replaying same day doesn't double-increment streak
  const replay = applyDailyResult(res1.next, d1, d1.bronzeTarget, d1.bronzeTarget);
  assert.equal(replay.next.streak, 1);

  // Completing the very next day increments streak to 2 and unlocks crimson_frost
  const res2 = applyDailyResult(replay.next, d2, d2.goldTarget + 100, d2.goldTarget + 10);
  assert.equal(res2.next.streak, 2);
  assert.ok(res2.next.unlockedPaintIds.includes('crimson_frost'));
  assert.ok(res2.next.unlockedPaintIds.includes('solar_flare'));

  // Storage round-trip
  const storage = makeMemoryStorage();
  saveDailyProgress(res2.next, storage);
  const reloaded = loadDailyProgress(storage);
  assert.equal(reloaded.streak, 2);
  assert.ok(reloaded.unlockedPaintIds.includes('solar_flare'));
});

test('applyPaintToTrack overrides colors cleanly and daily scoreboard filter isolates daily runs', () => {
  const base = getPresetTracks()[0];
  const painted = applyPaintToTrack(base, 'obsidian_gold');
  assert.equal(painted.railColor, '#1e293b');
  assert.equal(painted.accentColor, '#fbbf24');

  const dailyOnly = filterScores(getSeedScoreEntries(), 'daily');
  assert.ok(dailyOnly.length >= 2);
  assert.ok(dailyOnly.every((e) => e.isDaily === true));
});
