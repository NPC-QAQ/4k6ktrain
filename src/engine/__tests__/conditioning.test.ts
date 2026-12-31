import { describe, expect, it } from 'vitest';
import { DEFAULT_DRILL_CONFIG, type ChartNote, type DrillConfig } from '../../types/index.ts';
import { generateBurstLadderChart, generateHiitStaminaChart } from '../patternGenerator.ts';

function assertChartInvariants(notes: readonly ChartNote[], laneCount: 4 | 6, minGapMs: number) {
  const byLane: ChartNote[][] = Array.from({ length: laneCount }, () => []);
  for (const n of notes) {
    expect(n.lane).toBeGreaterThanOrEqual(0);
    expect(n.lane).toBeLessThan(laneCount);
    expect(n.endTimeMs).toBeGreaterThanOrEqual(n.timeMs);
    byLane[n.lane].push(n);
  }
  for (const laneNotes of byLane) {
    laneNotes.sort((a, b) => a.timeMs - b.timeMs);
    for (let i = 1; i < laneNotes.length; i++) {
      const prev = laneNotes[i - 1];
      const cur = laneNotes[i];
      if (prev.type === 'hold') {
        expect(cur.timeMs - prev.endTimeMs).toBeGreaterThanOrEqual(minGapMs - 0.5);
      } else {
        expect(cur.timeMs).toBeGreaterThanOrEqual(prev.timeMs - 0.5);
      }
    }
  }
}

describe('Phase 2: HIIT Stamina & Burst Ladder', () => {
  it('alternates dense burst and sparse recovery segments in hiit_stamina', () => {
    const cfg: DrillConfig = {
      ...DEFAULT_DRILL_CONFIG,
      trainingMode: 'hiit_stamina',
      keyMode: '4K',
      patternType: 'streams',
      bpm: 140,
      subdivision: 16,
      hiitBurstBars: 4,
      hiitRecoveryBars: 2,
      hiitSets: 4,
      holdRatio: 0.1,
      minReleaseGapMs: 80,
      seed: 'hiit-test-1',
    };
    const { chart, segments } = generateHiitStaminaChart(cfg);
    assertChartInvariants(chart.notes, 4, 80);

    // 4 bursts + 3 recoveries between them
    expect(segments.length).toBe(7);
    const bursts = segments.filter((s) => s.phase === 'burst');
    const recovers = segments.filter((s) => s.phase === 'recover');
    expect(bursts.length).toBe(4);
    expect(recovers.length).toBe(3);

    const avgBurstNps =
      bursts.reduce((sum, s) => {
        const c = chart.notes.filter((n) => n.timeMs >= s.startMs && n.timeMs < s.endMs).length;
        return sum + c / ((s.endMs - s.startMs) / 1000);
      }, 0) / bursts.length;
    const avgRecNps =
      recovers.reduce((sum, s) => {
        const c = chart.notes.filter((n) => n.timeMs >= s.startMs && n.timeMs < s.endMs).length;
        return sum + c / ((s.endMs - s.startMs) / 1000);
      }, 0) / recovers.length;
    expect(avgBurstNps).toBeGreaterThan(avgRecNps * 2.5);
  });

  it('steps BPM strictly upward in burst_ladder with zero overlaps', () => {
    const cfg: DrillConfig = {
      ...DEFAULT_DRILL_CONFIG,
      trainingMode: 'burst_ladder',
      keyMode: '6K',
      patternType: 'streams',
      bpm: 120,
      rampMaxBpm: 140,
      burstLadderNotes: 16,
      burstLadderStepBpm: 5,
      minReleaseGapMs: 80,
      seed: 'ladder-test-1',
    };
    const { chart, cycles, peakBpm } = generateBurstLadderChart(cfg);
    assertChartInvariants(chart.notes, 6, 80);
    expect(cycles.map((c) => c.bpm)).toEqual([120, 125, 130, 135, 140]);
    expect(peakBpm).toBe(140);
  });
});
