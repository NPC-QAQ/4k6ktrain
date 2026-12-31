import type { KeyMode, LaneColorPreset, VisualSettings } from '../types/index.ts';

export type SnapDivision = 4 | 8 | 12 | 16 | 24 | 32 | 'other';

export const SNAP_COLORS: Record<SnapDivision, string> = {
  4: '#ef4444', // 1/4 Red
  8: '#38bdf8', // 1/8 Blue
  12: '#a855f7', // 1/12 Purple
  16: '#eab308', // 1/16 Yellow
  24: '#ec4899', // 1/24 Pink
  32: '#f97316', // 1/32 Orange
  other: '#94a3b8', // Gray
};

export const SNAP_LEGEND: Array<{ division: SnapDivision; label: string; color: string }> = [
  { division: 4, label: '1/4', color: SNAP_COLORS[4] },
  { division: 8, label: '1/8', color: SNAP_COLORS[8] },
  { division: 12, label: '1/12', color: SNAP_COLORS[12] },
  { division: 16, label: '1/16', color: SNAP_COLORS[16] },
  { division: 24, label: '1/24', color: SNAP_COLORS[24] },
  { division: 32, label: '1/32', color: SNAP_COLORS[32] },
  { division: 'other', label: 'Other', color: SNAP_COLORS.other },
];

export const LANE_COLOR_PRESETS: Record<
  Exclude<LaneColorPreset, 'custom'>,
  {
    label: string;
    '4K': [string, string, string, string];
    '6K': [string, string, string, string, string, string];
  }
> = {
  classic: {
    label: 'Classic',
    '4K': ['#e2e8f0', '#38bdf8', '#38bdf8', '#e2e8f0'],
    '6K': ['#e2e8f0', '#38bdf8', '#fbbf24', '#fbbf24', '#38bdf8', '#e2e8f0'],
  },
  o2jam: {
    label: 'O2Jam',
    '4K': ['#e2e8f0', '#3b82f6', '#3b82f6', '#e2e8f0'],
    '6K': ['#e2e8f0', '#3b82f6', '#eab308', '#eab308', '#3b82f6', '#e2e8f0'],
  },
  quaver: {
    label: 'Quaver',
    '4K': ['#f8fafc', '#22d3ee', '#22d3ee', '#f8fafc'],
    '6K': ['#f8fafc', '#22d3ee', '#a855f7', '#a855f7', '#22d3ee', '#f8fafc'],
  },
  cyber: {
    label: 'Cyber',
    '4K': ['#f472b6', '#22d3ee', '#22d3ee', '#f472b6'],
    '6K': ['#f472b6', '#22d3ee', '#a3e635', '#a3e635', '#22d3ee', '#f472b6'],
  },
};

export function resolveLaneColors(visual: VisualSettings, keyMode: KeyMode): readonly string[] {
  if (visual.laneColorPreset === 'custom') {
    return visual.customLaneColors[keyMode];
  }
  const preset = LANE_COLOR_PRESETS[visual.laneColorPreset] ?? LANE_COLOR_PRESETS.classic;
  return preset[keyMode];
}

/**
 * Classifies a beat index (e.g. 0.0, 0.5, 0.25, 0.3333...) into its rhythmic snap division.
 * Note: "1/4" = whole beat (quarter note in 4/4), "1/8" = half beat, "1/12" = triplet,
 * "1/16" = quarter beat, "1/24" = sextuplet, "1/32" = eighth beat.
 */
export function getNoteSnapDivision(beatIndex: number, tolerance = 0.015): SnapDivision {
  if (!Number.isFinite(beatIndex)) return 'other';
  let frac = beatIndex - Math.floor(beatIndex);
  if (frac < 0) frac += 1;
  if (frac > 1 - tolerance || frac < tolerance) return 4;

  const isMultiple = (subStepsPerBeat: number): boolean => {
    const nearest = Math.round(frac * subStepsPerBeat) / subStepsPerBeat;
    return Math.abs(frac - nearest) <= tolerance;
  };

  if (isMultiple(2)) return 8;
  if (isMultiple(3)) return 12;
  if (isMultiple(4)) return 16;
  if (isMultiple(6)) return 24;
  if (isMultiple(8)) return 32;
  return 'other';
}

export function getSnapColor(beatIndex: number, tolerance = 0.015): string {
  return SNAP_COLORS[getNoteSnapDivision(beatIndex, tolerance)];
}

export function getSnapColorFromTimeMs(timeMs: number, bpm: number, tolerance = 0.015): string {
  const safeBpm = Math.max(1, bpm);
  const beatIndex = timeMs / (60000 / safeBpm);
  return getSnapColor(beatIndex, tolerance);
}
