import { useEffect, useState } from 'react';
import { X, Volume2, VolumeX, Keyboard, Activity, RotateCcw, Plus, Copy, Trash2, Edit3, Save, Download, Upload } from 'lucide-react';
import {
  DEFAULT_GAMEPAD_BINDS,
  DEFAULT_KEYBINDS,
  DEFAULT_VISUAL_SETTINGS,
  formatKeyCode,
  type AudioSettings,
  type GamepadBindsConfig,
  type GameplaySettings,
  type HitsoundPack,
  type KeyMode,
  type KeybindsConfig,
  type LaneColorPreset,
  type NoteStyle,
  type ReadingMod,
  type ScrollMode,
  type VisualSettings,
} from '../types/index.ts';
import { remapLaneKey } from '../engine/input.ts';
import { GamepadPoller } from '../engine/gamepad.ts';
import { JUDGEMENT_PRESET_META, getPresetWindows } from '../engine/judgement.ts';
import { LANE_COLOR_PRESETS, SNAP_LEGEND } from '../engine/snapColor.ts';
import {
  bmsGnToScrollWindowMs,
  cmodToScrollWindowMs,
  osuSpeedToScrollWindowMs,
  scrollWindowMsToBmsGn,
  scrollWindowMsToCmod,
  scrollWindowMsToOsuSpeed,
} from '../engine/scrollConverter.ts';
import type { ProfilesStore } from '../engine/profiles.ts';

interface SettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  keybinds: KeybindsConfig;
  onChangeKeybinds: (kb: KeybindsConfig) => void;
  gamepadBinds: GamepadBindsConfig;
  onChangeGamepadBinds: (gb: GamepadBindsConfig) => void;
  audio: AudioSettings;
  onChangeAudio: (updater: (prev: AudioSettings) => AudioSettings) => void;
  visual: VisualSettings;
  onChangeVisual: (updater: (prev: VisualSettings) => VisualSettings) => void;
  gameplay: GameplaySettings;
  onChangeGameplay: (updater: (prev: GameplaySettings) => GameplaySettings) => void;
  onOpenCalibration: () => void;
  onOpenKeyboardTester: () => void;
  onPreviewHitsound: (pack: HitsoundPack) => void;
  profilesStore: ProfilesStore;
  onSelectProfile: (id: string) => void;
  onSaveToActiveProfile: () => void;
  onCreateProfile: (name: string) => void;
  onRenameProfile: (id: string, name: string) => void;
  onDuplicateProfile: (id: string) => void;
  onDeleteProfile: (id: string) => void;
  onExportProfiles: () => string;
  onImportProfiles: (json: string) => { ok: true; count: number } | { ok: false; error: string };
}

type Tab = 'playfield' | 'audio' | 'keybinds' | 'judgement' | 'profiles';

export function SettingsDrawer({
  isOpen,
  onClose,
  keybinds,
  onChangeKeybinds,
  gamepadBinds,
  onChangeGamepadBinds,
  audio,
  onChangeAudio,
  visual,
  onChangeVisual,
  gameplay,
  onChangeGameplay,
  onOpenCalibration,
  onOpenKeyboardTester,
  onPreviewHitsound,
  profilesStore,
  onSelectProfile,
  onSaveToActiveProfile,
  onCreateProfile,
  onRenameProfile,
  onDuplicateProfile,
  onDeleteProfile,
  onExportProfiles,
  onImportProfiles,
}: SettingsDrawerProps) {
  const [tab, setTab] = useState<Tab>('playfield');
  const [kbMode, setKbMode] = useState<KeyMode>('4K');
  const [captureLane, setCaptureLane] = useState<number | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [gpCaptureLane, setGpCaptureLane] = useState<number | null>(null);
  const [gpName, setGpName] = useState<string | null>(null);
  const [profileStatus, setProfileStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const poller = new GamepadPoller();
    setGpName(poller.getConnectedName());
    if (gpCaptureLane === null) return;
    let raf = 0;
    const scan = () => {
      const btn = poller.detectFirstPressedButton();
      if (btn !== null) {
        if (kbMode === '4K') {
          const next = [...gamepadBinds['4K']] as [number, number, number, number];
          next[gpCaptureLane] = btn;
          onChangeGamepadBinds({ ...gamepadBinds, '4K': next });
        } else {
          const next = [...gamepadBinds['6K']] as [number, number, number, number, number, number];
          next[gpCaptureLane] = btn;
          onChangeGamepadBinds({ ...gamepadBinds, '6K': next });
        }
        setGpCaptureLane(null);
        return;
      }
      raf = requestAnimationFrame(scan);
    };
    raf = requestAnimationFrame(scan);
    return () => cancelAnimationFrame(raf);
  }, [isOpen, gpCaptureLane, kbMode, gamepadBinds, onChangeGamepadBinds]);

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
        <div className="grid grid-cols-5 border-b border-slate-800 bg-slate-950/40 text-xs font-semibold">
          {([
            ['playfield', 'Skin'],
            ['audio', 'Audio'],
            ['keybinds', 'Keys'],
            ['judgement', 'Timing'],
            ['profiles', 'Profiles'],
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
                {/* Game Scroll-Speed Converter */}
                <div className="grid grid-cols-3 gap-1.5 pt-1.5">
                  <label className="rounded-lg bg-slate-950/70 border border-slate-800 px-2 py-1 text-[10px]">
                    <span className="text-slate-500 block">osu! Speed</span>
                    <input
                      type="number"
                      min={1}
                      max={40}
                      step={0.5}
                      value={scrollWindowMsToOsuSpeed(visual.scrollWindowMs)}
                      onChange={(e) => {
                        const ms = osuSpeedToScrollWindowMs(Number(e.target.value));
                        onChangeVisual((v) => ({ ...v, scrollWindowMs: ms }));
                      }}
                      className="w-full bg-transparent text-cyan-300 font-mono font-semibold text-xs focus:outline-none"
                    />
                  </label>
                  <label className="rounded-lg bg-slate-950/70 border border-slate-800 px-2 py-1 text-[10px]">
                    <span className="text-slate-500 block">SM CMod</span>
                    <input
                      type="number"
                      min={300}
                      max={1200}
                      step={10}
                      value={scrollWindowMsToCmod(visual.scrollWindowMs)}
                      onChange={(e) => {
                        const ms = cmodToScrollWindowMs(Number(e.target.value));
                        onChangeVisual((v) => ({ ...v, scrollWindowMs: ms }));
                      }}
                      className="w-full bg-transparent text-cyan-300 font-mono font-semibold text-xs focus:outline-none"
                    />
                  </label>
                  <label className="rounded-lg bg-slate-950/70 border border-slate-800 px-2 py-1 text-[10px]">
                    <span className="text-slate-500 block">BMS GN</span>
                    <input
                      type="number"
                      min={150}
                      max={600}
                      step={5}
                      value={scrollWindowMsToBmsGn(visual.scrollWindowMs)}
                      onChange={(e) => {
                        const ms = bmsGnToScrollWindowMs(Number(e.target.value));
                        onChangeVisual((v) => ({ ...v, scrollWindowMs: ms }));
                      }}
                      className="w-full bg-transparent text-cyan-300 font-mono font-semibold text-xs focus:outline-none"
                    />
                  </label>
                </div>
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

              {/* Note Color Mode & Lane Skins */}
              <div className="space-y-2.5 pt-3 border-t border-slate-800">
                <span className="text-xs text-slate-300 font-medium">Note Color Mode</span>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    ['lane', 'Per-Lane Skin'],
                    ['snap', 'Snap Quantization'],
                  ] as const).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onChangeVisual((v) => ({ ...v, noteColorMode: mode }))}
                      className={`py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        visual.noteColorMode === mode
                          ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {visual.noteColorMode === 'snap' ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {SNAP_LEGEND.map((s) => (
                      <span
                        key={s.label}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] font-mono text-slate-300"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: s.color }}
                        />
                        {s.label}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-2 pt-1">
                    <div className="grid grid-cols-5 gap-1">
                      {(['classic', 'o2jam', 'quaver', 'cyber', 'custom'] as LaneColorPreset[]).map(
                        (preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() =>
                              onChangeVisual((v) => ({ ...v, laneColorPreset: preset }))
                            }
                            className={`py-1 rounded text-[10px] font-semibold capitalize border ${
                              visual.laneColorPreset === preset
                                ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                                : 'bg-slate-800 border-slate-700 text-slate-400'
                            }`}
                          >
                            {preset === 'custom' ? 'Custom' : LANE_COLOR_PRESETS[preset].label}
                          </button>
                        )
                      )}
                    </div>

                    {visual.laneColorPreset === 'custom' && (
                      <div className="space-y-2 rounded-lg bg-slate-950/70 border border-slate-800 p-2.5">
                        {(['4K', '6K'] as const).map((m) => (
                          <div key={m} className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-mono text-slate-400 w-6">{m}</span>
                            <div className="flex gap-1.5 flex-1 justify-end">
                              {visual.customLaneColors[m].map((hex, idx) => (
                                <input
                                  key={idx}
                                  type="color"
                                  value={hex}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    onChangeVisual((v) => {
                                      const nextArr = [...v.customLaneColors[m]];
                                      nextArr[idx] = val;
                                      return {
                                        ...v,
                                        customLaneColors: {
                                          ...v.customLaneColors,
                                          [m]: nextArr,
                                        } as VisualSettings['customLaneColors'],
                                      };
                                    });
                                  }}
                                  className="w-7 h-7 rounded cursor-pointer border border-slate-700 bg-transparent p-0"
                                  title={`${m} Lane ${idx + 1}`}
                                />
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <label className="flex items-center justify-between pt-2 text-xs text-slate-300 cursor-pointer">
                  <span>Show Live Keypress &amp; KPS Overlay</span>
                  <input
                    type="checkbox"
                    checked={visual.showKpsOverlay}
                    onChange={(e) =>
                      onChangeVisual((v) => ({ ...v, showKpsOverlay: e.target.checked }))
                    }
                    className="accent-cyan-400"
                  />
                </label>

                {/* Reading Modifiers */}
                <div className="space-y-2 pt-3 border-t border-slate-800">
                  <span className="text-xs font-semibold text-cyan-300 uppercase tracking-wider">
                    Reading Mods
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      ['none', 'Normal'],
                      ['fade_in', 'Fade-In'],
                      ['fade_out', 'Fade-Out'],
                    ] as Array<[ReadingMod, string]>).map(([mod, label]) => (
                      <button
                        key={mod}
                        type="button"
                        onClick={() => onChangeVisual((v) => ({ ...v, readingMod: mod }))}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold border ${
                          visual.readingMod === mod
                            ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                            : 'bg-slate-800 border-slate-700 text-slate-400'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {([
                      ['constant', 'Constant (C-Mod)'],
                      ['bpm_linked', 'BPM-Linked (X-Mod)'],
                    ] as Array<[ScrollMode, string]>).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onChangeVisual((v) => ({ ...v, scrollMode: mode }))}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold border ${
                          visual.scrollMode === mode
                            ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                            : 'bg-slate-800 border-slate-700 text-slate-400'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center justify-between pt-1 text-xs text-slate-300 cursor-pointer">
                    <span>Hit-Position Ghosts (220ms)</span>
                    <input
                      type="checkbox"
                      checked={visual.hitPositionGhosts}
                      onChange={(e) =>
                        onChangeVisual((v) => ({ ...v, hitPositionGhosts: e.target.checked }))
                      }
                      className="accent-cyan-400"
                    />
                  </label>
                  <label className="flex items-center justify-between pt-1 text-xs text-slate-300 cursor-pointer">
                    <span>Early / Late Receptor Flash</span>
                    <input
                      type="checkbox"
                      checked={visual.earlyLateReceptorFlash}
                      onChange={(e) =>
                        onChangeVisual((v) => ({ ...v, earlyLateReceptorFlash: e.target.checked }))
                      }
                      className="accent-cyan-400"
                    />
                  </label>
                  <label className="flex items-center justify-between pt-1 text-xs text-slate-300 cursor-pointer">
                    <span>Zen Mode (Hide HUD · Tab)</span>
                    <input
                      type="checkbox"
                      checked={visual.zenMode}
                      onChange={(e) =>
                        onChangeVisual((v) => ({ ...v, zenMode: e.target.checked }))
                      }
                      className="accent-cyan-400"
                    />
                  </label>

                  {/* Eye-Anchor Reading Guide */}
                  <div className="pt-2 space-y-1.5 border-t border-slate-800/70">
                    <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                      <span>Eye-Anchor Reading Guide</span>
                      <input
                        type="checkbox"
                        checked={visual.eyeAnchorEnabled}
                        onChange={(e) =>
                          onChangeVisual((v) => ({ ...v, eyeAnchorEnabled: e.target.checked }))
                        }
                        className="accent-cyan-400"
                      />
                    </label>
                    {visual.eyeAnchorEnabled && (
                      <div className="space-y-1.5 pl-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-400">Guide Position</span>
                          <span className="font-mono text-cyan-300">{visual.eyeAnchorPct}%</span>
                        </div>
                        <input
                          type="range"
                          min={15}
                          max={65}
                          step={1}
                          value={visual.eyeAnchorPct}
                          onChange={(e) =>
                            onChangeVisual((v) => ({ ...v, eyeAnchorPct: Number(e.target.value) }))
                          }
                          className="w-full"
                        />
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-400">Guide Opacity</span>
                          <span className="font-mono text-slate-300">
                            {Math.round(visual.eyeAnchorOpacity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={0.9}
                          step={0.05}
                          value={visual.eyeAnchorOpacity}
                          onChange={(e) =>
                            onChangeVisual((v) => ({
                              ...v,
                              eyeAnchorOpacity: Number(e.target.value),
                            }))
                          }
                          className="w-full"
                        />
                      </div>
                    )}
                  </div>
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

              <div className="space-y-2 rounded-xl bg-slate-950/70 border border-slate-800 p-4">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300 font-medium">Visual Offset (Notes Only)</span>
                  <span className="font-mono font-bold text-amber-300 tabular-nums">
                    {visual.visualOffsetMs > 0 ? `+${visual.visualOffsetMs}` : visual.visualOffsetMs} ms
                  </span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  step={1}
                  value={visual.visualOffsetMs}
                  onChange={(e) =>
                    onChangeVisual((v) => ({ ...v, visualOffsetMs: Number(e.target.value) }))
                  }
                  className="w-full"
                />
                <p className="text-[11px] text-slate-500">
                  Shifts rendered note Y-positions without affecting judgement timing.
                </p>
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

                <div className="space-y-1.5 pt-2">
                  <span className="text-xs text-slate-300 font-medium">Hitsound Pack</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      ['soft_click', 'Soft Click'],
                      ['mechanical', 'Mechanical'],
                      ['clap', 'Clap'],
                      ['woodblock', 'Woodblock'],
                      ['synth_tick', 'Synth Tick'],
                    ] as Array<[HitsoundPack, string]>).map(([pack, label]) => (
                      <button
                        key={pack}
                        type="button"
                        onClick={() => {
                          onChangeAudio((a) => ({ ...a, hitsoundPack: pack }));
                          onPreviewHitsound(pack);
                        }}
                        className={`py-1.5 px-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                          audio.hitsoundPack === pack
                            ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                            : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-3 border-t border-slate-800">
                  <div className="flex items-center justify-between text-xs">
                    <label className="flex items-center gap-2 text-slate-200 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={audio.lnReleaseTickEnabled}
                        onChange={(e) =>
                          onChangeAudio((a) => ({
                            ...a,
                            lnReleaseTickEnabled: e.target.checked,
                          }))
                        }
                        className="accent-cyan-400"
                      />
                      LN Release Tick
                    </label>
                    <span className="font-mono text-slate-400">
                      {Math.round(audio.lnReleaseTickVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={audio.lnReleaseTickVolume}
                    onChange={(e) =>
                      onChangeAudio((a) => ({
                        ...a,
                        lnReleaseTickVolume: Number(e.target.value),
                      }))
                    }
                    className="w-full"
                  />
                </div>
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

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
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
                  Reset Defaults
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenKeyboardTester();
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300"
                >
                  <Keyboard className="w-3.5 h-3.5" />
                  Test Keyboard / NKRO
                </button>
              </div>

              {/* Gamepad / Arcade Controller */}
              <div className="space-y-2.5 pt-4 border-t border-slate-800">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-300">Gamepad / Arcade Controller</span>
                  <span className="text-[10px] font-mono text-slate-500 truncate max-w-[140px]">
                    {gpName ?? 'No pad detected'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {gamepadBinds[kbMode].map((btnIdx, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setGpCaptureLane(idx)}
                      className={`py-2 rounded-lg border font-mono text-xs flex flex-col items-center ${
                        gpCaptureLane === idx
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200 animate-pulse'
                          : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-cyan-500/50'
                      }`}
                    >
                      <span className="text-[9px] text-slate-500">L{idx + 1}</span>
                      <span>{gpCaptureLane === idx ? 'Press btn...' : `BTN ${btnIdx}`}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChangeGamepadBinds({
                      '4K': [...DEFAULT_GAMEPAD_BINDS['4K']] as [number, number, number, number],
                      '6K': [...DEFAULT_GAMEPAD_BINDS['6K']] as [number, number, number, number, number, number],
                    })
                  }
                  className="text-[11px] text-slate-500 hover:text-slate-300"
                >
                  Reset Gamepad Binds
                </button>
              </div>
            </div>
          )}

          {tab === 'judgement' && (
            <div className="space-y-5">
              <div className="space-y-2.5">
                <span className="text-xs font-semibold text-slate-300">Judgement Preset</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {JUDGEMENT_PRESET_META.map((meta) => {
                    const active = gameplay.judgementPreset === meta.id;
                    const w = getPresetWindows(meta.id, gameplay.customWindows);
                    return (
                      <button
                        key={meta.id}
                        type="button"
                        onClick={() =>
                          onChangeGameplay((g) => ({ ...g, judgementPreset: meta.id }))
                        }
                        className={`text-left px-2.5 py-2 rounded-lg border transition-colors ${
                          active
                            ? 'bg-cyan-500/15 border-cyan-500/50'
                            : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="text-xs font-bold text-white">{meta.label}</div>
                        <div className="text-[10px] font-mono text-slate-400">
                          ±{w.marvelous}/{w.perfect}/{w.great}/{w.good}/{w.bad}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {gameplay.judgementPreset === 'custom' && (
                  <div className="rounded-xl bg-slate-950/70 border border-cyan-500/40 p-3 space-y-2 text-xs">
                    <div className="text-[10px] uppercase tracking-wider text-cyan-300 font-semibold">
                      Custom Windows (± ms)
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {(['marvelous', 'perfect', 'great', 'good', 'bad'] as const).map((k) => (
                        <label key={k} className="space-y-0.5 text-center">
                          <span className="text-[9px] uppercase text-slate-500 block">
                            {k.slice(0, 4)}
                          </span>
                          <input
                            type="number"
                            min={5}
                            max={300}
                            step={0.5}
                            value={gameplay.customWindows[k]}
                            onChange={(e) => {
                              const v = Math.max(5, Math.min(300, Number(e.target.value) || 10));
                              onChangeGameplay((g) => ({
                                ...g,
                                customWindows: { ...g.customWindows, [k]: v },
                              }));
                            }}
                            className="w-full rounded bg-slate-900 border border-slate-700 px-1 py-1 text-center font-mono text-slate-100"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                )}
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

              <div className="space-y-2 pt-3 border-t border-slate-800">
                <label className="flex items-center justify-between text-xs text-slate-200 font-semibold cursor-pointer">
                  <span>Ghost Tapping (Ignore empty presses)</span>
                  <input
                    type="checkbox"
                    checked={gameplay.ghostTapping}
                    onChange={(e) =>
                      onChangeGameplay((g) => ({ ...g, ghostTapping: e.target.checked }))
                    }
                    className="accent-cyan-400"
                  />
                </label>
                <p className="text-[11px] text-slate-500">
                  When OFF (Strict Anti-Mash), pressing an empty lane counts as a Miss and drains HP.
                </p>
              </div>
            </div>
          )}

          {tab === 'profiles' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-white">Hardware Profiles</div>
                  <div className="text-[11px] text-slate-400">
                    Saves keybinds, offsets, scroll speed, scale, receptor &amp; note design.
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSaveToActiveProfile();
                    setProfileStatus('Saved current settings to active profile.');
                    setTimeout(() => setProfileStatus(null), 2200);
                  }}
                  className="flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/50 text-cyan-300 transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Current
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const name = window.prompt('New profile name:', 'Custom Device');
                    if (!name || !name.trim()) return;
                    onCreateProfile(name.trim());
                    setProfileStatus(`Created "${name.trim()}".`);
                    setTimeout(() => setProfileStatus(null), 2200);
                  }}
                  className="flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Profile
                </button>
              </div>

              <div className="space-y-2">
                {profilesStore.profiles.map((p) => {
                  const isActive = p.id === profilesStore.activeProfileId;
                  return (
                    <div
                      key={p.id}
                      className={`rounded-xl border p-3 transition-colors ${
                        isActive
                          ? 'bg-cyan-500/10 border-cyan-500/60'
                          : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectProfile(p.id)}
                          className="text-left flex-1 min-w-0"
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-white truncate">{p.name}</span>
                            {isActive && (
                              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                                ACTIVE
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                            A:{p.audioOffsetMs > 0 ? `+${p.audioOffsetMs}` : p.audioOffsetMs}ms · V:
                            {p.visualOffsetMs > 0 ? `+${p.visualOffsetMs}` : p.visualOffsetMs}ms ·{' '}
                            {p.scrollWindowMs}ms · {p.noteStyle === 'bars' ? 'Tabs' : p.noteStyle}
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const next = window.prompt('Rename profile:', p.name);
                              if (next && next.trim()) onRenameProfile(p.id, next.trim());
                            }}
                            className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100"
                            title="Rename"
                            aria-label={`Rename ${p.name}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicateProfile(p.id)}
                            className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100"
                            title="Duplicate"
                            aria-label={`Duplicate ${p.name}`}
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={profilesStore.profiles.length <= 1}
                            onClick={() => onDeleteProfile(p.id)}
                            className="p-1.5 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 disabled:opacity-30"
                            title="Delete"
                            aria-label={`Delete ${p.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    const json = onExportProfiles();
                    navigator.clipboard?.writeText(json).catch(() => {});
                    const blob = new Blob([json], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'vsrg-profiles.json';
                    a.click();
                    URL.revokeObjectURL(url);
                    setProfileStatus('Exported vsrg-profiles.json & copied.');
                    setTimeout(() => setProfileStatus(null), 2500);
                  }}
                  className="flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const raw = window.prompt('Paste Profiles JSON:');
                    if (!raw) return;
                    const res = onImportProfiles(raw);
                    if (res.ok) setProfileStatus(`Imported ${res.count} profile(s).`);
                    else setProfileStatus(`Error: ${res.error}`);
                    setTimeout(() => setProfileStatus(null), 3000);
                  }}
                  className="flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Import JSON
                </button>
              </div>

              {profileStatus && (
                <div className="text-[11px] font-mono text-cyan-300 text-center bg-slate-950/70 border border-slate-800 rounded-lg py-1.5 px-2">
                  {profileStatus}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
