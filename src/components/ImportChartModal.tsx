import { useState, useRef } from 'react';
import { X, Upload, FileMusic, Check } from 'lucide-react';
import { parseOsuChart } from '../engine/parsers/osuParser.ts';
import { parseSmChart } from '../engine/parsers/smParser.ts';
import type { ImportedChart } from '../engine/parsers/types.ts';

interface ImportChartModalProps {
  isOpen: boolean;
  onImportChart: (chart: ImportedChart) => void;
  onClose: () => void;
}

export function ImportChartModal({ isOpen, onImportChart, onClose }: ImportChartModalProps) {
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<ImportedChart[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const processFile = async (file: File) => {
    setError(null);
    setCandidates([]);
    const lower = file.name.toLowerCase();
    try {
      const text = await file.text();
      if (lower.endsWith('.osu')) {
        const res = parseOsuChart(text);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setCandidates([res.chart]);
      } else if (lower.endsWith('.sm')) {
        const res = parseSmChart(text);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setCandidates(res.result.difficulties);
      } else {
        setError('Unsupported file format. Please select a .osu (osu!mania) or .sm (StepMania) file.');
      }
    } catch {
      setError('Failed to read the selected file.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Import Chart"
    >
      <div className="w-full max-w-2xl max-h-[88vh] rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl flex flex-col overflow-hidden">
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <FileMusic className="w-5 h-5 text-cyan-400" />
            <h2 className="text-lg font-bold text-white">Import Local Chart (.osu / .sm)</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Close import modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void processFile(file);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
              dragging
                ? 'border-cyan-400 bg-cyan-500/10'
                : 'border-slate-700 bg-slate-950/60 hover:border-slate-500'
            }`}
          >
            <Upload className="w-8 h-8 mx-auto mb-3 text-cyan-400" />
            <p className="text-sm font-semibold text-slate-100">
              Drop a <span className="font-mono text-cyan-300">.osu</span> or{' '}
              <span className="font-mono text-cyan-300">.sm</span> file here, or click to browse
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Supports osu!mania 4K/6K (with LNs) and StepMania dance-single (4K) / dance-solo (6K). Runs 100% offline.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".osu,.sm"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void processFile(file);
              }}
            />
          </div>

          {error && (
            <div className="rounded-lg bg-rose-500/10 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-300">
              {error}
            </div>
          )}

          {candidates.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                {candidates.length === 1 ? 'Chart Preview' : `Select Difficulty (${candidates.length} found)`}
              </div>
              {candidates.map((ch) => (
                <div
                  key={ch.id}
                  className="rounded-xl bg-slate-950/80 border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-mono text-xs font-bold">
                        {ch.keyMode}
                      </span>
                      <span className="font-bold text-white text-sm truncate">{ch.title}</span>
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5 truncate">
                      {ch.artist} · <span className="text-amber-300">{ch.difficulty}</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-1">
                      {ch.notes.length} notes · {ch.bpm} BPM · {ch.totalMeasures} measures ·{' '}
                      {(ch.durationMs / 1000).toFixed(1)}s
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onImportChart(ch);
                      onClose();
                    }}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-slate-950 shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Load Chart
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
