import type { KeyMode, KeybindsConfig } from '../types/index.ts';
import type { AudioClock } from './audio.ts';

export interface LaneInputEvent {
  lane: number;
  code: string;
  audioTimeSec: number;
  songTimeMs: number;
  type: 'press' | 'release';
}

export interface InputManagerOptions {
  target?: EventTarget;
  keyMode: KeyMode;
  keybinds: KeybindsConfig;
  enabled?: boolean;
  onLanePress?: (event: LaneInputEvent) => void;
  onLaneRelease?: (event: LaneInputEvent) => void;
}

export function hasDuplicateBindings(codes: readonly string[]): boolean {
  const seen = new Set<string>();
  for (const code of codes) {
    if (seen.has(code)) return true;
    seen.add(code);
  }
  return false;
}

export function remapLaneKey(
  keybinds: KeybindsConfig,
  mode: KeyMode,
  laneIndex: number,
  newCode: string
): { ok: boolean; keybinds: KeybindsConfig; error?: string } {
  const laneCount = mode === '4K' ? 4 : 6;
  if (laneIndex < 0 || laneIndex >= laneCount) {
    return { ok: false, keybinds, error: `Invalid lane index ${laneIndex} for ${mode}.` };
  }
  if (!newCode || newCode === 'Escape') {
    return { ok: false, keybinds, error: 'Escape cannot be bound to a gameplay lane.' };
  }
  const current = keybinds[mode];
  const duplicateIndex = current.findIndex((c, idx) => idx !== laneIndex && c === newCode);
  if (duplicateIndex !== -1) {
    return {
      ok: false,
      keybinds,
      error: `Key "${newCode}" is already bound to lane ${duplicateIndex + 1}.`,
    };
  }

  if (mode === '4K') {
    const next = [...keybinds['4K']] as [string, string, string, string];
    next[laneIndex] = newCode;
    return { ok: true, keybinds: { ...keybinds, '4K': next } };
  } else {
    const next = [...keybinds['6K']] as [string, string, string, string, string, string];
    next[laneIndex] = newCode;
    return { ok: true, keybinds: { ...keybinds, '6K': next } };
  }
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as Partial<HTMLElement>;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el.isContentEditable);
}

export class InputManager {
  private audioClock: AudioClock;
  private target: EventTarget | null;
  private keyMode: KeyMode;
  private keybinds: KeybindsConfig;
  private enabled: boolean;
  private onLanePress?: (event: LaneInputEvent) => void;
  private onLaneRelease?: (event: LaneInputEvent) => void;

  private heldLanes = new Set<number>();
  private codeToLane = new Map<string, number>();
  private attached = false;

  private readonly handleKeyDown = (rawEvent: Event): void => {
    const e = rawEvent as KeyboardEvent;
    // Strictly ignore auto-repeat keydown events
    if (e.repeat) return;
    if (!this.enabled) return;
    if (isEditableElement(e.target)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const lane = this.codeToLane.get(e.code);
    if (lane === undefined) return;
    if (this.heldLanes.has(lane)) return;

    e.preventDefault?.();
    const audioTimeSec = this.audioClock.getRawAudioTimeSec();
    const songTimeMs = this.audioClock.audioTimeToSongTimeMs(audioTimeSec);
    this.heldLanes.add(lane);

    this.onLanePress?.({
      lane,
      code: e.code,
      audioTimeSec,
      songTimeMs,
      type: 'press',
    });
  };

  private readonly handleKeyUp = (rawEvent: Event): void => {
    const e = rawEvent as KeyboardEvent;
    const lane = this.codeToLane.get(e.code);
    if (lane === undefined) return;
    if (!this.heldLanes.has(lane)) return;

    const audioTimeSec = this.audioClock.getRawAudioTimeSec();
    const songTimeMs = this.audioClock.audioTimeToSongTimeMs(audioTimeSec);
    this.heldLanes.delete(lane);

    this.onLaneRelease?.({
      lane,
      code: e.code,
      audioTimeSec,
      songTimeMs,
      type: 'release',
    });
  };

  private readonly handleBlur = (): void => {
    this.releaseAllLanes();
  };

  constructor(audioClock: AudioClock, options: InputManagerOptions) {
    this.audioClock = audioClock;
    this.target = options.target ?? (typeof window !== 'undefined' ? window : null);
    this.keyMode = options.keyMode;
    this.keybinds = options.keybinds;
    this.enabled = options.enabled ?? true;
    this.onLanePress = options.onLanePress;
    this.onLaneRelease = options.onLaneRelease;
    this.rebuildMap();
  }

  private rebuildMap(): void {
    this.codeToLane.clear();
    const bindings = this.keybinds[this.keyMode];
    for (let lane = 0; lane < bindings.length; lane++) {
      this.codeToLane.set(bindings[lane], lane);
    }
  }

  public setKeyMode(mode: KeyMode): void {
    if (this.keyMode === mode) return;
    this.releaseAllLanes();
    this.keyMode = mode;
    this.rebuildMap();
  }

  public setKeybinds(keybinds: KeybindsConfig): void {
    this.keybinds = keybinds;
    this.rebuildMap();
  }

  public setEnabled(enabled: boolean): void {
    if (!enabled && this.enabled) {
      this.releaseAllLanes();
    }
    this.enabled = enabled;
  }

  public setHandlers(handlers: {
    onLanePress?: (event: LaneInputEvent) => void;
    onLaneRelease?: (event: LaneInputEvent) => void;
  }): void {
    this.onLanePress = handlers.onLanePress;
    this.onLaneRelease = handlers.onLaneRelease;
  }

  public isLaneHeld(lane: number): boolean {
    return this.heldLanes.has(lane);
  }

  public getHeldLanes(): ReadonlySet<number> {
    return this.heldLanes;
  }

  public triggerVirtualPress(lane: number): void {
    if (!this.enabled) return;
    const bindings = this.keybinds[this.keyMode];
    if (lane < 0 || lane >= bindings.length) return;
    if (this.heldLanes.has(lane)) return;

    const audioTimeSec = this.audioClock.getRawAudioTimeSec();
    const songTimeMs = this.audioClock.audioTimeToSongTimeMs(audioTimeSec);
    this.heldLanes.add(lane);

    this.onLanePress?.({
      lane,
      code: bindings[lane] ?? '',
      audioTimeSec,
      songTimeMs,
      type: 'press',
    });
  }

  public triggerVirtualRelease(lane: number): void {
    const bindings = this.keybinds[this.keyMode];
    if (lane < 0 || lane >= bindings.length) return;
    if (!this.heldLanes.has(lane)) return;

    const audioTimeSec = this.audioClock.getRawAudioTimeSec();
    const songTimeMs = this.audioClock.audioTimeToSongTimeMs(audioTimeSec);
    this.heldLanes.delete(lane);

    this.onLaneRelease?.({
      lane,
      code: bindings[lane] ?? '',
      audioTimeSec,
      songTimeMs,
      type: 'release',
    });
  }

  public releaseAllLanes(): void {
    if (this.heldLanes.size === 0) return;
    const audioTimeSec = this.audioClock.getRawAudioTimeSec();
    const songTimeMs = this.audioClock.audioTimeToSongTimeMs(audioTimeSec);
    const bindings = this.keybinds[this.keyMode];
    for (const lane of Array.from(this.heldLanes)) {
      this.heldLanes.delete(lane);
      this.onLaneRelease?.({
        lane,
        code: bindings[lane] ?? '',
        audioTimeSec,
        songTimeMs,
        type: 'release',
      });
    }
  }

  public attach(): void {
    if (this.attached || !this.target) return;
    this.target.addEventListener('keydown', this.handleKeyDown);
    this.target.addEventListener('keyup', this.handleKeyUp);
    this.target.addEventListener('blur', this.handleBlur);
    this.attached = true;
  }

  public detach(): void {
    if (!this.attached || !this.target) return;
    this.target.removeEventListener('keydown', this.handleKeyDown);
    this.target.removeEventListener('keyup', this.handleKeyUp);
    this.target.removeEventListener('blur', this.handleBlur);
    this.releaseAllLanes();
    this.attached = false;
  }
}
