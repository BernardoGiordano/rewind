// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { layerLegend, streakLayers } from '../web/src/components/slide/cutpaper/layers.js';
import type { Slide } from '../web/src/models/types.js';

describe('streakLayers', () => {
  it('draws one layer per full week', () => {
    expect(streakLayers({ from: '2026-02-09', to: '2026-05-12' })).toEqual({ count: 13, weeks: 1 });
    expect(streakLayers({ from: '2026-03-02', to: '2026-03-08' })).toEqual({ count: 1, weeks: 1 });
  });

  it('keeps one layer under a week', () => {
    expect(streakLayers({ from: '2026-03-02', to: '2026-03-04' })).toEqual({ count: 1, weeks: 0 });
  });

  it('puts several weeks in a layer once they would crowd', () => {
    expect(streakLayers({ from: '2025-01-01', to: '2025-12-31' })).toEqual({ count: 26, weeks: 2 });
  });

  it('counts whole days across a clock change', () => {
    expect(streakLayers({ from: '2026-03-23', to: '2026-04-05' }).count).toBe(2);
  });
});

describe('layerLegend', () => {
  const slide = (parts: Partial<Slide>) => parts as Slide;

  it('says what a layer of a streak stands for', () => {
    const span = { from: '2025-01-01', to: '2025-12-31' };
    expect(layerLegend(slide({ type: 'streak', span }))).toEqual({ key: 'cards.layers', count: 2 });
  });

  it('stays away when the layer is less than a week, and on other slides', () => {
    const span = { from: '2026-03-02', to: '2026-03-04' };
    expect(layerLegend(slide({ type: 'streak', span }))).toBeNull();
    expect(layerLegend(slide({ type: 'summary', span: null }))).toBeNull();
  });
});
