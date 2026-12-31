import type { KeyMode, PatternType, Subdivision } from '../types/index.ts';

export interface DanStage {
  label: string;
  patternType: PatternType;
  bpm: number;
  subdivision: Subdivision;
  durationSeconds: number;
  holdRatio: number;
  seed: string;
}

export interface DanCourse {
  id: string;
  keyMode: KeyMode;
  level: number; // 1 to 10
  name: string;
  clearAccuracyPct: number; // 96%
  stages: [DanStage, DanStage, DanStage, DanStage];
}

function buildDanCourse(keyMode: KeyMode, level: number): DanCourse {
  const baseBpm = (keyMode === '4K' ? 105 : 95) + (level - 1) * 11;
  const ordinal =
    level === 1 ? '1st' : level === 2 ? '2nd' : level === 3 ? '3rd' : `${level}th`;
  const prefix = `${keyMode.toLowerCase()}-dan-${level}`;
  return {
    id: prefix,
    keyMode,
    level,
    name: `${ordinal} Dan`,
    clearAccuracyPct: 96,
    stages: [
      {
        label: 'Stream',
        patternType: 'streams',
        bpm: baseBpm,
        subdivision: level >= 4 ? 16 : 8,
        durationSeconds: 30,
        holdRatio: 0,
        seed: `${prefix}-s1-stream`,
      },
      {
        label: 'Jumpstream',
        patternType: 'jumpstreams',
        bpm: Math.round(baseBpm * 0.96),
        subdivision: level >= 5 ? 16 : 8,
        durationSeconds: 30,
        holdRatio: 0,
        seed: `${prefix}-s2-js`,
      },
      {
        label: 'Chordjack',
        patternType: 'chordjacks',
        bpm: Math.round(baseBpm * 0.85),
        subdivision: level >= 6 ? 16 : 8,
        durationSeconds: 30,
        holdRatio: 0,
        seed: `${prefix}-s3-cj`,
      },
      {
        label: 'Technical / LN',
        patternType: level >= 7 ? 'inverse_ln' : 'ln_hybrids',
        bpm: Math.round(baseBpm * 0.9),
        subdivision: 8,
        durationSeconds: 30,
        holdRatio: Math.min(0.65, 0.25 + level * 0.04),
        seed: `${prefix}-s4-ln`,
      },
    ],
  };
}

export const DAN_COURSES: DanCourse[] = [
  ...Array.from({ length: 10 }, (_, i) => buildDanCourse('4K', i + 1)),
  ...Array.from({ length: 10 }, (_, i) => buildDanCourse('6K', i + 1)),
];

export function getDanCourses(keyMode: KeyMode): DanCourse[] {
  return DAN_COURSES.filter((c) => c.keyMode === keyMode);
}

export function evaluateDanClear(params: {
  accuracy: number;
  failed: boolean;
  stagesCompleted: number;
  totalStages: number;
  clearAccuracyPct?: number;
}): { cleared: boolean; reason?: string } {
  const threshold = params.clearAccuracyPct ?? 96;
  if (params.failed) {
    return { cleared: false, reason: 'Failed HP bar during course.' };
  }
  if (params.stagesCompleted < params.totalStages) {
    return { cleared: false, reason: 'Course not completed.' };
  }
  if (params.accuracy < threshold) {
    return {
      cleared: false,
      reason: `Accuracy ${params.accuracy.toFixed(2)}% < ${threshold}% required.`,
    };
  }
  return { cleared: true };
}
