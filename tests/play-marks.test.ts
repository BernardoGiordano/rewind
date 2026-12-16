import { describe, expect, it } from 'vitest';

import { ringCount, sheetCount } from '../web/src/components/library/play-marks.js';

describe('ringCount', () => {
  it('draws no ring without plays, and one from the first play', () => {
    expect(ringCount(0, 'albums')).toBe(0);
    expect(ringCount(1, 'albums')).toBe(1);
    expect(ringCount(5, 'albums')).toBe(1);
    expect(ringCount(6, 'albums')).toBe(2);
  });

  it('stops at the rings that fit', () => {
    expect(ringCount(5000, 'albums')).toBe(14);
    expect(ringCount(5000, 'artists')).toBe(10);
  });
});

describe('sheetCount', () => {
  it('keeps a cover without plays uncut', () => {
    expect(sheetCount(0, 'albums')).toBe(0);
  });

  it('opens one more sheet at each step', () => {
    expect([1, 5, 15, 40].map((plays) => sheetCount(plays, 'albums'))).toEqual([2, 3, 4, 5]);
    expect([24, 25, 100, 250].map((plays) => sheetCount(plays, 'artists'))).toEqual([2, 3, 4, 5]);
  });
});
