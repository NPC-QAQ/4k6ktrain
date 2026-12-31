import {
  DEFAULT_KEYBINDS,
  type KeybindsConfig,
  type NoteStyle,
} from '../types/index.ts';

const PROFILES_KEY = 'vsrg_trainer_v1_profiles';

export interface HardwareProfile {
  id: string;
  name: string;
  keybinds: KeybindsConfig;
  audioOffsetMs: number;
  visualOffsetMs: number;
  scrollWindowMs: number;
  autoResize: boolean;
  playfieldScale: number;
  laneWidthPx: number;
  receptorPositionPct: number;
  noteStyle: NoteStyle;
}

export interface ProfilesStore {
  activeProfileId: string;
  profiles: HardwareProfile[];
}

export interface CurrentHardwareSnapshot {
  keybinds: KeybindsConfig;
  audioOffsetMs: number;
  visualOffsetMs: number;
  scrollWindowMs: number;
  autoResize: boolean;
  playfieldScale: number;
  laneWidthPx: number;
  receptorPositionPct: number;
  noteStyle: NoteStyle;
}

function cloneKeybinds(kb: KeybindsConfig): KeybindsConfig {
  return {
    '4K': [...kb['4K']] as [string, string, string, string],
    '6K': [...kb['6K']] as [string, string, string, string, string, string],
  };
}

export function getDefaultProfilesStore(): ProfilesStore {
  return {
    activeProfileId: 'profile-desktop-4k',
    profiles: [
      {
        id: 'profile-desktop-4k',
        name: 'Desktop 4K',
        keybinds: cloneKeybinds(DEFAULT_KEYBINDS),
        audioOffsetMs: 0,
        visualOffsetMs: 0,
        scrollWindowMs: 525,
        autoResize: true,
        playfieldScale: 1.0,
        laneWidthPx: 72,
        receptorPositionPct: 84,
        noteStyle: 'bars',
      },
      {
        id: 'profile-laptop',
        name: 'Laptop',
        keybinds: cloneKeybinds(DEFAULT_KEYBINDS),
        audioOffsetMs: -8,
        visualOffsetMs: 0,
        scrollWindowMs: 575,
        autoResize: true,
        playfieldScale: 0.96,
        laneWidthPx: 64,
        receptorPositionPct: 85,
        noteStyle: 'bars',
      },
      {
        id: 'profile-mobile-tablet',
        name: 'Mobile / Tablet',
        keybinds: cloneKeybinds(DEFAULT_KEYBINDS),
        audioOffsetMs: 12,
        visualOffsetMs: 0,
        scrollWindowMs: 650,
        autoResize: true,
        playfieldScale: 1.05,
        laneWidthPx: 68,
        receptorPositionPct: 82,
        noteStyle: 'bars',
      },
    ],
  };
}

function isValidNoteStyle(value: unknown): value is NoteStyle {
  return value === 'bars' || value === 'circles' || value === 'arrows';
}

function clamp(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function sanitizeProfile(raw: unknown): HardwareProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' && obj.name.trim().length > 0 ? obj.name.trim() : null;
  if (!name) return null;
  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id.trim()
      : `profile-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const rawKb = (obj.keybinds ?? {}) as Record<string, unknown>;
  const kb4 =
    Array.isArray(rawKb['4K']) && rawKb['4K'].length === 4 && rawKb['4K'].every((k) => typeof k === 'string')
      ? ([...rawKb['4K']] as [string, string, string, string])
      : ([...DEFAULT_KEYBINDS['4K']] as [string, string, string, string]);
  const kb6 =
    Array.isArray(rawKb['6K']) && rawKb['6K'].length === 6 && rawKb['6K'].every((k) => typeof k === 'string')
      ? ([...rawKb['6K']] as [string, string, string, string, string, string])
      : ([...DEFAULT_KEYBINDS['6K']] as [string, string, string, string, string, string]);

  return {
    id,
    name,
    keybinds: { '4K': kb4, '6K': kb6 },
    audioOffsetMs: clamp(obj.audioOffsetMs, -200, 200, 0),
    visualOffsetMs: clamp(obj.visualOffsetMs, -100, 100, 0),
    scrollWindowMs: clamp(obj.scrollWindowMs, 300, 1200, 550),
    autoResize: typeof obj.autoResize === 'boolean' ? obj.autoResize : true,
    playfieldScale: clamp(obj.playfieldScale, 0.5, 1.6, 1.0),
    laneWidthPx: clamp(obj.laneWidthPx, 36, 180, 68),
    receptorPositionPct: clamp(obj.receptorPositionPct, 55, 95, 84),
    noteStyle: isValidNoteStyle(obj.noteStyle) ? obj.noteStyle : 'bars',
  };
}

export function loadProfilesStore(): ProfilesStore {
  const fallback = getDefaultProfilesStore();
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(PROFILES_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ProfilesStore>;
    const profiles = Array.isArray(parsed.profiles)
      ? parsed.profiles.map(sanitizeProfile).filter((p): p is HardwareProfile => p !== null)
      : [];
    if (profiles.length === 0) return fallback;
    const activeExists = profiles.some((p) => p.id === parsed.activeProfileId);
    return {
      activeProfileId: activeExists ? (parsed.activeProfileId as string) : profiles[0].id,
      profiles,
    };
  } catch {
    return fallback;
  }
}

export function saveProfilesStore(store: ProfilesStore): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(PROFILES_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota errors
  }
}

export function createProfileFromCurrent(
  name: string,
  current: CurrentHardwareSnapshot
): HardwareProfile {
  const trimmed = name.trim() || 'New Profile';
  return {
    id: `profile-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: trimmed,
    keybinds: cloneKeybinds(current.keybinds),
    audioOffsetMs: current.audioOffsetMs,
    visualOffsetMs: current.visualOffsetMs,
    scrollWindowMs: current.scrollWindowMs,
    autoResize: current.autoResize,
    playfieldScale: current.playfieldScale,
    laneWidthPx: current.laneWidthPx,
    receptorPositionPct: current.receptorPositionPct,
    noteStyle: current.noteStyle,
  };
}

export function updateProfileWithCurrent(
  store: ProfilesStore,
  id: string,
  current: CurrentHardwareSnapshot
): ProfilesStore {
  return {
    ...store,
    profiles: store.profiles.map((p) =>
      p.id === id
        ? {
            ...p,
            keybinds: cloneKeybinds(current.keybinds),
            audioOffsetMs: current.audioOffsetMs,
            visualOffsetMs: current.visualOffsetMs,
            scrollWindowMs: current.scrollWindowMs,
            autoResize: current.autoResize,
            playfieldScale: current.playfieldScale,
            laneWidthPx: current.laneWidthPx,
            receptorPositionPct: current.receptorPositionPct,
            noteStyle: current.noteStyle,
          }
        : p
    ),
  };
}

export function duplicateProfile(store: ProfilesStore, id: string): ProfilesStore {
  const source = store.profiles.find((p) => p.id === id);
  if (!source) return store;
  const copy: HardwareProfile = {
    ...source,
    id: `profile-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: `${source.name} Copy`,
    keybinds: cloneKeybinds(source.keybinds),
  };
  return {
    activeProfileId: copy.id,
    profiles: [...store.profiles, copy],
  };
}

export function renameProfile(
  store: ProfilesStore,
  id: string,
  newName: string
): ProfilesStore {
  const trimmed = newName.trim();
  if (!trimmed) return store;
  return {
    ...store,
    profiles: store.profiles.map((p) => (p.id === id ? { ...p, name: trimmed } : p)),
  };
}

export function deleteProfile(store: ProfilesStore, id: string): ProfilesStore {
  if (store.profiles.length <= 1) return store;
  const nextProfiles = store.profiles.filter((p) => p.id !== id);
  if (nextProfiles.length === 0) return store;
  const activeProfileId =
    store.activeProfileId === id ? nextProfiles[0].id : store.activeProfileId;
  return {
    activeProfileId,
    profiles: nextProfiles,
  };
}

export function exportProfilesJson(store: ProfilesStore): string {
  return JSON.stringify(
    {
      version: 1,
      activeProfileId: store.activeProfileId,
      profiles: store.profiles,
    },
    null,
    2
  );
}

export function importProfilesJson(
  jsonText: string,
  existing: ProfilesStore
): { ok: true; store: ProfilesStore; importedCount: number } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.profiles)
      ? parsed.profiles
      : null;
    if (!list) {
      return { ok: false, error: 'Invalid profiles JSON format.' };
    }
    const valid = list.map(sanitizeProfile).filter((p): p is HardwareProfile => p !== null);
    if (valid.length === 0) {
      return { ok: false, error: 'No valid profiles found in JSON.' };
    }

    const existingIds = new Set(existing.profiles.map((p) => p.id));
    const merged = [...existing.profiles];
    for (const p of valid) {
      if (existingIds.has(p.id)) {
        const idx = merged.findIndex((m) => m.id === p.id);
        merged[idx] = p;
      } else {
        merged.push(p);
      }
    }
    return {
      ok: true,
      importedCount: valid.length,
      store: {
        activeProfileId: merged.some((m) => m.id === existing.activeProfileId)
          ? existing.activeProfileId
          : merged[0].id,
        profiles: merged,
      },
    };
  } catch {
    return { ok: false, error: 'Failed to parse JSON.' };
  }
}
