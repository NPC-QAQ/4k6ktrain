import { useEffect, useState } from 'react';
import { X, Volume2, VolumeX, Keyboard, Activity, RotateCcw } from 'lucide-react';
import {
  DEFAULT_KEYBINDS,
  DEFAULT_VISUAL_SETTINGS,
  formatKeyCode,
  type AudioSettings,
  type GameplaySettings,
  type KeyMode,
  type KeybindsConfig,
  type NoteStyle,
  type VisualSettings,
} from '../types/index.ts';
import { remapLaneKey } from '../engine/input.ts';

interface SettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  keybinds: KeybindsConfig;
  onChangeKeybinds: (kb: KeybindsConfig) => void;
  audio: AudioSettings;
  onChangeAudio: (updater: (prev: AudioSettings) => AudioSettings) => void;
  visual: VisualSettings;
  onChangeVisual: (updater: (prev: VisualSettings) => VisualSettings) => void;
  gameplay: GameplaySettings;
  onChangeGameplay: (updater: (prev: GameplaySettings) => GameplaySettings) => void;
  onOpenCalibration: () => void;
}

type Tab = 'playfield' | 'audio' | 'keybinds' | 'judgement';

export function SettingsDrawer({
  isOpen,
  onClose,
  keybinds,
  onChangeKeybinds,
  audio,
  onChangeAudio,
  visual,
  onChangeVisual,
  gameplay,
  onChangeGameplay,
  onOpenCalibration,
}: SettingsDrawerProps) {
  const [tab, setTab] = useState<Tab>('playfield');
  const [kbMode, setKbMode] = useState<KeyMode>('4K');
  const [captureLane, setCaptureLane] = useState<number | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setCaptureLane(null);
      setCaptureError(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (captureLane === null) return;
    const handleCapture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCaptureLane(null);
        setCaptureError(null);
        return;
      }
      const res = remapLaneKey(keybinds, kbMode, captureLane, e.code);
      if (res.ok) {
        onChangeKeybinds(res.keybinds);
        setCaptureLane(null);
        setCaptureError(null);
      } else {
        setCaptureError(res.error ?? 'Key already bound.');
      }
    };
    window.addEventListener('keydown', handleCapture, true);
    return () => window.removeEventListener('keydown', handleCapture, true);
  }, [captureLane, keybinds, kbMode, onChangeKeybinds]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/60 backdrop-blur-[2px]">
      <div className="flex-1" onClick={onClose} />
      <div
        className="w-full max-w-md h-full bg-slate-900 border-l border-slate-700 shadow-2xl flex flex-col"
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <h2 className="text-base font-bold text-white tracking-tight">Studio Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-4 border-b border-slate-800 bg-slate-950/40 text-xs font-semibold">
          {([
            ['playfield', 'Skin'],
            ['audio', 'Audio'],
            ['keybinds', 'Keys'],
            ['judgement', 'Timing'],
          ] as Array<[Tab, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setCaptureLane(null);
                setCaptureError(null);
              }}
              className={`py-2.5 border-b-2 transition-colors ${
                tab === id
                  ? 'border-cyan-400 text-cyan-300 bg-slate-900/60'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-sm">
          {tab === 'playfield' && (
            <>
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300 font-medium">Scroll Speed (Visible Window)</span>
                  <span className="font-mono text-cyan-300 tabular-nums">{visual.scrollWindowMs} ms</span>
                </div>
                <input
                  type="range"
                  min={300}
                  max={1200}
                  step={25}
                  value={visual.scrollWindowMs}
                  onChange={(e) =>
                    onChangeVisual((v) => ({ ...v, scrollWindowMs: Number(e.target.value) }))
                  }
                  className="w-full"
                />
                <p className="text-[11px] text-slate-500">Lower = faster scroll. Shortcuts: - / +</p>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs text-slate-300 font-medium">Scroll Direction</span>
                <div className="grid grid-cols-2 gap-2">
                  {(['downscroll', 'upscroll'] as const).map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => onChangeVisual((v) => ({ ...v, scrollDirection: dir }))}
                      className={`py-2 rounded-lg text-xs font-semibold capitalize border transition-colors ${
                        visual.scrollDirection === dir
                          ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      {dir}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs text-slate-300 font-medium">Note Design</span>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    ['bars', 'Tabs'],
                    ['circles', 'Circles'],
                    ['arrows', 'Arrows'],
                  ] as Array<[NoteStyle, string]>).map(([style, label]) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => onChangeVisual((v) => ({ ...v, noteStyle: style }))}
                      className={`py-2 rounded-lg text-xs font-semibold border transition-colors ${
                        visual.noteStyle === style
                          ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Responsive Auto-Resize */}
              <div className="space-y-2.5 pt-3 border-t border-slate-800">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs text-slate-200 font-semibold">Auto-Resize to Device</div>
                    <div className="text-[11px] text-slate-500">
                      Fits playfield &amp; HUD to current screen size
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={visual.autoResize}
                    onClick={() =>
                      onChangeVisual((v) => ({ ...v, autoResize: !v.autoResize }))
                    }
                    className={`w-10 h-5 rounded-full transition-colors relative shrink-0 ${
                      visual.autoResize ? 'bg-cyan-500' : 'bg-slate-700'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                        visual.autoResize ? 'left-5' : 'left-0.5'
                      }`}
                    />
                  </button>
                </div>

                {visual.autoResize ? (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-300 font-medium">Track Width (Scale)</span>
                      <span className="font-mono text-cyan-300 tabular-nums">
                        {Math.round(visual.playfieldScale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1.6}
                      step={0.02}
                      value={visual.playfieldScale}
                      onChange={(e) =>
                        onChangeVisual((v) => ({ ...v, playfieldScale: Number(e.target.value) }))
                      }
                      className="w-full"
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-300 font-medium">Track Width (Lane px)</span>
                      <span className="font-mono text-slate-300 tabular-nums">
                        {visual.laneWidthPx} px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={36}
                      max={180}
                      step={2}
                      value={visual.laneWidthPx}
                      onChange={(e) =>
                        onChangeVisual((v) => ({ ...v, laneWidthPx: Number(e.target.value) }))
                      }
                      className="w-full"
                    />
                  </div>
                )}
              </div>

              {/* Playing Bar Customization */}
              <div className="space-y-3 pt-3 border-t border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-cyan-300 uppercase tracking-wider">
                    Playing Bar
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeVisual((v) => ({
                        ...v,
                        autoResize: DEFAULT_VISUAL_SETTINGS.autoResize,
                        playfieldScale: DEFAULT_VISUAL_SETTINGS.playfieldScale,
                        laneWidthPx: DEFAULT_VISUAL_SETTINGS.laneWidthPx,
                        receptorPositionPct: DEFAULT_VISUAL_SETTINGS.receptorPositionPct,
                        playingBarHeightPx: DEFAULT_VISUAL_SETTINGS.playingBarHeightPx,
                        playingBarLineThicknessPx: DEFAULT_VISUAL_SETTINGS.playingBarLineThicknessPx,
                        playingBarOpacity: DEFAULT_VISUAL_SETTINGS.playingBarOpacity,
                        lanePaddingPx: DEFAULT_VISUAL_SETTINGS.lanePaddingPx,
                      }))
                    }
                    className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-cyan-300 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset Layout
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300 font-medium">Bar Position</span>
                    <span className="font-mono text-cyan-300 tabular-nums">
                      {Math.round(visual.receptorPositionPct)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={55}
                    max={95}
                    step={1}
                    value={visual.receptorPositionPct}
                    onChange={(e) =>
                      onChangeVisual((v) => ({ ...v, receptorPositionPct: Number(e.target.value) }))
                    }
                    className="w-full"
                  />
                  <p className="text-[11px] text-slate-500">
                    Tip: drag the ≡ handles on the playfield (double-click to reset to 84%).
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300 font-medium">Bar / Note Thickness</span>
                    <span className="font-mono text-slate-300 tabular-nums">
                      {visual.playingBarHeightPx} px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={36}
                    step={1}
                    value={visual.playingBarHeightPx}
                    onChange={(e) =>
                      onChangeVisual((v) => ({ ...v, playingBarHeightPx: Number(e.target.value) }))
                    }
                    className="w-full"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300 font-medium">Hit-Line Thickness</span>
                    <span className="font-mono text-slate-300 tabular-nums">
                      {visual.playingBarLineThicknessPx} px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={8}
                    step={1}
                    value={visual.playingBarLineThicknessPx}
                    onChange={(e) =>
                      onChangeVisual((v) => ({
                        ...v,
                        playingBarLineThicknessPx: Number(e.target.value),
                      }))
                    }
                    className="w-full"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300 font-medium">Bar Opacity</span>
                    <span className="font-mono text-slate-300 tabular-nums">
                      {Math.round(visual.playingBarOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={1.0}
                    step={0.05}
                    value={visual.playingBarOpacity}
                    onChange={(e) =>
                      onChangeVisual((v) => ({ ...v, playingBarOpacity: Number(e.target.value) }))
                    }
                    className="w-full"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300 font-medium">Note Side Padding</span>
                    <span className="font-mono text-slate-300 tabular-nums">
                      {visual.lanePaddingPx} px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={1}
                    value={visual.lanePaddingPx}
                    onChange={(e) =>
                      onChangeVisual((v) => ({ ...v, lanePaddingPx: Number(e.target.value) }))
                    }
                    className="w-full"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-300 font-medium">Lane Cover</span>
                  <div className="flex gap-1 text-[11px]">
                    {(['hidden', 'sudden'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => onChangeVisual((v) => ({ ...v, laneCoverMode: m }))}
                        className={`px-2 py-0.5 rounded capitalize ${
                          visual.laneCoverMode === m
                            ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {m === 'sudden' ? 'Sudden+' : 'Hidden'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={60}
                    step={2}
                    value={visual.laneCoverPct}
                    onChange={(e) =>
                      onChangeVisual((v) => ({ ...v, laneCoverPct: Number(e.target.value) }))
                    }
                    className="flex-1"
                  />
                  <span className="w-10 text-right font-mono text-xs text-slate-300 tabular-nums">
                    {visual.laneCoverPct}%
                  </span>
                </div>
              </div>
            </>
          )}

          {tab === 'audio' && (
            <>
              <div className="space-y-2 rounded-xl bg-slate-950/70 border border-slate-800 p-4">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300 font-medium">Audio / Input Offset</span>
                  <span className="font-mono font-bold text-cyan-300 tabular-nums">
                    {audio.audioOffsetMs > 0 ? `+${audio.audioOffsetMs}` : audio.audioOffsetMs} ms
                  </span>
                </div>
                <input
                  type="range"
                  min={-200}
                  max={200}
                  step={1}
                  value={audio.audioOffsetMs}
                  onChange={(e) =>
                    onChangeAudio((a) => ({ ...a, audioOffsetMs: Number(e.target.value) }))
                  }
                  className="w-full"
                />
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCalibration();
                  }}
                  className="w-full mt-2 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 transition-colors"
                >
                  <Activity className="w-3.5 h-3.5" />
                  Launch Interactive Offset Calibration
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => onChangeAudio((a) => ({ ...a, backingEnabled: !a.backingEnabled }))}
                    className="flex items-center gap-1.5 font-medium text-slate-200"
                  >
                    {audio.backingEnabled ? (
                      <Volume2 className="w-4 h-4 text-cyan-400" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-slate-500" />
                    )}
                    Backing Track
                  </button>
                  <span className="font-mono text-slate-400">
                    {Math.round(audio.backingVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={audio.backingVolume}
                  onChange={(e) =>
                    onChangeAudio((a) => ({ ...a, backingVolume: Number(e.target.value) }))
                  }
                  className="w-full"
                />
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {(['drums', 'woodblock'] as const).map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => onChangeAudio((a) => ({ ...a, backingStyle: style }))}
                      className={`py-1.5 rounded-lg text-xs font-semibold capitalize border transition-colors ${
                        audio.backingStyle === style
                          ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      {style === 'drums' ? 'Kick / Snare / Hat' : 'Woodblock Click'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-slate-800">
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeAudio((a) => ({ ...a, hitsoundEnabled: !a.hitsoundEnabled }))
                    }
                    className="flex items-center gap-1.5 font-medium text-slate-200"
                  >
                    {audio.hitsoundEnabled ? (
                      <Volume2 className="w-4 h-4 text-cyan-400" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-slate-500" />
                    )}
                    Hitsounds
                  </button>
                  <span className="font-mono text-slate-400">
                    {Math.round(audio.hitsoundVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={audio.hitsoundVolume}
                  onChange={(e) =>
                    onChangeAudio((a) => ({ ...a, hitsoundVolume: Number(e.target.value) }))
                  }
                  className="w-full"
                />
              </div>
            </>
          )}

          {tab === 'keybinds' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <Keyboard className="w-4 h-4 text-cyan-400" />
                  Configure Lane Keys
                </div>
                <div className="flex gap-1">
                  {(['4K', '6K'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setKbMode(m);
                        setCaptureLane(null);
                        setCaptureError(null);
                      }}
                      className={`px-3 py-1 rounded text-xs font-semibold ${
                        kbMode === m
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {keybinds[kbMode].map((code, idx) => {
                  const isCapturing = captureLane === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setCaptureLane(idx);
                        setCaptureError(null);
                      }}
                      className={`h-16 rounded-xl border font-mono font-bold flex flex-col items-center justify-center transition-all ${
                        isCapturing
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200 animate-pulse'
                          : 'border-slate-700 bg-slate-950 text-slate-100 hover:border-cyan-500/60'
                      }`}
                    >
                      <span className="text-[10px] font-sans font-normal text-slate-500">
                        Lane {idx + 1}
                      </span>
                      <span className="text-lg">{isCapturing ? 'Press key...' : formatKeyCode(code)}</span>
                    </button>
                  );
                })}
              </div>

              {captureError && (
                <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                  {captureError}
                </p>
              )}

              <button
                type="button"
                onClick={() => {
                  onChangeKeybinds({
                    '4K': [...DEFAULT_KEYBINDS['4K']] as [string, string, string, string],
                    '6K': [...DEFAULT_KEYBINDS['6K']] as [string, string, string, string, string, string],
                  });
                  setCaptureLane(null);
                  setCaptureError(null);
                }}
                className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Default Keybinds (DFJK / SDFJKL)
              </button>
            </div>
          )}

          {tab === 'judgement' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-300">Judgement Preset</span>
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => onChangeGameplay((g) => ({ ...g, judgementPreset: 'standard' }))}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      gameplay.judgementPreset === 'standard'
                        ? 'bg-cyan-500/15 border-cyan-500/50'
                        : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-bold text-white">Standard</div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                      ±22 / 45 / 90 / 135 / 180 ms
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeGameplay((g) => ({ ...g, judgementPreset: 'strict' }))}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      gameplay.judgementPreset === 'strict'
                        ? 'bg-cyan-500/15 border-cyan-500/50'
                        : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-bold text-white">Strict (Etterna J4-like)</div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                      ±16 / 40 / 73 / 103 / 127 ms
                    </div>
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-slate-800">
                <span className="text-xs font-semibold text-slate-300">Hold Note (LN) Tail Mode</span>
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => onChangeGameplay((g) => ({ ...g, tailReleaseMode: 'lenient' }))}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      gameplay.tailReleaseMode === 'lenient'
                        ? 'bg-cyan-500/15 border-cyan-500/50'
                        : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-bold text-white">Lenient</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Holding through the tail grants full credit; releasing early breaks combo.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeGameplay((g) => ({ ...g, tailReleaseMode: 'strict' }))}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      gameplay.tailReleaseMode === 'strict'
                        ? 'bg-cyan-500/15 border-cyan-500/50'
                        : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-bold text-white">Strict</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Tail release judged with 1.5× tap windows; early drop or holding too late penalizes accuracy.
                    </div>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
