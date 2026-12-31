import {
  getPatternLabel,
  type DrillConfig,
  type DrillHistoryEntry,
  type PatternType,
} from '../types/index.ts';

export interface WeakSpotRecommendation {
  config: DrillConfig;
  reason: string;
  focusLabel: string;
}

/**
 * Analyzes recent drill history to generate a targeted 3-minute (180s) "Fix My Weak Spot" drill.
 */
export function recommendWeakSpotDrill(
  history: readonly DrillHistoryEntry[],
  currentConfig: DrillConfig
): WeakSpotRecommendation {
  const recent = history
    .filter((h) => h.keyMode === currentConfig.keyMode)
    .slice(0, 20);

  if (recent.length === 0) {
    return {
      focusLabel: 'Baseline Calibration Drill',
      reason: 'No history yet for this keymode — run a 3-minute balanced warmup to establish your baseline.',
      config: {
        ...currentConfig,
        trainingMode: 'timed',
        patternType: 'weighted_mix',
        lengthUnit: 'seconds',
        lengthSeconds: 180,
        bpm: Math.max(90, Math.min(140, currentConfig.bpm)),
        subdivision: 8,
        holdRatio: 0.15,
        handBias: 0,
        seed: `weakspot-baseline-${Date.now() % 10000}`,
      },
    };
  }

  const avgBpm = Math.round(
    recent.reduce((sum, h) => sum + (h.peakBpmReached || h.bpm), 0) / recent.length
  );

  // 1. Check high LN drop rate
  const lnRuns = recent.filter((h) => typeof h.lnDropRatePct === 'number' && h.lnDropRatePct > 0);
  if (lnRuns.length > 0) {
    const avgDrop = lnRuns.reduce((s, h) => s + (h.lnDropRatePct ?? 0), 0) / lnRuns.length;
    if (avgDrop >= 12) {
      return {
        focusLabel: 'LN Release Control',
        reason: `Your average LN drop rate is ${avgDrop.toFixed(1)}%. Targeting Inverse LN & release timing at ${Math.max(85, avgBpm - 10)} BPM.`,
        config: {
          ...currentConfig,
          trainingMode: 'timed',
          patternType: 'inverse_ln',
          lengthUnit: 'seconds',
          lengthSeconds: 180,
          bpm: Math.max(85, avgBpm - 10),
          subdivision: 8,
          holdRatio: 0.6,
          seed: `weakspot-ln-${Date.now() % 10000}`,
        },
      };
    }
  }

  // 2. Check high chord-sync spread
  const chordRuns = recent.filter(
    (h) => typeof h.chordAvgSpreadMs === 'number' && h.chordAvgSpreadMs > 0
  );
  if (chordRuns.length > 0) {
    const avgSpread =
      chordRuns.reduce((s, h) => s + (h.chordAvgSpreadMs ?? 0), 0) / chordRuns.length;
    if (avgSpread >= 18) {
      return {
        focusLabel: 'Chord Synchronization',
        reason: `Average chord spread is ${avgSpread.toFixed(1)} ms. Practicing Chordjacks slightly slower to tighten multi-finger sync.`,
        config: {
          ...currentConfig,
          trainingMode: 'timed',
          patternType: 'chordjacks',
          lengthUnit: 'seconds',
          lengthSeconds: 180,
          bpm: Math.max(85, avgBpm - 8),
          subdivision: 8,
          holdRatio: 0,
          seed: `weakspot-chord-${Date.now() % 10000}`,
        },
      };
    }
  }

  // 3. Find lowest-accuracy pattern
  const byPattern = new Map<PatternType, { sum: number; count: number; avgBpm: number }>();
  for (const h of recent) {
    const prev = byPattern.get(h.patternType);
    if (!prev) {
      byPattern.set(h.patternType, { sum: h.accuracy, count: 1, avgBpm: h.bpm });
    } else {
      prev.sum += h.accuracy;
      prev.count += 1;
      prev.avgBpm += h.bpm;
    }
  }

  let worstPattern: PatternType = 'streams';
  let worstAcc = Infinity;
  let worstBpm = avgBpm;
  for (const [pattern, stats] of byPattern.entries()) {
    const avg = stats.sum / stats.count;
    if (avg < worstAcc) {
      worstAcc = avg;
      worstPattern = pattern;
      worstBpm = Math.round(stats.avgBpm / stats.count);
    }
  }

  const targetBpm = worstAcc < 92 ? Math.max(80, worstBpm - 10) : Math.min(240, worstBpm + 5);
  return {
    focusLabel: getPatternLabel(worstPattern),
    reason:
      worstAcc < 92
        ? `${getPatternLabel(worstPattern)} averaged ${worstAcc.toFixed(1)}% accuracy. Slowing down by 10 BPM to build clean muscle memory.`
        : `${getPatternLabel(worstPattern)} is your lowest pattern (${worstAcc.toFixed(1)}%). Pushing +5 BPM for speed control.`,
    config: {
      ...currentConfig,
      trainingMode: 'timed',
      patternType: worstPattern,
      lengthUnit: 'seconds',
      lengthSeconds: 180,
      bpm: targetBpm,
      seed: `weakspot-${worstPattern}-${Date.now() % 10000}`,
    },
  };
}
