import { inject, signal, token } from '@srljs/core';

import { NAVIDROME } from '../../services/navidrome.js';

/** @import { InjectionToken } from '@core/foundation/types.js' */
/** @import { StatRange, TimelineDay } from '../../models/types.js' */

/** @type {InjectionToken<TimelineStore>} */
export const TIMELINE_STORE = token('TimelineStore');

/**
 * Plays per day and hour, which several slides of a card style draw from. One request
 * serves them all until the range or the listening history changes.
 */
export class TimelineStore {
  /** Null until it loads. A card without it keeps its text and goes without artwork. */
  days = signal(/** @type {TimelineDay[] | null} */ (null));

  /** The range and history version asked for last. @type {string | null} */
  #asked = null;

  /** @type {AbortController | null} */
  #request = null;

  /**
   * @param {StatRange} range
   * @returns {Promise<void>}
   */
  async load(range) {
    const navidrome = inject(NAVIDROME);
    const asked = `${JSON.stringify(range)}|${navidrome.historyVersion.value}`;
    if (this.#asked === asked) return;

    this.#request?.abort();
    const request = new AbortController();
    this.#request = request;
    this.#asked = asked;
    this.days.value = null;

    try {
      const days = await navidrome.getTimeline(range, request.signal);
      if (!request.signal.aborted) this.days.value = days;
    } catch {
      if (!request.signal.aborted) this.#asked = null;
    }
  }
}
