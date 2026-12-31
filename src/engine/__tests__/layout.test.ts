import { describe, expect, it } from 'vitest';
import { classifyDevice, computePlayfieldLayout } from '../layout.ts';
import { DEFAULT_VISUAL_SETTINGS, type ScrollDirection, type VisualSettings } from '../../types/index.ts';

const VIEWPORTS: Array<[number, number]> = [
  [375, 667],
  [768, 1024],
  [1024, 600],
  [1280, 720],
  [1920, 1080],
  [2560, 1080],
];

const LANE_COUNTS: Array<4 | 6> = [4, 6];
const DIRECTIONS: ScrollDirection[] = ['downscroll', 'upscroll'];
const RECEPTOR_POSITIONS = [55, 84, 95];

describe('Phase 1: Responsive Playfield Layout Solver', () => {
  it('classifies device classes accurately', () => {
    expect(classifyDevice(375, 667)).toBe('compact');
    expect(classifyDevice(768, 1024)).toBe('tablet');
    expect(classifyDevice(1280, 720)).toBe('desktop');
    expect(classifyDevice(1920, 1080)).toBe('desktop');
    expect(classifyDevice(2560, 1080)).toBe('ultrawide');
  });

  it('guarantees zero overflow, zero HUD clipping, and positive dimensions across 6 viewports & extremes', () => {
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

              if (layout.fieldLeft >= 150) {
                expect(layout.hudLayout, tag).toBe('flanked');
              } else {
                expect(layout.hudLayout, tag).toBe('top_bar');
                expect(layout.topBarHeight, tag).toBeGreaterThan(0);
              }
            }
          }
        }
      }
    }
  });

  it('scales playfield proportionally with playfieldScale and playingBarHeightPx', () => {
    const small = computePlayfieldLayout({
      width: 1920,
      height: 1080,
      laneCount: 4,
      visual: { ...DEFAULT_VISUAL_SETTINGS, autoResize: true, playfieldScale: 0.7, playingBarHeightPx: 12 },
    });
    const large = computePlayfieldLayout({
      width: 1920,
      height: 1080,
      laneCount: 4,
      visual: { ...DEFAULT_VISUAL_SETTINGS, autoResize: true, playfieldScale: 1.3, playingBarHeightPx: 30 },
    });

    expect(large.laneWidth).toBeGreaterThan(small.laneWidth);
    expect(large.noteHeight).toBeGreaterThan(small.noteHeight);
  });
});
