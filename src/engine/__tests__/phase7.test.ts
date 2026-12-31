import { describe, expect, it } from 'vitest';
import { GamepadPoller, type GamepadLike } from '../gamepad.ts';
import { isSwitchChatter } from '../chatter.ts';
import { InputManager } from '../input.ts';
import { AudioClock } from '../audio.ts';
import { DEFAULT_KEYBINDS } from '../../types/index.ts';

describe('Phase 7: Gamepad Poller, Switch Chatter & KPS Telemetry', () => {
  it('detects sub-12ms switch chatter accurately', () => {
    expect(isSwitchChatter(0)).toBe(true);
    expect(isSwitchChatter(7.5)).toBe(true);
    expect(isSwitchChatter(11.99)).toBe(true);
    expect(isSwitchChatter(12)).toBe(false);
    expect(isSwitchChatter(45)).toBe(false);
    expect(isSwitchChatter(-1)).toBe(false);
  });

  it('detects gamepad rising-edge press, sustained hold, and falling-edge release', () => {
    let buttons = [false, false, false, false];
    const pad: GamepadLike = {
      id: 'Mock Arcade Controller',
      connected: true,
      get buttons() {
        return buttons.map((pressed) => ({ pressed }));
      },
    };

    const poller = new GamepadPoller(() => [pad]);
    expect(poller.getConnectedName()).toBe('Mock Arcade Controller');

    const presses: number[] = [];
    const releases: number[] = [];

    // Frame 1: lane 0 and lane 2 pressed
    buttons = [true, false, true, false];
    poller.poll([0, 1, 2, 3], (l) => presses.push(l), (l) => releases.push(l));
    expect(presses).toEqual([0, 2]);
    expect(releases).toEqual([]);

    // Frame 2: held (no duplicate presses)
    poller.poll([0, 1, 2, 3], (l) => presses.push(l), (l) => releases.push(l));
    expect(presses).toEqual([0, 2]);
    expect(releases).toEqual([]);

    // Frame 3: release lane 0
    buttons = [false, false, true, false];
    poller.poll([0, 1, 2, 3], (l) => presses.push(l), (l) => releases.push(l));
    expect(releases).toEqual([0]);
  });

  it('tracks rolling 1-second KPS, peak KPS, and total presses in InputManager', () => {
    const clock = new AudioClock({ disableAudioNodes: true });
    const input = new InputManager(clock, {
      keyMode: '4K',
      keybinds: DEFAULT_KEYBINDS,
      enabled: true,
    });

    input.triggerVirtualPress(0);
    input.triggerVirtualRelease(0);
    input.triggerVirtualPress(1);
    input.triggerVirtualRelease(1);
    input.triggerVirtualPress(0);

    const snap = input.getKpsSnapshot();
    expect(snap.totalPresses).toBe(3);
    expect(snap.totalKps).toBe(3);
    expect(snap.peakKps).toBe(3);
    expect(snap.perLane).toEqual([2, 1, 0, 0]);

    // After 1.5s window expires, rolling KPS drops to 0 while peak stays 3
    const later = input.getKpsSnapshot(performance.now() + 1500);
    expect(later.totalKps).toBe(0);
    expect(later.peakKps).toBe(3);
  });
});
