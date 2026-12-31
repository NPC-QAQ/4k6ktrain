import { describe, expect, it } from 'vitest';
import { classifyDevice, computePlayfieldLayout } from '../layout.ts';
import { DEFAULT_VISUAL_SETTINGS, type ScrollDirection, type VisualSettings } from '../../types/index.ts';

const VIEWPORTS: Array<[number, number]> = [
  // Portrait phones (16:9, 19.5:9, 20:9, 21:9)
  [375, 667],
  [360, 800],
  [390, 844],
  [430, 932],
  [360, 840],
  // Landscape phones
  [667, 375],
  [844, 390],
  [915, 412],
  // Tablets
  [768, 1024],
  [1024, 1366],
  [1180, 820],
  // Desktop / QHD / Ultrawide / 4K / 5K
  [1280, 720],
  [1920, 1080],
  [2560, 1440],
  [3440, 1440],
  [3840, 2160],
  [5120, 2880],
];

const LANE_COUNTS: Array<4 | 6> = [4, 6];
const DIRECTIONS: ScrollDirection[] = ['downscroll', 'upscroll'];
const RECEPTOR_POSITIONS = [55, 84, 95];

describe('Phase 1: High-Res & Multi-Ratio Mobile Layout Solver', () => {
  it('classifies all 6 device classes accurately', () => {
    expect(classifyDevice(390, 844)).toBe('mobile_portrait');
    expect(classifyDevice(360, 800)).toBe('mobile_portrait');
    expect(classifyDevice(667, 375)).toBe('mobile_landscape');
    expect(classifyDevice(844, 390)).toBe('mobile_landscape');
    expect(classifyDevice(915, 412)).toBe('mobile_landscape');
    expect(classifyDevice(768, 1024)).toBe('tablet');
    expect(classifyDevice(1024, 1366)).toBe('tablet');
    expect(classifyDevice(1280, 720)).toBe('desktop');
    expect(classifyDevice(1920, 1080)).toBe('desktop');
    expect(classifyDevice(2560, 1080)).toBe('ultrawide');
    expect(classifyDevice(3440, 1440)).toBe('ultrawide');
    expect(classifyDevice(2560, 1440)).toBe('uhd');
    expect(classifyDevice(3840, 2160)).toBe('uhd');
    expect(classifyDevice(5120, 2880)).toBe('uhd');
  });

  it('guarantees zero overflow, zero HUD clipping, and positive dimensions across 17 viewports', () => {
    for (const [width, height] of VIEWPORTS) {
      for (const laneCount of LANE_COUNTS) {
        for (const scrollDirection of DIRECTIONS) {
          for (const receptorPositionPct of RECEPTOR_POSITIONS) {
            for (const autoResize of [true, false]) {
              const visual: VisualSettings = {
                ...DEFAULT_VISUAL_SETTINGS,
                autoResize,
                scrollDirection,
                receptorPositionPct,
              };
              const layout = computePlayfieldLayout({ width, height, laneCount, visual });
              const tag = `${width}x${height} ${laneCount}K ${scrollDirection} pos=${receptorPositionPct}% auto=${autoResize}`;

              expect(layout.laneWidth, tag).toBeGreaterThan(0);
              expect(layout.fieldWidth, tag).toBe(layout.laneWidth * laneCount);
              expect(layout.fieldLeft, tag).toBeGreaterThanOrEqual(0);
              expect(layout.fieldRight, tag).toBeLessThanOrEqual(width);
              expect(layout.noteHeight, tag).toBeGreaterThan(0);
              expect(layout.laneWidth - layout.notePadX * 2, tag).toBeGreaterThan(0);
              expect(layout.scrollSpanPx, tag).toBeGreaterThan(0);

              expect(layout.errorBarLeft, tag).toBeGreaterThanOrEqual(0);
              expect(layout.errorBarLeft + layout.errorBarWidth, tag).toBeLessThanOrEqual(width);
              expect(layout.errorBarY, tag).toBeGreaterThanOrEqual(16);
              expect(layout.errorBarY + layout.errorBarHeight, tag).toBeLessThanOrEqual(height - 16);

              expect(layout.keybindLabelY, tag).toBeGreaterThanOrEqual(16);
              expect(layout.keybindLabelY, tag).toBeLessThanOrEqual(height - 16);

              expect(layout.comboY, tag).toBeGreaterThanOrEqual(16);
              expect(layout.judgementY, tag).toBeLessThanOrEqual(height - 16);

              if (layout.deviceClass === 'mobile_portrait') {
                expect(layout.hudLayout, tag).toBe('top_bar');
              }
            }
          }
        }
      }
    }
  });

  it('scales UHD (4K/5K) proportionally larger than FHD (1080p)', () => {
    for (const laneCount of LANE_COUNTS) {
      const fhd = computePlayfieldLayout({
        width: 1920,
        height: 1080,
        laneCount,
        visual: { ...DEFAULT_VISUAL_SETTINGS, autoResize: true },
      });
      const uhd = computePlayfieldLayout({
        width: 3840,
        height: 2160,
        laneCount,
        visual: { ...DEFAULT_VISUAL_SETTINGS, autoResize: true },
      });
      const fiveK = computePlayfieldLayout({
        width: 5120,
        height: 2880,
        laneCount,
        visual: { ...DEFAULT_VISUAL_SETTINGS, autoResize: true },
      });

      expect(uhd.laneWidth).toBeGreaterThan(fhd.laneWidth * 1.5);
      expect(fiveK.laneWidth).toBeGreaterThanOrEqual(uhd.laneWidth);
      expect(uhd.hudScale).toBeGreaterThan(fhd.hudScale);
    }
  });

  it('keeps landscape phone lanes readable (>= 48px) for both 4K and 6K', () => {
    const landscapePhones: Array<[number, number]> = [
      [667, 375],
      [844, 390],
      [915, 412],
    ];
    for (const [width, height] of landscapePhones) {
      for (const laneCount of LANE_COUNTS) {
        const layout = computePlayfieldLayout({
          width,
          height,
          laneCount,
          visual: { ...DEFAULT_VISUAL_SETTINGS, autoResize: true },
        });
        expect(layout.laneWidth, `${width}x${height} ${laneCount}K`).toBeGreaterThanOrEqual(48);
      }
    }
  });

  it('scales playfieldScale (0.5–1.6) and manual laneWidthPx (36–180) monotonically without overflow', () => {
    const testViewports: Array<[number, number]> = [
      [390, 844],
      [1920, 1080],
      [3840, 2160],
    ];
    const scales = [0.5, 0.75, 1.0, 1.3, 1.6];
    const manualWidths = [36, 68, 110, 150, 180];

    for (const [width, height] of testViewports) {
      for (const laneCount of LANE_COUNTS) {
        let prevScaledWidth = 0;
        let firstScaledWidth = 0;
        for (const scale of scales) {
          const layout = computePlayfieldLayout({
            width,
            height,
            laneCount,
            visual: { ...DEFAULT_VISUAL_SETTINGS, autoResize: true, playfieldScale: scale },
          });
          const tag = `auto ${width}x${height} ${laneCount}K scale=${scale}`;
          expect(layout.laneWidth, tag).toBeGreaterThanOrEqual(prevScaledWidth);
          expect(layout.fieldLeft, tag).toBeGreaterThanOrEqual(0);
          expect(layout.fieldRight, tag).toBeLessThanOrEqual(width);
          expect(layout.errorBarLeft, tag).toBeGreaterThanOrEqual(0);
          expect(layout.errorBarLeft + layout.errorBarWidth, tag).toBeLessThanOrEqual(width);
          if (scale === scales[0]) firstScaledWidth = layout.laneWidth;
          prevScaledWidth = layout.laneWidth;
        }
        expect(prevScaledWidth, `auto widen ${width}x${height} ${laneCount}K`).toBeGreaterThan(
          firstScaledWidth
        );

        let prevManualWidth = 0;
        let firstManualWidth = 0;
        for (const lw of manualWidths) {
          const layout = computePlayfieldLayout({
            width,
            height,
            laneCount,
            visual: { ...DEFAULT_VISUAL_SETTINGS, autoResize: false, laneWidthPx: lw },
          });
          const tag = `manual ${width}x${height} ${laneCount}K lw=${lw}`;
          expect(layout.laneWidth, tag).toBeGreaterThanOrEqual(prevManualWidth);
          expect(layout.fieldLeft, tag).toBeGreaterThanOrEqual(0);
          expect(layout.fieldRight, tag).toBeLessThanOrEqual(width);
          expect(layout.errorBarLeft, tag).toBeGreaterThanOrEqual(0);
          expect(layout.errorBarLeft + layout.errorBarWidth, tag).toBeLessThanOrEqual(width);
          if (lw === manualWidths[0]) firstManualWidth = layout.laneWidth;
          prevManualWidth = layout.laneWidth;
        }
        expect(prevManualWidth, `manual widen ${width}x${height} ${laneCount}K`).toBeGreaterThan(
          firstManualWidth
        );
      }
    }
  });
});
