import {
  BUILT_IN_PLAYLISTS,
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_CUSTOM_LANE_COLORS,
  DEFAULT_CUSTOM_WINDOWS,
  DEFAULT_DRILL_CONFIG,
  DEFAULT_GAMEPAD_BINDS,
  DEFAULT_GAMEPLAY_SETTINGS,
  DEFAULT_KEYBINDS,
  DEFAULT_PATTERN_WEIGHTS,
  DEFAULT_VISUAL_SETTINGS,
  type DrillHistoryEntry,
  type DrillResult,
  type KeyMode,
  type PatternType,
  type PersistedSettings,
  type WarmupPlaylist,
} from '../types/index.ts';

const SETTINGS_KEY = 'vsrg_trainer_v1_settings';
const HISTORY_KEY = 'vsrg_trainer_v1_history';
const PLAYLISTS_KEY = 'vsrg_trainer_v1_playlists';
const DAN_CLEARS_KEY = 'vsrg_trainer_v1_dan_clears';
const MAX_HISTORY_ENTRIES = 250;
const CURRENT_VERSION = 4;

export function getDefaultPersistedSettings(): PersistedSettings {
  return {
    version: CURRENT_VERSION,
    keybinds: {
      '4K': [...DEFAULT_KEYBINDS['4K']] as [string, string, string, string],
      '6K': [...DEFAULT_KEYBINDS['6K']] as [string, string, string, string, string, string],
    },
    gamepadBinds: {
      '4K': [...DEFAULT_GAMEPAD_BINDS['4K']] as [number, number, number, number],
      '6K': [...DEFAULT_GAMEPAD_BINDS['6K']] as [number, number, number, number, number, number],
    },
    audio: { ...DEFAULT_AUDIO_SETTINGS },
    visual: {
      ...DEFAULT_VISUAL_SETTINGS,
      customLaneColors: {
        '4K': [...DEFAULT_CUSTOM_LANE_COLORS['4K']] as [string, string, string, string],
        '6K': [...DEFAULT_CUSTOM_LANE_COLORS['6K']] as [string, string, string, string, string, string],
      },
    },
    gameplay: {
      ...DEFAULT_GAMEPLAY_SETTINGS,
      customWindows: { ...DEFAULT_CUSTOM_WINDOWS },
    },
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
    const rawAudio = (parsed.audio ?? {}) as Partial<PersistedSettings['audio']>;
    const rawGameplay = (parsed.gameplay ?? {}) as Partial<PersistedSettings['gameplay']>;
    const rawDrill = (parsed.drillConfig ?? {}) as Partial<PersistedSettings['drillConfig']>;

    const visual: PersistedSettings['visual'] = {
      ...fallback.visual,
      ...rawVisual,
      autoResize:
        typeof rawVisual.autoResize === 'boolean'
          ? rawVisual.autoResize
          : fallback.visual.autoResize,
      showKpsOverlay:
        typeof rawVisual.showKpsOverlay === 'boolean'
          ? rawVisual.showKpsOverlay
          : fallback.visual.showKpsOverlay,
      readingMod:
        rawVisual.readingMod === 'fade_in' || rawVisual.readingMod === 'fade_out'
          ? rawVisual.readingMod
          : 'none',
      scrollMode: rawVisual.scrollMode === 'bpm_linked' ? 'bpm_linked' : 'constant',
      hitPositionGhosts:
        typeof rawVisual.hitPositionGhosts === 'boolean'
          ? rawVisual.hitPositionGhosts
          : fallback.visual.hitPositionGhosts,
      visualOffsetMs: clampNum(rawVisual.visualOffsetMs, -100, 100, fallback.visual.visualOffsetMs),
      eyeAnchorEnabled:
        typeof rawVisual.eyeAnchorEnabled === 'boolean'
          ? rawVisual.eyeAnchorEnabled
          : fallback.visual.eyeAnchorEnabled,
      eyeAnchorPct: clampNum(rawVisual.eyeAnchorPct, 15, 65, fallback.visual.eyeAnchorPct),
      eyeAnchorOpacity: clampNum(
        rawVisual.eyeAnchorOpacity,
        0.1,
        0.9,
        fallback.visual.eyeAnchorOpacity
      ),
      earlyLateReceptorFlash:
        typeof rawVisual.earlyLateReceptorFlash === 'boolean'
          ? rawVisual.earlyLateReceptorFlash
          : fallback.visual.earlyLateReceptorFlash,
      zenMode:
        typeof rawVisual.zenMode === 'boolean'
          ? rawVisual.zenMode
          : fallback.visual.zenMode,
      noteColorMode: rawVisual.noteColorMode === 'snap' ? 'snap' : 'lane',
      laneColorPreset:
        rawVisual.laneColorPreset &&
        ['classic', 'o2jam', 'quaver', 'cyber', 'custom'].includes(rawVisual.laneColorPreset)
          ? rawVisual.laneColorPreset
          : fallback.visual.laneColorPreset,
      customLaneColors: {
        '4K':
          Array.isArray(rawVisual.customLaneColors?.['4K']) &&
          rawVisual.customLaneColors['4K'].length === 4
            ? (rawVisual.customLaneColors['4K'] as [string, string, string, string])
            : fallback.visual.customLaneColors['4K'],
        '6K':
          Array.isArray(rawVisual.customLaneColors?.['6K']) &&
          rawVisual.customLaneColors['6K'].length === 6
            ? (rawVisual.customLaneColors['6K'] as [string, string, string, string, string, string])
            : fallback.visual.customLaneColors['6K'],
      },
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

    const audio: PersistedSettings['audio'] = {
      ...fallback.audio,
      ...rawAudio,
      lnReleaseTickEnabled:
        typeof rawAudio.lnReleaseTickEnabled === 'boolean'
          ? rawAudio.lnReleaseTickEnabled
          : fallback.audio.lnReleaseTickEnabled,
      lnReleaseTickVolume: clampNum(
        rawAudio.lnReleaseTickVolume,
        0,
        1,
        fallback.audio.lnReleaseTickVolume
      ),
    };

    const gameplay: PersistedSettings['gameplay'] = {
      ...fallback.gameplay,
      ...rawGameplay,
      ghostTapping:
        typeof rawGameplay.ghostTapping === 'boolean'
          ? rawGameplay.ghostTapping
          : fallback.gameplay.ghostTapping,
      customWindows: {
        marvelous: clampNum(
          rawGameplay.customWindows?.marvelous,
          5,
          80,
          fallback.gameplay.customWindows.marvelous
        ),
        perfect: clampNum(
          rawGameplay.customWindows?.perfect,
          10,
          120,
          fallback.gameplay.customWindows.perfect
        ),
        great: clampNum(
          rawGameplay.customWindows?.great,
          20,
          180,
          fallback.gameplay.customWindows.great
        ),
        good: clampNum(
          rawGameplay.customWindows?.good,
          30,
          240,
          fallback.gameplay.customWindows.good
        ),
        bad: clampNum(
          rawGameplay.customWindows?.bad,
          40,
          300,
          fallback.gameplay.customWindows.bad
        ),
      },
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
      gamepadBinds: {
        '4K':
          Array.isArray(parsed.gamepadBinds?.['4K']) && parsed.gamepadBinds['4K'].length === 4
            ? (parsed.gamepadBinds['4K'] as [number, number, number, number])
            : fallback.gamepadBinds['4K'],
        '6K':
          Array.isArray(parsed.gamepadBinds?.['6K']) && parsed.gamepadBinds['6K'].length === 6
            ? (parsed.gamepadBinds['6K'] as [number, number, number, number, number, number])
            : fallback.gamepadBinds['6K'],
      },
      audio,
      visual,
      gameplay,
      drillConfig: {
        ...fallback.drillConfig,
        ...rawDrill,
        handBias: clampNum(rawDrill.handBias, -100, 100, fallback.drillConfig.handBias),
        accuracyFloorPct: clampNum(
          rawDrill.accuracyFloorPct,
          85,
          99,
          fallback.drillConfig.accuracyFloorPct
        ),
        autoRestartOnFail:
          typeof rawDrill.autoRestartOnFail === 'boolean'
            ? rawDrill.autoRestartOnFail
            : fallback.drillConfig.autoRestartOnFail,
        adaptiveMinBpm: clampNum(
          rawDrill.adaptiveMinBpm,
          60,
          240,
          fallback.drillConfig.adaptiveMinBpm
        ),
        adaptiveMaxBpm: clampNum(
          rawDrill.adaptiveMaxBpm,
          80,
          260,
          fallback.drillConfig.adaptiveMaxBpm
        ),
        hiitBurstBars: clampNum(
          rawDrill.hiitBurstBars,
          4,
          16,
          fallback.drillConfig.hiitBurstBars
        ),
        hiitRecoveryBars: clampNum(
          rawDrill.hiitRecoveryBars,
          1,
          4,
          fallback.drillConfig.hiitRecoveryBars
        ),
        hiitSets: clampNum(rawDrill.hiitSets, 4, 16, fallback.drillConfig.hiitSets),
        burstLadderNotes: rawDrill.burstLadderNotes === 32 ? 32 : 16,
        burstLadderStepBpm: clampNum(
          rawDrill.burstLadderStepBpm,
          2,
          5,
          fallback.drillConfig.burstLadderStepBpm
        ),
        antiMindblock:
          typeof rawDrill.antiMindblock === 'boolean'
            ? rawDrill.antiMindblock
            : fallback.drillConfig.antiMindblock,
        anchorHand:
          rawDrill.anchorHand === 'left' || rawDrill.anchorHand === 'right'
            ? rawDrill.anchorHand
            : 'alternating',
        patternWeights: {
          ...fallback.drillConfig.patternWeights,
          ...(rawDrill.patternWeights ?? {}),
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

export function saveDrillHistory(entries: readonly DrillHistoryEntry[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, MAX_HISTORY_ENTRIES)));
  } catch {
    // Ignore quota errors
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
    chartTitle: result.chartTitle,
    rate: result.rate,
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
    peakNps: result.peakNps,
    chordAvgSpreadMs: result.chordSync?.avgSpreadMs,
    lnDropRatePct: result.lnSplit?.lnDropRatePct,
    failed: result.failed,
    configSnapshot: {
      ...result.configSnapshot,
      patternWeights: { ...result.configSnapshot.patternWeights },
    },
  };
  const next = [entry, ...existing].slice(0, MAX_HISTORY_ENTRIES);
  saveDrillHistory(next);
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

export function loadPlaylists(): WarmupPlaylist[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return BUILT_IN_PLAYLISTS.map((p) => ({ ...p, stages: p.stages.map((s) => ({ ...s })) }));
  }
  try {
    const raw = window.localStorage.getItem(PLAYLISTS_KEY);
    const custom: WarmupPlaylist[] = raw ? JSON.parse(raw) : [];
    const safeCustom = Array.isArray(custom) ? custom.filter((p) => !p.builtIn) : [];
    return [
      ...BUILT_IN_PLAYLISTS.map((p) => ({ ...p, stages: p.stages.map((s) => ({ ...s })) })),
      ...safeCustom,
    ];
  } catch {
    return BUILT_IN_PLAYLISTS.map((p) => ({ ...p, stages: p.stages.map((s) => ({ ...s })) }));
  }
}

export function saveCustomPlaylists(allPlaylists: readonly WarmupPlaylist[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const customOnly = allPlaylists.filter((p) => !p.builtIn);
    window.localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(customOnly));
  } catch {
    // Ignore quota errors
  }
}

export interface DanClearRecord {
  clearedAt: number;
  bestAccuracy: number;
}

export function loadDanClears(): Record<string, DanClearRecord> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(DAN_CLEARS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, DanClearRecord>) : {};
  } catch {
    return {};
  }
}

export function recordDanClear(
  existing: Record<string, DanClearRecord>,
  danId: string,
  accuracy: number
): Record<string, DanClearRecord> {
  const prev = existing[danId];
  const next: Record<string, DanClearRecord> = {
    ...existing,
    [danId]: {
      clearedAt: Date.now(),
      bestAccuracy: prev ? Math.max(prev.bestAccuracy, accuracy) : accuracy,
    },
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(DAN_CLEARS_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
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
