/** @import { Slide } from '../../../models/types.js' */

const DAY = 86_400_000;

/** Layers that still read apart around the figure. */
const MOST_LAYERS = 26;

/**
 * The layers around a streak, one per full week. A long streak puts several weeks in
 * each, and a streak under a week keeps one so that its figure stands on a dark sheet.
 *
 * @param {{ from: string, to: string }} span
 * @returns {{ count: number, weeks: number }} `weeks` per layer, or 0 under a week.
 */
export function streakLayers({ from, to }) {
  const full = Math.floor(((Date.parse(to) - Date.parse(from)) / DAY + 1) / 7);
  if (full === 0) return { count: 1, weeks: 0 };
  const weeks = Math.ceil(full / MOST_LAYERS);
  return { count: Math.floor(full / weeks), weeks };
}

/**
 * The line that explains the artwork, as a message key with its count.
 *
 * @param {Slide} slide
 * @returns {{ key: string, count: number } | null}
 */
export function layerLegend(slide) {
  if (slide.type === 'listening-clock') return { key: 'cards.playsByHour', count: 1 };
  if (slide.type !== 'streak' || !slide.span) return null;
  const { weeks } = streakLayers(slide.span);
  return weeks > 0 ? { key: 'cards.layers', count: weeks } : null;
}
