import { inject, signal, token } from '@srljs/core';

import { rangeSlug } from '../../models/range.js';
import { REWIND_RANGE } from '../../shell/rewind-range.js';
import { captureCard } from './card-capture.js';
import { STAT_NAVIGATOR } from './stat-navigator.js';

/** @import { InjectionToken } from '@core/foundation/types.js' */
/** @import { AppSlide } from '../slide/slide.js' */

/** @typedef {'portrait' | 'square' | 'landscape'} CardMode */

const CARD_MODE_KEY = 'rewind.cardMode';

/**
 * Each card aspect with the outline its rail button draws, as SVG rect x, y, width, height.
 *
 * @type {readonly { id: CardMode, labelKey: string, rect: readonly [number, number, number, number] }[]}
 */
export const CARD_MODES = [
  { id: 'portrait', labelKey: 'dashboard.cardModes.portrait', rect: [7, 3, 10, 18] },
  { id: 'square', labelKey: 'dashboard.cardModes.square', rect: [5, 5, 14, 14] },
  { id: 'landscape', labelKey: 'dashboard.cardModes.landscape', rect: [3, 6, 18, 12] },
];

/** @type {InjectionToken<DashboardState>} */
export const DASHBOARD = token('Dashboard');

/**
 * What the dashboard shares with the controls it hands to the Shell: the card aspect
 * and the export of the card on screen.
 */
export class DashboardState {
  cardMode = signal(readCardMode());

  #exporting = false;

  /** @param {CardMode} mode */
  selectCardMode(mode) {
    this.cardMode.value = mode;
    localStorage.setItem(CARD_MODE_KEY, mode);
  }

  /** Render the card on screen to a PNG and download it. One at a time, since covers may still load. */
  async exportCard() {
    if (this.#exporting) return;
    this.#exporting = true;
    try {
      await this.#export();
    } finally {
      this.#exporting = false;
    }
  }

  async #export() {
    const card = /** @type {AppSlide | null} */ (document.querySelector('app-slide'));
    if (!card || !(await this.#hold(card))) return;

    const canvas = await captureCard(card, { scale: 2 });
    const link = document.createElement('a');
    link.download = `navidrome-rewind-${inject(STAT_NAVIGATOR).current.value}-${rangeSlug(inject(REWIND_RANGE).current.value)}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  /**
   * Keeps the slide on screen until its covers have loaded.
   *
   * @param {AppSlide} card
   * @returns {Promise<boolean>} False when the user left the slide meanwhile.
   */
  async #hold(card) {
    if (!card.drawsCovers.value) return true;
    const nav = inject(STAT_NAVIGATOR);
    const stat = nav.current.value;
    const playing = nav.autoplay.value && !nav.paused.value;
    if (playing) nav.togglePause();
    await card.artworkFinished();
    if (nav.current.value !== stat) return false;
    if (playing && nav.paused.value) nav.togglePause();
    return true;
  }
}

/** @returns {CardMode} */
function readCardMode() {
  const stored = localStorage.getItem(CARD_MODE_KEY);
  return stored === 'square' || stored === 'landscape' ? stored : 'portrait';
}
