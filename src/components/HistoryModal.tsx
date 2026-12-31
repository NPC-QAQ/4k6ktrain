import { useState } from 'react';
import { X, History, Trash2, Play, Trophy } from 'lucide-react';
import {
  getPatternLabel,
  type DrillConfig,
  type DrillHistoryEntry,
  type KeyMode,
  type PatternType,
} from '../types/index.ts';
import { computePersonalBests } from '../engine/storage.ts';

interface HistoryModalProps {
  isOpen: boolean;
  history: readonly DrillHistoryEntry[];
  onLoadConfig: (config: DrillConfig) => void;
  onClearHistory: () => void;
  onClose: () => void;
}

export function HistoryModal({
  isOpen,
  history,
  onLoadConfig,
  onClearHistory,
  onClose,
}: HistoryModalProps) {
  const [keyFilter, setKeyFilter] = useState<KeyMode | 'all'>('all');
  const [patternFilter, setPatternFilter] = useState<PatternType | 'all'>('all');
  const [confirmClear, setConfirmClear] = useState(false);

  if (!isOpen) return null;

  const filtered = history.filter((h) => {
    if (keyFilter !== 'all' && h.keyMode !== keyFilter) return false;
    if (patternFilter !== 'all' && h.patternType !== patternFilter) return false;
    return true;
  });

  const pbs = computePersonalBests(history, keyFilter, patternFilter);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Session History"
    >
      <div className="w-full max-w-4xl max-h-[85vh] rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <History className="w-5 h-5 text-cyan-400" />
            <h2 className="text-lg font-bold text-white">Session History &amp; Personal Bests</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close history"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filters + Personal Bests */}
        <div className="px-6 py-4 border-b border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {(['all', '4K', '6K'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setKeyFilter(m)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold uppercase ${
                    keyFilter === m
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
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
                <option value="stairs">Stairs</option>
                <option value="chords">Chords</option>
                <option value="trills">Trills</option>
                <option value="jacks">Jacks</option>
                <option value="ln_hybrids">LN Hybrids</option>
                <option value="weighted_mix">Weighted Mix</option>
              </select>
            </div>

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
                className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium border transition-colors ${
                  confirmClear
                    ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-rose-300'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                {confirmClear ? 'Click again to clear' : 'Clear History'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 flex items-center gap-3">
              <Trophy className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-500">
                  Best Accuracy
                </div>
                <div className="text-lg font-mono font-bold text-white tabular-nums">
                  {pbs.bestAccuracy !== null ? `${pbs.bestAccuracy.toFixed(2)}%` : '—'}
                </div>
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Max BPM</div>
              <div className="text-lg font-mono font-bold text-cyan-300 tabular-nums">
                {pbs.maxBpm !== null ? `${pbs.maxBpm} BPM` : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Runs Completed</div>
              <div className="text-lg font-mono font-bold text-slate-200 tabular-nums">
                {pbs.totalRuns}
              </div>
            </div>
          </div>
        </div>

        {/* Runs Table */}
        <div className="flex-1 overflow-auto px-4 sm:px-6 py-3">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No completed drills match this filter yet. Finish a drill to track your progress!
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-2">Date</th>
                  <th className="py-2 px-2">Mode</th>
                  <th className="py-2 px-2">Pattern</th>
                  <th className="py-2 px-2 text-right">BPM</th>
                  <th className="py-2 px-2 text-right">Acc %</th>
                  <th className="py-2 px-2 text-center">Grade</th>
                  <th className="py-2 px-2 text-right">UR</th>
                  <th className="py-2 px-2 text-right">Combo</th>
                  <th className="py-2 pl-2 text-right">Replay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-2.5 pr-2 font-sans text-slate-400">
                      {new Date(entry.timestamp).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-2.5 px-2">
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-semibold">
                        {entry.keyMode}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 font-sans text-slate-200">
                      {getPatternLabel(entry.patternType)}
                      {entry.mirror && (
                        <span className="ml-1.5 text-[10px] text-amber-400">(M)</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-right text-slate-200 tabular-nums">
                      {entry.trainingMode === 'ramp' ? `${entry.peakBpmReached}*` : entry.bpm}
                    </td>
                    <td className="py-2.5 px-2 text-right font-semibold text-white tabular-nums">
                      {entry.accuracy.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-2 text-center font-bold text-amber-300">
                      {entry.grade}
                    </td>
                    <td className="py-2.5 px-2 text-right text-slate-400 tabular-nums">
                      {entry.unstableRate.toFixed(1)}
                    </td>
                    <td className="py-2.5 px-2 text-right text-cyan-300 tabular-nums">
                      {entry.maxCombo}
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          onLoadConfig(entry.configSnapshot);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-cyan-500 hover:text-slate-950 text-slate-300 font-sans font-medium transition-colors"
                      >
                        <Play className="w-3 h-3" />
                        Load
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
