import { useMemo, useState } from 'react';
import type { ScoreEntry, TrackDefinition } from '../game/types';
import { filterScores, sortScores } from '../game/scoring';
import { Award, Calendar, CloudLightning, CloudSnow, Play, Trophy, X } from 'lucide-react';

interface ScoreboardModalProps {
  scores: ScoreEntry[];
  tracks: TrackDefinition[];
  initialFilter?: string;
  onClose: () => void;
  onRideTrack: (trackId: string) => void;
}

export function ScoreboardModal({
  scores,
  tracks,
  initialFilter = 'all',
  onClose,
  onRideTrack,
}: ScoreboardModalProps) {
  const [filterTrackId, setFilterTrackId] = useState<string>(initialFilter);
  const [sortBy, setSortBy] = useState<'score' | 'speed' | 'airtime'>('score');

  const rows = useMemo(() => {
    const filtered = filterScores(scores, filterTrackId);
    return sortScores(filtered, sortBy);
  }, [scores, filterTrackId, sortBy]);

  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center p-4 md:p-8"
      style={{ background: 'rgba(8, 13, 21, 0.72)' }}
    >
      <div
        className="w-full max-w-4xl max-h-[86vh] flex flex-col rounded-xl border border-white/14 shadow-2xl overflow-hidden"
        style={{ background: 'rgba(13, 20, 31, 0.96)' }}
        role="dialog"
        aria-label="High Scoreboard"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Trophy className="w-5 h-5 text-[#f59e0b]" />
            <div>
              <h2 className="font-display text-xl font-bold text-white tracking-wide">
                High Scoreboard
              </h2>
              <p className="text-xs text-slate-400">
                Top lap records across Solaris Ridge coasters
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close high scoreboard"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter & sort bar */}
        <div className="px-6 py-3 border-b border-white/8 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setFilterTrackId('all')}
              className={`px-3 py-1 text-xs font-semibold rounded cursor-pointer transition-colors ${
                filterTrackId === 'all'
                  ? 'bg-[#f59e0b] text-[#0e1620]'
                  : 'text-slate-300 hover:text-white hover:bg-white/8'
              }`}
            >
              All Tracks
            </button>
            <button
              type="button"
              onClick={() => setFilterTrackId('daily')}
              className={`inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded cursor-pointer transition-colors ${
                filterTrackId === 'daily'
                  ? 'bg-[#f59e0b] text-[#0e1620]'
                  : 'text-amber-300 hover:text-white hover:bg-white/8'
              }`}
            >
              <Calendar className="w-3 h-3" />
              Daily Challenge
            </button>
            {tracks.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterTrackId(t.id)}
                className={`px-3 py-1 text-xs font-semibold rounded cursor-pointer transition-colors ${
                  filterTrackId === t.id
                    ? 'bg-[#f59e0b] text-[#0e1620]'
                    : 'text-slate-300 hover:text-white hover:bg-white/8'
                }`}
              >
                {t.name}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 text-xs">
            <span className="text-slate-500 mr-1">Sort</span>
            {(['score', 'speed', 'airtime'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setSortBy(k)}
                className={`px-2.5 py-1 rounded capitalize cursor-pointer ${
                  sortBy === k ? 'bg-white/16 text-white font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                {k}
              </button>
            ))}
          </div>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-y-auto px-6 py-2">
          {rows.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              No scores recorded for this track yet. Ride a lap to claim first place!
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[11px] text-slate-400 border-b border-white/10">
                  <th className="py-2.5 pr-3 font-medium">Rank</th>
                  <th className="py-2.5 pr-3 font-medium">Rider</th>
                  <th className="py-2.5 pr-3 font-medium">Track</th>
                  <th className="py-2.5 pr-3 font-medium text-right">Score</th>
                  <th className="py-2.5 pr-3 font-medium text-right">Top Speed</th>
                  <th className="py-2.5 pr-3 font-medium text-right hidden sm:table-cell">Peak G</th>
                  <th className="py-2.5 pr-3 font-medium text-right hidden sm:table-cell">Airtime</th>
                  <th className="py-2.5 font-medium text-right">Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6 text-sm">
                {rows.map((row, idx) => {
                  const rankColor =
                    idx === 0
                      ? 'text-[#fbbf24]'
                      : idx === 1
                        ? 'text-slate-200'
                        : idx === 2
                          ? 'text-amber-600'
                          : 'text-slate-400';
                  return (
                    <tr key={row.id} className="hover:bg-white/4 transition-colors">
                      <td className={`py-2.5 pr-3 font-mono-num font-bold ${rankColor}`}>
                        #{idx + 1}
                      </td>
                      <td className="py-2.5 pr-3 font-display font-semibold text-white">
                        {row.rider}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300 text-xs">
                        <span className="inline-flex items-center gap-1.5">
                          <span>{row.trackName}</span>
                          {row.weather === 'rainstorm' && (
                            <span
                              title="Rainstorm (+25%)"
                              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-sky-300"
                            >
                              <CloudLightning className="w-3 h-3" />
                              Rain
                            </span>
                          )}
                          {row.weather === 'snowstorm' && (
                            <span
                              title="Snowstorm (+30%)"
                              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-blue-200"
                            >
                              <CloudSnow className="w-3 h-3" />
                              Snow
                            </span>
                          )}
                          {row.isDaily && row.dailyMedal && row.dailyMedal !== 'none' && (
                            <span
                              title={`Daily ${row.dailyMedal} medal`}
                              className="inline-flex items-center gap-0.5 text-[10px] font-semibold capitalize"
                              style={{
                                color:
                                  row.dailyMedal === 'gold'
                                    ? '#fbbf24'
                                    : row.dailyMedal === 'silver'
                                      ? '#cbd5e1'
                                      : '#d97706',
                              }}
                            >
                              <Award className="w-3 h-3" />
                              {row.dailyMedal}
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono-num font-bold text-white text-right">
                        {row.score.toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-3 font-mono-num text-slate-200 text-right">
                        {row.topSpeedKmh} km/h
                      </td>
                      <td className="py-2.5 pr-3 font-mono-num text-slate-300 text-right hidden sm:table-cell">
                        {row.peakG.toFixed(1)}G
                      </td>
                      <td className="py-2.5 pr-3 font-mono-num text-slate-300 text-right hidden sm:table-cell">
                        {row.airtimeSeconds.toFixed(1)}s
                      </td>
                      <td className="py-2.5 font-display font-bold text-[#f59e0b] text-right">
                        {row.grade}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer action */}
        <div className="px-6 py-3.5 border-t border-white/10 flex items-center justify-between">
          <span className="text-xs text-slate-400">
            Showing {rows.length} record{rows.length === 1 ? '' : 's'}
          </span>
          <button
            type="button"
            onClick={() =>
              onRideTrack(
                filterTrackId === 'all' || filterTrackId === 'daily'
                  ? tracks[0].id
                  : filterTrackId
              )
            }
            className="flex items-center gap-2 px-5 py-2 rounded-lg font-display font-bold text-sm text-[#0e1620] bg-[#f59e0b] hover:bg-[#fbbf24] cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            Ride Selected Track
          </button>
        </div>
      </div>
    </div>
  );
}
