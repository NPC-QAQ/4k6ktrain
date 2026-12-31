import { describe, expect, it } from 'vitest';
import {
  computeAccuracy,
  computeChordSyncSpread,
  computeGrade,
  computeLnHeadTailSplit,
  computeMeanOffset,
  computePerLaneStats,
  computeUnstableRate,
  buildHitErrorHistogram,
} from '../analytics.ts';
import { exportHistoryJson, parseAndValidateImportedHistory } from '../history.ts';
import { evaluateRampBlock } from '../sessionController.ts';
import { createEmptyJudgementCounts, DEFAULT_DRILL_CONFIG, type DrillHistoryEntry, type HitRecord } from '../../types/index.ts';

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

  it('computes chord-sync spread, LN head/tail split, per-lane UR, and history JSON import/export', () => {
    const chordAndLnHits: HitRecord[] = [
      // Chord at 1000ms: lane 0 at 996, lane 1 at 1008 -> spread = 12ms
      { noteId: 'c1', lane: 0, part: 'tap', targetTimeMs: 1000, actualTimeMs: 996, errorMs: -4, judgement: 'marvelous' },
      { noteId: 'c2', lane: 1, part: 'tap', targetTimeMs: 1000, actualTimeMs: 1008, errorMs: 8, judgement: 'marvelous' },
      // Chord at 2000ms: lane 0 at 1990, lane 2 at 2020 -> spread = 30ms
      { noteId: 'c3', lane: 0, part: 'tap', targetTimeMs: 2000, actualTimeMs: 1990, errorMs: -10, judgement: 'marvelous' },
      { noteId: 'c4', lane: 2, part: 'tap', targetTimeMs: 2000, actualTimeMs: 2020, errorMs: 20, judgement: 'marvelous' },
      // LN head & tail
      { noteId: 'h1', lane: 3, part: 'head', targetTimeMs: 3000, actualTimeMs: 3005, errorMs: 5, judgement: 'marvelous' },
      { noteId: 'h1', lane: 3, part: 'tail', targetTimeMs: 3500, actualTimeMs: 3480, errorMs: -20, judgement: 'marvelous' },
      { noteId: 'h2', lane: 3, part: 'head', targetTimeMs: 4000, actualTimeMs: 3995, errorMs: -5, judgement: 'marvelous' },
      { noteId: 'h2', lane: 3, part: 'tail', targetTimeMs: 4500, actualTimeMs: 4300, errorMs: -200, judgement: 'miss', isLnDrop: true },
    ];

    const chord = computeChordSyncSpread(chordAndLnHits);
    expect(chord.chordCount).toBe(2);
    expect(chord.avgSpreadMs).toBeCloseTo(21, 3);
    expect(chord.p95SpreadMs).toBeGreaterThanOrEqual(12);

    const ln = computeLnHeadTailSplit(chordAndLnHits);
    expect(ln.headCount).toBe(2);
    expect(ln.headMeanMs).toBeCloseTo(0, 3);
    expect(ln.tailCount).toBe(2);
    expect(ln.earlyReleases).toBe(2);
    expect(ln.lnDropRatePct).toBeCloseTo(50, 3);

    const perLane = computePerLaneStats(chordAndLnHits, 4);
    expect(perLane[0].unstableRate).toBeGreaterThan(0);

    const sampleHistory: DrillHistoryEntry[] = [
      {
        id: 'h-1',
        timestamp: 1700000000000,
        trainingMode: 'timed',
        keyMode: '4K',
        patternType: 'streams',
        bpm: 140,
        peakBpmReached: 140,
        subdivision: 16,
        holdRatio: 0.1,
        mirror: false,
        seed: 'abc',
        accuracy: 97.5,
        grade: 'S',
        unstableRate: 85.2,
        meanOffsetMs: -2.1,
        maxCombo: 120,
        configSnapshot: DEFAULT_DRILL_CONFIG,
      },
    ];
    const json = exportHistoryJson(sampleHistory);
    const imported = parseAndValidateImportedHistory(json);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.entries).toHaveLength(1);
      expect(imported.entries[0].accuracy).toBe(97.5);
    }

    const bad = parseAndValidateImportedHistory('not json');
    expect(bad.ok).toBe(false);
  });

  it('recommends targeted 3-minute Fix My Weak Spot drills from recent history', async () => {
    const { recommendWeakSpotDrill } = await import('../weakSpot.ts');

    // Empty history -> baseline calibration drill (180s)
    const empty = recommendWeakSpotDrill([], DEFAULT_DRILL_CONFIG);
    expect(empty.config.lengthSeconds).toBe(180);

    // High LN drop rate -> targets inverse_ln
    const lnHistory: DrillHistoryEntry[] = [
      {
        id: 'ln-1',
        timestamp: 1,
        trainingMode: 'timed',
        keyMode: '4K',
        patternType: 'ln_hybrids',
        bpm: 130,
        peakBpmReached: 130,
        subdivision: 8,
        holdRatio: 0.4,
        mirror: false,
        seed: 's',
        accuracy: 88,
        grade: 'B',
        unstableRate: 120,
        meanOffsetMs: 0,
        maxCombo: 20,
        lnDropRatePct: 25,
        configSnapshot: DEFAULT_DRILL_CONFIG,
      },
    ];
    const lnRec = recommendWeakSpotDrill(lnHistory, DEFAULT_DRILL_CONFIG);
    expect(lnRec.config.patternType).toBe('inverse_ln');
    expect(lnRec.config.lengthSeconds).toBe(180);

    // High chord spread -> targets chordjacks
    const chordHistory: DrillHistoryEntry[] = [
      {
        id: 'c-1',
        timestamp: 2,
        trainingMode: 'timed',
        keyMode: '4K',
        patternType: 'jumpstreams',
        bpm: 140,
        peakBpmReached: 140,
        subdivision: 16,
        holdRatio: 0,
        mirror: false,
        seed: 's',
        accuracy: 93,
        grade: 'A',
        unstableRate: 100,
        meanOffsetMs: 0,
        maxCombo: 40,
        chordAvgSpreadMs: 28,
        configSnapshot: DEFAULT_DRILL_CONFIG,
      },
    ];
    const chordRec = recommendWeakSpotDrill(chordHistory, DEFAULT_DRILL_CONFIG);
    expect(chordRec.config.patternType).toBe('chordjacks');
  });
});
