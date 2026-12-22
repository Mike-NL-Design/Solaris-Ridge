import { useState } from 'react';
import type {
  AudioMix,
  DailyMedal,
  RewardPaint,
  RideResults,
  SeasonMode,
  TrailConfig,
  WeatherMode,
} from '../game/types';
import { WEATHER_INFO } from '../game/scoring';
import {
  Aperture,
  Award,
  CloudLightning,
  CloudSnow,
  Flame,
  Flower2,
  Ghost,
  Hammer,
  Home,
  Leaf,
  Lock,
  Play,
  RotateCcw,
  Snowflake,
  Sun,
  Trophy,
} from 'lucide-react';
import { AudioMixerPanel } from './AudioMixerPanel';
import { TrailSelector } from './TrailSelector';

interface PauseModalProps {
  weather: WeatherMode;
  season: SeasonMode;
  audioMix: AudioMix;
  muted: boolean;
  weatherLocked?: boolean;
  ghostEnabled?: boolean;
  trailConfig: TrailConfig;
  onSelectWeather: (weather: WeatherMode) => void;
  onSelectSeason: (season: SeasonMode) => void;
  onChangeTrailConfig: (patch: Partial<TrailConfig>) => void;
  onChangeAudioMix: (mix: AudioMix) => void;
  onToggleMute: () => void;
  onToggleGhost: () => void;
  onOpenPhotoMode: () => void;
  onResume: () => void;
  onRestart: () => void;
  onOpenBuilder: () => void;
  onBackTitle: () => void;
}

export function PauseModal({
  weather,
  season,
  audioMix,
  muted,
  weatherLocked = false,
  ghostEnabled = true,
  trailConfig,
  onSelectWeather,
  onSelectSeason,
  onChangeTrailConfig,
  onChangeAudioMix,
  onToggleMute,
  onToggleGhost,
  onOpenPhotoMode,
  onResume,
  onRestart,
  onOpenBuilder,
  onBackTitle,
}: PauseModalProps) {
  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center p-4"
      style={{ background: 'rgba(8, 13, 21, 0.72)' }}
    >
      <div
        className="w-full max-w-sm max-h-[94vh] overflow-y-auto rounded-xl border border-white/14 p-5 text-center shadow-2xl"
        style={{ background: 'rgba(13, 20, 31, 0.96)' }}
        role="dialog"
        aria-label="Paused"
      >
        <h2 className="font-display text-xl font-bold text-white tracking-wide mb-3">
          Paused
        </h2>

        {/* Live Season Landscape Quick-Switch */}
        <div className="mb-2.5 text-left">
          <div className="text-[11px] font-medium text-slate-400 mb-1">Season</div>
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { id: 'spring', label: 'Spring', icon: Flower2, activeClass: 'bg-pink-500/20 text-pink-200 border-pink-400/50' },
                { id: 'summer', label: 'Summer', icon: Sun, activeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50' },
                { id: 'autumn', label: 'Autumn', icon: Leaf, activeClass: 'bg-orange-500/20 text-orange-200 border-orange-400/50' },
                { id: 'winter', label: 'Winter', icon: Snowflake, activeClass: 'bg-sky-400/20 text-sky-100 border-sky-300/50' },
              ] as const
            ).map(({ id, label, icon: Icon, activeClass }) => {
              const active = season === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectSeason(id)}
                  className={`flex flex-col items-center gap-0.5 py-1.5 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer ${
                    active ? activeClass : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Weather Quick-Switch (locked during Daily Challenge) */}
        <div className="mb-2.5 text-left">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400 mb-1">
            <span>Weather</span>
            {weatherLocked && (
              <span className="inline-flex items-center gap-1 text-amber-300">
                <Lock className="w-3 h-3" />
                Locked (Daily)
              </span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'clear', label: 'Clear', icon: Sun },
                { id: 'rainstorm', label: 'Rain', icon: CloudLightning },
                { id: 'snowstorm', label: 'Snow', icon: CloudSnow },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = weather === id;
              return (
                <button
                  key={id}
                  type="button"
                  disabled={weatherLocked}
                  onClick={() => onSelectWeather(id)}
                  className={`flex flex-col items-center gap-0.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                    active
                      ? 'bg-[#0ea5e9]/20 text-sky-200 border-sky-400/50'
                      : 'bg-white/5 text-slate-300 border-white/10'
                  } ${weatherLocked ? 'opacity-65 cursor-not-allowed' : 'hover:bg-white/10 cursor-pointer'}`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Cart Particle Trail */}
        <div className="mb-2.5">
          <TrailSelector config={trailConfig} onChange={onChangeTrailConfig} compact />
        </div>

        {/* Inline Audio Mixer */}
        <div className="mb-3">
          <AudioMixerPanel
            mix={audioMix}
            muted={muted}
            onChangeMix={onChangeAudioMix}
            onToggleMute={onToggleMute}
            compact
          />
        </div>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onResume}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-lg font-display font-bold text-sm text-[#0e1620] bg-[#f59e0b] hover:bg-[#fbbf24] cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            Resume
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onOpenPhotoMode}
              className="flex items-center justify-center gap-1.5 py-2 rounded-lg font-semibold text-xs text-slate-100 bg-white/8 hover:bg-white/14 border border-white/12 cursor-pointer"
            >
              <Aperture className="w-3.5 h-3.5 text-[#f59e0b]" />
              Photo Mode
            </button>
            <button
              type="button"
              onClick={onToggleGhost}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg font-semibold text-xs border cursor-pointer transition-colors ${
                ghostEnabled
                  ? 'bg-sky-500/18 text-sky-200 border-sky-400/40'
                  : 'bg-white/5 text-slate-400 border-white/10 hover:bg-white/10'
              }`}
            >
              <Ghost className="w-3.5 h-3.5" />
              Ghost {ghostEnabled ? 'On' : 'Off'}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onRestart}
              className="flex items-center justify-center gap-1.5 py-2 rounded-lg font-semibold text-xs text-slate-100 bg-white/8 hover:bg-white/14 border border-white/12 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restart
            </button>
            <button
              type="button"
              onClick={onOpenBuilder}
              className="flex items-center justify-center gap-1.5 py-2 rounded-lg font-semibold text-xs text-slate-100 bg-white/8 hover:bg-white/14 border border-white/12 cursor-pointer"
            >
              <Hammer className="w-3.5 h-3.5 text-[#f59e0b]" />
              Builder
            </button>
          </div>
          <button
            type="button"
            onClick={onBackTitle}
            className="w-full py-1.5 text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
          >
            Return to Title
          </button>
        </div>
      </div>
    </div>
  );
}

export interface DailyResultBanner {
  medal: DailyMedal;
  streak: number;
  newlyUnlockedPaints: RewardPaint[];
}

interface ResultsModalProps {
  results: RideResults;
  dailyBanner?: DailyResultBanner | null;
  onSaveScore: (riderName: string) => void;
  onRideAgain: () => void;
  onOpenScores: () => void;
  onOpenBuilder: () => void;
  onBackTitle: () => void;
}

export function ResultsModal({
  results,
  dailyBanner = null,
  onSaveScore,
  onRideAgain,
  onOpenScores,
  onOpenBuilder,
  onBackTitle,
}: ResultsModalProps) {
  const [rider, setRider] = useState('');
  const [saved, setSaved] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = rider.trim().toUpperCase().slice(0, 12);
    if (!cleaned || saved) return;
    onSaveScore(cleaned);
    setSaved(true);
  };

  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center p-4"
      style={{ background: 'rgba(8, 13, 21, 0.76)' }}
    >
      <div
        className="w-full max-w-md rounded-xl border border-white/14 p-6 shadow-2xl"
        style={{ background: 'rgba(13, 20, 31, 0.96)' }}
        role="dialog"
        aria-label="Lap Complete"
      >
        <div className="flex items-start justify-between mb-5">
          <div>
            <p className="text-xs text-[#f59e0b] font-semibold">Lap Complete</p>
            <h2 className="font-display text-2xl font-bold text-white mt-0.5">
              {results.trackName}
            </h2>
          </div>
          <div className="font-display text-3xl font-bold text-[#f59e0b]">
            {results.grade}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 py-4 border-y border-white/10 mb-5">
          <div>
            <div className="font-mono-num text-2xl font-bold text-white">
              {results.score.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-400">Score</div>
          </div>
          <div>
            <div className="font-mono-num text-2xl font-bold text-white">
              {results.topSpeedKmh}
            </div>
            <div className="text-[11px] text-slate-400">Top km/h</div>
          </div>
          <div>
            <div className="font-mono-num text-2xl font-bold text-white">
              {results.airtimeSeconds.toFixed(1)}s
            </div>
            <div className="text-[11px] text-slate-400">Airtime</div>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-300 font-mono-num mb-5">
          <span>Peak {results.maxVerticalG.toFixed(1)}G</span>
          <span aria-hidden="true">·</span>
          <span>
            Rings {results.ringsCollected}/{results.ringsTotal}
          </span>
          <span aria-hidden="true">·</span>
          <span>{results.elapsedSeconds.toFixed(1)}s</span>
          {results.weather && results.weather !== 'clear' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-sky-300 font-semibold">
                {WEATHER_INFO[results.weather].shortLabel} {results.weatherMultiplier.toFixed(2)}×
              </span>
            </>
          )}
        </div>

        {/* New Personal Best Ghost Saved Badge */}
        {results.newBestGhost && (
          <div className="mb-4 px-3 py-2 rounded-lg border border-amber-400/35 bg-amber-500/10 flex items-center justify-center gap-2 text-xs font-semibold text-[#fbbf24]">
            <Ghost className="w-4 h-4" />
            <span>New Personal Best Ghost Saved!</span>
          </div>
        )}

        {/* Daily Challenge Medal & Reward Paint Banner */}
        {dailyBanner && (
          <div className="mb-5 rounded-lg border border-amber-400/35 bg-amber-500/10 p-3 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                <Award
                  className="w-4 h-4"
                  style={{
                    color:
                      dailyBanner.medal === 'gold'
                        ? '#fbbf24'
                        : dailyBanner.medal === 'silver'
                          ? '#cbd5e1'
                          : dailyBanner.medal === 'bronze'
                            ? '#d97706'
                            : '#94a3b8',
                  }}
                />
                {dailyBanner.medal === 'none'
                  ? 'Daily Run Complete (No Medal Yet)'
                  : `Daily ${dailyBanner.medal.charAt(0).toUpperCase() + dailyBanner.medal.slice(1)} Medal!`}
              </span>
              <span className="inline-flex items-center gap-1 font-mono-num text-amber-300">
                <Flame className="w-3.5 h-3.5" />
                {dailyBanner.streak}d
              </span>
            </div>
            {dailyBanner.newlyUnlockedPaints.length > 0 && (
              <div className="text-[11px] text-emerald-300 font-medium">
                Unlocked paint:{' '}
                {dailyBanner.newlyUnlockedPaints.map((p) => p.name).join(', ')}!
              </div>
            )}
          </div>
        )}

        {/* High Scoreboard submission form */}
        {!saved ? (
          <form onSubmit={handleSubmit} className="flex items-center gap-2 mb-5">
            <label htmlFor="rider-name" className="sr-only">
              Rider initials or name
            </label>
            <input
              id="rider-name"
              type="text"
              maxLength={12}
              placeholder="Enter initials (e.g. ACE)"
              value={rider}
              onChange={(e) => setRider(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg bg-[#1a2433] border border-white/15 text-sm text-white outline-none focus:border-[#f59e0b]"
            />
            <button
              type="submit"
              disabled={!rider.trim()}
              className="px-4 py-2 rounded-lg text-xs font-bold text-[#0e1620] bg-[#f59e0b] hover:bg-[#fbbf24] disabled:opacity-40 cursor-pointer"
            >
              Save Score
            </button>
          </form>
        ) : (
          <div className="mb-5 px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-xs text-emerald-300 font-medium text-center">
            Score recorded on the High Scoreboard.
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-start="true"
            onClick={onRideAgain}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg font-display font-bold text-sm text-[#0e1620] bg-[#f59e0b] hover:bg-[#fbbf24] cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Ride Again
          </button>
          <button
            type="button"
            onClick={onOpenScores}
            aria-label="Open high scoreboard"
            className="px-3.5 py-2.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-slate-100 cursor-pointer"
          >
            <Trophy className="w-4 h-4 text-[#f59e0b]" />
          </button>
          <button
            type="button"
            onClick={onOpenBuilder}
            aria-label="Edit track"
            title="Track Builder"
            className="px-3.5 py-2.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-slate-100 cursor-pointer"
          >
            <Hammer className="w-4 h-4 text-[#f59e0b]" />
          </button>
        </div>

        <button
          type="button"
          onClick={onBackTitle}
          className="w-full mt-2.5 py-2 rounded-lg flex items-center justify-center gap-2 text-xs font-semibold text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
        >
          <Home className="w-3.5 h-3.5 text-[#f59e0b]" />
          Return to Welcome Screen
        </button>
      </div>
    </div>
  );
}
