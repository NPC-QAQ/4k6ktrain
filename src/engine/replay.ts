import type { DrillConfig, HitRecord } from '../types/index.ts';
import { JUDGEMENT_WEIGHTS } from './judgement.ts';

export interface ReplayEvent {
  timeMs: number;
  lane: number;
  type: 'down' | 'up';
}

export interface AccuracyPoint {
  timeMs: number;
  accuracy: number;
}

export interface SavedReplay {
  key: string;
  savedAt: number;
  accuracy: number;
  events: ReplayEvent[];
  accuracyTimeline: AccuracyPoint[];
  configSnapshot: DrillConfig;
}

const REPLAYS_STORAGE_KEY = 'vsrg_trainer_v1_replays';
const MAX_SAVED_REPLAYS = 10;

export function buildReplayKey(params: {
  keyMode: string;
  patternType: string;
  seed: string;
  chartTitle?: string;
  rate?: number;
}): string {
  const base = params.chartTitle
    ? `chart:${params.keyMode}:${params.chartTitle}:${(params.rate ?? 1).toFixed(2)}`
    : `drill:${params.keyMode}:${params.patternType}:${params.seed}`;
  return base.toLowerCase();
}

export function buildAccuracyTimeline(hitLog: readonly HitRecord[]): AccuracyPoint[] {
  const points: AccuracyPoint[] = [];
  let weighted = 0;
  let total = 0;
  for (const h of hitLog) {
    total += 1;
    weighted += JUDGEMENT_WEIGHTS[h.judgement];
    const acc = (weighted / total) * 100;
    const t = h.actualTimeMs ?? h.targetTimeMs;
    points.push({ timeMs: t, accuracy: Number(acc.toFixed(2)) });
  }
  return points;
}

/**
 * Returns (currentAcc - pbAccAtSongTime), or null if no PB point exists yet at songTimeMs.
 */
export function computePbPaceDelta(
  currentAccuracy: number,
  songTimeMs: number,
  pbTimeline: readonly AccuracyPoint[] | null | undefined
): number | null {
  if (!pbTimeline || pbTimeline.length === 0) return null;
  let latest: AccuracyPoint | null = null;
  for (let i = 0; i < pbTimeline.length; i++) {
    if (pbTimeline[i].timeMs <= songTimeMs) {
      latest = pbTimeline[i];
    } else {
      break;
    }
  }
  if (!latest) return null;
  return Number((currentAccuracy - latest.accuracy).toFixed(2));
}

export function serializeReplay(replay: SavedReplay): string {
  return JSON.stringify(replay);
}

export function deserializeReplay(raw: string): SavedReplay | null {
  try {
    const parsed = JSON.parse(raw) as Partial<SavedReplay>;
    if (
      typeof parsed.key === 'string' &&
      typeof parsed.accuracy === 'number' &&
      Array.isArray(parsed.events) &&
      Array.isArray(parsed.accuracyTimeline) &&
      parsed.configSnapshot
    ) {
      return parsed as SavedReplay;
    }
    return null;
  } catch {
    return null;
  }
}

export function loadAllPbReplays(): Record<string, SavedReplay> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(REPLAYS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, SavedReplay>) : {};
  } catch {
    return {};
  }
}

export function loadPbReplay(key: string): SavedReplay | null {
  const all = loadAllPbReplays();
  return all[key] ?? null;
}

export function savePbReplayIfBetter(replay: SavedReplay): boolean {
  const all = loadAllPbReplays();
  const existing = all[replay.key];
  if (existing && existing.accuracy >= replay.accuracy) return false;

  all[replay.key] = {
    ...replay,
    // Keep storage lean: cap events to 4000
    events: replay.events.slice(0, 4000),
    accuracyTimeline: replay.accuracyTimeline.filter(
      (_, i, arr) => i === arr.length - 1 || i % Math.max(1, Math.floor(arr.length / 200)) === 0
    ),
  };

  // Prune oldest beyond MAX_SAVED_REPLAYS
  const keys = Object.keys(all).sort((a, b) => (all[b].savedAt ?? 0) - (all[a].savedAt ?? 0));
  for (let i = MAX_SAVED_REPLAYS; i < keys.length; i++) {
    delete all[keys[i]];
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(REPLAYS_STORAGE_KEY, JSON.stringify(all));
    } catch {
      // Ignore quota errors
    }
  }
  return true;
}
