import {
  createEmptyJudgementCounts,
  type ChordSyncStats,
  type DrillConfig,
  type DrillResult,
  type Grade,
  type HitRecord,
  type JudgementCounts,
  type LaneStats,
  type LnSplitStats,
} from '../types/index.ts';
import { JUDGEMENT_WEIGHTS } from './judgement.ts';

export function computeAccuracy(judgements: JudgementCounts): number {
  const total =
    judgements.marvelous +
    judgements.perfect +
    judgements.great +
    judgements.good +
    judgements.bad +
    judgements.miss;
  if (total === 0) return 100;
  const weighted =
    judgements.marvelous * JUDGEMENT_WEIGHTS.marvelous +
    judgements.perfect * JUDGEMENT_WEIGHTS.perfect +
    judgements.great * JUDGEMENT_WEIGHTS.great +
    judgements.good * JUDGEMENT_WEIGHTS.good +
    judgements.bad * JUDGEMENT_WEIGHTS.bad +
    judgements.miss * JUDGEMENT_WEIGHTS.miss;
  return (weighted / total) * 100;
}

export function computeGrade(accuracy: number, judgements: JudgementCounts): Grade {
  const total =
    judgements.marvelous +
    judgements.perfect +
    judgements.great +
    judgements.good +
    judgements.bad +
    judgements.miss;
  if (total === 0) return 'D';
  if (
    judgements.miss === 0 &&
    judgements.bad === 0 &&
    judgements.good === 0 &&
    judgements.great === 0 &&
    accuracy >= 99.5
  ) {
    return 'SS';
  }
  if (accuracy >= 95) return 'S';
  if (accuracy >= 90) return 'A';
  if (accuracy >= 80) return 'B';
  if (accuracy >= 70) return 'C';
  return 'D';
}

export function computeMeanOffset(hits: readonly HitRecord[]): number {
  const errors: number[] = [];
  for (const h of hits) {
    if (h.errorMs !== null && Number.isFinite(h.errorMs)) {
      errors.push(h.errorMs);
    }
  }
  if (errors.length === 0) return 0;
  return errors.reduce((acc, v) => acc + v, 0) / errors.length;
}

/**
 * Unstable Rate (UR) = 10 × population standard deviation of hit errors (ms).
 */
export function computeUnstableRate(hits: readonly HitRecord[]): number {
  const errors: number[] = [];
  for (const h of hits) {
    if (h.errorMs !== null && Number.isFinite(h.errorMs)) {
      errors.push(h.errorMs);
    }
  }
  if (errors.length < 2) return 0;
  const mean = errors.reduce((acc, v) => acc + v, 0) / errors.length;
  const variance = errors.reduce((acc, v) => acc + (v - mean) ** 2, 0) / errors.length;
  return 10 * Math.sqrt(variance);
}

/**
 * Computes chord-sync spread (maxHitTime - minHitTime) across notes sharing the same target timestamp.
 */
export function computeChordSyncSpread(hits: readonly HitRecord[]): ChordSyncStats {
  const groups = new Map<number, number[]>();
  for (const h of hits) {
    if (h.part === 'tail') continue;
    if (h.actualTimeMs === null || !Number.isFinite(h.actualTimeMs)) continue;
    const key = Math.round(h.targetTimeMs);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(h.actualTimeMs);
  }

  const spreads: number[] = [];
  for (const times of groups.values()) {
    if (times.length < 2) continue;
    let minT = Infinity;
    let maxT = -Infinity;
    for (const t of times) {
      if (t < minT) minT = t;
      if (t > maxT) maxT = t;
    }
    spreads.push(maxT - minT);
  }

  if (spreads.length === 0) {
    return { chordCount: 0, avgSpreadMs: 0, p95SpreadMs: 0 };
  }
  spreads.sort((a, b) => a - b);
  const avg = spreads.reduce((acc, v) => acc + v, 0) / spreads.length;
  const p95Idx = Math.min(spreads.length - 1, Math.floor(0.95 * (spreads.length - 1)));
  return {
    chordCount: spreads.length,
    avgSpreadMs: avg,
    p95SpreadMs: spreads[p95Idx],
  };
}

/**
 * Separates hold-head timing errors from hold-tail release timing errors.
 */
export function computeLnHeadTailSplit(hits: readonly HitRecord[]): LnSplitStats {
  const heads = hits.filter((h) => h.part === 'head');
  const tails = hits.filter((h) => h.part === 'tail');

  let earlyReleases = 0;
  let lateReleases = 0;
  let lnDrops = 0;

  for (const t of tails) {
    if (t.isLnDrop) lnDrops += 1;
    if (t.errorMs !== null && Number.isFinite(t.errorMs)) {
      if (t.errorMs < -5) earlyReleases += 1;
      else if (t.errorMs > 5) lateReleases += 1;
    }
  }

  const lnDropRatePct = tails.length > 0 ? (lnDrops / tails.length) * 100 : 0;

  return {
    headCount: heads.length,
    headMeanMs: computeMeanOffset(heads),
    headUr: computeUnstableRate(heads),
    tailCount: tails.length,
    tailMeanMs: computeMeanOffset(tails),
    tailUr: computeUnstableRate(tails),
    earlyReleases,
    lateReleases,
    lnDropRatePct,
  };
}

export function computePerLaneStats(
  hits: readonly HitRecord[],
  laneCount: 4 | 6
): LaneStats[] {
  const buckets: HitRecord[][] = Array.from({ length: laneCount }, () => []);
  for (const h of hits) {
    if (h.lane >= 0 && h.lane < laneCount) {
      buckets[h.lane].push(h);
    }
  }

  return buckets.map((laneHits, lane) => {
    const judgements = createEmptyJudgementCounts();
    let misses = 0;
    let lnDrops = 0;
    for (const h of laneHits) {
      judgements[h.judgement] += 1;
      if (h.judgement === 'miss') {
        if (h.isLnDrop) lnDrops += 1;
        else misses += 1;
      }
    }
    return {
      lane,
      total: laneHits.length,
      accuracy: computeAccuracy(judgements),
      misses,
      lnDrops,
      meanOffsetMs: computeMeanOffset(laneHits),
      unstableRate: computeUnstableRate(laneHits),
      judgements,
    };
  });
}

export interface HistogramBin {
  centerMs: number;
  count: number;
  minMs: number;
  maxMs: number;
}

export function buildHitErrorHistogram(
  hits: readonly HitRecord[],
  maxWindowMs: number,
  binCount = 24
): HistogramBin[] {
  const bins: HistogramBin[] = [];
  const step = (maxWindowMs * 2) / binCount;
  for (let i = 0; i < binCount; i++) {
    const minMs = -maxWindowMs + i * step;
    const maxMs = minMs + step;
    bins.push({
      centerMs: minMs + step / 2,
      minMs,
      maxMs,
      count: 0,
    });
  }

  for (const h of hits) {
    if (h.errorMs === null || !Number.isFinite(h.errorMs)) continue;
    const clamped = Math.max(-maxWindowMs, Math.min(maxWindowMs - 0.001, h.errorMs));
    const idx = Math.floor((clamped + maxWindowMs) / step);
    if (idx >= 0 && idx < binCount) {
      bins[idx].count += 1;
    }
  }

  return bins;
}

export function buildDrillResult(params: {
  config: DrillConfig;
  hitLog: readonly HitRecord[];
  maxCombo: number;
  durationMs: number;
  avgNps: number;
  peakNps: number;
  peakBpmReached: number;
  chartTitle?: string;
  rate?: number;
  failed?: boolean;
  failReason?: string;
  rampStoppedReason?: 'accuracy_dip' | 'max_bpm_reached' | 'manual_stop';
}): DrillResult {
  const {
    config,
    hitLog,
    maxCombo,
    durationMs,
    avgNps,
    peakNps,
    peakBpmReached,
    chartTitle,
    rate,
    failed,
    failReason,
    rampStoppedReason,
  } = params;

  const judgements = createEmptyJudgementCounts();
  for (const h of hitLog) {
    judgements[h.judgement] += 1;
  }

  const accuracy = computeAccuracy(judgements);
  const grade = computeGrade(accuracy, judgements);
  const meanOffsetMs = computeMeanOffset(hitLog);
  const unstableRate = computeUnstableRate(hitLog);
  const chordSync = computeChordSyncSpread(hitLog);
  const lnSplit = computeLnHeadTailSplit(hitLog);
  const laneCount: 4 | 6 = config.keyMode === '4K' ? 4 : 6;
  const laneStats = computePerLaneStats(hitLog, laneCount);

  return {
    id: `drill-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    trainingMode: config.trainingMode,
    keyMode: config.keyMode,
    patternType: config.patternType,
    chartTitle,
    rate,
    bpm: config.bpm,
    peakBpmReached,
    rampStoppedReason,
    failed,
    failReason,
    subdivision: config.subdivision,
    holdRatio: config.holdRatio,
    mirror: config.mirror,
    seed: config.seed,
    durationMs,
    avgNps,
    peakNps,
    accuracy,
    grade,
    maxCombo,
    totalJudgements: hitLog.length,
    judgements,
    meanOffsetMs,
    unstableRate,
    chordSync,
    lnSplit,
    laneStats,
    hitLog: [...hitLog],
    configSnapshot: {
      ...config,
      patternWeights: { ...config.patternWeights },
    },
  };
}
