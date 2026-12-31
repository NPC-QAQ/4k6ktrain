import type { DrillHistoryEntry, KeyMode, PatternType } from '../types/index.ts';

export function exportHistoryJson(history: readonly DrillHistoryEntry[]): string {
  return JSON.stringify(
    {
      schema: 'vsrg-trainer-history-v1',
      exportedAt: new Date().toISOString(),
      entries: history,
    },
    null,
    2
  );
}

export function parseAndValidateImportedHistory(
  rawJson: string
): { ok: true; entries: DrillHistoryEntry[] } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawJson);
    const list: unknown[] | null = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { entries?: unknown }).entries)
      ? (parsed as { entries: unknown[] }).entries
      : null;

    if (!list) {
      return { ok: false, error: 'Invalid JSON format: expected an array or { entries: [...] }.' };
    }

    const valid: DrillHistoryEntry[] = [];
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const e = item as Partial<DrillHistoryEntry>;
      if (
        typeof e.id === 'string' &&
        typeof e.timestamp === 'number' &&
        (e.keyMode === '4K' || e.keyMode === '6K') &&
        typeof e.accuracy === 'number' &&
        typeof e.bpm === 'number'
      ) {
        valid.push(e as DrillHistoryEntry);
      }
    }

    if (valid.length === 0) {
      return { ok: false, error: 'No valid drill history entries found in file.' };
    }

    return { ok: true, entries: valid };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to parse JSON.',
    };
  }
}

export interface PatternPersonalBest {
  patternType: PatternType;
  bestAccuracy: number;
  bestUr: number;
  maxBpm: number;
  runs: number;
}

export function computePatternPersonalBests(
  history: readonly DrillHistoryEntry[],
  keyModeFilter: KeyMode | 'all'
): PatternPersonalBest[] {
  const map = new Map<PatternType, PatternPersonalBest>();
  for (const h of history) {
    if (keyModeFilter !== 'all' && h.keyMode !== keyModeFilter) continue;
    const prev = map.get(h.patternType);
    if (!prev) {
      map.set(h.patternType, {
        patternType: h.patternType,
        bestAccuracy: h.accuracy,
        bestUr: h.unstableRate,
        maxBpm: h.peakBpmReached || h.bpm,
        runs: 1,
      });
    } else {
      prev.bestAccuracy = Math.max(prev.bestAccuracy, h.accuracy);
      if (h.unstableRate > 0 && (prev.bestUr === 0 || h.unstableRate < prev.bestUr)) {
        prev.bestUr = h.unstableRate;
      }
      prev.maxBpm = Math.max(prev.maxBpm, h.peakBpmReached || h.bpm);
      prev.runs += 1;
    }
  }
  return Array.from(map.values()).sort((a, b) => b.runs - a.runs);
}
