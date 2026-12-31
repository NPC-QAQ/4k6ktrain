import type { VisualSettings } from '../types/index.ts';

export type DeviceClass =
  | 'mobile_portrait'
  | 'mobile_landscape'
  | 'tablet'
  | 'desktop'
  | 'ultrawide'
  | 'uhd';

export type HudLayoutMode = 'flanked' | 'top_bar';

export interface PlayfieldLayout {
  width: number;
  height: number;
  deviceClass: DeviceClass;
  hudLayout: HudLayoutMode;
  hudScale: number;

  laneCount: 4 | 6;
  laneWidth: number;
  fieldWidth: number;
  fieldLeft: number;
  fieldRight: number;

  isDownscroll: boolean;
  receptorY: number;
  scrollSpanPx: number;

  noteHeight: number;
  notePadX: number;
  hitLineThickness: number;
  playingBarOpacity: number;

  topBarHeight: number;
  topSafeY: number;

  accX: number;
  accY: number;
  accAlign: 'left' | 'right' | 'center';
  bpmX: number;
  bpmY: number;
  bpmAlign: 'left' | 'right' | 'center';
  npsX: number;
  npsY: number;

  comboY: number;
  judgementY: number;

  keybindLabelY: number;

  errorBarLeft: number;
  errorBarY: number;
  errorBarWidth: number;
  errorBarHeight: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function classifyDevice(width: number, height: number): DeviceClass {
  const safeH = Math.max(1, height);
  if (height <= 500 && width > height) return 'mobile_landscape';
  if (width < 640 && height >= width) return 'mobile_portrait';
  if (width < 1024 || (width < 1200 && height > width)) return 'tablet';
  if (width >= 1800 && width / safeH >= 2.0) return 'ultrawide';
  if (width >= 2400 || height >= 1350) return 'uhd';
  return 'desktop';
}

export function computePlayfieldLayout(params: {
  width: number;
  height: number;
  laneCount: 4 | 6;
  visual: VisualSettings;
}): PlayfieldLayout {
  const width = Math.max(200, Math.round(params.width));
  const height = Math.max(200, Math.round(params.height));
  const laneCount = params.laneCount;
  const { visual } = params;

  const deviceClass = classifyDevice(width, height);
  const sideMargin =
    deviceClass === 'mobile_portrait'
      ? width < 420
        ? 4
        : 8
      : deviceClass === 'mobile_landscape'
      ? 10
      : deviceClass === 'tablet'
      ? 16
      : 24;
  const maxFieldWidth = Math.max(120, width - sideMargin * 2);

  let laneWidth: number;
  if (visual.autoResize) {
    let baseLaneWidth: number;
    let maxScaledLane: number;

    if (deviceClass === 'mobile_portrait') {
      const widthRatio = laneCount === 6 ? 0.96 : 0.92;
      baseLaneWidth = clamp((width * widthRatio) / laneCount, 36, 112);
      maxScaledLane = 130;
    } else if (deviceClass === 'mobile_landscape') {
      // Drive from width instead of short landscape height so lanes stay thumb-friendly
      const widthRatio = laneCount === 6 ? 0.78 : 0.64;
      baseLaneWidth = clamp((width * widthRatio) / laneCount, 46, 112);
      maxScaledLane = 130;
    } else if (deviceClass === 'tablet') {
      const isPortrait = height > width;
      const widthRatio = isPortrait
        ? laneCount === 6
          ? 0.86
          : 0.76
        : laneCount === 6
        ? 0.72
        : 0.6;
      baseLaneWidth = clamp((width * widthRatio) / laneCount, 48, 136);
      maxScaledLane = 160;
    } else if (deviceClass === 'uhd') {
      const heightDriven = height * (laneCount === 4 ? 0.095 : 0.078);
      const widthDriven = (width * (laneCount === 4 ? 0.36 : 0.42)) / laneCount;
      baseLaneWidth = clamp(Math.min(heightDriven, widthDriven), 72, 220);
      maxScaledLane = 260;
    } else if (deviceClass === 'ultrawide') {
      const heightDriven = height * (laneCount === 4 ? 0.095 : 0.078);
      const widthDriven = (width * (laneCount === 4 ? 0.3 : 0.36)) / laneCount;
      baseLaneWidth = clamp(Math.min(heightDriven, widthDriven), 64, 185);
      maxScaledLane = 230;
    } else {
      const heightDriven = height * (laneCount === 4 ? 0.095 : 0.078);
      const widthDriven = (width * 0.42) / laneCount;
      baseLaneWidth = clamp(Math.min(heightDriven, widthDriven), 44, 112);
      maxScaledLane = 140;
    }

    const scale = clamp(visual.playfieldScale, 0.6, 1.4);
    laneWidth = clamp(baseLaneWidth * scale, 24, Math.min(maxScaledLane, maxFieldWidth / laneCount));
  } else {
    laneWidth = Math.min(clamp(visual.laneWidthPx, 36, 120), maxFieldWidth / laneCount);
  }

  laneWidth = Math.floor(laneWidth);
  const fieldWidth = laneWidth * laneCount;
  const fieldLeft = Math.max(0, Math.round((width - fieldWidth) / 2));
  const fieldRight = Math.min(width, fieldLeft + fieldWidth);

  const isDownscroll = visual.scrollDirection === 'downscroll';
  const clampedReceptorPct = clamp(visual.receptorPositionPct, 55, 95);
  const rawReceptorY = isDownscroll
    ? Math.round((clampedReceptorPct / 100) * height)
    : Math.round(((100 - clampedReceptorPct) / 100) * height);
  const receptorY = clamp(rawReceptorY, 24, height - 24);
  const scrollSpanPx = Math.max(80, isDownscroll ? receptorY : height - receptorY);

  const refScale = Math.min(width / 1280, height / 720);
  const hudScale = clamp(
    refScale <= 1 ? refScale * 0.4 + 0.6 : 1 + (refScale - 1) * 0.45,
    0.68,
    1.85
  );

  const autoScaleFactor = visual.autoResize ? clamp(laneWidth / 68, 0.62, 2.2) : 1;
  const noteHeight = Math.max(
    6,
    Math.round(clamp(visual.playingBarHeightPx, 8, 36) * autoScaleFactor)
  );
  const hitLineThickness = Math.max(
    1,
    Math.round(clamp(visual.playingBarLineThicknessPx, 1, 8) * clamp(autoScaleFactor, 0.75, 1.8))
  );
  const playingBarOpacity = clamp(visual.playingBarOpacity, 0.2, 1.0);
  const notePadX = Math.max(
    0,
    Math.min(
      Math.floor(laneWidth * 0.25),
      Math.round(clamp(visual.lanePaddingPx, 0, 12) * clamp(autoScaleFactor, 0.65, 1.8))
    )
  );

  const flankThreshold = Math.round(140 * clamp(hudScale, 0.85, 1.4));
  const hudLayout: HudLayoutMode =
    deviceClass === 'mobile_portrait' || fieldLeft < flankThreshold ? 'top_bar' : 'flanked';

  const topBarHeight =
    hudLayout === 'flanked'
      ? 0
      : deviceClass === 'mobile_landscape'
      ? Math.round(30 * clamp(hudScale, 0.85, 1.1))
      : Math.round(42 * clamp(hudScale, 0.85, 1.3));
  const topSafeY = hudLayout === 'top_bar' ? topBarHeight + 12 : 16;

  // Accuracy / BPM / NPS coordinates
  const flankOffset = Math.round(24 * clamp(hudScale, 0.9, 1.6));
  const accX = hudLayout === 'flanked' ? fieldLeft - flankOffset : Math.max(16, Math.round(width * 0.18));
  const accY = hudLayout === 'flanked' ? 24 : Math.round(topBarHeight / 2);
  const accAlign: 'left' | 'right' | 'center' = hudLayout === 'flanked' ? 'right' : 'center';

  const bpmX = hudLayout === 'flanked' ? fieldRight + flankOffset : Math.round(width * 0.5);
  const bpmY = hudLayout === 'flanked' ? 24 : Math.round(topBarHeight / 2);
  const bpmAlign: 'left' | 'right' | 'center' = hudLayout === 'flanked' ? 'left' : 'center';

  const npsX =
    hudLayout === 'flanked' ? fieldRight + flankOffset : Math.min(width - 16, Math.round(width * 0.82));
  const npsY =
    hudLayout === 'flanked'
      ? 24 + Math.round(54 * clamp(hudScale, 0.9, 1.7))
      : Math.round(topBarHeight / 2);

  // Keybind label and Hit Error Bar safe placement (never clip outside [16, height - 16])
  const halfBar = Math.ceil(noteHeight / 2);
  const errorBarHeight = Math.round(clamp(8 * hudScale, 6, 13));
  const errorBarWidth = Math.min(
    Math.round(300 * clamp(hudScale, 0.8, 1.6)),
    Math.max(120, fieldWidth - 16),
    Math.max(80, width - 32)
  );
  const errorBarLeft = Math.round((width - errorBarWidth) / 2);

  const outerLabelOffset = halfBar + Math.round(16 * clamp(hudScale, 0.85, 1.3));
  const outerErrOffset = halfBar + Math.round(34 * clamp(hudScale, 0.85, 1.3));

  let keybindLabelY: number;
  let errorBarY: number;

  if (isDownscroll) {
    const outerSpace = height - receptorY;
    if (outerSpace >= outerLabelOffset + 16) {
      keybindLabelY = receptorY + outerLabelOffset;
    } else {
      keybindLabelY = receptorY - outerLabelOffset;
    }

    if (outerSpace >= outerErrOffset + errorBarHeight + 16) {
      errorBarY = receptorY + outerErrOffset;
    } else {
      errorBarY = receptorY - halfBar - Math.round(28 * clamp(hudScale, 0.85, 1.2)) - errorBarHeight;
    }
  } else {
    const minTopBound = Math.max(16, hudLayout === 'top_bar' ? topBarHeight + 10 : 16);
    const outerSpace = receptorY - minTopBound;
    if (outerSpace >= outerLabelOffset) {
      keybindLabelY = receptorY - outerLabelOffset;
    } else {
      keybindLabelY = receptorY + outerLabelOffset;
    }

    if (outerSpace >= outerErrOffset + errorBarHeight) {
      errorBarY = receptorY - outerErrOffset - errorBarHeight;
    } else {
      errorBarY = receptorY + halfBar + Math.round(28 * clamp(hudScale, 0.85, 1.2));
    }
  }

  keybindLabelY = clamp(Math.round(keybindLabelY), 16, height - 16);
  errorBarY = clamp(Math.round(errorBarY), 16, height - 16 - errorBarHeight);

  // Combo & Judgement popup safely inside scroll area
  const comboGap = Math.round(36 * clamp(hudScale, 0.72, 1.5));
  const rawComboY = isDownscroll ? Math.round(height * 0.34) : Math.round(height * 0.62);
  const comboMinY = Math.max(topSafeY + 20, 44);
  const comboMaxY = Math.max(comboMinY, height - 16 - comboGap - 10);
  const comboY = clamp(rawComboY, comboMinY, comboMaxY);
  const judgementY = clamp(comboY + comboGap, comboY + 20, height - 16);

  return {
    width,
    height,
    deviceClass,
    hudLayout,
    hudScale,
    laneCount,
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
    topBarHeight,
    topSafeY,
    accX,
    accY,
    accAlign,
    bpmX,
    bpmY,
    bpmAlign,
    npsX,
    npsY,
    comboY,
    judgementY,
    keybindLabelY,
    errorBarLeft,
    errorBarY,
    errorBarWidth,
    errorBarHeight,
  };
}
