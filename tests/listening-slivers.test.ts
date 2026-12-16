import { describe, expect, it } from 'vitest';

import { sliversOf } from '../web/src/models/listening-slivers.js';

const names = (count: number, prefix = 'album') =>
  Array.from({ length: count }, (_, i) => `${prefix}${i}`);

describe('sliversOf', () => {
  it('gives every day or play a sliver, in order', () => {
    expect(sliversOf([['b', 'a', 'a', 'c', 'a']])).toEqual([['b', 'a', 'a', 'c', 'a']]);
  });

  it('skips days without an album', () => {
    expect(sliversOf([['a', '', 'b']])).toEqual([['a', 'b']]);
  });

  it('keeps the most frequent albums when there are too many covers', () => {
    expect(sliversOf([['a', 'b', 'c', 'b', 'c', 'd', 'c']], 2)).toEqual([
      ['b', 'c', 'b', 'c', 'c'],
    ]);
  });

  it('picks evenly among albums that are equally frequent', () => {
    const [slivers = []] = sliversOf([names(100)], 10);

    expect(slivers).toHaveLength(10);
    expect(Number(slivers.at(-1)?.slice(5))).toBeGreaterThanOrEqual(80);
  });

  it('shares the covers between lists and leaves none of them empty', () => {
    const lists = sliversOf([[...names(8), ...names(8)], ['x', 'y', 'y'], ['z']], 4);

    expect(new Set(lists.flat()).size).toBe(4);
    expect(lists[1]).toEqual(['y', 'y']);
    expect(lists[2]).toEqual(['z']);
  });

  it('keeps the days of the first list before those of the others', () => {
    const [first, second] = sliversOf([names(6), Array(9).fill('x').concat(names(6, 'other'))], 7);

    expect(first).toHaveLength(6);
    expect(new Set(second)).toEqual(new Set(['x']));
  });

  it('thins a long history evenly', () => {
    const days = names(1500).map((_, i) => `album${Math.floor(i / 100)}`);
    const [slivers = []] = sliversOf([days]);

    expect(slivers.length).toBeLessThanOrEqual(365);
    expect(new Set(slivers).size).toBe(15);
  });

  it('never goes over the covers a card may load', () => {
    expect(new Set(sliversOf(names(80).map((name) => [name])).flat()).size).toBe(60);
  });
});
