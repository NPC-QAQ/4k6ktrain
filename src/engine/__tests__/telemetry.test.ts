import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DRILL_CONFIG,
  type ChartNote,
  type HitRecord,
} from '../../types/index.ts';
import { computeDwellStats, computeFatigueCurve } from '../analytics.ts';
import { JudgementEngine } from '../judgement.ts';
import { estimateChartDifficulty, estimateConfigDifficulty } from '../difficulty.ts';

describe('Phase 4: Telemetry & Difficulty Estimator', () => {
  it('computeFatigueCurve buckets hits chronologically and detects drift', () => {
    const hitLog: HitRecord[] = [];
    for (let i = 0; i < 40; i++) {
      const t = i * 500;
      // First half hits slightly early (-2ms), second half drifts late (+18ms)
      const err = i < 20 ? -2 + (i % 3) - 1 : 18 + (i % 5) - 2;
      hitLog.push({
        noteId: `h-${i}`,
        lane: i % 4,
        part: 'tap',
        targetTimeMs: t,
        actualTimeMs: t + err,
        errorMs: err,
        judgement: Math.abs(err) <= 22 ? 'marvelous' : 'perfect',
      });
    }

    const curve = computeFatigueCurve(hitLog, 20000, 10);
    expect(curve.buckets.length).toBe(10);
    expect(curve.firstHalfMeanMs).toBeLessThan(0);
    expect(curve.secondHalfMeanMs).toBeGreaterThan(15);
    expect(curve.driftDeltaMs).toBeGreaterThan(15);
    expect(curve.secondHalfUr).toBeGreaterThanOrEqual(curve.firstHalfUr);
  });

  it('tracks tap dwellMs accurately in JudgementEngine and excludes hold LNs', () => {
    const engine = new JudgementEngine({ laneCount: 4, preset: 'standard' });
    const notes: ChartNote[] = [
      { id: 't1', type: 'tap', lane: 0, timeMs: 1000, endTimeMs: 1000, beatIndex: 0 },
      { id: 't2', type: 'tap', lane: 1, timeMs: 1200, endTimeMs: 1200, beatIndex: 0.5 },
      { id: 't3', type: 'tap', lane: 2, timeMs: 1400, endTimeMs: 1400, beatIndex: 1 },
      { id: 't4', type: 'tap', lane: 3, timeMs: 1600, endTimeMs: 1600, beatIndex: 1.5 },
      { id: 't5', type: 'tap', lane: 0, timeMs: 1800, endTimeMs: 1800, beatIndex: 2 },
      // Hold LN (must be excluded from dwellStats)
      { id: 'h1', type: 'hold', lane: 1, timeMs: 2000, endTimeMs: 2500, beatIndex: 2.5 },
    ];
    engine.loadNotes(notes);

    // Dwell times: 20, 40, 60, 80, 120 ms
    engine.handlePress(0, 1000);
    engine.handleRelease(0, 1020);

    engine.handlePress(1, 1200);
    engine.handleRelease(1, 1240);

    engine.handlePress(2, 1400);
    engine.handleRelease(2, 1460);

    engine.handlePress(3, 1600);
    engine.handleRelease(3, 1680);

    engine.handlePress(0, 1800);
    engine.handleRelease(0, 1920);

    // Hold note pressed & released 500ms later
    engine.handlePress(1, 2000);
    engine.handleRelease(1, 2500);

    const stats = computeDwellStats(engine.getHitLog());
    expect(stats.sampleCount).toBe(5);
    expect(stats.meanMs).toBeCloseTo(64, 1);
    expect(stats.medianMs).toBe(60);
    expect(stats.buckets.map((b) => b.count)).toEqual([1, 1, 1, 1, 1]);
  });

  it('estimateChartDifficulty and estimateConfigDifficulty scale monotonically', () => {
    const slowStream = estimateConfigDifficulty({
      ...DEFAULT_DRILL_CONFIG,
      keyMode: '4K',
      patternType: 'streams',
      bpm: 100,
      subdivision: 16,
      holdRatio: 0,
      chordDensity: 0,
      seed: 'diff-1',
    });
    const fastStream = estimateConfigDifficulty({
      ...DEFAULT_DRILL_CONFIG,
      keyMode: '4K',
      patternType: 'streams',
      bpm: 180,
      subdivision: 16,
      holdRatio: 0,
      chordDensity: 0,
      seed: 'diff-1',
    });
    expect(fastStream.overall).toBeGreaterThan(slowStream.overall);

    // Chords vs sparse single taps at equal duration
    const singleNotes: ChartNote[] = Array.from({ length: 16 }, (_, i) => ({
      id: `s-${i}`,
      type: 'tap',
      lane: i % 4,
      timeMs: i * 250,
      endTimeMs: i * 250,
      beatIndex: i * 0.5,
    }));
    const chordNotes: ChartNote[] = Array.from({ length: 16 }, (_, i) => [
      { id: `c-${i}-a`, type: 'tap' as const, lane: 0, timeMs: i * 250, endTimeMs: i * 250, beatIndex: i * 0.5 },
      { id: `c-${i}-b`, type: 'tap' as const, lane: 3, timeMs: i * 250, endTimeMs: i * 250, beatIndex: i * 0.5 },
    ]).flat();

    const singleDiff = estimateChartDifficulty(singleNotes, 4, 4000);
    const chordDiff = estimateChartDifficulty(chordNotes, 4, 4000);
    expect(chordDiff.overall).toBeGreaterThan(singleDiff.overall);
    expect(chordDiff.chordComponent).toBeGreaterThan(singleDiff.chordComponent);

    // Rapid same-lane jacks vs alternating lanes
    const jackNotes: ChartNote[] = Array.from({ length: 16 }, (_, i) => ({
      id: `j-${i}`,
      type: 'tap',
      lane: 0,
      timeMs: i * 120,
      endTimeMs: i * 120,
      beatIndex: i * 0.25,
    }));
    const altNotes: ChartNote[] = Array.from({ length: 16 }, (_, i) => ({
      id: `a-${i}`,
      type: 'tap',
      lane: i % 4,
      timeMs: i * 120,
      endTimeMs: i * 120,
      beatIndex: i * 0.25,
    }));
    const jackDiff = estimateChartDifficulty(jackNotes, 4, 2000);
    const altDiff = estimateChartDifficulty(altNotes, 4, 2000);
    expect(jackDiff.jackComponent).toBeGreaterThan(altDiff.jackComponent);
  });
});
