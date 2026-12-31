import {
  formatKeyCode,
  type KeyMode,
  type KeybindsConfig,
  type VisualSettings,
} from '../types/index.ts';
import {
  JUDGEMENT_COLORS,
  JUDGEMENT_LABELS,
  type JudgementEngine,
} from './judgement.ts';
import { computePlayfieldLayout } from './layout.ts';
import { getSnapColor, resolveLaneColors } from './snapColor.ts';

export interface PlayfieldBarDragState {
  showHandles: boolean;
  hovered: boolean;
  dragging: boolean;
}

export interface PlayfieldTrackWidthDragState {
  hovered: boolean;
  dragging: boolean;
}

export interface PlayfieldRenderState {
  songTimeMs: number;
  bpm: number;
  keyMode: KeyMode;
  keybinds: KeybindsConfig;
  visual: VisualSettings;
  judgement: JudgementEngine;
  heldLanes: ReadonlySet<number>;
  isPlaying: boolean;
  isPaused: boolean;
  bannerText?: string | null;
  progressRatio?: number | null; // 0..1 for timed/ramp drills
  rampLabel?: string | null;
  toastText?: string | null;
  barDrag?: PlayfieldBarDragState;
  trackWidthDrag?: PlayfieldTrackWidthDragState;
  kpsSnapshot?: {
    perLane: number[];
    totalKps: number;
    peakKps: number;
    totalPresses: number;
  };
  pbPaceDelta?: number | null;
  perfNowMs: number;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawArrowNote(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  lane: number,
  laneCount: number,
  color: string,
  isReceptor = false
): void {
  let angle = 0;
  if (laneCount === 4) {
    const angles = [Math.PI, Math.PI / 2, -Math.PI / 2, 0];
    angle = angles[lane] ?? 0;
  } else {
    const angles = [Math.PI, -Math.PI * 0.75, Math.PI / 2, -Math.PI / 2, -Math.PI * 0.25, 0];
    angle = angles[lane] ?? 0;
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  const s = size * 0.48;
  ctx.beginPath();
  ctx.moveTo(s, 0);
  ctx.lineTo(-s * 0.35, -s * 0.92);
  ctx.lineTo(-s * 0.15, -s * 0.34);
  ctx.lineTo(-s, -s * 0.34);
  ctx.lineTo(-s, s * 0.34);
  ctx.lineTo(-s * 0.15, s * 0.34);
  ctx.lineTo(-s * 0.35, s * 0.92);
  ctx.closePath();

  if (isReceptor) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
  } else {
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}

function drawDragGrip(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  active: boolean
): void {
  ctx.save();
  drawRoundedRect(ctx, cx - 8, cy - 12, 16, 24, 5);
  ctx.fillStyle = active ? 'rgba(6, 182, 212, 0.32)' : 'rgba(15, 23, 42, 0.78)';
  ctx.fill();
  ctx.strokeStyle = active ? 'rgba(34, 211, 238, 0.95)' : 'rgba(100, 116, 139, 0.55)';
  ctx.lineWidth = active ? 1.5 : 1;
  ctx.stroke();

  // Triple horizontal grip lines (≡)
  ctx.strokeStyle = active ? '#e0f2fe' : '#94a3b8';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  for (const dy of [-4, 0, 4]) {
    ctx.beginPath();
    ctx.moveTo(cx - 4, cy + dy);
    ctx.lineTo(cx + 4, cy + dy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawVerticalResizeGrip(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  active: boolean
): void {
  ctx.save();
  drawRoundedRect(ctx, cx - 6, cy - 18, 12, 36, 5);
  ctx.fillStyle = active ? 'rgba(6, 182, 212, 0.34)' : 'rgba(15, 23, 42, 0.78)';
  ctx.fill();
  ctx.strokeStyle = active ? 'rgba(34, 211, 238, 0.95)' : 'rgba(100, 116, 139, 0.55)';
  ctx.lineWidth = active ? 1.5 : 1;
  ctx.stroke();

  // Vertical double grip lines (‖)
  ctx.strokeStyle = active ? '#e0f2fe' : '#94a3b8';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  for (const dx of [-2, 2]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx, cy - 7);
    ctx.lineTo(cx + dx, cy + 7);
    ctx.stroke();
  }
  ctx.restore();
}

export function renderPlayfield(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: PlayfieldRenderState
): void {
  const {
    songTimeMs,
    bpm,
    keyMode,
    keybinds,
    visual,
    judgement,
    heldLanes,
    isPlaying,
    isPaused,
    bannerText,
    progressRatio,
    rampLabel,
    toastText,
    barDrag,
    trackWidthDrag,
    kpsSnapshot,
    pbPaceDelta,
    perfNowMs,
  } = state;

  const laneCount: 4 | 6 = keyMode === '4K' ? 4 : 6;
  const laneColors = resolveLaneColors(visual, keyMode);
  const bindings = keybinds[keyMode];
  const layout = computePlayfieldLayout({ width, height, laneCount, visual });
  const {
    laneWidth,
    fieldWidth,
    fieldLeft,
    fieldRight,
    isDownscroll,
    receptorY,
    scrollSpanPx,
    noteHeight,
    notePadX,
    hitLineThickness,
    playingBarOpacity,
    hudLayout,
    hudScale,
    topBarHeight,
  } = layout;

  // Clear entire canvas with deep studio dark background
  ctx.fillStyle = '#020617';
  ctx.fillRect(0, 0, width, height);

  // Subtle ambient radial glow behind playfield
  const glow = ctx.createRadialGradient(
    width / 2,
    height * 0.5,
    40,
    width / 2,
    height * 0.5,
    Math.max(width, height) * 0.55
  );
  glow.addColorStop(0, 'rgba(15, 23, 42, 0.9)');
  glow.addColorStop(1, 'rgba(2, 6, 23, 1)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  const baseScrollWindowMs = Math.max(300, Math.min(1200, visual.scrollWindowMs));
  const scrollWindowMs =
    visual.scrollMode === 'bpm_linked'
      ? Math.max(220, Math.min(1600, baseScrollWindowMs * (120 / Math.max(40, bpm))))
      : baseScrollWindowMs;
  const renderSongTimeMs = songTimeMs + (visual.visualOffsetMs || 0);
  const timeToY = (targetMs: number): number => {
    const norm = (targetMs - renderSongTimeMs) / scrollWindowMs;
    return isDownscroll
      ? receptorY - norm * scrollSpanPx
      : receptorY + norm * scrollSpanPx;
  };

  // Playfield lane column background
  ctx.fillStyle = 'rgba(9, 13, 26, 0.94)';
  ctx.fillRect(fieldLeft, 0, fieldWidth, height);

  // Lane divider lines
  const isWidthActive = Boolean(trackWidthDrag?.hovered || trackWidthDrag?.dragging);
  for (let i = 0; i <= laneCount; i++) {
    const x = Math.round(fieldLeft + i * laneWidth);
    const isOuter = i === 0 || i === laneCount;
    const isCenterSplit = laneCount === 6 ? i === 3 : i === 2;
    ctx.strokeStyle =
      isOuter && isWidthActive
        ? '#22d3ee'
        : isOuter
        ? 'rgba(148, 163, 184, 0.45)'
        : isCenterSplit
        ? 'rgba(100, 116, 139, 0.35)'
        : 'rgba(51, 65, 85, 0.38)';
    ctx.lineWidth = isOuter ? (isWidthActive ? 2.5 : 2) : 1;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }

  // Scrolling beat/measure grid lines
  const beatMs = 60000 / Math.max(30, bpm);
  const firstBeat = Math.max(0, Math.floor((renderSongTimeMs - 200) / beatMs));
  const lastBeat = Math.ceil((renderSongTimeMs + scrollWindowMs + 200) / beatMs);

  for (let b = firstBeat; b <= lastBeat; b++) {
    const y = Math.round(timeToY(b * beatMs));
    if (y < -4 || y > height + 4) continue;
    const isMeasure = b % 4 === 0;
    ctx.strokeStyle = isMeasure
      ? 'rgba(148, 163, 184, 0.30)'
      : 'rgba(71, 85, 105, 0.16)';
    ctx.lineWidth = isMeasure ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(fieldLeft, y);
    ctx.lineTo(fieldRight, y);
    ctx.stroke();
  }

  // Active key press lane beams
  for (let lane = 0; lane < laneCount; lane++) {
    if (!heldLanes.has(lane)) continue;
    const x = fieldLeft + lane * laneWidth;
    const color = laneColors[lane];
    const grad = isDownscroll
      ? ctx.createLinearGradient(0, receptorY, 0, Math.max(0, receptorY - scrollSpanPx * 0.48))
      : ctx.createLinearGradient(0, receptorY, 0, Math.min(height, receptorY + scrollSpanPx * 0.48));
    grad.addColorStop(
      0,
      color === '#fbbf24'
        ? 'rgba(251,191,36,0.28)'
        : color === '#38bdf8'
        ? 'rgba(56,189,248,0.28)'
        : 'rgba(226,232,240,0.22)'
    );
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x + 1, 0, laneWidth - 2, height);
  }

  // Horizontal judgement hit-line across all lanes
  const isBarHighlighted = Boolean(barDrag?.hovered || barDrag?.dragging);
  ctx.save();
  ctx.globalAlpha = isBarHighlighted ? Math.min(1, playingBarOpacity + 0.15) : playingBarOpacity;
  ctx.strokeStyle = isBarHighlighted ? '#22d3ee' : 'rgba(148, 163, 184, 0.65)';
  ctx.lineWidth = isBarHighlighted ? Math.max(hitLineThickness, 2.5) : hitLineThickness;
  ctx.beginPath();
  ctx.moveTo(fieldLeft, receptorY);
  ctx.lineTo(fieldRight, receptorY);
  ctx.stroke();
  ctx.restore();

  // Optional Eye-Anchor Reading Guide line
  if (visual.eyeAnchorEnabled) {
    const pct = Math.max(15, Math.min(65, visual.eyeAnchorPct ?? 38));
    const anchorY = isDownscroll
      ? Math.round((pct / 100) * height)
      : Math.round(((100 - pct) / 100) * height);
    ctx.save();
    ctx.globalAlpha = Math.max(0.1, Math.min(0.9, visual.eyeAnchorOpacity ?? 0.4));
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(fieldLeft, anchorY);
    ctx.lineTo(fieldRight, anchorY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = isDownscroll ? 'bottom' : 'top';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('EYE ANCHOR', fieldRight - 6, isDownscroll ? anchorY - 3 : anchorY + 3);
    ctx.restore();
  }

  // Peripheral Early/Late Receptor Flash (cyan early, orange late)
  const laneFlashes = visual.earlyLateReceptorFlash ? judgement.getLaneFlashes(perfNowMs) : null;
  if (laneFlashes) {
    for (let lane = 0; lane < laneCount; lane++) {
      const flash = laneFlashes[lane];
      if (!flash) continue;
      const fx = fieldLeft + lane * laneWidth;
      const rgb = flash.kind === 'early' ? '34, 211, 238' : '251, 146, 60';
      ctx.save();
      const fh = Math.max(noteHeight + 22, 42);
      const grad = ctx.createLinearGradient(0, receptorY - fh / 2, 0, receptorY + fh / 2);
      grad.addColorStop(0, `rgba(${rgb}, 0)`);
      grad.addColorStop(0.5, `rgba(${rgb}, ${(flash.alpha * 0.42).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(fx + 1, receptorY - fh / 2, laneWidth - 2, fh);
      ctx.restore();
    }
  }

  // Key receptors
  const circleRadiusBase = Math.max(10, Math.min(laneWidth * 0.36, Math.max(14, noteHeight * 1.15)));
  const arrowSizeBase = Math.max(22, Math.min(laneWidth * 0.72, Math.max(28, noteHeight * 2.1)));
  const keyFontPx = Math.max(10, Math.round(12 * Math.min(1.6, Math.max(0.8, hudScale))));

  for (let lane = 0; lane < laneCount; lane++) {
    const x = fieldLeft + lane * laneWidth;
    const cx = x + laneWidth / 2;
    const isHeld = heldLanes.has(lane);
    const color = laneColors[lane];

    if (visual.noteStyle === 'bars') {
      drawRoundedRect(
        ctx,
        x + notePadX,
        receptorY - noteHeight / 2,
        laneWidth - notePadX * 2,
        noteHeight,
        Math.min(6, Math.max(3, Math.round(noteHeight * 0.25)))
      );
      ctx.save();
      ctx.fillStyle = isHeld ? color : 'rgba(30, 41, 59, 0.8)';
      ctx.globalAlpha = isHeld ? Math.min(1, Math.max(0.55, playingBarOpacity)) : playingBarOpacity;
      ctx.fill();
      ctx.strokeStyle = isHeld ? '#ffffff' : isBarHighlighted ? '#22d3ee' : color;
      ctx.lineWidth = isHeld ? 2.5 : isBarHighlighted ? 2 : 1.5;
      ctx.stroke();
      ctx.restore();
    } else if (visual.noteStyle === 'circles') {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, receptorY, circleRadiusBase, 0, Math.PI * 2);
      ctx.fillStyle = isHeld ? color : 'rgba(30, 41, 59, 0.7)';
      ctx.globalAlpha = isHeld ? Math.min(1, Math.max(0.5, playingBarOpacity)) : playingBarOpacity;
      ctx.fill();
      ctx.strokeStyle = isHeld ? '#ffffff' : isBarHighlighted ? '#22d3ee' : color;
      ctx.lineWidth = isHeld ? 2.5 : 2;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalAlpha = isHeld ? 1 : playingBarOpacity;
      drawArrowNote(
        ctx,
        cx,
        receptorY,
        arrowSizeBase,
        lane,
        laneCount,
        isHeld ? '#ffffff' : isBarHighlighted ? '#22d3ee' : color,
        !isHeld
      );
      ctx.restore();
    }

    // Keybind label safely clamped inside viewport
    ctx.font = `600 ${keyFontPx}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isHeld ? '#ffffff' : 'rgba(148, 163, 184, 0.85)';
    ctx.fillText(formatKeyCode(bindings[lane]), cx, layout.keybindLabelY);
  }

  // Render notes
  const runtimeNotes = judgement.getRuntimeNotes();
  const tailCapHeight = Math.max(6, Math.min(14, Math.round(noteHeight * 0.45)));

  for (const rn of runtimeNotes) {
    const n = rn.note;
    if (n.lane < 0 || n.lane >= laneCount) continue;
    if (rn.state === 'hit' || rn.state === 'completed') continue;
    if (n.timeMs > renderSongTimeMs + scrollWindowMs + 180) continue;
    if (n.endTimeMs < renderSongTimeMs - 260 && rn.state !== 'holding') continue;

    const lane = n.lane;
    const x = fieldLeft + lane * laneWidth;
    const cx = x + laneWidth / 2;
    const color =
      visual.noteColorMode === 'snap' ? getSnapColor(n.beatIndex) : laneColors[lane];
    const isDroppedOrMissed = rn.state === 'dropped' || rn.state === 'missed';
    const isHolding = rn.state === 'holding';

    const headY = isHolding ? receptorY : timeToY(n.timeMs);

    if (n.type === 'hold') {
      const tailY = timeToY(n.endTimeMs);
      const bodyTop = Math.min(headY, tailY);
      const bodyBottom = Math.max(headY, tailY);
      const bodyHeight = bodyBottom - bodyTop;
      const bodyWidth = Math.max(10, (laneWidth - notePadX * 2) * 0.62);
      const bodyX = cx - bodyWidth / 2;

      if (bodyHeight > 1) {
        ctx.save();
        ctx.globalAlpha = isDroppedOrMissed ? 0.28 : isHolding ? 0.92 : 0.72;
        const grad = ctx.createLinearGradient(0, bodyTop, 0, bodyBottom);
        if (isDroppedOrMissed) {
          grad.addColorStop(0, '#475569');
          grad.addColorStop(1, '#334155');
        } else if (isHolding) {
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(0.5, color);
          grad.addColorStop(1, color);
        } else {
          grad.addColorStop(0, color);
          grad.addColorStop(1, '#1e293b');
        }
        ctx.fillStyle = grad;
        drawRoundedRect(ctx, bodyX, bodyTop, bodyWidth, bodyHeight, 4);
        ctx.fill();

        if (isHolding) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.shadowColor = color;
          ctx.shadowBlur = 14;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Tail cap scaled proportionally
      ctx.save();
      ctx.globalAlpha = isDroppedOrMissed ? 0.35 : 0.95;
      drawRoundedRect(ctx, bodyX - 2, tailY - tailCapHeight / 2, bodyWidth + 4, tailCapHeight, 3);
      ctx.fillStyle = isDroppedOrMissed ? '#64748b' : '#f8fafc';
      ctx.fill();
      ctx.restore();
    }

    // Draw note head (applying readingMod fade-in / fade-out alpha)
    let readingAlpha = 1;
    if (!isHolding && !isDroppedOrMissed) {
      const norm = (n.timeMs - renderSongTimeMs) / scrollWindowMs;
      if (visual.readingMod === 'fade_in') {
        if (norm >= 0.85) readingAlpha = 0;
        else if (norm > 0.45) readingAlpha = (0.85 - norm) / 0.4;
      } else if (visual.readingMod === 'fade_out') {
        if (norm <= 0.12) readingAlpha = 0;
        else if (norm < 0.5) readingAlpha = (norm - 0.12) / 0.38;
      }
    }

    ctx.save();
    if (isDroppedOrMissed) {
      ctx.globalAlpha = 0.35;
    } else if (readingAlpha < 1) {
      ctx.globalAlpha = Math.max(0.02, readingAlpha);
    }
    const drawColor = isDroppedOrMissed ? '#64748b' : color;
    if (visual.noteStyle === 'bars') {
      drawRoundedRect(
        ctx,
        x + notePadX,
        headY - noteHeight / 2,
        laneWidth - notePadX * 2,
        noteHeight,
        Math.min(6, Math.max(3, Math.round(noteHeight * 0.25)))
      );
      ctx.fillStyle = drawColor;
      if (isHolding) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 18;
      }
      ctx.fill();
      // Subtle top highlight stripe
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.fillRect(
        x + notePadX + 2,
        headY - noteHeight / 2 + 2,
        Math.max(0, laneWidth - notePadX * 2 - 4),
        Math.max(2, Math.round(noteHeight * 0.16))
      );
    } else if (visual.noteStyle === 'circles') {
      const r = Math.max(8, circleRadiusBase * 0.96);
      ctx.beginPath();
      ctx.arc(cx, headY, r, 0, Math.PI * 2);
      ctx.fillStyle = drawColor;
      if (isHolding) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 16;
      }
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      if (isHolding) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 16;
      }
      drawArrowNote(ctx, cx, headY, arrowSizeBase, lane, laneCount, drawColor, false);
    }
    ctx.restore();
  }

  // Hit-Position Ghosts (faint 220ms outline flashing at exact hit Y-position)
  if (visual.hitPositionGhosts) {
    const ghosts = judgement.getHitGhosts(perfNowMs);
    for (const g of ghosts) {
      const age = perfNowMs - g.perfTimeMs;
      if (age < 0 || age > 220 || g.lane < 0 || g.lane >= laneCount) continue;
      const alpha = Math.max(0, (1 - age / 220) * 0.65);
      const normAtHit = (g.noteTimeMs - g.hitTimeMs) / scrollWindowMs;
      const gy = isDownscroll
        ? receptorY - normAtHit * scrollSpanPx
        : receptorY + normAtHit * scrollSpanPx;
      const gx = fieldLeft + g.lane * laneWidth;
      const gcx = gx + laneWidth / 2;
      const gColor = visual.noteColorMode === 'snap' ? getSnapColor(g.beatIndex) : laneColors[g.lane];
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = gColor;
      ctx.lineWidth = 2;
      if (visual.noteStyle === 'bars') {
        drawRoundedRect(ctx, gx + notePadX, gy - noteHeight / 2, laneWidth - notePadX * 2, noteHeight, 4);
        ctx.stroke();
      } else if (visual.noteStyle === 'circles') {
        ctx.beginPath();
        ctx.arc(gcx, gy, Math.max(8, circleRadiusBase * 0.96), 0, Math.PI * 2);
        ctx.stroke();
      } else {
        drawArrowNote(ctx, gcx, gy, arrowSizeBase, g.lane, laneCount, gColor, true);
      }
      ctx.restore();
    }
  }

  // Lane Cover (Hidden / Sudden+)
  if (visual.laneCoverPct > 0) {
    const coverH = Math.round((visual.laneCoverPct / 100) * scrollSpanPx);
    ctx.fillStyle = '#020617';
    if (visual.laneCoverMode === 'sudden') {
      if (isDownscroll) {
        ctx.fillRect(fieldLeft, 0, fieldWidth, coverH);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.5)';
        ctx.fillRect(fieldLeft, coverH - 2, fieldWidth, 2);
      } else {
        ctx.fillRect(fieldLeft, height - coverH, fieldWidth, coverH);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.5)';
        ctx.fillRect(fieldLeft, height - coverH, fieldWidth, 2);
      }
    } else {
      if (isDownscroll) {
        const top = Math.max(0, receptorY - coverH);
        ctx.fillRect(fieldLeft, top, fieldWidth, coverH);
        ctx.fillStyle = 'rgba(251, 146, 60, 0.5)';
        ctx.fillRect(fieldLeft, top, fieldWidth, 2);
      } else {
        ctx.fillRect(fieldLeft, receptorY, fieldWidth, coverH);
        ctx.fillStyle = 'rgba(251, 146, 60, 0.5)';
        ctx.fillRect(fieldLeft, receptorY + coverH - 2, fieldWidth, 2);
      }
    }
  }

  // Progress bar along top of playfield
  if (typeof progressRatio === 'number' && progressRatio >= 0) {
    const clamped = Math.min(1, Math.max(0, progressRatio));
    ctx.fillStyle = 'rgba(30, 41, 59, 0.8)';
    ctx.fillRect(fieldLeft, 0, fieldWidth, 4);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(fieldLeft, 0, Math.round(fieldWidth * clamped), 4);
  }

  // --- Fail Condition Indicator (HP Bar / Acc Floor / Sudden Death) ---
  const failCond = judgement.getFailCondition();
  if (failCond !== 'none' && hudLayout === 'flanked') {
    const indX = layout.accX;
    const indY = layout.accY + Math.round(28 * Math.min(1.8, Math.max(0.85, hudScale))) + 34;
    ctx.save();
    if (failCond === 'hp_bar') {
      const hp = judgement.getHp();
      const barW = Math.min(120, Math.max(72, fieldLeft - 36));
      const bx = layout.accAlign === 'right' ? indX - barW : indX;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      drawRoundedRect(ctx, bx, indY, barW, 10, 4);
      ctx.fill();
      ctx.fillStyle = hp > 50 ? '#34d399' : hp > 25 ? '#fbbf24' : '#f43f5e';
      if (hp > 0) {
        drawRoundedRect(ctx, bx, indY, (barW * hp) / 100, 10, 4);
        ctx.fill();
      }
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = layout.accAlign;
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`HP ${Math.round(hp)}%`, indX, indY + 14);
    } else if (failCond === 'accuracy_floor') {
      const floor = judgement.getAccuracyFloorPct();
      const acc = judgement.getAccuracy();
      const below = judgement.getTotalJudgements() >= 20 && acc < floor;
      ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = layout.accAlign;
      ctx.textBaseline = 'top';
      ctx.fillStyle = below ? '#f43f5e' : '#34d399';
      ctx.fillText(`GATE ≥ ${floor}%`, indX, indY);
    } else if (failCond === 'sudden_death') {
      ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = layout.accAlign;
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#f43f5e';
      ctx.fillText('SUDDEN DEATH', indX, indY);
    }
    ctx.restore();
  }

  // --- Live Keypress & KPS Overlay (flanked right lower area when enabled) ---
  if (!visual.zenMode && visual.showKpsOverlay && kpsSnapshot && hudLayout === 'flanked' && width - fieldRight >= 120) {
    const ox = fieldRight + 20;
    const oy = Math.min(height - 96, layout.npsY + Math.round(56 * Math.min(1.6, Math.max(0.85, hudScale))));
    ctx.save();
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#64748b';
    ctx.fillText(`KPS ${kpsSnapshot.totalKps} · PK ${kpsSnapshot.peakKps}`, ox, oy);
    ctx.fillStyle = '#475569';
    ctx.fillText(`TOTAL ${kpsSnapshot.totalPresses}`, ox, oy + 14);

    // Mini per-lane keyboxes
    const boxSize = Math.min(20, Math.max(14, Math.floor((width - fieldRight - 36) / laneCount) - 3));
    const by = oy + 32;
    for (let l = 0; l < laneCount; l++) {
      const bx = ox + l * (boxSize + 3);
      const isHeld = heldLanes.has(l);
      ctx.fillStyle = isHeld ? laneColors[l] : 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = isHeld ? '#ffffff' : 'rgba(71, 85, 105, 0.7)';
      ctx.lineWidth = 1;
      drawRoundedRect(ctx, bx, by, boxSize, boxSize, 4);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isHeld ? '#020617' : '#cbd5e1';
      ctx.fillText(String(kpsSnapshot.perLane[l] ?? 0), bx + boxSize / 2, by + boxSize / 2);
    }
    ctx.restore();
  }

  // --- On-Canvas HUD ---
  const centerX = width / 2;
  const liveNps = judgement.getLiveNps(songTimeMs);

  if (hudLayout === 'flanked') {
    const clampedHud = Math.min(1.8, Math.max(0.85, hudScale));
    const labelScale = Math.min(1.6, Math.max(0.85, hudScale));
    const accFont = Math.round(28 * clampedHud);
    const bpmFont = Math.round(24 * clampedHud);
    const npsFont = Math.round(20 * clampedHud);
    const subLabelFont = Math.round(11 * labelScale);

    if (!visual.zenMode) {
      ctx.textAlign = layout.accAlign;
      ctx.textBaseline = 'top';
      ctx.font = `700 ${accFont}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(`${judgement.getAccuracy().toFixed(2)}%`, layout.accX, layout.accY);
      ctx.font = `600 ${subLabelFont}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillStyle = '#64748b';
      ctx.fillText('ACCURACY', layout.accX, layout.accY + accFont + 4);

      if (typeof pbPaceDelta === 'number' && Number.isFinite(pbPaceDelta)) {
        ctx.font = `700 ${Math.max(10, Math.round(12 * labelScale))}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillStyle = pbPaceDelta >= 0 ? '#34d399' : '#fb7185';
        ctx.fillText(
          `${pbPaceDelta >= 0 ? '+' : ''}${pbPaceDelta.toFixed(2)}% PB`,
          layout.accX,
          layout.accY + accFont + subLabelFont + 8
        );
      }
    }

    ctx.textAlign = layout.bpmAlign;
    ctx.font = `700 ${bpmFont}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`${Math.round(bpm)}`, layout.bpmX, layout.bpmY);
    ctx.font = `600 ${subLabelFont}px ui-sans-serif, system-ui, sans-serif`;
    ctx.fillStyle = '#64748b';
    ctx.fillText(rampLabel ? rampLabel : 'BPM', layout.bpmX, layout.bpmY + bpmFont + 4);

    if (!visual.zenMode) {
      ctx.font = `700 ${npsFont}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(`${liveNps}`, layout.npsX, layout.npsY);
      ctx.font = `600 ${subLabelFont}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillStyle = '#64748b';
      ctx.fillText('LIVE NPS', layout.npsX, layout.npsY + npsFont + 4);
    }
  } else {
    // Compact top HUD bar above lanes for mobile/narrow viewports
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
    ctx.fillRect(0, 0, width, topBarHeight);
    ctx.fillStyle = 'rgba(51, 65, 85, 0.65)';
    ctx.fillRect(0, topBarHeight - 1, width, 1);

    const isSlim = topBarHeight <= 34;
    const valFont = isSlim ? 11 : Math.max(12, Math.round(14 * hudScale));
    const lblFont = isSlim ? 8 : Math.max(9, Math.round(9 * hudScale));
    const valDy = isSlim ? -4 : -5;
    const lblDy = isSlim ? 7 : 10;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Accuracy
    if (!visual.zenMode) {
      ctx.font = `700 ${valFont}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(`${judgement.getAccuracy().toFixed(2)}%`, layout.accX, layout.accY + valDy);
      ctx.font = `600 ${lblFont}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillStyle = '#64748b';
      ctx.fillText('ACC', layout.accX, layout.accY + lblDy);
    }

    // BPM
    ctx.font = `700 ${valFont}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`${Math.round(bpm)}`, layout.bpmX, layout.bpmY + valDy);
    ctx.font = `600 ${lblFont}px ui-sans-serif, system-ui, sans-serif`;
    ctx.fillStyle = '#64748b';
    ctx.fillText(rampLabel ? rampLabel : 'BPM', layout.bpmX, layout.bpmY + lblDy);

    // NPS
    if (!visual.zenMode) {
      ctx.font = `700 ${valFont}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(`${liveNps}`, layout.npsX, layout.npsY + valDy);
      ctx.font = `600 ${lblFont}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillStyle = '#64748b';
      ctx.fillText('NPS', layout.npsX, layout.npsY + lblDy);
    }
    ctx.restore();
  }

  // Combo popup
  const combo = judgement.getCombo();
  if (!visual.zenMode && combo > 0) {
    const dtCombo = perfNowMs - judgement.getLastComboChangePerfMs();
    const scale = dtCombo < 90 ? 1 + (1 - dtCombo / 90) * 0.16 : 1;
    const comboFont = Math.max(24, Math.round(44 * Math.min(1.8, Math.max(0.68, hudScale))));
    ctx.save();
    ctx.translate(centerX, layout.comboY);
    ctx.scale(scale, scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${comboFont}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
    ctx.fillText(String(combo), 0, 0);
    ctx.restore();
  }

  // Judgement popup
  const popup = judgement.getLastPopup();
  if (!visual.zenMode && popup) {
    const age = perfNowMs - popup.perfTimeMs;
    if (age < 480) {
      const alpha = Math.max(0, 1 - age / 480);
      const popScale = age < 75 ? 1.18 - (age / 75) * 0.18 : 1;
      const judgeFont = Math.max(14, Math.round(20 * Math.min(1.7, Math.max(0.72, hudScale))));
      const errFont = Math.max(10, Math.round(11 * Math.min(1.5, Math.max(0.85, hudScale))));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(centerX, layout.judgementY);
      ctx.scale(popScale, popScale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${judgeFont}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillStyle = JUDGEMENT_COLORS[popup.judgement];
      const text = popup.isLnDrop ? 'LN DROP' : JUDGEMENT_LABELS[popup.judgement];
      ctx.fillText(text, 0, 0);
      if (popup.errorMs !== null) {
        ctx.font = `600 ${errFont}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillStyle = popup.errorMs < 0 ? '#22d3ee' : '#fb923c';
        ctx.fillText(
          `${popup.errorMs > 0 ? '+' : ''}${Math.round(popup.errorMs)} ms`,
          0,
          Math.round(judgeFont * 0.95)
        );
      }
      ctx.restore();
    }
  }

  // Live Hit Error Bar (centered at 0 ms: early left cyan, late right orange)
  const windows = judgement.getWindows();
  const barWidth = layout.errorBarWidth;
  const barHeight = layout.errorBarHeight;
  const barLeft = layout.errorBarLeft;
  const barY = layout.errorBarY;
  const maxErr = windows.bad;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(barLeft, barY, barWidth, barHeight);

  const drawBand = (halfMs: number, color: string) => {
    const w = Math.min(barWidth, (halfMs / maxErr) * barWidth);
    ctx.fillStyle = color;
    ctx.fillRect(centerX - w / 2, barY, w, barHeight);
  };
  drawBand(windows.great, 'rgba(52, 211, 153, 0.25)');
  drawBand(windows.perfect, 'rgba(251, 191, 36, 0.35)');
  drawBand(windows.marvelous, 'rgba(224, 242, 254, 0.45)');

  const recentErrors = judgement.getRecentErrors();
  let weightedSum = 0;
  let weightTotal = 0;
  for (const tick of recentErrors) {
    const age = perfNowMs - tick.perfTimeMs;
    if (age > 2400) continue;
    const alpha = Math.max(0.12, 1 - age / 2400);
    const clampedErr = Math.max(-maxErr, Math.min(maxErr, tick.errorMs));
    const tx = centerX + (clampedErr / maxErr) * (barWidth / 2);
    ctx.fillStyle =
      clampedErr < 0
        ? `rgba(34, 211, 238, ${alpha.toFixed(3)})`
        : `rgba(251, 146, 60, ${alpha.toFixed(3)})`;
    ctx.fillRect(tx - 1, barY - 3, 2, barHeight + 6);
    weightedSum += clampedErr * alpha;
    weightTotal += alpha;
  }

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(centerX - 1, barY - 5, 2, barHeight + 10);

  if (weightTotal > 0) {
    const avgErr = weightedSum / weightTotal;
    const mx = centerX + (avgErr / maxErr) * (barWidth / 2);
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.moveTo(mx, barY - 4);
    ctx.lineTo(mx - 4, barY - 10);
    ctx.lineTo(mx + 4, barY - 10);
    ctx.closePath();
    ctx.fill();
  }

  // Ramp / speed-up banner
  if (bannerText) {
    ctx.save();
    ctx.font = `800 ${Math.max(14, Math.round(18 * hudScale))}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const by = Math.max(layout.topSafeY + 24, Math.round(height * 0.2));
    const tw = Math.min(width - 24, ctx.measureText(bannerText).width + 32);
    drawRoundedRect(ctx, centerX - tw / 2, by - 18, tw, 36, 10);
    ctx.fillStyle = 'rgba(6, 182, 212, 0.22)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.75)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.fillText(bannerText, centerX, by);
    ctx.restore();
  }

  // Scroll speed / BPM adjustment toast
  if (toastText) {
    ctx.save();
    ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const ty = layout.topBarHeight > 0 ? layout.topBarHeight + 22 : 28;
    const tw = Math.min(width - 20, ctx.measureText(toastText).width + 20);
    drawRoundedRect(ctx, centerX - tw / 2, ty - 12, tw, 24, 6);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(toastText, centerX, ty);
    ctx.restore();
  }

  // Paused overlay
  if (isPaused) {
    ctx.fillStyle = 'rgba(2, 6, 23, 0.52)';
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 32px ui-sans-serif, system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText('PAUSED', centerX, Math.max(layout.topSafeY + 20, height * 0.42) - 12);
    ctx.font = '500 13px ui-sans-serif, system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(
      'Press Esc to Resume · ` to Restart',
      centerX,
      Math.max(layout.topSafeY + 52, height * 0.42) + 20
    );
  } else if (!isPlaying) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 13px ui-sans-serif, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    ctx.fillText('Press Enter or click Start Drill', centerX, layout.comboY);
  }

  // Interactive Playing-Bar Drag Handles (drawn on top so always clearly visible)
  if (barDrag?.showHandles) {
    const active = barDrag.hovered || barDrag.dragging;
    const leftHandleX = fieldLeft >= 24 ? fieldLeft - 13 : fieldLeft + 10;
    const rightHandleX = width - fieldRight >= 24 ? fieldRight + 13 : fieldRight - 10;
    drawDragGrip(ctx, leftHandleX, receptorY, active);
    drawDragGrip(ctx, rightHandleX, receptorY, active);

    if (barDrag.dragging) {
      const pct = Math.round(visual.receptorPositionPct);
      const label = `Bar Position: ${pct}% · Drag to move`;
      ctx.save();
      ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tw = Math.min(width - 20, ctx.measureText(label).width + 24);
      const preferAbove = isDownscroll || receptorY > height - 64;
      const badgeY = Math.max(
        layout.topSafeY + 14,
        Math.min(height - 26, preferAbove ? receptorY - Math.max(36, noteHeight + 24) : receptorY + Math.max(36, noteHeight + 24))
      );
      drawRoundedRect(ctx, centerX - tw / 2, badgeY - 14, tw, 28, 7);
      ctx.fillStyle = 'rgba(8, 47, 73, 0.94)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.9)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.fillText(label, centerX, badgeY);
      ctx.restore();
    }

    // Vertical Track-Width Resize Grips (‖) on left/right outer borders, kept clear of bar handles
    let gripY = Math.round(height * 0.5);
    if (Math.abs(gripY - receptorY) < 56) {
      gripY = isDownscroll
        ? Math.max(layout.topSafeY + 24, receptorY - 72)
        : Math.min(height - 32, receptorY + 72);
    }
    gripY = Math.max(layout.topSafeY + 24, Math.min(height - 32, gripY));
    const widthGripActive = Boolean(trackWidthDrag?.hovered || trackWidthDrag?.dragging);
    const leftGripX = Math.max(8, fieldLeft);
    const rightGripX = Math.min(width - 8, fieldRight);
    drawVerticalResizeGrip(ctx, leftGripX, gripY, widthGripActive);
    drawVerticalResizeGrip(ctx, rightGripX, gripY, widthGripActive);

    if (trackWidthDrag?.dragging) {
      const label = visual.autoResize
        ? `Track Width: ${Math.round(visual.playfieldScale * 100)}% (${fieldWidth}px) · Double-click edge to reset`
        : `Track Width: ${laneWidth}px/lane (${fieldWidth}px) · Double-click edge to reset`;
      ctx.save();
      ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tw = Math.min(width - 20, ctx.measureText(label).width + 24);
      const badgeY = Math.max(layout.topSafeY + 18, Math.round(height * 0.16));
      drawRoundedRect(ctx, centerX - tw / 2, badgeY - 14, tw, 28, 7);
      ctx.fillStyle = 'rgba(8, 47, 73, 0.94)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.9)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.fillText(label, centerX, badgeY);
      ctx.restore();
    }
  }
}
