import { computed, inject, num, signal, t, token } from '@srljs/core';

import { rangeSlug } from '../../models/range.js';
import { videoSize } from '../../models/video.js';
import { NAVIDROME } from '../../services/navidrome.js';
import { REWIND_RANGE } from '../../shell/rewind-range.js';
import { REWIND_SORT } from '../../shell/rewind-sort.js';
import { captureCard } from './card-capture.js';
import { CROSSFADE_MS } from './soundtrack.js';
import { mixSoundtrack } from './soundtrack-mix.js';
import { songsInTurn } from './soundtrack-song.js';
import { AUTOPLAY_INTERVAL_MS, STAT_NAVIGATOR } from './stat-navigator.js';
import { STAT_STORE } from './stat-store.js';
import { encodeVideo, planVideo } from './video-encoder.js';

/** @import { InjectionToken } from '@core/foundation/types.js' */
/** @import { StatRange, StatSort, StatType } from '../../models/types.js' */
/** @import { AppSlide } from '../slide/slide.js' */

/**
 * What the recording is doing, or how it ended when that needs saying.
 *
 * @typedef {'capturing' | 'mixing' | 'encoding' | 'failed' | 'unsupported'} VideoPhase
 */

/** How long a card may take to load before the recording gives up, in milliseconds. */
const CARD_PATIENCE_MS = 30_000;

/** The share of the progress bar the capture fills. Encoding fills the rest. */
const CAPTURE_SHARE = 0.5;

/** @type {InjectionToken<RewindVideo>} */
export const REWIND_VIDEO = token('RewindVideo');

/**
 * The recap as a video, made in the browser.
 *
 * Every card shows for as long as autoplay shows it and fades into the next, over the
 * songs the dashboard plays with them. The recording steps through the cards on screen
 * and captures each one as the image export does, while the songs download and mix.
 * The browser then encodes it all with WebCodecs, as MP4 where it can and WebM elsewhere.
 */
export class RewindVideo {
  #phase = signal(/** @type {VideoPhase | null} */ (null));
  #card = signal(0);
  #cards = signal(0);
  #progress = signal(0);

  /** @type {AbortController | null} */
  #abort = null;

  /** Whether this browser has a video encoder at all. */
  supported = typeof VideoEncoder === 'function';

  active = computed(() => this.#phase.value !== null);
  failed = computed(() => this.#phase.value === 'failed' || this.#phase.value === 'unsupported');

  /** How far along the recording is, as a CSS width. */
  progress = computed(() => `${Math.round(this.#progress.value * 100)}%`);

  /** What the recording is doing, in words. */
  status = computed(() => {
    switch (this.#phase.value) {
      case 'capturing':
        return t('video.capturing', {
          card: num(this.#card.value),
          total: num(this.#cards.value),
        });
      case 'mixing':
        return t('video.mixing');
      case 'encoding':
        return t('video.encoding');
      case 'failed':
        return t('video.failed');
      case 'unsupported':
        return t('video.unsupported');
      default:
        return '';
    }
  });

  /** Records the video and downloads it. One recording at a time. */
  async record() {
    if (this.#abort) return;
    const abort = new AbortController();
    this.#abort = abort;
    this.#progress.value = 0;
    this.#phase.value = 'capturing';
    try {
      this.#phase.value = await this.#record(abort.signal);
    } catch (error) {
      if (abort.signal.aborted) {
        this.#phase.value = null;
        return;
      }
      console.error('[video]', error);
      this.#phase.value = 'failed';
    } finally {
      this.#abort = null;
    }
  }

  /** Stops the recording. The cards return to where they were once the card in hand is drawn. */
  cancel() {
    this.#abort?.abort();
    this.#phase.value = null;
  }

  /** Closes the report of a failed recording. */
  dismiss() {
    if (this.failed.value) this.#phase.value = null;
  }

  /**
   * @param {AbortSignal} signal
   * @returns {Promise<'unsupported' | null>} Null once the video downloads.
   */
  async #record(signal) {
    const nav = inject(STAT_NAVIGATOR);
    const navidrome = inject(NAVIDROME);
    const range = inject(REWIND_RANGE).current.value;
    const sort = inject(REWIND_SORT).current.value;
    const stats = nav.list.value.map((d) => d.type);
    const slideSeconds = AUTOPLAY_INTERVAL_MS / 1000;
    this.#card.value = 1;
    this.#cards.value = stats.length;

    // Every card shares the layout of the one on screen, so it sets the size.
    const card = await this.#settled(nav.current.value, range, sort, signal);
    const { width, height } = card.getBoundingClientRect();
    const size = videoSize(width, height);
    const plan = await planVideo(size, navidrome.musicAvailable.value);
    if (!plan) return 'unsupported';

    // The songs download and mix while the cards are captured.
    const soundtrack = plan.audio
      ? navidrome
          .getSoundtrack(range, sort, signal)
          .then((songs) =>
            mixSoundtrack(songsInTurn(songs, stats), slideSeconds, CROSSFADE_MS / 1000, signal),
          )
      : Promise.resolve(null);
    // A failed capture ends the recording first, so the mix's own failure has no one to hear it.
    soundtrack.catch(() => {});

    /** @type {Blob[]} */
    const cards = [];
    await nav.tour(async (type, index) => {
      this.#card.value = index + 1;
      const shown = await this.#settled(type, range, sort, signal);
      const scale = size.width / shown.getBoundingClientRect().width;
      const canvas = await captureCard(shown, { scale, squareCorners: true });
      signal.throwIfAborted();
      cards.push(await pngOf(canvas));
      this.#progress.value = (CAPTURE_SHARE * (index + 1)) / stats.length;
    });

    signal.throwIfAborted();
    this.#phase.value = 'mixing';
    const mix = await soundtrack;
    signal.throwIfAborted();

    this.#phase.value = 'encoding';
    const recording = { cards, size, soundtrack: mix, slideSeconds };
    const video = await encodeVideo(
      plan,
      recording,
      (share) => (this.#progress.value = CAPTURE_SHARE + (1 - CAPTURE_SHARE) * share),
      signal,
    );
    download(video, `navidrome-rewind-${rangeSlug(range)}${plan.format.fileExtension}`);
    return null;
  }

  /**
   * The card of `type` once it shows its data and its artwork is drawn.
   *
   * @param {StatType} type
   * @param {StatRange} range
   * @param {StatSort} sort
   * @param {AbortSignal} signal
   * @returns {Promise<AppSlide>}
   */
  async #settled(type, range, sort, signal) {
    const store = inject(STAT_STORE);
    const deadline = performance.now() + CARD_PATIENCE_MS;
    while (!store.holds(type, range, sort) || store.loading.value) {
      signal.throwIfAborted();
      if (store.error.value !== null) throw new Error(`The ${type} card failed to load`);
      if (performance.now() > deadline) throw new Error(`The ${type} card took too long`);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    await nextFrame();
    await nextFrame();

    const card = /** @type {AppSlide | null} */ (document.querySelector('app-slide'));
    if (!card) throw new Error(`The ${type} card is not on screen`);
    await card.artworkFinished();
    await document.fonts.ready;
    await nextFrame();
    signal.throwIfAborted();
    return card;
  }
}

/** @returns {Promise<void>} */
function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/**
 * The canvas as a PNG, after which the canvas lets go of its pixels.
 *
 * @param {HTMLCanvasElement} canvas
 * @returns {Promise<Blob>}
 */
async function pngOf(canvas) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  canvas.width = 0;
  canvas.height = 0;
  if (!(blob instanceof Blob)) throw new Error('The card could not be saved');
  return blob;
}

/**
 * @param {Blob} blob
 * @param {string} name
 */
function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
