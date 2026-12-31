import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYBINDS } from '../../types/index.ts';
import {
  createProfileFromCurrent,
  deleteProfile,
  duplicateProfile,
  exportProfilesJson,
  getDefaultProfilesStore,
  importProfilesJson,
  renameProfile,
  updateProfileWithCurrent,
} from '../profiles.ts';

describe('Phase 5: Hardware Profiles', () => {
  it('seeds Desktop 4K, Laptop, and Mobile / Tablet defaults', () => {
    const store = getDefaultProfilesStore();
    expect(store.profiles.length).toBe(3);
    expect(store.profiles.map((p) => p.name)).toEqual([
      'Desktop 4K',
      'Laptop',
      'Mobile / Tablet',
    ]);
  });

  it('supports create, update, rename, duplicate, and safe delete (>=1 kept)', () => {
    let store = getDefaultProfilesStore();
    const created = createProfileFromCurrent('Arcade Stick', {
      keybinds: DEFAULT_KEYBINDS,
      audioOffsetMs: -15,
      visualOffsetMs: 5,
      scrollWindowMs: 480,
      autoResize: false,
      playfieldScale: 1.1,
      laneWidthPx: 84,
      receptorPositionPct: 88,
      noteStyle: 'circles',
    });
    store = { activeProfileId: created.id, profiles: [...store.profiles, created] };
    expect(store.profiles.length).toBe(4);

    store = renameProfile(store, created.id, 'DJDAO Controller');
    expect(store.profiles.find((p) => p.id === created.id)?.name).toBe('DJDAO Controller');

    store = updateProfileWithCurrent(store, created.id, {
      keybinds: DEFAULT_KEYBINDS,
      audioOffsetMs: -22,
      visualOffsetMs: 2,
      scrollWindowMs: 450,
      autoResize: false,
      playfieldScale: 1.0,
      laneWidthPx: 88,
      receptorPositionPct: 86,
      noteStyle: 'arrows',
    });
    expect(store.profiles.find((p) => p.id === created.id)?.audioOffsetMs).toBe(-22);
    expect(store.profiles.find((p) => p.id === created.id)?.noteStyle).toBe('arrows');

    store = duplicateProfile(store, created.id);
    expect(store.profiles.length).toBe(5);

    // Delete down to 1 profile, verify last one cannot be deleted
    while (store.profiles.length > 1) {
      store = deleteProfile(store, store.profiles[0].id);
    }
    expect(store.profiles.length).toBe(1);
    const cannotDelete = deleteProfile(store, store.profiles[0].id);
    expect(cannotDelete.profiles.length).toBe(1);
  });

  it('round-trips JSON export/import and rejects invalid JSON safely', () => {
    const store = getDefaultProfilesStore();
    const json = exportProfilesJson(store);
    const res = importProfilesJson(json, getDefaultProfilesStore());
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.importedCount).toBe(3);
      expect(res.store.profiles.length).toBe(3);
    }

    const bad = importProfilesJson('{not-json', store);
    expect(bad.ok).toBe(false);
    const empty = importProfilesJson('{"profiles":[]}', store);
    expect(empty.ok).toBe(false);
  });
});
