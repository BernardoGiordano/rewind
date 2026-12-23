import { computed, currentPath, effect, signal, t, token, untracked } from '@srljs/core';

import { STAT_DEFINITIONS } from '../../models/stats.js';
import { replaceQuery } from '../../shell/url.js';
import { STAT_PARAM, isStatType, statsForRange, stepStat } from './stat-traversal.js';

/** @import { InjectionToken } from '@core/foundation/types.js' */
/** @import { StatType } from '../../models/types.js' */
/** @import { RewindRange } from '../../shell/rewind-range.js' */

/** How long a card stays on screen while autoplay runs. */
export const AUTOPLAY_INTERVAL_MS = 10_000;

const AUTOPLAY_KEY = 'rewind.storiesMode';

/** The dashboard path. Autoplay suspends while the user is anywhere else. */
const HOST_PATH = '/';

/** @type {InjectionToken<StatNavigator>} */
export const STAT_NAVIGATOR = token('StatNavigator');

/**
 * The single source of which stat is on screen.
 *
 * Ordering, wrap-around, the year-only filter, stat names, autoplay and URL sync live
 * here; the sidebar list, the mobile sheet, the card, swipe, the arrows and the keyboard
 * are thin adapters that read {@link list}, {@link current} and {@link label} and call
 * {@link select}, {@link next} and {@link prev}. Surfaces never hold their own index.
 */
export class StatNavigator {
  #current = signal(/** @type {StatType} */ ('summary'));
  #autoplay = signal(false);
  #paused = signal(false);
  #restored = signal(false);
  #touring = signal(false);

  /** @type {ReturnType<typeof setTimeout> | null} */
  #timer = null;

  /** @type {import('@core/foundation/types.js').ReadonlySignal<boolean>} */
  #allTime;

  /** @type {RewindRange} */
  #range;

  /** Stats the current range can show, in display order. */
  list;

  current = computed(() => this.#current.value);

  /** What the URL asked for when the page opened. */
  #asked = new URLSearchParams(location.search).get(STAT_PARAM);

  /** The selection, or before it is restored the one the URL asks for. */
  upcoming = computed(() =>
    !this.#restored.value && isStatType(this.#asked) ? this.#asked : this.#current.value,
  );
  autoplay = computed(() => this.#autoplay.value);
  paused = computed(() => this.#paused.value);

  /** Whether {@link tour} is stepping through the stats. Music waits for it to end. */
  touring = computed(() => this.#touring.value);

  definition = computed(() => this.list.value.find((d) => d.type === this.#current.value) ?? null);

  /** Position of the selection in {@link list}, for progress indicators. */
  index = computed(() => {
    const at = this.list.value.findIndex((d) => d.type === this.#current.value);
    return at >= 0 ? at : 0;
  });

  /**
   * A stat's name, the same in the sidebar, the sheet and on its card. The summary is
   * named after the range.
   *
   * @param {StatType} type
   * @returns {string}
   */
  label = (type) => {
    if (type === 'summary') return this.#range.summaryTitle.value;
    return t(STAT_DEFINITIONS.find((d) => d.type === type)?.labelKey ?? '');
  };

  /** @param {RewindRange} range */
  constructor(range) {
    this.#range = range;
    this.#allTime = computed(() => range.current.value.kind === 'all-time');
    this.list = computed(() => statsForRange(STAT_DEFINITIONS, this.#allTime.value));

    // Autoplay runs only while the dashboard is on screen.
    effect(() => {
      const onHost = currentPath.value === HOST_PATH;
      untracked(() => {
        if (!onHost) this.#clearTimer();
        else if (this.#autoplay.value && !this.#paused.value) this.#runTimer();
      });
    });

    // A range change can hide the stat on screen; step to the first one it still shows.
    effect(() => {
      const list = this.list.value;
      untracked(() => {
        if (list.some((d) => d.type === this.#current.value)) return;
        this.#commit(list[0]?.type ?? 'summary');
      });
    });
  }

  /**
   * Restores the selection from the URL and the autoplay preference from storage, once
   * per page load, so returning to the dashboard keeps what the user left.
   *
   * @param {string | null} statParam
   */
  restore(statParam) {
    if (this.#restored.value) return;
    if (isStatType(statParam) && this.list.value.some((d) => d.type === statParam)) {
      this.#current.value = statParam;
    }
    this.#restored.value = true;

    if (localStorage.getItem(AUTOPLAY_KEY) !== 'false') this.startAutoplay();
  }

  /** @param {StatType} type */
  select(type) {
    if (this.#touring.value || !this.list.value.some((d) => d.type === type)) return;
    this.#commit(type);
  }

  next() {
    if (this.#touring.value) return;
    this.#commit(stepStat(this.list.value, this.#current.value, 1));
  }

  prev() {
    if (this.#touring.value) return;
    this.#commit(stepStat(this.list.value, this.#current.value, -1));
  }

  /**
   * Shows every stat of {@link list} in turn and waits on `visit` for each, then returns
   * to the stat that was on screen. Autoplay holds and the user's own steps are ignored
   * meanwhile, so nothing moves the card while `visit` looks at it.
   *
   * @param {(type: StatType, index: number) => Promise<boolean>} visit Resolves to false
   *   to end the tour early.
   * @returns {Promise<void>}
   */
  async tour(visit) {
    const home = this.#current.value;
    const types = this.list.value.map((d) => d.type);
    this.#touring.value = true;
    this.#clearTimer();
    try {
      for (const [index, type] of types.entries()) {
        this.#commit(type);
        if (!(await visit(type, index))) break;
      }
    } finally {
      this.#commit(home);
      this.#touring.value = false;
      if (this.#autoplay.value && !this.#paused.value && currentPath.value === HOST_PATH) {
        this.#runTimer();
      }
    }
  }

  toggleAutoplay() {
    if (this.#autoplay.value) this.stopAutoplay();
    else this.startAutoplay();
  }

  startAutoplay() {
    this.#autoplay.value = true;
    this.#paused.value = false;
    this.#persistAutoplay();
    this.#runTimer();
  }

  stopAutoplay() {
    this.#autoplay.value = false;
    this.#paused.value = false;
    this.#clearTimer();
    this.#persistAutoplay();
  }

  togglePause() {
    if (this.#paused.value) {
      this.#paused.value = false;
      this.#runTimer();
    } else {
      this.#paused.value = true;
      this.#clearTimer();
    }
  }

  /** @param {StatType} type */
  #commit(type) {
    if (type === this.#current.value) return;
    this.#current.value = type;
    void replaceQuery({ [STAT_PARAM]: type }, (path) => path === HOST_PATH);
    if (this.#touring.value) return;
    this.#paused.value = false;
    if (this.#autoplay.value) this.#runTimer();
  }

  #persistAutoplay() {
    localStorage.setItem(AUTOPLAY_KEY, String(this.#autoplay.value));
  }

  #runTimer() {
    this.#clearTimer();
    this.#timer = setTimeout(() => this.next(), AUTOPLAY_INTERVAL_MS);
  }

  #clearTimer() {
    if (this.#timer === null) return;
    clearTimeout(this.#timer);
    this.#timer = null;
  }
}
