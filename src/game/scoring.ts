import type { AudioMix, ScoreEntry, TrackAnalysis, TrackDefinition, WeatherMode } from './types';

export const SCOREBOARD_KEY = 'solaris_ridge_scores_v1';
export const CUSTOM_TRACKS_KEY = 'solaris_ridge_custom_tracks_v1';
export const AUDIO_MIX_KEY = 'solaris_ridge_audio_v1';

export const DEFAULT_AUDIO_MIX: AudioMix = {
  master: 0.8,
  ride: 0.85,
  weather: 0.78,
  music: 0.35,
};

export const WEATHER_INFO: Record<
  WeatherMode,
  { label: string; shortLabel: string; multiplier: number; hint: string }
> = {
  clear: {
    label: 'Clear',
    shortLabel: 'Clear',
    multiplier: 1.0,
    hint: 'Dry rails · 1.0x',
  },
  rainstorm: {
    label: 'Rainstorm',
    shortLabel: 'Rain',
    multiplier: 1.25,
    hint: 'Slick rails & lightning · +25%',
  },
  snowstorm: {
    label: 'Snowstorm',
    shortLabel: 'Snow',
    multiplier: 1.3,
    hint: 'Icy gusts & snow · +30%',
  },
};

export function getWeatherMultiplier(weather: WeatherMode): number {
  return WEATHER_INFO[weather]?.multiplier ?? 1.0;
}

export function computeRingBonus(speedKmh: number, combo: number, weatherMultiplier = 1): number {
  const base = 350;
  const speedBonus = Math.round(Math.max(0, speedKmh - 40) * 4);
  return Math.round((base + speedBonus) * Math.max(1, combo) * Math.max(1, weatherMultiplier));
}

export function computeTickScore(params: {
  speedKmh: number;
  airtimeActive: boolean;
  carving: boolean;
  boosting: boolean;
  verticalG: number;
  combo: number;
  weatherMultiplier?: number;
  dt: number;
}): number {
  const { speedKmh, airtimeActive, carving, boosting, verticalG, combo, weatherMultiplier = 1, dt } = params;
  let rate = Math.max(0, speedKmh - 25) * 0.42;
  if (airtimeActive) rate += 160;
  if (carving) rate += 95;
  if (boosting) rate += 65;
  if (verticalG > 3.2) rate += (verticalG - 3.0) * 42;
  return rate * Math.max(1, combo) * Math.max(1, weatherMultiplier) * dt;
}

export function computeRideGrade(
  score: number,
  ringsCollected: number,
  ringsTotal: number,
  topSpeedKmh: number
): TrackAnalysis['grade'] {
  const ringRatio = ringsTotal > 0 ? ringsCollected / ringsTotal : 1;
  const norm = score / 9000 + ringRatio * 0.35 + Math.min(0.4, topSpeedKmh / 420);
  if (norm >= 1.55) return 'S+';
  if (norm >= 1.25) return 'S';
  if (norm >= 0.95) return 'A';
  if (norm >= 0.65) return 'B';
  return 'C';
}

export function getSeedScoreEntries(): ScoreEntry[] {
  return [
    {
      id: 'seed-1',
      rider: 'VEX',
      trackId: 'skyline-spire',
      trackName: 'Skyline Spire',
      score: 14820,
      topSpeedKmh: 162,
      peakG: 4.8,
      airtimeSeconds: 4.2,
      ringsCollected: 5,
      ringsTotal: 5,
      grade: 'S+',
      dateIso: '2026-12-18',
    },
    {
      id: 'seed-2',
      rider: 'KAI',
      trackId: 'solaris-hyper',
      trackName: 'Solaris Hyper',
      score: 12940,
      topSpeedKmh: 148,
      peakG: 4.3,
      airtimeSeconds: 3.7,
      ringsCollected: 5,
      ringsTotal: 5,
      grade: 'S+',
      dateIso: '2026-12-19',
    },
    {
      id: 'seed-3',
      rider: 'NOVA',
      trackId: 'alpine-tempest',
      trackName: 'Alpine Tempest',
      score: 11680,
      topSpeedKmh: 154,
      peakG: 4.6,
      airtimeSeconds: 2.9,
      ringsCollected: 5,
      ringsTotal: 5,
      grade: 'S',
      dateIso: '2026-12-20',
    },
    {
      id: 'seed-4',
      rider: 'MIRA',
      trackId: 'crimson-loop',
      trackName: 'Crimson Loop',
      score: 10910,
      topSpeedKmh: 141,
      peakG: 4.9,
      airtimeSeconds: 2.4,
      ringsCollected: 4,
      ringsTotal: 4,
      grade: 'S',
      dateIso: '2026-12-20',
    },
    {
      id: 'seed-5',
      rider: 'SOL',
      trackId: 'solaris-hyper',
      trackName: 'Solaris Hyper',
      score: 9420,
      topSpeedKmh: 136,
      peakG: 3.9,
      airtimeSeconds: 3.1,
      ringsCollected: 4,
      ringsTotal: 5,
      grade: 'A',
      dateIso: '2026-12-21',
    },
    {
      id: 'seed-6',
      rider: 'JAX',
      trackId: 'skyline-spire',
      trackName: 'Skyline Spire',
      score: 8870,
      topSpeedKmh: 149,
      peakG: 4.4,
      airtimeSeconds: 2.8,
      ringsCollected: 3,
      ringsTotal: 5,
      grade: 'A',
      dateIso: '2026-12-21',
    },
    {
      id: 'seed-daily-1',
      rider: 'ZED',
      trackId: 'solaris-hyper',
      trackName: 'Solaris Hyper',
      score: 14120,
      topSpeedKmh: 168,
      peakG: 4.9,
      airtimeSeconds: 3.9,
      ringsCollected: 5,
      ringsTotal: 5,
      grade: 'S+',
      dateIso: '2026-12-22',
      weather: 'rainstorm',
      weatherMultiplier: 1.25,
      isDaily: true,
      dailyDate: '2026-12-22',
      dailyMedal: 'gold',
    },
    {
      id: 'seed-daily-2',
      rider: 'LYN',
      trackId: 'crimson-loop',
      trackName: 'Crimson Loop',
      score: 10840,
      topSpeedKmh: 152,
      peakG: 4.6,
      airtimeSeconds: 2.7,
      ringsCollected: 4,
      ringsTotal: 4,
      grade: 'S',
      dateIso: '2026-12-21',
      weather: 'snowstorm',
      weatherMultiplier: 1.3,
      isDaily: true,
      dailyDate: '2026-12-21',
      dailyMedal: 'silver',
    },
  ];
}

export function sortScores(
  entries: ScoreEntry[],
  sortBy: 'score' | 'speed' | 'airtime' = 'score'
): ScoreEntry[] {
  const copy = [...entries];
  if (sortBy === 'speed') {
    return copy.sort((a, b) => b.topSpeedKmh - a.topSpeedKmh || b.score - a.score);
  }
  if (sortBy === 'airtime') {
    return copy.sort((a, b) => b.airtimeSeconds - a.airtimeSeconds || b.score - a.score);
  }
  return copy.sort((a, b) => b.score - a.score || b.topSpeedKmh - a.topSpeedKmh);
}

export function filterScores(entries: ScoreEntry[], trackId: string): ScoreEntry[] {
  if (!trackId || trackId === 'all') return entries;
  if (trackId === 'daily') return entries.filter((e) => Boolean(e.isDaily));
  return entries.filter((e) => e.trackId === trackId);
}

export function loadScores(storage?: Pick<Storage, 'getItem'>): ScoreEntry[] {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!s) return getSeedScoreEntries();
  try {
    const raw = s.getItem(SCOREBOARD_KEY);
    if (!raw) return getSeedScoreEntries();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return getSeedScoreEntries();
    return parsed as ScoreEntry[];
  } catch {
    return getSeedScoreEntries();
  }
}

export function saveScore(
  entry: ScoreEntry,
  storage?: Pick<Storage, 'getItem' | 'setItem'>
): ScoreEntry[] {
  const current = loadScores(storage);
  const updated = sortScores([entry, ...current], 'score').slice(0, 50);
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (s) {
    try {
      s.setItem(SCOREBOARD_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
  return updated;
}

export function loadCustomTracks(storage?: Pick<Storage, 'getItem'>): TrackDefinition[] {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!s) return [];
  try {
    const raw = s.getItem(CUSTOM_TRACKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as TrackDefinition[];
  } catch {
    return [];
  }
}

export function saveCustomTracks(
  tracks: TrackDefinition[],
  storage?: Pick<Storage, 'setItem'>
): void {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!s) return;
  try {
    s.setItem(CUSTOM_TRACKS_KEY, JSON.stringify(tracks));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function clampMixValue(v: unknown, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(1, v));
}

export function loadAudioMix(storage?: Pick<Storage, 'getItem'>): AudioMix {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!s) return { ...DEFAULT_AUDIO_MIX };
  try {
    const raw = s.getItem(AUDIO_MIX_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_MIX };
    const parsed = JSON.parse(raw) as Partial<AudioMix>;
    return {
      master: clampMixValue(parsed.master, DEFAULT_AUDIO_MIX.master),
      ride: clampMixValue(parsed.ride, DEFAULT_AUDIO_MIX.ride),
      weather: clampMixValue(parsed.weather, DEFAULT_AUDIO_MIX.weather),
      music: clampMixValue(parsed.music, DEFAULT_AUDIO_MIX.music),
    };
  } catch {
    return { ...DEFAULT_AUDIO_MIX };
  }
}

export function saveAudioMix(mix: AudioMix, storage?: Pick<Storage, 'setItem'>): void {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!s) return;
  try {
    s.setItem(AUDIO_MIX_KEY, JSON.stringify(mix));
  } catch {
    // Ignore storage quota errors cleanly
  }
}
