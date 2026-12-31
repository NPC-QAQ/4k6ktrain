import { useRef, useState } from 'react';
import { X, TrendingUp, Download, Upload, Trash2, Trophy, Play, Crosshair } from 'lucide-react';
import {
  getPatternLabel,
  type DrillConfig,
  type DrillHistoryEntry,
  type KeyMode,
  type PatternType,
} from '../types/index.ts';
import {
  computePatternPersonalBests,
  exportHistoryJson,
  parseAndValidateImportedHistory,
} from '../engine/history.ts';
import { recommendWeakSpotDrill } from '../engine/weakSpot.ts';

interface ProgressModalProps {
  isOpen: boolean;
  history: readonly DrillHistoryEntry[];
  currentConfig: DrillConfig;
  onStartDrill: (config: DrillConfig) => void;
  onImportHistory: (entries: DrillHistoryEntry[]) => void;
  onLoadConfig: (config: DrillConfig) => void;
  onClearHistory: () => void;
  onClose: () => void;
}

function TrendSvg({
  values,
  color,
  minVal,
  maxVal,
  label,
  suffix = '',
}: {
  values: number[];
  color: string;
  minVal?: number;
  maxVal?: number;
  label: string;
  suffix?: string;
}) {
  if (values.length < 2) {
    return (
      <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
          {label}
        </div>
        <div className="h-24 flex items-center justify-center text-xs text-slate-600">
          Need 2+ runs to plot trend
        </div>
      </div>
    );
  }

  const lo = minVal ?? Math.min(...values) * 0.9;
  const hi = Math.max(lo + 1, maxVal ?? Math.max(...values) * 1.05);
  const w = 300;
  const h = 88;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * (w - 16) + 8;
      const y = h - 8 - ((v - lo) / (hi - lo)) * (h - 16);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const latest = values[values.length - 1];

  return (
    <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {label}
        </span>
        <span className="text-xs font-mono font-bold" style={{ color }}>
          {latest.toFixed(1)}
          {suffix}
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-24">
        <line x1={0} y1={h / 2} x2={w} y2={h / 2} stroke="rgba(51,65,85,0.4)" strokeDasharray="3 3" />
        <polyline fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" points={pts} />
        {values.map((v, i) => {
          const x = (i / (values.length - 1)) * (w - 16) + 8;
          const y = h - 8 - ((v - lo) / (hi - lo)) * (h - 16);
          return <circle key={i} cx={x} cy={y} r={2.5} fill={color} />;
        })}
      </svg>
    </div>
  );
}

export function ProgressModal({
  isOpen,
  history,
  currentConfig,
  onStartDrill,
  onImportHistory,
  onLoadConfig,
  onClearHistory,
  onClose,
}: ProgressModalProps) {
  const [keyFilter, setKeyFilter] = useState<KeyMode | 'all'>('all');
  const [patternFilter, setPatternFilter] = useState<PatternType | 'all'>('all');
  const [confirmClear, setConfirmClear] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const filtered = history
    .filter((h) => {
      if (keyFilter !== 'all' && h.keyMode !== keyFilter) return false;
      if (patternFilter !== 'all' && h.patternType !== patternFilter) return false;
      return true;
    })
    .slice()
    .reverse(); // chronological order for trends

  const accValues = filtered.map((h) => h.accuracy);
  const urValues = filtered.map((h) => h.unstableRate);
  const bpmValues = filtered.map((h) => h.peakBpmReached || h.bpm);
  const pbs = computePatternPersonalBests(history, keyFilter);
  const weakSpot = recommendWeakSpotDrill(history, currentConfig);

  const handleExport = () => {
    const json = exportHistoryJson(history);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vsrg-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (file: File) => {
    const text = await file.text();
    const res = parseAndValidateImportedHistory(text);
    if (!res.ok) {
      setImportStatus(`Error: ${res.error}`);
      return;
    }
    onImportHistory(res.entries);
    setImportStatus(`Imported ${res.entries.length} runs.`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Progress Dashboard"
    >
      <div className="w-full max-w-5xl max-h-[90vh] rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl flex flex-col overflow-hidden">
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <TrendingUp className="w-5 h-5 text-cyan-400" />
            <h2 className="text-lg font-bold text-white">Progress Dashboard &amp; Trends</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
            >
              <Upload className="w-3.5 h-3.5" />
              Import JSON
            </button>
            <input
              ref={importRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportFile(file);
              }}
            />
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (confirmClear) {
                    onClearHistory();
                    setConfirmClear(false);
                  } else {
                    setConfirmClear(true);
                    setTimeout(() => setConfirmClear(false), 3500);
                  }
                }}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
                  confirmClear
                    ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-rose-300'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                {confirmClear ? 'Confirm Clear' : 'Clear'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              aria-label="Close progress dashboard"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {(['all', '4K', '6K'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setKeyFilter(m)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold uppercase ${
                    keyFilter === m ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {m}
                </button>
              ))}
              <select
                value={patternFilter}
                onChange={(e) => setPatternFilter(e.target.value as PatternType | 'all')}
                className="rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1 text-xs text-slate-200"
              >
                <option value="all">All Patterns</option>
                <option value="streams">Streams</option>
                <option value="jumpstreams">Jumpstreams</option>
                <option value="handstreams">Handstreams</option>
                <option value="stairs">Stairs</option>
                <option value="chords">Chords</option>
                <option value="chordjacks">Chordjacks</option>
                <option value="trills">Trills</option>
                <option value="jacks">Jacks</option>
                <option value="minijacks">Minijacks</option>
                <option value="ln_hybrids">LN Hybrids</option>
                <option value="inverse_ln">Inverse LN</option>
                <option value="weighted_mix">Weighted Mix</option>
              </select>
            </div>
            {importStatus && <span className="text-xs font-mono text-cyan-300">{importStatus}</span>}
          </div>

          {/* Fix My Weak Spot Card */}
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/40 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-300">
                <Crosshair className="w-3.5 h-3.5" />
                Fix My Weak Spot · {weakSpot.focusLabel}
              </div>
              <p className="text-xs text-slate-300 mt-0.5">{weakSpot.reason}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                onStartDrill(weakSpot.config);
                onClose();
              }}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 shrink-0"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Launch 3-Min Drill
            </button>
          </div>

          {/* Trend Charts */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <TrendSvg
              values={accValues}
              color="#22d3ee"
              minVal={Math.max(0, Math.min(...accValues, 90) - 2)}
              maxVal={100}
              label="Accuracy Trend"
              suffix="%"
            />
            <TrendSvg
              values={urValues}
              color="#fbbf24"
              minVal={0}
              label="Unstable Rate (UR)"
              suffix=""
            />
            <TrendSvg
              values={bpmValues}
              color="#34d399"
              minVal={Math.max(40, Math.min(...bpmValues, 100) - 10)}
              label="Effective BPM Trend"
              suffix=" BPM"
            />
          </div>

          {/* Personal Bests per Pattern */}
          {pbs.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                Personal Bests by Pattern
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {pbs.map((pb) => (
                  <div
                    key={pb.patternType}
                    className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 text-xs"
                  >
                    <div className="font-semibold text-slate-200 truncate">
                      {getPatternLabel(pb.patternType)}
                    </div>
                    <div className="font-mono text-lg font-bold text-cyan-300 mt-0.5 tabular-nums">
                      {pb.bestAccuracy.toFixed(2)}%
                    </div>
                    <div className="text-[10px] font-mono text-slate-500">
                      {pb.maxBpm} BPM · UR {pb.bestUr > 0 ? pb.bestUr.toFixed(1) : '—'} · {pb.runs}x
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Run Log Table */}
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-2">Mode</th>
                  <th className="py-2 px-2">Pattern / Chart</th>
                  <th className="py-2 px-2 text-right">BPM</th>
                  <th className="py-2 px-2 text-right">Acc</th>
                  <th className="py-2 px-2 text-right">UR</th>
                  <th className="py-2 px-2 text-right">Chord</th>
                  <th className="py-2 px-2 text-right">LN Drop</th>
                  <th className="py-2 px-3 text-right">Replay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {history
                  .filter(
                    (h) =>
                      (keyFilter === 'all' || h.keyMode === keyFilter) &&
                      (patternFilter === 'all' || h.patternType === patternFilter)
                  )
                  .slice(0, 50)
                  .map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-800/40">
                      <td className="py-2 px-3 font-sans text-slate-400 whitespace-nowrap">
                        {new Date(entry.timestamp).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-2 px-2">
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-semibold">
                          {entry.keyMode}
                        </span>
                      </td>
                      <td className="py-2 px-2 font-sans text-slate-200 max-w-[200px] truncate">
                        {entry.chartTitle ?? getPatternLabel(entry.patternType)}
                        {entry.rate && entry.rate !== 1 ? ` (${entry.rate.toFixed(2)}x)` : ''}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-200">
                        {entry.peakBpmReached || entry.bpm}
                      </td>
                      <td className="py-2 px-2 text-right font-semibold text-white">
                        {entry.accuracy.toFixed(2)}%
                      </td>
                      <td className="py-2 px-2 text-right text-amber-300">
                        {entry.unstableRate.toFixed(1)}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-400">
                        {entry.chordAvgSpreadMs !== undefined && entry.chordAvgSpreadMs > 0
                          ? `${entry.chordAvgSpreadMs.toFixed(1)}ms`
                          : '—'}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-400">
                        {entry.lnDropRatePct !== undefined && entry.lnDropRatePct > 0
                          ? `${entry.lnDropRatePct.toFixed(0)}%`
                          : '—'}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            onLoadConfig(entry.configSnapshot);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-cyan-500 hover:text-slate-950 text-slate-300 font-sans font-medium"
                        >
                          <Play className="w-3 h-3" />
                          Load
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
