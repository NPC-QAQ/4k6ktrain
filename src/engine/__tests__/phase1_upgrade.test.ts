import { describe, expect, it } from 'vitest';
import {
  getNoteSnapDivision,
  getSnapColor,
  LANE_COLOR_PRESETS,
  resolveLaneColors,
  SNAP_COLORS,
} from '../snapColor.ts';
import { getPresetWindows, gradeTiming, JudgementEngine, TIMING_WINDOWS } from '../judgement.ts';
import { DEFAULT_CUSTOM_WINDOWS, DEFAULT_VISUAL_SETTINGS, type JudgementPreset } from '../../types/index.ts';

describe('Phase 1 Upgrade: Snap Quantization Coloring & Lane Skins', () => {
  it('maps rhythmic beat fractions accurately to snap divisions and hex colors', () => {
    expect(getNoteSnapDivision(0)).toBe(4);
    expect(getNoteSnapDivision(1.0)).toBe(4);
    expect(getSnapColor(2.0)).toBe(SNAP_COLORS[4]);

    expect(getNoteSnapDivision(0.5)).toBe(8);
    expect(getSnapColor(1.5)).toBe('#38bdf8');

    expect(getNoteSnapDivision(1 / 3)).toBe(12);
    expect(getNoteSnapDivision(2 / 3)).toBe(12);
    expect(getSnapColor(1 / 3)).toBe('#a855f7');

    expect(getNoteSnapDivision(0.25)).toBe(16);
    expect(getNoteSnapDivision(0.75)).toBe(16);
    expect(getSnapColor(0.25)).toBe('#eab308');

    expect(getNoteSnapDivision(1 / 6)).toBe(24);
    expect(getNoteSnapDivision(5 / 6)).toBe(24);
    expect(getSnapColor(1 / 6)).toBe('#ec4899');

    expect(getNoteSnapDivision(0.125)).toBe(32);
    expect(getNoteSnapDivision(0.375)).toBe(32);
    expect(getSnapColor(0.125)).toBe('#f97316');

    // Non-standard polyrhythm fraction -> gray
    expect(getNoteSnapDivision(0.19)).toBe('other');
    expect(getSnapColor(0.19)).toBe('#94a3b8');
  });

  it('resolves lane color presets and custom lane colors for 4K and 6K', () => {
    expect(resolveLaneColors({ ...DEFAULT_VISUAL_SETTINGS, laneColorPreset: 'cyber' }, '4K')).toEqual(
      LANE_COLOR_PRESETS.cyber['4K']
    );
    expect(resolveLaneColors({ ...DEFAULT_VISUAL_SETTINGS, laneColorPreset: 'quaver' }, '6K')).toEqual(
      LANE_COLOR_PRESETS.quaver['6K']
    );

    const custom4K: [string, string, string, string] = ['#ff0000', '#00ff00', '#0000ff', '#ffff00'];
    expect(
      resolveLaneColors(
        {
          ...DEFAULT_VISUAL_SETTINGS,
          laneColorPreset: 'custom',
          customLaneColors: { ...DEFAULT_VISUAL_SETTINGS.customLaneColors, '4K': custom4K },
        },
        '4K'
      )
    ).toEqual(custom4K);
  });
});

describe('Phase 1 Upgrade: Judgement Window Presets', () => {
  it('provides strictly ordered windows for all presets including osu!mania OD7–OD10 and Etterna J4–J7', () => {
    const allPresets: JudgementPreset[] = [
      'standard',
      'strict',
      'osu_od7',
      'osu_od8',
      'osu_od9',
      'osu_od10',
      'etterna_j4',
      'etterna_j5',
      'etterna_j6',
      'etterna_j7',
      'relaxed',
      'custom',
    ];
    for (const preset of allPresets) {
      const w = getPresetWindows(preset, DEFAULT_CUSTOM_WINDOWS);
      expect(w.marvelous, preset).toBeGreaterThan(0);
      expect(w.perfect, preset).toBeGreaterThan(w.marvelous);
      expect(w.great, preset).toBeGreaterThan(w.perfect);
      expect(w.good, preset).toBeGreaterThan(w.great);
      expect(w.bad, preset).toBeGreaterThan(w.good);
    }

    // OD10 should be strictly tighter than OD7
    expect(TIMING_WINDOWS.osu_od10.perfect).toBeLessThan(TIMING_WINDOWS.osu_od7.perfect);
    expect(TIMING_WINDOWS.osu_od10.bad).toBeLessThan(TIMING_WINDOWS.osu_od7.bad);

    // Etterna J7 should be strictly tighter than J4
    expect(TIMING_WINDOWS.etterna_j7.marvelous).toBeLessThan(TIMING_WINDOWS.etterna_j4.marvelous);
    expect(TIMING_WINDOWS.etterna_j7.bad).toBeLessThan(TIMING_WINDOWS.etterna_j4.bad);
  });

  it('grades notes correctly with custom windows in JudgementEngine', () => {
    const custom = { marvelous: 10, perfect: 25, great: 50, good: 80, bad: 110 };
    expect(gradeTiming(9, custom)).toBe('marvelous');
    expect(gradeTiming(15, custom)).toBe('perfect');
    expect(gradeTiming(45, custom)).toBe('great');
    expect(gradeTiming(75, custom)).toBe('good');
    expect(gradeTiming(105, custom)).toBe('bad');
    expect(gradeTiming(115, custom)).toBeNull();

    const engine = new JudgementEngine({ laneCount: 4, preset: 'custom', tailMode: 'lenient' });
    engine.setCustomWindows(custom);
    engine.loadNotes([{ id: 't1', type: 'tap', lane: 0, timeMs: 1000, endTimeMs: 1000, beatIndex: 0 }]);
    expect(engine.handlePress(0, 1015)).toBe('perfect');
  });

  it('supports permissive ghost tapping vs strict anti-mash miss penalty', () => {
    const permissive = new JudgementEngine({ laneCount: 4, preset: 'standard', tailMode: 'lenient' });
    permissive.setGhostTapping(true);
    permissive.loadNotes([{ id: 't1', type: 'tap', lane: 0, timeMs: 1000, endTimeMs: 1000, beatIndex: 0 }]);
    expect(permissive.handlePress(1, 500)).toBeNull();
    expect(permissive.getTotalJudgements()).toBe(0);

    const strictAntiMash = new JudgementEngine({ laneCount: 4, preset: 'standard', tailMode: 'lenient' });
    strictAntiMash.setGhostTapping(false);
    strictAntiMash.setFailConfig({ condition: 'hp_bar' });
    strictAntiMash.loadNotes([{ id: 't1', type: 'tap', lane: 0, timeMs: 1000, endTimeMs: 1000, beatIndex: 0 }]);
    expect(strictAntiMash.handlePress(1, 500)).toBe('miss');
    expect(strictAntiMash.getJudgementCounts().miss).toBe(1);
    expect(strictAntiMash.getHp()).toBeLessThan(100);
  });
});
