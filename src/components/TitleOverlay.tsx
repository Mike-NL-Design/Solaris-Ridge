import { useState } from 'react';
import type {
  AudioMix,
  DailyChallenge,
  DailyMedal,
  SeasonMode,
  TimeOfDay,
  TrackDefinition,
  TrailConfig,
  WeatherMode,
} from '../game/types';
import { TRAIL_COLORS, TRAIL_STYLES } from '../game/trails';
import {
  Award,
  Calendar,
  ChevronRight,
  CloudLightning,
  CloudSnow,
  Flame,
  Flower2,
  Hammer,
  Leaf,
  Play,
  SlidersHorizontal,
  Snowflake,
  Sun,
  Trophy,
} from 'lucide-react';
import { AudioMixerPanel } from './AudioMixerPanel';

interface TitleOverlayProps {
  tracks: TrackDefinition[];
  selectedTrackId: string;
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  season: SeasonMode;
  audioMix: AudioMix;
  muted: boolean;
  trailConfig: TrailConfig;
  dailyChallenge: DailyChallenge;
  dailyStreak: number;
  todayMedal: DailyMedal;
  onSelectTrack: (trackId: string) => void;
  onSelectTimeOfDay: (tod: TimeOfDay) => void;
  onSelectWeather: (weather: WeatherMode) => void;
  onSelectSeason: (season: SeasonMode) => void;
  onChangeTrailConfig: (patch: Partial<TrailConfig>) => void;
  onChangeAudioMix: (mix: AudioMix) => void;
  onToggleMute: () => void;
  onStartRide: () => void;
  onOpenDaily: () => void;
  onOpenBuilder: () => void;
  onOpenScores: () => void;
}

export function TitleOverlay({
  tracks,
  selectedTrackId,
  timeOfDay,
  weather,
  season,
  audioMix,
  muted,
  trailConfig,
  dailyChallenge,
  dailyStreak,
  todayMedal,
  onSelectTrack,
  onSelectTimeOfDay,
  onSelectWeather,
  onSelectSeason,
  onChangeTrailConfig,
  onChangeAudioMix,
  onToggleMute,
  onStartRide,
  onOpenDaily,
  onOpenBuilder,
  onOpenScores,
}: TitleOverlayProps) {
  const [mixerOpen, setMixerOpen] = useState(false);
  const activeTrack = tracks.find((t) => t.id === selectedTrackId) ?? tracks[0];

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between">
      {/* Subtle left-side scrim for crisp typography contrast against bright golden-hour sky */}
      <div
        className="absolute inset-y-0 left-0 w-[56%] pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(10,16,26,0.82) 0%, rgba(10,16,26,0.52) 55%, rgba(10,16,26,0) 100%)',
        }}
      />

      {/* Left-third negative-space hero lockup */}
      <div className="relative z-10 flex-1 flex items-center px-8 md:px-14">
        <div className="pointer-events-auto max-w-lg w-full">
          {/* Bespoke inline SVG crest & typographic title lockup */}
          <div className="mb-5">
            <svg
              viewBox="0 0 380 112"
              className="w-full max-w-[360px] h-auto"
              role="img"
              aria-label="Solaris Ridge"
            >
              {/* Sweeping steel coaster rail silhouette */}
              <path
                d="M 8 68 C 44 68, 62 16, 108 18 C 148 20, 160 66, 206 58 C 238 52, 260 28, 294 38 C 324 47, 342 66, 372 66"
                fill="none"
                stroke="#f59e0b"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
              <path
                d="M 8 74 C 44 74, 62 22, 108 24 C 148 26, 160 72, 206 64 C 238 58, 260 34, 294 44 C 324 53, 342 72, 372 72"
                fill="none"
                stroke="rgba(255,255,255,0.45)"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              {/* Vertical support struts */}
              <line x1="108" y1="24" x2="108" y2="78" stroke="rgba(255,255,255,0.28)" strokeWidth="2" />
              <line x1="206" y1="64" x2="206" y2="78" stroke="rgba(255,255,255,0.28)" strokeWidth="2" />
              <line x1="294" y1="44" x2="294" y2="78" stroke="rgba(255,255,255,0.28)" strokeWidth="2" />
              {/* Primary display wordmark */}
              <text
                x="6"
                y="62"
                fill="#f8fafc"
                fontFamily="'Chakra Petch', sans-serif"
                fontWeight="700"
                fontSize="52"
                letterSpacing="3"
                paintOrder="stroke fill"
                stroke="rgba(8,14,22,0.85)"
                strokeWidth="5"
              >
                SOLARIS
              </text>
              <text
                x="8"
                y="100"
                fill="#f59e0b"
                fontFamily="'Chakra Petch', sans-serif"
                fontWeight="600"
                fontSize="30"
                letterSpacing="9"
                paintOrder="stroke fill"
                stroke="rgba(8,14,22,0.8)"
                strokeWidth="4"
              >
                RIDGE
              </text>
            </svg>
          </div>

          {/* Track quick-selector */}
          <div className="mb-6">
            <div className="flex flex-wrap gap-1.5 mb-2">
              {tracks.slice(0, 5).map((t) => {
                const active = t.id === activeTrack.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTrack(t.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#f59e0b] text-[#0e1620]'
                        : 'bg-[rgba(14,22,34,0.78)] text-slate-200 hover:bg-[rgba(26,38,56,0.92)] border border-white/15'
                    }`}
                  >
                    {t.name}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-300/90 hud-text-shadow">
              {activeTrack.subtitle}
            </p>
          </div>

          {/* Primary + secondary actions (<= 3 actions total) */}
          <div className="flex flex-wrap items-center gap-3 mb-6">
            <button
              type="button"
              data-start="true"
              onClick={onStartRide}
              className="flex items-center gap-2.5 px-7 py-3 rounded font-display font-bold text-base tracking-wide text-[#0b121c] bg-[#f59e0b] hover:bg-[#fbbf24] active:scale-[0.98] transition-all cursor-pointer shadow-lg"
            >
              <Play className="w-4 h-4 fill-current" />
              Play
            </button>
            <button
              type="button"
              onClick={onOpenBuilder}
              className="flex items-center gap-2 px-5 py-3 rounded font-semibold text-sm text-slate-100 bg-[rgba(14,22,34,0.86)] hover:bg-[rgba(24,36,52,0.95)] border border-white/20 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Hammer className="w-4 h-4 text-[#f59e0b]" />
              Build Track
            </button>
            <button
              type="button"
              onClick={onOpenScores}
              className="flex items-center gap-2 px-5 py-3 rounded font-semibold text-sm text-slate-100 bg-[rgba(14,22,34,0.86)] hover:bg-[rgba(24,36,52,0.95)] border border-white/20 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trophy className="w-4 h-4 text-[#f59e0b]" />
              High Scores
            </button>
          </div>

          {/* Daily Challenge compact launcher */}
          <button
            type="button"
            onClick={onOpenDaily}
            className="w-full max-w-sm mb-5 px-3.5 py-2.5 rounded-lg border border-amber-400/30 hover:border-amber-400/60 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
            style={{ background: 'rgba(14, 22, 34, 0.84)' }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {todayMedal !== 'none' ? (
                <Award
                  className="w-4 h-4 shrink-0"
                  style={{
                    color:
                      todayMedal === 'gold'
                        ? '#fbbf24'
                        : todayMedal === 'silver'
                          ? '#cbd5e1'
                          : '#d97706',
                  }}
                />
              ) : (
                <Calendar className="w-4 h-4 text-[#f59e0b] shrink-0" />
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <span>Daily Challenge</span>
                  <span className="inline-flex items-center gap-0.5 font-mono-num text-[11px] text-amber-300">
                    <Flame className="w-3 h-3" />
                    {dailyStreak}d
                  </span>
                </div>
                <div className="text-[11px] text-slate-300 truncate">
                  {dailyChallenge.trackName} · {dailyChallenge.title}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          {/* Atmosphere / lighting & weather selectors */}
          <div className="space-y-2.5 text-xs text-slate-300">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-400 w-14">Season</span>
              {(
                [
                  { id: 'spring', label: 'Spring', icon: Flower2, activeClass: 'bg-pink-500/20 text-pink-200 border-pink-400/40' },
                  { id: 'summer', label: 'Summer', icon: Sun, activeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40' },
                  { id: 'autumn', label: 'Autumn', icon: Leaf, activeClass: 'bg-orange-500/20 text-orange-200 border-orange-400/40' },
                  { id: 'winter', label: 'Winter', icon: Snowflake, activeClass: 'bg-sky-400/20 text-sky-100 border-sky-300/40' },
                ] as const
              ).map(({ id, label, icon: Icon, activeClass }) => {
                const active = season === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectSeason(id)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors cursor-pointer border ${
                      active
                        ? `${activeClass} font-semibold`
                        : 'text-slate-300 hover:text-white hover:bg-white/10 border-transparent'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-400 w-14">Sky</span>
              {(['golden', 'noon', 'twilight'] as TimeOfDay[]).map((tod) => (
                <button
                  key={tod}
                  type="button"
                  onClick={() => onSelectTimeOfDay(tod)}
                  className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                    timeOfDay === tod
                      ? 'bg-white/20 text-white font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {tod === 'golden' ? 'Golden Hour' : tod === 'noon' ? 'Alpine Noon' : 'Twilight'}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-400 w-14">Weather</span>
              {(
                [
                  { id: 'clear', label: 'Clear', icon: Sun },
                  { id: 'rainstorm', label: 'Rain +25%', icon: CloudLightning },
                  { id: 'snowstorm', label: 'Snow +30%', icon: CloudSnow },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = weather === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectWeather(id)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors cursor-pointer ${
                      active
                        ? id === 'clear'
                          ? 'bg-white/20 text-white font-semibold'
                          : 'bg-[#0ea5e9]/25 text-sky-200 border border-sky-400/40 font-semibold'
                        : 'text-slate-300 hover:text-white hover:bg-white/10 border border-transparent'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                );
              })}
              <button
                type="button"
                aria-label="Audio mixer"
                onClick={() => setMixerOpen((v) => !v)}
                className={`ml-1 flex items-center gap-1 px-2.5 py-1 rounded transition-colors cursor-pointer ${
                  mixerOpen
                    ? 'bg-[#f59e0b]/25 text-amber-200 border border-amber-400/40 font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-white/10 border border-white/10'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Audio
              </button>
            </div>

            <div className="flex items-center gap-1 whitespace-nowrap">
              <span className="text-slate-400 w-14 shrink-0">Trail</span>
              {TRAIL_STYLES.map((st) => {
                const active = trailConfig.style === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    title={st.hint}
                    onClick={() => onChangeTrailConfig({ style: st.id })}
                    className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#f59e0b]/25 text-amber-200 border border-amber-400/45 font-semibold'
                        : 'text-slate-300 hover:text-white hover:bg-white/10 border border-transparent'
                    }`}
                  >
                    {st.shortLabel}
                  </button>
                );
              })}
              {trailConfig.style !== 'none' && (
                <div className="flex items-center gap-1 ml-1.5 shrink-0">
                  {TRAIL_COLORS.map((c) => {
                    const active = trailConfig.color === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-label={`Trail color: ${c.label}`}
                        title={c.label}
                        onClick={() => onChangeTrailConfig({ color: c.id })}
                        className={`w-4 h-4 rounded-full transition-transform cursor-pointer border ${
                          active ? 'scale-115 border-white' : 'border-white/30 hover:scale-105'
                        }`}
                        style={{ background: c.swatch }}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {mixerOpen && (
              <div className="pt-1">
                <AudioMixerPanel
                  mix={audioMix}
                  muted={muted}
                  onChangeMix={onChangeAudioMix}
                  onToggleMute={onToggleMute}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Single flat, borderless control-hint line in bottom safe margin */}
      <div className="relative z-10 px-8 md:px-14 pb-5 flex items-center justify-between text-xs text-slate-200/85 hud-text-shadow">
        <span>Space Boost · A/D Lean · C Camera · F Photo · G Ghost · T Trail · L Season · V Weather · B Build · Esc Pause</span>
      </div>
    </div>
  );
}
