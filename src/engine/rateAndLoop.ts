import type { ChartNote } from '../types/index.ts';
import type { ImportedChart } from './parsers/types.ts';

export interface RateAndLoopOptions {
  rate: number; // 0.50 to 1.50
  startMeasure: number; // 0-indexed inclusive
  endMeasure: number; // 0-indexed exclusive (<= totalMeasures)
  mirror?: boolean;
}

export interface SlicedChartResult {
  notes: ChartNote[];
  durationMs: number;
  effectiveBpm: number;
  startBeat: number;
  endBeat: number;
}

/**
 * Scales note timestamps/durations by 1/rate and slices strictly to [startMeasure, endMeasure).
 */
export function applyRateAndLoop(
  chart: ImportedChart,
  options: RateAndLoopOptions
): SlicedChartResult {
  const rate = Math.max(0.5, Math.min(1.5, options.rate));
  const startMeasure = Math.max(0, Math.min(chart.totalMeasures - 1, Math.floor(options.startMeasure)));
  const endMeasure = Math.max(
    startMeasure + 1,
    Math.min(chart.totalMeasures, Math.ceil(options.endMeasure))
  );
  const startBeat = startMeasure * 4;
  const endBeat = endMeasure * 4;

  const inRange = chart.notes.filter(
    (n) => n.beatIndex >= startBeat - 1e-4 && n.beatIndex < endBeat - 1e-4
  );

  if (inRange.length === 0) {
    return {
      notes: [],
      durationMs: ((endBeat - startBeat) * (60000 / chart.bpm)) / rate,
      effectiveBpm: Math.round(chart.bpm * rate * 10) / 10,
      startBeat,
      endBeat,
    };
  }

  const anchorMs = inRange[0].timeMs;
  const notes: ChartNote[] = inRange.map((n) => {
    const lane = options.mirror ? chart.laneCount - 1 - n.lane : n.lane;
    const scaledStart = (n.timeMs - anchorMs) / rate;
    const scaledEnd = (n.endTimeMs - anchorMs) / rate;
    return {
      ...n,
      lane,
      timeMs: scaledStart,
      endTimeMs: n.type === 'hold' ? scaledEnd : scaledStart,
      beatIndex: n.beatIndex - startBeat,
    };
  });

  const durationMs = Math.max(...notes.map((n) => n.endTimeMs), 1000);
  return {
    notes,
    durationMs,
    effectiveBpm: Math.round(chart.bpm * rate * 10) / 10,
    startBeat,
    endBeat,
  };
}

/**
 * Computes note count per measure for the mini-density timeline SVG.
 */
export function computeMeasureDensities(chart: ImportedChart): number[] {
  const counts = new Array<number>(Math.max(1, chart.totalMeasures)).fill(0);
  for (const n of chart.notes) {
    const m = Math.max(0, Math.min(counts.length - 1, Math.floor(n.beatIndex / 4)));
    counts[m] += 1;
  }
  return counts;
}
