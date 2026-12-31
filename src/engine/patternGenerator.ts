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
  'jumpstreams',
  'handstreams',
  'chordjacks',
  'minijacks',
  'ln_hybrids',
  'inverse_ln',
  'polyrhythms',
  'anchor_split',
  'ln_shield',
  'flams',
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

  for (let i = 1; i < chart.notes.length; i++) {
    if (chart.notes[i].timeMs + EPS < chart.notes[i - 1].timeMs) {
      errors.push(
        `Notes are not sorted by timeMs at index ${i}: ${chart.notes[i - 1].timeMs} > ${chart.notes[i].timeMs}.`
      );
      break;
    }
  }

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
      } else if (Math.abs(curr.timeMs - prev.timeMs) < EPS) {
        errors.push(`Lane ${lane} duplicate tap at ${curr.timeMs.toFixed(2)}ms (${prev.id}, ${curr.id}).`);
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
  private minijackLane = -1;
  private minijackLeft = 0;

  constructor(config: DrillConfig) {
    this.config = config;
    this.laneCount = config.keyMode === '4K' ? 4 : 6;
    this.rng = createPRNG(config.seed);
    this.hands = getHands(this.laneCount);
    this.laneBlockedUntilMs = new Array<number>(this.laneCount).fill(-Infinity);
    this.lastNoteTimeMs = new Array<number>(this.laneCount).fill(-Infinity);
    this.pickNewPhrase(this.config.patternType);
  }

  private getHandBias(): number {
    const raw = typeof this.config.handBias === 'number' ? this.config.handBias : 0;
    return Math.max(-100, Math.min(100, raw)) / 100; // -1 (left heavy) to +1 (right heavy)
  }

  /**
   * Weighted lane picker respecting config.handBias (-100% left .. +100% right).
   */
  private pickBiasedLane(candidates: readonly number[]): number {
    if (candidates.length === 1) return candidates[0];
    const bias = this.getHandBias();
    if (Math.abs(bias) < 0.01) return this.rng.pick(candidates);

    const leftC = candidates.filter((l) => this.hands.left.includes(l));
    const rightC = candidates.filter((l) => this.hands.right.includes(l));
    if (leftC.length === 0) return this.rng.pick(rightC);
    if (rightC.length === 0) return this.rng.pick(leftC);

    // Map bias in [-1, +1] to right-hand probability in [0.12, 0.88]
    const rightProb = 0.5 + bias * 0.38;
    return this.rng.chance(rightProb) ? this.rng.pick(rightC) : this.rng.pick(leftC);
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
        this.laneCount === 6 ? ['asc', 'desc', 'zigzag', 'split'] : ['asc', 'desc', 'zigzag'];
      this.stairVariant = this.rng.pick(variants);
      this.stairCursor = this.stairVariant === 'desc' ? this.laneCount - 1 : 0;
      this.stairDir = this.stairVariant === 'desc' ? -1 : 1;
    } else if (this.activePattern === 'trills') {
      const style = this.rng.int(0, 2);
      if (style === 0) {
        const hand =
          this.getHandBias() < -0.2
            ? this.hands.left
            : this.getHandBias() > 0.2
            ? this.hands.right
            : this.rng.chance(0.5)
            ? this.hands.left
            : this.hands.right;
        const a = this.rng.pick(hand);
        const others = hand.filter((l) => l !== a);
        this.trillLanes = [a, this.rng.pick(others)];
      } else if (style === 1) {
        this.trillLanes = [this.rng.pick(this.hands.left), this.rng.pick(this.hands.right)];
      } else {
        const pairIdx = this.rng.int(0, Math.floor(this.laneCount / 2) - 1);
        this.trillLanes = [pairIdx, this.laneCount - 1 - pairIdx];
      }
      this.trillPhase = 0;
    } else if (this.activePattern === 'jacks') {
      const allLanes = Array.from({ length: this.laneCount }, (_, i) => i);
      this.jackLane = this.pickBiasedLane(allLanes);
      this.jackRepeatsLeft = this.rng.int(2, 4);
      this.jackChordMode = this.rng.chance(0.35);
    } else if (this.activePattern === 'minijacks') {
      this.minijackLane = -1;
      this.minijackLeft = 0;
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

    // Polyrhythms: 1/3 triplet phrases, 2:1 swing/shuffle, or 3:2 / 4:3 cross-hand polyrhythms
    if (this.config.patternType === 'polyrhythms') {
      const totalBeats = Math.max(1, Math.round(measures * 4));
      for (let b = 0; b < totalBeats; b++) {
        const beatStartMs = startTimeMs + b * beatMs;
        const polyMode = (b >> 2) % 3; // rotate every measure: 3:2, 4:3, swing triplets

        const placeAt = (subBeat: number, hand: 'left' | 'right') => {
          const timeMs = beatStartMs + subBeat * beatMs;
          const beatIndex = beatOffset + b + subBeat;
          const pool = (hand === 'left' ? this.hands.left : this.hands.right).filter((l) =>
            this.isLaneEligible(l, timeMs)
          );
          if (pool.length === 0) return;
          const lane = this.pickBiasedLane(pool);
          notes.push(this.emitNote(lane, timeMs, beatIndex, null, mirror));
        };

        if (polyMode === 0) {
          // 3:2 cross-hand polyrhythm (left hand triplets, right hand 8ths)
          for (let i = 0; i < 3; i++) placeAt(i / 3, 'left');
          for (let i = 0; i < 2; i++) placeAt(i / 2, 'right');
        } else if (polyMode === 1) {
          // 4:3 cross-hand polyrhythm
          for (let i = 0; i < 4; i++) placeAt(i / 4, 'left');
          for (let i = 0; i < 3; i++) placeAt(i / 3, 'right');
        } else {
          // Swing / shuffle triplets (0, 2/3) alternating hands
          placeAt(0, b % 2 === 0 ? 'left' : 'right');
          placeAt(2 / 3, b % 2 === 0 ? 'right' : 'left');
        }
      }
      notes.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
      return notes;
    }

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
            const lane = this.pickBiasedLane(candidates);
            const endTimeMs = this.computeHoldEndTimeMs(timeMs, bpm, stepMs, maxHoldEndMs);
            if (endTimeMs !== null) {
              notes.push(this.emitNote(lane, timeMs, beatIndex, endTimeMs, mirror));
              usedThisStep.add(lane);
            }
          }
        }

        const freeLanes = this.getEligibleLanes(timeMs, usedThisStep);
        if (freeLanes.length > 0 && (step % 2 === 0 || this.rng.chance(0.75))) {
          const nonRepeat = freeLanes.filter((l) => l !== this.lastLaneUsed);
          const chosen =
            nonRepeat.length > 0 ? this.pickBiasedLane(nonRepeat) : this.pickBiasedLane(freeLanes);
          notes.push(this.emitNote(chosen, timeMs, beatIndex, null, mirror));
          usedThisStep.add(chosen);
        }
        continue;
      }

      // Inverse LN: high-density sustained LNs with short release gaps
      if (this.activePattern === 'inverse_ln') {
        const eligible = this.getEligibleLanes(timeMs, usedThisStep);
        if (eligible.length === 0) continue;
        const targetCount = this.rng.chance(0.4) && eligible.length >= 2 ? 2 : 1;
        const gapBuffer = Math.max(this.config.minReleaseGapMs, 80);
        for (let k = 0; k < targetCount; k++) {
          const pool = this.getEligibleLanes(timeMs, usedThisStep);
          if (pool.length === 0) break;
          const lane = this.pickBiasedLane(pool);
          const desiredBeats = this.rng.pick([0.5, 0.75, 1.0, 1.5]);
          const endRaw = timeMs + Math.max(85, desiredBeats * beatMs - gapBuffer);
          const endTimeMs =
            endRaw >= maxHoldEndMs - EPS
              ? maxHoldEndMs - 1 - timeMs >= 80
                ? maxHoldEndMs - 1
                : null
              : endRaw;
          notes.push(this.emitNote(lane, timeMs, beatIndex, endTimeMs, mirror));
          usedThisStep.add(lane);
        }
        continue;
      }

      // Anchor Split: one hand plays a steady 1/4 or 1/8 anchor jack/trill, opposite hand plays syncopated 1/16 stairs/singles/LNs
      if (this.activePattern === 'anchor_split') {
        const handPref = this.config.anchorHand ?? 'alternating';
        const measureIdx = Math.floor((step / stepsPerBeat) / 4);
        const anchorIsLeft =
          handPref === 'left' ? true : handPref === 'right' ? false : measureIdx % 2 === 0;
        const anchorPool = anchorIsLeft ? this.hands.left : this.hands.right;
        const freePool = anchorIsLeft ? this.hands.right : this.hands.left;

        // Anchor plays on beats / half-beats
        const anchorStride = Math.max(1, Math.round(stepsPerBeat / 2));
        if (step % anchorStride === 0) {
          const anchorLane = anchorPool[(Math.floor(step / anchorStride) % 3 === 0 ? 0 : Math.min(1, anchorPool.length - 1))];
          if (this.isLaneEligible(anchorLane, timeMs) && !usedThisStep.has(anchorLane)) {
            notes.push(this.emitNote(anchorLane, timeMs, beatIndex, null, mirror));
            usedThisStep.add(anchorLane);
          }
        }

        // Opposite hand plays syncopated stairs / singles / occasional LNs
        const eligibleFree = freePool.filter((l) => this.isLaneEligible(l, timeMs) && !usedThisStep.has(l));
        if (eligibleFree.length > 0 && (step % 2 === 1 || this.rng.chance(0.7))) {
          const pick = eligibleFree[step % eligibleFree.length];
          const wantsHold = this.config.holdRatio > 0 && this.rng.chance(this.config.holdRatio * 0.7);
          const endTimeMs = wantsHold
            ? this.computeHoldEndTimeMs(timeMs, bpm, stepMs, maxHoldEndMs)
            : null;
          notes.push(this.emitNote(pick, timeMs, beatIndex, endTimeMs, mirror));
          usedThisStep.add(pick);
        }
        continue;
      }

      // LN Shield & Release-to-Tap: crisp tap notes placed 1/16 beat after LN tails (respecting minReleaseGapMs)
      if (this.activePattern === 'ln_shield') {
        const eligible = this.getEligibleLanes(timeMs, usedThisStep);
        if (eligible.length > 0 && step % Math.max(1, Math.round(stepsPerBeat)) === 0) {
          const lnLane = this.pickBiasedLane(eligible);
          const tailDelay = Math.max(stepMs, beatMs * 0.5);
          const endRaw = timeMs + tailDelay;
          if (endRaw < maxHoldEndMs - this.config.minReleaseGapMs - stepMs) {
            notes.push(this.emitNote(lnLane, timeMs, beatIndex, endRaw, mirror));
            usedThisStep.add(lnLane);

            // Place a crisp release-to-tap shield note right after the LN tail
            const shieldOffset = Math.max(this.config.minReleaseGapMs, beatMs / 4);
            const shieldTimeMs = endRaw + shieldOffset;
            if (shieldTimeMs < maxHoldEndMs - EPS) {
              const targetShieldLane = this.rng.chance(0.6)
                ? lnLane
                : (lnLane + 1) % this.laneCount;
              const shieldBeat = beatIndex + (shieldTimeMs - timeMs) / beatMs;
              if (this.isLaneEligible(targetShieldLane, shieldTimeMs)) {
                notes.push(this.emitNote(targetShieldLane, shieldTimeMs, shieldBeat, null, mirror));
              }
            }
          } else {
            notes.push(this.emitNote(lnLane, timeMs, beatIndex, null, mirror));
            usedThisStep.add(lnLane);
          }
        } else if (eligible.length > 0 && this.rng.chance(0.45)) {
          const tapLane = this.pickBiasedLane(eligible);
          notes.push(this.emitNote(tapLane, timeMs, beatIndex, null, mirror));
          usedThisStep.add(tapLane);
        }
        continue;
      }

      // Flams: controlled 1/32 or 1/48 micro-staggered 2-note grace flams and bracket rolls
      if (this.activePattern === 'flams') {
        const eligible = this.getEligibleLanes(timeMs, usedThisStep);
        if (eligible.length === 0) continue;
        const primary = this.pickBiasedLane(eligible.filter((l) => l !== this.lastLaneUsed).length > 0
          ? eligible.filter((l) => l !== this.lastLaneUsed)
          : eligible);
        notes.push(this.emitNote(primary, timeMs, beatIndex, null, mirror));
        usedThisStep.add(primary);

        const isAccent = step % Math.max(1, Math.round(stepsPerBeat / 2)) === 0;
        if (isAccent && this.rng.chance(0.55)) {
          const graceDenom = this.rng.chance(0.5) ? 8 : 12; // 1/32 = 1/8 beat, 1/48 = 1/12 beat
          const graceMs = beatMs / graceDenom;
          const graceTime = timeMs + graceMs;
          if (graceTime < maxHoldEndMs - EPS) {
            const partnerPool = eligible.filter((l) => l !== primary && this.isLaneEligible(l, graceTime));
            if (partnerPool.length > 0) {
              const partner = this.pickBiasedLane(partnerPool);
              const graceBeat = beatIndex + 1 / graceDenom;
              notes.push(this.emitNote(partner, graceTime, graceBeat, null, mirror));
            }
          }
        }
        continue;
      }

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
        const chordStride = this.config.subdivision >= 12 ? 2 : 1;
        if (step % chordStride !== 0) continue;
        const sizeRoll = this.rng.next();
        let chordSize = 2;
        if (sizeRoll > 0.85) chordSize = 4;
        else if (sizeRoll > 0.52) chordSize = 3;

        if (this.laneCount === 6 && chordSize >= 2) {
          const leftPick = this.rng.shuffle([...this.hands.left]);
          const rightPick = this.rng.shuffle([...this.hands.right]);
          const leftCount =
            this.getHandBias() < -0.25
              ? Math.min(3, Math.ceil(chordSize / 2) + 1)
              : this.getHandBias() > 0.25
              ? Math.max(0, Math.floor(chordSize / 2) - 1)
              : Math.ceil(chordSize / 2);
          const rightCount = Math.max(0, chordSize - leftCount);
          targetLanes = [...leftPick.slice(0, leftCount), ...rightPick.slice(0, rightCount)];
        } else {
          const pool = Array.from({ length: this.laneCount }, (_, i) => i);
          while (targetLanes.length < chordSize && pool.length > 0) {
            const pick = this.pickBiasedLane(pool);
            targetLanes.push(pick);
            pool.splice(pool.indexOf(pick), 1);
          }
        }
      } else if (this.activePattern === 'chordjacks') {
        const stride = this.config.subdivision >= 12 ? 2 : 1;
        if (step % stride !== 0) continue;
        const density = Math.max(0.2, this.config.chordDensity || 0.35);
        const chordSize = this.rng.chance(density) ? 3 : 2;
        const pool = Array.from({ length: this.laneCount }, (_, i) => i);
        // Often repeat at least 1 lane from the previous chord to create chordjacks
        if (this.lastLaneUsed >= 0 && this.rng.chance(0.7)) {
          targetLanes.push(this.lastLaneUsed);
          pool.splice(pool.indexOf(this.lastLaneUsed), 1);
        }
        while (targetLanes.length < chordSize && pool.length > 0) {
          const pick = this.pickBiasedLane(pool);
          targetLanes.push(pick);
          pool.splice(pool.indexOf(pick), 1);
        }
      } else if (this.activePattern === 'trills') {
        targetLanes = [this.trillLanes[this.trillPhase % 2]];
        this.trillPhase++;
      } else if (this.activePattern === 'jacks') {
        if (this.jackRepeatsLeft <= 0) {
          const candidates = Array.from({ length: this.laneCount }, (_, i) => i).filter(
            (l) => l !== this.jackLane
          );
          this.jackLane = this.pickBiasedLane(candidates);
          this.jackRepeatsLeft = this.rng.int(2, 4);
          this.jackChordMode = this.rng.chance(0.35);
        }
        targetLanes = [this.jackLane];
        if (this.jackChordMode && this.rng.chance(0.75)) {
          const otherPool = Array.from({ length: this.laneCount }, (_, i) => i).filter(
            (l) => l !== this.jackLane
          );
          targetLanes.push(this.pickBiasedLane(otherPool));
        }
        this.jackRepeatsLeft--;
      } else if (this.activePattern === 'minijacks') {
        if (this.minijackLeft > 0 && this.minijackLane >= 0) {
          targetLanes = [this.minijackLane];
          this.minijackLeft--;
        } else {
          const candidates = Array.from({ length: this.laneCount }, (_, i) => i).filter(
            (l) => l !== this.lastLaneUsed
          );
          const lane = this.pickBiasedLane(candidates);
          targetLanes = [lane];
          if (this.rng.chance(0.45)) {
            this.minijackLane = lane;
            this.minijackLeft = this.rng.int(1, 2); // 2-3 note burst total
          }
        }
      } else if (this.activePattern === 'jumpstreams') {
        const candidates = Array.from({ length: this.laneCount }, (_, i) => i).filter(
          (l) => l !== this.lastLaneUsed
        );
        const primary = this.pickBiasedLane(candidates);
        targetLanes = [primary];
        const isBeat = step % Math.max(1, Math.round(stepsPerBeat)) === 0;
        const isHalfBeat = step % Math.max(1, Math.round(stepsPerBeat / 2)) === 0;
        if (isBeat || (isHalfBeat && this.rng.chance(0.45))) {
          const extraPool = candidates.filter((l) => l !== primary);
          if (extraPool.length > 0) targetLanes.push(this.pickBiasedLane(extraPool));
        }
      } else if (this.activePattern === 'handstreams') {
        const candidates = Array.from({ length: this.laneCount }, (_, i) => i).filter(
          (l) => l !== this.lastLaneUsed
        );
        const primary = this.pickBiasedLane(candidates);
        targetLanes = [primary];
        const isBeat = step % Math.max(1, Math.round(stepsPerBeat)) === 0;
        const isHalfBeat = step % Math.max(1, Math.round(stepsPerBeat / 2)) === 0;
        const extraCount = isBeat ? 2 : isHalfBeat && this.rng.chance(0.55) ? 1 : 0;
        const pool = candidates.filter((l) => l !== primary);
        for (let k = 0; k < extraCount && pool.length > 0; k++) {
          const pick = this.pickBiasedLane(pool);
          targetLanes.push(pick);
          pool.splice(pool.indexOf(pick), 1);
        }
      } else {
        // streams
        const candidates = Array.from({ length: this.laneCount }, (_, i) => i).filter(
          (l) => l !== this.lastLaneUsed
        );
        const primary = this.pickBiasedLane(candidates);
        targetLanes = [primary];

        if (this.config.chordDensity > 0 && this.rng.chance(this.config.chordDensity)) {
          const extraPool = candidates.filter((l) => l !== primary);
          if (extraPool.length > 0) {
            targetLanes.push(this.pickBiasedLane(extraPool));
            if (this.laneCount === 6 && this.config.chordDensity > 0.45 && this.rng.chance(0.3)) {
              const thirdPool = extraPool.filter((l) => !targetLanes.includes(l));
              if (thirdPool.length > 0) targetLanes.push(this.pickBiasedLane(thirdPool));
            }
          }
        }
      }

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

export interface HiitSegment {
  startMs: number;
  endMs: number;
  phase: 'burst' | 'recover';
  setIndex: number;
  totalSets: number;
}

export interface HiitChartResult {
  chart: Chart;
  segments: HiitSegment[];
}

export function generateHiitStaminaChart(config: DrillConfig): HiitChartResult {
  const laneCount: 4 | 6 = config.keyMode === '4K' ? 4 : 6;
  const bpm = Math.max(60, Math.min(260, config.bpm));
  const beatMs = 60000 / bpm;
  const measureMs = beatMs * 4;
  const burstBars = Math.max(4, Math.min(16, Math.round(config.hiitBurstBars ?? 8)));
  const recoveryBars = Math.max(1, Math.min(4, Math.round(config.hiitRecoveryBars ?? 2)));
  const sets = Math.max(4, Math.min(16, Math.round(config.hiitSets ?? 6)));

  const burstGen = new PatternStreamGenerator({
    ...config,
    bpm,
    minReleaseGapMs: Math.max(0, config.minReleaseGapMs),
    holdRatio: Math.max(0, Math.min(0.8, config.holdRatio)),
  });
  const recoverGen = new PatternStreamGenerator({
    ...config,
    bpm,
    patternType: 'stairs',
    subdivision: 4, // sparse 1/4 beat recovery notes
    holdRatio: 0,
    chordDensity: 0,
    minReleaseGapMs: Math.max(0, config.minReleaseGapMs),
  });

  const notes: ChartNote[] = [];
  const segments: HiitSegment[] = [];
  let cursorMs = 0;
  let beatOffset = 0;
  let totalMeasures = 0;

  for (let s = 1; s <= sets; s++) {
    const burstStart = cursorMs;
    const burstDur = burstBars * measureMs;
    const burstNotes = burstGen.generateBlock({
      startTimeMs: burstStart,
      measures: burstBars,
      bpm,
      beatOffset,
      clampEndToBlock: true,
    });
    const minGap = Math.max(0, config.minReleaseGapMs);
    for (const bn of burstNotes) {
      if (bn.type === 'hold' && bn.endTimeMs > burstStart + burstDur - minGap) {
        const clampedEnd = burstStart + burstDur - minGap;
        if (clampedEnd - bn.timeMs >= 80) {
          bn.endTimeMs = clampedEnd;
        } else {
          // Convert too-short trailing hold to tap to guarantee release gap across boundary
          notes.push({
            id: bn.id,
            type: 'tap',
            lane: bn.lane,
            timeMs: bn.timeMs,
            endTimeMs: bn.timeMs,
            beatIndex: bn.beatIndex,
          });
          continue;
        }
      }
      notes.push(bn);
    }
    segments.push({
      startMs: burstStart,
      endMs: burstStart + burstDur,
      phase: 'burst',
      setIndex: s,
      totalSets: sets,
    });
    cursorMs += burstDur;
    beatOffset += burstBars * 4;
    totalMeasures += burstBars;

    // Sparse recovery bars (skip after the final set)
    if (s < sets) {
      const recStart = cursorMs;
      const recDur = recoveryBars * measureMs;
      const recNotes = recoverGen.generateBlock({
        startTimeMs: recStart,
        measures: recoveryBars,
        bpm,
        beatOffset,
        clampEndToBlock: true,
      });
      notes.push(...recNotes);
      segments.push({
        startMs: recStart,
        endMs: recStart + recDur,
        phase: 'recover',
        setIndex: s,
        totalSets: sets,
      });
      cursorMs += recDur;
      beatOffset += recoveryBars * 4;
      totalMeasures += recoveryBars;
    }
  }

  notes.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
  const { avgNps, peakNps } = calculateNpsMetrics(notes, cursorMs);

  return {
    chart: {
      keyMode: config.keyMode as KeyMode,
      laneCount,
      bpm,
      subdivision: config.subdivision,
      durationMs: cursorMs,
      measures: totalMeasures,
      seed: config.seed,
      mirror: config.mirror,
      notes,
      avgNps,
      peakNps,
    },
    segments,
  };
}

export interface BurstLadderCycle {
  index: number;
  startMs: number;
  endMs: number;
  bpm: number;
}

export interface BurstLadderChartResult {
  chart: Chart;
  cycles: BurstLadderCycle[];
  peakBpm: number;
}

export function generateBurstLadderChart(config: DrillConfig): BurstLadderChartResult {
  const laneCount: 4 | 6 = config.keyMode === '4K' ? 4 : 6;
  const startBpm = Math.max(60, Math.min(260, config.bpm));
  const maxBpm = Math.max(startBpm, Math.min(260, config.rampMaxBpm ?? startBpm + 30));
  const stepBpm = Math.max(2, Math.min(5, Math.round(config.burstLadderStepBpm ?? 3)));
  const burstNoteCount: 16 | 32 = config.burstLadderNotes === 32 ? 32 : 16;
  const burstMeasures = burstNoteCount === 32 ? 2 : 1; // 16 x 1/16 = 1 measure, 32 x 1/16 = 2 measures

  const notes: ChartNote[] = [];
  const cycles: BurstLadderCycle[] = [];
  let cursorMs = 0;
  let beatOffset = 0;
  let totalMeasures = 0;
  let curBpm = startBpm;
  let cycleIdx = 0;

  while (curBpm <= maxBpm && cycleIdx < 24) {
    cycleIdx++;
    const beatMs = 60000 / curBpm;
    const burstDur = burstMeasures * 4 * beatMs;
    const restDur = 4 * beatMs; // 1-bar rest between bursts

    const gen = new PatternStreamGenerator({
      ...config,
      bpm: curBpm,
      subdivision: 16,
      holdRatio: 0,
      chordDensity: 0,
      seed: `${config.seed}-bl-${cycleIdx}`,
      minReleaseGapMs: Math.max(0, config.minReleaseGapMs),
    });

    const cycleNotes = gen.generateBlock({
      startTimeMs: cursorMs,
      measures: burstMeasures,
      bpm: curBpm,
      beatOffset,
      clampEndToBlock: true,
    });
    notes.push(...cycleNotes);
    cycles.push({
      index: cycleIdx,
      startMs: cursorMs,
      endMs: cursorMs + burstDur + restDur,
      bpm: curBpm,
    });

    cursorMs += burstDur + restDur;
    beatOffset += (burstMeasures + 1) * 4;
    totalMeasures += burstMeasures + 1;
    if (curBpm >= maxBpm) break;
    curBpm = Math.min(maxBpm, curBpm + stepBpm);
  }

  notes.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
  const { avgNps, peakNps } = calculateNpsMetrics(notes, cursorMs);
  const peakBpm = cycles.length > 0 ? cycles[cycles.length - 1].bpm : startBpm;

  return {
    chart: {
      keyMode: config.keyMode as KeyMode,
      laneCount,
      bpm: startBpm,
      subdivision: 16,
      durationMs: cursorMs,
      measures: totalMeasures,
      seed: config.seed,
      mirror: config.mirror,
      notes,
      avgNps,
      peakNps,
    },
    cycles,
    peakBpm,
  };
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
