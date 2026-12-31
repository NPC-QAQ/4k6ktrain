import {
  DEFAULT_CUSTOM_WINDOWS,
  createEmptyJudgementCounts,
  type ChartNote,
  type FailCondition,
  type HitRecord,
  type JudgementCounts,
  type JudgementPreset,
  type JudgementType,
  type TailReleaseMode,
  type TimingWindows,
} from '../types/index.ts';

export type { TimingWindows };

export const TIMING_WINDOWS: Record<Exclude<JudgementPreset, 'custom'>, TimingWindows> = {
  standard: { marvelous: 22, perfect: 45, great: 90, good: 135, bad: 180 },
  strict: { marvelous: 16, perfect: 40, great: 73, good: 103, bad: 127 },
  osu_od7: { marvelous: 16, perfect: 43, great: 76, good: 106, bad: 130 },
  osu_od8: { marvelous: 16, perfect: 40, great: 73, good: 103, bad: 127 },
  osu_od9: { marvelous: 16, perfect: 37, great: 70, good: 100, bad: 124 },
  osu_od10: { marvelous: 16, perfect: 34, great: 67, good: 97, bad: 121 },
  etterna_j4: { marvelous: 22.5, perfect: 45, great: 90, good: 135, bad: 180 },
  etterna_j5: { marvelous: 18.9, perfect: 37.8, great: 75.6, good: 113.4, bad: 151.2 },
  etterna_j6: { marvelous: 14.8, perfect: 29.7, great: 59.4, good: 89.1, bad: 118.8 },
  etterna_j7: { marvelous: 11.2, perfect: 22.5, great: 45, good: 67.5, bad: 90 },
  relaxed: { marvelous: 32, perfect: 65, great: 115, good: 165, bad: 210 },
};

export const JUDGEMENT_PRESET_META: Array<{
  id: JudgementPreset;
  label: string;
  group: 'core' | 'osu' | 'etterna';
}> = [
  { id: 'standard', label: 'Standard', group: 'core' },
  { id: 'strict', label: 'Strict', group: 'core' },
  { id: 'relaxed', label: 'Relaxed', group: 'core' },
  { id: 'custom', label: 'Custom', group: 'core' },
  { id: 'osu_od7', label: 'osu! OD7', group: 'osu' },
  { id: 'osu_od8', label: 'osu! OD8', group: 'osu' },
  { id: 'osu_od9', label: 'osu! OD9', group: 'osu' },
  { id: 'osu_od10', label: 'osu! OD10', group: 'osu' },
  { id: 'etterna_j4', label: 'Etterna J4', group: 'etterna' },
  { id: 'etterna_j5', label: 'Etterna J5', group: 'etterna' },
  { id: 'etterna_j6', label: 'Etterna J6', group: 'etterna' },
  { id: 'etterna_j7', label: 'Etterna J7', group: 'etterna' },
];

export function getPresetWindows(
  preset: JudgementPreset,
  customWindows?: TimingWindows
): TimingWindows {
  if (preset === 'custom') {
    return customWindows ?? DEFAULT_CUSTOM_WINDOWS;
  }
  return TIMING_WINDOWS[preset] ?? TIMING_WINDOWS.standard;
}

export const JUDGEMENT_WEIGHTS: Record<JudgementType, number> = {
  marvelous: 1.0,
  perfect: 0.98,
  great: 0.65,
  good: 0.25,
  bad: 0.0,
  miss: 0.0,
};

export const JUDGEMENT_COLORS: Record<JudgementType, string> = {
  marvelous: '#e0f2fe',
  perfect: '#fbbf24',
  great: '#34d399',
  good: '#38bdf8',
  bad: '#f472b6',
  miss: '#f43f5e',
};

export const JUDGEMENT_LABELS: Record<JudgementType, string> = {
  marvelous: 'MARVELOUS',
  perfect: 'PERFECT',
  great: 'GREAT',
  good: 'GOOD',
  bad: 'BAD',
  miss: 'MISS',
};

export type RuntimeNoteState =
  | 'pending'
  | 'hit'
  | 'holding'
  | 'completed'
  | 'dropped'
  | 'missed';

export interface RuntimeNote {
  note: ChartNote;
  state: RuntimeNoteState;
  headJudgement?: JudgementType;
  headErrorMs?: number;
  tailJudgement?: JudgementType;
  tailErrorMs?: number;
}

export interface JudgementPopup {
  judgement: JudgementType;
  errorMs: number | null;
  timestampMs: number;
  perfTimeMs: number;
  isLnDrop?: boolean;
}

export interface ErrorBarTick {
  errorMs: number;
  judgement: JudgementType;
  perfTimeMs: number;
}

export interface HitGhost {
  lane: number;
  noteTimeMs: number;
  hitTimeMs: number;
  beatIndex: number;
  perfTimeMs: number;
}

export function gradeTiming(absErrorMs: number, windows: TimingWindows): JudgementType | null {
  if (absErrorMs <= windows.marvelous) return 'marvelous';
  if (absErrorMs <= windows.perfect) return 'perfect';
  if (absErrorMs <= windows.great) return 'great';
  if (absErrorMs <= windows.good) return 'good';
  if (absErrorMs <= windows.bad) return 'bad';
  return null;
}

export function scaleWindows(windows: TimingWindows, factor: number): TimingWindows {
  return {
    marvelous: windows.marvelous * factor,
    perfect: windows.perfect * factor,
    great: windows.great * factor,
    good: windows.good * factor,
    bad: windows.bad * factor,
  };
}

export class JudgementEngine {
  private preset: JudgementPreset;
  private customWindows: TimingWindows = { ...DEFAULT_CUSTOM_WINDOWS };
  private tailMode: TailReleaseMode;
  private laneCount: 4 | 6;
  private notes: RuntimeNote[] = [];

  private failCondition: FailCondition = 'none';
  private accuracyFloorPct = 95;
  private ghostTapping = true;
  private hp = 100;
  private failed = false;
  private failReason: string | undefined;

  private counts: JudgementCounts = createEmptyJudgementCounts();
  private hitLog: HitRecord[] = [];
  private recentErrors: ErrorBarTick[] = [];
  private recentHitTimes: number[] = [];
  private hitGhosts: HitGhost[] = [];
  private laneFlashes: Array<{ kind: 'early' | 'late'; perfTimeMs: number } | null> = [];
  private pendingTapDwell = new Map<number, { record: HitRecord; pressTimeMs: number }>();

  private combo = 0;
  private maxCombo = 0;
  private lastPopup: JudgementPopup | null = null;
  private lastComboChangePerfMs = 0;

  private readonly nowPerfMs: () => number;

  constructor(options: {
    laneCount: 4 | 6;
    preset?: JudgementPreset;
    customWindows?: TimingWindows;
    tailMode?: TailReleaseMode;
    nowPerfMs?: () => number;
  }) {
    this.laneCount = options.laneCount;
    this.preset = options.preset ?? 'standard';
    if (options.customWindows) this.customWindows = { ...options.customWindows };
    this.tailMode = options.tailMode ?? 'lenient';
    this.nowPerfMs =
      options.nowPerfMs ??
      (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  }

  public getPreset(): JudgementPreset {
    return this.preset;
  }

  public setPreset(preset: JudgementPreset): void {
    this.preset = preset;
  }

  public setCustomWindows(windows: TimingWindows): void {
    this.customWindows = { ...windows };
  }

  public setFailConfig(config: { condition: FailCondition; accuracyFloorPct?: number }): void {
    this.failCondition = config.condition;
    if (typeof config.accuracyFloorPct === 'number') {
      this.accuracyFloorPct = Math.max(85, Math.min(99, config.accuracyFloorPct));
    }
  }

  public getFailCondition(): FailCondition {
    return this.failCondition;
  }

  public getAccuracyFloorPct(): number {
    return this.accuracyFloorPct;
  }

  public getHp(): number {
    return this.hp;
  }

  public isFailed(): boolean {
    return this.failed;
  }

  public getFailReason(): string | undefined {
    return this.failReason;
  }

  public setGhostTapping(enabled: boolean): void {
    this.ghostTapping = enabled;
  }

  public getGhostTapping(): boolean {
    return this.ghostTapping;
  }

  public getHitGhosts(nowPerfMs?: number): readonly HitGhost[] {
    const now = nowPerfMs ?? this.nowPerfMs();
    while (this.hitGhosts.length > 0 && now - this.hitGhosts[0].perfTimeMs > 220) {
      this.hitGhosts.shift();
    }
    return this.hitGhosts;
  }

  public getLaneFlashes(
    nowPerfMs?: number
  ): ReadonlyArray<{ kind: 'early' | 'late'; alpha: number } | null> {
    const now = nowPerfMs ?? this.nowPerfMs();
    const out: Array<{ kind: 'early' | 'late'; alpha: number } | null> = [];
    for (let i = 0; i < this.laneCount; i++) {
      const f = this.laneFlashes[i];
      if (!f) {
        out.push(null);
        continue;
      }
      const age = now - f.perfTimeMs;
      if (age < 0 || age > 180) {
        this.laneFlashes[i] = null;
        out.push(null);
      } else {
        out.push({ kind: f.kind, alpha: Math.max(0, 1 - age / 180) });
      }
    }
    return out;
  }

  public getTailMode(): TailReleaseMode {
    return this.tailMode;
  }

  public setTailMode(mode: TailReleaseMode): void {
    this.tailMode = mode;
  }

  public getLaneCount(): 4 | 6 {
    return this.laneCount;
  }

  public setLaneCount(laneCount: 4 | 6): void {
    if (this.laneCount !== laneCount) {
      this.laneCount = laneCount;
      this.reset();
    }
  }

  public getWindows(): TimingWindows {
    return getPresetWindows(this.preset, this.customWindows);
  }

  public reset(): void {
    this.notes = [];
    this.counts = createEmptyJudgementCounts();
    this.hitLog = [];
    this.recentErrors = [];
    this.recentHitTimes = [];
    this.hitGhosts = [];
    this.laneFlashes = [];
    this.pendingTapDwell.clear();
    this.combo = 0;
    this.maxCombo = 0;
    this.hp = 100;
    this.failed = false;
    this.failReason = undefined;
    this.lastPopup = null;
    this.lastComboChangePerfMs = 0;
  }

  public loadNotes(chartNotes: readonly ChartNote[]): void {
    this.reset();
    this.notes = chartNotes.map((note) => ({ note, state: 'pending' }));
  }

  public appendNotes(chartNotes: readonly ChartNote[]): void {
    for (const note of chartNotes) {
      this.notes.push({ note, state: 'pending' });
    }
  }

  /**
   * Prunes old resolved notes far behind the current song time (for Endless mode memory stability).
   */
  public pruneOldNotes(beforeSongTimeMs: number): void {
    const keepFrom = this.notes.findIndex((rn) => {
      if (rn.state === 'pending' || rn.state === 'holding') return true;
      return rn.note.endTimeMs >= beforeSongTimeMs;
    });
    if (keepFrom > 0) {
      this.notes.splice(0, keepFrom);
    }
  }

  public getRuntimeNotes(): readonly RuntimeNote[] {
    return this.notes;
  }

  private recordJudgement(record: HitRecord): void {
    this.hitLog.push(record);
    this.counts[record.judgement] += 1;
    const perfNow = this.nowPerfMs();

    if (record.judgement === 'miss' || record.judgement === 'bad') {
      this.combo = 0;
    } else {
      this.combo += 1;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.lastComboChangePerfMs = perfNow;
    }

    if (record.actualTimeMs !== null) {
      this.recentHitTimes.push(record.actualTimeMs);
    }

    if (record.errorMs !== null) {
      this.recentErrors.push({
        errorMs: record.errorMs,
        judgement: record.judgement,
        perfTimeMs: perfNow,
      });
      if (this.recentErrors.length > 48) {
        this.recentErrors.splice(0, this.recentErrors.length - 48);
      }
      if (record.part === 'tap' || record.part === 'head') {
        if (Math.abs(record.errorMs) >= 1) {
          this.laneFlashes[record.lane] = {
            kind: record.errorMs < 0 ? 'early' : 'late',
            perfTimeMs: perfNow,
          };
        }
      }
    }

    this.lastPopup = {
      judgement: record.judgement,
      errorMs: record.errorMs,
      timestampMs: record.actualTimeMs ?? record.targetTimeMs,
      perfTimeMs: perfNow,
      isLnDrop: record.isLnDrop,
    };

    // Update fail condition state (HP Bar / Accuracy Floor / Sudden Death)
    if (!this.failed && this.failCondition !== 'none') {
      if (this.failCondition === 'sudden_death') {
        if (record.judgement === 'miss') {
          this.failed = true;
          this.failReason = record.isLnDrop ? 'Sudden Death (LN Drop)' : 'Sudden Death (Miss)';
          this.hp = 0;
        }
      } else if (this.failCondition === 'hp_bar') {
        const deltas: Record<JudgementType, number> = {
          marvelous: 2.5,
          perfect: 1.5,
          great: 0.4,
          good: -2.0,
          bad: -6.0,
          miss: -12.0,
        };
        this.hp = Math.max(0, Math.min(100, this.hp + deltas[record.judgement]));
        if (this.hp <= 0) {
          this.failed = true;
          this.failReason = 'HP Depleted';
        }
      } else if (this.failCondition === 'accuracy_floor') {
        const total = this.getTotalJudgements();
        if (total >= 20) {
          const acc = this.getAccuracy();
          if (acc < this.accuracyFloorPct) {
            this.failed = true;
            this.failReason = `Accuracy below ${this.accuracyFloorPct}% (${acc.toFixed(2)}%)`;
          }
        }
      }
    }
  }

  /**
   * Handles a key press on the given lane at songTimeMs.
   * Returns the judgement emitted, or null if it was a ghost press outside windows.
   */
  public handlePress(lane: number, songTimeMs: number): JudgementType | null {
    const windows = this.getWindows();
    let bestCandidate: RuntimeNote | null = null;
    let bestAbsErr = Infinity;

    for (const rn of this.notes) {
      if (rn.state !== 'pending') continue;
      if (rn.note.lane !== lane) continue;
      const err = songTimeMs - rn.note.timeMs;
      const absErr = Math.abs(err);
      if (absErr <= windows.bad && absErr < bestAbsErr) {
        bestAbsErr = absErr;
        bestCandidate = rn;
      }
      // Since notes are sorted by timeMs, break once way in the future
      if (rn.note.timeMs - songTimeMs > windows.bad) break;
    }

    if (!bestCandidate) {
      if (!this.ghostTapping) {
        this.recordJudgement({
          noteId: `ghost-${lane}-${Math.round(songTimeMs)}`,
          lane,
          part: 'tap',
          targetTimeMs: songTimeMs,
          actualTimeMs: songTimeMs,
          errorMs: null,
          judgement: 'miss',
        });
        return 'miss';
      }
      return null;
    }

    const errorMs = songTimeMs - bestCandidate.note.timeMs;
    const judgement = gradeTiming(Math.abs(errorMs), windows) ?? 'bad';
    this.hitGhosts.push({
      lane,
      noteTimeMs: bestCandidate.note.timeMs,
      hitTimeMs: songTimeMs,
      beatIndex: bestCandidate.note.beatIndex,
      perfTimeMs: this.nowPerfMs(),
    });

    if (bestCandidate.note.type === 'tap') {
      bestCandidate.state = 'hit';
      bestCandidate.headJudgement = judgement;
      bestCandidate.headErrorMs = errorMs;
      const tapRecord: HitRecord = {
        noteId: bestCandidate.note.id,
        lane,
        part: 'tap',
        targetTimeMs: bestCandidate.note.timeMs,
        actualTimeMs: songTimeMs,
        errorMs,
        judgement,
      };
      this.recordJudgement(tapRecord);
      // Track keystroke dwell time for tap notes only (excluding hold LNs)
      this.pendingTapDwell.set(lane, { record: tapRecord, pressTimeMs: songTimeMs });
    } else {
      bestCandidate.state = 'holding';
      bestCandidate.headJudgement = judgement;
      bestCandidate.headErrorMs = errorMs;
      this.recordJudgement({
        noteId: bestCandidate.note.id,
        lane,
        part: 'head',
        targetTimeMs: bestCandidate.note.timeMs,
        actualTimeMs: songTimeMs,
        errorMs,
        judgement,
      });
    }

    return judgement;
  }

  /**
   * Handles a key release on the given lane at songTimeMs.
   */
  public handleRelease(lane: number, songTimeMs: number): JudgementType | null {
    // Record tap dwell duration (ignoring hold notes)
    const pendingTap = this.pendingTapDwell.get(lane);
    if (pendingTap) {
      const dwell = songTimeMs - pendingTap.pressTimeMs;
      if (dwell >= 0 && dwell <= 1500) {
        pendingTap.record.dwellMs = dwell;
      }
      this.pendingTapDwell.delete(lane);
    }

    const windows = this.getWindows();
    const holding = this.notes.find(
      (rn) => rn.state === 'holding' && rn.note.lane === lane
    );
    if (!holding) return null;

    const errorMs = songTimeMs - holding.note.endTimeMs;

    if (this.tailMode === 'strict') {
      const tailWindows = scaleWindows(windows, 1.5);
      const absErr = Math.abs(errorMs);
      if (absErr <= tailWindows.bad) {
        const judgement = gradeTiming(absErr, tailWindows) ?? 'bad';
        holding.state = 'completed';
        holding.tailJudgement = judgement;
        holding.tailErrorMs = errorMs;
        this.recordJudgement({
          noteId: holding.note.id,
          lane,
          part: 'tail',
          targetTimeMs: holding.note.endTimeMs,
          actualTimeMs: songTimeMs,
          errorMs,
          judgement,
        });
        return judgement;
      }

      // Released too early (or too late) beyond 1.5x bad window
      holding.state = 'dropped';
      holding.tailJudgement = 'miss';
      holding.tailErrorMs = errorMs;
      this.recordJudgement({
        noteId: holding.note.id,
        lane,
        part: 'tail',
        targetTimeMs: holding.note.endTimeMs,
        actualTimeMs: songTimeMs,
        errorMs,
        judgement: 'miss',
        isLnDrop: true,
      });
      return 'miss';
    } else {
      // Lenient mode: releasing near or after the tail grants full credit; early drop breaks combo
      if (songTimeMs >= holding.note.endTimeMs - windows.great) {
        holding.state = 'completed';
        holding.tailJudgement = 'marvelous';
        holding.tailErrorMs = errorMs;
        this.recordJudgement({
          noteId: holding.note.id,
          lane,
          part: 'tail',
          targetTimeMs: holding.note.endTimeMs,
          actualTimeMs: songTimeMs,
          errorMs: Math.min(0, errorMs),
          judgement: 'marvelous',
        });
        return 'marvelous';
      }

      holding.state = 'dropped';
      holding.tailJudgement = 'miss';
      holding.tailErrorMs = errorMs;
      this.recordJudgement({
        noteId: holding.note.id,
        lane,
        part: 'tail',
        targetTimeMs: holding.note.endTimeMs,
        actualTimeMs: songTimeMs,
        errorMs,
        judgement: 'miss',
        isLnDrop: true,
      });
      return 'miss';
    }
  }

  /**
   * Advances time to process missed notes, lenient hold completions, and strict late-hold drops.
   */
  public update(songTimeMs: number): void {
    const windows = this.getWindows();
    const strictTailBad = windows.bad * 1.5;

    for (const rn of this.notes) {
      if (rn.state === 'pending') {
        if (songTimeMs - rn.note.timeMs > windows.bad) {
          rn.state = 'missed';
          rn.headJudgement = 'miss';
          this.recordJudgement({
            noteId: rn.note.id,
            lane: rn.note.lane,
            part: rn.note.type === 'tap' ? 'tap' : 'head',
            targetTimeMs: rn.note.timeMs,
            actualTimeMs: null,
            errorMs: null,
            judgement: 'miss',
          });
          if (rn.note.type === 'hold') {
            rn.tailJudgement = 'miss';
            this.recordJudgement({
              noteId: rn.note.id,
              lane: rn.note.lane,
              part: 'tail',
              targetTimeMs: rn.note.endTimeMs,
              actualTimeMs: null,
              errorMs: null,
              judgement: 'miss',
              isLnDrop: true,
            });
          }
        }
      } else if (rn.state === 'holding') {
        if (this.tailMode === 'lenient') {
          if (songTimeMs >= rn.note.endTimeMs) {
            rn.state = 'completed';
            rn.tailJudgement = 'marvelous';
            rn.tailErrorMs = 0;
            this.recordJudgement({
              noteId: rn.note.id,
              lane: rn.note.lane,
              part: 'tail',
              targetTimeMs: rn.note.endTimeMs,
              actualTimeMs: rn.note.endTimeMs,
              errorMs: 0,
              judgement: 'marvelous',
            });
          }
        } else {
          // Strict mode: holding past 1.5x bad window penalizes/drops the tail
          if (songTimeMs - rn.note.endTimeMs > strictTailBad) {
            rn.state = 'dropped';
            rn.tailJudgement = 'miss';
            rn.tailErrorMs = songTimeMs - rn.note.endTimeMs;
            this.recordJudgement({
              noteId: rn.note.id,
              lane: rn.note.lane,
              part: 'tail',
              targetTimeMs: rn.note.endTimeMs,
              actualTimeMs: null,
              errorMs: rn.tailErrorMs,
              judgement: 'miss',
              isLnDrop: true,
            });
          }
        }
      }
    }
  }

  public getTotalJudgements(): number {
    return (
      this.counts.marvelous +
      this.counts.perfect +
      this.counts.great +
      this.counts.good +
      this.counts.bad +
      this.counts.miss
    );
  }

  public getAccuracy(): number {
    const total = this.getTotalJudgements();
    if (total === 0) return 100;
    const weighted =
      this.counts.marvelous * JUDGEMENT_WEIGHTS.marvelous +
      this.counts.perfect * JUDGEMENT_WEIGHTS.perfect +
      this.counts.great * JUDGEMENT_WEIGHTS.great +
      this.counts.good * JUDGEMENT_WEIGHTS.good +
      this.counts.bad * JUDGEMENT_WEIGHTS.bad +
      this.counts.miss * JUDGEMENT_WEIGHTS.miss;
    return (weighted / total) * 100;
  }

  public getRollingAccuracy(windowSize = 32): number {
    if (this.hitLog.length === 0) return 100;
    const slice = this.hitLog.slice(Math.max(0, this.hitLog.length - windowSize));
    let weighted = 0;
    for (const h of slice) {
      weighted += JUDGEMENT_WEIGHTS[h.judgement];
    }
    return (weighted / slice.length) * 100;
  }

  public getCombo(): number {
    return this.combo;
  }

  public getMaxCombo(): number {
    return this.maxCombo;
  }

  public getLastComboChangePerfMs(): number {
    return this.lastComboChangePerfMs;
  }

  public getJudgementCounts(): JudgementCounts {
    return { ...this.counts };
  }

  public getLastPopup(): JudgementPopup | null {
    return this.lastPopup;
  }

  public getRecentErrors(): readonly ErrorBarTick[] {
    return this.recentErrors;
  }

  public getHitLog(): readonly HitRecord[] {
    return this.hitLog;
  }

  public getLiveNps(songTimeMs: number): number {
    // Count valid hits in the last 1000ms
    const cutoff = songTimeMs - 1000;
    let firstValid = 0;
    while (firstValid < this.recentHitTimes.length && this.recentHitTimes[firstValid] < cutoff) {
      firstValid++;
    }
    if (firstValid > 100) {
      this.recentHitTimes.splice(0, firstValid);
      firstValid = 0;
    }
    return this.recentHitTimes.length - firstValid;
  }

  public isComplete(): boolean {
    if (this.notes.length === 0) return false;
    return this.notes.every((rn) => rn.state !== 'pending' && rn.state !== 'holding');
  }
}
