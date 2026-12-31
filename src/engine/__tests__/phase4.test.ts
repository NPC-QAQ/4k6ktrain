import { describe, expect, it } from 'vitest';
import {
  computeAccuracy,
  computeGrade,
  computeMeanOffset,
  computePerLaneStats,
  computeUnstableRate,
  buildHitErrorHistogram,
} from '../analytics.ts';
import { evaluateRampBlock } from '../sessionController.ts';
import { createEmptyJudgementCounts, type HitRecord } from '../../types/index.ts';

describe('Phase 4: Analytics & Ramp Controller', () => {
  const syntheticHits: HitRecord[] = [
    { noteId: '1', lane: 0, part: 'tap', targetTimeMs: 100, actualTimeMs: 90, errorMs: -10, judgement: 'marvelous' },
    { noteId: '2', lane: 0, part: 'tap', targetTimeMs: 200, actualTimeMs: 210, errorMs: 10, judgement: 'marvelous' },
    { noteId: '3', lane: 1, part: 'tap', targetTimeMs: 300, actualTimeMs: 270, errorMs: -30, judgement: 'perfect' },
    { noteId: '4', lane: 1, part: 'tap', targetTimeMs: 400, actualTimeMs: null, errorMs: null, judgement: 'miss' },
    { noteId: '5', lane: 2, part: 'head', targetTimeMs: 500, actualTimeMs: 520, errorMs: 20, judgement: 'marvelous' },
    { noteId: '5', lane: 2, part: 'tail', targetTimeMs: 800, actualTimeMs: 650, errorMs: -150, judgement: 'miss', isLnDrop: true },
  ];

  it('computes mean offset and Unstable Rate (10 * population stdDev) accurately', () => {
    // Non-null errors: [-10, 10, -30, 20, -150]
    const mean = (-10 + 10 - 30 + 20 - 150) / 5; // -32
    expect(computeMeanOffset(syntheticHits)).toBeCloseTo(mean, 5);

    const variance =
      ((-10 - mean) ** 2 +
        (10 - mean) ** 2 +
        (-30 - mean) ** 2 +
        (20 - mean) ** 2 +
        (-150 - mean) ** 2) /
      5;
    const expectedUr = 10 * Math.sqrt(variance);
    expect(computeUnstableRate(syntheticHits)).toBeCloseTo(expectedUr, 5);
  });

  it('computes accuracy, grades, and per-lane breakdown including misses and LN drops', () => {
    const counts = createEmptyJudgementCounts();
    counts.marvelous = 3;
    counts.perfect = 1;
    counts.miss = 2;
    const acc = computeAccuracy(counts);
    // (3*1 + 1*0.98 + 0) / 6 = 66.333%
    expect(acc).toBeCloseTo((3.98 / 6) * 100, 3);
    expect(computeGrade(acc, counts)).toBe('D');

    const perfectCounts = createEmptyJudgementCounts();
    perfectCounts.marvelous = 50;
    expect(computeGrade(100, perfectCounts)).toBe('SS');

    const perLane = computePerLaneStats(syntheticHits, 4);
    expect(perLane).toHaveLength(4);
    // Lane 0: 2 marvelous, 0 miss, mean offset 0
    expect(perLane[0].accuracy).toBe(100);
    expect(perLane[0].meanOffsetMs).toBe(0);
    // Lane 1: 1 perfect, 1 miss
    expect(perLane[1].misses).toBe(1);
    expect(perLane[1].lnDrops).toBe(0);
    expect(perLane[1].meanOffsetMs).toBe(-30);
    // Lane 2: 1 marvelous, 1 LN drop
    expect(perLane[2].misses).toBe(0);
    expect(perLane[2].lnDrops).toBe(1);
    // Lane 3: untouched
    expect(perLane[3].total).toBe(0);
  });

  it('builds hit error histogram bins cleanly', () => {
    const bins = buildHitErrorHistogram(syntheticHits, 180, 18);
    expect(bins).toHaveLength(18);
    const totalCount = bins.reduce((sum, b) => sum + b.count, 0);
    expect(totalCount).toBe(5); // 5 non-null errors
  });

  it('evaluates BPM Progressive Ramp speed-up and ceiling stop conditions', () => {
    const up = evaluateRampBlock({
      blockAccuracy: 97.2,
      minAccuracy: 95,
      currentBpm: 120,
      stepBpm: 5,
      maxBpm: 180,
    });
    expect(up.action).toBe('speed_up');
    expect(up.nextBpm).toBe(125);

    const dip = evaluateRampBlock({
      blockAccuracy: 92.4,
      minAccuracy: 95,
      currentBpm: 145,
      stepBpm: 5,
      maxBpm: 180,
    });
    expect(dip.action).toBe('stop_accuracy_dip');
    expect(dip.nextBpm).toBe(145);

    const max = evaluateRampBlock({
      blockAccuracy: 99.0,
      minAccuracy: 95,
      currentBpm: 180,
      stepBpm: 5,
      maxBpm: 180,
    });
    expect(max.action).toBe('stop_max_bpm');
    expect(max.nextBpm).toBe(180);
  });
});
