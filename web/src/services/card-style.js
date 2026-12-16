import { computed, signal, token } from '@srljs/core';

/** @import { InjectionToken } from '@core/foundation/types.js' */

/** @typedef {'grooves' | 'contours' | 'cutpaper' | 'slipstream'} CardStyle */

const STYLE_KEY = 'rewind.cardStyle';

/** In picker order. @type {readonly { id: CardStyle, labelKey: string }[]} */
export const CARD_STYLES = [
  { id: 'grooves', labelKey: 'cardStyle.grooves' },
  { id: 'contours', labelKey: 'cardStyle.contours' },
  { id: 'cutpaper', labelKey: 'cardStyle.cutpaper' },
  { id: 'slipstream', labelKey: 'cardStyle.slipstream' },
];

/** @type {CardStyle} */
const DEFAULT_STYLE = 'grooves';

/** @type {InjectionToken<CardStyleService>} */
export const CARD_STYLE = token('CardStyle');

/**
 * The look of the slides, remembered in the browser. The app's theme styles everything
 * around the card and leaves the card alone.
 */
export class CardStyleService {
  #style = signal(readStyle());

  style = computed(() => this.#style.value);

  /** @param {CardStyle} style */
  select(style) {
    this.#style.value = style;
    localStorage.setItem(STYLE_KEY, style);
  }
}

/** @returns {CardStyle} */
function readStyle() {
  const stored = localStorage.getItem(STYLE_KEY);
  return CARD_STYLES.find((s) => s.id === stored)?.id ?? DEFAULT_STYLE;
}
