import type { VisualSettings } from '../types/index.ts';

export type DeviceClass = 'compact' | 'tablet' | 'desktop' | 'ultrawide';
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
  if (width < 640) return 'compact';
  if (width < 1024) return 'tablet';
  if (width >= 2200 || (width >= 1800 && width / safeH >= 2.0)) return 'ultrawide';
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
  const sideMargin = width < 480 ? 10 : width < 768 ? 16 : 24;
  const maxFieldWidth = Math.max(120, width - sideMargin * 2);

  let laneWidth: number;
  if (visual.autoResize) {
    const widthRatioMap: Record<DeviceClass, number> = {
      compact: 0.9,
      tablet: 0.66,
      desktop: 0.42,
      ultrawide: 0.3,
    };
    const heightDriven = height * (laneCount === 4 ? 0.095 : 0.078);
    const widthDriven = (width * widthRatioMap[deviceClass]) / laneCount;
    const baseLaneWidth = clamp(Math.min(heightDriven, widthDriven), 36, 112);
    const scale = clamp(visual.playfieldScale, 0.6, 1.4);
    laneWidth = clamp(baseLaneWidth * scale, 24, Math.min(130, maxFieldWidth / laneCount));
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

  const autoScaleFactor = visual.autoResize ? clamp(laneWidth / 68, 0.65, 1.35) : 1;
  const noteHeight = Math.max(
    6,
    Math.round(clamp(visual.playingBarHeightPx, 8, 36) * autoScaleFactor)
  );
  const hitLineThickness = clamp(visual.playingBarLineThicknessPx, 1, 8);
  const playingBarOpacity = clamp(visual.playingBarOpacity, 0.2, 1.0);
  const notePadX = Math.max(
    0,
    Math.min(Math.floor(laneWidth * 0.25), Math.round(clamp(visual.lanePaddingPx, 0, 12)))
  );

  const hudScale = clamp(Math.min(width / 1280, height / 720) * 0.4 + 0.6, 0.72, 1.25);
  const hudLayout: HudLayoutMode = fieldLeft >= 150 ? 'flanked' : 'top_bar';
  const topBarHeight = hudLayout === 'top_bar' ? Math.round(42 * Math.max(0.85, hudScale)) : 0;
  const topSafeY = hudLayout === 'top_bar' ? topBarHeight + 16 : 16;

  // Accuracy / BPM / NPS coordinates
  const accX = hudLayout === 'flanked' ? fieldLeft - 24 : Math.max(16, Math.round(width * 0.18));
  const accY = hudLayout === 'flanked' ? 24 : Math.round(topBarHeight / 2);
  const accAlign: 'left' | 'right' | 'center' = hudLayout === 'flanked' ? 'right' : 'center';

  const bpmX = hudLayout === 'flanked' ? fieldRight + 24 : Math.round(width * 0.5);
  const bpmY = hudLayout === 'flanked' ? 24 : Math.round(topBarHeight / 2);
  const bpmAlign: 'left' | 'right' | 'center' = hudLayout === 'flanked' ? 'left' : 'center';

  const npsX = hudLayout === 'flanked' ? fieldRight + 24 : Math.min(width - 16, Math.round(width * 0.82));
  const npsY = hudLayout === 'flanked' ? 78 : Math.round(topBarHeight / 2);

  // Keybind label and Hit Error Bar safe placement (never clip outside [16, height - 16])
  const halfBar = Math.ceil(noteHeight / 2);
  const errorBarHeight = 8;
  const errorBarWidth = Math.min(
    260,
    Math.max(120, fieldWidth - 16),
    Math.max(80, width - 32)
  );
  const errorBarLeft = Math.round((width - errorBarWidth) / 2);

  const outerLabelOffset = halfBar + 16;
  const outerErrOffset = halfBar + 34;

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
      errorBarY = receptorY - halfBar - 30 - errorBarHeight;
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
      errorBarY = receptorY + halfBar + 30;
    }
  }

  keybindLabelY = clamp(Math.round(keybindLabelY), 16, height - 16);
  errorBarY = clamp(Math.round(errorBarY), 16, height - 16 - errorBarHeight);

  // Combo & Judgement popup safely inside scroll area
  const rawComboY = isDownscroll ? Math.round(height * 0.34) : Math.round(height * 0.62);
  const comboMinY = Math.max(topSafeY + 28, 56);
  const comboMaxY = Math.max(comboMinY, height - 88);
  const comboY = clamp(rawComboY, comboMinY, comboMaxY);
  const judgementY = clamp(comboY + Math.round(40 * Math.max(0.85, hudScale)), comboY + 28, height - 24);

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
