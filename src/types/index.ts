export type KeyMode = '4K' | '6K';

export type PatternType =
  | 'stairs'
  | 'chords'
  | 'trills'
  | 'jacks'
  | 'streams'
  | 'ln_hybrids'
  | 'weighted_mix';

export type BasePatternType = Exclude<PatternType, 'weighted_mix'>;

export type Subdivision = 4 | 8 | 12 | 16;

export type BackingSoundStyle = 'drums' | 'woodblock';

export type JudgementPreset = 'standard' | 'strict';

export type TailReleaseMode = 'strict' | 'lenient';

export type JudgementType =
  | 'marvelous'
  | 'perfect'
  | 'great'
  | 'good'
  | 'bad'
  | 'miss';

export type NoteStyle = 'bars' | 'circles' | 'arrows';

export type ScrollDirection = 'downscroll' | 'upscroll';

export type LaneCoverMode = 'hidden' | 'sudden';

export type TrainingMode = 'timed' | 'ramp' | 'endless';

export type DrillLengthUnit = 'seconds' | 'measures';

export interface TapNote {
  id: string;
  type: 'tap';
  lane: number;
  timeMs: number;
  endTimeMs: number; // Same as timeMs for tap notes
  beatIndex: number;
}

export interface HoldNote {
  id: string;
  type: 'hold';
  lane: number;
  timeMs: number;
  endTimeMs: number;
  beatIndex: number;
}

export type ChartNote = TapNote | HoldNote;

export interface Chart {
  keyMode: KeyMode;
  laneCount: 4 | 6;
  bpm: number;
  subdivision: Subdivision;
  durationMs: number;
  measures: number;
  seed: string;
  mirror: boolean;
  notes: ChartNote[];
  avgNps: number;
  peakNps: number;
}

export interface KeybindsConfig {
  '4K': [string, string, string, string];
  '6K': [string, string, string, string, string, string];
}

export interface AudioSettings {
  audioOffsetMs: number; // -200 to +200
  backingEnabled: boolean;
  backingVolume: number; // 0 to 1
  backingStyle: BackingSoundStyle;
  hitsoundEnabled: boolean;
  hitsoundVolume: number; // 0 to 1
}

export interface VisualSettings {
  scrollWindowMs: number; // 300 to 1200
  scrollDirection: ScrollDirection;
  autoResize: boolean; // automatically scales playfield to current viewport
  playfieldScale: number; // 0.5 to 1.6 multiplier when autoResize is enabled
  laneWidthPx: number; // 36 to 180 manual lane width when autoResize is disabled
  noteStyle: NoteStyle;
  receptorPositionPct: number; // 55 to 95 (% from top for downscroll, mirrored for upscroll)
  playingBarHeightPx: number; // 8 to 36 thickness of receptor/playing bar & bar-style notes
  playingBarLineThicknessPx: number; // 1 to 8 thickness of horizontal judgement hit-line
  playingBarOpacity: number; // 0.2 to 1.0 opacity of receptor bar / hit-line
  lanePaddingPx: number; // 0 to 12 horizontal gap between notes and lane borders
  laneCoverMode: LaneCoverMode;
  laneCoverPct: number; // 0 to 60
}

export interface GameplaySettings {
  judgementPreset: JudgementPreset;
  tailReleaseMode: TailReleaseMode;
}

export type PatternWeights = Record<BasePatternType, number>;

export interface DrillConfig {
  trainingMode: TrainingMode;
  keyMode: KeyMode;
  patternType: PatternType;
  patternWeights: PatternWeights;
  bpm: number; // 60 to 260
  subdivision: Subdivision;
  lengthUnit: DrillLengthUnit;
  lengthSeconds: number; // 5 to 300
  lengthMeasures: number; // 2 to 128
  holdRatio: number; // 0 to 0.8
  minHoldBeats: number; // 0.25 to 4
  maxHoldBeats: number; // 0.25 to 4
  chordDensity: number; // 0 to 0.8 (used in streams/jumpstreams)
  mirror: boolean;
  seed: string;
  minReleaseGapMs: number; // default 80
  // Ramp mode settings
  rampStartBpm: number;
  rampMaxBpm: number;
  rampStepBpm: number;
  rampMeasuresPerStep: number;
  rampMinAccuracy: number; // percentage e.g. 95
}

export interface HitRecord {
  noteId: string;
  lane: number;
  part: 'tap' | 'head' | 'tail';
  targetTimeMs: number;
  actualTimeMs: number | null;
  errorMs: number | null; // actualTimeMs - targetTimeMs (negative = early, positive = late)
  judgement: JudgementType;
  isLnDrop?: boolean;
}

export type JudgementCounts = Record<JudgementType, number>;

export interface LaneStats {
  lane: number;
  total: number;
  accuracy: number;
  misses: number;
  lnDrops: number;
  meanOffsetMs: number;
  judgements: JudgementCounts;
}

export type Grade = 'SS' | 'S' | 'A' | 'B' | 'C' | 'D';

export interface DrillResult {
  id: string;
  timestamp: number;
  trainingMode: TrainingMode;
  keyMode: KeyMode;
  patternType: PatternType;
  bpm: number;
  peakBpmReached: number;
  rampStoppedReason?: 'accuracy_dip' | 'max_bpm_reached' | 'manual_stop';
  subdivision: Subdivision;
  holdRatio: number;
  mirror: boolean;
  seed: string;
  durationMs: number;
  avgNps: number;
  peakNps: number;
  accuracy: number;
  grade: Grade;
  maxCombo: number;
  totalJudgements: number;
  judgements: JudgementCounts;
  meanOffsetMs: number;
  unstableRate: number;
  laneStats: LaneStats[];
  hitLog: HitRecord[];
  configSnapshot: DrillConfig;
}

export interface DrillHistoryEntry {
  id: string;
  timestamp: number;
  trainingMode: TrainingMode;
  keyMode: KeyMode;
  patternType: PatternType;
  bpm: number;
  peakBpmReached: number;
  subdivision: Subdivision;
  holdRatio: number;
  mirror: boolean;
  seed: string;
  accuracy: number;
  grade: Grade;
  unstableRate: number;
  meanOffsetMs: number;
  maxCombo: number;
  configSnapshot: DrillConfig;
}

export interface PersistedSettings {
  version: number;
  keybinds: KeybindsConfig;
  audio: AudioSettings;
  visual: VisualSettings;
  gameplay: GameplaySettings;
  drillConfig: DrillConfig;
}

export const DEFAULT_KEYBINDS: KeybindsConfig = {
  '4K': ['KeyD', 'KeyF', 'KeyJ', 'KeyK'],
  '6K': ['KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyL'],
};

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  audioOffsetMs: 0,
  backingEnabled: true,
  backingVolume: 0.6,
  backingStyle: 'drums',
  hitsoundEnabled: true,
  hitsoundVolume: 0.55,
};

export const DEFAULT_VISUAL_SETTINGS: VisualSettings = {
  scrollWindowMs: 550,
  scrollDirection: 'downscroll',
  autoResize: true,
  playfieldScale: 1.0,
  laneWidthPx: 68,
  noteStyle: 'bars',
  receptorPositionPct: 84,
  playingBarHeightPx: 18,
  playingBarLineThicknessPx: 2,
  playingBarOpacity: 0.9,
  lanePaddingPx: 5,
  laneCoverMode: 'hidden',
  laneCoverPct: 0,
};

export const DEFAULT_GAMEPLAY_SETTINGS: GameplaySettings = {
  judgementPreset: 'standard',
  tailReleaseMode: 'lenient',
};

export const DEFAULT_PATTERN_WEIGHTS: PatternWeights = {
  stairs: 20,
  chords: 15,
  trills: 20,
  jacks: 10,
  streams: 25,
  ln_hybrids: 10,
};

export const DEFAULT_DRILL_CONFIG: DrillConfig = {
  trainingMode: 'timed',
  keyMode: '4K',
  patternType: 'streams',
  patternWeights: { ...DEFAULT_PATTERN_WEIGHTS },
  bpm: 130,
  subdivision: 16,
  lengthUnit: 'measures',
  lengthSeconds: 30,
  lengthMeasures: 8,
  holdRatio: 0.15,
  minHoldBeats: 0.5,
  maxHoldBeats: 1.5,
  chordDensity: 0.2,
  mirror: false,
  seed: 'vsrg-001',
  minReleaseGapMs: 80,
  rampStartBpm: 110,
  rampMaxBpm: 200,
  rampStepBpm: 5,
  rampMeasuresPerStep: 4,
  rampMinAccuracy: 95,
};

export function createEmptyJudgementCounts(): JudgementCounts {
  return {
    marvelous: 0,
    perfect: 0,
    great: 0,
    good: 0,
    bad: 0,
    miss: 0,
  };
}

export function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map: Record<string, string> = {
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backslash: '\\',
    BracketLeft: '[',
    BracketRight: ']',
    Minus: '-',
    Equal: '=',
    Space: 'SPC',
    ShiftLeft: 'LSH',
    ShiftRight: 'RSH',
    ControlLeft: 'LCT',
    ControlRight: 'RCT',
    AltLeft: 'LAL',
    AltRight: 'RAL',
    ArrowLeft: '←',
    ArrowRight: '→',
    ArrowUp: '↑',
    ArrowDown: '↓',
  };
  return map[code] ?? code.toUpperCase();
}

export function getPatternLabel(pattern: PatternType): string {
  const labels: Record<PatternType, string> = {
    stairs: 'Stairs',
    chords: 'Chords',
    trills: 'Trills',
    jacks: 'Jacks / Minijacks',
    streams: 'Streams / Jumpstreams',
    ln_hybrids: 'LN Hybrids',
    weighted_mix: 'Weighted Mix',
  };
  return labels[pattern];
}
