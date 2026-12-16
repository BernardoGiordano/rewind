import { playsPerRing, ringsOverPlays, ringsOverTime } from '../../../models/listening-rings.js';

/** @import { Slide, StatType, TimelineDay } from '../../../models/types.js' */
/** @import { Rings } from '../../../models/listening-rings.js' */

/** The slides whose grooves follow listening over time. @type {ReadonlySet<StatType>} */
export const TIMELINE_STATS = new Set([
  'summary',
  'monthly-trends',
  'day-of-week',
  'streak',
  'late-night',
  'recap',
]);

/** The late night slide counts plays from midnight until this hour. */
export const NIGHT_ENDS = 5;

/** A streak reads as a run of days, so it keeps one ring per day for longer. */
const MOST_STREAK_DAYS = 120;

/** Rings that fit around a small cover. */
const MOST_SMALL_RINGS = 14;

/**
 * The record a slide plays, or null when it draws something else or waits for its data.
 *
 * @param {Slide} slide
 * @param {readonly TimelineDay[] | null} timeline
 * @returns {Rings | null}
 */
export function ringsOf(slide, timeline) {
  if (slide.playHours.length > 0) return ringsOverPlays(slide.playHours);
  if (!timeline) return null;
  switch (slide.type) {
    case 'summary':
    case 'recap':
      return ringsOverTime(timeline);
    case 'streak':
      return slide.span && ringsOverTime(timeline, { span: slide.span, most: MOST_STREAK_DAYS });
    case 'late-night': {
      const { rings, ...meaning } = ringsOverTime(timeline);
      return {
        ...meaning,
        rings: rings.map((hours) => hours.map((plays, hour) => (hour < NIGHT_ENDS ? plays : 0))),
      };
    }
    default:
      return null;
  }
}

/**
 * Plays per ring on the small records of a list, the same for all so they compare.
 *
 * @param {Slide} slide
 */
export function playsPerSmallRing(slide) {
  return playsPerRing(Math.max(...slide.rows.map((row) => row.plays), 1), MOST_SMALL_RINGS);
}

/**
 * The line that explains the artwork, as a message key with its count.
 *
 * @param {Slide} slide
 * @param {readonly TimelineDay[] | null} timeline
 * @returns {{ key: string, count: number } | null}
 */
export function legendOf(slide, timeline) {
  switch (slide.type) {
    case 'listening-clock':
    case 'day-of-week':
      return { key: 'cards.playsByHour', count: 1 };
    case 'monthly-trends':
      return { key: 'cards.playsByDay', count: 1 };
    case 'song-of-month':
      return { key: 'cards.rings.plays', count: playsPerSmallRing(slide) };
    default: {
      const record = ringsOf(slide, timeline);
      if (!record || record.rings.length === 0) return null;
      return { key: `cards.rings.${record.unit}`, count: record.size };
    }
  }
}
