import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Play,
  Square,
  Pause,
  Settings,
  History,
  Activity,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { AudioClock } from './engine/audio.ts';
import { InputManager } from './engine/input.ts';
import { JudgementEngine } from './engine/judgement.ts';
import { SessionController } from './engine/sessionController.ts';
import {
  appendDrillHistory,
  clearDrillHistory,
  loadDrillHistory,
  loadPersistedSettings,
  savePersistedSettings,
} from './engine/storage.ts';
import { PlayfieldCanvas, type PlayfieldHudRef } from './components/PlayfieldCanvas.tsx';
import { ConfigDrawer } from './components/ConfigDrawer.tsx';
import { SettingsDrawer } from './components/SettingsDrawer.tsx';
import { CalibrationModal } from './components/CalibrationModal.tsx';
import { ResultsModal } from './components/ResultsModal.tsx';
import { HistoryModal } from './components/HistoryModal.tsx';
import {
  getPatternLabel,
  type AudioSettings,
  type DrillConfig,
  type DrillHistoryEntry,
  type DrillResult,
  type GameplaySettings,
  type KeybindsConfig,
  type VisualSettings,
} from './types/index.ts';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as Partial<HTMLElement>;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el.isContentEditable);
}

export default function App() {
  // Load persisted settings & history once synchronously on mount
  const initialRef = useRef<ReturnType<typeof loadPersistedSettings> | null>(null);
  if (initialRef.current === null) {
    initialRef.current = loadPersistedSettings();
  }
  const initial = initialRef.current;

  const [keybinds, setKeybinds] = useState<KeybindsConfig>(initial.keybinds);
  const [audio, setAudio] = useState<AudioSettings>(initial.audio);
  const [visual, setVisual] = useState<VisualSettings>(initial.visual);
  const [gameplay, setGameplay] = useState<GameplaySettings>(initial.gameplay);
  const [drillConfig, setDrillConfig] = useState<DrillConfig>(initial.drillConfig);
  const [history, setHistory] = useState<DrillHistoryEntry[]>(() => loadDrillHistory());

  const [configOpen, setConfigOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [calibrationOpen, setCalibrationOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [latestResult, setLatestResult] = useState<DrillResult | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const clockRef = useRef<AudioClock | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const judgementRef = useRef<JudgementEngine>(
    new JudgementEngine({
      laneCount: initial.drillConfig.keyMode === '4K' ? 4 : 6,
      preset: initial.gameplay.judgementPreset,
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

  const showToast = useCallback((text: string, durationMs = 1200) => {
    hudRef.current.toastText = text;
    toastClearAtRef.current =
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) + durationMs;
  }, []);

  // Initialize core engines once
  useEffect(() => {
    const clock = new AudioClock();
    clockRef.current = clock;

    const session = new SessionController({
      clock,
      judgement: judgementRef.current,
      onComplete: (result) => {
        hudRef.current.isPlaying = false;
        hudRef.current.isPaused = false;
        hudRef.current.bannerText = null;
        hudRef.current.progressRatio = null;
        hudRef.current.rampLabel = null;
        setIsPlaying(false);
        setIsPaused(false);
        setLatestResult(result);
        setHistory((prev) => appendDrillHistory(prev, result));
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
          judgementRef.current.handlePress(ev.lane, ev.songTimeMs);
          clock.triggerHitsound();
        }
      },
      onLaneRelease: (ev) => {
        if (session.getIsPlaying() && !session.getIsPaused()) {
          judgementRef.current.handleRelease(ev.lane, ev.songTimeMs);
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
  }, [initial.drillConfig.keyMode, initial.keybinds]);

  // Persist settings to localStorage whenever they change
  useEffect(() => {
    savePersistedSettings({
      version: 1,
      keybinds,
      audio,
      visual,
      gameplay,
      drillConfig,
    });
  }, [keybinds, audio, visual, gameplay, drillConfig]);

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
  }, [audio]);

  // Sync gameplay settings to JudgementEngine
  useEffect(() => {
    judgementRef.current.setPreset(gameplay.judgementPreset);
    judgementRef.current.setTailMode(gameplay.tailReleaseMode);
    judgementRef.current.setLaneCount(drillConfig.keyMode === '4K' ? 4 : 6);
  }, [gameplay, drillConfig.keyMode]);

  // Sync keybinds & modal gating to InputManager
  const anyModalOpen = settingsOpen || calibrationOpen || historyOpen || latestResult !== null;
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.setKeyMode(drillConfig.keyMode);
    input.setKeybinds(keybinds);
    input.setEnabled(!anyModalOpen);
  }, [drillConfig.keyMode, keybinds, anyModalOpen]);

  const startDrill = useCallback(
    (overrideConfig?: DrillConfig) => {
      const session = sessionRef.current;
      if (!session) return;
      const cfg = overrideConfig ?? drillConfig;
      if (overrideConfig) {
        setDrillConfig(overrideConfig);
      }
      setLatestResult(null);
      setSettingsOpen(false);
      setHistoryOpen(false);
      setCalibrationOpen(false);
      judgementRef.current.setLaneCount(cfg.keyMode === '4K' ? 4 : 6);
      inputRef.current?.setKeyMode(cfg.keyMode);
      session.start(cfg);
      hudRef.current.isPlaying = true;
      hudRef.current.isPaused = false;
      setIsPlaying(true);
      setIsPaused(false);
    },
    [drillConfig]
  );

  const stopDrill = useCallback((emitResults = false) => {
    const session = sessionRef.current;
    if (!session) return;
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

  const restartDrill = useCallback(() => {
    startDrill();
  }, [startDrill]);

  // Global keyboard-first shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;

      // Escape: close top-most modal/drawer, or pause/resume active drill
      if (e.code === 'Escape') {
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        if (historyOpen) {
          setHistoryOpen(false);
          return;
        }
        if (latestResult !== null) {
          setLatestResult(null);
          return;
        }
        if (calibrationOpen) {
          setCalibrationOpen(false);
          return;
        }
        if (isPlaying) {
          e.preventDefault();
          togglePause();
        }
        return;
      }

      if (isEditableTarget(e.target) || anyModalOpen) return;

      // Quick Restart (` or R when paused/endless & not conflicting with gameplay keys)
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

      // Start drill with Enter when stopped
      if (e.code === 'Enter' && !isPlaying) {
        e.preventDefault();
        startDrill();
        return;
      }

      // Scroll speed - / = (+)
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

      // Live BPM +/- hotkeys: [ / ]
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

      // Settings shortcut (,) when not actively playing
      if (e.code === 'Comma' && !isPlaying) {
        e.preventDefault();
        setSettingsOpen((o) => !o);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    settingsOpen,
    historyOpen,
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
    startDrill({ ...latestResult.configSnapshot });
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

  return (
    <div className="h-[100dvh] w-screen safe-shell flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      {/* Top Studio Header */}
      <header className="h-10 sm:h-12 [@media(max-height:500px)]:h-10 shrink-0 border-b border-slate-800 bg-slate-900/95 px-2.5 sm:px-4 flex items-center justify-between gap-2 sm:gap-4 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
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
            <span className="font-bold text-sm tracking-tight text-white">
              VSRG Trainer
            </span>
          </div>
          <span className="hidden md:inline-block h-4 w-px bg-slate-700" />
          <div className="hidden md:flex items-center gap-2 text-xs font-mono text-slate-400 truncate">
            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-semibold">
              {drillConfig.keyMode}
            </span>
            <span className="text-slate-200 font-sans font-medium">
              {getPatternLabel(drillConfig.patternType)}
            </span>
            <span className="hidden lg:inline">·</span>
            <span className="hidden lg:inline">
              {drillConfig.trainingMode === 'ramp'
                ? `Ramp ${drillConfig.rampStartBpm}→${drillConfig.rampMaxBpm}`
                : `${drillConfig.bpm} BPM`}
            </span>
            <span className="hidden lg:inline">·</span>
            <span className="hidden lg:inline">1/{drillConfig.subdivision}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isPlaying ? (
            <>
              <button
                type="button"
                onClick={() => setCalibrationOpen(true)}
                className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors"
                title="Calibrate Offset"
              >
                <Activity className="w-3.5 h-3.5 text-cyan-400" />
                <span className="font-mono">
                  {audio.audioOffsetMs > 0 ? `+${audio.audioOffsetMs}` : audio.audioOffsetMs}ms
                </span>
              </button>
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors"
                aria-label="Open history"
              >
                <History className="w-3.5 h-3.5 text-slate-300" />
                <span className="hidden sm:inline">History</span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors"
                aria-label="Open settings"
              >
                <Settings className="w-3.5 h-3.5 text-slate-300" />
                <span className="hidden sm:inline">Settings</span>
              </button>
              <button
                type="button"
                onClick={() => startDrill()}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors shadow-sm shadow-cyan-500/30"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Start Drill
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={togglePause}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors"
              >
                <Pause className="w-3.5 h-3.5" />
                {isPaused ? 'Resume' : 'Pause'}
              </button>
              <button
                type="button"
                onClick={restartDrill}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors"
                title="Quick Restart (`)"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restart
              </button>
              <button
                type="button"
                onClick={() => stopDrill(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 transition-colors"
              >
                <Square className="w-3.5 h-3.5" />
                Finish
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main Studio Area */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <ConfigDrawer
          config={drillConfig}
          visual={visual}
          isOpen={configOpen}
          isPlaying={isPlaying}
          onToggleOpen={() => setConfigOpen((o) => !o)}
          onChange={setDrillConfig}
          onChangeVisual={setVisual}
        />

        <main className="flex-1 min-w-0 min-h-0 relative">
          <PlayfieldCanvas
            audioClockRef={clockRef}
            inputManagerRef={inputRef}
            judgementEngine={judgementRef.current}
            keyMode={drillConfig.keyMode}
            keybinds={keybinds}
            visual={visual}
            onChangeVisual={setVisual}
            modalOpen={anyModalOpen}
            hudRef={hudRef}
          />
        </main>
      </div>

      {/* Modals & Drawers */}
      <SettingsDrawer
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        keybinds={keybinds}
        onChangeKeybinds={setKeybinds}
        audio={audio}
        onChangeAudio={setAudio}
        visual={visual}
        onChangeVisual={setVisual}
        gameplay={gameplay}
        onChangeGameplay={setGameplay}
        onOpenCalibration={() => setCalibrationOpen(true)}
      />

      <CalibrationModal
        isOpen={calibrationOpen}
        currentOffsetMs={audio.audioOffsetMs}
        onApplyOffset={(ms) => setAudio((a) => ({ ...a, audioOffsetMs: ms }))}
        onClose={() => setCalibrationOpen(false)}
      />

      <ResultsModal
        result={latestResult}
        keybinds={keybinds}
        onRetrySameSeed={handleRetrySameSeed}
        onMirrorRetry={handleMirrorRetry}
        onPlusFiveBpm={handlePlusFiveBpm}
        onClose={() => setLatestResult(null)}
      />

      <HistoryModal
        isOpen={historyOpen}
        history={history}
        onLoadConfig={(cfg) => {
          setDrillConfig({ ...cfg, patternWeights: { ...cfg.patternWeights } });
        }}
        onClearHistory={() => {
          clearDrillHistory();
          setHistory([]);
        }}
        onClose={() => setHistoryOpen(false)}
      />
    </div>
  );
}
