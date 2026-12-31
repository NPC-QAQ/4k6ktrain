import { useEffect, useRef } from 'react';
import { renderPlayfield } from '../engine/renderer.ts';
import type { AudioClock } from '../engine/audio.ts';
import type { InputManager } from '../engine/input.ts';
import type { JudgementEngine } from '../engine/judgement.ts';
import type { KeyMode, KeybindsConfig, VisualSettings } from '../types/index.ts';

export interface PlayfieldHudRef {
  bannerText: string | null;
  progressRatio: number | null;
  rampLabel: string | null;
  toastText: string | null;
  isPlaying: boolean;
  isPaused: boolean;
  onTick?: (songTimeMs: number) => void;
}

interface PlayfieldCanvasProps {
  audioClock: AudioClock | null;
  inputManager: InputManager | null;
  judgementEngine: JudgementEngine;
  keyMode: KeyMode;
  keybinds: KeybindsConfig;
  visual: VisualSettings;
  hudRef: React.MutableRefObject<PlayfieldHudRef>;
}

/**
 * Dedicated HTML5 <canvas> playfield running at native monitor refresh rate via requestAnimationFrame.
 * Reads directly from engine refs to avoid React state updates during gameplay frames.
 */
export function PlayfieldCanvas({
  audioClock,
  inputManager,
  judgementEngine,
  keyMode,
  keybinds,
  visual,
  hudRef,
}: PlayfieldCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Store latest props in refs so the rAF loop never needs to tear down on prop changes
  const propsRef = useRef({
    audioClock,
    inputManager,
    judgementEngine,
    keyMode,
    keybinds,
    visual,
  });
  propsRef.current = {
    audioClock,
    inputManager,
    judgementEngine,
    keyMode,
    keybinds,
    visual,
  };

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cssWidth = 640;
    let cssHeight = 600;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      cssWidth = Math.max(200, Math.floor(rect.width));
      cssHeight = Math.max(200, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(cssWidth * dpr);
      canvas.height = Math.floor(cssHeight * dpr);
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;
    const emptySet = new Set<number>();

    const frame = () => {
      const p = propsRef.current;
      const hud = hudRef.current;
      const songTimeMs = p.audioClock ? p.audioClock.getSongTimeMs() : 0;

      if (hud.isPlaying && !hud.isPaused) {
        p.judgementEngine.update(songTimeMs);
        hud.onTick?.(songTimeMs);
      }

      renderPlayfield(ctx, cssWidth, cssHeight, {
        songTimeMs,
        bpm: p.audioClock ? p.audioClock.getBpm() : 120,
        keyMode: p.keyMode,
        keybinds: p.keybinds,
        visual: p.visual,
        judgement: p.judgementEngine,
        heldLanes: p.inputManager ? p.inputManager.getHeldLanes() : emptySet,
        isPlaying: hud.isPlaying,
        isPaused: hud.isPaused,
        bannerText: hud.bannerText,
        progressRatio: hud.progressRatio,
        rampLabel: hud.rampLabel,
        toastText: hud.toastText,
        perfNowMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
      });

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [hudRef]);

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden bg-slate-950">
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
}
