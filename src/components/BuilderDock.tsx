import { useState } from 'react';
import type {
  BuilderPieceId,
  SegmentType,
  TrackAnalysis,
  TrackDefinition,
  TrackNode,
} from '../game/types';
import { BUILDER_PIECES } from '../game/trackMath';
import {
  ChevronDown,
  ChevronUp,
  Play,
  Plus,
  Save,
  Trash2,
  Undo2,
  AlertTriangle,
  Link2,
} from 'lucide-react';

interface BuilderDockProps {
  track: TrackDefinition;
  analysis: TrackAnalysis;
  selectedNodeId: string | null;
  customTracks: TrackDefinition[];
  allTracks: TrackDefinition[];
  onLoadTrack: (track: TrackDefinition) => void;
  onUpdateTrackMeta: (name: string, railColor: string, accentColor: string) => void;
  onAppendPiece: (piece: BuilderPieceId) => void;
  onUndoNode: () => void;
  onToggleClosed: () => void;
  onUpdateNode: (nodeId: string, patch: Partial<TrackNode>) => void;
  onDeleteNode: (nodeId: string) => void;
  onSaveCustomTrack: () => void;
  onDeleteCustomTrack: (id: string) => void;
  onTestRide: () => void;
  onBackTitle: () => void;
}

const RAIL_SWATCHES = ['#c8342b', '#0284c7', '#d97706', '#059669', '#7c3aed', '#e11d48'];

export function BuilderDock({
  track,
  analysis,
  selectedNodeId,
  customTracks,
  allTracks,
  onLoadTrack,
  onUpdateTrackMeta,
  onAppendPiece,
  onUndoNode,
  onToggleClosed,
  onUpdateNode,
  onDeleteNode,
  onSaveCustomTrack,
  onDeleteCustomTrack,
  onTestRide,
  onBackTitle,
}: BuilderDockProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [tab, setTab] = useState<'pieces' | 'node' | 'tracks'>('pieces');

  const selectedNode = track.nodes.find((n) => n.id === selectedNodeId) ?? null;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4">
      {/* Top minimal builder status strip */}
      <div className="flex items-start justify-between gap-4">
        <div
          className="pointer-events-auto px-4 py-2.5 rounded-lg border border-white/12 flex flex-wrap items-center gap-4"
          style={{ background: 'rgba(11, 17, 26, 0.86)' }}
        >
          <div>
            <input
              type="text"
              value={track.name}
              aria-label="Track name"
              onChange={(e) => onUpdateTrackMeta(e.target.value, track.railColor, track.accentColor)}
              className="bg-transparent font-display font-bold text-base text-white border-b border-transparent focus:border-[#f59e0b] outline-none w-44"
            />
            <div className="text-[11px] text-slate-300 font-mono-num flex items-center gap-2 mt-0.5">
              <span>{analysis.lengthMeters}m</span>
              <span aria-hidden="true">·</span>
              <span>{analysis.maxHeightMeters}m peak</span>
              <span aria-hidden="true">·</span>
              <span>{analysis.estimatedTopSpeedKmh} km/h</span>
              <span aria-hidden="true">·</span>
              <span>{analysis.inversionCount} loops</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#f59e0b] font-semibold">Grade {analysis.grade}</span>
            </div>
          </div>

          <div className="h-7 w-px bg-white/12 hidden sm:block" />

          <div className="hidden sm:flex items-center gap-4 text-[11px] font-mono-num">
            <div>
              <span className="text-slate-400">Excite </span>
              <span className="text-emerald-400 font-semibold">{analysis.excitement.toFixed(1)}</span>
            </div>
            <div>
              <span className="text-slate-400">Intensity </span>
              <span className="text-amber-400 font-semibold">{analysis.intensity.toFixed(1)}</span>
            </div>
            <div>
              <span className="text-slate-400">Comfort </span>
              <span className="text-sky-400 font-semibold">{analysis.comfort.toFixed(1)}</span>
            </div>
          </div>
        </div>

        {/* Top-right Test Ride & Exit */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onBackTitle}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-200 hover:text-white border border-white/15 cursor-pointer"
            style={{ background: 'rgba(11, 17, 26, 0.86)' }}
          >
            Title
          </button>
          <button
            type="button"
            onClick={onSaveCustomTrack}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-100 hover:text-white border border-white/15 cursor-pointer"
            style={{ background: 'rgba(11, 17, 26, 0.86)' }}
          >
            <Save className="w-3.5 h-3.5 text-[#f59e0b]" />
            Save
          </button>
          <button
            type="button"
            data-start="true"
            onClick={onTestRide}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-display font-bold text-[#0e1620] bg-[#f59e0b] hover:bg-[#fbbf24] cursor-pointer shadow-lg"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Test Ride
          </button>
        </div>
      </div>

      {/* Unified Collapsible Bottom Control Dock */}
      <div className="self-center w-full max-w-[940px] flex flex-col items-center pointer-events-none">
        {analysis.warnings.length > 0 && !collapsed && (
          <div className="pointer-events-none mb-2">
            <div
              className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg border border-amber-400/40 text-xs text-amber-200"
              style={{ background: 'rgba(20, 16, 8, 0.9)' }}
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{analysis.warnings[0]}</span>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="pointer-events-auto mb-1.5 flex items-center gap-1.5 px-3 py-1 rounded-t-md rounded-b-sm text-[11px] font-semibold text-slate-200 border border-white/12 cursor-pointer"
          style={{ background: 'rgba(11, 17, 26, 0.88)' }}
        >
          {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{collapsed ? 'Show Builder' : 'Hide Builder'}</span>
        </button>

        {!collapsed && (
          <div
            className="pointer-events-auto w-full rounded-xl border border-white/14 p-3 shadow-2xl"
            style={{ background: 'rgba(11, 17, 26, 0.92)' }}
          >
            {/* Dock header tabs + quick actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/10">
              <div className="flex items-center gap-1 bg-white/6 p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTab('pieces')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                    tab === 'pieces' ? 'bg-[#f59e0b] text-[#0e1620]' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Add Pieces
                </button>
                <button
                  type="button"
                  onClick={() => setTab('node')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                    tab === 'node' ? 'bg-[#f59e0b] text-[#0e1620]' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Edit Node
                </button>
                <button
                  type="button"
                  onClick={() => setTab('tracks')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                    tab === 'tracks' ? 'bg-[#f59e0b] text-[#0e1620]' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Tracks &amp; Paint
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onUndoNode}
                  disabled={track.nodes.length <= 2}
                  className="flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium text-slate-200 hover:text-white hover:bg-white/10 disabled:opacity-40 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  Undo
                </button>
                <button
                  type="button"
                  onClick={onToggleClosed}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold cursor-pointer transition-colors ${
                    track.closed
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20 border border-white/15'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  {track.closed ? 'Closed Loop' : 'Close Loop'}
                </button>
              </div>
            </div>

            {/* Tab content */}
            {tab === 'pieces' && (
              <div className="pt-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {BUILDER_PIECES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onAppendPiece(p.id)}
                    className="shrink-0 flex flex-col items-start px-3 py-2 rounded-lg bg-white/6 hover:bg-white/14 border border-white/10 hover:border-[#f59e0b]/60 transition-colors cursor-pointer min-w-[94px]"
                  >
                    <div className="flex items-center gap-1 text-xs font-semibold text-white whitespace-nowrap">
                      <Plus className="w-3 h-3 text-[#f59e0b]" />
                      {p.label}
                    </div>
                    <span className="text-[10px] text-slate-400 mt-0.5 whitespace-nowrap">
                      {p.shortHint}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {tab === 'node' && (
              <div className="pt-2.5">
                {!selectedNode ? (
                  <p className="text-xs text-slate-300 py-2">
                    Click any glowing sphere on the 3D track above to adjust its height, banking angle, segment type, or thrill ring.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-400">Height</span>
                        <span className="font-mono-num text-white">{selectedNode.y.toFixed(1)}m</span>
                      </div>
                      <input
                        type="range"
                        min={4}
                        max={86}
                        step={0.5}
                        value={selectedNode.y}
                        onChange={(e) => onUpdateNode(selectedNode.id, { y: Number(e.target.value) })}
                        className="coaster-slider w-full"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-400">Bank Angle</span>
                        <span className="font-mono-num text-white">{selectedNode.bankDeg}°</span>
                      </div>
                      <input
                        type="range"
                        min={-85}
                        max={85}
                        step={1}
                        value={selectedNode.bankDeg}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, { bankDeg: Number(e.target.value) })
                        }
                        className="coaster-slider w-full"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-400 block mb-1">Segment Type</label>
                      <select
                        value={selectedNode.segmentType}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            segmentType: e.target.value as SegmentType,
                          })
                        }
                        className="w-full bg-[#1a2433] text-xs text-white rounded px-2 py-1.5 border border-white/15 outline-none"
                      >
                        <option value="normal">Steel Track</option>
                        <option value="lift">Chain Lift</option>
                        <option value="boost">LIM Boost</option>
                        <option value="brake">Brake Run</option>
                        <option value="station">Station</option>
                      </select>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateNode(selectedNode.id, { hasRing: !selectedNode.hasRing })
                        }
                        className={`px-3 py-1.5 rounded text-xs font-semibold cursor-pointer ${
                          selectedNode.hasRing
                            ? 'bg-amber-500/25 text-amber-300 border border-amber-400/40'
                            : 'bg-white/10 text-slate-200 border border-white/15'
                        }`}
                      >
                        {selectedNode.hasRing ? 'Ring On' : 'Add Ring'}
                      </button>
                      <button
                        type="button"
                        aria-label="Delete selected node"
                        disabled={track.nodes.length <= 3}
                        onClick={() => onDeleteNode(selectedNode.id)}
                        className="p-1.5 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 border border-rose-400/25 disabled:opacity-35 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'tracks' && (
              <div className="pt-2.5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  {allTracks.map((t) => (
                    <div key={t.id} className="flex items-center">
                      <button
                        type="button"
                        onClick={() => onLoadTrack(t)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer transition-colors ${
                          t.id === track.id
                            ? 'bg-[#f59e0b] text-[#0e1620]'
                            : 'bg-white/8 text-slate-200 hover:bg-white/16 border border-white/10'
                        }`}
                      >
                        {t.name}
                      </button>
                      {customTracks.some((ct) => ct.id === t.id) && (
                        <button
                          type="button"
                          aria-label={`Delete ${t.name}`}
                          onClick={() => onDeleteCustomTrack(t.id)}
                          className="ml-0.5 p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-400">Rail Paint</span>
                  {RAIL_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Paint track ${hex}`}
                      onClick={() => onUpdateTrackMeta(track.name, hex, hex)}
                      className={`w-5 h-5 rounded-full cursor-pointer border-2 transition-transform hover:scale-110 ${
                        track.railColor === hex ? 'border-white' : 'border-transparent'
                      }`}
                      style={{ background: hex }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
