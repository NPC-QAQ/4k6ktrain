import type { ChartNote, KeyMode } from '../../types/index.ts';

export interface TimingPoint {
  timeMs: number;
  bpm: number;
  beatLengthMs: number;
}

export interface ImportedChart {
  id: string;
  sourceFormat: 'osu' | 'sm';
  title: string;
  artist: string;
  difficulty: string;
  keyMode: KeyMode;
  laneCount: 4 | 6;
  bpm: number; // Primary/initial BPM
  timingPoints: TimingPoint[];
  durationMs: number;
  totalMeasures: number;
  notes: ChartNote[];
}

export interface ParsedSmResult {
  title: string;
  artist: string;
  difficulties: ImportedChart[];
}
