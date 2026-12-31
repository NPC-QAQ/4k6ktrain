import { describe, expect, it } from 'vitest';
import { parseOsuChart } from '../parsers/osuParser.ts';
import { parseSmChart } from '../parsers/smParser.ts';
import { applyRateAndLoop, computeMeasureDensities } from '../rateAndLoop.ts';
import { applyChartTransforms } from '../chartTransforms.ts';
import { validateChart } from '../patternGenerator.ts';

const OSU_4K_FIXTURE = `osu file format v14

[General]
Mode: 3

[Metadata]
Title: Test 4K Chart
Artist: Studio Tester
Version: Hard

[Difficulty]
CircleSize: 4

[TimingPoints]
0,500,4,2,0,100,1,0

[HitObjects]
64,192,0,1,0,0:0:0:0:
192,192,250,1,0,0:0:0:0:
320,192,500,128,0,1000:0:0:0:0:
448,192,1500,1,0,0:0:0:0:
`;

const OSU_6K_FIXTURE = `osu file format v14
[General]
Mode: 3
[Metadata]
Title: Test 6K
Artist: Tester
Version: 6K Mix
[Difficulty]
CircleSize: 6
[TimingPoints]
0,400,4,2,0,100,1,0
[HitObjects]
42,192,0,1,0,0:0:0:0:
128,192,200,1,0,0:0:0:0:
213,192,400,1,0,0:0:0:0:
298,192,600,1,0,0:0:0:0:
384,192,800,1,0,0:0:0:0:
469,192,1000,128,0,1400:0:0:0:0:
`;

const SM_4K_6K_FIXTURE = `
#TITLE:SM Multi Test;
#ARTIST:StepArtist;
#OFFSET:0.000;
#BPMS:0.000=120.000,4.000=150.000;
#NOTES:
     dance-single:
     :
     Challenge:
     12:
     0,0,0,0,0:
1000
0100
2000
0010
,
3000
0001
0000
1000
;
#NOTES:
     dance-solo:
     :
     Hard:
     10:
     0,0,0,0,0:
100000
010000
002000
000100
,
003000
000010
000001
100001
;
`;

describe('Phase 3: Offline .osu & .sm Chart Parsers + Rate/Loop Engine', () => {
  it('parses 4K and 6K .osu mania charts including taps and LNs', () => {
    const r4 = parseOsuChart(OSU_4K_FIXTURE);
    expect(r4.ok).toBe(true);
    if (!r4.ok) return;
    expect(r4.chart.keyMode).toBe('4K');
    expect(r4.chart.title).toBe('Test 4K Chart');
    expect(r4.chart.bpm).toBe(120);
    expect(r4.chart.notes).toHaveLength(4);
    expect(r4.chart.notes.map((n) => n.lane)).toEqual([0, 1, 2, 3]);
    expect(r4.chart.notes[2].type).toBe('hold');
    expect(r4.chart.notes[2].endTimeMs).toBe(1000);

    const r6 = parseOsuChart(OSU_6K_FIXTURE);
    expect(r6.ok).toBe(true);
    if (!r6.ok) return;
    expect(r6.chart.keyMode).toBe('6K');
    expect(r6.chart.bpm).toBe(150);
    expect(r6.chart.notes).toHaveLength(6);
    expect(r6.chart.notes.map((n) => n.lane)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(r6.chart.notes[5].type).toBe('hold');
  });

  it('parses .sm 4K (dance-single) and 6K (dance-solo) charts with holds and BPM changes', () => {
    const parsed = parseSmChart(SM_4K_6K_FIXTURE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.result.difficulties).toHaveLength(2);

    const d4 = parsed.result.difficulties.find((d) => d.keyMode === '4K')!;
    expect(d4).toBeDefined();
    expect(d4.notes.length).toBe(6);
    const hold4 = d4.notes.find((n) => n.type === 'hold')!;
    expect(hold4).toBeDefined();
    expect(hold4.lane).toBe(0);
    // Measure 0 beat 2 @ 120 BPM = 1000ms -> Measure 1 beat 0 @ 120 BPM = 2000ms
    expect(hold4.timeMs).toBeCloseTo(1000, 1);
    expect(hold4.endTimeMs).toBeCloseTo(2000, 1);

    // Measure 1 beat 1 @ 150 BPM = 2000 + 400 = 2400ms
    const afterBpmChange = d4.notes.find((n) => n.lane === 3 && n.beatIndex === 5)!;
    expect(afterBpmChange.timeMs).toBeCloseTo(2400, 1);

    const d6 = parsed.result.difficulties.find((d) => d.keyMode === '6K')!;
    expect(d6).toBeDefined();
    expect(d6.notes.some((n) => n.lane === 5)).toBe(true);
    expect(d6.notes.some((n) => n.type === 'hold' && n.lane === 2)).toBe(true);
  });

  it('scales note timestamps cleanly with rate modifiers and slices A–B measures', () => {
    const r4 = parseOsuChart(OSU_4K_FIXTURE);
    expect(r4.ok).toBe(true);
    if (!r4.ok) return;

    const half = applyRateAndLoop(r4.chart, { rate: 0.5, startMeasure: 0, endMeasure: 2 });
    expect(half.effectiveBpm).toBe(60);
    expect(half.notes[1].timeMs).toBeCloseTo(500, 2); // 250 / 0.5

    const fast = applyRateAndLoop(r4.chart, { rate: 1.25, startMeasure: 0, endMeasure: 2 });
    expect(fast.effectiveBpm).toBe(150);
    expect(fast.notes[1].timeMs).toBeCloseTo(200, 2); // 250 / 1.25

    const densities = computeMeasureDensities(r4.chart);
    expect(densities.reduce((a, b) => a + b, 0)).toBe(r4.chart.notes.length);
  });

  it('applies all 5 lane shuffles and 3 LN converters with zero overlaps or minReleaseGapMs violations', () => {
    const r4 = parseOsuChart(OSU_4K_FIXTURE);
    expect(r4.ok).toBe(true);
    if (!r4.ok) return;

    const shuffles = ['normal', 'mirror', 'half_mirror', 'random', 's_random'] as const;
    const converters = ['original', 'no_ln', 'full_ln'] as const;

    for (const shuffle of shuffles) {
      for (const lnConverter of converters) {
        const transformed = applyChartTransforms(r4.chart.notes, r4.chart.laneCount, {
          shuffle,
          lnConverter,
          seed: 'xform-seed-1',
          minReleaseGapMs: 80,
        });
        const check = validateChart(
          {
            keyMode: r4.chart.keyMode,
            laneCount: r4.chart.laneCount,
            bpm: r4.chart.bpm,
            subdivision: 16,
            durationMs: r4.chart.durationMs + 500,
            measures: r4.chart.totalMeasures,
            seed: 'xform',
            mirror: false,
            notes: transformed,
            avgNps: 1,
            peakNps: 1,
          },
          80
        );
        expect(check.valid, `${shuffle} + ${lnConverter}: ${check.errors.join('; ')}`).toBe(true);
        if (lnConverter === 'no_ln') {
          expect(transformed.every((n) => n.type === 'tap')).toBe(true);
        }
      }
    }
  });
});
