import { X, Repeat, TrendingUp } from 'lucide-react';
import type { ImportedChart } from '../engine/parsers/types.ts';
import { computeMeasureDensities } from '../engine/rateAndLoop.ts';

export interface ChartLoopSettings {
  rate: number; // 0.50 to 1.50
  startMeasure: number; // 0-indexed inclusive
  endMeasure: number; // 0-indexed exclusive
  countIn: boolean;
  autoRampRate: boolean;
  targetAccPct: number;
}

interface ChartLoopBarProps {
  chart: ImportedChart;
  settings: ChartLoopSettings;
  onChange: (updater: (prev: ChartLoopSettings) => ChartLoopSettings) => void;
  onUnload: () => void;
}

export function ChartLoopBar({ chart, settings, onChange, onUnload }: ChartLoopBarProps) {
  const densities = computeMeasureDensities(chart);
  const maxDensity = Math.max(1, ...densities);

  return (
    <div className="shrink-0 border-b border-slate-800 bg-slate-900/95 px-3 py-2 flex flex-wrap items-center justify-between gap-3 text-xs z-20">
      <div className="flex items-center gap-2 min-w-0">
        <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-mono font-bold shrink-0">
          {chart.keyMode}
        </span>
        <div className="truncate">
          <span className="font-semibold text-white">{chart.title}</span>
          <span className="text-slate-500 mx-1.5">·</span>
          <span className="text-amber-300">{chart.difficulty}</span>
          <span className="hidden sm:inline text-slate-500 ml-2 font-mono">
            ({Math.round(chart.bpm * settings.rate)} eff. BPM)
          </span>
        </div>
      </div>

      {/* Mini Density Timeline */}
      <div className="hidden md:flex items-center gap-2 flex-1 max-w-[260px]">
        <svg viewBox={`0 0 ${Math.max(1, densities.length)} 20`} preserveAspectRatio="none" className="w-full h-5 rounded bg-slate-950 border border-slate-800">
          {densities.map((d, idx) => {
            const h = (d / maxDensity) * 18;
            const inLoop = idx >= settings.startMeasure && idx < settings.endMeasure;
            return (
              <rect
                key={idx}
                x={idx}
                y={20 - h}
                width={0.9}
                height={h}
                fill={inLoop ? '#22d3ee' : '#334155'}
              />
            );
          })}
        </svg>
      </div>

      {/* Rate & A-B Loop controls */}
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="flex items-center gap-1.5 font-mono">
          <span className="text-slate-400">Rate</span>
          <input
            type="range"
            min={0.5}
            max={1.5}
            step={0.05}
            value={settings.rate}
            onChange={(e) => onChange((s) => ({ ...s, rate: Number(e.target.value) }))}
            className="w-20"
          />
          <span className="w-10 text-cyan-300 font-semibold">{settings.rate.toFixed(2)}x</span>
        </label>

        <div className="flex items-center gap-1 font-mono">
          <Repeat className="w-3.5 h-3.5 text-slate-400" />
          <input
            type="number"
            min={1}
            max={chart.totalMeasures}
            value={settings.startMeasure + 1}
            onChange={(e) => {
              const v = Math.max(0, Math.min(chart.totalMeasures - 1, (Number(e.target.value) || 1) - 1));
              onChange((s) => ({
                ...s,
                startMeasure: v,
                endMeasure: Math.max(v + 1, s.endMeasure),
              }));
            }}
            className="w-11 rounded bg-slate-950 border border-slate-700 px-1 py-0.5 text-center text-slate-100"
            title="Loop start measure (A)"
          />
          <span className="text-slate-600">–</span>
          <input
            type="number"
            min={1}
            max={chart.totalMeasures}
            value={settings.endMeasure}
            onChange={(e) => {
              const v = Math.max(1, Math.min(chart.totalMeasures, Number(e.target.value) || chart.totalMeasures));
              onChange((s) => ({
                ...s,
                endMeasure: Math.max(s.startMeasure + 1, v),
              }));
            }}
            className="w-11 rounded bg-slate-950 border border-slate-700 px-1 py-0.5 text-center text-slate-100"
            title="Loop end measure (B)"
          />
        </div>

        <button
          type="button"
          onClick={() => onChange((s) => ({ ...s, countIn: !s.countIn }))}
          className={`px-2 py-0.5 rounded border font-medium transition-colors ${
            settings.countIn
              ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300'
              : 'bg-slate-800 border-slate-700 text-slate-400'
          }`}
          title="1-bar count-in before loop"
        >
          Count-in
        </button>

        <button
          type="button"
          onClick={() => onChange((s) => ({ ...s, autoRampRate: !s.autoRampRate }))}
          className={`flex items-center gap-1 px-2 py-0.5 rounded border font-medium transition-colors ${
            settings.autoRampRate
              ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
              : 'bg-slate-800 border-slate-700 text-slate-400'
          }`}
          title="Auto-bump rate +0.05x on clearing loop above target accuracy"
        >
          <TrendingUp className="w-3 h-3" />
          Ramp {settings.targetAccPct}%
        </button>

        <button
          type="button"
          onClick={onUnload}
          className="p-1 rounded bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 border border-slate-700"
          title="Unload imported chart"
          aria-label="Unload imported chart"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
