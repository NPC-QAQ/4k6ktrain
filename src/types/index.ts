export type KeyMode = '4K' | '6K';

export type PatternType =
  | 'stairs'
  | 'chords'
  | 'trills'
  | 'jacks'
  | 'streams'
  | 'jumpstreams'
  | 'handstreams'
  | 'chordjacks'
  | 'minijacks'
  | 'ln_hybrids'
  | 'inverse_ln'
  | 'polyrhythms'
  | 'anchor_split'
  | 'ln_shield'
  | 'flams'
  | 'weighted_mix';

export type BasePatternType = Exclude<PatternType, 'weighted_mix'>;

export type Subdivision = 4 | 8 | 12 | 16;

export type BackingSoundStyle = 'drums' | 'woodblock';

export type HitsoundPack =
  | 'soft_click'
  | 'mechanical'
  | 'clap'
  | 'woodblock'
  | 'synth_tick';

export type JudgementPreset =
  | 'standard'
  | 'strict'
  | 'osu_od7'
  | 'osu_od8'
  | 'osu_od9'
  | 'osu_od10'
  | 'etterna_j4'
  | 'etterna_j5'
  | 'etterna_j6'
  | 'etterna_j7'
  | 'relaxed'
  | 'custom';

export interface TimingWindows {
  marvelous: number;
  perfect: number;
  great: number;
  good: number;
  bad: number;
}

export type TailReleaseMode = 'strict' | 'lenient';

export type JudgementType =
  | 'marvelous'
  | 'perfect'
  | 'great'
  | 'good'
  | 'bad'
  | 'miss';

export type NoteStyle = 'bars' | 'circles' | 'arrows';

export type NoteColorMode = 'lane' | 'snap';

export type LaneColorPreset = 'classic' | 'o2jam' | 'quaver' | 'cyber' | 'custom';

export type ScrollDirection = 'downscroll' | 'upscroll';

export type LaneCoverMode = 'hidden' | 'sudden';

export type TrainingMode =
  | 'timed'
  | 'ramp'
  | 'endless'
  | 'adaptive'
  | 'hiit_stamina'
  | 'burst_ladder';

export type AnchorHand = 'left' | 'right' | 'alternating';

export type DrillLengthUnit = 'seconds' | 'measures';

export type FailCondition = 'none' | 'hp_bar' | 'accuracy_floor' | 'sudden_death';

export type ReadingMod = 'none' | 'fade_in' | 'fade_out';

export type ScrollMode = 'constant' | 'bpm_linked';

export type LaneShuffleMode = 'normal' | 'mirror' | 'half_mirror' | 'random' | 's_random';

export type LnConverterMode = 'original' | 'no_ln' | 'full_ln';

export interface GamepadBindsConfig {
  '4K': [number, number, number, number];
  '6K': [number, number, number, number, number, number];
}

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

export interface CustomLaneColorsConfig {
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
  hitsoundPack: HitsoundPack;
  lnReleaseTickEnabled: boolean;
  lnReleaseTickVolume: number; // 0 to 1
}

export interface VisualSettings {
  scrollWindowMs: number; // 300 to 1200
  scrollDirection: ScrollDirection;
  autoResize: boolean; // automatically scales playfield to current viewport
  playfieldScale: number; // 0.5 to 1.6 multiplier when autoResize is enabled
  laneWidthPx: number; // 36 to 180 manual lane width when autoResize is disabled
  noteStyle: NoteStyle;
  noteColorMode: NoteColorMode;
  laneColorPreset: LaneColorPreset;
  customLaneColors: CustomLaneColorsConfig;
  showKpsOverlay: boolean;
  readingMod: ReadingMod;
  scrollMode: ScrollMode;
  hitPositionGhosts: boolean;
  visualOffsetMs: number; // -100 to +100 (shifts rendered note Y-positions only)
  eyeAnchorEnabled: boolean;
  eyeAnchorPct: number; // 15 to 65 (% from top in downscroll, mirrored in upscroll)
  eyeAnchorOpacity: number; // 0.1 to 0.9
  earlyLateReceptorFlash: boolean;
  zenMode: boolean; // hides combo, accuracy, judgement popups, PB pace, and KPS counters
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
  customWindows: TimingWindows;
  tailReleaseMode: TailReleaseMode;
  ghostTapping: boolean;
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
  chordDensity: number; // 0 to 0.8 (used in streams/jumpstreams/chordjacks)
  handBias: number; // -100 (left heavy) to +100 (right heavy)
  failCondition: FailCondition;
  accuracyFloorPct: number; // 85 to 99
  autoRestartOnFail: boolean;
  laneShuffle: LaneShuffleMode;
  lnConverter: LnConverterMode;
  mirror: boolean;
  seed: string;
  minReleaseGapMs: number; // default 80
  // Adaptive Flow-Zone mode
  adaptiveMinBpm: number;
  adaptiveMaxBpm: number;
  // HIIT Stamina Interval mode
  hiitBurstBars: number; // 4 to 16
  hiitRecoveryBars: number; // 1 to 4
  hiitSets: number; // 4 to 16
  // Burst Ladder mode
  burstLadderNotes: 16 | 32;
  burstLadderStepBpm: number; // 2 to 5
  // Anti-Mindblock auto-shuffle on restart/retry
  antiMindblock: boolean;
  // Anchor Split hand selection
  anchorHand: AnchorHand;
  // Ramp mode settings
  rampStartBpm: number;
  rampMaxBpm: number;
  rampStepBpm: number;
  rampMeasuresPerStep: number;
  rampMinAccuracy: number; // percentage e.g. 95
}

export interface PlaylistStage {
  id: string;
  patternType: PatternType;
  bpm: number;
  durationSeconds: number;
  subdivision: Subdivision;
  holdRatio: number;
}

export interface WarmupPlaylist {
  id: string;
  name: string;
  keyMode: KeyMode;
  builtIn?: boolean;
  stages: PlaylistStage[];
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
  dwellMs?: number; // key-down to key-up duration for tap notes only
}

export type JudgementCounts = Record<JudgementType, number>;

export interface LaneStats {
  lane: number;
  total: number;
  accuracy: number;
  misses: number;
  lnDrops: number;
  meanOffsetMs: number;
  unstableRate: number;
  judgements: JudgementCounts;
}

export interface ChordSyncStats {
  chordCount: number;
  avgSpreadMs: number;
  p95SpreadMs: number;
}

export interface LnSplitStats {
  headCount: number;
  headMeanMs: number;
  headUr: number;
  tailCount: number;
  tailMeanMs: number;
  tailUr: number;
  earlyReleases: number;
  lateReleases: number;
  lnDropRatePct: number;
}

export interface FatigueBucket {
  index: number;
  startMs: number;
  endMs: number;
  label: string;
  count: number;
  meanOffsetMs: number;
  unstableRate: number;
}

export interface FatigueCurveStats {
  buckets: FatigueBucket[];
  firstHalfMeanMs: number;
  secondHalfMeanMs: number;
  driftDeltaMs: number;
  firstHalfUr: number;
  secondHalfUr: number;
}

export interface DwellBucket {
  label: string;
  minMs: number;
  maxMs: number;
  count: number;
}

export interface DwellStats {
  sampleCount: number;
  meanMs: number;
  medianMs: number;
  buckets: DwellBucket[];
}

export interface DifficultyBreakdown {
  overall: number; // 0.00 - 40.00 MSD/SR-style scale
  npsComponent: number;
  jackComponent: number;
  chordComponent: number;
  balanceComponent: number;
  lnComponent: number;
}

export type Grade = 'SS' | 'S' | 'A' | 'B' | 'C' | 'D';

export interface DrillResult {
  id: string;
  timestamp: number;
  trainingMode: TrainingMode;
  keyMode: KeyMode;
  patternType: PatternType;
  chartTitle?: string;
  rate?: number;
  bpm: number;
  peakBpmReached: number;
  rampStoppedReason?: 'accuracy_dip' | 'max_bpm_reached' | 'manual_stop';
  failed?: boolean;
  failReason?: string;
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
  chordSync: ChordSyncStats;
  lnSplit: LnSplitStats;
  fatigueCurve?: FatigueCurveStats;
  dwellStats?: DwellStats;
  difficultyRating?: DifficultyBreakdown;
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
  chartTitle?: string;
  rate?: number;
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
  peakNps?: number;
  chordAvgSpreadMs?: number;
  lnDropRatePct?: number;
  failed?: boolean;
  configSnapshot: DrillConfig;
}

export interface PersistedSettings {
  version: number;
  keybinds: KeybindsConfig;
  gamepadBinds: GamepadBindsConfig;
  audio: AudioSettings;
  visual: VisualSettings;
  gameplay: GameplaySettings;
  drillConfig: DrillConfig;
}

export const DEFAULT_KEYBINDS: KeybindsConfig = {
  '4K': ['KeyD', 'KeyF', 'KeyJ', 'KeyK'],
  '6K': ['KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyL'],
};

export const DEFAULT_GAMEPAD_BINDS: GamepadBindsConfig = {
  '4K': [0, 1, 2, 3],
  '6K': [0, 1, 2, 3, 4, 5],
};

export const DEFAULT_CUSTOM_LANE_COLORS: CustomLaneColorsConfig = {
  '4K': ['#e2e8f0', '#38bdf8', '#38bdf8', '#e2e8f0'],
  '6K': ['#e2e8f0', '#38bdf8', '#fbbf24', '#fbbf24', '#38bdf8', '#e2e8f0'],
};

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  audioOffsetMs: 0,
  backingEnabled: true,
  backingVolume: 0.6,
  backingStyle: 'drums',
  hitsoundEnabled: true,
  hitsoundVolume: 0.55,
  hitsoundPack: 'soft_click',
  lnReleaseTickEnabled: false,
  lnReleaseTickVolume: 0.45,
};

export const DEFAULT_VISUAL_SETTINGS: VisualSettings = {
  scrollWindowMs: 550,
  scrollDirection: 'downscroll',
  autoResize: true,
  playfieldScale: 1.0,
  laneWidthPx: 68,
  noteStyle: 'bars',
  noteColorMode: 'lane',
  laneColorPreset: 'classic',
  customLaneColors: {
    '4K': [...DEFAULT_CUSTOM_LANE_COLORS['4K']] as [string, string, string, string],
    '6K': [...DEFAULT_CUSTOM_LANE_COLORS['6K']] as [string, string, string, string, string, string],
  },
  showKpsOverlay: true,
  readingMod: 'none',
  scrollMode: 'constant',
  hitPositionGhosts: false,
  visualOffsetMs: 0,
  eyeAnchorEnabled: false,
  eyeAnchorPct: 38,
  eyeAnchorOpacity: 0.4,
  earlyLateReceptorFlash: false,
  zenMode: false,
  receptorPositionPct: 84,
  playingBarHeightPx: 18,
  playingBarLineThicknessPx: 2,
  playingBarOpacity: 0.9,
  lanePaddingPx: 5,
  laneCoverMode: 'hidden',
  laneCoverPct: 0,
};

export const DEFAULT_CUSTOM_WINDOWS: TimingWindows = {
  marvelous: 20,
  perfect: 42,
  great: 80,
  good: 120,
  bad: 160,
};

export const DEFAULT_GAMEPLAY_SETTINGS: GameplaySettings = {
  judgementPreset: 'standard',
  customWindows: { ...DEFAULT_CUSTOM_WINDOWS },
  tailReleaseMode: 'lenient',
  ghostTapping: true,
};

export const DEFAULT_PATTERN_WEIGHTS: PatternWeights = {
  stairs: 12,
  chords: 8,
  trills: 9,
  jacks: 5,
  streams: 14,
  jumpstreams: 9,
  handstreams: 4,
  chordjacks: 5,
  minijacks: 4,
  ln_hybrids: 4,
  inverse_ln: 4,
  polyrhythms: 5,
  anchor_split: 6,
  ln_shield: 6,
  flams: 5,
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
  handBias: 0,
  failCondition: 'none',
  accuracyFloorPct: 95,
  autoRestartOnFail: false,
  laneShuffle: 'normal',
  lnConverter: 'original',
  mirror: false,
  seed: 'vsrg-001',
  minReleaseGapMs: 80,
  adaptiveMinBpm: 90,
  adaptiveMaxBpm: 220,
  hiitBurstBars: 8,
  hiitRecoveryBars: 2,
  hiitSets: 6,
  burstLadderNotes: 16,
  burstLadderStepBpm: 3,
  antiMindblock: false,
  anchorHand: 'alternating',
  rampStartBpm: 110,
  rampMaxBpm: 200,
  rampStepBpm: 5,
  rampMeasuresPerStep: 4,
  rampMinAccuracy: 95,
};

export const BUILT_IN_PLAYLISTS: WarmupPlaylist[] = [
  {
    id: 'builtin-4k-warmup',
    name: '10-Min 4K Warmup',
    keyMode: '4K',
    builtIn: true,
    stages: [
      { id: 'w1', patternType: 'stairs', bpm: 110, durationSeconds: 120, subdivision: 8, holdRatio: 0 },
      { id: 'w2', patternType: 'trills', bpm: 125, durationSeconds: 120, subdivision: 16, holdRatio: 0 },
      { id: 'w3', patternType: 'streams', bpm: 135, durationSeconds: 120, subdivision: 16, holdRatio: 0.1 },
      { id: 'w4', patternType: 'jumpstreams', bpm: 130, durationSeconds: 120, subdivision: 16, holdRatio: 0 },
      { id: 'w5', patternType: 'ln_hybrids', bpm: 120, durationSeconds: 120, subdivision: 8, holdRatio: 0.4 },
    ],
  },
  {
    id: 'builtin-6k-endurance',
    name: '6K Endurance',
    keyMode: '6K',
    builtIn: true,
    stages: [
      { id: 'e1', patternType: 'stairs', bpm: 115, durationSeconds: 90, subdivision: 8, holdRatio: 0 },
      { id: 'e2', patternType: 'streams', bpm: 130, durationSeconds: 120, subdivision: 16, holdRatio: 0 },
      { id: 'e3', patternType: 'jumpstreams', bpm: 125, durationSeconds: 120, subdivision: 16, holdRatio: 0.05 },
      { id: 'e4', patternType: 'inverse_ln', bpm: 115, durationSeconds: 90, subdivision: 8, holdRatio: 0.6 },
    ],
  },
];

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
    jacks: 'Jacks / Anchors',
    streams: 'Streams',
    jumpstreams: 'Jumpstreams',
    handstreams: 'Handstreams',
    chordjacks: 'Chordjacks',
    minijacks: 'Minijacks',
    ln_hybrids: 'LN Hybrids',
    inverse_ln: 'Inverse LN',
    polyrhythms: 'Polyrhythms',
    anchor_split: 'Anchor Split',
    ln_shield: 'LN Shield',
    flams: 'Flams / Staggers',
    weighted_mix: 'Weighted Mix',
  };
  return labels[pattern];
}
