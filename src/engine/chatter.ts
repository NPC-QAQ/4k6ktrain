export const DEFAULT_CHATTER_THRESHOLD_MS = 12;

/**
 * Returns true if the time between consecutive presses of the same key indicates switch chatter.
 */
export function isSwitchChatter(
  intervalMs: number,
  thresholdMs = DEFAULT_CHATTER_THRESHOLD_MS
): boolean {
  return Number.isFinite(intervalMs) && intervalMs >= 0 && intervalMs < thresholdMs;
}
