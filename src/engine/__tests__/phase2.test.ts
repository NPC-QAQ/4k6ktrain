import { describe, expect, it } from 'vitest';
import { generateChart, validateChart } from '../patternGenerator.ts';
import { createPRNG } from '../prng.ts';
import { JudgementEngine } from '../judgement.ts';
import {
  DEFAULT_DRILL_CONFIG,
  type DrillConfig,
  type KeyMode,
  type PatternType,
  type Subdivision,
} from '../../types/index.ts';

  const ALL_PATTERNS: PatternType[] = [
  'stairs',
  'chords',
  'trills',
  'jacks',
  'streams',
  'jumpstreams',
  'handstreams',
  'chordjacks',
  'minijacks',
  'ln_hybrids',
  'inverse_ln',
  'polyrhythms',
  'weighted_mix',
];
const ALL_SUBDIVISIONS: Subdivision[] = [4, 8, 12, 16];
const KEY_MODES: KeyMode[] = ['4K', '6K'];

describe('Phase 2: Procedural Pattern Generator (4K & 6K, 12 Pattern Types & Hand Bias)', () => {
  it('generates 600 random charts with zero lane overlaps, zero minReleaseGapMs violations, and valid bounds', () => {
    const rng = createPRNG('gate2-600-charts-test');

    for (let i = 0; i < 600; i++) {
      const keyMode = rng.pick(KEY_MODES);
      const patternType = rng.pick(ALL_PATTERNS);
      const subdivision = rng.pick(ALL_SUBDIVISIONS);
      const holdRatio = rng.next() * 0.8;
      const bpm = rng.int(60, 260);
      const mirror = rng.chance(0.5);
      const minReleaseGapMs = rng.pick([60, 80, 100, 120]);
      const lengthMeasures = rng.int(2, 8);
      const handBias = rng.pick([-100, -50, 0, 50, 100]);

      const config: DrillConfig = {
        ...DEFAULT_DRILL_CONFIG,
        keyMode,
        patternType,
        subdivision,
        holdRatio,
        bpm,
        mirror,
        handBias,
        minReleaseGapMs,
        lengthUnit: 'measures',
        lengthMeasures,
        chordDensity: rng.next() * 0.8,
        minHoldBeats: 0.25 + rng.next() * 0.75,
        maxHoldBeats: 1 + rng.next() * 2,
        seed: `chart-${i}-${patternType}-${keyMode}-${handBias}`,
      };

      const chart = generateChart(config);
      const validation = validateChart(chart, minReleaseGapMs);

      expect(
        validation.valid,
        `Chart #${i} (${keyMode}, ${patternType}, bpm=${bpm}, hold=${holdRatio.toFixed(2)}, bias=${handBias}) failed: ${validation.errors.join('; ')}`
      ).toBe(true);

      const expectedLaneCount = keyMode === '4K' ? 4 : 6;
      expect(chart.laneCount).toBe(expectedLaneCount);
      for (const note of chart.notes) {
        expect(note.lane).toBeGreaterThanOrEqual(0);
        expect(note.lane).toBeLessThan(expectedLaneCount);
      }

      if (chart.notes.length > 0) {
        expect(chart.avgNps).toBeGreaterThan(0);
        expect(chart.peakNps).toBeGreaterThanOrEqual(Math.floor(chart.avgNps));
      }
    }
  });

  it('shifts note distribution accurately with extreme -100% and +100% handBias', () => {
    const leftChart = generateChart({
      ...DEFAULT_DRILL_CONFIG,
      keyMode: '4K',
      patternType: 'streams',
      holdRatio: 0,
      lengthMeasures: 32,
      handBias: -100,
      seed: 'bias-check-4k',
    });
    const leftHandCountL = leftChart.notes.filter((n) => n.lane < 2).length;
    const rightHandCountL = leftChart.notes.filter((n) => n.lane >= 2).length;
    expect(leftHandCountL).toBeGreaterThan(rightHandCountL * 2);

    const rightChart = generateChart({
      ...DEFAULT_DRILL_CONFIG,
      keyMode: '4K',
      patternType: 'streams',
      holdRatio: 0,
      lengthMeasures: 32,
      handBias: 100,
      seed: 'bias-check-4k',
    });
    const leftHandCountR = rightChart.notes.filter((n) => n.lane < 2).length;
    const rightHandCountR = rightChart.notes.filter((n) => n.lane >= 2).length;
    expect(rightHandCountR).toBeGreaterThan(leftHandCountR * 2);
  });

  it('produces identical output for identical seeds and distinct output for different seeds', () => {
    const configA: DrillConfig = {
      ...DEFAULT_DRILL_CONFIG,
      keyMode: '6K',
      patternType: 'weighted_mix',
      holdRatio: 0.3,
      seed: 'deterministic-seed-42',
    };
    expect(generateChart(configA)).toEqual(generateChart(configA));
    expect(generateChart({ ...configA, seed: 'deterministic-seed-99' }).notes).not.toEqual(
      generateChart(configA).notes
    );
  });

  it('enforces HP Bar, Accuracy Floor (20-note grace), and Sudden Death fail conditions', () => {
    // Sudden Death fails on first miss
    const sd = new JudgementEngine({ laneCount: 4, preset: 'standard', tailMode: 'lenient' });
    sd.setFailConfig({ condition: 'sudden_death' });
    sd.loadNotes([{ id: '1', type: 'tap', lane: 0, timeMs: 1000, endTimeMs: 1000, beatIndex: 0 }]);
    sd.update(1300);
    expect(sd.isFailed()).toBe(true);
    expect(sd.getFailReason()).toContain('Sudden Death');

    // HP Bar depletes after consecutive misses
    const hp = new JudgementEngine({ laneCount: 4, preset: 'standard', tailMode: 'lenient' });
    hp.setFailConfig({ condition: 'hp_bar' });
    const missNotes = Array.from({ length: 12 }, (_, i) => ({
      id: `m-${i}`,
      type: 'tap' as const,
      lane: 0,
      timeMs: 500 + i * 300,
      endTimeMs: 500 + i * 300,
      beatIndex: i,
    }));
    hp.loadNotes(missNotes);
    hp.update(5000);
    expect(hp.isFailed()).toBe(true);
    expect(hp.getHp()).toBe(0);

    // Accuracy Floor waits until 20 notes have been judged
    const acc = new JudgementEngine({ laneCount: 4, preset: 'standard', tailMode: 'lenient' });
    acc.setFailConfig({ condition: 'accuracy_floor', accuracyFloorPct: 95 });
    const floorNotes = Array.from({ length: 22 }, (_, i) => ({
      id: `f-${i}`,
      type: 'tap' as const,
      lane: 0,
      timeMs: 500 + i * 300,
      endTimeMs: 500 + i * 300,
      beatIndex: i,
    }));
    acc.loadNotes(floorNotes);
    acc.update(500 + 5 * 300 + 200); // 6 misses (< 20 notes)
    expect(acc.isFailed()).toBe(false);
    acc.update(500 + 21 * 300 + 200); // 22 misses (>= 20 notes)
    expect(acc.isFailed()).toBe(true);
    expect(acc.getFailReason()).toContain('Accuracy below');
  });

  it('adjusts Adaptive Flow-Zone BPM smoothly (+2 >= 97%, -2 < 93%, hold in between)', async () => {
    const { evaluateAdaptiveBlock } = await import('../sessionController.ts');
    expect(evaluateAdaptiveBlock({ blockAccuracy: 98.5, currentBpm: 130, minBpm: 90, maxBpm: 220 })).toEqual({
      delta: 2,
      nextBpm: 132,
    });
    expect(evaluateAdaptiveBlock({ blockAccuracy: 91.0, currentBpm: 130, minBpm: 90, maxBpm: 220 })).toEqual({
      delta: -2,
      nextBpm: 128,
    });
    expect(evaluateAdaptiveBlock({ blockAccuracy: 95.0, currentBpm: 130, minBpm: 90, maxBpm: 220 })).toEqual({
      delta: 0,
      nextBpm: 130,
    });
    // Clamping
    expect(evaluateAdaptiveBlock({ blockAccuracy: 99.0, currentBpm: 220, minBpm: 90, maxBpm: 220 }).nextBpm).toBe(220);
    expect(evaluateAdaptiveBlock({ blockAccuracy: 80.0, currentBpm: 90, minBpm: 90, maxBpm: 220 }).nextBpm).toBe(90);
  });
});
