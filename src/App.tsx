import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Play,
  Square,
  Pause,
  Settings,
  TrendingUp,
  Activity,
  RotateCcw,
  SlidersHorizontal,
  ListMusic,
  FileMusic,
  Award,
} from 'lucide-react';
import { AudioClock } from './engine/audio.ts';
import { InputManager } from './engine/input.ts';
import { JudgementEngine } from './engine/judgement.ts';
import { SessionController } from './engine/sessionController.ts';
import { parseOsuChart } from './engine/parsers/osuParser.ts';
import { parseSmChart } from './engine/parsers/smParser.ts';
import type { ImportedChart } from './engine/parsers/types.ts';
import { evaluateDanClear, type DanCourse } from './engine/danCourses.ts';
import { recommendWeakSpotDrill } from './engine/weakSpot.ts';
import {
  createProfileFromCurrent,
  deleteProfile,
  duplicateProfile,
  exportProfilesJson,
  importProfilesJson,
  loadProfilesStore,
  renameProfile,
  saveProfilesStore,
  updateProfileWithCurrent,
  type CurrentHardwareSnapshot,
  type ProfilesStore,
} from './engine/profiles.ts';
import {
  buildAccuracyTimeline,
  buildReplayKey,
  computePbPaceDelta,
  loadPbReplay,
  savePbReplayIfBetter,
  type ReplayEvent,
  type SavedReplay,
} from './engine/replay.ts';
import {
  appendDrillHistory,
  clearDrillHistory,
  loadDanClears,
  loadDrillHistory,
  loadPersistedSettings,
  loadPlaylists,
  recordDanClear,
  saveCustomPlaylists,
  saveDrillHistory,
  savePersistedSettings,
  type DanClearRecord,
} from './engine/storage.ts';
import { PlayfieldCanvas, type PlayfieldHudRef } from './components/PlayfieldCanvas.tsx';
import { ConfigDrawer } from './components/ConfigDrawer.tsx';
import { SettingsDrawer } from './components/SettingsDrawer.tsx';
import { CalibrationModal } from './components/CalibrationModal.tsx';
import { ResultsModal } from './components/ResultsModal.tsx';
import { ProgressModal } from './components/ProgressModal.tsx';
import { PlaylistModal } from './components/PlaylistModal.tsx';
import { DanModal } from './components/DanModal.tsx';
import { ImportChartModal } from './components/ImportChartModal.tsx';
import { ChartLoopBar, type ChartLoopSettings } from './components/ChartLoopBar.tsx';
import { ReplayControlBar } from './components/ReplayControlBar.tsx';
import { KeyboardTesterModal } from './components/KeyboardTesterModal.tsx';
import {
  getPatternLabel,
  type AudioSettings,
  type DrillConfig,
  type DrillHistoryEntry,
  type DrillResult,
  type GamepadBindsConfig,
  type GameplaySettings,
  type HitsoundPack,
  type KeybindsConfig,
  type VisualSettings,
  type WarmupPlaylist,
} from './types/index.ts';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as Partial<HTMLElement>;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el.isContentEditable);
}

export default function App() {
  const initialRef = useRef<ReturnType<typeof loadPersistedSettings> | null>(null);
  if (initialRef.current === null) {
    initialRef.current = loadPersistedSettings();
  }
  const initial = initialRef.current;

  const [keybinds, setKeybinds] = useState<KeybindsConfig>(initial.keybinds);
  const [gamepadBinds, setGamepadBinds] = useState<GamepadBindsConfig>(initial.gamepadBinds);
  const [audio, setAudio] = useState<AudioSettings>(initial.audio);
  const [visual, setVisual] = useState<VisualSettings>(initial.visual);
  const [gameplay, setGameplay] = useState<GameplaySettings>(initial.gameplay);
  const [drillConfig, setDrillConfig] = useState<DrillConfig>(initial.drillConfig);
  const [history, setHistory] = useState<DrillHistoryEntry[]>(() => loadDrillHistory());
  const [playlists, setPlaylists] = useState<WarmupPlaylist[]>(() => loadPlaylists());
  const [danClears, setDanClears] = useState<Record<string, DanClearRecord>>(() => loadDanClears());
  const [profilesStore, setProfilesStore] = useState<ProfilesStore>(() => loadProfilesStore());

  // Imported chart & A-B loop state
  const [importedChart, setImportedChart] = useState<ImportedChart | null>(null);
  const [loopSettings, setLoopSettings] = useState<ChartLoopSettings>({
    rate: 1.0,
    startMeasure: 0,
    endMeasure: 8,
    countIn: true,
    autoRampRate: false,
    targetAccPct: 95,
  });

  // Active playlist / Dan execution state
  const activePlaylistRef = useRef<{ playlist: WarmupPlaylist; stageIdx: number } | null>(null);
  const activeDanRef = useRef<{ course: DanCourse; stageIdx: number; accSum: number } | null>(null);

  // Replay recording & slow-mo playback state
  const replayEventsRef = useRef<ReplayEvent[]>([]);
  const lastRunReplayRef = useRef<SavedReplay | null>(null);
  const activePbTimelineRef = useRef<SavedReplay['accuracyTimeline'] | null>(null);
  const [replayActive, setReplayActive] = useState(false);
  const [replayPaused, setReplayPaused] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState(1.0);
  const [replayTimeMs, setReplayTimeMs] = useState(0);
  const [replayDurationMs, setReplayDurationMs] = useState(10000);
  const replayEventCursorRef = useRef(0);
  const replayTimeRef = useRef(0);

  const [configOpen, setConfigOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [calibrationOpen, setCalibrationOpen] = useState(false);
  const [progressOpen, setProgressOpen] = useState(false);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [danOpen, setDanOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [keyboardTestOpen, setKeyboardTestOpen] = useState(false);
  const [latestResult, setLatestResult] = useState<DrillResult | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [windowDropActive, setWindowDropActive] = useState(false);

  const clockRef = useRef<AudioClock | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const judgementRef = useRef<JudgementEngine>(
    new JudgementEngine({
      laneCount: initial.drillConfig.keyMode === '4K' ? 4 : 6,
      preset: initial.gameplay.judgementPreset,
      customWindows: initial.gameplay.customWindows,
      tailMode: initial.gameplay.tailReleaseMode,
    })
  );
  const sessionRef = useRef<SessionController | null>(null);
  const toastClearAtRef = useRef<number>(0);

  const hudRef = useRef<PlayfieldHudRef>({
    bannerText: null,
    progressRatio: null,
    rampLabel: null,
    toastText: null,
    isPlaying: false,
    isPaused: false,
  });

  const latestConfigRef = useRef(drillConfig);
  latestConfigRef.current = drillConfig;
  const importedChartRef = useRef(importedChart);
  importedChartRef.current = importedChart;
  const loopSettingsRef = useRef(loopSettings);
  loopSettingsRef.current = loopSettings;

  const showToast = useCallback((text: string, durationMs = 1200) => {
    hudRef.current.toastText = text;
    toastClearAtRef.current =
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) + durationMs;
  }, []);

  const startStage = useCallback(
    (playlist: WarmupPlaylist, stageIdx: number) => {
      const session = sessionRef.current;
      const stage = playlist.stages[stageIdx];
      if (!session || !stage) return;
      const cfg: DrillConfig = {
        ...latestConfigRef.current,
        trainingMode: 'timed',
        keyMode: playlist.keyMode,
        patternType: stage.patternType,
        bpm: stage.bpm,
        lengthUnit: 'seconds',
        lengthSeconds: stage.durationSeconds,
        subdivision: stage.subdivision,
        holdRatio: stage.holdRatio,
        seed: `${playlist.id}-s${stageIdx + 1}-${Date.now() % 1000}`,
      };
      inputRef.current?.resetKpsStats();
      inputRef.current?.setKeyMode(cfg.keyMode);
      judgementRef.current.setLaneCount(cfg.keyMode === '4K' ? 4 : 6);
      setDrillConfig(cfg);
      session.start(cfg);
      hudRef.current.isPlaying = true;
      hudRef.current.isPaused = false;
      hudRef.current.bannerText = `STAGE ${stageIdx + 1}/${playlist.stages.length} · ${getPatternLabel(stage.patternType)} · ${stage.bpm} BPM`;
      setIsPlaying(true);
      setIsPaused(false);
    },
    []
  );

  // Initialize core engines once
  useEffect(() => {
    const clock = new AudioClock();
    clockRef.current = clock;

    const session = new SessionController({
      clock,
      judgement: judgementRef.current,
      onAutoRestart: () => {
        const ch = importedChartRef.current;
        if (ch) {
          session.startImportedChart(ch, latestConfigRef.current, loopSettingsRef.current);
        } else {
          session.start(latestConfigRef.current);
        }
        inputRef.current?.resetKpsStats();
      },
      onRateChange: (nextRate) => {
        setLoopSettings((s) => ({ ...s, rate: nextRate }));
      },
      onComplete: (result) => {
        setHistory((prev) => appendDrillHistory(prev, result));

        // Save replay in memory & persist PB replay if better
        const replayKey = buildReplayKey({
          keyMode: result.keyMode,
          patternType: result.patternType,
          seed: result.seed,
          chartTitle: result.chartTitle,
          rate: result.rate,
        });
        const replayObj: SavedReplay = {
          key: replayKey,
          savedAt: Date.now(),
          accuracy: result.accuracy,
          events: [...replayEventsRef.current],
          accuracyTimeline: buildAccuracyTimeline(result.hitLog),
          configSnapshot: result.configSnapshot,
        };
        lastRunReplayRef.current = replayObj;
        savePbReplayIfBetter(replayObj);

        // Check Dan course progression
        const danState = activeDanRef.current;
        if (danState) {
          const nextAccSum = danState.accSum + result.accuracy;
          const nextIdx = danState.stageIdx + 1;
          if (!result.failed && nextIdx < danState.course.stages.length) {
            activeDanRef.current = { course: danState.course, stageIdx: nextIdx, accSum: nextAccSum };
            const st = danState.course.stages[nextIdx];
            setTimeout(() => {
              const cfg: DrillConfig = {
                ...latestConfigRef.current,
                trainingMode: 'timed',
                keyMode: danState.course.keyMode,
                patternType: st.patternType,
                bpm: st.bpm,
                lengthUnit: 'seconds',
                lengthSeconds: st.durationSeconds,
                subdivision: st.subdivision,
                holdRatio: st.holdRatio,
                seed: st.seed,
                failCondition: 'hp_bar',
                autoRestartOnFail: false,
              };
              replayEventsRef.current = [];
              inputRef.current?.resetKpsStats();
              session.start(cfg);
              hudRef.current.isPlaying = true;
              hudRef.current.isPaused = false;
              hudRef.current.bannerText = `${danState.course.name} · Stage ${nextIdx + 1}/4 (${st.label})`;
              setIsPlaying(true);
              setIsPaused(false);
            }, 900);
            return;
          }
          const avgAcc = nextAccSum / (danState.stageIdx + 1);
          const evalRes = evaluateDanClear({
            accuracy: avgAcc,
            failed: Boolean(result.failed),
            stagesCompleted: result.failed ? danState.stageIdx : danState.stageIdx + 1,
            totalStages: danState.course.stages.length,
            clearAccuracyPct: danState.course.clearAccuracyPct,
          });
          if (evalRes.cleared) {
            setDanClears((prev) => recordDanClear(prev, danState.course.id, avgAcc));
            showToast(`${danState.course.name} CLEARED! (${avgAcc.toFixed(2)}%)`, 3200);
          } else {
            showToast(`${danState.course.name} FAILED: ${evalRes.reason ?? ''}`, 3200);
          }
          activeDanRef.current = null;
        }

        // Check if running a multi-stage Warmup Playlist
        const plState = activePlaylistRef.current;
        if (plState && !result.failed && plState.stageIdx + 1 < plState.playlist.stages.length) {
          const nextIdx = plState.stageIdx + 1;
          activePlaylistRef.current = { playlist: plState.playlist, stageIdx: nextIdx };
          setTimeout(() => {
            startStage(plState.playlist, nextIdx);
          }, 900);
          return;
        }
        activePlaylistRef.current = null;

        hudRef.current.isPlaying = false;
        hudRef.current.isPaused = false;
        hudRef.current.bannerText = null;
        hudRef.current.progressRatio = null;
        hudRef.current.rampLabel = null;
        hudRef.current.pbPaceDelta = null;
        setIsPlaying(false);
        setIsPaused(false);
        setLatestResult(result);
      },
      onBanner: (text) => {
        hudRef.current.bannerText = text;
      },
    });
    sessionRef.current = session;

    hudRef.current.onTick = (songTimeMs: number) => {
      const snap = session.tick(songTimeMs);
      hudRef.current.isPlaying = snap.isPlaying;
      hudRef.current.isPaused = snap.isPaused;
      hudRef.current.bannerText = snap.bannerText;
      hudRef.current.progressRatio = snap.progressRatio;
      hudRef.current.rampLabel = snap.rampLabel;
      hudRef.current.pbPaceDelta =
        snap.isPlaying && activePbTimelineRef.current
          ? computePbPaceDelta(
              judgementRef.current.getAccuracy(),
              songTimeMs,
              activePbTimelineRef.current
            )
          : null;

      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (hudRef.current.toastText && now >= toastClearAtRef.current) {
        hudRef.current.toastText = null;
      }
    };

    const input = new InputManager(clock, {
      keyMode: initial.drillConfig.keyMode,
      keybinds: initial.keybinds,
      enabled: true,
      onLanePress: (ev) => {
        if (session.getIsPlaying() && !session.getIsPaused()) {
          replayEventsRef.current.push({ timeMs: ev.songTimeMs, lane: ev.lane, type: 'down' });
          judgementRef.current.handlePress(ev.lane, ev.songTimeMs);
          clock.triggerHitsound();
        }
      },
      onLaneRelease: (ev) => {
        if (session.getIsPlaying() && !session.getIsPaused()) {
          replayEventsRef.current.push({ timeMs: ev.songTimeMs, lane: ev.lane, type: 'up' });
          const relJudge = judgementRef.current.handleRelease(ev.lane, ev.songTimeMs);
          if (relJudge !== null && relJudge !== 'miss') {
            clock.triggerLnReleaseTick();
          }
        }
      },
    });
    input.attach();
    inputRef.current = input;

    return () => {
      input.detach();
      session.stop(false);
      clock.dispose();
      sessionRef.current = null;
      inputRef.current = null;
      clockRef.current = null;
    };
  }, [initial.drillConfig.keyMode, initial.keybinds, startStage]);

  // Persist settings to localStorage whenever they change
  useEffect(() => {
    savePersistedSettings({
      version: 3,
      keybinds,
      gamepadBinds,
      audio,
      visual,
      gameplay,
      drillConfig,
    });
  }, [keybinds, gamepadBinds, audio, visual, gameplay, drillConfig]);

  // Sync audio settings to AudioClock
  useEffect(() => {
    const clock = clockRef.current;
    if (!clock) return;
    clock.setAudioOffsetMs(audio.audioOffsetMs);
    clock.setBackingEnabled(audio.backingEnabled);
    clock.setBackingVolume(audio.backingVolume);
    clock.setBackingStyle(audio.backingStyle);
    clock.setHitsoundEnabled(audio.hitsoundEnabled);
    clock.setHitsoundVolume(audio.hitsoundVolume);
    clock.setHitsoundPack(audio.hitsoundPack);
    clock.setLnReleaseTickEnabled(audio.lnReleaseTickEnabled);
    clock.setLnReleaseTickVolume(audio.lnReleaseTickVolume);
  }, [audio]);

  // Sync gameplay settings to JudgementEngine
  useEffect(() => {
    judgementRef.current.setPreset(gameplay.judgementPreset);
    judgementRef.current.setCustomWindows(gameplay.customWindows);
    judgementRef.current.setTailMode(gameplay.tailReleaseMode);
    judgementRef.current.setGhostTapping(gameplay.ghostTapping);
    judgementRef.current.setLaneCount(drillConfig.keyMode === '4K' ? 4 : 6);
    judgementRef.current.setFailConfig({
      condition: drillConfig.failCondition,
      accuracyFloorPct: drillConfig.accuracyFloorPct,
    });
  }, [
    gameplay,
    drillConfig.keyMode,
    drillConfig.failCondition,
    drillConfig.accuracyFloorPct,
  ]);

  // Sync keybinds & modal gating to InputManager
  const anyModalOpen =
    settingsOpen ||
    calibrationOpen ||
    progressOpen ||
    playlistOpen ||
    danOpen ||
    importOpen ||
    keyboardTestOpen ||
    latestResult !== null;

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.setKeyMode(drillConfig.keyMode);
    input.setKeybinds(keybinds);
    input.setEnabled(!anyModalOpen);
  }, [drillConfig.keyMode, keybinds, anyModalOpen]);

  const handleLoadImportedChart = useCallback((chart: ImportedChart) => {
    setImportedChart(chart);
    setDrillConfig((c) => ({ ...c, keyMode: chart.keyMode, bpm: Math.round(chart.bpm) }));
    setLoopSettings({
      rate: 1.0,
      startMeasure: 0,
      endMeasure: Math.min(chart.totalMeasures, 16),
      countIn: true,
      autoRampRate: false,
      targetAccPct: 95,
    });
    showToast(`Loaded: ${chart.title} (${chart.keyMode})`, 1800);
  }, [showToast]);

  const startDrill = useCallback(
    (overrideConfig?: DrillConfig) => {
      const session = sessionRef.current;
      if (!session) return;
      activePlaylistRef.current = null;
      activeDanRef.current = null;
      setReplayActive(false);
      setLatestResult(null);
      setSettingsOpen(false);
      setProgressOpen(false);
      setPlaylistOpen(false);
      setDanOpen(false);
      setImportOpen(false);
      setCalibrationOpen(false);
      setKeyboardTestOpen(false);
      replayEventsRef.current = [];
      inputRef.current?.resetKpsStats();

      const pbKey = buildReplayKey({
        keyMode: importedChart && !overrideConfig ? importedChart.keyMode : (overrideConfig ?? drillConfig).keyMode,
        patternType: (overrideConfig ?? drillConfig).patternType,
        seed: (overrideConfig ?? drillConfig).seed,
        chartTitle: importedChart && !overrideConfig ? importedChart.title : undefined,
        rate: importedChart && !overrideConfig ? loopSettings.rate : undefined,
      });
      activePbTimelineRef.current = loadPbReplay(pbKey)?.accuracyTimeline ?? null;

      if (importedChart && !overrideConfig) {
        judgementRef.current.setLaneCount(importedChart.laneCount);
        inputRef.current?.setKeyMode(importedChart.keyMode);
        session.startImportedChart(importedChart, drillConfig, loopSettings);
      } else {
        const cfg = overrideConfig ?? drillConfig;
        if (overrideConfig) {
          setDrillConfig(overrideConfig);
          setImportedChart(null);
        }
        judgementRef.current.setLaneCount(cfg.keyMode === '4K' ? 4 : 6);
        inputRef.current?.setKeyMode(cfg.keyMode);
        session.start(cfg);
      }
      hudRef.current.isPlaying = true;
      hudRef.current.isPaused = false;
      setIsPlaying(true);
      setIsPaused(false);
    },
    [drillConfig, importedChart, loopSettings]
  );

  const handleStartDan = useCallback(
    (course: DanCourse) => {
      const session = sessionRef.current;
      if (!session) return;
      setImportedChart(null);
      setReplayActive(false);
      activePlaylistRef.current = null;
      activeDanRef.current = { course, stageIdx: 0, accSum: 0 };
      const st = course.stages[0];
      const cfg: DrillConfig = {
        ...drillConfig,
        trainingMode: 'timed',
        keyMode: course.keyMode,
        patternType: st.patternType,
        bpm: st.bpm,
        lengthUnit: 'seconds',
        lengthSeconds: st.durationSeconds,
        subdivision: st.subdivision,
        holdRatio: st.holdRatio,
        seed: st.seed,
        failCondition: 'hp_bar',
        autoRestartOnFail: false,
      };
      replayEventsRef.current = [];
      inputRef.current?.resetKpsStats();
      inputRef.current?.setKeyMode(cfg.keyMode);
      judgementRef.current.setLaneCount(cfg.keyMode === '4K' ? 4 : 6);
      setDrillConfig(cfg);
      session.start(cfg);
      hudRef.current.isPlaying = true;
      hudRef.current.isPaused = false;
      hudRef.current.bannerText = `${course.name} · Stage 1/4 (${st.label})`;
      setIsPlaying(true);
      setIsPaused(false);
    },
    [drillConfig]
  );

  // Deterministic slow-mo replay loop
  useEffect(() => {
    if (!replayActive || !lastRunReplayRef.current) return;
    const replay = lastRunReplayRef.current;
    let raf = 0;
    let lastWall = performance.now();

    const step = () => {
      const now = performance.now();
      const dt = Math.min(100, now - lastWall);
      lastWall = now;

      if (!replayPaused) {
        replayTimeRef.current = Math.min(replayDurationMs, replayTimeRef.current + dt * replaySpeed);
        const curT = replayTimeRef.current;
        setReplayTimeMs(curT);
        judgementRef.current.update(curT);

        while (
          replayEventCursorRef.current < replay.events.length &&
          replay.events[replayEventCursorRef.current].timeMs <= curT
        ) {
          const ev = replay.events[replayEventCursorRef.current++];
          if (ev.type === 'down') judgementRef.current.handlePress(ev.lane, ev.timeMs);
          else judgementRef.current.handleRelease(ev.lane, ev.timeMs);
        }
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [replayActive, replayPaused, replaySpeed, replayDurationMs]);

  const handleWatchReplay = useCallback(() => {
    const replay = lastRunReplayRef.current;
    const session = sessionRef.current;
    if (!replay || !session) return;
    setLatestResult(null);
    session.start(replay.configSnapshot);
    clockRef.current?.stop();
    replayTimeRef.current = 0;
    replayEventCursorRef.current = 0;
    setReplayTimeMs(0);
    setReplayDurationMs(Math.max(5000, latestResult?.durationMs ?? 15000));
    setReplayPaused(false);
    setReplaySpeed(1.0);
    setReplayActive(true);
    hudRef.current.isPlaying = false;
    hudRef.current.isPaused = false;
  }, [latestResult]);

  const handleFixWeakSpot = useCallback(() => {
    const rec = recommendWeakSpotDrill(history, drillConfig);
    showToast(`Weak Spot: ${rec.focusLabel}`, 2500);
    startDrill(rec.config);
  }, [history, drillConfig, showToast, startDrill]);

  const runPlaylist = useCallback(
    (playlist: WarmupPlaylist) => {
      if (playlist.stages.length === 0) return;
      setImportedChart(null);
      activePlaylistRef.current = { playlist, stageIdx: 0 };
      startStage(playlist, 0);
    },
    [startStage]
  );

  const stopDrill = useCallback((emitResults = false) => {
    const session = sessionRef.current;
    if (!session) return;
    activePlaylistRef.current = null;
    session.stop(emitResults);
    hudRef.current.isPlaying = false;
    hudRef.current.isPaused = false;
    hudRef.current.bannerText = null;
    hudRef.current.progressRatio = null;
    hudRef.current.rampLabel = null;
    setIsPlaying(false);
    setIsPaused(false);
  }, []);

  const togglePause = useCallback(() => {
    const session = sessionRef.current;
    if (!session || !session.getIsPlaying()) return;
    session.togglePause();
    const paused = session.getIsPaused();
    hudRef.current.isPaused = paused;
    setIsPaused(paused);
  }, []);

  const applyAntiMindblock = useCallback(
    (cfg: DrillConfig): DrillConfig => {
      const cycle: Array<DrillConfig['laneShuffle']> = ['normal', 'mirror', 'random'];
      const curIdx = cycle.indexOf(cfg.laneShuffle);
      const nextShuffle = cycle[(curIdx + 1) % cycle.length];
      let nextSeed = cfg.seed;
      if (nextShuffle === 'random') {
        const [base, suffix] = cfg.seed.split('#');
        const nextNum = (Number.parseInt(suffix ?? '0', 10) || 0) + 1;
        nextSeed = `${base}#${nextNum}`;
      }
      showToast(`Anti-Mindblock: ${nextShuffle.toUpperCase()} lanes`, 1800);
      return { ...cfg, laneShuffle: nextShuffle, seed: nextSeed };
    },
    [showToast]
  );

  const restartDrill = useCallback(() => {
    if (drillConfig.antiMindblock) {
      startDrill(applyAntiMindblock(drillConfig));
      return;
    }
    startDrill();
  }, [drillConfig, applyAntiMindblock, startDrill]);

  // Global drag-and-drop for .osu / .sm files anywhere on the app
  useEffect(() => {
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
        setWindowDropActive(true);
      }
    };
    const onDragLeave = (e: DragEvent) => {
      if (e.relatedTarget === null) setWindowDropActive(false);
    };
    const onDrop = async (e: DragEvent) => {
      setWindowDropActive(false);
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.osu') && !lower.endsWith('.sm')) return;
      e.preventDefault();
      const text = await file.text();
      if (lower.endsWith('.osu')) {
        const res = parseOsuChart(text);
        if (res.ok) handleLoadImportedChart(res.chart);
      } else {
        const res = parseSmChart(text);
        if (res.ok && res.result.difficulties.length === 1) {
          handleLoadImportedChart(res.result.difficulties[0]);
        } else if (res.ok) {
          setImportOpen(true);
        }
      }
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleLoadImportedChart]);

  // Global keyboard-first shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;

      if (e.code === 'Escape') {
        if (settingsOpen) return setSettingsOpen(false);
        if (progressOpen) return setProgressOpen(false);
        if (playlistOpen) return setPlaylistOpen(false);
        if (importOpen) return setImportOpen(false);
        if (keyboardTestOpen) return setKeyboardTestOpen(false);
        if (latestResult !== null) return setLatestResult(null);
        if (calibrationOpen) return setCalibrationOpen(false);
        if (isPlaying) {
          e.preventDefault();
          togglePause();
        }
        return;
      }

      if (isEditableTarget(e.target) || anyModalOpen) return;

      if (e.code === 'Backquote') {
        e.preventDefault();
        restartDrill();
        return;
      }

      const activeKeybindCodes = keybinds[drillConfig.keyMode];
      if (
        e.code === 'KeyR' &&
        !activeKeybindCodes.includes('KeyR') &&
        (isPaused || (isPlaying && drillConfig.trainingMode === 'endless'))
      ) {
        e.preventDefault();
        restartDrill();
        return;
      }

      if (e.code === 'Enter' && !isPlaying) {
        e.preventDefault();
        startDrill();
        return;
      }

      if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
        e.preventDefault();
        setVisual((v) => {
          const next = Math.max(300, v.scrollWindowMs - 25);
          showToast(`Scroll Window: ${next} ms (Faster)`);
          return { ...v, scrollWindowMs: next };
        });
        return;
      }
      if (e.code === 'Equal' || e.code === 'NumpadAdd') {
        e.preventDefault();
        setVisual((v) => {
          const next = Math.min(1200, v.scrollWindowMs + 25);
          showToast(`Scroll Window: ${next} ms (Slower)`);
          return { ...v, scrollWindowMs: next };
        });
        return;
      }

      if (e.code === 'BracketLeft') {
        e.preventDefault();
        if (isPlaying && drillConfig.trainingMode === 'endless') {
          const nextBpm = sessionRef.current?.adjustLiveBpm(-5) ?? drillConfig.bpm - 5;
          showToast(`Live BPM: ${nextBpm}`);
        } else if (!isPlaying) {
          setDrillConfig((c) => {
            const next = Math.max(60, c.bpm - 5);
            showToast(`BPM: ${next}`);
            return { ...c, bpm: next };
          });
        }
        return;
      }
      if (e.code === 'BracketRight') {
        e.preventDefault();
        if (isPlaying && drillConfig.trainingMode === 'endless') {
          const nextBpm = sessionRef.current?.adjustLiveBpm(5) ?? drillConfig.bpm + 5;
          showToast(`Live BPM: ${nextBpm}`);
        } else if (!isPlaying) {
          setDrillConfig((c) => {
            const next = Math.min(260, c.bpm + 5);
            showToast(`BPM: ${next}`);
            return { ...c, bpm: next };
          });
        }
        return;
      }

      if (e.code === 'Tab') {
        e.preventDefault();
        setVisual((v) => {
          const next = !v.zenMode;
          showToast(next ? 'Zen Mode: ON (HUD Hidden)' : 'Zen Mode: OFF');
          return { ...v, zenMode: next };
        });
        return;
      }

      if (e.code === 'Comma' && !isPlaying) {
        e.preventDefault();
        setSettingsOpen((o) => !o);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    settingsOpen,
    progressOpen,
    playlistOpen,
    importOpen,
    keyboardTestOpen,
    calibrationOpen,
    latestResult,
    isPlaying,
    isPaused,
    anyModalOpen,
    drillConfig.keyMode,
    drillConfig.trainingMode,
    drillConfig.bpm,
    keybinds,
    togglePause,
    restartDrill,
    startDrill,
    showToast,
  ]);

  const handleRetrySameSeed = () => {
    if (!latestResult) return;
    const baseCfg = { ...latestResult.configSnapshot };
    if (baseCfg.antiMindblock || drillConfig.antiMindblock) {
      startDrill(applyAntiMindblock({ ...baseCfg, antiMindblock: true }));
      return;
    }
    startDrill(baseCfg);
  };

  const handleMirrorRetry = () => {
    if (!latestResult) return;
    startDrill({
      ...latestResult.configSnapshot,
      mirror: !latestResult.configSnapshot.mirror,
    });
  };

  const handlePlusFiveBpm = () => {
    if (!latestResult) return;
    const base = latestResult.configSnapshot;
    const nextBpm = Math.min(260, base.bpm + 5);
    startDrill({
      ...base,
      bpm: nextBpm,
      rampStartBpm: Math.min(240, base.rampStartBpm + 5),
    });
  };

  const handlePreviewHitsound = useCallback((pack: HitsoundPack) => {
    clockRef.current?.triggerHitsound(pack);
  }, []);

  const getCurrentHardwareSnapshot = useCallback(
    (): CurrentHardwareSnapshot => ({
      keybinds,
      audioOffsetMs: audio.audioOffsetMs,
      visualOffsetMs: visual.visualOffsetMs,
      scrollWindowMs: visual.scrollWindowMs,
      autoResize: visual.autoResize,
      playfieldScale: visual.playfieldScale,
      laneWidthPx: visual.laneWidthPx,
      receptorPositionPct: visual.receptorPositionPct,
      noteStyle: visual.noteStyle,
    }),
    [keybinds, audio.audioOffsetMs, visual]
  );

  const commitProfiles = useCallback((next: ProfilesStore) => {
    setProfilesStore(next);
    saveProfilesStore(next);
  }, []);

  const handleSelectProfile = useCallback(
    (id: string) => {
      const target = profilesStore.profiles.find((p) => p.id === id);
      if (!target) return;
      commitProfiles({ ...profilesStore, activeProfileId: id });
      setKeybinds({
        '4K': [...target.keybinds['4K']] as [string, string, string, string],
        '6K': [...target.keybinds['6K']] as [string, string, string, string, string, string],
      });
      setAudio((a) => ({ ...a, audioOffsetMs: target.audioOffsetMs }));
      setVisual((v) => ({
        ...v,
        visualOffsetMs: target.visualOffsetMs,
        scrollWindowMs: target.scrollWindowMs,
        autoResize: target.autoResize,
        playfieldScale: target.playfieldScale,
        laneWidthPx: target.laneWidthPx,
        receptorPositionPct: target.receptorPositionPct,
        noteStyle: target.noteStyle,
      }));
      showToast(`Profile: ${target.name}`, 1800);
    },
    [profilesStore, commitProfiles, showToast]
  );

  return (
    <div className="h-[100dvh] w-screen safe-shell flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      {/* Top Studio Header */}
      <header className="h-10 sm:h-12 [@media(max-height:500px)]:h-10 shrink-0 border-b border-slate-800 bg-slate-900/95 px-2.5 sm:px-4 flex items-center justify-between gap-2 sm:gap-4 z-30">
        <div className="flex items-center gap-2 min-w-0">
          {!isPlaying && (
            <button
              type="button"
              onClick={() => setConfigOpen((o) => !o)}
              className="lg:hidden flex items-center justify-center p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors"
              aria-label="Toggle drill config"
              title="Drill Config"
            >
              <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
            </button>
          )}
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee]" />
            <span className="font-bold text-sm tracking-tight text-white">VSRG Trainer</span>
          </div>
          <span className="hidden md:inline-block h-4 w-px bg-slate-700" />
          <div className="hidden md:flex items-center gap-2 text-xs font-mono text-slate-400 truncate">
            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-semibold">
              {drillConfig.keyMode}
            </span>
            <span className="text-slate-200 font-sans font-medium truncate">
              {importedChart ? importedChart.title : getPatternLabel(drillConfig.patternType)}
            </span>
            <span className="hidden xl:inline">·</span>
            <span className="hidden xl:inline">
              {importedChart
                ? `${loopSettings.rate.toFixed(2)}x`
                : drillConfig.trainingMode === 'ramp'
                ? `Ramp ${drillConfig.rampStartBpm}→${drillConfig.rampMaxBpm}`
                : `${drillConfig.bpm} BPM`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isPlaying ? (
            <>
              <select
                value={profilesStore.activeProfileId}
                onChange={(e) => handleSelectProfile(e.target.value)}
                aria-label="Switch hardware profile"
                title="Hardware Profile"
                className="hidden xl:inline-flex rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1.5 text-xs font-medium text-slate-200 focus:outline-none focus:border-cyan-500 max-w-[140px]"
              >
                {profilesStore.profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                title="Import .osu / .sm Chart"
                aria-label="Import chart"
              >
                <FileMusic className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden lg:inline">Import</span>
              </button>
              <button
                type="button"
                onClick={() => setDanOpen(true)}
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                title="Dan / Grade Courses"
                aria-label="Open Dan courses"
              >
                <Award className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden lg:inline">Dan</span>
              </button>
              <button
                type="button"
                onClick={() => setPlaylistOpen(true)}
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                title="Warmup Playlists"
                aria-label="Open playlists"
              >
                <ListMusic className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden lg:inline">Playlists</span>
              </button>
              <button
                type="button"
                onClick={() => setCalibrationOpen(true)}
                className="hidden md:flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                title="Calibrate Offset"
              >
                <Activity className="w-3.5 h-3.5 text-cyan-400" />
                <span className="font-mono">
                  {audio.audioOffsetMs > 0 ? `+${audio.audioOffsetMs}` : audio.audioOffsetMs}ms
                </span>
              </button>
              <button
                type="button"
                onClick={() => setProgressOpen(true)}
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                aria-label="Open progress dashboard"
                title="Progress Dashboard"
              >
                <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden sm:inline">Progress</span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                aria-label="Open settings"
              >
                <Settings className="w-3.5 h-3.5 text-slate-300" />
                <span className="hidden sm:inline">Settings</span>
              </button>
              <button
                type="button"
                onClick={() => startDrill()}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-slate-950 shadow-sm shadow-cyan-500/30"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Start</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={togglePause}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
              >
                <Pause className="w-3.5 h-3.5" />
                {isPaused ? 'Resume' : 'Pause'}
              </button>
              <button
                type="button"
                onClick={restartDrill}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                title="Quick Restart (`)"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restart
              </button>
              <button
                type="button"
                onClick={() => stopDrill(true)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300"
              >
                <Square className="w-3.5 h-3.5" />
                Finish
              </button>
            </>
          )}
        </div>
      </header>

      {/* Imported Chart A-B Loop Bar */}
      {importedChart && (
        <ChartLoopBar
          chart={importedChart}
          settings={loopSettings}
          onChange={setLoopSettings}
          onUnload={() => {
            if (isPlaying) stopDrill(false);
            setImportedChart(null);
          }}
        />
      )}

      {/* Replay Slow-Mo Control Bar */}
      {replayActive && (
        <ReplayControlBar
          isPaused={replayPaused}
          speed={replaySpeed}
          currentTimeMs={replayTimeMs}
          durationMs={replayDurationMs}
          onTogglePause={() => setReplayPaused((p) => !p)}
          onChangeSpeed={setReplaySpeed}
          onScrub={(t) => {
            replayTimeRef.current = t;
            setReplayTimeMs(t);
            const replay = lastRunReplayRef.current;
            if (replay) {
              sessionRef.current?.start(replay.configSnapshot);
              clockRef.current?.stop();
              replayEventCursorRef.current = 0;
              while (
                replayEventCursorRef.current < replay.events.length &&
                replay.events[replayEventCursorRef.current].timeMs <= t
              ) {
                const ev = replay.events[replayEventCursorRef.current++];
                if (ev.type === 'down') judgementRef.current.handlePress(ev.lane, ev.timeMs);
                else judgementRef.current.handleRelease(ev.lane, ev.timeMs);
              }
              judgementRef.current.update(t);
            }
          }}
          onExit={() => setReplayActive(false)}
        />
      )}

      {/* Main Studio Area */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        <ConfigDrawer
          config={drillConfig}
          visual={visual}
          isOpen={configOpen}
          isPlaying={isPlaying}
          onToggleOpen={() => setConfigOpen((o) => !o)}
          onChange={setDrillConfig}
          onChangeVisual={setVisual}
          onFixWeakSpot={handleFixWeakSpot}
        />

        <main className="flex-1 min-w-0 min-h-0 relative">
          <PlayfieldCanvas
            audioClockRef={clockRef}
            inputManagerRef={inputRef}
            judgementEngine={judgementRef.current}
            keyMode={drillConfig.keyMode}
            keybinds={keybinds}
            gamepadBinds={gamepadBinds}
            visual={visual}
            onChangeVisual={setVisual}
            modalOpen={anyModalOpen}
            hudRef={hudRef}
          />
        </main>

        {/* Window-level drag-and-drop overlay */}
        {windowDropActive && (
          <div className="fixed inset-0 z-50 pointer-events-none bg-cyan-950/60 border-4 border-dashed border-cyan-400 flex items-center justify-center">
            <div className="rounded-2xl bg-slate-900/95 border border-cyan-400 px-8 py-5 text-center shadow-2xl">
              <div className="text-lg font-bold text-white">Drop .osu or .sm Chart</div>
              <div className="text-xs text-cyan-300 mt-1">Auto-detects 4K / 6K mania &amp; holds</div>
            </div>
          </div>
        )}
      </div>

      {/* Modals & Drawers */}
      <SettingsDrawer
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        keybinds={keybinds}
        onChangeKeybinds={setKeybinds}
        gamepadBinds={gamepadBinds}
        onChangeGamepadBinds={setGamepadBinds}
        audio={audio}
        onChangeAudio={setAudio}
        visual={visual}
        onChangeVisual={setVisual}
        gameplay={gameplay}
        onChangeGameplay={setGameplay}
        onOpenCalibration={() => setCalibrationOpen(true)}
        onOpenKeyboardTester={() => setKeyboardTestOpen(true)}
        onPreviewHitsound={handlePreviewHitsound}
        profilesStore={profilesStore}
        onSelectProfile={handleSelectProfile}
        onSaveToActiveProfile={() => {
          commitProfiles(
            updateProfileWithCurrent(
              profilesStore,
              profilesStore.activeProfileId,
              getCurrentHardwareSnapshot()
            )
          );
        }}
        onCreateProfile={(name) => {
          const created = createProfileFromCurrent(name, getCurrentHardwareSnapshot());
          commitProfiles({
            activeProfileId: created.id,
            profiles: [...profilesStore.profiles, created],
          });
        }}
        onRenameProfile={(id, name) => {
          commitProfiles(renameProfile(profilesStore, id, name));
        }}
        onDuplicateProfile={(id) => {
          commitProfiles(duplicateProfile(profilesStore, id));
        }}
        onDeleteProfile={(id) => {
          commitProfiles(deleteProfile(profilesStore, id));
        }}
        onExportProfiles={() => exportProfilesJson(profilesStore)}
        onImportProfiles={(json) => {
          const res = importProfilesJson(json, profilesStore);
          if (!res.ok) return { ok: false, error: res.error };
          commitProfiles(res.store);
          return { ok: true, count: res.importedCount };
        }}
      />

      <CalibrationModal
        isOpen={calibrationOpen}
        currentOffsetMs={audio.audioOffsetMs}
        onApplyOffset={(ms) => setAudio((a) => ({ ...a, audioOffsetMs: ms }))}
        onClose={() => setCalibrationOpen(false)}
      />

      <PlaylistModal
        isOpen={playlistOpen}
        playlists={playlists}
        onSavePlaylists={(next) => {
          setPlaylists(next);
          saveCustomPlaylists(next);
        }}
        onRunPlaylist={runPlaylist}
        onClose={() => setPlaylistOpen(false)}
      />

      <DanModal
        isOpen={danOpen}
        clears={danClears}
        onStartDan={handleStartDan}
        onClose={() => setDanOpen(false)}
      />

      <ImportChartModal
        isOpen={importOpen}
        onImportChart={handleLoadImportedChart}
        onClose={() => setImportOpen(false)}
      />

      <KeyboardTesterModal
        isOpen={keyboardTestOpen}
        keyMode={drillConfig.keyMode}
        keybinds={keybinds}
        onClose={() => setKeyboardTestOpen(false)}
      />

      <ResultsModal
        result={latestResult}
        keybinds={keybinds}
        currentAudioOffsetMs={audio.audioOffsetMs}
        onApplyAudioOffset={(newMs) => {
          setAudio((a) => ({ ...a, audioOffsetMs: newMs }));
          showToast(`Audio Offset set to ${newMs > 0 ? `+${newMs}` : newMs} ms`, 1800);
        }}
        canWatchReplay={lastRunReplayRef.current !== null && lastRunReplayRef.current.events.length > 0}
        onWatchReplay={handleWatchReplay}
        onRetrySameSeed={handleRetrySameSeed}
        onMirrorRetry={handleMirrorRetry}
        onPlusFiveBpm={handlePlusFiveBpm}
        onClose={() => setLatestResult(null)}
      />

      <ProgressModal
        isOpen={progressOpen}
        history={history}
        currentConfig={drillConfig}
        onStartDrill={startDrill}
        onImportHistory={(entries) => {
          const merged = [...entries, ...history].slice(0, 250);
          setHistory(merged);
          saveDrillHistory(merged);
        }}
        onLoadConfig={(cfg) => {
          setImportedChart(null);
          setDrillConfig({ ...cfg, patternWeights: { ...cfg.patternWeights } });
        }}
        onClearHistory={() => {
          clearDrillHistory();
          setHistory([]);
        }}
        onClose={() => setProgressOpen(false)}
      />
    </div>
  );
}
