import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { AudioClock, SCHEDULE_AHEAD_SEC, type AudioContextLike, type BeatEvent } from '../audio.ts';
import { InputManager, remapLaneKey, hasDuplicateBindings } from '../input.ts';
import { DEFAULT_KEYBINDS } from '../../types/index.ts';

function createMockAudioContext(): AudioContextLike {
  return {
    currentTime: 0,
    sampleRate: 44100,
    state: 'running',
    destination: {},
    resume: vi.fn(async () => {}),
    createGain: () => ({
      gain: {
        value: 1,
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    }),
    createOscillator: () => ({
      type: 'sine',
      frequency: {
        value: 440,
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    }),
    createBuffer: (_c, length) => {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    },
    createBufferSource: () => ({
      buffer: null,
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    }),
    createBiquadFilter: () => ({
      type: 'highpass',
      frequency: {
        value: 1000,
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
      },
      Q: {
        value: 1,
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    }),
  };
}

class MockEventTarget implements EventTarget {
  private listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  addEventListener(type: string, callback: EventListenerOrEventListenerObject | null): void {
    if (!callback) return;
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(callback);
  }
  removeEventListener(type: string, callback: EventListenerOrEventListenerObject | null): void {
    if (!callback) return;
    this.listeners.get(type)?.delete(callback);
  }
  dispatchEvent(event: Event): boolean {
    const set = this.listeners.get(event.type);
    if (!set) return true;
    for (const cb of set) {
      if (typeof cb === 'function') cb(event);
      else cb.handleEvent(event);
    }
    return true;
  }
}

describe('Phase 1: AudioClock Lookahead Scheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('emits beats at exact 120 BPM (500ms) intervals within the 100ms lookahead window', () => {
    const ctx = createMockAudioContext();
    const beats: BeatEvent[] = [];
    const clock = new AudioClock({
      context: ctx,
      disableAudioNodes: true,
      onBeatScheduled: (e) => beats.push(e),
    });

    clock.play(0, 120);
    // At t=0, beat 0 should be scheduled immediately (0 < 0.1)
    expect(beats.length).toBe(1);
    expect(beats[0].beatIndex).toBe(0);
    expect(beats[0].audioTimeSec).toBeCloseTo(0, 6);

    // Advance mock AudioContext time to 2.0s in 25ms steps
    for (let t = 0.025; t <= 2.0; t += 0.025) {
      ctx.currentTime = t;
      clock.schedulerTick();
    }

    // Should have scheduled beats 0, 1, 2, 3, 4 (at 0, 0.5, 1.0, 1.5, 2.0)
    expect(beats.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < beats.length; i++) {
      expect(beats[i].audioTimeSec - beats[i - 1].audioTimeSec).toBeCloseTo(0.5, 6);
      expect(beats[i].songTimeMs - beats[i - 1].songTimeMs).toBeCloseTo(500, 3);
    }
    expect(beats[beats.length - 1].audioTimeSec).toBeLessThan(ctx.currentTime + SCHEDULE_AHEAD_SEC);
    clock.stop();
  });

  it('emits beats at exact 180 BPM intervals', () => {
    const ctx = createMockAudioContext();
    const beats: BeatEvent[] = [];
    const clock = new AudioClock({
      context: ctx,
      disableAudioNodes: true,
      onBeatScheduled: (e) => beats.push(e),
    });

    clock.play(0, 180);
    for (let t = 0.025; t <= 1.5; t += 0.025) {
      ctx.currentTime = t;
      clock.schedulerTick();
    }

    expect(beats.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < beats.length; i++) {
      expect(beats[i].audioTimeSec - beats[i - 1].audioTimeSec).toBeCloseTo(60 / 180, 6);
    }
    clock.stop();
  });

  it('applies audioOffsetMs clamped to [-200, +200] and handles pause/resume', () => {
    const ctx = createMockAudioContext();
    const clock = new AudioClock({ context: ctx, disableAudioNodes: true });
    clock.setAudioOffsetMs(500);
    expect(clock.getAudioOffsetMs()).toBe(200);
    clock.setAudioOffsetMs(-350);
    expect(clock.getAudioOffsetMs()).toBe(-200);
    clock.setAudioOffsetMs(25);

    clock.play(0, 120);
    ctx.currentTime = 1.0;
    expect(clock.getSongTimeMs()).toBeCloseTo(975, 3);

    clock.pause();
    ctx.currentTime = 5.0; // time passes while paused
    expect(clock.getSongTimeMs()).toBeCloseTo(975, 3);

    clock.resume();
    ctx.currentTime = 5.5;
    expect(clock.getSongTimeMs()).toBeCloseTo(1475, 3);
    clock.stop();
  });
});

describe('Phase 1: InputManager & Keybind Remapping', () => {
  it('drops e.repeat events and records exact AudioContext timestamps', () => {
    const ctx = createMockAudioContext();
    const clock = new AudioClock({ context: ctx, disableAudioNodes: true });
    const target = new MockEventTarget();
    const presses: Array<{ lane: number; audioTimeSec: number; songTimeMs: number }> = [];
    const releases: Array<{ lane: number; audioTimeSec: number; songTimeMs: number }> = [];

    const input = new InputManager(clock, {
      target,
      keyMode: '4K',
      keybinds: DEFAULT_KEYBINDS,
      onLanePress: (e) => presses.push(e),
      onLaneRelease: (e) => releases.push(e),
    });
    input.attach();
    clock.play(0, 120);

    // Valid press at 0.25s
    ctx.currentTime = 0.25;
    target.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyD', repeat: false }));
    // Auto-repeat press at 0.30s must be strictly dropped
    ctx.currentTime = 0.30;
    target.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyD', repeat: true }));
    // Release at 0.42s
    ctx.currentTime = 0.42;
    target.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyD', repeat: false }));

    expect(presses).toHaveLength(1);
    expect(presses[0].lane).toBe(0);
    expect(presses[0].audioTimeSec).toBeCloseTo(0.25, 6);
    expect(presses[0].songTimeMs).toBeCloseTo(250, 3);

    expect(releases).toHaveLength(1);
    expect(releases[0].lane).toBe(0);
    expect(releases[0].audioTimeSec).toBeCloseTo(0.42, 6);
    expect(releases[0].songTimeMs).toBeCloseTo(420, 3);

    input.detach();
    clock.stop();
  });

  it('remaps keys for 4K and 6K and prevents duplicate bindings', () => {
    expect(hasDuplicateBindings(DEFAULT_KEYBINDS['4K'])).toBe(false);
    expect(hasDuplicateBindings(DEFAULT_KEYBINDS['6K'])).toBe(false);

    // Valid 4K remap
    const r4 = remapLaneKey(DEFAULT_KEYBINDS, '4K', 0, 'KeyA');
    expect(r4.ok).toBe(true);
    expect(r4.keybinds['4K'][0]).toBe('KeyA');
    expect(DEFAULT_KEYBINDS['4K'][0]).toBe('KeyD'); // immutable

    // Duplicate 4K remap rejected
    const dup4 = remapLaneKey(DEFAULT_KEYBINDS, '4K', 0, 'KeyF');
    expect(dup4.ok).toBe(false);
    expect(dup4.error).toBeDefined();
    expect(dup4.keybinds['4K']).toEqual(DEFAULT_KEYBINDS['4K']);

    // Valid 6K remap
    const r6 = remapLaneKey(DEFAULT_KEYBINDS, '6K', 5, 'Semicolon');
    expect(r6.ok).toBe(true);
    expect(r6.keybinds['6K'][5]).toBe('Semicolon');

    // Duplicate 6K remap rejected
    const dup6 = remapLaneKey(DEFAULT_KEYBINDS, '6K', 2, 'KeyJ');
    expect(dup6.ok).toBe(false);
    expect(dup6.error).toBeDefined();
  });
});
