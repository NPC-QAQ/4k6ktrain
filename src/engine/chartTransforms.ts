import type { ChartNote, LaneShuffleMode, LnConverterMode } from '../types/index.ts';
import { createPRNG } from './prng.ts';

export interface ChartTransformOptions {
  shuffle: LaneShuffleMode;
  lnConverter: LnConverterMode;
  seed: string;
  minReleaseGapMs: number;
}

/**
 * Applies non-destructive lane shuffles and LN conversions while strictly preserving
 * zero lane overlaps and minReleaseGapMs invariants.
 */
export function applyChartTransforms(
  inputNotes: readonly ChartNote[],
  laneCount: 4 | 6,
  options: ChartTransformOptions
): ChartNote[] {
  const { shuffle, lnConverter, seed, minReleaseGapMs } = options;
  const rng = createPRNG(`${seed}-xform-${shuffle}`);

  let notes: ChartNote[] = inputNotes.map((n) => ({ ...n }));
  notes.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);

  // 1. Lane Shuffle
  if (shuffle === 'mirror') {
    notes = notes.map((n) => ({ ...n, lane: laneCount - 1 - n.lane }));
  } else if (shuffle === 'half_mirror') {
    const half = laneCount / 2;
    notes = notes.map((n) => {
      if (n.lane < half) return { ...n, lane: half - 1 - n.lane };
      return { ...n, lane: half + (laneCount - 1 - n.lane) };
    });
  } else if (shuffle === 'random') {
    const perm = rng.shuffle(Array.from({ length: laneCount }, (_, i) => i));
    notes = notes.map((n) => ({ ...n, lane: perm[n.lane] ?? n.lane }));
  } else if (shuffle === 's_random') {
    // Per-step anti-jack random lane assignment respecting active holds & minReleaseGapMs
    const blockedUntil = new Array<number>(laneCount).fill(-Infinity);
    const lastNoteTime = new Array<number>(laneCount).fill(-Infinity);
    const lastLanes = new Set<number>();
    let stepTime = -Infinity;
    let currentStepUsed = new Set<number>();

    const out: ChartNote[] = [];
    for (const n of notes) {
      if (Math.abs(n.timeMs - stepTime) > 1e-4) {
        lastLanes.clear();
        for (const u of currentStepUsed) lastLanes.add(u);
        currentStepUsed = new Set<number>();
        stepTime = n.timeMs;
      }

      const eligible: number[] = [];
      for (let l = 0; l < laneCount; l++) {
        if (currentStepUsed.has(l)) continue;
        if (n.timeMs < blockedUntil[l] - 1e-4) continue;
        if (n.timeMs <= lastNoteTime[l] + 1e-4) continue;
        eligible.push(l);
      }

      const antiJack = eligible.filter((l) => !lastLanes.has(l));
      const pool = antiJack.length > 0 ? antiJack : eligible;
      if (pool.length === 0) continue; // skip if physically impossible

      const chosen = rng.pick(pool);
      currentStepUsed.add(chosen);
      if (n.type === 'hold' && n.endTimeMs > n.timeMs) {
        blockedUntil[chosen] = n.endTimeMs + minReleaseGapMs;
        lastNoteTime[chosen] = n.endTimeMs;
      } else {
        lastNoteTime[chosen] = n.timeMs;
      }
      out.push({ ...n, lane: chosen });
    }
    notes = out;
  }

  // 2. LN Converters
  if (lnConverter === 'no_ln') {
    notes = notes.map((n) => ({
      ...n,
      type: 'tap' as const,
      endTimeMs: n.timeMs,
    }));
  } else if (lnConverter === 'full_ln') {
    const byLane: ChartNote[][] = Array.from({ length: laneCount }, () => []);
    for (const n of notes) {
      if (n.lane >= 0 && n.lane < laneCount) byLane[n.lane].push(n);
    }

    const converted: ChartNote[] = [];
    for (let lane = 0; lane < laneCount; lane++) {
      const laneNotes = byLane[lane].sort((a, b) => a.timeMs - b.timeMs);
      for (let i = 0; i < laneNotes.length; i++) {
        const cur = laneNotes[i];
        const next = laneNotes[i + 1];
        const maxEnd = next ? next.timeMs - minReleaseGapMs : cur.endTimeMs > cur.timeMs ? cur.endTimeMs : cur.timeMs + 320;
        if (maxEnd - cur.timeMs >= 80) {
          converted.push({
            ...cur,
            type: 'hold',
            endTimeMs: maxEnd,
          });
        } else {
          converted.push({
            ...cur,
            type: 'tap',
            endTimeMs: cur.timeMs,
          });
        }
      }
    }
    notes = converted;
  }

  notes.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
  return notes;
}
