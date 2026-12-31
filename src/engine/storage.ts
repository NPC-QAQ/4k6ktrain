import {
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_DRILL_CONFIG,
  DEFAULT_GAMEPLAY_SETTINGS,
  DEFAULT_KEYBINDS,
  DEFAULT_PATTERN_WEIGHTS,
  DEFAULT_VISUAL_SETTINGS,
  type DrillHistoryEntry,
  type DrillResult,
  type KeyMode,
  type PatternType,
  type PersistedSettings,
} from '../types/index.ts';

const SETTINGS_KEY = 'vsrg_trainer_v1_settings';
const HISTORY_KEY = 'vsrg_trainer_v1_history';
const MAX_HISTORY_ENTRIES = 100;
const CURRENT_VERSION = 1;

export function getDefaultPersistedSettings(): PersistedSettings {
  return {
    version: CURRENT_VERSION,
    keybinds: {
      '4K': [...DEFAULT_KEYBINDS['4K']] as [string, string, string, string],
      '6K': [...DEFAULT_KEYBINDS['6K']] as [string, string, string, string, string, string],
    },
    audio: { ...DEFAULT_AUDIO_SETTINGS },
    visual: { ...DEFAULT_VISUAL_SETTINGS },
    gameplay: { ...DEFAULT_GAMEPLAY_SETTINGS },
    drillConfig: {
      ...DEFAULT_DRILL_CONFIG,
      patternWeights: { ...DEFAULT_PATTERN_WEIGHTS },
    },
  };
}

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function loadPersistedSettings(): PersistedSettings {
  const fallback = getDefaultPersistedSettings();
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedSettings>;
    const rawVisual = (parsed.visual ?? {}) as Partial<PersistedSettings['visual']>;
    const visual: PersistedSettings['visual'] = {
      ...fallback.visual,
      ...rawVisual,
      autoResize:
        typeof rawVisual.autoResize === 'boolean'
          ? rawVisual.autoResize
          : fallback.visual.autoResize,
      scrollWindowMs: clampNum(rawVisual.scrollWindowMs, 300, 1200, fallback.visual.scrollWindowMs),
      playfieldScale: clampNum(rawVisual.playfieldScale, 0.5, 1.6, fallback.visual.playfieldScale),
      laneWidthPx: clampNum(rawVisual.laneWidthPx, 36, 180, fallback.visual.laneWidthPx),
      receptorPositionPct: clampNum(
        rawVisual.receptorPositionPct,
        55,
        95,
        fallback.visual.receptorPositionPct
      ),
      playingBarHeightPx: clampNum(
        rawVisual.playingBarHeightPx,
        8,
        36,
        fallback.visual.playingBarHeightPx
      ),
      playingBarLineThicknessPx: clampNum(
        rawVisual.playingBarLineThicknessPx,
        1,
        8,
        fallback.visual.playingBarLineThicknessPx
      ),
      playingBarOpacity: clampNum(
        rawVisual.playingBarOpacity,
        0.2,
        1.0,
        fallback.visual.playingBarOpacity
      ),
      lanePaddingPx: clampNum(rawVisual.lanePaddingPx, 0, 12, fallback.visual.lanePaddingPx),
      laneCoverPct: clampNum(rawVisual.laneCoverPct, 0, 60, fallback.visual.laneCoverPct),
    };
    return {
      version: CURRENT_VERSION,
      keybinds: {
        '4K':
          Array.isArray(parsed.keybinds?.['4K']) && parsed.keybinds['4K'].length === 4
            ? (parsed.keybinds['4K'] as [string, string, string, string])
            : fallback.keybinds['4K'],
        '6K':
          Array.isArray(parsed.keybinds?.['6K']) && parsed.keybinds['6K'].length === 6
            ? (parsed.keybinds['6K'] as [string, string, string, string, string, string])
            : fallback.keybinds['6K'],
      },
      audio: { ...fallback.audio, ...(parsed.audio ?? {}) },
      visual,
      gameplay: { ...fallback.gameplay, ...(parsed.gameplay ?? {}) },
      drillConfig: {
        ...fallback.drillConfig,
        ...(parsed.drillConfig ?? {}),
        patternWeights: {
          ...fallback.drillConfig.patternWeights,
          ...(parsed.drillConfig?.patternWeights ?? {}),
        },
      },
    };
  } catch {
    return fallback;
  }
}

export function savePersistedSettings(settings: PersistedSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota errors
  }
}

export function loadDrillHistory(): DrillHistoryEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DrillHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function appendDrillHistory(
  existing: readonly DrillHistoryEntry[],
  result: DrillResult
): DrillHistoryEntry[] {
  const entry: DrillHistoryEntry = {
    id: result.id,
    timestamp: result.timestamp,
    trainingMode: result.trainingMode,
    keyMode: result.keyMode,
    patternType: result.patternType,
    bpm: result.bpm,
    peakBpmReached: result.peakBpmReached,
    subdivision: result.subdivision,
    holdRatio: result.holdRatio,
    mirror: result.mirror,
    seed: result.seed,
    accuracy: result.accuracy,
    grade: result.grade,
    unstableRate: result.unstableRate,
    meanOffsetMs: result.meanOffsetMs,
    maxCombo: result.maxCombo,
    configSnapshot: {
      ...result.configSnapshot,
      patternWeights: { ...result.configSnapshot.patternWeights },
    },
  };
  const next = [entry, ...existing].slice(0, MAX_HISTORY_ENTRIES);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function clearDrillHistory(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(HISTORY_KEY);
  } catch {
    // Ignore
  }
}

export interface PersonalBests {
  bestAccuracy: number | null;
  maxBpm: number | null;
  totalRuns: number;
}

export function computePersonalBests(
  history: readonly DrillHistoryEntry[],
  keyModeFilter: KeyMode | 'all',
  patternFilter: PatternType | 'all'
): PersonalBests {
  const filtered = history.filter((h) => {
    if (keyModeFilter !== 'all' && h.keyMode !== keyModeFilter) return false;
    if (patternFilter !== 'all' && h.patternType !== patternFilter) return false;
    return true;
  });
  if (filtered.length === 0) {
    return { bestAccuracy: null, maxBpm: null, totalRuns: 0 };
  }
  let bestAccuracy = 0;
  let maxBpm = 0;
  for (const h of filtered) {
    if (h.accuracy > bestAccuracy) bestAccuracy = h.accuracy;
    if (h.peakBpmReached > maxBpm) maxBpm = h.peakBpmReached;
  }
  return {
    bestAccuracy,
    maxBpm,
    totalRuns: filtered.length,
  };
}
