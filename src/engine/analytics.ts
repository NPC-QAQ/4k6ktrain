import {
  createEmptyJudgementCounts,
  type DrillConfig,
  type DrillResult,
  type Grade,
  type HitRecord,
  type JudgementCounts,
  type LaneStats,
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
  const sum = errors.reduce((acc, v) => acc + v, 0);
  return sum / errors.length;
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
  const laneCount: 4 | 6 = config.keyMode === '4K' ? 4 : 6;
  const laneStats = computePerLaneStats(hitLog, laneCount);

  return {
    id: `drill-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    trainingMode: config.trainingMode,
    keyMode: config.keyMode,
    patternType: config.patternType,
    bpm: config.bpm,
    peakBpmReached,
    rampStoppedReason,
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
    laneStats,
    hitLog: [...hitLog],
    configSnapshot: {
      ...config,
      patternWeights: { ...config.patternWeights },
    },
  };
}
