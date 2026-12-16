/** @import { NavidromeService } from '../../services/navidrome.js' */

/**
 * A cover for a canvas: the image, null when there is none to draw, or undefined while
 * that is not known yet.
 *
 * @typedef {HTMLImageElement | null | undefined} CoverImage
 */

/** @typedef {{ image: HTMLImageElement, state: 'loading' | 'loaded' | 'failed' }} Entry */

/** Loaded covers to hold on to, so going back to a slide draws it at once. */
const MOST_KEPT = 240;

/** Covers arrive in bursts, and each repaint shows all that did. In milliseconds. */
const BURST = 80;

/**
 * Loads covers for painters.
 *
 * A painter asks for what it needs each time it paints, and draws what has arrived.
 * `changed` runs when there is more to draw. A cover still loading for an earlier slide
 * is dropped.
 */
export class CoverImages {
  #navidrome;
  #changed;

  /** By address, the most recently used last. @type {Map<string, Entry>} */
  #entries = new Map();

  /** The addresses the current paint asked for. @type {Set<string>} */
  #asked = new Set();

  #timer = 0;

  /**
   * @param {NavidromeService} navidrome
   * @param {() => void} changed
   */
  constructor(navidrome, changed) {
    this.#navidrome = navidrome;
    this.#changed = changed;
  }

  /** Covers the last paint left out because they are still loading. */
  get loading() {
    return [...this.#asked].filter((url) => this.#entries.get(url)?.state === 'loading').length;
  }

  /**
   * @param {string} id
   * @param {number} size
   * @returns {CoverImage}
   */
  get(id, size) {
    if (!this.#navidrome.configKnown.value) return undefined;
    if (!id || !this.#navidrome.coverArtAvailable.value) return null;

    const url = this.#navidrome.coverUrl(id, size);
    const entry = this.#entries.get(url) ?? this.#load(url);
    this.#asked.add(url);
    this.#entries.delete(url);
    this.#entries.set(url, entry);
    if (entry.state === 'loading') return undefined;
    return entry.state === 'loaded' ? entry.image : null;
  }

  /**
   * The cover inside a part of the page, which the browser loads as it scrolls into view.
   *
   * @param {Element | null | undefined} part
   * @returns {CoverImage}
   */
  within(part) {
    const image = part?.querySelector('img');
    if (image) return image.complete && image.naturalWidth > 0 ? image : undefined;
    return this.#navidrome.configKnown.value ? null : undefined;
  }

  /** @param {() => void} paint */
  during(paint) {
    this.#asked.clear();
    paint();

    for (const [url, { state }] of this.#entries) {
      const idle = state === 'loading' || this.#entries.size > MOST_KEPT;
      if (idle && !this.#asked.has(url)) this.#drop(url);
    }
  }

  clear() {
    clearTimeout(this.#timer);
    this.#timer = 0;
    for (const url of [...this.#entries.keys()]) this.#drop(url);
  }

  /** @param {string} url @returns {Entry} */
  #load(url) {
    const image = new Image();
    /** @type {Entry} */
    const entry = { image, state: 'loading' };
    image.onload = () => this.#settle(entry, 'loaded');
    image.onerror = () => this.#settle(entry, 'failed');
    image.src = url;
    return entry;
  }

  /** @param {Entry} entry @param {'loaded' | 'failed'} state */
  #settle(entry, state) {
    entry.state = state;
    if (this.loading === 0) {
      clearTimeout(this.#timer);
      this.#timer = 0;
      this.#changed();
    } else if (!this.#timer) {
      this.#timer = window.setTimeout(() => {
        this.#timer = 0;
        this.#changed();
      }, BURST);
    }
  }

  /** @param {string} url */
  #drop(url) {
    const entry = this.#entries.get(url);
    this.#entries.delete(url);
    if (entry?.state !== 'loading') return;
    entry.image.onload = null;
    entry.image.onerror = null;
    entry.image.src = '';
  }
}
