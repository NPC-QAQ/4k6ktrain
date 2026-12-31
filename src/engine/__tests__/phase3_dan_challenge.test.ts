import { describe, expect, it } from 'vitest';
import { DAN_COURSES, evaluateDanClear, getDanCourses } from '../danCourses.ts';
import { encodeChallengeCode, decodeChallengeCode } from '../challengeCode.ts';
import { BUILT_IN_PLAYLISTS, DEFAULT_DRILL_CONFIG } from '../../types/index.ts';

describe('Phase 3: Built-In Dan Courses & Shareable Challenge Codes', () => {
  it('defines 20 standardized 4-stage Dan courses (1st–10th for 4K and 6K)', () => {
    expect(DAN_COURSES).toHaveLength(20);
    const c4 = getDanCourses('4K');
    const c6 = getDanCourses('6K');
    expect(c4).toHaveLength(10);
    expect(c6).toHaveLength(10);

    for (let i = 1; i < c4.length; i++) {
      expect(c4[i].stages[0].bpm).toBeGreaterThan(c4[i - 1].stages[0].bpm);
      expect(c6[i].stages[0].bpm).toBeGreaterThan(c6[i - 1].stages[0].bpm);
    }

    const seeds = new Set<string>();
    for (const c of DAN_COURSES) {
      expect(c.stages).toHaveLength(4);
      for (const st of c.stages) {
        expect(seeds.has(st.seed)).toBe(false);
        seeds.add(st.seed);
      }
    }
  });

  it('evaluates Dan clear criteria accurately', () => {
    expect(
      evaluateDanClear({ accuracy: 97.2, failed: false, stagesCompleted: 4, totalStages: 4 }).cleared
    ).toBe(true);
    expect(
      evaluateDanClear({ accuracy: 95.5, failed: false, stagesCompleted: 4, totalStages: 4 }).cleared
    ).toBe(false);
    expect(
      evaluateDanClear({ accuracy: 98.0, failed: true, stagesCompleted: 3, totalStages: 4 }).cleared
    ).toBe(false);
  });

  it('round-trips drill and playlist challenge codes and rejects invalid inputs', () => {
    const drillCode = encodeChallengeCode({
      kind: 'drill',
      config: { ...DEFAULT_DRILL_CONFIG, keyMode: '6K', bpm: 165, seed: 'chal-777' },
    });
    expect(drillCode.startsWith('VSRG1:')).toBe(true);
    const decodedDrill = decodeChallengeCode(drillCode);
    expect(decodedDrill.ok).toBe(true);
    if (decodedDrill.ok && decodedDrill.payload.kind === 'drill') {
      expect(decodedDrill.payload.config.keyMode).toBe('6K');
      expect(decodedDrill.payload.config.bpm).toBe(165);
      expect(decodedDrill.payload.config.seed).toBe('chal-777');
    }

    const plCode = encodeChallengeCode({
      kind: 'playlist',
      playlist: BUILT_IN_PLAYLISTS[0],
    });
    const decodedPl = decodeChallengeCode(plCode);
    expect(decodedPl.ok).toBe(true);
    if (decodedPl.ok && decodedPl.payload.kind === 'playlist') {
      expect(decodedPl.payload.playlist.name).toBe(BUILT_IN_PLAYLISTS[0].name);
    }

    expect(decodeChallengeCode('INVALID').ok).toBe(false);
    expect(decodeChallengeCode('VSRG2:abc').ok).toBe(false);
    expect(decodeChallengeCode('VSRG1:!!!notbase64!!!').ok).toBe(false);
  });
});
