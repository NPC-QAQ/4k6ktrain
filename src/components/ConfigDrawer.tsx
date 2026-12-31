import { Shuffle, FlipHorizontal, ChevronLeft, ChevronRight, RotateCcw, Copy, Download, Crosshair } from 'lucide-react';
import {
  DEFAULT_VISUAL_SETTINGS,
  getPatternLabel,
  type AnchorHand,
  type BasePatternType,
  type DrillConfig,
  type FailCondition,
  type LaneShuffleMode,
  type LnConverterMode,
  type NoteStyle,
  type PatternType,
  type Subdivision,
  type TrainingMode,
  type VisualSettings,
} from '../types/index.ts';
import { generateRandomSeedString } from '../engine/prng.ts';
import { encodeChallengeCode, decodeChallengeCode } from '../engine/challengeCode.ts';
import { estimateConfigDifficulty } from '../engine/difficulty.ts';
import { useMemo, useState } from 'react';

interface ConfigDrawerProps {
  config: DrillConfig;
  visual: VisualSettings;
  isOpen: boolean;
  isPlaying: boolean;
  onToggleOpen: () => void;
  onChange: (updater: (prev: DrillConfig) => DrillConfig) => void;
  onChangeVisual: (updater: (prev: VisualSettings) => VisualSettings) => void;
  onFixWeakSpot?: () => void;
}

const NOTE_DESIGN_OPTIONS: Array<{ id: NoteStyle; label: string }> = [
  { id: 'bars', label: 'Tabs' },
  { id: 'circles', label: 'Circles' },
  { id: 'arrows', label: 'Arrows' },
];

function NoteDesignIcon({ style }: { style: NoteStyle }) {
  if (style === 'bars') {
    return (
      <svg viewBox="0 0 20 12" className="w-4 h-3 shrink-0" aria-hidden="true">
        <rect x="1.5" y="2.5" width="17" height="7" rx="2" fill="currentColor" />
      </svg>
    );
  }
  if (style === 'circles') {
    return (
      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
        <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
      <path d="M8 2.2 13.5 8 10.2 8 10.2 13.8 5.8 13.8 5.8 8 2.5 8Z" fill="currentColor" />
    </svg>
  );
}

const PATTERN_OPTIONS: PatternType[] = [
  'streams',
  'jumpstreams',
  'handstreams',
  'stairs',
  'chords',
  'chordjacks',
  'trills',
  'jacks',
  'minijacks',
  'ln_hybrids',
  'inverse_ln',
  'polyrhythms',
  'anchor_split',
  'ln_shield',
  'flams',
  'weighted_mix',
];

const BASE_PATTERN_KEYS: BasePatternType[] = [
  'stairs',
  'chords',
  'trills',
  'jacks',
  'streams',
  'jumpstreams',
  'handstreams',
  'chordjacks',
  'minijacks',
  'ln_hybrids',
  'inverse_ln',
  'polyrhythms',
  'anchor_split',
  'ln_shield',
  'flams',
];

export function ConfigDrawer({
  config,
  visual,
  isOpen,
  isPlaying,
  onToggleOpen,
  onChange,
  onChangeVisual,
  onFixWeakSpot,
}: ConfigDrawerProps) {
  const [codeStatus, setCodeStatus] = useState<string | null>(null);
  const collapsed = !isOpen || isPlaying;
  const estDiff = useMemo(() => estimateConfigDifficulty(config), [config]);

  return (
    <>
      {/* Dimmed backdrop on <lg viewports when open as overlay drawer */}
      {!collapsed && (
        <div
          className="fixed inset-0 top-10 sm:top-12 [@media(max-height:500px)]:top-10 z-20 bg-slate-950/65 backdrop-blur-[1px] lg:hidden"
          onClick={onToggleOpen}
          aria-hidden="true"
        />
      )}

      <aside
        className={`shrink-0 border-r border-slate-800 bg-slate-900/95 transition-all duration-200 flex flex-col ${
          collapsed
            ? 'relative w-0 border-r-0'
            : 'fixed inset-y-0 top-10 sm:top-12 [@media(max-height:500px)]:top-10 left-0 z-30 w-72 max-w-[85vw] shadow-2xl lg:relative lg:top-0 lg:z-10 lg:shadow-none'
        }`}
      >
        {/* Toggle tab (desktop docked) */}
        <button
          type="button"
          onClick={onToggleOpen}
          className={`hidden lg:flex absolute -right-7 top-3 z-20 w-7 h-10 rounded-r-lg border border-l-0 border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 items-center justify-center transition-opacity ${
            isPlaying ? 'opacity-20 hover:opacity-100' : 'opacity-100'
          }`}
          aria-label={collapsed ? 'Open drill config sidebar' : 'Collapse drill config sidebar'}
          title={collapsed ? 'Show Drill Config' : 'Hide Drill Config'}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>

        <div
          className={`flex-1 overflow-y-auto overflow-x-hidden p-4 space-y-4 ${
            collapsed ? 'hidden' : 'block'
          }`}
        >
        {/* Training Mode */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Training Mode
          </label>
          <div className="grid grid-cols-3 gap-1">
            {([
              ['timed', 'Timed'],
              ['ramp', 'Ramp'],
              ['adaptive', 'Flow'],
              ['endless', 'End'],
              ['hiit_stamina', 'HIIT'],
              ['burst_ladder', 'Ladder'],
            ] as Array<[TrainingMode, string]>).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChange((c) => ({ ...c, trainingMode: mode }))}
                className={`py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  config.trainingMode === mode
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Keymode */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Keymode
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {(['4K', '6K'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onChange((c) => ({ ...c, keyMode: m }))}
                className={`py-1.5 rounded-md text-xs font-bold transition-colors ${
                  config.keyMode === m
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50'
                    : 'bg-slate-800/80 text-slate-400 border border-slate-700/60 hover:text-slate-200'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {/* Pattern Type */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Pattern Type
            </label>
            <span
              className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30"
              title={`NPS ${estDiff.npsComponent} · Jack ${estDiff.jackComponent} · Chord ${estDiff.chordComponent} · LN ${estDiff.lnComponent}`}
            >
              EST {estDiff.overall.toFixed(1)}
            </span>
          </div>
          <select
            value={config.patternType}
            onChange={(e) =>
              onChange((c) => ({ ...c, patternType: e.target.value as PatternType }))
            }
            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs font-medium text-slate-100 focus:outline-none focus:border-cyan-500"
          >
            {PATTERN_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {getPatternLabel(p)}
              </option>
            ))}
          </select>
        </div>

        {/* Anchor Hand selector for anchor_split */}
        {config.patternType === 'anchor_split' && (
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Anchor Hand
            </label>
            <div className="grid grid-cols-3 gap-1">
              {([
                ['left', 'Left'],
                ['right', 'Right'],
                ['alternating', 'Alt'],
              ] as Array<[AnchorHand, string]>).map(([hand, label]) => (
                <button
                  key={hand}
                  type="button"
                  onClick={() => onChange((c) => ({ ...c, anchorHand: hand }))}
                  className={`py-1 rounded text-xs font-semibold border transition-colors ${
                    config.anchorHand === hand
                      ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Weighted Mix sliders */}
        {config.patternType === 'weighted_mix' && (
          <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5 space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-400">
              Mix Weights
            </div>
            {BASE_PATTERN_KEYS.map((key) => (
              <div key={key} className="space-y-0.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-300 capitalize">{key.replace('_', ' ')}</span>
                  <span className="font-mono text-slate-400">{config.patternWeights[key]}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={50}
                  step={5}
                  value={config.patternWeights[key]}
                  onChange={(e) =>
                    onChange((c) => ({
                      ...c,
                      patternWeights: {
                        ...c.patternWeights,
                        [key]: Number(e.target.value),
                      },
                    }))
                  }
                  className="w-full h-1.5"
                />
              </div>
            ))}
          </div>
        )}

        {/* HIIT Stamina Interval settings */}
        {config.trainingMode === 'hiit_stamina' && (
          <div className="rounded-lg bg-slate-950/70 border border-rose-900/50 p-3 space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-300">
              HIIT Stamina Intervals
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400">Burst</span>
                <input
                  type="number"
                  min={4}
                  max={16}
                  value={config.hiitBurstBars}
                  onChange={(e) =>
                    onChange((c) => ({
                      ...c,
                      hiitBurstBars: Math.max(4, Math.min(16, Number(e.target.value) || 8)),
                    }))
                  }
                  className="w-full rounded bg-slate-900 border border-slate-700 px-1.5 py-1 font-mono text-slate-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400">Recov</span>
                <input
                  type="number"
                  min={1}
                  max={4}
                  value={config.hiitRecoveryBars}
                  onChange={(e) =>
                    onChange((c) => ({
                      ...c,
                      hiitRecoveryBars: Math.max(1, Math.min(4, Number(e.target.value) || 2)),
                    }))
                  }
                  className="w-full rounded bg-slate-900 border border-slate-700 px-1.5 py-1 font-mono text-slate-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400">Sets</span>
                <input
                  type="number"
                  min={4}
                  max={16}
                  value={config.hiitSets}
                  onChange={(e) =>
                    onChange((c) => ({
                      ...c,
                      hiitSets: Math.max(4, Math.min(16, Number(e.target.value) || 6)),
                    }))
                  }
                  className="w-full rounded bg-slate-900 border border-slate-700 px-1.5 py-1 font-mono text-slate-100"
                />
              </label>
            </div>
          </div>
        )}

        {/* Speed-Cap Burst Ladder settings */}
        {config.trainingMode === 'burst_ladder' && (
          <div className="rounded-lg bg-slate-950/70 border border-amber-900/50 p-3 space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
              Speed-Cap Burst Ladder
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400">Burst</span>
                <select
                  value={config.burstLadderNotes}
                  onChange={(e) =>
                    onChange((c) => ({
                      ...c,
                      burstLadderNotes: Number(e.target.value) === 32 ? 32 : 16,
                    }))
                  }
                  className="w-full rounded bg-slate-900 border border-slate-700 px-1.5 py-1 font-mono text-slate-100"
                >
                  <option value={16}>16n</option>
                  <option value={32}>32n</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400">+BPM</span>
                <input
                  type="number"
                  min={2}
                  max={5}
                  value={config.burstLadderStepBpm}
                  onChange={(e) =>
                    onChange((c) => ({
                      ...c,
                      burstLadderStepBpm: Math.max(2, Math.min(5, Number(e.target.value) || 3)),
                    }))
                  }
                  className="w-full rounded bg-slate-900 border border-slate-700 px-1.5 py-1 font-mono text-slate-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400">Max</span>
                <input
                  type="number"
                  min={80}
                  max={260}
                  value={config.rampMaxBpm}
                  onChange={(e) =>
                    onChange((c) => ({
                      ...c,
                      rampMaxBpm: Math.max(80, Math.min(260, Number(e.target.value) || 200)),
                    }))
                  }
                  className="w-full rounded bg-slate-900 border border-slate-700 px-1.5 py-1 font-mono text-slate-100"
                />
              </label>
            </div>
          </div>
        )}

        {/* BPM & Subdivision */}
        {config.trainingMode === 'adaptive' ? (
          <div className="rounded-lg bg-slate-950/70 border border-emerald-900/50 p-3 space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
              Flow-Zone Auto-BPM (+2 ≥97% / -2 &lt;93%)
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400">Min BPM</span>
                <input
                  type="number"
                  min={60}
                  max={240}
                  value={config.adaptiveMinBpm}
                  onChange={(e) =>
                    onChange((c) => ({
                      ...c,
                      adaptiveMinBpm: Math.max(60, Math.min(240, Number(e.target.value) || 90)),
                    }))
                  }
                  className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 font-mono text-slate-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400">Max BPM</span>
                <input
                  type="number"
                  min={80}
                  max={260}
                  value={config.adaptiveMaxBpm}
                  onChange={(e) =>
                    onChange((c) => ({
                      ...c,
                      adaptiveMaxBpm: Math.max(80, Math.min(260, Number(e.target.value) || 220)),
                    }))
                  }
                  className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 font-mono text-slate-100"
                />
              </label>
            </div>
          </div>
        ) : config.trainingMode !== 'ramp' ? (
          <div className="space-y-2">
            <div className="flex justify-between text-[11px]">
              <span className="font-semibold uppercase tracking-wider text-slate-400">BPM</span>
              <span className="font-mono font-bold text-cyan-300 tabular-nums">{config.bpm}</span>
            </div>
            <input
              type="range"
              min={60}
              max={260}
              step={1}
              value={config.bpm}
              onChange={(e) => onChange((c) => ({ ...c, bpm: Number(e.target.value) }))}
              className="w-full"
            />
          </div>
        ) : (
          <div className="rounded-lg bg-slate-950/70 border border-cyan-900/50 p-3 space-y-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
              Progressive Ramp
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400">Start BPM</span>
                <input
                  type="number"
                  min={60}
                  max={240}
                  value={config.rampStartBpm}
                  onChange={(e) =>
                    onChange((c) => ({ ...c, rampStartBpm: Math.max(60, Math.min(240, Number(e.target.value) || 100)) }))
                  }
                  className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 font-mono text-slate-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400">Max BPM</span>
                <input
                  type="number"
                  min={80}
                  max={260}
                  value={config.rampMaxBpm}
                  onChange={(e) =>
                    onChange((c) => ({ ...c, rampMaxBpm: Math.max(80, Math.min(260, Number(e.target.value) || 200)) }))
                  }
                  className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 font-mono text-slate-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400">+Step BPM</span>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={config.rampStepBpm}
                  onChange={(e) =>
                    onChange((c) => ({ ...c, rampStepBpm: Math.max(1, Math.min(25, Number(e.target.value) || 5)) }))
                  }
                  className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 font-mono text-slate-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400">Min Acc %</span>
                <input
                  type="number"
                  min={70}
                  max={99}
                  value={config.rampMinAccuracy}
                  onChange={(e) =>
                    onChange((c) => ({ ...c, rampMinAccuracy: Math.max(70, Math.min(99, Number(e.target.value) || 95)) }))
                  }
                  className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 font-mono text-slate-100"
                />
              </label>
            </div>
            <label className="flex items-center justify-between text-[11px] text-slate-300">
              <span>Measures per step</span>
              <input
                type="number"
                min={2}
                max={16}
                value={config.rampMeasuresPerStep}
                onChange={(e) =>
                  onChange((c) => ({ ...c, rampMeasuresPerStep: Math.max(2, Math.min(16, Number(e.target.value) || 4)) }))
                }
                className="w-14 rounded bg-slate-900 border border-slate-700 px-2 py-0.5 font-mono text-slate-100"
              />
            </label>
          </div>
        )}

        {/* Subdivision */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Subdivision
          </label>
          <div className="grid grid-cols-4 gap-1">
            {([4, 8, 12, 16] as Subdivision[]).map((sub) => (
              <button
                key={sub}
                type="button"
                onClick={() => onChange((c) => ({ ...c, subdivision: sub }))}
                className={`py-1 rounded text-xs font-mono font-semibold transition-colors ${
                  config.subdivision === sub
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                1/{sub}
              </button>
            ))}
          </div>
        </div>

        {/* Drill Length (Timed only) */}
        {config.trainingMode === 'timed' && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Drill Length
              </label>
              <div className="flex gap-1 text-[10px]">
                {(['measures', 'seconds'] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => onChange((c) => ({ ...c, lengthUnit: unit }))}
                    className={`px-1.5 py-0.5 rounded capitalize ${
                      config.lengthUnit === unit
                        ? 'bg-slate-700 text-cyan-300'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {unit}
                  </button>
                ))}
              </div>
            </div>
            {config.lengthUnit === 'measures' ? (
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={2}
                  max={64}
                  step={2}
                  value={config.lengthMeasures}
                  onChange={(e) =>
                    onChange((c) => ({ ...c, lengthMeasures: Number(e.target.value) }))
                  }
                  className="flex-1"
                />
                <span className="w-10 text-right font-mono text-xs text-slate-200 tabular-nums">
                  {config.lengthMeasures}m
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={10}
                  max={180}
                  step={5}
                  value={config.lengthSeconds}
                  onChange={(e) =>
                    onChange((c) => ({ ...c, lengthSeconds: Number(e.target.value) }))
                  }
                  className="flex-1"
                />
                <span className="w-10 text-right font-mono text-xs text-slate-200 tabular-nums">
                  {config.lengthSeconds}s
                </span>
              </div>
            )}
          </div>
        )}

        {/* Hold Note (LN) Ratio */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-[11px]">
            <span className="font-semibold uppercase tracking-wider text-slate-400">
              Hold Note (LN) %
            </span>
            <span className="font-mono text-cyan-300 tabular-nums">
              {Math.round(config.holdRatio * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={0.8}
            step={0.05}
            value={config.holdRatio}
            onChange={(e) => onChange((c) => ({ ...c, holdRatio: Number(e.target.value) }))}
            className="w-full"
          />
          {config.holdRatio > 0 && (
            <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
              <label className="space-y-0.5">
                <span className="text-slate-500">Min Beats</span>
                <input
                  type="number"
                  min={0.25}
                  max={4}
                  step={0.25}
                  value={config.minHoldBeats}
                  onChange={(e) =>
                    onChange((c) => ({ ...c, minHoldBeats: Math.max(0.25, Math.min(4, Number(e.target.value) || 0.5)) }))
                  }
                  className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 font-mono text-slate-200"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-slate-500">Max Beats</span>
                <input
                  type="number"
                  min={0.25}
                  max={4}
                  step={0.25}
                  value={config.maxHoldBeats}
                  onChange={(e) =>
                    onChange((c) => ({ ...c, maxHoldBeats: Math.max(0.25, Math.min(4, Number(e.target.value) || 1.5)) }))
                  }
                  className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 font-mono text-slate-200"
                />
              </label>
            </div>
          )}
        </div>

        {/* Chord Density (Streams / Chordjacks) */}
        {(config.patternType === 'streams' || config.patternType === 'chordjacks') && (
          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="font-semibold uppercase tracking-wider text-slate-400">
                Chord Density
              </span>
              <span className="font-mono text-slate-300 tabular-nums">
                {Math.round(config.chordDensity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.8}
              step={0.05}
              value={config.chordDensity}
              onChange={(e) => onChange((c) => ({ ...c, chordDensity: Number(e.target.value) }))}
              className="w-full"
            />
          </div>
        )}

        {/* Hand Bias (-100% Left .. +100% Right) */}
        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="font-semibold uppercase tracking-wider text-slate-400">
              Hand Bias
            </span>
            <span className="font-mono text-slate-300 tabular-nums">
              {config.handBias === 0
                ? 'Balanced'
                : config.handBias < 0
                ? `${Math.abs(config.handBias)}% L`
                : `${config.handBias}% R`}
            </span>
          </div>
          <input
            type="range"
            min={-100}
            max={100}
            step={10}
            value={config.handBias}
            onChange={(e) => onChange((c) => ({ ...c, handBias: Number(e.target.value) }))}
            className="w-full"
          />
        </div>

        {/* Survival / Fail Condition */}
        <div className="space-y-2 pt-2 border-t border-slate-800">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Fail Condition
          </label>
          <select
            value={config.failCondition}
            onChange={(e) =>
              onChange((c) => ({ ...c, failCondition: e.target.value as FailCondition }))
            }
            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
          >
            <option value="none">None (Practice)</option>
            <option value="hp_bar">HP Bar</option>
            <option value="accuracy_floor">Accuracy Floor</option>
            <option value="sudden_death">Sudden Death (1st Miss)</option>
          </select>
          {config.failCondition === 'accuracy_floor' && (
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400">Min Accuracy Gate</span>
              <input
                type="number"
                min={85}
                max={99}
                value={config.accuracyFloorPct}
                onChange={(e) =>
                  onChange((c) => ({
                    ...c,
                    accuracyFloorPct: Math.max(85, Math.min(99, Number(e.target.value) || 95)),
                  }))
                }
                className="w-16 rounded bg-slate-950 border border-slate-700 px-2 py-0.5 font-mono text-slate-100"
              />
            </div>
          )}
          {config.failCondition !== 'none' && (
            <label className="flex items-center justify-between text-[11px] text-slate-300 cursor-pointer">
              <span>Auto-Restart on Fail</span>
              <input
                type="checkbox"
                checked={config.autoRestartOnFail}
                onChange={(e) =>
                  onChange((c) => ({ ...c, autoRestartOnFail: e.target.checked }))
                }
                className="accent-cyan-400"
              />
            </label>
          )}
        </div>

        {/* Track & Notes */}
        <div className="space-y-3 pt-2 border-t border-slate-800">
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Note Design
            </label>
            <div className="grid grid-cols-3 gap-1">
              {NOTE_DESIGN_OPTIONS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeVisual((v) => ({ ...v, noteStyle: id }))}
                  className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-md text-[11px] font-semibold border transition-colors ${
                    visual.noteStyle === id
                      ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                      : 'bg-slate-800/80 text-slate-400 border-slate-700/60 hover:text-slate-200'
                  }`}
                >
                  <NoteDesignIcon style={id} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold uppercase tracking-wider text-slate-400">
                Track Width
              </span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono font-semibold text-cyan-300 tabular-nums">
                  {visual.autoResize
                    ? `${Math.round(visual.playfieldScale * 100)}%`
                    : `${visual.laneWidthPx} px`}
                </span>
                {visual.autoResize
                  ? Math.abs(visual.playfieldScale - DEFAULT_VISUAL_SETTINGS.playfieldScale) >
                      0.001 && (
                      <button
                        type="button"
                        onClick={() =>
                          onChangeVisual((v) => ({
                            ...v,
                            playfieldScale: DEFAULT_VISUAL_SETTINGS.playfieldScale,
                          }))
                        }
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-300 hover:text-cyan-300 border border-slate-700 transition-colors"
                        title="Reset track width to 100%"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        Reset
                      </button>
                    )
                  : visual.laneWidthPx !== DEFAULT_VISUAL_SETTINGS.laneWidthPx && (
                      <button
                        type="button"
                        onClick={() =>
                          onChangeVisual((v) => ({
                            ...v,
                            laneWidthPx: DEFAULT_VISUAL_SETTINGS.laneWidthPx,
                          }))
                        }
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-300 hover:text-cyan-300 border border-slate-700 transition-colors"
                        title="Reset lane width to 68 px"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        Reset
                      </button>
                    )}
              </div>
            </div>
            {visual.autoResize ? (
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
                aria-label="Track width scale"
              />
            ) : (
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
                aria-label="Track width in pixels"
              />
            )}
          </div>
        </div>

        {/* Shuffle & LN Converter */}
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800">
          <label className="space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Lane Shuffle
            </span>
            <select
              value={config.laneShuffle}
              onChange={(e) =>
                onChange((c) => ({ ...c, laneShuffle: e.target.value as LaneShuffleMode }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-[11px] text-slate-100"
            >
              <option value="normal">Normal</option>
              <option value="mirror">Mirror</option>
              <option value="half_mirror">Half-Mirror</option>
              <option value="random">Random</option>
              <option value="s_random">S-Random</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              LN Converter
            </span>
            <select
              value={config.lnConverter}
              onChange={(e) =>
                onChange((c) => ({ ...c, lnConverter: e.target.value as LnConverterMode }))
              }
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-[11px] text-slate-100"
            >
              <option value="original">Original</option>
              <option value="no_ln">No-LN</option>
              <option value="full_ln">Full-LN</option>
            </select>
          </label>
        </div>

        {/* Mirror & Seed */}
        <div className="space-y-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={() => onChange((c) => ({ ...c, mirror: !c.mirror }))}
            className={`w-full flex items-center justify-center gap-2 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              config.mirror
                ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                : 'bg-slate-800/80 border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
          >
            <FlipHorizontal className="w-3.5 h-3.5" />
            Mirror Mode: {config.mirror ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={() => onChange((c) => ({ ...c, antiMindblock: !c.antiMindblock }))}
            className={`w-full flex items-center justify-center gap-2 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              config.antiMindblock
                ? 'bg-fuchsia-500/20 border-fuchsia-500/50 text-fuchsia-300'
                : 'bg-slate-800/80 border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Shuffle className="w-3.5 h-3.5" />
            Anti-Mindblock: {config.antiMindblock ? 'ON' : 'OFF'}
          </button>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              RNG Seed &amp; Challenge Code
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={config.seed}
                onChange={(e) => onChange((c) => ({ ...c, seed: e.target.value }))}
                className="flex-1 min-w-0 rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
              />
              <button
                type="button"
                onClick={() => onChange((c) => ({ ...c, seed: generateRandomSeedString() }))}
                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300"
                title="Randomize seed"
                aria-label="Randomize seed"
              >
                <Shuffle className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const code = encodeChallengeCode({ kind: 'drill', config });
                  navigator.clipboard?.writeText(code).catch(() => {});
                  setCodeStatus('Copied!');
                  setTimeout(() => setCodeStatus(null), 2000);
                }}
                className="flex items-center justify-center gap-1 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-200"
              >
                <Copy className="w-3 h-3" />
                Copy Code
              </button>
              <button
                type="button"
                onClick={() => {
                  const raw = window.prompt('Paste Challenge Code (VSRG1:...):');
                  if (!raw) return;
                  const res = decodeChallengeCode(raw);
                  if (!res.ok) {
                    setCodeStatus(res.error);
                    return;
                  }
                  if (res.payload.kind === 'drill') {
                    onChange(() => res.payload.kind === 'drill' ? res.payload.config : config);
                    setCodeStatus('Code loaded!');
                  } else {
                    setCodeStatus('Use Playlists to load');
                  }
                  setTimeout(() => setCodeStatus(null), 2500);
                }}
                className="flex items-center justify-center gap-1 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-200"
              >
                <Download className="w-3 h-3" />
                Load Code
              </button>
            </div>
            {codeStatus && (
              <div className="text-[10px] font-mono text-cyan-300 text-center">{codeStatus}</div>
            )}
          </div>

          {onFixWeakSpot && (
            <button
              type="button"
              onClick={onFixWeakSpot}
              className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 transition-colors"
            >
              <Crosshair className="w-3.5 h-3.5" />
              Fix My Weak Spot (3-Min)
            </button>
          )}
        </div>
        </div>
      </aside>
    </>
  );
}
