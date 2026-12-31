import { describe, expect, it } from 'vitest';
import { JudgementEngine, TIMING_WINDOWS } from '../judgement.ts';
import type { ChartNote } from '../../types/index.ts';

describe('Phase 3: Judgement Engine (Tap & Hold Notes)', () => {
  it('judges tap notes accurately across windows and ignores ghost taps', () => {
    const engine = new JudgementEngine({ laneCount: 4, preset: 'standard', tailMode: 'lenient' });
    const notes: ChartNote[] = [
      { id: 't1', type: 'tap', lane: 0, timeMs: 1000, endTimeMs: 1000, beatIndex: 0 },
      { id: 't2', type: 'tap', lane: 1, timeMs: 1500, endTimeMs: 1500, beatIndex: 1 },
      { id: 't3', type: 'tap', lane: 2, timeMs: 2000, endTimeMs: 2000, beatIndex: 2 },
      { id: 't4', type: 'tap', lane: 3, timeMs: 2500, endTimeMs: 2500, beatIndex: 3 },
    ];
    engine.loadNotes(notes);

    // Ghost tap far outside window
    expect(engine.handlePress(0, 500)).toBeNull();
    expect(engine.getTotalJudgements()).toBe(0);

    // Early marvelous (-10ms)
    expect(engine.handlePress(0, 990)).toBe('marvelous');
    expect(engine.getCombo()).toBe(1);

    // Late perfect (+35ms)
    expect(engine.handlePress(1, 1535)).toBe('perfect');
    expect(engine.getCombo()).toBe(2);

    // Great (-70ms)
    expect(engine.handlePress(2, 1930)).toBe('great');
    expect(engine.getCombo()).toBe(3);

    // Missed note past bad window (+180ms)
    engine.update(2500 + TIMING_WINDOWS.standard.bad + 1);
    expect(engine.getCombo()).toBe(0);
    expect(engine.getMaxCombo()).toBe(3);
    expect(engine.getJudgementCounts().miss).toBe(1);

    const log = engine.getHitLog();
    expect(log[0].errorMs).toBe(-10);
    expect(log[1].errorMs).toBe(35);
    expect(log[2].errorMs).toBe(-70);
    expect(log[3].errorMs).toBeNull();
  });

  it('uses stricter Etterna J4-like windows when preset is strict', () => {
    const engine = new JudgementEngine({ laneCount: 4, preset: 'strict', tailMode: 'strict' });
    engine.loadNotes([
      { id: 't1', type: 'tap', lane: 0, timeMs: 1000, endTimeMs: 1000, beatIndex: 0 },
    ]);
    // 20ms is marvelous in standard (±22), but perfect in strict (±16)
    expect(engine.handlePress(0, 1020)).toBe('perfect');
  });

  it('handles Hold Notes in Lenient mode (auto-complete & early drop)', () => {
    const engine = new JudgementEngine({ laneCount: 4, preset: 'standard', tailMode: 'lenient' });
    engine.loadNotes([
      { id: 'h1', type: 'hold', lane: 0, timeMs: 1000, endTimeMs: 2000, beatIndex: 0 },
      { id: 'h2', type: 'hold', lane: 1, timeMs: 2500, endTimeMs: 3500, beatIndex: 2 },
    ]);

    // Hold h1 head on time and hold through tail -> auto-completes with marvelous
    expect(engine.handlePress(0, 1000)).toBe('marvelous');
    expect(engine.getCombo()).toBe(1);
    engine.update(2005);
    expect(engine.getCombo()).toBe(2);
    expect(engine.getJudgementCounts().marvelous).toBe(2);

    // Hold h2 head on time, then drop early at 2900ms -> combo breaks & miss recorded
    expect(engine.handlePress(1, 2500)).toBe('marvelous');
    expect(engine.getCombo()).toBe(3);
    expect(engine.handleRelease(1, 2900)).toBe('miss');
    expect(engine.getCombo()).toBe(0);
    expect(engine.getJudgementCounts().miss).toBe(1);
    expect(engine.getHitLog().some((h) => h.isLnDrop)).toBe(true);
  });

  it('handles Hold Notes in Strict mode (1.5x tail window & late hold drop)', () => {
    const engine = new JudgementEngine({ laneCount: 4, preset: 'standard', tailMode: 'strict' });
    engine.loadNotes([
      { id: 'h1', type: 'hold', lane: 0, timeMs: 1000, endTimeMs: 2000, beatIndex: 0 },
      { id: 'h2', type: 'hold', lane: 1, timeMs: 2500, endTimeMs: 3500, beatIndex: 2 },
    ]);

    // h1: on-time head + release within 1.5x marvelous (+30ms <= 33ms)
    expect(engine.handlePress(0, 1000)).toBe('marvelous');
    expect(engine.handleRelease(0, 2030)).toBe('marvelous');
    expect(engine.getCombo()).toBe(2);

    // h2: on-time head, held past 1.5x bad window (+270ms) -> dropped
    expect(engine.handlePress(1, 2500)).toBe('marvelous');
    engine.update(3500 + TIMING_WINDOWS.standard.bad * 1.5 + 10);
    expect(engine.getCombo()).toBe(0);
    expect(engine.getJudgementCounts().miss).toBe(1);
    expect(engine.getRuntimeNotes()[1].state).toBe('dropped');
  });

  it('marks missed hold head as both head and tail miss', () => {
    const engine = new JudgementEngine({ laneCount: 4, preset: 'standard', tailMode: 'lenient' });
    engine.loadNotes([
      { id: 'h1', type: 'hold', lane: 0, timeMs: 1000, endTimeMs: 2000, beatIndex: 0 },
    ]);
    engine.update(1000 + TIMING_WINDOWS.standard.bad + 5);
    expect(engine.getRuntimeNotes()[0].state).toBe('missed');
    expect(engine.getJudgementCounts().miss).toBe(2);
    expect(engine.getCombo()).toBe(0);
  });
});
