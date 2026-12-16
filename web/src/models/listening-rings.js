/** @import { TimelineDay } from './types.js' */

/**
 * Listening as the rings of a record. Each ring holds the plays in each hour of the day.
 *
 * @typedef {object} Rings
 * @property {'day' | 'week' | 'month' | 'plays'} unit What one ring stands for.
 * @property {number} size How many of them. Always 1 for a stretch of time.
 * @property {number[][]} rings From the label outwards, which is oldest first.
 */

/** More rings than this run together at the size a card draws them. */
const MOST_RINGS = 60;

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * One ring per day, week or month, the shortest of them that keeps the rings apart.
 * A stretch without plays keeps its ring, so distance from the label stays time.
 *
 * @param {readonly TimelineDay[]} days
 * @param {{ span?: { from: string, to: string } | null, most?: number }} [options] `span`
 *   limits the rings to those days. They run from the first play to the last without it.
 * @returns {Rings}
 */
export function ringsOverTime(days, { span, most = MOST_RINGS } = {}) {
  const from = span?.from ?? days[0]?.day;
  const to = span?.to ?? days.at(-1)?.day;
  if (!from || !to) return { unit: 'day', size: 1, rings: [] };

  const length = dayNumber(to) - dayNumber(from) + 1;
  const unit = length <= most ? 'day' : length <= most * 7 ? 'week' : 'month';
  /** @param {string} day */
  const ringOf = (day) => {
    if (unit === 'month') return monthNumber(day) - monthNumber(from);
    return Math.floor((dayNumber(day) - dayNumber(from)) / (unit === 'week' ? 7 : 1));
  };

  const rings = Array.from({ length: ringOf(to) + 1 }, emptyDay);
  for (const { day, hours } of days) {
    const ring = day >= from && day <= to ? rings[ringOf(day)] : undefined;
    if (ring) hours.forEach((plays, hour) => (ring[hour] = (ring[hour] ?? 0) + plays));
  }
  return { unit, size: 1, rings };
}

/**
 * One ring per play, or per 2, 5, 10 and so on once there are too many to tell apart.
 *
 * @param {readonly number[]} playHours The hour of day of each play, oldest first.
 * @param {number} [most] Rings that stay apart in the room there is.
 * @returns {Rings}
 */
export function ringsOverPlays(playHours, most = MOST_RINGS) {
  const size = playsPerRing(playHours.length, Math.min(most, MOST_RINGS));
  const rings = Array.from({ length: Math.ceil(playHours.length / size) }, emptyDay);
  playHours.forEach((hour, i) => {
    const ring = rings[Math.floor(i / size)];
    if (ring) ring[hour] = (ring[hour] ?? 0) + 1;
  });
  return { unit: 'plays', size, rings };
}

/**
 * The smallest round number of plays per ring that keeps a record within `most` rings.
 *
 * @param {number} plays
 * @param {number} [most]
 */
export function playsPerRing(plays, most = MOST_RINGS) {
  for (let ten = 1; ; ten *= 10) {
    for (const step of [1, 2, 5]) {
      if (plays / (step * ten) <= most) return step * ten;
    }
  }
}

/**
 * Plays per hour on each weekday, keyed as the weekday stat names them.
 *
 * @param {readonly TimelineDay[]} days
 * @returns {Map<string, number[]>}
 */
export function playsByWeekday(days) {
  const result = new Map(WEEKDAYS.map((name) => [name, emptyDay()]));
  for (const { day, hours } of days) {
    const name = WEEKDAYS[new Date(dayNumber(day) * DAY_MS).getUTCDay()] ?? '';
    const total = result.get(name);
    hours.forEach((plays, hour) => {
      if (total) total[hour] = (total[hour] ?? 0) + plays;
    });
  }
  return result;
}

/**
 * Plays on each day of each month, keyed by YYYY-MM.
 *
 * @param {readonly TimelineDay[]} days
 * @returns {Map<string, number[]>}
 */
export function playsByMonthDay(days) {
  /** @type {Map<string, number[]>} */
  const result = new Map();
  for (const { day, hours } of days) {
    const month = day.slice(0, 7);
    const plays = result.get(month) ?? new Array(31).fill(0);
    plays[Number(day.slice(8)) - 1] = hours.reduce((sum, n) => sum + n, 0);
    result.set(month, plays);
  }
  return result;
}

const DAY_MS = 86_400_000;

/** @param {string} iso */
function dayNumber(iso) {
  return Date.parse(`${iso}T00:00:00Z`) / DAY_MS;
}

/** @param {string} iso */
function monthNumber(iso) {
  return Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7));
}

/** @returns {number[]} */
function emptyDay() {
  return new Array(24).fill(0);
}
