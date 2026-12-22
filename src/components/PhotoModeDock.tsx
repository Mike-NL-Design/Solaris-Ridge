import type { PhotoFilterId, SeasonMode, TimeOfDay } from '../game/types';
import { PHOTO_FILTERS } from '../game/ghost';
import {
  Camera,
  Eye,
  EyeOff,
  Flower2,
  Leaf,
  Moon,
  RotateCcw,
  Snowflake,
  Sun,
  Sunrise,
  X,
} from 'lucide-react';

interface PhotoModeDockProps {
  fov: number;
  rollDeg: number;
  filter: PhotoFilterId;
  timeOfDay: TimeOfDay;
  season: SeasonMode;
  hideUi: boolean;
  onChangeFov: (fov: number) => void;
  onChangeRoll: (rollDeg: number) => void;
  onSelectFilter: (filter: PhotoFilterId) => void;
  onSelectTimeOfDay: (tod: TimeOfDay) => void;
  onSelectSeason: (season: SeasonMode) => void;
  onToggleHideUi: () => void;
  onCapture: () => void;
  onExit: () => void;
}

export function PhotoModeDock({
  fov,
  rollDeg,
  filter,
  timeOfDay,
  season,
  hideUi,
  onChangeFov,
  onChangeRoll,
  onSelectFilter,
  onSelectTimeOfDay,
  onSelectSeason,
  onToggleHideUi,
  onCapture,
  onExit,
}: PhotoModeDockProps) {
  if (hideUi) {
    return (
      <div className="fixed bottom-4 right-4 z-20 pointer-events-auto">
        <button
          type="button"
          onClick={onToggleHideUi}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold text-slate-100 border border-white/15 cursor-pointer hover:text-white transition-colors"
          style={{ background: 'rgba(11, 17, 26, 0.72)' }}
        >
          <Eye className="w-3.5 h-3.5 text-[#f59e0b]" />
          <span>Show Controls (H)</span>
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 md:p-6">
      {/* Subtle viewfinder frame corner guides */}
      <div className="flex items-start justify-between">
        <div
          className="pointer-events-auto px-3.5 py-2 rounded-lg border border-white/12 flex items-center gap-2.5"
          style={{ background: 'rgba(11, 17, 26, 0.84)' }}
        >
          <span className="w-2 h-2 rounded-full bg-[#f59e0b]" />
          <span className="font-display text-sm font-bold tracking-wide text-white">
            Photo Mode
          </span>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            Drag to orbit · Scroll to zoom · Right-drag to pan
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleHideUi}
            title="Hide UI (H)"
            className="h-9 px-3 rounded-lg flex items-center gap-1.5 text-xs font-semibold text-slate-200 hover:text-white border border-white/12 cursor-pointer transition-colors"
            style={{ background: 'rgba(11, 17, 26, 0.84)' }}
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Hide UI</span>
          </button>
          <button
            type="button"
            onClick={onExit}
            title="Exit Photo Mode (Esc)"
            className="h-9 px-3 rounded-lg flex items-center gap-1.5 text-xs font-semibold text-slate-200 hover:text-white border border-white/12 cursor-pointer transition-colors"
            style={{ background: 'rgba(11, 17, 26, 0.84)' }}
          >
            <X className="w-4 h-4" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* Bottom floating control bar */}
      <div className="flex justify-center">
        <div
          className="pointer-events-auto w-full max-w-4xl rounded-xl border border-white/14 p-3.5 md:p-4 shadow-2xl"
          style={{ background: 'rgba(11, 17, 26, 0.90)' }}
          role="region"
          aria-label="Photo Mode controls"
        >
          <div className="grid grid-cols-1 md:grid-cols-[1.15fr_1fr_auto] gap-4 items-center">
            {/* Lens sliders: FOV + Tilt */}
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center gap-3">
                <label
                  htmlFor="photo-fov"
                  className="text-[11px] font-semibold text-slate-300 w-10 shrink-0"
                >
                  FOV
                </label>
                <input
                  id="photo-fov"
                  type="range"
                  min={24}
                  max={92}
                  step={1}
                  value={fov}
                  onChange={(e) => onChangeFov(Number(e.target.value))}
                  className="flex-1 accent-[#f59e0b] h-1.5 cursor-pointer"
                />
                <span className="font-mono-num text-[11px] text-slate-200 w-9 text-right">
                  {Math.round(fov)}°
                </span>
              </div>

              <div className="flex items-center gap-3">
                <label
                  htmlFor="photo-roll"
                  className="text-[11px] font-semibold text-slate-300 w-10 shrink-0"
                >
                  Tilt
                </label>
                <input
                  id="photo-roll"
                  type="range"
                  min={-25}
                  max={25}
                  step={1}
                  value={rollDeg}
                  onChange={(e) => onChangeRoll(Number(e.target.value))}
                  className="flex-1 accent-[#f59e0b] h-1.5 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => onChangeRoll(0)}
                  title="Reset camera tilt"
                  className="font-mono-num text-[11px] text-slate-200 hover:text-[#fbbf24] w-9 text-right inline-flex items-center justify-end gap-0.5 cursor-pointer"
                >
                  {rollDeg !== 0 ? (
                    <>
                      <span>{rollDeg > 0 ? `+${rollDeg}` : rollDeg}°</span>
                    </>
                  ) : (
                    <span>0°</span>
                  )}
                </button>
              </div>
            </div>

            {/* Filters + Quick Sky & Season */}
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {PHOTO_FILTERS.map((f) => {
                  const active = filter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => onSelectFilter(f.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#f59e0b]/22 text-[#fbbf24] border-amber-400/55'
                          : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'golden', label: 'Golden', icon: Sunrise },
                      { id: 'noon', label: 'Noon', icon: Sun },
                      { id: 'twilight', label: 'Dusk', icon: Moon },
                    ] as const
                  ).map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      title={`Time: ${label}`}
                      onClick={() => onSelectTimeOfDay(id)}
                      className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                        timeOfDay === id
                          ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
                          : 'bg-white/5 text-slate-400 border-white/10 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>

                <span className="h-4 w-px bg-white/15" aria-hidden="true" />

                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'spring', label: 'Spring', icon: Flower2, cls: 'bg-pink-500/20 text-pink-200 border-pink-400/45' },
                      { id: 'summer', label: 'Summer', icon: Sun, cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45' },
                      { id: 'autumn', label: 'Autumn', icon: Leaf, cls: 'bg-orange-500/20 text-orange-200 border-orange-400/45' },
                      { id: 'winter', label: 'Winter', icon: Snowflake, cls: 'bg-sky-400/20 text-sky-100 border-sky-300/45' },
                    ] as const
                  ).map(({ id, label, icon: Icon, cls }) => (
                    <button
                      key={id}
                      type="button"
                      title={`Season: ${label}`}
                      onClick={() => onSelectSeason(id)}
                      className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                        season === id
                          ? cls
                          : 'bg-white/5 text-slate-400 border-white/10 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>

                {(fov !== 54 || rollDeg !== 0 || filter !== 'natural') && (
                  <button
                    type="button"
                    onClick={() => {
                      onChangeFov(54);
                      onChangeRoll(0);
                      onSelectFilter('natural');
                    }}
                    title="Reset lens & filter"
                    className="ml-auto px-2 py-1 rounded-md text-[10px] font-semibold text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                )}
              </div>
            </div>

            {/* Capture PNG Action */}
            <button
              type="button"
              onClick={onCapture}
              className="w-full md:w-auto px-5 py-3 rounded-lg font-display font-bold text-sm text-[#0e1620] bg-[#f59e0b] hover:bg-[#fbbf24] flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-lg shrink-0"
            >
              <Camera className="w-4 h-4" />
              <span>Save PNG</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
