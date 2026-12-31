/**
 * Converts between familiar VSRG scroll-speed metrics and internal scrollWindowMs.
 */

export const OSU_MANIA_BASE_MS = 13720;
export const BMS_GN_MS_FACTOR = 1.667;
export const DEFAULT_REFERENCE_SCROLL_SPAN_PX = 600;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function osuSpeedToScrollWindowMs(speed: number): number {
  const safeSpeed = clamp(Number.isFinite(speed) ? speed : 25, 1, 40);
  return clamp(Math.round(OSU_MANIA_BASE_MS / safeSpeed), 300, 1200);
}

export function scrollWindowMsToOsuSpeed(scrollWindowMs: number): number {
  const safeMs = clamp(Number.isFinite(scrollWindowMs) ? scrollWindowMs : 550, 300, 1200);
  return Number(clamp(OSU_MANIA_BASE_MS / safeMs, 1, 40).toFixed(1));
}

export function cmodToScrollWindowMs(
  cmod: number,
  scrollSpanPx: number = DEFAULT_REFERENCE_SCROLL_SPAN_PX
): number {
  const safeCmod = clamp(Number.isFinite(cmod) ? cmod : 700, 300, 1200);
  const safeSpan = Math.max(120, Number.isFinite(scrollSpanPx) ? scrollSpanPx : DEFAULT_REFERENCE_SCROLL_SPAN_PX);
  return clamp(Math.round((safeSpan / safeCmod) * 1000), 300, 1200);
}

export function scrollWindowMsToCmod(
  scrollWindowMs: number,
  scrollSpanPx: number = DEFAULT_REFERENCE_SCROLL_SPAN_PX
): number {
  const safeMs = clamp(Number.isFinite(scrollWindowMs) ? scrollWindowMs : 550, 300, 1200);
  const safeSpan = Math.max(120, Number.isFinite(scrollSpanPx) ? scrollSpanPx : DEFAULT_REFERENCE_SCROLL_SPAN_PX);
  return Math.round(clamp((safeSpan / safeMs) * 1000, 250, 2000));
}

export function bmsGnToScrollWindowMs(greenNumber: number): number {
  const safeGn = clamp(Number.isFinite(greenNumber) ? greenNumber : 330, 150, 600);
  return clamp(Math.round(safeGn * BMS_GN_MS_FACTOR), 300, 1200);
}

export function scrollWindowMsToBmsGn(scrollWindowMs: number): number {
  const safeMs = clamp(Number.isFinite(scrollWindowMs) ? scrollWindowMs : 550, 300, 1200);
  return Math.round(clamp(safeMs / BMS_GN_MS_FACTOR, 150, 720));
}

export interface AutoOffsetRecommendation {
  deltaMs: number;
  suggestedAudioOffsetMs: number;
  reason: string;
}

/**
 * Recommends a 1-click audio offset adjustment when a run has sufficient clean data.
 * Thresholds: >= 150 judged hits, |meanOffsetMs| >= 4, and UR < 220.
 */
export function computeAutoOffsetRecommendation(params: {
  judgedHitCount: number;
  meanOffsetMs: number;
  unstableRate: number;
  currentAudioOffsetMs: number;
}): AutoOffsetRecommendation | null {
  const { judgedHitCount, meanOffsetMs, unstableRate, currentAudioOffsetMs } = params;
  if (judgedHitCount < 150) return null;
  if (!Number.isFinite(meanOffsetMs) || Math.abs(meanOffsetMs) < 4) return null;
  if (!Number.isFinite(unstableRate) || unstableRate >= 220) return null;

  const deltaMs = Math.round(meanOffsetMs);
  if (deltaMs === 0) return null;
  const suggestedAudioOffsetMs = clamp(Math.round(currentAudioOffsetMs + deltaMs), -200, 200);
  if (suggestedAudioOffsetMs === Math.round(currentAudioOffsetMs)) return null;

  const sign = deltaMs > 0 ? '+' : '';
  const biasLabel = deltaMs > 0 ? 'late' : 'early';
  return {
    deltaMs,
    suggestedAudioOffsetMs,
    reason: `Consistent ${biasLabel} bias (${sign}${meanOffsetMs.toFixed(1)} ms across ${judgedHitCount} hits, UR ${Math.round(unstableRate)})`,
  };
}
