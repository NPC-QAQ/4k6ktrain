import { X, RotateCcw, FlipHorizontal, TrendingUp, AlertTriangle, PlayCircle } from 'lucide-react';
import {
  formatKeyCode,
  getPatternLabel,
  type DrillResult,
  type Grade,
  type KeybindsConfig,
} from '../types/index.ts';
import { JUDGEMENT_COLORS, JUDGEMENT_LABELS, TIMING_WINDOWS } from '../engine/judgement.ts';
import { buildHitErrorHistogram } from '../engine/analytics.ts';
import { computeAutoOffsetRecommendation } from '../engine/scrollConverter.ts';

interface ResultsModalProps {
  result: DrillResult | null;
  keybinds: KeybindsConfig;
  currentAudioOffsetMs?: number;
  onApplyAudioOffset?: (newOffsetMs: number) => void;
  canWatchReplay?: boolean;
  onWatchReplay?: () => void;
  onRetrySameSeed: () => void;
  onMirrorRetry: () => void;
  onPlusFiveBpm: () => void;
  onClose: () => void;
}

const GRADE_STYLES: Record<Grade, string> = {
  SS: 'text-cyan-200 border-cyan-400/60 bg-cyan-500/15 shadow-cyan-500/20',
  S: 'text-amber-300 border-amber-400/60 bg-amber-500/15 shadow-amber-500/20',
  A: 'text-emerald-300 border-emerald-400/60 bg-emerald-500/15 shadow-emerald-500/20',
  B: 'text-sky-300 border-sky-400/60 bg-sky-500/15 shadow-sky-500/20',
  C: 'text-fuchsia-300 border-fuchsia-400/60 bg-fuchsia-500/15 shadow-fuchsia-500/20',
  D: 'text-rose-300 border-rose-400/60 bg-rose-500/15 shadow-rose-500/20',
};

export function ResultsModal({
  result,
  keybinds,
  currentAudioOffsetMs = 0,
  onApplyAudioOffset,
  canWatchReplay = false,
  onWatchReplay,
  onRetrySameSeed,
  onMirrorRetry,
  onPlusFiveBpm,
  onClose,
}: ResultsModalProps) {
  if (!result) return null;

  const autoOffsetRec = computeAutoOffsetRecommendation({
    judgedHitCount: result.hitLog.filter((h) => h.errorMs !== null).length,
    meanOffsetMs: result.meanOffsetMs,
    unstableRate: result.unstableRate,
    currentAudioOffsetMs,
  });

  const maxWindowMs = TIMING_WINDOWS.standard.bad;
  const bins = buildHitErrorHistogram(result.hitLog, maxWindowMs, 26);
  const maxBinCount = Math.max(1, ...bins.map((b) => b.count));

  // Scatter plot dimensions
  const scatterW = 460;
  const scatterH = 128;
  const maxTimeMs = Math.max(
    result.durationMs,
    ...result.hitLog.map((h) => h.targetTimeMs),
    1000
  );

  // Weakest lane highlight (only if there is at least one inaccuracy)
  const weakestLane = result.laneStats.reduce(
    (worst, cur) => (cur.total > 0 && cur.accuracy < worst.accuracy ? cur : worst),
    result.laneStats[0]
  );
  const showWeakestBadge =
    weakestLane && weakestLane.total > 0 && weakestLane.accuracy < 99.5;

  const bindings = keybinds[result.keyMode];

  // Earliest & Latest finger highlights (only when multiple lanes have hits)
  const lanesWithHits = result.laneStats.filter((l) => l.total > 0);
  const earliestLane =
    lanesWithHits.length >= 2
      ? lanesWithHits.reduce((a, b) => (b.meanOffsetMs < a.meanOffsetMs ? b : a))
      : null;
  const latestLane =
    lanesWithHits.length >= 2
      ? lanesWithHits.reduce((a, b) => (b.meanOffsetMs > a.meanOffsetMs ? b : a))
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Drill Results"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-4 sm:px-6 py-4 border-b border-slate-800 bg-slate-950/60">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                {result.keyMode}
              </span>
              <h2 className="text-lg font-bold text-white tracking-tight">
                {getPatternLabel(result.patternType)}
              </h2>
              {result.mirror && (
                <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  MIRROR
                </span>
              )}
              {result.difficultyRating && (
                <span
                  className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30"
                  title={`NPS ${result.difficultyRating.npsComponent} · Jack ${result.difficultyRating.jackComponent} · Chord ${result.difficultyRating.chordComponent} · LN ${result.difficultyRating.lnComponent}`}
                >
                  EST {result.difficultyRating.overall.toFixed(1)}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 font-mono mt-0.5">
              {result.trainingMode === 'ramp'
                ? `Ramp · Peak ${result.peakBpmReached} BPM${
                    result.rampStoppedReason === 'accuracy_dip'
                      ? ' (Speed Ceiling Reached)'
                      : result.rampStoppedReason === 'max_bpm_reached'
                      ? ' (Max BPM Cleared)'
                      : ''
                  }`
                : `${result.bpm} BPM · 1/${result.subdivision}`}{' '}
              · LN {Math.round(result.holdRatio * 100)}% · Seed: {result.seed}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close results"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 p-4 sm:p-6 space-y-5 overflow-y-auto">
          {/* Failed Banner (if HP / Acc Floor / Sudden Death triggered) */}
          {result.failed && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/50 px-4 py-2.5 flex items-center gap-2 text-rose-300 text-xs font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>FAILED — {result.failReason ?? 'Fail condition triggered'}</span>
            </div>
          )}

          {/* 1-Click Auto-Offset Recommendation */}
          {autoOffsetRec && onApplyAudioOffset && (
            <div className="rounded-xl bg-cyan-500/10 border border-cyan-500/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-cyan-200">
                <span className="font-semibold">Offset Suggestion:</span>{' '}
                <span className="text-slate-300">{autoOffsetRec.reason}</span>
              </div>
              <button
                type="button"
                onClick={() => onApplyAudioOffset(autoOffsetRec.suggestedAudioOffsetMs)}
                className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold transition-colors"
              >
                Apply {autoOffsetRec.deltaMs > 0 ? `+${autoOffsetRec.deltaMs}` : autoOffsetRec.deltaMs} ms Audio Offset
              </button>
            </div>
          )}

          {/* Top Metrics Row */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
            <div
              className={`col-span-2 sm:col-span-1 rounded-xl border p-3 flex flex-col items-center justify-center shadow-lg ${GRADE_STYLES[result.grade]}`}
            >
              <div className="text-[10px] uppercase tracking-widest opacity-80">Grade</div>
              <div className="text-3xl font-black tracking-tight">{result.grade}</div>
            </div>
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Accuracy</div>
              <div className="text-xl font-mono font-bold text-white tabular-nums">
                {result.accuracy.toFixed(2)}%
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Max Combo</div>
              <div className="text-xl font-mono font-bold text-cyan-300 tabular-nums">
                {result.maxCombo}
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Unstable Rate</div>
              <div className="text-xl font-mono font-bold text-amber-300 tabular-nums">
                {result.unstableRate.toFixed(1)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Mean Offset</div>
              <div
                className={`text-xl font-mono font-bold tabular-nums ${
                  result.meanOffsetMs < -1
                    ? 'text-cyan-400'
                    : result.meanOffsetMs > 1
                    ? 'text-orange-400'
                    : 'text-emerald-400'
                }`}
              >
                {result.meanOffsetMs > 0 ? '+' : ''}
                {result.meanOffsetMs.toFixed(1)} ms
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">NPS (Avg/Pk)</div>
              <div className="text-xl font-mono font-bold text-slate-200 tabular-nums">
                {result.avgNps.toFixed(1)}/{result.peakNps}
              </div>
            </div>
          </div>

          {/* Judgement Counts */}
          <div className="grid grid-cols-6 gap-2">
            {(['marvelous', 'perfect', 'great', 'good', 'bad', 'miss'] as const).map((j) => (
              <div
                key={j}
                className="rounded-lg bg-slate-950/60 border border-slate-800/80 px-2.5 py-2 text-center"
              >
                <div
                  className="text-[10px] font-bold tracking-wider"
                  style={{ color: JUDGEMENT_COLORS[j] }}
                >
                  {JUDGEMENT_LABELS[j]}
                </div>
                <div className="text-lg font-mono font-semibold text-white tabular-nums">
                  {result.judgements[j]}
                </div>
              </div>
            ))}
          </div>

          {/* Chord-Sync Spread & LN Head vs Tail Split */}
          {(result.chordSync.chordCount > 0 || result.lnSplit.headCount > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5 text-xs">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Chord-Sync Spread ({result.chordSync.chordCount} chords)
                </div>
                {result.chordSync.chordCount > 0 ? (
                  <div className="flex items-center gap-6 font-mono">
                    <div>
                      <div className="text-[10px] text-slate-500">Avg Spread</div>
                      <div className="text-lg font-bold text-cyan-300">
                        {result.chordSync.avgSpreadMs.toFixed(1)} ms
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">P95 Spread</div>
                      <div className="text-lg font-bold text-amber-300">
                        {result.chordSync.p95SpreadMs.toFixed(1)} ms
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-slate-500">No multi-note chords hit in this run.</div>
                )}
              </div>

              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5 text-xs">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  LN Head vs. Tail Split ({result.lnSplit.headCount} LNs)
                </div>
                {result.lnSplit.headCount > 0 ? (
                  <div className="grid grid-cols-3 gap-2 font-mono">
                    <div>
                      <div className="text-[10px] text-slate-500">Head</div>
                      <div className="font-bold text-slate-100">
                        {result.lnSplit.headMeanMs > 0 ? '+' : ''}
                        {result.lnSplit.headMeanMs.toFixed(1)}ms
                      </div>
                      <div className="text-[10px] text-slate-500">
                        UR {result.lnSplit.headUr.toFixed(0)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Tail Release</div>
                      <div className="font-bold text-slate-100">
                        {result.lnSplit.tailMeanMs > 0 ? '+' : ''}
                        {result.lnSplit.tailMeanMs.toFixed(1)}ms
                      </div>
                      <div className="text-[10px] text-slate-500">
                        UR {result.lnSplit.tailUr.toFixed(0)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Drops / E:L</div>
                      <div className="font-bold text-amber-300">
                        {result.lnSplit.lnDropRatePct.toFixed(1)}%
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {result.lnSplit.earlyReleases}E / {result.lnSplit.lateReleases}L
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-slate-500">No hold notes in this run.</div>
                )}
              </div>
            </div>
          )}

          {/* Fatigue Curve & Tap Dwell-Time Histogram */}
          {(result.fatigueCurve && result.fatigueCurve.buckets.length > 0) ||
          (result.dwellStats && result.dwellStats.sampleCount > 0) ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {result.fatigueCurve && result.fatigueCurve.buckets.length > 0 && (
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5 text-xs">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Timing Drift &amp; Fatigue Curve
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      Drift:{' '}
                      <span className={result.fatigueCurve.firstHalfMeanMs < 0 ? 'text-cyan-400' : 'text-orange-400'}>
                        {result.fatigueCurve.firstHalfMeanMs > 0 ? '+' : ''}
                        {result.fatigueCurve.firstHalfMeanMs.toFixed(1)}ms
                      </span>
                      {' → '}
                      <span className={result.fatigueCurve.secondHalfMeanMs < 0 ? 'text-cyan-400' : 'text-orange-400'}>
                        {result.fatigueCurve.secondHalfMeanMs > 0 ? '+' : ''}
                        {result.fatigueCurve.secondHalfMeanMs.toFixed(1)}ms
                      </span>
                    </span>
                  </div>
                  <svg viewBox="0 0 360 92" className="w-full h-24">
                    <line x1={0} y1={46} x2={360} y2={46} stroke="rgba(148,163,184,0.3)" strokeDasharray="3 3" />
                    {(() => {
                      const buckets = result.fatigueCurve.buckets;
                      const maxAbs = Math.max(20, ...buckets.map((b) => Math.abs(b.meanOffsetMs)));
                      const points = buckets
                        .map((b, i) => {
                          const x = buckets.length > 1 ? (i / (buckets.length - 1)) * 340 + 10 : 180;
                          const y = 46 - (b.meanOffsetMs / maxAbs) * 34;
                          return `${x.toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(' ');
                      return (
                        <>
                          <polyline fill="none" stroke="#22d3ee" strokeWidth={2} points={points} />
                          {buckets.map((b, i) => {
                            const x = buckets.length > 1 ? (i / (buckets.length - 1)) * 340 + 10 : 180;
                            const y = 46 - (b.meanOffsetMs / maxAbs) * 34;
                            return (
                              <circle
                                key={b.index}
                                cx={x}
                                cy={y}
                                r={3}
                                fill={b.meanOffsetMs < 0 ? '#22d3ee' : '#fb923c'}
                              >
                                <title>
                                  {b.label}: {b.meanOffsetMs > 0 ? '+' : ''}
                                  {b.meanOffsetMs.toFixed(1)}ms · UR {b.unstableRate.toFixed(0)} ({b.count} hits)
                                </title>
                              </circle>
                            );
                          })}
                        </>
                      );
                    })()}
                  </svg>
                  <div className="flex justify-between text-[10px] font-mono text-slate-500 mt-1">
                    <span>1st Half UR: {result.fatigueCurve.firstHalfUr.toFixed(0)}</span>
                    <span>2nd Half UR: {result.fatigueCurve.secondHalfUr.toFixed(0)}</span>
                  </div>
                </div>
              )}

              {result.dwellStats && result.dwellStats.sampleCount > 0 && (
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5 text-xs">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Tap Dwell Time ({result.dwellStats.sampleCount} taps)
                    </span>
                    <span className="font-mono text-[10px] text-emerald-300">
                      Avg {result.dwellStats.meanMs.toFixed(0)}ms · Med {result.dwellStats.medianMs.toFixed(0)}ms
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5 items-end h-24 pt-2">
                    {(() => {
                      const maxC = Math.max(1, ...result.dwellStats.buckets.map((b) => b.count));
                      return result.dwellStats.buckets.map((b) => {
                        const pct = Math.max(4, Math.round((b.count / maxC) * 100));
                        return (
                          <div key={b.label} className="flex flex-col items-center h-full justify-end gap-1">
                            <span className="text-[9px] font-mono text-slate-400">{b.count}</span>
                            <div
                              className="w-full rounded-t bg-emerald-400/75 transition-all"
                              style={{ height: `${b.count > 0 ? pct : 3}%`, opacity: b.count > 0 ? 1 : 0.2 }}
                            />
                            <span className="text-[9px] font-mono text-slate-500 whitespace-nowrap">
                              {b.label}
                            </span>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              )}
            </div>
          ) : null}

          {/* Charts: Scatter & Histogram */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Hit Error Scatter */}
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Hit Error Scatter
                </h3>
                <span className="text-[10px] font-mono text-slate-500">
                  <span className="text-cyan-400">Early (-)</span> ·{' '}
                  <span className="text-orange-400">Late (+)</span>
                </span>
              </div>
              <svg viewBox={`0 0 ${scatterW} ${scatterH}`} className="w-full h-32">
                {/* Marvelous band */}
                <rect
                  x={0}
                  y={scatterH / 2 - (TIMING_WINDOWS.standard.marvelous / maxWindowMs) * (scatterH / 2)}
                  width={scatterW}
                  height={(TIMING_WINDOWS.standard.marvelous / maxWindowMs) * scatterH}
                  fill="rgba(224,242,254,0.08)"
                />
                {/* Center 0ms line */}
                <line
                  x1={0}
                  y1={scatterH / 2}
                  x2={scatterW}
                  y2={scatterH / 2}
                  stroke="rgba(148,163,184,0.45)"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                {result.hitLog.map((h, i) => {
                  const cx = (h.targetTimeMs / maxTimeMs) * (scatterW - 12) + 6;
                  if (h.errorMs === null) {
                    return (
                      <line
                        key={i}
                        x1={cx}
                        y1={6}
                        x2={cx}
                        y2={scatterH - 6}
                        stroke="rgba(244,63,94,0.35)"
                        strokeWidth={1}
                      />
                    );
                  }
                  const clamped = Math.max(-maxWindowMs, Math.min(maxWindowMs, h.errorMs));
                  const cy = scatterH / 2 - (clamped / maxWindowMs) * (scatterH / 2 - 8);
                  return (
                    <circle
                      key={i}
                      cx={cx}
                      cy={cy}
                      r={2.4}
                      fill={clamped < 0 ? '#22d3ee' : '#fb923c'}
                      opacity={0.85}
                    />
                  );
                })}
              </svg>
            </div>

            {/* Timing Histogram */}
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Timing Distribution Histogram
                </h3>
                <span className="text-[10px] font-mono text-slate-500">
                  ±{maxWindowMs} ms
                </span>
              </div>
              <svg viewBox="0 0 260 128" className="w-full h-32">
                <line
                  x1={130}
                  y1={4}
                  x2={130}
                  y2={116}
                  stroke="rgba(248,250,252,0.45)"
                  strokeWidth={1}
                />
                {bins.map((bin, idx) => {
                  const barH = (bin.count / maxBinCount) * 102;
                  const x = idx * 10 + 1;
                  const y = 114 - barH;
                  const color = bin.centerMs < 0 ? '#22d3ee' : '#fb923c';
                  return (
                    <rect
                      key={idx}
                      x={x}
                      y={y}
                      width={8}
                      height={Math.max(0, barH)}
                      rx={1.5}
                      fill={color}
                      opacity={0.82}
                    />
                  );
                })}
                <text x={4} y={126} fontSize={9} fill="#64748b" fontFamily="monospace">
                  -{maxWindowMs}
                </text>
                <text x={125} y={126} fontSize={9} fill="#cbd5e1" fontFamily="monospace">
                  0
                </text>
                <text x={232} y={126} fontSize={9} fill="#64748b" fontFamily="monospace">
                  +{maxWindowMs}
                </text>
              </svg>
            </div>
          </div>

          {/* Per-Lane / Per-Finger Breakdown */}
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                Per-Lane / Per-Finger Breakdown
              </h3>
              {showWeakestBadge && (
                <span className="flex items-center gap-1 text-[11px] text-amber-300 font-medium">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Weakest: Lane {weakestLane.lane + 1} ({formatKeyCode(bindings[weakestLane.lane])})
                </span>
              )}
            </div>
            <div className="space-y-2.5">
              {result.laneStats.map((ls) => {
                const isWeakest = showWeakestBadge && ls.lane === weakestLane.lane;
                const biasPct = Math.max(-50, Math.min(50, (ls.meanOffsetMs / 100) * 50));
                return (
                  <div
                    key={ls.lane}
                    className={`grid grid-cols-12 items-center gap-3 px-3 py-2 rounded-lg border text-xs ${
                      isWeakest
                        ? 'bg-amber-500/10 border-amber-500/40'
                        : 'bg-slate-900/60 border-slate-800/80'
                    }`}
                  >
                    <div className="col-span-2 flex items-center gap-1.5 min-w-0">
                      <span className="w-7 h-7 rounded-md bg-slate-800 border border-slate-700 font-mono font-bold text-slate-100 flex items-center justify-center shrink-0">
                        {formatKeyCode(bindings[ls.lane])}
                      </span>
                      <div className="flex flex-col leading-tight min-w-0">
                        <span className="text-slate-400">L{ls.lane + 1}</span>
                        <span className="text-[9px] font-mono text-amber-300/90">
                          {ls.total >= 2 ? `UR ${ls.unstableRate.toFixed(0)}` : ''}
                        </span>
                      </div>
                      {earliestLane && ls.lane === earliestLane.lane && ls.meanOffsetMs < -2 && (
                        <span className="hidden sm:inline px-1 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[9px] font-bold">
                          E
                        </span>
                      )}
                      {latestLane && ls.lane === latestLane.lane && ls.meanOffsetMs > 2 && (
                        <span className="hidden sm:inline px-1 py-0.5 rounded bg-orange-500/20 text-orange-300 text-[9px] font-bold">
                          L
                        </span>
                      )}
                    </div>
                    <div className="col-span-4">
                      <div className="flex justify-between mb-1 font-mono tabular-nums">
                        <span className="text-slate-200 font-semibold">
                          {ls.total > 0 ? `${ls.accuracy.toFixed(1)}%` : '—'}
                        </span>
                        <span className="text-slate-500">{ls.total} hits</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            ls.accuracy >= 95
                              ? 'bg-emerald-400'
                              : ls.accuracy >= 85
                              ? 'bg-amber-400'
                              : 'bg-rose-400'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(0, ls.accuracy))}%` }}
                        />
                      </div>
                    </div>
                    <div className="col-span-2 text-center font-mono tabular-nums">
                      <span className={ls.misses > 0 ? 'text-rose-400 font-semibold' : 'text-slate-500'}>
                        {ls.misses} M
                      </span>
                      <span className="text-slate-700 mx-1">/</span>
                      <span className={ls.lnDrops > 0 ? 'text-amber-400 font-semibold' : 'text-slate-500'}>
                        {ls.lnDrops} D
                      </span>
                    </div>
                    <div className="col-span-4 flex items-center gap-2">
                      <div className="relative flex-1 h-2 rounded bg-slate-800 overflow-hidden">
                        <div className="absolute top-0 bottom-0 left-1/2 w-px bg-slate-500" />
                        <div
                          className={`absolute top-0 bottom-0 ${
                            ls.meanOffsetMs < 0 ? 'bg-cyan-400' : 'bg-orange-400'
                          }`}
                          style={{
                            left: biasPct < 0 ? `${50 + biasPct}%` : '50%',
                            width: `${Math.abs(biasPct)}%`,
                          }}
                        />
                      </div>
                      <span
                        className={`w-16 text-right font-mono tabular-nums ${
                          ls.meanOffsetMs < -1
                            ? 'text-cyan-400'
                            : ls.meanOffsetMs > 1
                            ? 'text-orange-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {ls.total > 0
                          ? `${ls.meanOffsetMs > 0 ? '+' : ''}${ls.meanOffsetMs.toFixed(1)}ms`
                          : '—'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-800 bg-slate-950/60 flex flex-wrap items-center justify-end gap-2.5">
          {canWatchReplay && onWatchReplay && (
            <button
              type="button"
              onClick={onWatchReplay}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 transition-colors"
            >
              <PlayCircle className="w-4 h-4" />
              Watch Replay
            </button>
          )}
          <button
            type="button"
            onClick={onRetrySameSeed}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            Retry Same Seed
          </button>
          <button
            type="button"
            onClick={onMirrorRetry}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 transition-colors"
          >
            <FlipHorizontal className="w-4 h-4" />
            Mirror &amp; Retry
          </button>
          <button
            type="button"
            onClick={onPlusFiveBpm}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors"
          >
            <TrendingUp className="w-4 h-4" />
            +5 BPM Next Run
          </button>
        </div>
      </div>
    </div>
  );
}
