import { describe, expect, it } from 'vitest';
import {
  bmsGnToScrollWindowMs,
  cmodToScrollWindowMs,
  computeAutoOffsetRecommendation,
  osuSpeedToScrollWindowMs,
  scrollWindowMsToBmsGn,
  scrollWindowMsToCmod,
  scrollWindowMsToOsuSpeed,
} from '../scrollConverter.ts';

describe('scrollConverter', () => {
  it('round-trips osu!mania scroll speed accurately', () => {
    for (const speed of [15, 20, 25, 30, 35]) {
      const ms = osuSpeedToScrollWindowMs(speed);
      const back = scrollWindowMsToOsuSpeed(ms);
      expect(Math.abs(back - speed)).toBeLessThanOrEqual(0.5);
    }
    expect(osuSpeedToScrollWindowMs(25)).toBeCloseTo(549, -1);
  });

  it('round-trips Etterna / StepMania CMod accurately', () => {
    const span = 600;
    for (const cmod of [500, 650, 800, 1000]) {
      const ms = cmodToScrollWindowMs(cmod, span);
      const back = scrollWindowMsToCmod(ms, span);
      expect(Math.abs(back - cmod)).toBeLessThanOrEqual(8);
    }
  });

  it('round-trips BMS Green Number accurately', () => {
    for (const gn of [200, 300, 350, 450, 550]) {
      const ms = bmsGnToScrollWindowMs(gn);
      const back = scrollWindowMsToBmsGn(ms);
      expect(Math.abs(back - gn)).toBeLessThanOrEqual(2);
    }
  });

  it('clamps out-of-range inputs safely', () => {
    expect(osuSpeedToScrollWindowMs(1)).toBe(1200);
    expect(osuSpeedToScrollWindowMs(100)).toBe(343);
    expect(bmsGnToScrollWindowMs(50)).toBe(300);
    expect(cmodToScrollWindowMs(100, 600)).toBe(1200);
  });
});

describe('computeAutoOffsetRecommendation', () => {
  it('returns null when hit count < 150', () => {
    expect(
      computeAutoOffsetRecommendation({
        judgedHitCount: 149,
        meanOffsetMs: 12,
        unstableRate: 110,
        currentAudioOffsetMs: 0,
      })
    ).toBeNull();
  });

  it('returns null when |meanOffsetMs| < 4', () => {
    expect(
      computeAutoOffsetRecommendation({
        judgedHitCount: 200,
        meanOffsetMs: 3.9,
        unstableRate: 100,
        currentAudioOffsetMs: 0,
      })
    ).toBeNull();
  });

  it('returns null when UR >= 220', () => {
    expect(
      computeAutoOffsetRecommendation({
        judgedHitCount: 200,
        meanOffsetMs: 10,
        unstableRate: 220,
        currentAudioOffsetMs: 0,
      })
    ).toBeNull();
  });

  it('recommends exact offset delta when thresholds are met', () => {
    const rec = computeAutoOffsetRecommendation({
      judgedHitCount: 180,
      meanOffsetMs: 8.4,
      unstableRate: 140,
      currentAudioOffsetMs: 10,
    });
    expect(rec).not.toBeNull();
    expect(rec?.deltaMs).toBe(8);
    expect(rec?.suggestedAudioOffsetMs).toBe(18);
  });

  it('handles negative (early) offset recommendation and clamping', () => {
    const rec = computeAutoOffsetRecommendation({
      judgedHitCount: 200,
      meanOffsetMs: -12.6,
      unstableRate: 150,
      currentAudioOffsetMs: -195,
    });
    expect(rec?.deltaMs).toBe(-13);
    expect(rec?.suggestedAudioOffsetMs).toBe(-200);
  });
});
