import { describe, expect, it } from 'vitest';

import {
  playsByMonthDay,
  playsByWeekday,
  playsPerRing,
  ringsOverPlays,
  ringsOverTime,
} from '../web/src/models/listening-rings.js';
import type { TimelineDay } from '../web/src/models/types.js';

/** A day with plays in the given hours. */
const day = (iso: string, plays: Record<number, number>): TimelineDay => ({
  day: iso,
  hours: Array.from({ length: 24 }, (_, hour) => plays[hour] ?? 0),
});

const total = (hours: readonly number[]) => hours.reduce((sum, plays) => sum + plays, 0);

describe('ringsOverTime', () => {
  it('draws a ring per day for a short stretch, days without plays included', () => {
    const { unit, rings } = ringsOverTime([
      day('2026-02-27', { 9: 2 }),
      day('2026-03-02', { 22: 1 }),
    ]);

    expect(unit).toBe('day');
    expect(rings.map(total)).toEqual([2, 0, 0, 1]);
    expect(rings[0]?.[9]).toBe(2);
  });

  it('draws a ring per week for a year, counted from the first play', () => {
    const { unit, rings } = ringsOverTime([
      day('2026-01-01', { 9: 1 }),
      day('2026-01-07', { 9: 2, 10: 1 }),
      day('2026-01-08', { 9: 4 }),
      day('2026-12-31', { 9: 5 }),
    ]);

    expect(unit).toBe('week');
    expect(rings).toHaveLength(53);
    expect(rings.map(total).filter(Boolean)).toEqual([4, 4, 5]);
    expect(rings[0]?.[9]).toBe(3);
  });

  it('draws a ring per month once weeks run together', () => {
    const { unit, rings } = ringsOverTime([
      day('2024-11-30', { 1: 1 }),
      day('2024-12-01', { 1: 2 }),
      day('2026-02-01', { 1: 3 }),
    ]);

    expect(unit).toBe('month');
    expect(rings.map(total)).toEqual([1, 2, ...new Array(13).fill(0), 3]);
  });

  it('keeps to the days of a span', () => {
    const days = [
      day('2026-01-01', { 1: 9 }),
      day('2026-01-03', { 1: 1 }),
      day('2026-01-09', { 1: 9 }),
    ];
    const { rings } = ringsOverTime(days, { span: { from: '2026-01-02', to: '2026-01-04' } });

    expect(rings.map(total)).toEqual([0, 1, 0]);
  });

  it('has no rings without plays', () => {
    expect(ringsOverTime([]).rings).toEqual([]);
  });
});

describe('ringsOverPlays', () => {
  it('draws a ring per play, at its hour, while they fit', () => {
    const { unit, size, rings } = ringsOverPlays([18, 7]);

    expect([unit, size]).toEqual(['plays', 1]);
    expect(rings.map((hours) => hours.indexOf(1))).toEqual([18, 7]);
  });

  it('puts several plays in a ring when there are many, and loses none', () => {
    const { size, rings } = ringsOverPlays(new Array(528).fill(12));

    expect(size).toBe(10);
    expect(rings).toHaveLength(53);
    expect(rings.reduce((sum, hours) => sum + total(hours), 0)).toBe(528);
  });
});

describe('playsPerRing', () => {
  it('picks the smallest round number that fits', () => {
    expect([1, 60, 61, 145, 528, 5000, 250_000].map((plays) => playsPerRing(plays))).toEqual([
      1, 1, 2, 5, 10, 100, 5000,
    ]);
    expect(playsPerRing(15, 14)).toBe(2);
  });
});

describe('chart rows', () => {
  const days = [
    day('2026-03-01', { 8: 1, 9: 2 }),
    day('2026-03-08', { 8: 1 }),
    day('2026-04-30', { 0: 4 }),
  ];

  it('adds up the hours of each weekday under the name the stat uses', () => {
    const plays = playsByWeekday(days);

    expect(plays.get('Sunday')?.slice(8, 10)).toEqual([2, 2]);
    expect(plays.get('Thursday')?.[0]).toBe(4);
    expect(total(plays.get('Monday') ?? [])).toBe(0);
  });

  it('counts plays per day of each month', () => {
    const plays = playsByMonthDay(days);

    expect([...plays.keys()]).toEqual(['2026-03', '2026-04']);
    expect(plays.get('2026-03')?.[0]).toBe(3);
    expect(plays.get('2026-03')?.[7]).toBe(1);
    expect(plays.get('2026-04')?.[29]).toBe(4);
  });
});
