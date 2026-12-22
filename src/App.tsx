import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CoasterEngine } from './game/coasterEngine';
import {
  analyzeTrack,
  appendBuilderPiece,
  getPresetTracks,
} from './game/trackMath';
import {
  loadAudioMix,
  loadCustomTracks,
  loadScores,
  saveAudioMix,
  saveCustomTracks,
  saveScore,
} from './game/scoring';
import {
  applyDailyResult,
  applyPaintToTrack,
  getDailyChallengeForDate,
  getTodayDateKey,
  loadDailyProgress,
  saveDailyProgress,
} from './game/daily';
import { loadSeason, saveSeason, SEASON_ORDER } from './game/seasons';
import type {
  AudioMix,
  BuilderPieceId,
  DailyProgress,
  GameMode,
  LiveTelemetry,
  RideResults,
  ScoreEntry,
  SeasonMode,
  TimeOfDay,
  TrackDefinition,
  TrackNode,
  WeatherMode,
} from './game/types';
import { TitleOverlay } from './components/TitleOverlay';
import { RideHud } from './components/RideHud';
import { BuilderDock } from './components/BuilderDock';
import { ScoreboardModal } from './components/ScoreboardModal';
import { DailyChallengeModal } from './components/DailyChallengeModal';
import { PauseModal, ResultsModal, type DailyResultBanner } from './components/StatusModal';

const WEATHER_ORDER: WeatherMode[] = ['clear', 'rainstorm', 'snowstorm'];

const INITIAL_TELEMETRY: LiveTelemetry = {
  speedKmh: 0,
  altitudeM: 8,
  verticalG: 1,
  lateralG: 0,
  progress: 0,
  score: 0,
  combo: 1,
  boostCharge: 100,
  boosting: false,
  braking: false,
  airtimeActive: false,
  carving: false,
  gWarning: false,
  ringsCollected: 0,
  ringsTotal: 5,
  segmentType: 'station',
  elapsedSeconds: 0,
  cameraMode: 'first_person',
  activeCallout: null,
  weather: 'clear',
  weatherMultiplier: 1,
  windGust: 0,
};

export default function App() {
  const presets = useMemo(() => getPresetTracks(), []);
  const [customTracks, setCustomTracks] = useState<TrackDefinition[]>(() => loadCustomTracks());
  const allTracks = useMemo(() => [...presets, ...customTracks], [presets, customTracks]);

  const dailyChallenge = useMemo(() => getDailyChallengeForDate(getTodayDateKey()), []);
  const [dailyProgress, setDailyProgress] = useState<DailyProgress>(() => loadDailyProgress());
  const [dailyModalOpen, setDailyModalOpen] = useState(false);
  const [isDailyRun, setIsDailyRun] = useState(false);
  const [dailyBanner, setDailyBanner] = useState<DailyResultBanner | null>(null);
  const [scoreInitialFilter, setScoreInitialFilter] = useState<string>('all');

  const [activeTrack, setActiveTrack] = useState<TrackDefinition>(presets[0]);
  const [mode, setMode] = useState<GameMode>(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('autostart=1')) {
      return 'playing';
    }
    return 'title';
  });
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('golden');
  const [weather, setWeather] = useState<WeatherMode>('clear');
  const [season, setSeason] = useState<SeasonMode>(() => loadSeason());
  const [audioMix, setAudioMix] = useState<AudioMix>(() => loadAudioMix());
  const [telemetry, setTelemetry] = useState<LiveTelemetry>(INITIAL_TELEMETRY);
  const [results, setResults] = useState<RideResults | null>(null);
  const [scores, setScores] = useState<ScoreEntry[]>(() => loadScores());
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CoasterEngine | null>(null);
  const modeRef = useRef<GameMode>(mode);
  const isDailyRunRef = useRef(isDailyRun);
  const dailyProgressRef = useRef(dailyProgress);
  const prevNonScoreModeRef = useRef<GameMode>('title');

  modeRef.current = mode;
  isDailyRunRef.current = isDailyRun;
  dailyProgressRef.current = dailyProgress;

  // Mirror state machine to document.body.dataset.state for testability
  useEffect(() => {
    document.body.dataset.state = mode;
  }, [mode]);

  const analysis = useMemo(() => analyzeTrack(activeTrack), [activeTrack]);
  const todayMedal = dailyProgress.completedByDate[dailyChallenge.dateIso]?.medal ?? 'none';

  // Mount Three.js WebGLRenderer once in isolated container ref
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const initialPainted = applyPaintToTrack(activeTrack, dailyProgress.equippedPaintId);
    const engine = new CoasterEngine(
      el,
      initialPainted,
      {
        onTelemetry: (t) => setTelemetry(t),
        onLapComplete: (res) => {
          if (isDailyRunRef.current) {
            const outcome = applyDailyResult(
              dailyProgressRef.current,
              dailyChallenge,
              res.score,
              res.topSpeedKmh
            );
            setDailyProgress(outcome.next);
            saveDailyProgress(outcome.next);
            setDailyBanner({
              medal: outcome.medal,
              streak: outcome.next.streak,
              newlyUnlockedPaints: outcome.newlyUnlockedPaints,
            });
            setResults({
              ...res,
              isDaily: true,
              dailyDate: dailyChallenge.dateIso,
              dailyMedal: outcome.medal,
            });
          } else {
            setDailyBanner(null);
            setResults(res);
          }
          setMode('gameover');
        },
        onSelectNode: (nodeId) => setSelectedNodeId(nodeId),
      },
      season
    );
    engineRef.current = engine;
    engine.setAudioMix(audioMix);

    if (window.location.search.includes('autostart=1')) {
      engine.setMode('playing');
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchMode = useCallback((next: GameMode) => {
    if (next === 'scores') {
      prevNonScoreModeRef.current = modeRef.current === 'scores' ? 'title' : modeRef.current;
    }
    if (next === 'title' || next === 'builder') {
      setIsDailyRun(false);
    }
    setMode(next);
    engineRef.current?.setMode(next);
  }, []);

  const selectAndLoadTrack = useCallback(
    (track: TrackDefinition, rebuildScenery = false, paintOverride?: string) => {
      const paintId = paintOverride ?? dailyProgressRef.current.equippedPaintId;
      const painted = track.isCustom ? track : applyPaintToTrack(track, paintId);
      setActiveTrack(track);
      setSelectedNodeId(null);
      engineRef.current?.loadTrack(painted, rebuildScenery);
    },
    []
  );

  const handleSelectTrackById = useCallback(
    (trackId: string) => {
      const found = allTracks.find((t) => t.id === trackId);
      if (found) {
        setIsDailyRun(false);
        selectAndLoadTrack(found, true);
      }
    },
    [allTracks, selectAndLoadTrack]
  );

  const handleSelectTimeOfDay = useCallback((tod: TimeOfDay) => {
    setTimeOfDay(tod);
    engineRef.current?.setTimeOfDay(tod);
  }, []);

  const handleSelectWeather = useCallback((nextWeather: WeatherMode) => {
    if (isDailyRunRef.current && (modeRef.current === 'playing' || modeRef.current === 'paused')) {
      return;
    }
    setWeather(nextWeather);
    engineRef.current?.setWeather(nextWeather);
  }, []);

  const handleCycleWeather = useCallback(() => {
    if (isDailyRunRef.current && (modeRef.current === 'playing' || modeRef.current === 'paused')) {
      return;
    }
    setWeather((prev) => {
      const next = WEATHER_ORDER[(WEATHER_ORDER.indexOf(prev) + 1) % WEATHER_ORDER.length];
      engineRef.current?.setWeather(next);
      return next;
    });
  }, []);

  const handleSelectSeason = useCallback((nextSeason: SeasonMode) => {
    setSeason(nextSeason);
    saveSeason(nextSeason);
    engineRef.current?.setSeason(nextSeason);
  }, []);

  const handleCycleSeason = useCallback(() => {
    setSeason((prev) => {
      const next = SEASON_ORDER[(SEASON_ORDER.indexOf(prev) + 1) % SEASON_ORDER.length];
      saveSeason(next);
      engineRef.current?.setSeason(next);
      return next;
    });
  }, []);

  const handleChangeAudioMix = useCallback((nextMix: AudioMix) => {
    setAudioMix(nextMix);
    saveAudioMix(nextMix);
    engineRef.current?.unlockAudio();
    engineRef.current?.setAudioMix(nextMix);
  }, []);

  const handleStartRide = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    setDailyBanner(null);
    engineRef.current?.restartRide();
    setMode('playing');
  }, []);

  const handleStartDailyRun = useCallback(() => {
    const track = presets.find((t) => t.id === dailyChallenge.trackId) ?? presets[0];
    setDailyModalOpen(false);
    setDailyBanner(null);
    setIsDailyRun(true);
    setTimeOfDay(dailyChallenge.timeOfDay);
    setWeather(dailyChallenge.weather);
    selectAndLoadTrack(track, true);
    engineRef.current?.setTimeOfDay(dailyChallenge.timeOfDay);
    engineRef.current?.setWeather(dailyChallenge.weather);
    engineRef.current?.restartRide();
    setMode('playing');
  }, [dailyChallenge, presets, selectAndLoadTrack]);

  const handleEquipPaint = useCallback(
    (paintId: string) => {
      const next: DailyProgress = {
        ...dailyProgressRef.current,
        equippedPaintId: paintId,
      };
      setDailyProgress(next);
      saveDailyProgress(next);
      if (!activeTrack.isCustom) {
        const painted = applyPaintToTrack(activeTrack, paintId);
        engineRef.current?.loadTrack(painted, false);
      }
      engineRef.current?.playBuilderSound(true);
    },
    [activeTrack]
  );

  const handleOpenScores = useCallback(
    (filter = 'all') => {
      setDailyModalOpen(false);
      setScoreInitialFilter(filter);
      switchMode('scores');
    },
    [switchMode]
  );

  const handleToggleMute = useCallback(() => {
    if (!engineRef.current) return;
    setMuted(engineRef.current.toggleMute());
  }, []);

  const handleCycleCamera = useCallback(() => {
    engineRef.current?.cycleCamera();
  }, []);

  // Builder operations
  const handleAppendPiece = useCallback(
    (piece: BuilderPieceId) => {
      const nextNodes = appendBuilderPiece(activeTrack.nodes, piece);
      const updated: TrackDefinition = {
        ...activeTrack,
        isCustom: true,
        id: activeTrack.isCustom ? activeTrack.id : `custom-${Date.now().toString(36)}`,
        name: activeTrack.isCustom ? activeTrack.name : `${activeTrack.name} Custom`,
        nodes: nextNodes,
      };
      const lastId = nextNodes[nextNodes.length - 1]?.id ?? null;
      setActiveTrack(updated);
      setSelectedNodeId(lastId);
      engineRef.current?.loadTrack(updated, false);
      engineRef.current?.setSelectedNode(lastId);
      engineRef.current?.playBuilderSound(true);
    },
    [activeTrack]
  );

  const handleUndoNode = useCallback(() => {
    if (activeTrack.nodes.length <= 2) return;
    const nextNodes = activeTrack.nodes.slice(0, -1);
    const updated: TrackDefinition = {
      ...activeTrack,
      isCustom: true,
      id: activeTrack.isCustom ? activeTrack.id : `custom-${Date.now().toString(36)}`,
      nodes: nextNodes,
    };
    setActiveTrack(updated);
    setSelectedNodeId(null);
    engineRef.current?.loadTrack(updated, false);
    engineRef.current?.playBuilderSound(false);
  }, [activeTrack]);

  const handleToggleClosed = useCallback(() => {
    const updated: TrackDefinition = { ...activeTrack, closed: !activeTrack.closed };
    setActiveTrack(updated);
    engineRef.current?.loadTrack(updated, false);
    engineRef.current?.playBuilderSound(updated.closed);
  }, [activeTrack]);

  const handleUpdateNode = useCallback(
    (nodeId: string, patch: Partial<TrackNode>) => {
      const nextNodes = activeTrack.nodes.map((n) =>
        n.id === nodeId ? { ...n, ...patch } : n
      );
      const updated: TrackDefinition = {
        ...activeTrack,
        isCustom: true,
        id: activeTrack.isCustom ? activeTrack.id : `custom-${Date.now().toString(36)}`,
        nodes: nextNodes,
      };
      setActiveTrack(updated);
      engineRef.current?.loadTrack(updated, false);
      engineRef.current?.setSelectedNode(nodeId);
    },
    [activeTrack]
  );

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      if (activeTrack.nodes.length <= 3) return;
      const nextNodes = activeTrack.nodes.filter((n) => n.id !== nodeId);
      const updated: TrackDefinition = {
        ...activeTrack,
        isCustom: true,
        id: activeTrack.isCustom ? activeTrack.id : `custom-${Date.now().toString(36)}`,
        nodes: nextNodes,
      };
      setActiveTrack(updated);
      setSelectedNodeId(null);
      engineRef.current?.loadTrack(updated, false);
      engineRef.current?.playBuilderSound(false);
    },
    [activeTrack]
  );

  const handleUpdateTrackMeta = useCallback(
    (name: string, railColor: string, accentColor: string) => {
      const updated: TrackDefinition = {
        ...activeTrack,
        name,
        railColor,
        accentColor,
      };
      setActiveTrack(updated);
      engineRef.current?.loadTrack(updated, false);
    },
    [activeTrack]
  );

  const handleSaveCustomTrack = useCallback(() => {
    const id = activeTrack.isCustom ? activeTrack.id : `custom-${Date.now().toString(36)}`;
    const savedTrack: TrackDefinition = {
      ...activeTrack,
      id,
      isCustom: true,
      name: activeTrack.name.trim() || 'My Coaster',
      subtitle: `${analysis.lengthMeters}m · ${analysis.maxHeightMeters}m Peak · Grade ${analysis.grade}`,
    };
    const nextList = [savedTrack, ...customTracks.filter((t) => t.id !== id)];
    setCustomTracks(nextList);
    saveCustomTracks(nextList);
    setActiveTrack(savedTrack);
    engineRef.current?.playBuilderSound(true);
  }, [activeTrack, analysis, customTracks]);

  const handleDeleteCustomTrack = useCallback(
    (id: string) => {
      const nextList = customTracks.filter((t) => t.id !== id);
      setCustomTracks(nextList);
      saveCustomTracks(nextList);
      if (activeTrack.id === id) {
        selectAndLoadTrack(presets[0], true);
      }
    },
    [activeTrack.id, customTracks, presets, selectAndLoadTrack]
  );

  const handleSaveScore = useCallback(
    (rider: string) => {
      if (!results) return;
      const entry: ScoreEntry = {
        id: `sc-${Date.now().toString(36)}`,
        rider,
        trackId: results.trackId,
        trackName: results.trackName,
        score: results.score,
        topSpeedKmh: results.topSpeedKmh,
        peakG: results.maxVerticalG,
        airtimeSeconds: results.airtimeSeconds,
        ringsCollected: results.ringsCollected,
        ringsTotal: results.ringsTotal,
        grade: results.grade,
        dateIso: new Date().toISOString().slice(0, 10),
        weather: results.weather,
        weatherMultiplier: results.weatherMultiplier,
        isDaily: results.isDaily,
        dailyDate: results.dailyDate,
        dailyMedal: results.dailyMedal,
      };
      const updated = saveScore(entry);
      setScores(updated);
    },
    [results]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      const cur = modeRef.current;

      if (e.code === 'KeyM') {
        handleToggleMute();
        return;
      }

      if (e.code === 'KeyV') {
        handleCycleWeather();
        return;
      }

      if (e.code === 'KeyL') {
        handleCycleSeason();
        return;
      }

      if (dailyModalOpen) {
        if (e.code === 'Escape') {
          setDailyModalOpen(false);
        }
        return;
      }

      if (cur === 'title') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handleStartRide();
        } else if (e.code === 'KeyB') {
          switchMode('builder');
        } else if (e.code === 'KeyH') {
          handleOpenScores('all');
        }
        return;
      }

      if (cur === 'playing') {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          switchMode('paused');
        } else if (e.code === 'KeyC') {
          handleCycleCamera();
        } else if (e.code === 'KeyR') {
          handleStartRide();
        } else if (e.code === 'KeyB') {
          switchMode('builder');
        } else if (e.code === 'KeyH') {
          handleOpenScores('all');
        }
        return;
      }

      if (cur === 'paused') {
        if (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'Enter') {
          switchMode('playing');
        }
        return;
      }

      if (cur === 'scores') {
        if (e.code === 'Escape' || e.code === 'KeyH') {
          switchMode(prevNonScoreModeRef.current);
        }
        return;
      }

      if (cur === 'builder') {
        if (e.code === 'Escape') {
          switchMode('title');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    dailyModalOpen,
    handleCycleCamera,
    handleCycleSeason,
    handleCycleWeather,
    handleOpenScores,
    handleStartRide,
    handleToggleMute,
    switchMode,
  ]);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0e1620]">
      {/* Isolated WebGL mount container — never re-renders with React HUD updates */}
      <div
        ref={mountRef}
        data-testid="coaster-canvas"
        className="w-full h-full"
      />

      {mode === 'title' && !dailyModalOpen && (
        <TitleOverlay
          tracks={allTracks}
          selectedTrackId={activeTrack.id}
          timeOfDay={timeOfDay}
          weather={weather}
          season={season}
          audioMix={audioMix}
          muted={muted}
          dailyChallenge={dailyChallenge}
          dailyStreak={dailyProgress.streak}
          todayMedal={todayMedal}
          onSelectTrack={handleSelectTrackById}
          onSelectTimeOfDay={handleSelectTimeOfDay}
          onSelectWeather={handleSelectWeather}
          onSelectSeason={handleSelectSeason}
          onChangeAudioMix={handleChangeAudioMix}
          onToggleMute={handleToggleMute}
          onStartRide={() => {
            setIsDailyRun(false);
            handleStartRide();
          }}
          onOpenDaily={() => setDailyModalOpen(true)}
          onOpenBuilder={() => switchMode('builder')}
          onOpenScores={() => handleOpenScores('all')}
        />
      )}

      {dailyModalOpen && (
        <DailyChallengeModal
          challenge={dailyChallenge}
          progress={dailyProgress}
          onStartDaily={handleStartDailyRun}
          onEquipPaint={handleEquipPaint}
          onOpenDailyScores={() => handleOpenScores('daily')}
          onClose={() => setDailyModalOpen(false)}
        />
      )}

      {mode === 'playing' && (
        <RideHud
          telemetry={telemetry}
          trackName={activeTrack.name}
          weather={weather}
          season={season}
          audioMix={audioMix}
          muted={muted}
          dailyChallenge={isDailyRun ? dailyChallenge : null}
          weatherLocked={isDailyRun}
          onToggleMute={handleToggleMute}
          onChangeAudioMix={handleChangeAudioMix}
          onCycleWeather={handleCycleWeather}
          onCycleSeason={handleCycleSeason}
          onPause={() => switchMode('paused')}
          onRestart={handleStartRide}
          onCycleCamera={handleCycleCamera}
          onOpenBuilder={() => switchMode('builder')}
          onBackTitle={() => switchMode('title')}
        />
      )}

      {mode === 'builder' && (
        <BuilderDock
          track={activeTrack}
          analysis={analysis}
          selectedNodeId={selectedNodeId}
          customTracks={customTracks}
          allTracks={allTracks}
          onLoadTrack={(t) => selectAndLoadTrack(t, true)}
          onUpdateTrackMeta={handleUpdateTrackMeta}
          onAppendPiece={handleAppendPiece}
          onUndoNode={handleUndoNode}
          onToggleClosed={handleToggleClosed}
          onUpdateNode={handleUpdateNode}
          onDeleteNode={handleDeleteNode}
          onSaveCustomTrack={handleSaveCustomTrack}
          onDeleteCustomTrack={handleDeleteCustomTrack}
          onTestRide={handleStartRide}
          onBackTitle={() => switchMode('title')}
        />
      )}

      {mode === 'paused' && (
        <PauseModal
          weather={weather}
          season={season}
          audioMix={audioMix}
          muted={muted}
          weatherLocked={isDailyRun}
          onSelectWeather={handleSelectWeather}
          onSelectSeason={handleSelectSeason}
          onChangeAudioMix={handleChangeAudioMix}
          onToggleMute={handleToggleMute}
          onResume={() => switchMode('playing')}
          onRestart={handleStartRide}
          onOpenBuilder={() => switchMode('builder')}
          onBackTitle={() => switchMode('title')}
        />
      )}

      {mode === 'gameover' && results && (
        <ResultsModal
          results={results}
          dailyBanner={dailyBanner}
          onSaveScore={handleSaveScore}
          onRideAgain={handleStartRide}
          onOpenScores={() => handleOpenScores(results.isDaily ? 'daily' : 'all')}
          onOpenBuilder={() => switchMode('builder')}
          onBackTitle={() => switchMode('title')}
        />
      )}

      {mode === 'scores' && (
        <ScoreboardModal
          scores={scores}
          tracks={allTracks}
          initialFilter={scoreInitialFilter}
          onClose={() => switchMode(prevNonScoreModeRef.current)}
          onRideTrack={(trackId) => {
            handleSelectTrackById(trackId);
            handleStartRide();
          }}
        />
      )}
    </main>
  );
}
