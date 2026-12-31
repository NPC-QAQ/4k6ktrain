import { describe, expect, it } from 'vitest';
import {
  buildAccuracyTimeline,
  buildReplayKey,
  computePbPaceDelta,
  deserializeReplay,
  serializeReplay,
  type SavedReplay,
} from '../replay.ts';
import { DEFAULT_DRILL_CONFIG, type HitRecord } from '../../types/index.ts';

describe('Phase 6: Deterministic Replay & PB Ghost Pace', () => {
  it('builds accuracy timelines and computes PB pace deltas accurately', () => {
    const hits: HitRecord[] = [
      { noteId: '1', lane: 0, part: 'tap', targetTimeMs: 1000, actualTimeMs: 1000, errorMs: 0, judgement: 'marvelous' },
      { noteId: '2', lane: 1, part: 'tap', targetTimeMs: 2000, actualTimeMs: 2000, errorMs: 0, judgement: 'marvelous' },
      { noteId: '3', lane: 2, part: 'tap', targetTimeMs: 3000, actualTimeMs: 3000, errorMs: 0, judgement: 'great' },
    ];
    const timeline = buildAccuracyTimeline(hits);
    expect(timeline).toHaveLength(3);
    expect(timeline[0].accuracy).toBe(100);
    expect(timeline[2].accuracy).toBeCloseTo(((1 + 1 + 0.65) / 3) * 100, 1);

    expect(computePbPaceDelta(99.0, 500, timeline)).toBeNull();
    expect(computePbPaceDelta(98.5, 1500, timeline)).toBeCloseTo(-1.5, 2);
    expect(computePbPaceDelta(95.0, 3500, timeline)).toBeGreaterThan(0);
  });

  it('serializes and deserializes replays deterministically and rejects malformed payloads', () => {
    const replay: SavedReplay = {
      key: buildReplayKey({ keyMode: '4K', patternType: 'streams', seed: 'pb-1' }),
      savedAt: 1700000000000,
      accuracy: 98.4,
      events: [
        { timeMs: 1000, lane: 0, type: 'down' },
        { timeMs: 1080, lane: 0, type: 'up' },
      ],
      accuracyTimeline: [{ timeMs: 1000, accuracy: 100 }],
      configSnapshot: DEFAULT_DRILL_CONFIG,
    };

    const raw = serializeReplay(replay);
    const parsed = deserializeReplay(raw);
    expect(parsed).toEqual(replay);
    expect(deserializeReplay('{broken')).toBeNull();
    expect(deserializeReplay('{"foo":"bar"}')).toBeNull();
  });
});
