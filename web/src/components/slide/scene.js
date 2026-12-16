/** @import { Slide } from '../../models/types.js' */
/** @import { CardMode } from '../dashboard/dashboard-state.js' */

/**
 * What a painter draws for: the laid-out card, what it shows, and the size of one
 * design unit in CSS pixels.
 *
 * @typedef {{ card: HTMLElement, slide: Slide, aspect: CardMode, unit: number }} Scene
 */

/** A box on the card in design units. @typedef {{ x: number, y: number, width: number, height: number }} Box */

/**
 * Where a part of the card sits, in design units, or null when the style hides it.
 *
 * @param {Scene} scene
 * @param {string} selector
 * @returns {Box | null}
 */
export function boxOf({ card, unit }, selector) {
  const rect = card.querySelector(selector)?.getBoundingClientRect();
  if (!rect || rect.width === 0) return null;
  const origin = card.getBoundingClientRect();
  return {
    x: (rect.left - origin.left) / unit,
    y: (rect.top - origin.top) / unit,
    width: rect.width / unit,
    height: rect.height / unit,
  };
}

/**
 * The smallest box around both.
 *
 * @param {Box} a
 * @param {Box} b
 * @returns {Box}
 */
export function around(a, b) {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}
