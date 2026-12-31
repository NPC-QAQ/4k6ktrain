import type { ChartNote, DrillConfig, DrillResult } from '../types/index.ts';
import type { AudioClock } from './audio.ts';
import type { JudgementEngine } from './judgement.ts';
import {
  PatternStreamGenerator,
  calculateNpsMetrics,
  generateBurstLadderChart,
  generateChart,
  generateHiitStaminaChart,
  type BurstLadderCycle,
  type HiitSegment,
} from './patternGenerator.ts';
import { buildDrillResult, computeAccuracy } from './analytics.ts';
import { createEmptyJudgementCounts } from '../types/index.ts';
import type { ImportedChart } from './parsers/types.ts';
import { applyRateAndLoop } from './rateAndLoop.ts';
import { applyChartTransforms } from './chartTransforms.ts';

export interface AdaptiveEvaluation {
  delta: number;
  nextBpm: number;
}

/**
 * Dynamic Flow-Zone Auto-BPM evaluation:
 * >= 97% -> +2 BPM, < 93% -> -2 BPM, else hold.
 */
export function evaluateAdaptiveBlock(params: {
  blockAccuracy: number;
  currentBpm: number;
  minBpm: number;
  maxBpm: number;
}): AdaptiveEvaluation {
  const { blockAccuracy, currentBpm, minBpm, maxBpm } = params;
  const lo = Math.min(minBpm, maxBpm);
  const hi = Math.max(minBpm, maxBpm);
  let delta = 0;
  if (blockAccuracy >= 97) delta = 2;
  else if (blockAccuracy < 93) delta = -2;
  const nextBpm = Math.max(lo, Math.min(hi, currentBpm + delta));
  return { delta: nextBpm - currentBpm, nextBpm };
}

export interface RampEvaluation {
  action: 'speed_up' | 'stop_accuracy_dip' | 'stop_max_bpm';
  nextBpm: number;
  blockAccuracy: number;
}

/**
 * Pure helper evaluating whether a completed BPM Ramp block advances or stops.
 */
export function evaluateRampBlock(params: {
  blockAccuracy: number;
  minAccuracy: number;
  currentBpm: number;
  stepBpm: number;
  maxBpm: number;
}): RampEvaluation {
  const { blockAccuracy, minAccuracy, currentBpm, stepBpm, maxBpm } = params;
  if (blockAccuracy < minAccuracy) {
    return { action: 'stop_accuracy_dip', nextBpm: currentBpm, blockAccuracy };
  }
  if (currentBpm >= maxBpm) {
    return { action: 'stop_max_bpm', nextBpm: currentBpm, blockAccuracy };
  }
  const nextBpm = Math.min(maxBpm, currentBpm + stepBpm);
  return { action: 'speed_up', nextBpm, blockAccuracy };
}

export interface ImportedRunOptions {
  rate: number;
  startMeasure: number;
  endMeasure: number;
  countIn: boolean;
  autoRampRate: boolean;
  targetAccPct: number;
}

export interface SessionSnapshot {
  isPlaying: boolean;
  isPaused: boolean;
  bannerText: string | null;
  progressRatio: number | null;
  rampLabel: string | null;
  currentBpm: number;
}

export class SessionController {
  private readonly clock: AudioClock;
  private readonly judgement: JudgementEngine;
  private readonly onComplete: (result: DrillResult) => void;
  private readonly onBanner?: (text: string | null) => void;
  private readonly onAutoRestart?: () => void;
  private readonly onRateChange?: (rate: number) => void;

  private activeConfig: DrillConfig | null = null;
  private streamGen: PatternStreamGenerator | null = null;
  private allGeneratedNotes: ChartNote[] = [];

  private importedChart: ImportedChart | null = null;
  private importedOptions: ImportedRunOptions | null = null;
  private hiitSegments: HiitSegment[] = [];
  private burstCycles: BurstLadderCycle[] = [];

  private isPlaying = false;
  private isPaused = false;
  private currentBpm = 120;
  private peakBpmReached = 120;
  private drillDurationMs = 0;

  private nextBlockStartMs = 0;
  private nextBeatOffset = 0;
  private rampStepIndex = 0;
  private rampBlockEndMs = 0;
  private rampBlockHitStartIdx = 0;
  private bannerClearAtPerfMs = 0;
  private bannerText: string | null = null;

  constructor(options: {
    clock: AudioClock;
    judgement: JudgementEngine;
    onComplete: (result: DrillResult) => void;
    onBanner?: (text: string | null) => void;
    onAutoRestart?: () => void;
    onRateChange?: (rate: number) => void;
  }) {
    this.clock = options.clock;
    this.judgement = options.judgement;
    this.onComplete = options.onComplete;
    this.onBanner = options.onBanner;
    this.onAutoRestart = options.onAutoRestart;
    this.onRateChange = options.onRateChange;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public getIsPaused(): boolean {
    return this.isPaused;
  }

  public getCurrentBpm(): number {
    return this.currentBpm;
  }

  public start(config: DrillConfig): void {
    this.importedChart = null;
    this.importedOptions = null;
    this.activeConfig = {
      ...config,
      patternWeights: { ...config.patternWeights },
    };
    this.allGeneratedNotes = [];
    this.isPlaying = true;
    this.isPaused = false;
    this.bannerText = null;
    this.bannerClearAtPerfMs = 0;
    this.rampBlockHitStartIdx = 0;
    this.rampStepIndex = 0;

    const laneCount: 4 | 6 = config.keyMode === '4K' ? 4 : 6;
    this.judgement.setLaneCount(laneCount);
    this.judgement.setFailConfig({
      condition: config.failCondition ?? 'none',
      accuracyFloorPct: config.accuracyFloorPct ?? 95,
    });

    if (config.trainingMode === 'timed') {
      this.hiitSegments = [];
      this.burstCycles = [];
      const chart = generateChart(config);
      const transformedNotes = applyChartTransforms(chart.notes, chart.laneCount, {
        shuffle: config.laneShuffle ?? 'normal',
        lnConverter: config.lnConverter ?? 'original',
        seed: config.seed,
        minReleaseGapMs: config.minReleaseGapMs ?? 80,
      });
      this.currentBpm = chart.bpm;
      this.peakBpmReached = chart.bpm;
      this.drillDurationMs = chart.durationMs;
      this.allGeneratedNotes = transformedNotes;
      this.judgement.loadNotes(transformedNotes);
      this.streamGen = null;
      this.clock.play(-1200, chart.bpm);
    } else if (config.trainingMode === 'hiit_stamina') {
      this.burstCycles = [];
      const { chart, segments } = generateHiitStaminaChart(config);
      this.hiitSegments = segments;
      const transformedNotes = applyChartTransforms(chart.notes, chart.laneCount, {
        shuffle: config.laneShuffle ?? 'normal',
        lnConverter: config.lnConverter ?? 'original',
        seed: config.seed,
        minReleaseGapMs: config.minReleaseGapMs ?? 80,
      });
      this.currentBpm = chart.bpm;
      this.peakBpmReached = chart.bpm;
      this.drillDurationMs = chart.durationMs;
      this.allGeneratedNotes = transformedNotes;
      this.judgement.loadNotes(transformedNotes);
      this.streamGen = null;
      this.showBanner(`HIIT · SET 1/${config.hiitSets ?? 6} · BURST`, 1600);
      this.clock.play(-1200, chart.bpm);
    } else if (config.trainingMode === 'burst_ladder') {
      this.hiitSegments = [];
      const { chart, cycles, peakBpm } = generateBurstLadderChart(config);
      this.burstCycles = cycles;
      const transformedNotes = applyChartTransforms(chart.notes, chart.laneCount, {
        shuffle: config.laneShuffle ?? 'normal',
        lnConverter: config.lnConverter ?? 'original',
        seed: config.seed,
        minReleaseGapMs: config.minReleaseGapMs ?? 80,
      });
      this.currentBpm = chart.bpm;
      this.peakBpmReached = peakBpm;
      this.drillDurationMs = chart.durationMs;
      this.allGeneratedNotes = transformedNotes;
      this.judgement.loadNotes(transformedNotes);
      this.streamGen = null;
      this.showBanner(`BURST LADDER · ${chart.bpm} → ${peakBpm} BPM`, 1600);
      this.clock.play(-1200, chart.bpm);
    } else if (config.trainingMode === 'adaptive') {
      this.currentBpm = Math.max(
        config.adaptiveMinBpm ?? 90,
        Math.min(config.adaptiveMaxBpm ?? 220, config.bpm)
      );
      this.peakBpmReached = this.currentBpm;
      this.streamGen = new PatternStreamGenerator({ ...config, bpm: this.currentBpm });
      const blockNotes = this.streamGen.generateBlock({
        startTimeMs: 0,
        measures: 4,
        bpm: this.currentBpm,
        beatOffset: 0,
        clampEndToBlock: true,
      });
      const blockDurationMs = 4 * 4 * (60000 / this.currentBpm);
      this.nextBlockStartMs = blockDurationMs;
      this.rampBlockEndMs = blockDurationMs;
      this.nextBeatOffset = 16;
      this.drillDurationMs = blockDurationMs;
      this.allGeneratedNotes.push(...blockNotes);
      this.judgement.loadNotes(blockNotes);
      this.showBanner(`ADAPTIVE FLOW · ${this.currentBpm} BPM`, 1600);
      this.clock.play(-1200, this.currentBpm);
    } else if (config.trainingMode === 'ramp') {
      this.currentBpm = Math.max(60, Math.min(260, config.rampStartBpm));
      this.peakBpmReached = this.currentBpm;
      this.streamGen = new PatternStreamGenerator({ ...config, bpm: this.currentBpm });
      const measures = Math.max(2, config.rampMeasuresPerStep);
      const blockNotes = this.streamGen.generateBlock({
        startTimeMs: 0,
        measures,
        bpm: this.currentBpm,
        beatOffset: 0,
        clampEndToBlock: true,
      });
      const blockDurationMs = measures * 4 * (60000 / this.currentBpm);
      this.nextBlockStartMs = blockDurationMs;
      this.rampBlockEndMs = blockDurationMs;
      this.nextBeatOffset = measures * 4;
      this.drillDurationMs = blockDurationMs;
      this.allGeneratedNotes.push(...blockNotes);
      this.judgement.loadNotes(blockNotes);
      this.showBanner(`RAMP START · ${this.currentBpm} BPM`, 1600);
      this.clock.play(-1200, this.currentBpm);
    } else {
      this.currentBpm = Math.max(60, Math.min(260, config.bpm));
      this.peakBpmReached = this.currentBpm;
      this.streamGen = new PatternStreamGenerator({ ...config, bpm: this.currentBpm });
      const firstNotes = this.streamGen.generateBlock({
        startTimeMs: 0,
        measures: 4,
        bpm: this.currentBpm,
        beatOffset: 0,
        clampEndToBlock: false,
      });
      this.nextBlockStartMs = 4 * 4 * (60000 / this.currentBpm);
      this.nextBeatOffset = 16;
      this.drillDurationMs = 0;
      this.allGeneratedNotes.push(...firstNotes);
      this.judgement.loadNotes(firstNotes);
      this.clock.play(-1000, this.currentBpm);
    }
  }

  public startImportedChart(
    chart: ImportedChart,
    config: DrillConfig,
    opts: ImportedRunOptions
  ): void {
    this.importedChart = chart;
    this.importedOptions = { ...opts };
    this.activeConfig = {
      ...config,
      keyMode: chart.keyMode,
      patternWeights: { ...config.patternWeights },
    };
    this.streamGen = null;

    const sliced = applyRateAndLoop(chart, {
      rate: opts.rate,
      startMeasure: opts.startMeasure,
      endMeasure: opts.endMeasure,
      mirror: config.mirror,
    });
    const transformedNotes = applyChartTransforms(sliced.notes, chart.laneCount, {
      shuffle: config.laneShuffle ?? 'normal',
      lnConverter: config.lnConverter ?? 'original',
      seed: chart.title,
      minReleaseGapMs: config.minReleaseGapMs ?? 80,
    });

    this.currentBpm = sliced.effectiveBpm;
    this.peakBpmReached = sliced.effectiveBpm;
    this.drillDurationMs = sliced.durationMs;
    this.allGeneratedNotes = transformedNotes;
    this.isPlaying = true;
    this.isPaused = false;
    this.judgement.setLaneCount(chart.laneCount);
    this.judgement.setFailConfig({
      condition: config.failCondition ?? 'none',
      accuracyFloorPct: config.accuracyFloorPct ?? 95,
    });
    this.judgement.loadNotes(transformedNotes);

    const leadInMs = opts.countIn ? -Math.max(1200, (60000 / Math.max(40, sliced.effectiveBpm)) * 4) : -800;
    this.showBanner(
      `${chart.title} · ${opts.rate.toFixed(2)}x · M${opts.startMeasure + 1}–${opts.endMeasure}`,
      1800
    );
    this.clock.play(leadInMs, sliced.effectiveBpm);
  }

  public pause(): void {
    if (!this.isPlaying || this.isPaused) return;
    this.clock.pause();
    this.isPaused = true;
  }

  public resume(): void {
    if (!this.isPlaying || !this.isPaused) return;
    this.clock.resume();
    this.isPaused = false;
  }

  public togglePause(): void {
    if (!this.isPlaying) return;
    if (this.isPaused) this.resume();
    else this.pause();
  }

  public stop(
    emitResults = false,
    reason: 'manual_stop' | 'accuracy_dip' | 'max_bpm_reached' = 'manual_stop',
    failed = false,
    failReason?: string
  ): void {
    if (!this.isPlaying) return;
    const elapsedMs = Math.max(0, this.clock.getSongTimeMs());
    this.clock.stop();
    this.isPlaying = false;
    this.isPaused = false;
    this.bannerText = null;
    this.onBanner?.(null);

    if (emitResults && this.activeConfig) {
      const durationMs =
        this.activeConfig.trainingMode === 'timed' ||
        this.activeConfig.trainingMode === 'hiit_stamina' ||
        this.activeConfig.trainingMode === 'burst_ladder' ||
        this.importedChart
          ? Math.max(this.drillDurationMs, 1000)
          : Math.max(elapsedMs, 1000);
      const { avgNps, peakNps } = calculateNpsMetrics(this.allGeneratedNotes, durationMs);
      const result = buildDrillResult({
        config: this.activeConfig,
        hitLog: this.judgement.getHitLog(),
        maxCombo: this.judgement.getMaxCombo(),
        durationMs,
        avgNps,
        peakNps,
        peakBpmReached: this.peakBpmReached,
        chartTitle: this.importedChart?.title,
        rate: this.importedOptions?.rate,
        failed,
        failReason,
        rampStoppedReason: this.activeConfig.trainingMode === 'ramp' ? reason : undefined,
      });
      this.onComplete(result);
    }
  }

  public adjustLiveBpm(delta: number): number {
    const next = Math.max(60, Math.min(260, this.currentBpm + delta));
    this.currentBpm = next;
    if (next > this.peakBpmReached) this.peakBpmReached = next;
    if (this.isPlaying && this.activeConfig?.trainingMode === 'endless') {
      this.clock.setBpm(next);
    }
    return next;
  }

  private showBanner(text: string, durationMs = 1800): void {
    this.bannerText = text;
    this.bannerClearAtPerfMs =
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) + durationMs;
    this.onBanner?.(text);
  }

  public tick(songTimeMs: number): SessionSnapshot {
    const perfNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.bannerText && perfNow >= this.bannerClearAtPerfMs) {
      this.bannerText = null;
      this.onBanner?.(null);
    }

    if (!this.isPlaying || !this.activeConfig) {
      return {
        isPlaying: false,
        isPaused: false,
        bannerText: null,
        progressRatio: null,
        rampLabel: null,
        currentBpm: this.currentBpm,
      };
    }

    // Fail Condition handling
    if (this.judgement.isFailed()) {
      const reason = this.judgement.getFailReason() ?? 'Failed';
      if (this.activeConfig.autoRestartOnFail && this.onAutoRestart) {
        this.onAutoRestart();
        return {
          isPlaying: true,
          isPaused: false,
          bannerText: 'AUTO-RESTART',
          progressRatio: 0,
          rampLabel: null,
          currentBpm: this.currentBpm,
        };
      }
      this.stop(true, 'manual_stop', true, reason);
      return {
        isPlaying: false,
        isPaused: false,
        bannerText: null,
        progressRatio: null,
        rampLabel: null,
        currentBpm: this.currentBpm,
      };
    }

    // Imported chart A-B loop & Auto-Ramp Rate
    if (this.importedChart && this.importedOptions) {
      const endGraceMs = this.judgement.getWindows().bad * 1.5 + 150;
      const lastEnd =
        this.allGeneratedNotes.length > 0
          ? this.allGeneratedNotes[this.allGeneratedNotes.length - 1].endTimeMs
          : this.drillDurationMs;
      if (songTimeMs > lastEnd + endGraceMs && this.judgement.isComplete()) {
        const loopAcc = this.judgement.getAccuracy();
        if (this.importedOptions.autoRampRate && loopAcc >= this.importedOptions.targetAccPct && this.importedOptions.rate < 1.5) {
          const nextRate = Math.min(1.5, Number((this.importedOptions.rate + 0.05).toFixed(2)));
          this.onRateChange?.(nextRate);
          this.startImportedChart(this.importedChart, this.activeConfig, {
            ...this.importedOptions,
            rate: nextRate,
          });
          this.showBanner(`LOOP CLEAR ${loopAcc.toFixed(1)}% → ${nextRate.toFixed(2)}x`, 2000);
        } else {
          this.stop(true);
        }
      }
      return {
        isPlaying: this.isPlaying,
        isPaused: this.isPaused,
        bannerText: this.bannerText,
        progressRatio:
          this.drillDurationMs > 0 ? Math.max(0, Math.min(1, songTimeMs / this.drillDurationMs)) : 0,
        rampLabel: `${this.importedOptions.rate.toFixed(2)}x`,
        currentBpm: this.currentBpm,
      };
    }

    const mode = this.activeConfig.trainingMode;

    if (mode === 'timed' || mode === 'hiit_stamina' || mode === 'burst_ladder') {
      const endGraceMs = this.judgement.getWindows().bad * 1.5 + 150;
      const lastEnd =
        this.allGeneratedNotes.length > 0
          ? this.allGeneratedNotes[this.allGeneratedNotes.length - 1].endTimeMs
          : this.drillDurationMs;
      if (songTimeMs > lastEnd + endGraceMs && this.judgement.isComplete()) {
        this.stop(true);
      }

      let rampLabel: string | null = null;
      if (mode === 'hiit_stamina' && this.hiitSegments.length > 0) {
        const seg =
          this.hiitSegments.find((s) => songTimeMs >= s.startMs && songTimeMs < s.endMs) ??
          this.hiitSegments[0];
        rampLabel = `SET ${seg.setIndex}/${seg.totalSets} · ${seg.phase.toUpperCase()}`;
      } else if (mode === 'burst_ladder' && this.burstCycles.length > 0) {
        const cyc =
          this.burstCycles.find((c) => songTimeMs >= c.startMs && songTimeMs < c.endMs) ??
          this.burstCycles[this.burstCycles.length - 1];
        if (cyc && cyc.bpm !== this.currentBpm) {
          this.currentBpm = cyc.bpm;
          this.clock.setBpm(cyc.bpm);
          this.showBanner(`LADDER · ${cyc.bpm} BPM`, 1100);
        }
        rampLabel = `LADDER ${cyc.index}/${this.burstCycles.length}`;
      }

      return {
        isPlaying: this.isPlaying,
        isPaused: this.isPaused,
        bannerText: this.bannerText,
        progressRatio:
          this.drillDurationMs > 0 ? Math.max(0, Math.min(1, songTimeMs / this.drillDurationMs)) : 0,
        rampLabel,
        currentBpm: this.currentBpm,
      };
    }

    if (mode === 'adaptive') {
      const tailGrace = this.judgement.getWindows().bad + 80;
      if (songTimeMs >= this.rampBlockEndMs + tailGrace && this.streamGen) {
        const hits = this.judgement.getHitLog();
        const blockHits = hits.slice(this.rampBlockHitStartIdx);
        this.rampBlockHitStartIdx = hits.length;

        const counts = createEmptyJudgementCounts();
        for (const h of blockHits) counts[h.judgement] += 1;
        const blockAcc = computeAccuracy(counts);

        const evaluation = evaluateAdaptiveBlock({
          blockAccuracy: blockAcc,
          currentBpm: this.currentBpm,
          minBpm: this.activeConfig.adaptiveMinBpm ?? 90,
          maxBpm: this.activeConfig.adaptiveMaxBpm ?? 220,
        });

        this.currentBpm = evaluation.nextBpm;
        this.peakBpmReached = Math.max(this.peakBpmReached, this.currentBpm);
        this.clock.setBpm(this.currentBpm);

        const nextStart = Math.max(this.nextBlockStartMs, songTimeMs + 300);
        const nextNotes = this.streamGen.generateBlock({
          startTimeMs: nextStart,
          measures: 4,
          bpm: this.currentBpm,
          beatOffset: this.nextBeatOffset,
          clampEndToBlock: true,
        });
        const blockDurationMs = 4 * 4 * (60000 / this.currentBpm);
        this.nextBlockStartMs = nextStart + blockDurationMs;
        this.rampBlockEndMs = this.nextBlockStartMs;
        this.nextBeatOffset += 16;
        this.drillDurationMs = this.nextBlockStartMs;
        this.allGeneratedNotes.push(...nextNotes);
        this.judgement.appendNotes(nextNotes);
        const arrow = evaluation.delta > 0 ? '+2' : evaluation.delta < 0 ? '-2' : 'HOLD';
        this.showBanner(`FLOW ${arrow} → ${this.currentBpm} BPM (${blockAcc.toFixed(1)}%)`, 1800);
      }

      const blockMs = 4 * 4 * (60000 / this.currentBpm);
      const blockStart = this.rampBlockEndMs - blockMs;
      return {
        isPlaying: this.isPlaying,
        isPaused: this.isPaused,
        bannerText: this.bannerText,
        progressRatio: Math.max(0, Math.min(1, (songTimeMs - blockStart) / blockMs)),
        rampLabel: 'FLOW BPM',
        currentBpm: this.currentBpm,
      };
    }

    if (mode === 'ramp') {
      const tailGrace = this.judgement.getWindows().bad + 80;
      if (songTimeMs >= this.rampBlockEndMs + tailGrace && this.streamGen) {
        const hits = this.judgement.getHitLog();
        const blockHits = hits.slice(this.rampBlockHitStartIdx);
        this.rampBlockHitStartIdx = hits.length;

        const counts = createEmptyJudgementCounts();
        for (const h of blockHits) counts[h.judgement] += 1;
        const blockAcc = computeAccuracy(counts);

        const evaluation = evaluateRampBlock({
          blockAccuracy: blockAcc,
          minAccuracy: this.activeConfig.rampMinAccuracy,
          currentBpm: this.currentBpm,
          stepBpm: this.activeConfig.rampStepBpm,
          maxBpm: this.activeConfig.rampMaxBpm,
        });

        if (evaluation.action === 'stop_accuracy_dip') {
          this.stop(true, 'accuracy_dip');
        } else if (evaluation.action === 'stop_max_bpm') {
          this.stop(true, 'max_bpm_reached');
        } else {
          this.rampStepIndex += 1;
          this.currentBpm = evaluation.nextBpm;
          this.peakBpmReached = Math.max(this.peakBpmReached, this.currentBpm);
          this.clock.setBpm(this.currentBpm);

          const measures = Math.max(2, this.activeConfig.rampMeasuresPerStep);
          const nextStart = Math.max(this.nextBlockStartMs, songTimeMs + 350);
          const nextNotes = this.streamGen.generateBlock({
            startTimeMs: nextStart,
            measures,
            bpm: this.currentBpm,
            beatOffset: this.nextBeatOffset,
            clampEndToBlock: true,
          });
          const blockDurationMs = measures * 4 * (60000 / this.currentBpm);
          this.nextBlockStartMs = nextStart + blockDurationMs;
          this.rampBlockEndMs = this.nextBlockStartMs;
          this.nextBeatOffset += measures * 4;
          this.drillDurationMs = this.nextBlockStartMs;
          this.allGeneratedNotes.push(...nextNotes);
          this.judgement.appendNotes(nextNotes);
          this.showBanner(`SPEED UP → ${this.currentBpm} BPM (${blockAcc.toFixed(1)}%)`, 2000);
        }
      }

      const blockMeasuresMs =
        Math.max(2, this.activeConfig.rampMeasuresPerStep) * 4 * (60000 / this.currentBpm);
      const blockStart = this.rampBlockEndMs - blockMeasuresMs;
      const blockProgress = Math.max(0, Math.min(1, (songTimeMs - blockStart) / blockMeasuresMs));

      return {
        isPlaying: this.isPlaying,
        isPaused: this.isPaused,
        bannerText: this.bannerText,
        progressRatio: blockProgress,
        rampLabel: `RAMP · S${this.rampStepIndex + 1}`,
        currentBpm: this.currentBpm,
      };
    }

    if (this.streamGen) {
      const lookaheadMs = 2 * 4 * (60000 / this.currentBpm);
      if (this.nextBlockStartMs - songTimeMs < lookaheadMs) {
        const nextNotes = this.streamGen.generateBlock({
          startTimeMs: this.nextBlockStartMs,
          measures: 2,
          bpm: this.currentBpm,
          beatOffset: this.nextBeatOffset,
          clampEndToBlock: false,
        });
        this.nextBlockStartMs += 2 * 4 * (60000 / this.currentBpm);
        this.nextBeatOffset += 8;
        this.allGeneratedNotes.push(...nextNotes);
        this.judgement.appendNotes(nextNotes);
      }
      if (songTimeMs > 6000) {
        this.judgement.pruneOldNotes(songTimeMs - 3000);
      }
    }

    return {
      isPlaying: this.isPlaying,
      isPaused: this.isPaused,
      bannerText: this.bannerText,
      progressRatio: null,
      rampLabel: 'ENDLESS',
      currentBpm: this.currentBpm,
    };
  }
}
