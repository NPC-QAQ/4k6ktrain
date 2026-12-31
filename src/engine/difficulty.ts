import type { ChartNote, DifficultyBreakdown, DrillConfig } from '../types/index.ts';
import { generateChart } from './patternGenerator.ts';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Deterministic MSD/SR-style composite difficulty estimator (0.00 - 40.00 scale).
 * Combines effective NPS, jack strain (same-lane short intervals), chord density,
 * hand-balance strain, and LN release complexity.
 */
export function estimateChartDifficulty(
  notes: readonly ChartNote[],
  laneCount: 4 | 6,
  durationMs: number
): DifficultyBreakdown {
  if (notes.length === 0 || durationMs <= 0) {
    return {
      overall: 0,
      npsComponent: 0,
      jackComponent: 0,
      chordComponent: 0,
      balanceComponent: 0,
      lnComponent: 0,
    };
  }

  const seconds = Math.max(1, durationMs / 1000);
  const nps = notes.length / seconds;

  // Group by lane for jack strain & hold ratio
  const byLane: ChartNote[][] = Array.from({ length: laneCount }, () => []);
  let holdCount = 0;
  let leftCount = 0;
  let rightCount = 0;
  const midLane = laneCount / 2;

  // Chord density: group notes within 12ms
  const timeBuckets = new Map<number, number>();

  for (const n of notes) {
    const l = Math.max(0, Math.min(laneCount - 1, n.lane));
    byLane[l].push(n);
    if (n.type === 'hold') holdCount++;
    if (l < midLane) leftCount++;
    else rightCount++;
    const bucket = Math.round(n.timeMs / 12);
    timeBuckets.set(bucket, (timeBuckets.get(bucket) ?? 0) + 1);
  }

  let jackStrainSum = 0;
  let lanePairs = 0;
  for (const laneNotes of byLane) {
    laneNotes.sort((a, b) => a.timeMs - b.timeMs);
    for (let i = 1; i < laneNotes.length; i++) {
      const dt = Math.max(25, laneNotes[i].timeMs - laneNotes[i - 1].timeMs);
      lanePairs++;
      if (dt < 260) {
        // Exponentially heavier strain as same-lane interval shrinks below 260ms
        jackStrainSum += Math.pow(260 / dt, 1.35) - 1;
      }
    }
  }
  const jackRatio = lanePairs > 0 ? jackStrainSum / lanePairs : 0;

  let chordNoteCount = 0;
  let maxChordSize = 1;
  for (const size of timeBuckets.values()) {
    if (size >= 2) {
      chordNoteCount += size;
      if (size > maxChordSize) maxChordSize = size;
    }
  }
  const chordRatio = chordNoteCount / notes.length;

  const imbalance = Math.abs(leftCount - rightCount) / notes.length; // 0 = balanced, 1 = one-hand
  const lnRatio = holdCount / notes.length;

  // Monotonic component scaling
  const npsComponent = Math.pow(nps, 0.92) * 1.15;
  const jackComponent = jackRatio * 3.8;
  const chordComponent = chordRatio * (1.8 + (maxChordSize - 1) * 0.65) * Math.min(2.2, 0.7 + nps / 16);
  const balanceComponent = imbalance * 2.2 * Math.min(1.8, 0.5 + nps / 20);
  const lnComponent = lnRatio * 3.2 * Math.min(1.8, 0.6 + nps / 18);

  const raw = npsComponent + jackComponent + chordComponent + balanceComponent + lnComponent;
  const overall = Number(clamp(raw, 0, 40).toFixed(2));

  return {
    overall,
    npsComponent: Number(npsComponent.toFixed(2)),
    jackComponent: Number(jackComponent.toFixed(2)),
    chordComponent: Number(chordComponent.toFixed(2)),
    balanceComponent: Number(balanceComponent.toFixed(2)),
    lnComponent: Number(lnComponent.toFixed(2)),
  };
}

export function estimateConfigDifficulty(config: DrillConfig): DifficultyBreakdown {
  const sampleCfg: DrillConfig = {
    ...config,
    trainingMode: 'timed',
    lengthUnit: 'measures',
    lengthMeasures: 8,
  };
  const chart = generateChart(sampleCfg);
  return estimateChartDifficulty(chart.notes, chart.laneCount, chart.durationMs);
}
