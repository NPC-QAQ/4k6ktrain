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
  perfNowMs: number;
}

const LANE_COLORS_4K = ['#e2e8f0', '#38bdf8', '#38bdf8', '#e2e8f0'] as const;
const LANE_COLORS_6K = [
  '#e2e8f0',
  '#38bdf8',
  '#fbbf24',
  '#fbbf24',
  '#38bdf8',
  '#e2e8f0',
] as const;

function getLaneColors(keyMode: KeyMode): readonly string[] {
  return keyMode === '4K' ? LANE_COLORS_4K : LANE_COLORS_6K;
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
  // Determine arrow rotation angle based on lane position
  let angle = 0;
  if (laneCount === 4) {
    // 0: left, 1: down, 2: up, 3: right
    const angles = [Math.PI, Math.PI / 2, -Math.PI / 2, 0];
    angle = angles[lane] ?? 0;
  } else {
    // 6K arrows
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
    perfNowMs,
  } = state;

  const laneCount = keyMode === '4K' ? 4 : 6;
  const laneColors = getLaneColors(keyMode);
  const bindings = keybinds[keyMode];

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

  // Compute playfield geometry
  const maxFieldWidth = Math.max(240, width - 48);
  const rawLaneWidth = visual.laneWidthPx;
  const laneWidth = Math.min(rawLaneWidth, maxFieldWidth / laneCount);
  const fieldWidth = laneWidth * laneCount;
  const fieldLeft = Math.round((width - fieldWidth) / 2);
  const fieldRight = fieldLeft + fieldWidth;

  const isDownscroll = visual.scrollDirection === 'downscroll';
  const receptorY = isDownscroll
    ? Math.round((visual.receptorPositionPct / 100) * height)
    : Math.round(((100 - visual.receptorPositionPct) / 100) * height);

  const scrollSpanPx = isDownscroll ? receptorY : height - receptorY;
  const scrollWindowMs = Math.max(300, Math.min(1200, visual.scrollWindowMs));
  const timeToY = (targetMs: number): number => {
    const norm = (targetMs - songTimeMs) / scrollWindowMs;
    return isDownscroll
      ? receptorY - norm * scrollSpanPx
      : receptorY + norm * scrollSpanPx;
  };

  // Playfield lane column background
  ctx.fillStyle = 'rgba(9, 13, 26, 0.94)';
  ctx.fillRect(fieldLeft, 0, fieldWidth, height);

  // Lane divider lines
  for (let i = 0; i <= laneCount; i++) {
    const x = Math.round(fieldLeft + i * laneWidth);
    const isOuter = i === 0 || i === laneCount;
    const isCenterSplit = laneCount === 6 ? i === 3 : i === 2;
    ctx.strokeStyle = isOuter
      ? 'rgba(148, 163, 184, 0.45)'
      : isCenterSplit
      ? 'rgba(100, 116, 139, 0.35)'
      : 'rgba(51, 65, 85, 0.38)';
    ctx.lineWidth = isOuter ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }

  // Scrolling beat/measure grid lines
  const beatMs = 60000 / Math.max(30, bpm);
  const minVisibleMs = songTimeMs - 200;
  const maxVisibleMs = songTimeMs + scrollWindowMs + 200;
  const firstBeat = Math.max(0, Math.floor(minVisibleMs / beatMs));
  const lastBeat = Math.ceil(maxVisibleMs / beatMs);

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
    grad.addColorStop(0, color === '#fbbf24' ? 'rgba(251,191,36,0.28)' : color === '#38bdf8' ? 'rgba(56,189,248,0.28)' : 'rgba(226,232,240,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x + 1, 0, laneWidth - 2, height);
  }

  // Receptor line & key receptors
  const noteHeight = Math.max(14, Math.min(22, Math.round(laneWidth * 0.28)));
  const notePadX = Math.max(4, Math.round(laneWidth * 0.08));

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(fieldLeft, receptorY);
  ctx.lineTo(fieldRight, receptorY);
  ctx.stroke();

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
        4
      );
      ctx.fillStyle = isHeld ? color : 'rgba(30, 41, 59, 0.8)';
      ctx.globalAlpha = isHeld ? 0.55 : 0.9;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = isHeld ? '#ffffff' : color;
      ctx.lineWidth = isHeld ? 2.5 : 1.5;
      ctx.stroke();
    } else if (visual.noteStyle === 'circles') {
      const r = Math.min(laneWidth * 0.36, 24);
      ctx.beginPath();
      ctx.arc(cx, receptorY, r, 0, Math.PI * 2);
      ctx.fillStyle = isHeld ? color : 'rgba(30, 41, 59, 0.7)';
      ctx.globalAlpha = isHeld ? 0.45 : 0.9;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = isHeld ? '#ffffff' : color;
      ctx.lineWidth = isHeld ? 2.5 : 2;
      ctx.stroke();
    } else {
      const sz = Math.min(laneWidth * 0.72, 46);
      drawArrowNote(ctx, cx, receptorY, sz, lane, laneCount, isHeld ? '#ffffff' : color, !isHeld);
    }

    // Keybind label near receptor edge
    const labelY = isDownscroll ? Math.min(height - 14, receptorY + 28) : Math.max(18, receptorY - 26);
    ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isHeld ? '#ffffff' : 'rgba(148, 163, 184, 0.8)';
    ctx.fillText(formatKeyCode(bindings[lane]), cx, labelY);
  }

  // Render notes (clipped to playfield height so holds clamp nicely)
  const runtimeNotes = judgement.getRuntimeNotes();

  for (const rn of runtimeNotes) {
    const n = rn.note;
    if (rn.state === 'hit' || rn.state === 'completed') continue;
    // Skip notes completely outside visible range
    if (n.timeMs > songTimeMs + scrollWindowMs + 180) continue;
    if (n.endTimeMs < songTimeMs - 260 && rn.state !== 'holding') continue;

    const lane = n.lane;
    const x = fieldLeft + lane * laneWidth;
    const cx = x + laneWidth / 2;
    const color = laneColors[lane];
    const isDroppedOrMissed = rn.state === 'dropped' || rn.state === 'missed';
    const isHolding = rn.state === 'holding';

    const headY = isHolding ? receptorY : timeToY(n.timeMs);

    if (n.type === 'hold') {
      const tailY = timeToY(n.endTimeMs);
      const bodyTop = Math.min(headY, tailY);
      const bodyBottom = Math.max(headY, tailY);
      const bodyHeight = bodyBottom - bodyTop;
      const bodyWidth = Math.max(16, (laneWidth - notePadX * 2) * 0.62);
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

        // Active glow border while holding
        if (isHolding) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.shadowColor = color;
          ctx.shadowBlur = 14;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Tail cap
      ctx.save();
      ctx.globalAlpha = isDroppedOrMissed ? 0.35 : 0.95;
      drawRoundedRect(ctx, bodyX - 2, tailY - 4, bodyWidth + 4, 8, 3);
      ctx.fillStyle = isDroppedOrMissed ? '#64748b' : '#f8fafc';
      ctx.fill();
      ctx.restore();
    }

    // Draw note head
    ctx.save();
    if (isDroppedOrMissed) {
      ctx.globalAlpha = 0.35;
    }
    const drawColor = isDroppedOrMissed ? '#64748b' : color;
    if (visual.noteStyle === 'bars') {
      drawRoundedRect(
        ctx,
        x + notePadX,
        headY - noteHeight / 2,
        laneWidth - notePadX * 2,
        noteHeight,
        4
      );
      ctx.fillStyle = drawColor;
      if (isHolding) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 18;
      }
      ctx.fill();
      // Subtle top highlight stripe
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.fillRect(x + notePadX + 2, headY - noteHeight / 2 + 2, laneWidth - notePadX * 2 - 4, 3);
    } else if (visual.noteStyle === 'circles') {
      const r = Math.min(laneWidth * 0.35, 23);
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
      const sz = Math.min(laneWidth * 0.72, 46);
      if (isHolding) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 16;
      }
      drawArrowNote(ctx, cx, headY, sz, lane, laneCount, drawColor, false);
    }
    ctx.restore();
  }

  // Lane Cover (Hidden / Sudden+)
  if (visual.laneCoverPct > 0) {
    const coverH = Math.round((visual.laneCoverPct / 100) * scrollSpanPx);
    ctx.fillStyle = '#020617';
    if (visual.laneCoverMode === 'sudden') {
      // Covers incoming note spawn area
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
      // Hidden+: covers near the receptor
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

  // --- On-Canvas HUD ---
  const centerX = width / 2;

  // Live Accuracy % (top-left of playfield or flanking left)
  const hudLeftX = fieldLeft > 150 ? fieldLeft - 24 : fieldLeft + 12;
  const hudLeftAlign: CanvasTextAlign = fieldLeft > 150 ? 'right' : 'left';
  ctx.textAlign = hudLeftAlign;
  ctx.textBaseline = 'top';
  ctx.font = '700 28px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(`${judgement.getAccuracy().toFixed(2)}%`, hudLeftX, 24);
  ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
  ctx.fillStyle = '#64748b';
  ctx.fillText('ACCURACY', hudLeftX, 56);

  // Live NPS & BPM (flanking right)
  const hudRightX = width - fieldRight > 150 ? fieldRight + 24 : fieldRight - 12;
  const hudRightAlign: CanvasTextAlign = width - fieldRight > 150 ? 'left' : 'right';
  ctx.textAlign = hudRightAlign;
  ctx.font = '700 24px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#38bdf8';
  ctx.fillText(`${Math.round(bpm)}`, hudRightX, 24);
  ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
  ctx.fillStyle = '#64748b';
  ctx.fillText(rampLabel ? rampLabel : 'BPM', hudRightX, 52);

  const liveNps = judgement.getLiveNps(songTimeMs);
  ctx.font = '700 20px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(`${liveNps}`, hudRightX, 78);
  ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
  ctx.fillStyle = '#64748b';
  ctx.fillText('LIVE NPS', hudRightX, 102);

  // Combo popup (center upper-middle)
  const combo = judgement.getCombo();
  const comboY = isDownscroll ? Math.round(height * 0.36) : Math.round(height * 0.62);
  if (combo > 0) {
    const dtCombo = perfNowMs - judgement.getLastComboChangePerfMs();
    const scale = dtCombo < 90 ? 1 + (1 - dtCombo / 90) * 0.16 : 1;
    ctx.save();
    ctx.translate(centerX, comboY);
    ctx.scale(scale, scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 44px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
    ctx.fillText(String(combo), 0, 0);
    ctx.restore();
  }

  // Judgement popup
  const popup = judgement.getLastPopup();
  if (popup) {
    const age = perfNowMs - popup.perfTimeMs;
    if (age < 480) {
      const alpha = Math.max(0, 1 - age / 480);
      const popScale = age < 75 ? 1.18 - (age / 75) * 0.18 : 1;
      const judgeY = comboY + 42;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(centerX, judgeY);
      ctx.scale(popScale, popScale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 20px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = JUDGEMENT_COLORS[popup.judgement];
      const text = popup.isLnDrop ? 'LN DROP' : JUDGEMENT_LABELS[popup.judgement];
      ctx.fillText(text, 0, 0);
      if (popup.errorMs !== null) {
        ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = popup.errorMs < 0 ? '#22d3ee' : '#fb923c';
        ctx.fillText(
          `${popup.errorMs > 0 ? '+' : ''}${Math.round(popup.errorMs)} ms`,
          0,
          19
        );
      }
      ctx.restore();
    }
  }

  // Live Hit Error Bar (centered at 0 ms: early left cyan, late right orange)
  const windows = judgement.getWindows();
  const barWidth = Math.min(260, fieldWidth + 20);
  const barHeight = 8;
  const barLeft = centerX - barWidth / 2;
  const barY = isDownscroll ? Math.min(height - 34, receptorY + 48) : Math.max(22, receptorY - 56);
  const maxErr = windows.bad;

  // Background window bands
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

  // Recent error ticks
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

  // Center 0ms hairline
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(centerX - 1, barY - 5, 2, barHeight + 10);

  // Moving average marker triangle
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
    ctx.font = '800 18px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const by = Math.round(height * 0.2);
    const tw = ctx.measureText(bannerText).width + 32;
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
    const ty = 28;
    const tw = ctx.measureText(toastText).width + 20;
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
    ctx.fillStyle = 'rgba(2, 6, 23, 0.62)';
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 32px ui-sans-serif, system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText('PAUSED', centerX, height / 2 - 12);
    ctx.font = '500 13px ui-sans-serif, system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('Press Esc to Resume · ` to Restart', centerX, height / 2 + 20);
  } else if (!isPlaying) {
    // Ready hint overlay when stopped
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 13px ui-sans-serif, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    ctx.fillText('Press Enter or click Start Drill', centerX, Math.round(height * 0.48));
  }
}
