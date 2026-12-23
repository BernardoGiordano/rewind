import { computed, inject, num, signal, t, token } from '@srljs/core';

import { rangeSlug } from '../../models/range.js';
import { clampSlideSeconds, clockTime, videoSize } from '../../models/video.js';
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
/** @import { VideoPlan } from './video-encoder.js' */

/**
 * Where the export is. It starts with the choice of settings and ends with a phase of
 * its own when it failed.
 *
 * @typedef {'choosing' | 'capturing' | 'mixing' | 'encoding' | 'failed' | 'unsupported'} VideoPhase
 */

/**
 * What the first card on screen settles for the whole video.
 *
 * @typedef {object} VideoSetup
 * @property {{ width: number, height: number }} size
 * @property {VideoPlan} plan
 * @property {Promise<AudioBuffer | null>} soundtrack
 */

const SLIDE_SECONDS_KEY = 'rewind.videoSlideSeconds';

/** How long a card may take to load before the recording gives up, in milliseconds. */
const CARD_PATIENCE_MS = 30_000;

/** The share of the progress bar the capture fills. Encoding fills the rest. */
const CAPTURE_SHARE = 0.5;

/** @type {InjectionToken<RewindVideo>} */
export const REWIND_VIDEO = token('RewindVideo');

/**
 * The recap as a video, made in the browser.
 *
 * Every card shows for {@link slideSeconds} and fades into the next, over the songs the
 * dashboard plays with them. The recording steps through the cards on screen
 * and captures each one as the image export does, while the songs download and mix.
 * The browser then encodes it all with WebCodecs, as MP4 where it can and WebM elsewhere.
 */
export class RewindVideo {
  #phase = signal(/** @type {VideoPhase | null} */ (null));
  #card = signal(0);
  #cards = signal(0);
  #progress = signal(0);
  #slideSeconds = signal(readSlideSeconds());

  /** @type {AbortController | null} */
  #abort = null;

  /** The latest recording, settled once it has put the cards back. */
  #recording = Promise.resolve();

  /** Whether this browser has a video encoder at all. */
  supported = typeof VideoEncoder === 'function';

  open = computed(() => this.#phase.value !== null);
  choosing = computed(() => this.#phase.value === 'choosing');
  failed = computed(() => this.#phase.value === 'failed' || this.#phase.value === 'unsupported');

  /** How long each card shows, in whole seconds. */
  slideSeconds = computed(() => this.#slideSeconds.value);

  slideSecondsLabel = computed(() =>
    num(this.#slideSeconds.value, { style: 'unit', unit: 'second', unitDisplay: 'long' }),
  );

  /** How long the video will be, in words. */
  lengthLabel = computed(() => {
    const cards = inject(STAT_NAVIGATOR).list.value.length;
    return t('video.length', { length: clockTime(cards * this.#slideSeconds.value) });
  });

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

  /** Offers the settings of a new video. */
  choose() {
    if (this.#phase.value === null) this.#phase.value = 'choosing';
  }

  /** @param {number} seconds */
  setSlideSeconds(seconds) {
    this.#slideSeconds.value = clampSlideSeconds(seconds);
    localStorage.setItem(SLIDE_SECONDS_KEY, String(this.#slideSeconds.value));
  }

  /** Records the video with the chosen settings and downloads it. */
  record() {
    if (this.#phase.value !== 'choosing') return;
    this.#abort = new AbortController();
    this.#card.value = 1;
    this.#cards.value = inject(STAT_NAVIGATOR).list.value.length;
    this.#progress.value = 0;
    this.#phase.value = 'capturing';
    this.#recording = this.#run(this.#recording, this.#abort.signal);
  }

  /** Closes the export and stops a recording, which puts the cards back after the card in hand. */
  close() {
    this.#abort?.abort();
    this.#phase.value = null;
  }

  /**
   * @param {Promise<void>} previous A stopped recording that may still hold the cards.
   * @param {AbortSignal} signal
   */
  async #run(previous, signal) {
    await previous;
    try {
      const outcome = await this.#record(signal);
      if (!signal.aborted) this.#phase.value = outcome;
    } catch (error) {
      if (signal.aborted) return;
      console.error('[video]', error);
      this.#phase.value = 'failed';
    }
  }

  /**
   * @param {AbortSignal} signal
   * @returns {Promise<'unsupported' | null>} Null once the video downloads.
   */
  async #record(signal) {
    signal.throwIfAborted();
    const nav = inject(STAT_NAVIGATOR);
    const range = inject(REWIND_RANGE).current.value;
    const sort = inject(REWIND_SORT).current.value;
    const slideSeconds = this.#slideSeconds.value;
    const stats = nav.list.value.map((d) => d.type);

    /** @type {Promise<VideoSetup | null> | undefined} */
    let preparing;
    /** @type {Blob[]} */
    const cards = [];
    await nav.tour(async (type, index) => {
      this.#card.value = index + 1;
      const shown = await this.#settled(type, range, sort, signal);
      preparing ??= this.#prepare(shown, range, sort, stats, slideSeconds, signal);
      const setup = await preparing;
      if (!setup) return false;

      const scale = setup.size.width / shown.getBoundingClientRect().width;
      const canvas = await captureCard(shown, { scale, squareCorners: true });
      signal.throwIfAborted();
      cards.push(await pngOf(canvas));
      this.#progress.value = (CAPTURE_SHARE * (index + 1)) / stats.length;
      return true;
    });
    signal.throwIfAborted();
    const setup = await preparing;
    if (!setup) return 'unsupported';

    this.#phase.value = 'mixing';
    const soundtrack = await setup.soundtrack;
    signal.throwIfAborted();

    this.#phase.value = 'encoding';
    const video = await encodeVideo(
      setup.plan,
      { cards, size: setup.size, soundtrack, slideSeconds },
      (share) => (this.#progress.value = CAPTURE_SHARE + (1 - CAPTURE_SHARE) * share),
      signal,
    );
    signal.throwIfAborted();
    download(video, `navidrome-rewind-${rangeSlug(range)}${setup.plan.format.fileExtension}`);
    return null;
  }

  /**
   * Sizes the video after `card`, whose layout every card shares, and starts on the
   * soundtrack. The songs download and mix while the cards are captured.
   *
   * @param {AppSlide} card
   * @param {StatRange} range
   * @param {StatSort} sort
   * @param {readonly StatType[]} stats
   * @param {number} slideSeconds
   * @param {AbortSignal} signal
   * @returns {Promise<VideoSetup | null>} Null when this browser cannot encode the video.
   */
  async #prepare(card, range, sort, stats, slideSeconds, signal) {
    const navidrome = inject(NAVIDROME);
    const { width, height } = card.getBoundingClientRect();
    const size = videoSize(width, height);
    const plan = await planVideo(size, navidrome.musicAvailable.value);
    if (!plan) return null;

    const soundtrack = plan.audio
      ? navidrome
          .getSoundtrack(range, sort, signal)
          .then((songs) =>
            mixSoundtrack(songsInTurn(songs, stats), slideSeconds, CROSSFADE_MS / 1000, signal),
          )
      : Promise.resolve(null);
    // A failed capture ends the recording first, so the mix's own failure has no one to hear it.
    soundtrack.catch(() => {});
    return { size, plan, soundtrack };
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

/** The time last chosen, or else as long as autoplay shows a card. @returns {number} */
function readSlideSeconds() {
  const stored = Number(localStorage.getItem(SLIDE_SECONDS_KEY));
  return clampSlideSeconds(stored || AUTOPLAY_INTERVAL_MS / 1000);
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
