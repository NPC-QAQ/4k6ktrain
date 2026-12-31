import { describe, expect, it } from 'vitest';
import { generateChart, validateChart } from '../patternGenerator.ts';
import { createPRNG } from '../prng.ts';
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
  'ln_hybrids',
  'weighted_mix',
];
const ALL_SUBDIVISIONS: Subdivision[] = [4, 8, 12, 16];
const KEY_MODES: KeyMode[] = ['4K', '6K'];

describe('Phase 2: Procedural Pattern Generator (4K & 6K)', () => {
  it('generates 500 random charts with zero lane overlaps, zero minReleaseGapMs violations, and valid bounds', () => {
    const rng = createPRNG('gate2-500-charts-test');

    for (let i = 0; i < 500; i++) {
      const keyMode = rng.pick(KEY_MODES);
      const patternType = rng.pick(ALL_PATTERNS);
      const subdivision = rng.pick(ALL_SUBDIVISIONS);
      const holdRatio = rng.next() * 0.8; // 0% to 80%
      const bpm = rng.int(60, 260);
      const mirror = rng.chance(0.5);
      const minReleaseGapMs = rng.pick([60, 80, 100, 120]);
      const lengthMeasures = rng.int(2, 8);

      const config: DrillConfig = {
        ...DEFAULT_DRILL_CONFIG,
        keyMode,
        patternType,
        subdivision,
        holdRatio,
        bpm,
        mirror,
        minReleaseGapMs,
        lengthUnit: 'measures',
        lengthMeasures,
        chordDensity: rng.next() * 0.8,
        minHoldBeats: 0.25 + rng.next() * 0.75,
        maxHoldBeats: 1 + rng.next() * 2,
        seed: `chart-${i}-${patternType}-${keyMode}`,
      };

      const chart = generateChart(config);
      const validation = validateChart(chart, minReleaseGapMs);

      expect(
        validation.valid,
        `Chart #${i} (${keyMode}, ${patternType}, bpm=${bpm}, hold=${holdRatio.toFixed(2)}, mirror=${mirror}) failed: ${validation.errors.join('; ')}`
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

  it('produces identical output for identical seeds and distinct output for different seeds', () => {
    const configA: DrillConfig = {
      ...DEFAULT_DRILL_CONFIG,
      keyMode: '6K',
      patternType: 'weighted_mix',
      holdRatio: 0.3,
      seed: 'deterministic-seed-42',
    };
    const chartA1 = generateChart(configA);
    const chartA2 = generateChart(configA);
    expect(chartA1).toEqual(chartA2);

    const chartB = generateChart({ ...configA, seed: 'deterministic-seed-99' });
    expect(chartB.notes).not.toEqual(chartA1.notes);
  });

  it('mirrors every lane index to (laneCount - 1 - lane) when mirror mode is enabled', () => {
    for (const keyMode of KEY_MODES) {
      const baseConfig: DrillConfig = {
        ...DEFAULT_DRILL_CONFIG,
        keyMode,
        patternType: 'stairs',
        holdRatio: 0.25,
        mirror: false,
        seed: `mirror-check-${keyMode}`,
      };
      const normal = generateChart(baseConfig);
      const mirrored = generateChart({ ...baseConfig, mirror: true });
      expect(mirrored.notes.length).toBe(normal.notes.length);
      for (let i = 0; i < normal.notes.length; i++) {
        expect(mirrored.notes[i].timeMs).toBe(normal.notes[i].timeMs);
        expect(mirrored.notes[i].endTimeMs).toBe(normal.notes[i].endTimeMs);
        expect(mirrored.notes[i].type).toBe(normal.notes[i].type);
        expect(mirrored.notes[i].lane).toBe(normal.laneCount - 1 - normal.notes[i].lane);
      }
    }
  });
});
