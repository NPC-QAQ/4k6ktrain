import type { DrillConfig, WarmupPlaylist } from '../types/index.ts';

export type ChallengePayload =
  | { kind: 'drill'; config: DrillConfig }
  | { kind: 'playlist'; playlist: WarmupPlaylist };

const CODE_PREFIX = 'VSRG1:';

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64url: string): string {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeChallengeCode(payload: ChallengePayload): string {
  const json = JSON.stringify(payload);
  return `${CODE_PREFIX}${toBase64Url(json)}`;
}

export function decodeChallengeCode(
  code: string
): { ok: true; payload: ChallengePayload } | { ok: false; error: string } {
  const trimmed = code.trim();
  if (!trimmed.startsWith(CODE_PREFIX)) {
    return { ok: false, error: 'Invalid code prefix (expected VSRG1:...).' };
  }
  try {
    const json = fromBase64Url(trimmed.slice(CODE_PREFIX.length));
    const parsed = JSON.parse(json) as Partial<ChallengePayload>;
    if (parsed.kind === 'drill' && parsed.config && typeof parsed.config === 'object') {
      const cfg = parsed.config as Partial<DrillConfig>;
      if (
        (cfg.keyMode === '4K' || cfg.keyMode === '6K') &&
        typeof cfg.bpm === 'number' &&
        typeof cfg.seed === 'string' &&
        typeof cfg.patternType === 'string'
      ) {
        return { ok: true, payload: { kind: 'drill', config: parsed.config as DrillConfig } };
      }
      return { ok: false, error: 'Challenge drill payload is missing required fields.' };
    }
    if (parsed.kind === 'playlist' && parsed.playlist && typeof parsed.playlist === 'object') {
      const pl = parsed.playlist as Partial<WarmupPlaylist>;
      if (
        typeof pl.name === 'string' &&
        (pl.keyMode === '4K' || pl.keyMode === '6K') &&
        Array.isArray(pl.stages) &&
        pl.stages.length > 0
      ) {
        return {
          ok: true,
          payload: { kind: 'playlist', playlist: parsed.playlist as WarmupPlaylist },
        };
      }
      return { ok: false, error: 'Challenge playlist payload is invalid.' };
    }
    return { ok: false, error: 'Unknown challenge code payload kind.' };
  } catch {
    return { ok: false, error: 'Corrupted or unreadable challenge code.' };
  }
}
