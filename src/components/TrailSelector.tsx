import type { TrailColorId, TrailConfig, TrailStyleId } from '../game/types';
import { TRAIL_COLORS, TRAIL_STYLES } from '../game/trails';
import { Ban, Flame, Snowflake, Sparkles, Wind } from 'lucide-react';

interface TrailSelectorProps {
  config: TrailConfig;
  onChange: (patch: Partial<TrailConfig>) => void;
  compact?: boolean;
}

function getTrailIcon(id: TrailStyleId) {
  switch (id) {
    case 'none':
      return Ban;
    case 'neon_sparks':
      return Sparkles;
    case 'smoke_flare':
      return Wind;
    case 'comet_plasma':
      return Flame;
    case 'frost_mist':
      return Snowflake;
  }
}

export function TrailSelector({ config, onChange, compact = false }: TrailSelectorProps) {
  const handleStyle = (style: TrailStyleId) => {
    onChange({ style });
  };

  const handleColor = (color: TrailColorId) => {
    onChange({ color });
  };

  return (
    <div
      className={
        compact
          ? 'text-left'
          : 'w-64 rounded-xl border border-white/14 p-3.5 text-left shadow-xl'
      }
      style={compact ? undefined : { background: 'rgba(11, 17, 26, 0.94)' }}
    >
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[11px] font-medium text-slate-400">Cart Trail</span>
        <span className="text-[10px] font-mono-num text-slate-500">
          {TRAIL_STYLES.find((s) => s.id === config.style)?.label}
        </span>
      </div>

      <div className="grid grid-cols-5 gap-1 mb-2.5">
        {TRAIL_STYLES.map((style) => {
          const Icon = getTrailIcon(style.id);
          const active = config.style === style.id;
          return (
            <button
              key={style.id}
              type="button"
              title={style.hint}
              onClick={() => handleStyle(style.id)}
              className={`flex flex-col items-center gap-0.5 py-1.5 px-1 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#f59e0b]/20 text-[#fbbf24] border-amber-400/50'
                  : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{style.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {config.style !== 'none' && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-400">Color</span>
          <div className="flex items-center gap-1.5">
            {TRAIL_COLORS.map((c) => {
              const active = config.color === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-label={`Trail color: ${c.label}`}
                  title={c.label}
                  onClick={() => handleColor(c.id)}
                  className={`w-5 h-5 rounded-full transition-transform cursor-pointer border-2 ${
                    active
                      ? 'scale-110 border-white shadow-sm'
                      : 'border-white/25 hover:scale-105'
                  }`}
                  style={{ background: c.swatch }}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
