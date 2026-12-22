import type { AudioMix } from '../game/types';
import { Volume2, VolumeX } from 'lucide-react';

interface AudioMixerPanelProps {
  mix: AudioMix;
  muted: boolean;
  onChangeMix: (next: AudioMix) => void;
  onToggleMute: () => void;
  compact?: boolean;
}

const CHANNELS: Array<{ key: keyof AudioMix; label: string }> = [
  { key: 'master', label: 'Master' },
  { key: 'ride', label: 'Ride' },
  { key: 'weather', label: 'Weather' },
  { key: 'music', label: 'Music' },
];

export function AudioMixerPanel({
  mix,
  muted,
  onChangeMix,
  onToggleMute,
  compact = false,
}: AudioMixerPanelProps) {
  return (
    <div
      className={`${compact ? 'w-full' : 'w-64'} rounded-lg border border-white/14 p-3.5 text-left shadow-xl`}
      style={{ background: 'rgba(11, 17, 26, 0.94)' }}
    >
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-semibold text-white tracking-wide">Audio Mixer</span>
        <button
          type="button"
          onClick={onToggleMute}
          className="flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded bg-white/8 hover:bg-white/14 text-slate-200 cursor-pointer"
        >
          {muted ? (
            <>
              <VolumeX className="w-3.5 h-3.5 text-rose-400" />
              Muted
            </>
          ) : (
            <>
              <Volume2 className="w-3.5 h-3.5 text-[#f59e0b]" />
              Active
            </>
          )}
        </button>
      </div>

      <div className="space-y-2.5">
        {CHANNELS.map(({ key, label }) => {
          const pct = Math.round(mix[key] * 100);
          return (
            <label key={key} className="block">
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-slate-300">{label}</span>
                <span className="font-mono-num text-slate-400">{pct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={pct}
                aria-label={`${label} volume`}
                onChange={(e) =>
                  onChangeMix({
                    ...mix,
                    [key]: Number(e.target.value) / 100,
                  })
                }
                className="coaster-slider w-full"
              />
            </label>
          );
        })}
      </div>
    </div>
  );
}
