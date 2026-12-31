export interface GamepadLike {
  id: string;
  connected: boolean;
  buttons: ReadonlyArray<{ pressed: boolean }>;
}

/**
 * Zero-timer-latency Gamepad / Arcade Controller poller invoked inside requestAnimationFrame.
 */
export class GamepadPoller {
  private prevPressed = new Map<number, boolean>();
  private readonly getGamepads: () => ReadonlyArray<GamepadLike | null>;

  constructor(getGamepads?: () => ReadonlyArray<GamepadLike | null>) {
    this.getGamepads =
      getGamepads ??
      (() => {
        if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
          return Array.from(navigator.getGamepads());
        }
        return [];
      });
  }

  public getConnectedName(): string | null {
    const pads = this.getGamepads();
    for (const pad of pads) {
      if (pad && pad.connected) return pad.id || 'Gamepad Connected';
    }
    return null;
  }

  public detectFirstPressedButton(): number | null {
    const pads = this.getGamepads();
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      for (let i = 0; i < pad.buttons.length; i++) {
        if (pad.buttons[i]?.pressed) return i;
      }
    }
    return null;
  }

  /**
   * Emits rising-edge press and falling-edge release events for bound lanes.
   */
  public poll(
    bindings: readonly number[],
    onPress: (lane: number) => void,
    onRelease: (lane: number) => void
  ): void {
    const pads = this.getGamepads();
    const activePad = pads.find((p) => p && p.connected);
    if (!activePad) {
      // Release any previously held buttons if controller disconnects
      for (let lane = 0; lane < bindings.length; lane++) {
        if (this.prevPressed.get(lane)) {
          this.prevPressed.set(lane, false);
          onRelease(lane);
        }
      }
      return;
    }

    for (let lane = 0; lane < bindings.length; lane++) {
      const btnIdx = bindings[lane];
      const isPressed = Boolean(activePad.buttons[btnIdx]?.pressed);
      const wasPressed = Boolean(this.prevPressed.get(lane));
      if (isPressed && !wasPressed) {
        this.prevPressed.set(lane, true);
        onPress(lane);
      } else if (!isPressed && wasPressed) {
        this.prevPressed.set(lane, false);
        onRelease(lane);
      }
    }
  }

  public reset(): void {
    this.prevPressed.clear();
  }
}
