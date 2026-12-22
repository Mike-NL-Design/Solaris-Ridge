import { useState } from 'react';
import type {
  AudioMix,
  CameraMode,
  DailyChallenge,
  LiveTelemetry,
  SeasonMode,
  TrailConfig,
  WeatherMode,
} from '../game/types';
import { formatChallengeMetric } from '../game/daily';
import { SEASON_INFO } from '../game/seasons';
import { WEATHER_INFO } from '../game/scoring';
import {
  Aperture,
  Award,
  Camera,
  CloudLightning,
  CloudSnow,
  Flower2,
  Ghost,
  Hammer,
  Home,
  Leaf,
  Lock,
  Pause,
  RotateCcw,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AudioMixerPanel } from './AudioMixerPanel';
import { TrailSelector } from './TrailSelector';

interface RideHudProps {
  telemetry: LiveTelemetry;
  trackName: string;
  weather: WeatherMode;
  season: SeasonMode;
  audioMix: AudioMix;
  muted: boolean;
  dailyChallenge?: DailyChallenge | null;
  weatherLocked?: boolean;
  ghostEnabled?: boolean;
  trailConfig: TrailConfig;
  onToggleMute: () => void;
  onChangeAudioMix: (mix: AudioMix) => void;
  onChangeTrailConfig: (patch: Partial<TrailConfig>) => void;
  onCycleWeather: () => void;
  onCycleSeason: () => void;
  onToggleGhost: () => void;
  onOpenPhotoMode: () => void;
  onPause: () => void;
  onRestart: () => void;
  onCycleCamera: () => void;
  onOpenBuilder: () => void;
  onBackTitle: () => void;
}

const CAM_LABELS: Record<CameraMode, string> = {
  chase: 'Chase',
  first_person: 'Wagon Seat',
  cinematic: 'Trackside',
  overview: 'Drone',
};

export function RideHud({
  telemetry,
  trackName,
  weather,
  season,
  audioMix,
  muted,
  dailyChallenge = null,
  weatherLocked = false,
  ghostEnabled = true,
  trailConfig,
  onToggleMute,
  onChangeAudioMix,
  onChangeTrailConfig,
  onCycleWeather,
  onCycleSeason,
  onToggleGhost,
  onOpenPhotoMode,
  onPause,
  onRestart,
  onCycleCamera,
  onOpenBuilder,
  onBackTitle,
}: RideHudProps) {
  const [mixerOpen, setMixerOpen] = useState(false);
  const [trailOpen, setTrailOpen] = useState(false);

  const gColor = telemetry.gWarning
    ? '#ef4444'
    : telemetry.verticalG < 0.45
      ? '#38bdf8'
      : '#f59e0b';

  const WeatherIcon =
    weather === 'rainstorm' ? CloudLightning : weather === 'snowstorm' ? CloudSnow : Sun;
  const wInfo = WEATHER_INFO[weather];

  const SeasonIcon =
    season === 'spring'
      ? Flower2
      : season === 'autumn'
        ? Leaf
        : season === 'winter'
          ? Snowflake
          : Sun;
  const sInfo = SEASON_INFO[season];

  let dailyNextLabel: string | null = null;
  let dailyMedalColor = '#94a3b8';
  if (dailyChallenge) {
    const val = dailyChallenge.goalType === 'score' ? telemetry.score : telemetry.speedKmh;
    if (val >= dailyChallenge.goldTarget) {
      dailyNextLabel = 'Gold Hit!';
      dailyMedalColor = '#fbbf24';
    } else if (val >= dailyChallenge.silverTarget) {
      dailyNextLabel = `Gold ${formatChallengeMetric(dailyChallenge.goalType, dailyChallenge.goldTarget)}`;
      dailyMedalColor = '#cbd5e1';
    } else if (val >= dailyChallenge.bronzeTarget) {
      dailyNextLabel = `Silver ${formatChallengeMetric(dailyChallenge.goalType, dailyChallenge.silverTarget)}`;
      dailyMedalColor = '#d97706';
    } else {
      dailyNextLabel = `Bronze ${formatChallengeMetric(dailyChallenge.goalType, dailyChallenge.bronzeTarget)}`;
      dailyMedalColor = '#94a3b8';
    }
  }

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-6">
      {/* Top row: Score/Combo (Left) + Utility controls (Right) */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-left Score & Track cluster */}
        <div
          className="px-4 py-2.5 rounded-lg border border-white/12"
          style={{ background: 'rgba(11, 17, 26, 0.78)' }}
        >
          <div className="flex items-baseline gap-3">
            <span className="font-mono-num text-3xl md:text-4xl font-bold leading-none text-white hud-text-shadow">
              {telemetry.score.toLocaleString()}
            </span>
            {telemetry.combo > 1 && (
              <span className="font-display text-lg font-bold text-[#f59e0b]">
                {telemetry.combo}x
              </span>
            )}
            {wInfo.multiplier > 1 && (
              <span className="font-mono-num text-xs font-semibold text-sky-300">
                {wInfo.shortLabel} {wInfo.multiplier.toFixed(2)}×
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-300 font-mono-num">
            <span>{trackName}</span>
            <span aria-hidden="true">·</span>
            <span>
              Rings {telemetry.ringsCollected}/{telemetry.ringsTotal}
            </span>
            <span aria-hidden="true">·</span>
            <span>{Math.round(telemetry.progress * 100)}%</span>
          </div>
          {/* Thin lap progress bar */}
          <div className="mt-1.5 h-1 w-48 bg-white/15 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#f59e0b] transition-transform duration-75 origin-left"
              style={{ transform: `scaleX(${Math.max(0.01, telemetry.progress)})` }}
            />
          </div>
          {dailyChallenge && dailyNextLabel && (
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-mono-num">
              <Award className="w-3.5 h-3.5 shrink-0" style={{ color: dailyMedalColor }} />
              <span className="text-slate-200">Daily</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span style={{ color: dailyMedalColor }} className="font-semibold">
                {dailyNextLabel}
              </span>
            </div>
          )}
          {telemetry.ghostActive && telemetry.ghostDeltaM !== null && (
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-mono-num">
              <Ghost
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: telemetry.ghostKind === 'pb' ? '#fbbf24' : '#38bdf8' }}
              />
              <span
                className="font-semibold"
                style={{
                  color:
                    telemetry.ghostDeltaM >= 0
                      ? '#34d399'
                      : telemetry.ghostKind === 'pb'
                        ? '#fbbf24'
                        : '#38bdf8',
                }}
              >
                {telemetry.ghostDeltaM >= 0 ? '+' : ''}
                {Math.round(telemetry.ghostDeltaM)}m
              </span>
              <span className="text-slate-400">
                vs {telemetry.ghostKind === 'pb' ? 'PB' : 'Pace'}
              </span>
            </div>
          )}
        </div>

        {/* Center transient thrill callout */}
        {telemetry.activeCallout && (
          <div className="hidden md:block pt-2 font-display text-xl font-bold tracking-wide text-[#fbbf24] hud-text-shadow">
            {telemetry.activeCallout}
          </div>
        )}

        {/* Top-right compact utility icon buttons + collapsible mixer popover */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              aria-label={`Season: ${sInfo.label}. Click to cycle`}
              title={`Season: ${sInfo.hint} (L)`}
              onClick={(e) => {
                e.currentTarget.blur();
                onCycleSeason();
              }}
              className="h-9 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-semibold text-slate-100 hover:text-white border border-white/12 cursor-pointer transition-colors"
              style={{ background: 'rgba(11, 17, 26, 0.78)' }}
            >
              <SeasonIcon className="w-4 h-4" style={{ color: sInfo.swatch }} />
              <span className="hidden sm:inline">{sInfo.label}</span>
            </button>
            <button
              type="button"
              tabIndex={-1}
              disabled={weatherLocked}
              aria-label={
                weatherLocked
                  ? `Weather locked to ${wInfo.label} for Daily Challenge`
                  : `Weather: ${wInfo.label}. Click to cycle`
              }
              title={
                weatherLocked
                  ? `Daily Challenge: Weather locked to ${wInfo.label}`
                  : `Weather: ${wInfo.hint} (V)`
              }
              onClick={(e) => {
                e.currentTarget.blur();
                if (!weatherLocked) onCycleWeather();
              }}
              className={`h-9 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-semibold border transition-colors ${
                weatherLocked
                  ? 'text-slate-300 border-amber-400/30 cursor-not-allowed opacity-85'
                  : weather === 'clear'
                    ? 'text-slate-200 hover:text-white border-white/12 cursor-pointer'
                    : 'text-sky-200 border-sky-400/40 cursor-pointer'
              }`}
              style={{ background: 'rgba(11, 17, 26, 0.78)' }}
            >
              <WeatherIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{wInfo.shortLabel}</span>
              {weatherLocked && <Lock className="w-3 h-3 text-amber-300" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={ghostEnabled ? 'Hide ghost replay' : 'Show ghost replay'}
              title={`Ghost Replay: ${ghostEnabled ? 'On' : 'Off'} (G)`}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleGhost();
              }}
              className={`w-9 h-9 rounded-lg flex items-center justify-center border cursor-pointer transition-colors ${
                ghostEnabled
                  ? telemetry.ghostKind === 'pb'
                    ? 'text-[#fbbf24] border-amber-400/45'
                    : 'text-sky-300 border-sky-400/45'
                  : 'text-slate-400 hover:text-white border-white/12'
              }`}
              style={{ background: 'rgba(11, 17, 26, 0.78)' }}
            >
              <Ghost className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Enter photo mode"
              title="Photo Mode (F)"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenPhotoMode();
              }}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-200 hover:text-[#fbbf24] border border-white/12 cursor-pointer transition-colors"
              style={{ background: 'rgba(11, 17, 26, 0.78)' }}
            >
              <Aperture className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Open track builder"
              title="Track Builder (B)"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenBuilder();
              }}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-200 hover:text-white border border-white/12 cursor-pointer transition-colors"
              style={{ background: 'rgba(11, 17, 26, 0.78)' }}
            >
              <Hammer className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Cart trail options"
              title="Cart Trail (T cycles style)"
              onClick={(e) => {
                e.currentTarget.blur();
                setMixerOpen(false);
                setTrailOpen((v) => !v);
              }}
              className={`w-9 h-9 rounded-lg flex items-center justify-center border cursor-pointer transition-colors ${
                trailOpen || trailConfig.style !== 'none'
                  ? 'text-[#fbbf24] border-amber-400/45'
                  : 'text-slate-200 hover:text-white border-white/12'
              }`}
              style={{ background: 'rgba(11, 17, 26, 0.78)' }}
            >
              <Sparkles className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Audio mixer"
              title="Audio Mixer"
              onClick={(e) => {
                e.currentTarget.blur();
                setTrailOpen(false);
                setMixerOpen((v) => !v);
              }}
              className={`w-9 h-9 rounded-lg flex items-center justify-center border cursor-pointer transition-colors ${
                mixerOpen
                  ? 'text-[#fbbf24] border-amber-400/45'
                  : 'text-slate-200 hover:text-white border-white/12'
              }`}
              style={{ background: 'rgba(11, 17, 26, 0.78)' }}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              title="Mute (M)"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-200 hover:text-white border border-white/12 cursor-pointer transition-colors"
              style={{ background: 'rgba(11, 17, 26, 0.78)' }}
            >
              {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Restart ride"
              title="Restart (R)"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-200 hover:text-white border border-white/12 cursor-pointer transition-colors"
              style={{ background: 'rgba(11, 17, 26, 0.78)' }}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause ride"
              title="Pause (Esc)"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-200 hover:text-white border border-white/12 cursor-pointer transition-colors"
              style={{ background: 'rgba(11, 17, 26, 0.78)' }}
            >
              <Pause className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Return to welcome screen"
              title="Welcome Screen"
              onClick={(e) => {
                e.currentTarget.blur();
                onBackTitle();
              }}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-200 hover:text-white border border-white/12 cursor-pointer transition-colors"
              style={{ background: 'rgba(11, 17, 26, 0.78)' }}
            >
              <Home className="w-4 h-4" />
            </button>
          </div>

          {trailOpen && (
            <TrailSelector config={trailConfig} onChange={onChangeTrailConfig} />
          )}

          {mixerOpen && (
            <AudioMixerPanel
              mix={audioMix}
              muted={muted}
              onChangeMix={onChangeAudioMix}
              onToggleMute={onToggleMute}
            />
          )}
        </div>
      </div>

      {/* Bottom row: Speed/G/Boost gauge (Left) + Camera switch (Right) */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-left Speedometer & Boost */}
        <div
          className="px-4 py-3 rounded-lg border border-white/12 min-w-[230px]"
          style={{ background: 'rgba(11, 17, 26, 0.78)' }}
        >
          <div className="flex items-end gap-5">
            <div>
              <div className="font-mono-num text-4xl font-bold leading-none text-white">
                {telemetry.speedKmh}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">km/h</div>
            </div>
            <div>
              <div
                className="font-mono-num text-2xl font-bold leading-none"
                style={{ color: gColor }}
              >
                {telemetry.verticalG.toFixed(1)}G
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                {telemetry.airtimeActive ? 'Airtime' : telemetry.carving ? 'Carve' : 'Vert G'}
              </div>
            </div>
            <div>
              <div className="font-mono-num text-2xl font-bold leading-none text-slate-200">
                {telemetry.altitudeM}m
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Alt</div>
            </div>
          </div>

          {/* Boost Charge Bar */}
          <div className="mt-2.5 flex items-center gap-2">
            <span className="text-[11px] font-semibold text-cyan-300 whitespace-nowrap">Boost</span>
            <div className="flex-1 h-1.5 bg-white/15 rounded-full overflow-hidden">
              <div
                className="h-full transition-transform duration-75 origin-left"
                style={{
                  width: '100%',
                  background: telemetry.boosting ? '#38bdf8' : '#06b6d4',
                  transform: `scaleX(${Math.max(0.01, telemetry.boostCharge / 100)})`,
                }}
              />
            </div>
            <span className="font-mono-num text-[11px] text-slate-300 w-8 text-right">
              {telemetry.boostCharge}%
            </span>
          </div>
        </div>

        {/* Bottom-right Camera switcher & hint */}
        <div className="pointer-events-auto flex flex-col items-end gap-1.5">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-100 hover:text-white border border-white/15 cursor-pointer transition-colors"
            style={{ background: 'rgba(11, 17, 26, 0.82)' }}
          >
            <Camera className="w-4 h-4 text-[#f59e0b]" />
            <span>{CAM_LABELS[telemetry.cameraMode]} (C)</span>
          </button>
          <span className="text-[11px] text-slate-200/80 hud-text-shadow">
            Space Boost · F Photo · G Ghost · T Trail · L Season · V Weather
          </span>
        </div>
      </div>
    </div>
  );
}
