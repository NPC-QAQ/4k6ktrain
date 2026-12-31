import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DRILL_CONFIG,
  type AnchorHand,
  type ChartNote,
  type DrillConfig,
  type KeyMode,
  type Subdivision,
} from '../../types/index.ts';
import { generateChart } from '../patternGenerator.ts';

function assertStrictInvariants(
  notes: readonly ChartNote[],
  laneCount: 4 | 6,
  minReleaseGapMs: number,
  durationMs: number
) {
  const byLane: ChartNote[][] = Array.from({ length: laneCount }, () => []);
  for (const n of notes) {
    expect(n.lane).toBeGreaterThanOrEqual(0);
    expect(n.lane).toBeLessThan(laneCount);
    expect(n.timeMs).toBeGreaterThanOrEqual(0);
    expect(n.endTimeMs).toBeGreaterThanOrEqual(n.timeMs);
    expect(n.timeMs).toBeLessThanOrEqual(durationMs + 5);
    byLane[n.lane].push(n);
  }
  for (const laneNotes of byLane) {
    laneNotes.sort((a, b) => a.timeMs - b.timeMs);
    for (let i = 1; i < laneNotes.length; i++) {
      const prev = laneNotes[i - 1];
      const cur = laneNotes[i];
      if (prev.type === 'hold') {
        expect(cur.timeMs - prev.endTimeMs).toBeGreaterThanOrEqual(minReleaseGapMs - 0.5);
      } else {
        expect(cur.timeMs).toBeGreaterThanOrEqual(prev.timeMs - 0.5);
      }
    }
  }
}

describe('Phase 3: High-Level Technical Pattern Generators', () => {
  it('fuzz-tests 360 charts across anchor_split, ln_shield, and flams (4K & 6K)', () => {
    const patterns = ['anchor_split', 'ln_shield', 'flams'] as const;
    const keyModes: KeyMode[] = ['4K', '6K'];
    const subdivisions: Subdivision[] = [8, 12, 16];
    const anchorHands: AnchorHand[] = ['left', 'right', 'alternating'];

    let totalGenerated = 0;
    for (let i = 0; i < 20; i++) {
      for (const patternType of patterns) {
        for (const keyMode of keyModes) {
          for (const subdivision of subdivisions) {
            const bpm = 100 + ((i * 13) % 130);
            const cfg: DrillConfig = {
              ...DEFAULT_DRILL_CONFIG,
              trainingMode: 'timed',
              keyMode,
              patternType,
              anchorHand: anchorHands[i % anchorHands.length],
              bpm,
              subdivision,
              lengthUnit: 'measures',
              lengthMeasures: 4,
              holdRatio: patternType === 'ln_shield' ? 0.5 : (i % 5) * 0.15,
              mirror: i % 2 === 1,
              seed: `tech-${patternType}-${keyMode}-${subdivision}-${i}`,
              minReleaseGapMs: 80,
            };
            const chart = generateChart(cfg);
            expect(chart.notes.length).toBeGreaterThan(0);
            assertStrictInvariants(chart.notes, chart.laneCount, 80, chart.durationMs);
            totalGenerated++;
          }
        }
      }
    }
    expect(totalGenerated).toBe(360);
  });

  it('produces hold notes in ln_shield and sub-1/16 grace notes in flams', () => {
    const shieldChart = generateChart({
      ...DEFAULT_DRILL_CONFIG,
      keyMode: '4K',
      patternType: 'ln_shield',
      bpm: 130,
      subdivision: 16,
      lengthUnit: 'measures',
      lengthMeasures: 8,
      seed: 'shield-check',
    });
    expect(shieldChart.notes.some((n) => n.type === 'hold')).toBe(true);

    const flamChart = generateChart({
      ...DEFAULT_DRILL_CONFIG,
      keyMode: '4K',
      patternType: 'flams',
      bpm: 120,
      subdivision: 16,
      lengthUnit: 'measures',
      lengthMeasures: 8,
      seed: 'flam-check',
    });
    const minDelta = flamChart.notes.slice(1).reduce((min, cur, idx) => {
      const d = cur.timeMs - flamChart.notes[idx].timeMs;
      return d > 1 ? Math.min(min, d) : min;
    }, Infinity);
    // At 120 BPM (500ms beat), 1/32 is 62.5ms and 1/48 is ~41.7ms (both < 1/16 = 125ms)
    expect(minDelta).toBeLessThan(100);
  });
});
