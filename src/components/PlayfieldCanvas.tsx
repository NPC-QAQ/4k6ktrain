import { useEffect, useRef } from 'react';
import { renderPlayfield } from '../engine/renderer.ts';
import { computePlayfieldLayout } from '../engine/layout.ts';
import { GamepadPoller } from '../engine/gamepad.ts';
import type { AudioClock } from '../engine/audio.ts';
import type { InputManager } from '../engine/input.ts';
import type { JudgementEngine } from '../engine/judgement.ts';
import type {
  GamepadBindsConfig,
  KeyMode,
  KeybindsConfig,
  VisualSettings,
} from '../types/index.ts';

export interface PlayfieldHudRef {
  bannerText: string | null;
  progressRatio: number | null;
  rampLabel: string | null;
  toastText: string | null;
  pbPaceDelta?: number | null;
  isPlaying: boolean;
  isPaused: boolean;
  onTick?: (songTimeMs: number) => void;
}

interface PlayfieldCanvasProps {
  audioClockRef: React.RefObject<AudioClock | null>;
  inputManagerRef: React.RefObject<InputManager | null>;
  judgementEngine: JudgementEngine;
  keyMode: KeyMode;
  keybinds: KeybindsConfig;
  gamepadBinds: GamepadBindsConfig;
  visual: VisualSettings;
  onChangeVisual: (updater: (prev: VisualSettings) => VisualSettings) => void;
  modalOpen?: boolean;
  hudRef: React.MutableRefObject<PlayfieldHudRef>;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Dedicated HTML5 <canvas> playfield running at native monitor refresh rate via requestAnimationFrame.
 * Supports high-res & multi-ratio mobile auto-resizing, up to 3× HiDPI scaling, orientation/visualViewport
 * updates, direct drag-to-adjust playing bar, and multi-touch lane input with edge tolerance.
 */
export function PlayfieldCanvas({
  audioClockRef,
  inputManagerRef,
  judgementEngine,
  keyMode,
  keybinds,
  gamepadBinds,
  visual,
  onChangeVisual,
  modalOpen = false,
  hudRef,
}: PlayfieldCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cssSizeRef = useRef({ width: 640, height: 600 });
  const gamepadPollerRef = useRef<GamepadPoller>(new GamepadPoller());
  const barDragRef = useRef<{ hovered: boolean; dragging: boolean; pointerId: number | null }>({
    hovered: false,
    dragging: false,
    pointerId: null,
  });
  const widthDragRef = useRef<{ hovered: boolean; dragging: boolean; pointerId: number | null }>({
    hovered: false,
    dragging: false,
    pointerId: null,
  });
  const touchLanesRef = useRef<Map<number, number>>(new Map());

  const propsRef = useRef({
    audioClockRef,
    inputManagerRef,
    judgementEngine,
    keyMode,
    keybinds,
    gamepadBinds,
    visual,
    onChangeVisual,
    modalOpen,
  });
  propsRef.current = {
    audioClockRef,
    inputManagerRef,
    judgementEngine,
    keyMode,
    keybinds,
    gamepadBinds,
    visual,
    onChangeVisual,
    modalOpen,
  };

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let dprMediaQuery: MediaQueryList | null = null;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const cssWidth = Math.max(200, Math.floor(rect.width));
      const cssHeight = Math.max(200, Math.floor(rect.height));
      cssSizeRef.current = { width: cssWidth, height: cssHeight };
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      canvas.width = Math.floor(cssWidth * dpr);
      canvas.height = Math.floor(cssHeight * dpr);
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const watchDpr = () => {
      if (dprMediaQuery) {
        dprMediaQuery.removeEventListener('change', handleDprChange);
      }
      if (typeof window.matchMedia !== 'function') return;
      dprMediaQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      dprMediaQuery.addEventListener('change', handleDprChange);
    };

    const handleDprChange = () => {
      resize();
      watchDpr();
    };

    resize();
    watchDpr();
    const ro = new ResizeObserver(resize);
    ro.observe(container);
    window.addEventListener('orientationchange', resize);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', resize);

    let rafId = 0;
    const emptySet = new Set<number>();

    const frame = () => {
      const p = propsRef.current;
      const hud = hudRef.current;
      const audioClock = p.audioClockRef.current;
      const inputManager = p.inputManagerRef.current;
      const songTimeMs = audioClock ? audioClock.getSongTimeMs() : 0;

      if (hud.isPlaying && !hud.isPaused && !p.modalOpen && inputManager) {
        gamepadPollerRef.current.poll(
          p.gamepadBinds[p.keyMode],
          (lane) => inputManager.triggerVirtualPress(lane),
          (lane) => inputManager.triggerVirtualRelease(lane)
        );
      }

      if (hud.isPlaying && !hud.isPaused) {
        p.judgementEngine.update(songTimeMs);
        hud.onTick?.(songTimeMs);
      }

      const showHandles = (!hud.isPlaying || hud.isPaused) && !p.modalOpen;
      if (
        !showHandles &&
        (barDragRef.current.hovered ||
          barDragRef.current.dragging ||
          widthDragRef.current.hovered ||
          widthDragRef.current.dragging)
      ) {
        barDragRef.current.hovered = false;
        barDragRef.current.dragging = false;
        barDragRef.current.pointerId = null;
        widthDragRef.current.hovered = false;
        widthDragRef.current.dragging = false;
        widthDragRef.current.pointerId = null;
        canvas.style.cursor = 'default';
      }

      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      renderPlayfield(ctx, cssSizeRef.current.width, cssSizeRef.current.height, {
        songTimeMs,
        bpm: audioClock ? audioClock.getBpm() : 120,
        keyMode: p.keyMode,
        keybinds: p.keybinds,
        visual: p.visual,
        judgement: p.judgementEngine,
        heldLanes: inputManager ? inputManager.getHeldLanes() : emptySet,
        isPlaying: hud.isPlaying,
        isPaused: hud.isPaused,
        bannerText: hud.bannerText,
        progressRatio: hud.progressRatio,
        rampLabel: hud.rampLabel,
        toastText: hud.toastText,
        barDrag: {
          showHandles,
          hovered: barDragRef.current.hovered,
          dragging: barDragRef.current.dragging,
        },
        trackWidthDrag: {
          hovered: widthDragRef.current.hovered,
          dragging: widthDragRef.current.dragging,
        },
        kpsSnapshot: inputManager ? inputManager.getKpsSnapshot(nowMs) : undefined,
        pbPaceDelta: hud.pbPaceDelta,
        perfNowMs: nowMs,
      });

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('orientationchange', resize);
      vv?.removeEventListener('resize', resize);
      if (dprMediaQuery) {
        dprMediaQuery.removeEventListener('change', handleDprChange);
      }
    };
  }, [hudRef]);

  const getLocalCoords = (e: React.PointerEvent<HTMLCanvasElement> | React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const getCurrentLayout = () => {
    const p = propsRef.current;
    return computePlayfieldLayout({
      width: cssSizeRef.current.width,
      height: cssSizeRef.current.height,
      laneCount: p.keyMode === '4K' ? 4 : 6,
      visual: p.visual,
    });
  };

  const isOnBarHandle = (x: number, y: number): boolean => {
    const layout = getCurrentLayout();
    const hitY = Math.abs(y - layout.receptorY) <= Math.max(18, Math.ceil(layout.noteHeight / 2) + 8);
    const hitX = x >= layout.fieldLeft - 28 && x <= layout.fieldRight + 28;
    return hitX && hitY;
  };

  const isOnTrackBorder = (x: number, y: number): boolean => {
    if (isOnBarHandle(x, y)) return false;
    const layout = getCurrentLayout();
    if (y < layout.topBarHeight || y > cssSizeRef.current.height) return false;
    return Math.abs(x - layout.fieldLeft) <= 12 || Math.abs(x - layout.fieldRight) <= 12;
  };

  const updateWidthFromX = (x: number) => {
    const p = propsRef.current;
    const width = cssSizeRef.current.width;
    const height = cssSizeRef.current.height;
    const laneCount: 4 | 6 = p.keyMode === '4K' ? 4 : 6;
    const centerX = width / 2;
    const desiredLaneWidth = Math.max(24, (Math.abs(x - centerX) * 2) / laneCount);

    if (p.visual.autoResize) {
      const baseLayout = computePlayfieldLayout({
        width,
        height,
        laneCount,
        visual: { ...p.visual, playfieldScale: 1 },
      });
      const rawScale = desiredLaneWidth / Math.max(1, baseLayout.laneWidth);
      const snapped = Math.round(clamp(rawScale, 0.5, 1.6) / 0.02) * 0.02;
      const nextScale = Number(snapped.toFixed(2));
      p.onChangeVisual((prev) =>
        Math.abs(prev.playfieldScale - nextScale) < 0.001
          ? prev
          : { ...prev, playfieldScale: nextScale }
      );
    } else {
      const snapped = Math.round(clamp(desiredLaneWidth, 36, 180) / 2) * 2;
      p.onChangeVisual((prev) =>
        prev.laneWidthPx === snapped ? prev : { ...prev, laneWidthPx: snapped }
      );
    }
  };

  const updatePositionFromY = (y: number) => {
    const p = propsRef.current;
    const h = Math.max(1, cssSizeRef.current.height);
    const rawPct = (y / h) * 100;
    const nextPct = p.visual.scrollDirection === 'downscroll' ? rawPct : 100 - rawPct;
    const clamped = Math.round(clamp(nextPct, 55, 95));
    p.onChangeVisual((prev) =>
      prev.receptorPositionPct === clamped ? prev : { ...prev, receptorPositionPct: clamped }
    );
  };

  const releaseTouchPointer = (pointerId: number) => {
    const lane = touchLanesRef.current.get(pointerId);
    if (lane === undefined) return;
    touchLanesRef.current.delete(pointerId);
    for (const activeLane of touchLanesRef.current.values()) {
      if (activeLane === lane) return;
    }
    propsRef.current.inputManagerRef.current?.triggerVirtualRelease(lane);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = propsRef.current;
    const hud = hudRef.current;
    const { x, y } = getLocalCoords(e);

    // 1. Direct drag-to-adjust playing bar when stopped or paused
    const canDragBar = (!hud.isPlaying || hud.isPaused) && !p.modalOpen;
    if (canDragBar && isOnBarHandle(x, y)) {
      e.preventDefault();
      barDragRef.current.dragging = true;
      barDragRef.current.hovered = true;
      barDragRef.current.pointerId = e.pointerId;
      widthDragRef.current.hovered = false;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.style.cursor = 'ns-resize';
      updatePositionFromY(y);
      return;
    }

    // 1b. Direct drag-to-resize track outer borders when stopped or paused
    if (canDragBar && isOnTrackBorder(x, y)) {
      e.preventDefault();
      widthDragRef.current.dragging = true;
      widthDragRef.current.hovered = true;
      widthDragRef.current.pointerId = e.pointerId;
      barDragRef.current.hovered = false;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.style.cursor = 'ew-resize';
      updateWidthFromX(x);
      return;
    }

    // 2. Multi-touch lane input during active gameplay (with ±16px edge tolerance on mobile)
    if (e.pointerType === 'touch' && hud.isPlaying && !hud.isPaused && !p.modalOpen) {
      const layout = getCurrentLayout();
      const isMobile =
        layout.deviceClass === 'mobile_portrait' || layout.deviceClass === 'mobile_landscape';
      const edgePad = isMobile ? 16 : 0;
      if (x >= layout.fieldLeft - edgePad && x <= layout.fieldRight + edgePad) {
        e.preventDefault();
        const lane = Math.min(
          layout.laneCount - 1,
          Math.max(0, Math.floor((x - layout.fieldLeft) / layout.laneWidth))
        );
        touchLanesRef.current.set(e.pointerId, lane);
        e.currentTarget.setPointerCapture(e.pointerId);
        p.inputManagerRef.current?.triggerVirtualPress(lane);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = propsRef.current;
    const hud = hudRef.current;
    const { x, y } = getLocalCoords(e);

    if (barDragRef.current.dragging && barDragRef.current.pointerId === e.pointerId) {
      e.preventDefault();
      updatePositionFromY(y);
      return;
    }

    if (widthDragRef.current.dragging && widthDragRef.current.pointerId === e.pointerId) {
      e.preventDefault();
      updateWidthFromX(x);
      return;
    }

    const canDragBar = (!hud.isPlaying || hud.isPaused) && !p.modalOpen;
    if (canDragBar && e.pointerType !== 'touch') {
      const overBar = isOnBarHandle(x, y);
      const overBorder = !overBar && isOnTrackBorder(x, y);
      barDragRef.current.hovered = overBar;
      widthDragRef.current.hovered = overBorder;
      e.currentTarget.style.cursor = overBar
        ? 'ns-resize'
        : overBorder
        ? 'ew-resize'
        : 'default';
    } else if (!barDragRef.current.dragging && !widthDragRef.current.dragging) {
      barDragRef.current.hovered = false;
      widthDragRef.current.hovered = false;
      e.currentTarget.style.cursor = 'default';
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (barDragRef.current.dragging && barDragRef.current.pointerId === e.pointerId) {
      barDragRef.current.dragging = false;
      barDragRef.current.pointerId = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const { x, y } = getLocalCoords(e);
      const overBar = isOnBarHandle(x, y);
      const overBorder = !overBar && isOnTrackBorder(x, y);
      barDragRef.current.hovered = overBar;
      widthDragRef.current.hovered = overBorder;
      e.currentTarget.style.cursor = overBar ? 'ns-resize' : overBorder ? 'ew-resize' : 'default';
      return;
    }

    if (widthDragRef.current.dragging && widthDragRef.current.pointerId === e.pointerId) {
      widthDragRef.current.dragging = false;
      widthDragRef.current.pointerId = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const { x, y } = getLocalCoords(e);
      const overBar = isOnBarHandle(x, y);
      const overBorder = !overBar && isOnTrackBorder(x, y);
      barDragRef.current.hovered = overBar;
      widthDragRef.current.hovered = overBorder;
      e.currentTarget.style.cursor = overBar ? 'ns-resize' : overBorder ? 'ew-resize' : 'default';
      return;
    }

    if (e.pointerType === 'touch') {
      releaseTouchPointer(e.pointerId);
    }
  };

  const handlePointerLeave = () => {
    if (!barDragRef.current.dragging && !widthDragRef.current.dragging) {
      barDragRef.current.hovered = false;
      widthDragRef.current.hovered = false;
      if (canvasRef.current) canvasRef.current.style.cursor = 'default';
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const p = propsRef.current;
    const hud = hudRef.current;
    if ((hud.isPlaying && !hud.isPaused) || p.modalOpen) return;
    const { x, y } = getLocalCoords(e);
    if (isOnBarHandle(x, y)) {
      p.onChangeVisual((prev) => ({ ...prev, receptorPositionPct: 84 }));
    } else if (isOnTrackBorder(x, y)) {
      p.onChangeVisual((prev) =>
        prev.autoResize ? { ...prev, playfieldScale: 1.0 } : { ...prev, laneWidthPx: 68 }
      );
    }
  };

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden bg-slate-950">
      <canvas
        ref={canvasRef}
        className="block w-full h-full touch-none select-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onPointerLeave={handlePointerLeave}
        onDoubleClick={handleDoubleClick}
      />
    </div>
  );
}
