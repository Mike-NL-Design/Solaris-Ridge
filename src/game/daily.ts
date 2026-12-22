import type {
  DailyChallenge,
  DailyGoalType,
  DailyMedal,
  DailyProgress,
  RewardPaint,
  TimeOfDay,
  TrackDefinition,
  WeatherMode,
} from './types';
import { getPresetTracks } from './trackMath';
import { getWeatherMultiplier } from './scoring';

export const DAILY_STORAGE_KEY = 'solaris_ridge_daily_v1';

export const REWARD_PAINTS: RewardPaint[] = [
  {
    id: 'default',
    name: 'Track Stock',
    railColor: '#c8342b',
    accentColor: '#f59e0b',
    supportColor: '#98a6b5',
    unlockHint: 'Default livery',
  },
  {
    id: 'aurora_teal',
    name: 'Aurora Steel',
    railColor: '#0284c7',
    accentColor: '#2dd4bf',
    supportColor: '#cbd5e1',
    unlockHint: 'Earn any 1 Daily medal',
  },
  {
    id: 'obsidian_gold',
    name: 'Gilded Obsidian',
    railColor: '#1e293b',
    accentColor: '#fbbf24',
    supportColor: '#475569',
    unlockHint: 'Earn 1 Silver medal',
  },
  {
    id: 'crimson_frost',
    name: 'Crimson Frost',
    railColor: '#e11d48',
    accentColor: '#e0f2fe',
    supportColor: '#94a3b8',
    unlockHint: 'Reach a 2-day streak',
  },
  {
    id: 'solar_flare',
    name: 'Solar Flare',
    railColor: '#ea580c',
    accentColor: '#fde047',
    supportColor: '#334155',
    unlockHint: 'Earn 1 Gold medal',
  },
  {
    id: 'alpine_prism',
    name: 'Alpine Prism',
    railColor: '#7c3aed',
    accentColor: '#f472b6',
    supportColor: '#1e1b4b',
    unlockHint: '3-day streak or 3 Gold medals',
  },
];

const CHALLENGE_TITLES: Record<string, string[]> = {
  'solaris-hyper': ['Ridge Dawn Sprint', 'Hyper Crest Run', 'Golden Valley Express'],
  'crimson-loop': ['Loopmaster Trial', 'Inverted Surge', 'Crimson Vortex'],
  'alpine-tempest': ['Tempest Launch', 'Canyon Windbreak', 'Glacier Slalom'],
  'skyline-spire': ['Giga Summit', 'Spire Velocity', 'Stratosphere Drop'],
};

const MEDAL_RANK: Record<DailyMedal, number> = {
  none: 0,
  bronze: 1,
  silver: 2,
  gold: 3,
};

export function getTodayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPreviousDateKey(dateIso: string): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() - 1);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministic daily challenge generator keyed by YYYY-MM-DD.
 * Every player gets the same locked track, weather, sky, and Bronze/Silver/Gold targets.
 */
export function getDailyChallengeForDate(dateIso: string): DailyChallenge {
  const presets = getPresetTracks();
  const seed = hashString(`solaris-daily-${dateIso}`);

  const track = presets[seed % presets.length];
  const weathers: WeatherMode[] = ['rainstorm', 'snowstorm', 'clear'];
  const weather = weathers[(seed >>> 3) % weathers.length];
  const skies: TimeOfDay[] = ['golden', 'twilight', 'noon'];
  const timeOfDay = skies[(seed >>> 6) % skies.length];
  const goalType: DailyGoalType = ((seed >>> 9) & 1) === 0 ? 'score' : 'speed';

  const titles = CHALLENGE_TITLES[track.id] ?? ['Daily Ridge Run'];
  const title = titles[(seed >>> 11) % titles.length];

  const wMult = getWeatherMultiplier(weather);

  if (goalType === 'score') {
    const baseBronze = track.id === 'skyline-spire' ? 6800 : track.id === 'solaris-hyper' ? 6200 : 5400;
    const bronzeTarget = Math.round((baseBronze * wMult) / 100) * 100;
    const silverTarget = Math.round((bronzeTarget * 1.42) / 100) * 100;
    const goldTarget = Math.round((bronzeTarget * 1.88) / 100) * 100;
    return {
      dateIso,
      title,
      trackId: track.id,
      trackName: track.name,
      weather,
      timeOfDay,
      goalType,
      bronzeTarget,
      silverTarget,
      goldTarget,
    };
  }

  // Speed threshold targets tailored to each track & weather traction
  const baseTop =
    track.id === 'skyline-spire'
      ? 148
      : track.id === 'alpine-tempest'
        ? 142
        : track.id === 'solaris-hyper'
          ? 138
          : 132;
  const weatherAdj = weather === 'rainstorm' ? 6 : weather === 'snowstorm' ? -4 : 0;
  const bronzeTarget = baseTop + weatherAdj;
  const silverTarget = bronzeTarget + 16;
  const goldTarget = bronzeTarget + 32;

  return {
    dateIso,
    title,
    trackId: track.id,
    trackName: track.name,
    weather,
    timeOfDay,
    goalType,
    bronzeTarget,
    silverTarget,
    goldTarget,
  };
}

export function evaluateDailyMedal(
  challenge: DailyChallenge,
  score: number,
  topSpeedKmh: number
): DailyMedal {
  const val = challenge.goalType === 'score' ? score : topSpeedKmh;
  if (val >= challenge.goldTarget) return 'gold';
  if (val >= challenge.silverTarget) return 'silver';
  if (val >= challenge.bronzeTarget) return 'bronze';
  return 'none';
}

export function formatChallengeMetric(goalType: DailyGoalType, value: number): string {
  if (goalType === 'speed') return `${Math.round(value)} km/h`;
  return Math.round(value).toLocaleString();
}

export function createEmptyDailyProgress(): DailyProgress {
  return {
    streak: 0,
    bestStreak: 0,
    lastCompletedDate: null,
    totalMedals: { bronze: 0, silver: 0, gold: 0 },
    completedByDate: {},
    unlockedPaintIds: ['default'],
    equippedPaintId: 'default',
  };
}

export function getUnlockedPaintIds(progress: DailyProgress): string[] {
  const totalAny =
    progress.totalMedals.bronze + progress.totalMedals.silver + progress.totalMedals.gold;
  const unlocked = new Set<string>(['default', ...progress.unlockedPaintIds]);

  if (totalAny >= 1) unlocked.add('aurora_teal');
  if (progress.totalMedals.silver >= 1 || progress.totalMedals.gold >= 1) {
    unlocked.add('obsidian_gold');
  }
  if (progress.bestStreak >= 2 || progress.streak >= 2) {
    unlocked.add('crimson_frost');
  }
  if (progress.totalMedals.gold >= 1) {
    unlocked.add('solar_flare');
  }
  if (progress.bestStreak >= 3 || progress.streak >= 3 || progress.totalMedals.gold >= 3) {
    unlocked.add('alpine_prism');
  }

  return Array.from(unlocked);
}

export function applyDailyResult(
  prev: DailyProgress,
  challenge: DailyChallenge,
  score: number,
  topSpeedKmh: number
): {
  next: DailyProgress;
  medal: DailyMedal;
  streakChanged: boolean;
  newlyUnlockedPaints: RewardPaint[];
} {
  const medal = evaluateDailyMedal(challenge, score, topSpeedKmh);
  const existing = prev.completedByDate[challenge.dateIso];
  const prevRank = existing ? MEDAL_RANK[existing.medal] : 0;
  const newRank = MEDAL_RANK[medal];

  const totalMedals = { ...prev.totalMedals };
  let streak = prev.streak;
  let bestStreak = prev.bestStreak;
  let lastCompletedDate = prev.lastCompletedDate;
  let streakChanged = false;

  if (newRank > 0) {
    // Only count medal upgrades for lifetime totals so replaying the same day doesn't inflate counts
    if (!existing || existing.medal === 'none') {
      totalMedals[medal as 'bronze' | 'silver' | 'gold'] += 1;
    } else if (newRank > prevRank) {
      totalMedals[existing.medal as 'bronze' | 'silver' | 'gold'] = Math.max(
        0,
        totalMedals[existing.medal as 'bronze' | 'silver' | 'gold'] - 1
      );
      totalMedals[medal as 'bronze' | 'silver' | 'gold'] += 1;
    }

    // Update consecutive day streak if today wasn't already completed
    if (lastCompletedDate !== challenge.dateIso) {
      const yesterday = getPreviousDateKey(challenge.dateIso);
      streak = lastCompletedDate === yesterday ? prev.streak + 1 : 1;
      bestStreak = Math.max(bestStreak, streak);
      lastCompletedDate = challenge.dateIso;
      streakChanged = true;
    }
  }

  const bestMedal = newRank >= prevRank ? medal : existing?.medal ?? 'none';
  const completedByDate = {
    ...prev.completedByDate,
    [challenge.dateIso]: {
      dateIso: challenge.dateIso,
      medal: bestMedal,
      bestScore: Math.max(existing?.bestScore ?? 0, score),
      bestSpeedKmh: Math.max(existing?.bestSpeedKmh ?? 0, topSpeedKmh),
      goalType: challenge.goalType,
    },
  };

  const prevUnlocked = new Set(prev.unlockedPaintIds);
  const tentative: DailyProgress = {
    ...prev,
    streak,
    bestStreak,
    lastCompletedDate,
    totalMedals,
    completedByDate,
  };
  const unlockedPaintIds = getUnlockedPaintIds(tentative);
  const newlyUnlockedPaints = REWARD_PAINTS.filter(
    (p) => unlockedPaintIds.includes(p.id) && !prevUnlocked.has(p.id)
  );

  return {
    next: {
      ...tentative,
      unlockedPaintIds,
    },
    medal,
    streakChanged,
    newlyUnlockedPaints,
  };
}

export function getRewardPaintById(id: string): RewardPaint {
  return REWARD_PAINTS.find((p) => p.id === id) ?? REWARD_PAINTS[0];
}

export function applyPaintToTrack(track: TrackDefinition, paintId: string): TrackDefinition {
  if (!paintId || paintId === 'default') return track;
  const paint = getRewardPaintById(paintId);
  return {
    ...track,
    railColor: paint.railColor,
    accentColor: paint.accentColor,
    supportColor: paint.supportColor,
  };
}

export function loadDailyProgress(storage?: Pick<Storage, 'getItem'>): DailyProgress {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!s) return createEmptyDailyProgress();
  try {
    const raw = s.getItem(DAILY_STORAGE_KEY);
    if (!raw) return createEmptyDailyProgress();
    const parsed = JSON.parse(raw) as Partial<DailyProgress>;
    const merged: DailyProgress = {
      streak: typeof parsed.streak === 'number' ? Math.max(0, parsed.streak) : 0,
      bestStreak: typeof parsed.bestStreak === 'number' ? Math.max(0, parsed.bestStreak) : 0,
      lastCompletedDate: typeof parsed.lastCompletedDate === 'string' ? parsed.lastCompletedDate : null,
      totalMedals: {
        bronze: parsed.totalMedals?.bronze ?? 0,
        silver: parsed.totalMedals?.silver ?? 0,
        gold: parsed.totalMedals?.gold ?? 0,
      },
      completedByDate: parsed.completedByDate && typeof parsed.completedByDate === 'object' ? parsed.completedByDate : {},
      unlockedPaintIds: Array.isArray(parsed.unlockedPaintIds) ? parsed.unlockedPaintIds : ['default'],
      equippedPaintId: typeof parsed.equippedPaintId === 'string' ? parsed.equippedPaintId : 'default',
    };
    merged.unlockedPaintIds = getUnlockedPaintIds(merged);
    if (!merged.unlockedPaintIds.includes(merged.equippedPaintId)) {
      merged.equippedPaintId = 'default';
    }
    return merged;
  } catch {
    return createEmptyDailyProgress();
  }
}

export function saveDailyProgress(
  progress: DailyProgress,
  storage?: Pick<Storage, 'setItem'>
): void {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!s) return;
  try {
    s.setItem(DAILY_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors
  }
}
