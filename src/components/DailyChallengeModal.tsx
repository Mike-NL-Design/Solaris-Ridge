import type { DailyChallenge, DailyMedal, DailyProgress } from '../game/types';
import { formatChallengeMetric, REWARD_PAINTS } from '../game/daily';
import { WEATHER_INFO } from '../game/scoring';
import {
  Award,
  Calendar,
  Check,
  CloudLightning,
  CloudSnow,
  Flame,
  Lock,
  Play,
  Sun,
  Trophy,
  X,
} from 'lucide-react';

interface DailyChallengeModalProps {
  challenge: DailyChallenge;
  progress: DailyProgress;
  onStartDaily: () => void;
  onEquipPaint: (paintId: string) => void;
  onOpenDailyScores: () => void;
  onClose: () => void;
}

const MEDAL_STYLES: Record<Exclude<DailyMedal, 'none'>, { label: string; color: string; bg: string; border: string }> = {
  bronze: {
    label: 'Bronze',
    color: '#d97706',
    bg: 'rgba(217, 119, 6, 0.14)',
    border: 'rgba(217, 119, 6, 0.42)',
  },
  silver: {
    label: 'Silver',
    color: '#cbd5e1',
    bg: 'rgba(203, 213, 225, 0.14)',
    border: 'rgba(203, 213, 225, 0.42)',
  },
  gold: {
    label: 'Gold',
    color: '#fbbf24',
    bg: 'rgba(251, 191, 36, 0.16)',
    border: 'rgba(251, 191, 36, 0.5)',
  },
};

const MEDAL_RANK: Record<DailyMedal, number> = {
  none: 0,
  bronze: 1,
  silver: 2,
  gold: 3,
};

export function DailyChallengeModal({
  challenge,
  progress,
  onStartDaily,
  onEquipPaint,
  onOpenDailyScores,
  onClose,
}: DailyChallengeModalProps) {
  const todayRecord = progress.completedByDate[challenge.dateIso];
  const earnedMedal: DailyMedal = todayRecord?.medal ?? 'none';
  const WeatherIcon =
    challenge.weather === 'rainstorm'
      ? CloudLightning
      : challenge.weather === 'snowstorm'
        ? CloudSnow
        : Sun;
  const wInfo = WEATHER_INFO[challenge.weather];
  const skyLabel =
    challenge.timeOfDay === 'golden'
      ? 'Golden Hour'
      : challenge.timeOfDay === 'noon'
        ? 'Alpine Noon'
        : 'Twilight';

  const tiers: Array<{ key: Exclude<DailyMedal, 'none'>; target: number }> = [
    { key: 'bronze', target: challenge.bronzeTarget },
    { key: 'silver', target: challenge.silverTarget },
    { key: 'gold', target: challenge.goldTarget },
  ];

  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center p-4 md:p-6"
      style={{ background: 'rgba(8, 13, 21, 0.76)' }}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl border border-white/14 shadow-2xl overflow-hidden"
        style={{ background: 'rgba(13, 20, 31, 0.97)' }}
        role="dialog"
        aria-label="Daily Challenge"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Calendar className="w-5 h-5 text-[#f59e0b] mt-0.5 shrink-0" />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-xl font-bold text-white tracking-wide">
                  Daily Challenge
                </h2>
                <span className="font-mono-num text-xs text-slate-400">{challenge.dateIso}</span>
              </div>
              <p className="text-xs text-[#fbbf24] font-medium mt-0.5">{challenge.title}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close daily challenge"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          {/* Locked setup summary + streak counter */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2 rounded-lg border border-white/10 bg-white/4 p-3.5">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  Locked Conditions
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-sky-300">
                  <Lock className="w-3 h-3" />
                  Weather locked in run
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-white">
                <span className="font-display font-bold">{challenge.trackName}</span>
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-200">
                  <WeatherIcon className="w-3.5 h-3.5 text-sky-300" />
                  {wInfo.label}
                  {wInfo.multiplier > 1 ? ` (${wInfo.multiplier.toFixed(2)}×)` : ''}
                </span>
                <span className="text-xs text-slate-300">{skyLabel}</span>
              </div>
              <p className="text-xs text-slate-400 mt-2">
                Goal:{' '}
                <span className="text-slate-100 font-semibold">
                  {challenge.goalType === 'score' ? 'Beat Target Score' : 'Hit Top Speed Threshold'}
                </span>
                {todayRecord && (
                  <span className="ml-2 text-emerald-300 font-mono-num">
                    · Best today:{' '}
                    {formatChallengeMetric(
                      challenge.goalType,
                      challenge.goalType === 'score'
                        ? todayRecord.bestScore
                        : todayRecord.bestSpeedKmh
                    )}
                  </span>
                )}
              </p>
            </div>

            <div className="rounded-lg border border-amber-400/25 bg-amber-500/8 p-3.5 flex flex-col justify-between">
              <div className="flex items-center gap-2 text-amber-300">
                <Flame className="w-4 h-4" />
                <span className="text-xs font-semibold">Daily Streak</span>
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="font-mono-num text-3xl font-bold text-white">
                  {progress.streak}
                </span>
                <span className="text-xs text-slate-300">
                  day{progress.streak === 1 ? '' : 's'}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono-num mt-1">
                Best {progress.bestStreak} ·{' '}
                <span className="text-amber-300">{progress.totalMedals.gold}G</span>{' '}
                <span className="text-slate-200">{progress.totalMedals.silver}S</span>{' '}
                <span className="text-amber-600">{progress.totalMedals.bronze}B</span>
              </div>
            </div>
          </div>

          {/* 3 Medal Tiers */}
          <div>
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
              Medal Tiers ({challenge.goalType === 'score' ? 'Score' : 'Top Speed'})
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {tiers.map(({ key, target }) => {
                const st = MEDAL_STYLES[key];
                const reached = MEDAL_RANK[earnedMedal] >= MEDAL_RANK[key];
                return (
                  <div
                    key={key}
                    className="rounded-lg border p-3 text-center transition-colors"
                    style={{
                      background: reached ? st.bg : 'rgba(255,255,255,0.03)',
                      borderColor: reached ? st.border : 'rgba(255,255,255,0.1)',
                    }}
                  >
                    <div className="flex items-center justify-center gap-1.5 mb-1">
                      <Award className="w-4 h-4" style={{ color: st.color }} />
                      <span className="text-xs font-semibold" style={{ color: st.color }}>
                        {st.label}
                      </span>
                      {reached && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                    </div>
                    <div className="font-mono-num text-lg md:text-xl font-bold text-white">
                      {formatChallengeMetric(challenge.goalType, target)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Unlockable Reward Paints Locker */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Train & Rail Paint Rewards
              </span>
              <span className="text-[11px] text-slate-400 font-mono-num">
                {progress.unlockedPaintIds.length}/{REWARD_PAINTS.length} unlocked
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {REWARD_PAINTS.map((paint) => {
                const unlocked = progress.unlockedPaintIds.includes(paint.id);
                const equipped = progress.equippedPaintId === paint.id;
                return (
                  <button
                    key={paint.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => onEquipPaint(paint.id)}
                    className={`rounded-lg border p-2.5 text-left transition-colors ${
                      equipped
                        ? 'border-[#f59e0b] bg-[#f59e0b]/12'
                        : unlocked
                          ? 'border-white/12 bg-white/4 hover:bg-white/8 cursor-pointer'
                          : 'border-white/8 bg-white/2 opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/30"
                          style={{ background: paint.railColor }}
                        />
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/30"
                          style={{ background: paint.accentColor }}
                        />
                      </div>
                      {equipped ? (
                        <span className="text-[10px] font-bold text-[#fbbf24]">Equipped</span>
                      ) : !unlocked ? (
                        <Lock className="w-3 h-3 text-slate-400" />
                      ) : (
                        <span className="text-[10px] text-slate-300">Equip</span>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-white">{paint.name}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{paint.unlockHint}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="px-6 py-3.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onOpenDailyScores}
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
          >
            <Trophy className="w-4 h-4 text-[#f59e0b]" />
            Daily Leaderboard
          </button>

          <button
            type="button"
            onClick={onStartDaily}
            className="flex items-center gap-2 px-6 py-2.5 rounded-lg font-display font-bold text-sm text-[#0e1620] bg-[#f59e0b] hover:bg-[#fbbf24] cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            {earnedMedal === 'none' ? 'Start Daily Run' : 'Retry Daily Run'}
          </button>
        </div>
      </div>
    </div>
  );
}
