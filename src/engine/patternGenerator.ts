import type {
  BasePatternType,
  Chart,
  ChartNote,
  DrillConfig,
  HoldNote,
  KeyMode,
  PatternWeights,
  Subdivision,
  TapNote,
} from '../types/index.ts';
import { createPRNG, type PRNG } from './prng.ts';

const EPS = 1e-6;
const BASE_PATTERNS: readonly BasePatternType[] = [
  'stairs',
  'chords',
  'trills',
  'jacks',
  'streams',
  'ln_hybrids',
];

function getStepsPerBeat(subdivision: Subdivision): number {
  return subdivision / 4; // 1/4 -> 1, 1/8 -> 2, 1/12 -> 3, 1/16 -> 4
}

function getHands(laneCount: 4 | 6): { left: number[]; right: number[] } {
  if (laneCount === 4) {
    return { left: [0, 1], right: [2, 3] };
  }
  return { left: [0, 1, 2], right: [3, 4, 5] };
}

function pickWeightedPattern(rng: PRNG, weights: PatternWeights): BasePatternType {
  let total = 0;
  for (const p of BASE_PATTERNS) {
    total += Math.max(0, weights[p] ?? 0);
  }
  if (total <= 0) {
    return rng.pick(BASE_PATTERNS);
  }
  let r = rng.next() * total;
  for (const p of BASE_PATTERNS) {
    r -= Math.max(0, weights[p] ?? 0);
    if (r <= 0) return p;
  }
  return BASE_PATTERNS[BASE_PATTERNS.length - 1];
}

export function calculateNpsMetrics(
  notes: readonly ChartNote[],
  durationMs: number
): { avgNps: number; peakNps: number } {
  if (notes.length === 0 || durationMs <= 0) {
    return { avgNps: 0, peakNps: 0 };
  }
  const avgNps = notes.length / (durationMs / 1000);

  // Sliding 1000ms window for peak NPS
  const sortedTimes = notes.map((n) => n.timeMs).sort((a, b) => a - b);
  let left = 0;
  let peak = 0;
  for (let right = 0; right < sortedTimes.length; right++) {
    while (sortedTimes[right] - sortedTimes[left] > 1000 + EPS) {
      left++;
    }
    const count = right - left + 1;
    if (count > peak) peak = count;
  }

  return {
    avgNps: Math.round(avgNps * 100) / 100,
    peakNps: peak,
  };
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateChart(chart: Chart, minReleaseGapMs: number): ValidationResult {
  const errors: string[] = [];
  const laneCount = chart.laneCount;

  // Group notes by lane sorted by timeMs
  const byLane: ChartNote[][] = Array.from({ length: laneCount }, () => []);
  for (let i = 0; i < chart.notes.length; i++) {
    const n = chart.notes[i];
    if (n.lane < 0 || n.lane >= laneCount || !Number.isInteger(n.lane)) {
      errors.push(`Note ${n.id} has out-of-bounds lane ${n.lane} for ${chart.keyMode}.`);
      continue;
    }
    if (!Number.isFinite(n.timeMs) || n.timeMs < -EPS) {
      errors.push(`Note ${n.id} has invalid timeMs=${n.timeMs}.`);
    }
    if (n.type === 'hold' && (!Number.isFinite(n.endTimeMs) || n.endTimeMs <= n.timeMs)) {
      errors.push(`HoldNote ${n.id} has invalid endTimeMs=${n.endTimeMs} <= timeMs=${n.timeMs}.`);
    }
    byLane[n.lane].push(n);
  }

  // Check sorted global order
  for (let i = 1; i < chart.notes.length; i++) {
    if (chart.notes[i].timeMs + EPS < chart.notes[i - 1].timeMs) {
      errors.push(
        `Notes are not sorted by timeMs at index ${i}: ${chart.notes[i - 1].timeMs} > ${chart.notes[i].timeMs}.`
      );
      break;
    }
  }

  // Per-lane overlap and minReleaseGapMs checks
  for (let lane = 0; lane < laneCount; lane++) {
    const laneNotes = byLane[lane].sort((a, b) => a.timeMs - b.timeMs);
    for (let i = 1; i < laneNotes.length; i++) {
      const prev = laneNotes[i - 1];
      const curr = laneNotes[i];
      if (prev.type === 'hold') {
        if (curr.timeMs < prev.endTimeMs - EPS) {
          errors.push(
            `Lane ${lane} overlap: ${curr.id} (${curr.timeMs.toFixed(2)}ms) starts during hold ${prev.id} (end ${prev.endTimeMs.toFixed(2)}ms).`
          );
        } else {
          const gap = curr.timeMs - prev.endTimeMs;
          if (gap < minReleaseGapMs - 1e-3) {
            errors.push(
              `Lane ${lane} minReleaseGapMs violation: gap=${gap.toFixed(2)}ms < ${minReleaseGapMs}ms between ${prev.id} and ${curr.id}.`
            );
          }
        }
      } else {
        if (Math.abs(curr.timeMs - prev.timeMs) < EPS) {
          errors.push(`Lane ${lane} duplicate tap at ${curr.timeMs.toFixed(2)}ms (${prev.id}, ${curr.id}).`);
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Stateful procedural pattern generator supporting both full-chart generation
 * and chunked streaming (for Endless & Progressive Ramp modes).
 */
export class PatternStreamGenerator {
  private readonly config: DrillConfig;
  private readonly laneCount: 4 | 6;
  private readonly rng: PRNG;
  private readonly hands: { left: number[]; right: number[] };

  private noteSeq = 0;
  private laneBlockedUntilMs: number[];
  private lastNoteTimeMs: number[];
  private lastLaneUsed = -1;

  // Phrase state for pattern continuity
  private activePattern: BasePatternType = 'streams';
  private phraseStepsLeft = 0;
  private stairCursor = 0;
  private stairDir = 1;
  private stairVariant: 'asc' | 'desc' | 'zigzag' | 'split' = 'asc';
  private trillLanes: [number, number] = [0, 1];
  private trillPhase = 0;
  private jackLane = 0;
  private jackRepeatsLeft = 0;
  private jackChordMode = false;

  constructor(config: DrillConfig) {
    this.config = config;
    this.laneCount = config.keyMode === '4K' ? 4 : 6;
    this.rng = createPRNG(config.seed);
    this.hands = getHands(this.laneCount);
    this.laneBlockedUntilMs = new Array<number>(this.laneCount).fill(-Infinity);
    this.lastNoteTimeMs = new Array<number>(this.laneCount).fill(-Infinity);
    this.pickNewPhrase(this.config.patternType);
  }

  private isLaneEligible(lane: number, timeMs: number): boolean {
    if (lane < 0 || lane >= this.laneCount) return false;
    if (timeMs < this.laneBlockedUntilMs[lane] - EPS) return false;
    if (timeMs <= this.lastNoteTimeMs[lane] + EPS) return false;
    return true;
  }

  private getEligibleLanes(timeMs: number, exclude?: Set<number>): number[] {
    const out: number[] = [];
    for (let l = 0; l < this.laneCount; l++) {
      if (exclude?.has(l)) continue;
      if (this.isLaneEligible(l, timeMs)) out.push(l);
    }
    return out;
  }

  private rerouteLane(preferred: number, timeMs: number, exclude: Set<number>): number | null {
    if (!exclude.has(preferred) && this.isLaneEligible(preferred, timeMs)) {
      return preferred;
    }
    const sameHand = this.hands.left.includes(preferred) ? this.hands.left : this.hands.right;
    const otherHand = sameHand === this.hands.left ? this.hands.right : this.hands.left;

    const sameCandidates = sameHand.filter((l) => !exclude.has(l) && this.isLaneEligible(l, timeMs));
    if (sameCandidates.length > 0) return this.rng.pick(sameCandidates);

    const otherCandidates = otherHand.filter((l) => !exclude.has(l) && this.isLaneEligible(l, timeMs));
    if (otherCandidates.length > 0) return this.rng.pick(otherCandidates);

    return null;
  }

  private pickNewPhrase(requested: DrillConfig['patternType']): void {
    const stepsPerMeasure = getStepsPerBeat(this.config.subdivision) * 4;
    this.activePattern =
      requested === 'weighted_mix'
        ? pickWeightedPattern(this.rng, this.config.patternWeights)
        : requested;
    this.phraseStepsLeft = this.rng.int(1, 2) * stepsPerMeasure;

    if (this.activePattern === 'stairs') {
      const variants: Array<'asc' | 'desc' | 'zigzag' | 'split'> =
        this.laneCount === 6
          ? ['asc', 'desc', 'zigzag', 'split']
          : ['asc', 'desc', 'zigzag'];
      this.stairVariant = this.rng.pick(variants);
      this.stairCursor = this.stairVariant === 'desc' ? this.laneCount - 1 : 0;
      this.stairDir = this.stairVariant === 'desc' ? -1 : 1;
    } else if (this.activePattern === 'trills') {
      const style = this.rng.int(0, 2);
      if (style === 0) {
        // Single-hand trill
        const hand = this.rng.chance(0.5) ? this.hands.left : this.hands.right;
        const a = this.rng.pick(hand);
        const others = hand.filter((l) => l !== a);
        const b = this.rng.pick(others);
        this.trillLanes = [a, b];
      } else if (style === 1) {
        // Two-hand alternating trill
        this.trillLanes = [this.rng.pick(this.hands.left), this.rng.pick(this.hands.right)];
      } else {
        // Split / outer-inner trill
        const pairIdx = this.rng.int(0, Math.floor(this.laneCount / 2) - 1);
        this.trillLanes = [pairIdx, this.laneCount - 1 - pairIdx];
      }
      this.trillPhase = 0;
    } else if (this.activePattern === 'jacks') {
      this.jackLane = this.rng.int(0, this.laneCount - 1);
      this.jackRepeatsLeft = this.rng.int(2, 4);
      this.jackChordMode = this.rng.chance(0.35);
    }
  }

  private emitNote(
    lane: number,
    timeMs: number,
    beatIndex: number,
    endTimeMs: number | null,
    mirror: boolean
  ): ChartNote {
    const id = `n-${++this.noteSeq}`;
    const outputLane = mirror ? this.laneCount - 1 - lane : lane;

    if (endTimeMs !== null && endTimeMs > timeMs + EPS) {
      this.laneBlockedUntilMs[lane] = endTimeMs + this.config.minReleaseGapMs;
      this.lastNoteTimeMs[lane] = endTimeMs;
      this.lastLaneUsed = lane;
      const hold: HoldNote = {
        id,
        type: 'hold',
        lane: outputLane,
        timeMs,
        endTimeMs,
        beatIndex,
      };
      return hold;
    }

    this.lastNoteTimeMs[lane] = timeMs;
    this.lastLaneUsed = lane;
    const tap: TapNote = {
      id,
      type: 'tap',
      lane: outputLane,
      timeMs,
      endTimeMs: timeMs,
      beatIndex,
    };
    return tap;
  }

  private computeHoldEndTimeMs(
    startTimeMs: number,
    bpm: number,
    stepMs: number,
    maxEndTimeMs: number
  ): number | null {
    const beatMs = 60000 / bpm;
    const minB = Math.max(0.25, Math.min(this.config.minHoldBeats, this.config.maxHoldBeats));
    const maxB = Math.max(minB, this.config.maxHoldBeats);
    const chosenBeats = minB + this.rng.next() * (maxB - minB);
    const rawLen = chosenBeats * beatMs;
    // Snap hold length to subdivision steps, minimum 1 step and >= 80ms
    const minLen = Math.max(stepMs, 80);
    const snappedLen = Math.max(minLen, Math.round(rawLen / stepMs) * stepMs);
    const endTimeMs = startTimeMs + snappedLen;

    if (endTimeMs >= maxEndTimeMs - EPS) {
      const clampedEnd = maxEndTimeMs - 1;
      if (clampedEnd - startTimeMs >= minLen) {
        return clampedEnd;
      }
      return null;
    }
    return endTimeMs;
  }

  /**
   * Generates a chunk of notes spanning [startTimeMs, startTimeMs + measures * 4 * (60000/bpm)).
   */
  public generateBlock(params: {
    startTimeMs: number;
    measures: number;
    bpm: number;
    beatOffset?: number;
    clampEndToBlock?: boolean;
  }): ChartNote[] {
    const { startTimeMs, measures, bpm, beatOffset = 0, clampEndToBlock = false } = params;
    const beatMs = 60000 / bpm;
    const stepsPerBeat = getStepsPerBeat(this.config.subdivision);
    const stepMs = beatMs / stepsPerBeat;
    const totalSteps = Math.max(1, Math.round(measures * 4 * stepsPerBeat));
    const blockEndMs = startTimeMs + totalSteps * stepMs;
    const maxHoldEndMs = clampEndToBlock ? blockEndMs : blockEndMs + beatMs * 2;
    const mirror = this.config.mirror;

    const notes: ChartNote[] = [];

    for (let step = 0; step < totalSteps; step++) {
      const timeMs = startTimeMs + step * stepMs;
      const beatIndex = beatOffset + step / stepsPerBeat;

      if (this.phraseStepsLeft <= 0) {
        this.pickNewPhrase(this.config.patternType);
      }
      this.phraseStepsLeft--;

      const usedThisStep = new Set<number>();

      // LN Hybrids: sustain 1-2 holds on anchor lanes while other lanes tap
      if (this.activePattern === 'ln_hybrids') {
        const activeHolds = this.laneBlockedUntilMs.filter((until) => until > timeMs + EPS).length;
        const desiredHolds = this.laneCount === 6 ? 2 : 1;
        const holdProb = Math.max(this.config.holdRatio, 0.35);

        if (activeHolds < desiredHolds && this.rng.chance(holdProb)) {
          const candidates = this.getEligibleLanes(timeMs, usedThisStep);
          if (candidates.length > 0) {
            const lane = this.rng.pick(candidates);
            const endTimeMs = this.computeHoldEndTimeMs(timeMs, bpm, stepMs, maxHoldEndMs);
            if (endTimeMs !== null) {
              notes.push(this.emitNote(lane, timeMs, beatIndex, endTimeMs, mirror));
              usedThisStep.add(lane);
            }
          }
        }

        // Fill 1 free lane with tap (mini-stairs / trills across remaining lanes)
        const freeLanes = this.getEligibleLanes(timeMs, usedThisStep);
        if (freeLanes.length > 0 && (step % 2 === 0 || this.rng.chance(0.75))) {
          const preferred = freeLanes.find((l) => l !== this.lastLaneUsed) ?? freeLanes[0];
          notes.push(this.emitNote(preferred, timeMs, beatIndex, null, mirror));
          usedThisStep.add(preferred);
        }
        continue;
      }

      // Compute desired lanes for the active pattern
      let targetLanes: number[] = [];

      if (this.activePattern === 'stairs') {
        if (this.stairVariant === 'split' && this.laneCount === 6) {
          const splitOrder = [0, 3, 1, 4, 2, 5];
          targetLanes = [splitOrder[this.stairCursor % splitOrder.length]];
          this.stairCursor++;
        } else if (this.stairVariant === 'zigzag') {
          targetLanes = [this.stairCursor];
          this.stairCursor += this.stairDir;
          if (this.stairCursor >= this.laneCount - 1) {
            this.stairCursor = this.laneCount - 1;
            this.stairDir = -1;
          } else if (this.stairCursor <= 0) {
            this.stairCursor = 0;
            this.stairDir = 1;
          }
        } else if (this.stairVariant === 'desc') {
          targetLanes = [((this.stairCursor % this.laneCount) + this.laneCount) % this.laneCount];
          this.stairCursor--;
        } else {
          targetLanes = [this.stairCursor % this.laneCount];
          this.stairCursor++;
        }
      } else if (this.activePattern === 'chords') {
        // Place chords primarily on stronger subdivisions (every 2 steps for 1/16, every step for 1/4 or 1/8)
        const chordStride = this.config.subdivision >= 12 ? 2 : 1;
        if (step % chordStride !== 0) {
          continue;
        }
        const maxChordSize = this.laneCount === 6 ? 4 : 4;
        const sizeRoll = this.rng.next();
        let chordSize = 2; // Jump
        if (sizeRoll > 0.85) chordSize = Math.min(4, maxChordSize); // Quad
        else if (sizeRoll > 0.52) chordSize = 3; // Hand

        if (this.laneCount === 6 && chordSize >= 2) {
          // Balanced chords across left & right hands
          const leftPick = this.rng.shuffle([...this.hands.left]);
          const rightPick = this.rng.shuffle([...this.hands.right]);
          const leftCount = Math.ceil(chordSize / 2);
          const rightCount = Math.floor(chordSize / 2);
          targetLanes = [...leftPick.slice(0, leftCount), ...rightPick.slice(0, rightCount)];
        } else {
          const pool = this.rng.shuffle(Array.from({ length: this.laneCount }, (_, i) => i));
          targetLanes = pool.slice(0, chordSize);
        }
      } else if (this.activePattern === 'trills') {
        const lane = this.trillLanes[this.trillPhase % 2];
        targetLanes = [lane];
        this.trillPhase++;
      } else if (this.activePattern === 'jacks') {
        if (this.jackRepeatsLeft <= 0) {
          const candidates = Array.from({ length: this.laneCount }, (_, i) => i).filter(
            (l) => l !== this.jackLane
          );
          this.jackLane = this.rng.pick(candidates);
          this.jackRepeatsLeft = this.rng.int(2, 4);
          this.jackChordMode = this.rng.chance(0.35);
        }
        targetLanes = [this.jackLane];
        if (this.jackChordMode && this.rng.chance(0.75)) {
          const otherPool = Array.from({ length: this.laneCount }, (_, i) => i).filter(
            (l) => l !== this.jackLane
          );
          targetLanes.push(this.rng.pick(otherPool));
        }
        this.jackRepeatsLeft--;
      } else {
        // streams / jumpstreams
        const candidates = Array.from({ length: this.laneCount }, (_, i) => i).filter(
          (l) => l !== this.lastLaneUsed
        );
        const primary = this.rng.pick(candidates);
        targetLanes = [primary];

        if (this.config.chordDensity > 0 && this.rng.chance(this.config.chordDensity)) {
          const extraPool = candidates.filter((l) => l !== primary);
          if (extraPool.length > 0) {
            targetLanes.push(this.rng.pick(extraPool));
            if (
              this.laneCount === 6 &&
              this.config.chordDensity > 0.45 &&
              this.rng.chance(0.3)
            ) {
              const thirdPool = extraPool.filter((l) => !targetLanes.includes(l));
              if (thirdPool.length > 0) targetLanes.push(this.rng.pick(thirdPool));
            }
          }
        }
      }

      // Deduplicate & reroute any blocked lanes cleanly
      for (const preferred of targetLanes) {
        const lane = this.rerouteLane(preferred, timeMs, usedThisStep);
        if (lane === null) continue;
        usedThisStep.add(lane);

        const wantsHold = this.config.holdRatio > 0 && this.rng.chance(this.config.holdRatio);
        const endTimeMs = wantsHold
          ? this.computeHoldEndTimeMs(timeMs, bpm, stepMs, maxHoldEndMs)
          : null;

        notes.push(this.emitNote(lane, timeMs, beatIndex, endTimeMs, mirror));
      }
    }

    notes.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
    return notes;
  }
}

export function generateChart(config: DrillConfig): Chart {
  const laneCount: 4 | 6 = config.keyMode === '4K' ? 4 : 6;
  const bpm = Math.max(60, Math.min(260, config.bpm));
  const beatMs = 60000 / bpm;

  let measures: number;
  if (config.lengthUnit === 'seconds') {
    const targetMs = Math.max(2000, config.lengthSeconds * 1000);
    measures = Math.max(1, Math.round(targetMs / (beatMs * 4)));
  } else {
    measures = Math.max(1, Math.round(config.lengthMeasures));
  }

  const durationMs = measures * 4 * beatMs;
  const generator = new PatternStreamGenerator({
    ...config,
    bpm,
    minReleaseGapMs: Math.max(0, config.minReleaseGapMs),
    holdRatio: Math.max(0, Math.min(0.8, config.holdRatio)),
  });

  const notes = generator.generateBlock({
    startTimeMs: 0,
    measures,
    bpm,
    beatOffset: 0,
    clampEndToBlock: true,
  });

  const { avgNps, peakNps } = calculateNpsMetrics(notes, durationMs);

  return {
    keyMode: config.keyMode as KeyMode,
    laneCount,
    bpm,
    subdivision: config.subdivision,
    durationMs,
    measures,
    seed: config.seed,
    mirror: config.mirror,
    notes,
    avgNps,
    peakNps,
  };
}
