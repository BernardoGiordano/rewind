import { computed, defineComponent, inject, SignalElement, untracked } from '@srljs/core';

import { CARD_STYLE } from '../../services/card-style.js';
import { FADE_MS, INTERFACE_STYLE } from '../../services/interface-style.js';
import { NAVIDROME } from '../../services/navidrome.js';
import { REWIND_RANGE } from '../../shell/rewind-range.js';
import { watch } from '../../utils/watch.js';
import { STAT_STORE } from '../dashboard/stat-store.js';
import { TIMELINE_STORE } from '../dashboard/timeline-store.js';
import { CoverImages } from '../slide/cover-images.js';
import { fitText } from '../slide/fit-text.js';
import * as contours from './contours.js';
import * as cutpaper from './cutpaper.js';
import * as grooves from './grooves.js';
import * as slipstream from './slipstream.js';

/** @import { CardStyle } from '../../services/card-style.js' */
/** @import { Box } from '../slide/scene.js' */
/** @import { ArtPainter, ArtPlace, ArtScene } from './scene.js' */

/** A style without a painter for a place marks it in its sheet, or not at all. @type {Record<CardStyle, Partial<Record<ArtPlace, ArtPainter>>>} */
const PAINTERS = {
  grooves: { period: grooves.drawPeriod, artist: grooves.drawArtist },
  contours: {
    period: contours.drawPeriod,
    current: contours.drawCurrent,
    artist: contours.drawArtist,
  },
  cutpaper: { period: cutpaper.drawPeriod, artist: cutpaper.drawArtist },
  slipstream: {
    period: slipstream.drawPeriod,
    current: slipstream.drawCurrent,
    artist: slipstream.drawArtist,
  },
};

/** Styles that draw the days of the range. @type {ReadonlySet<CardStyle>} */
const DRAWS_DAYS = new Set(['grooves', 'slipstream']);

/**
 * Artwork of the interface, in the card style. It fills its parent and draws around what
 * it finds there: the photo is `[data-photo]`, and text to stay out of is
 * `[data-keep-clear]`. Texts with `data-fit` shrink to their box first.
 *
 * A new drawing fades in over the one before it, in step with the colours of the page.
 */
export class AppArt extends SignalElement {
  static properties = {
    place: { type: String },
    hours: { attribute: false },
  };

  /** @type {ArtPlace} */
  place = 'period';

  /** The hour of each play of the artist, oldest first. @type {readonly number[]} */
  hours = [];

  #style = inject(CARD_STYLE).style;
  #interface = inject(INTERFACE_STYLE);
  #navidrome = inject(NAVIDROME);
  #range = inject(REWIND_RANGE);
  #store = inject(STAT_STORE);
  #timeline = inject(TIMELINE_STORE);

  #covers = new CoverImages(this.#navidrome, () => {
    this.#arrivals += 1;
    this.#request();
  });

  /** How often covers arrived since the start. */
  #arrivals = 0;

  #frame = 0;

  /** What the top layer shows. */
  #painted = '';
  #size = '';

  /** The first cover of the slide, or undefined while its data loads. */
  #coverId = computed(() => {
    const first = firstCover(this.#store.data[this.#interface.stat.value].value);
    return first ?? (this.#store.loading.value ? undefined : null);
  });

  connectedCallback() {
    super.connectedCallback();
    this.setAttribute('aria-hidden', 'true');

    watch(this, () => {
      void this.#interface.colors.value;
      void this.#style.value;
      void this.#timeline.days.value;
      void this.#coverId.value;
      void this.#navidrome.configKnown.value;
      this.#request();
    });

    watch(this, () => {
      const range = this.#range.current.value;
      const ready = this.#range.ready.value;
      void this.#navidrome.historyVersion.value;
      if (this.place === 'artist' || !ready || !DRAWS_DAYS.has(this.#style.value)) return;
      untracked(() => void this.#timeline.load(range));
    });

    const around = this.parentElement;
    if (!around) return;
    const size = new ResizeObserver(() => this.#request());
    size.observe(this);
    const contents = new MutationObserver((changes) => {
      if (changes.some(({ target }) => !this.contains(target))) this.#request();
    });
    contents.observe(around, { childList: true, characterData: true, subtree: true });
    // A photo loads without changing the page. Its event only shows on the way down.
    around.addEventListener('load', () => this.#request(), {
      capture: true,
      signal: this.lifetime,
    });
    document.fonts.addEventListener('loadingdone', () => this.#request(), {
      signal: this.lifetime,
    });

    this.lifetime.addEventListener(
      'abort',
      () => {
        size.disconnect();
        contents.disconnect();
        this.#covers.clear();
        cancelAnimationFrame(this.#frame);
        this.#frame = 0;
      },
      { once: true },
    );
  }

  /** @param {Map<string, unknown>} changed */
  updated(changed) {
    super.updated(changed);
    if (changed.has('hours')) this.#request();
  }

  /** Paints once before the next frame, however many changes arrive first. */
  #request() {
    if (this.#frame) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      this.#paint();
    });
  }

  #paint() {
    const layers = this.querySelector('[data-layers]');
    const around = this.parentElement;
    const colors = this.#interface.colors.value;
    if (!layers || !around || !colors) return;

    for (const node of around.querySelectorAll('[data-fit]')) {
      if (node instanceof HTMLElement) fitText(node);
    }

    const { width, height } = this.getBoundingClientRect();
    const paint = PAINTERS[this.#style.value][this.place];
    if (!paint || width === 0 || height === 0) {
      layers.replaceChildren();
      this.#painted = '';
      return;
    }

    const photo = around.querySelector('[data-photo]');
    const portrait = this.#covers.within(photo);
    /** @type {Omit<ArtScene, 'cover' | 'portrait' | 'timeline' | 'colors'>} */
    const scene = {
      width,
      height,
      detail: Math.min(Math.max(devicePixelRatio, 1), 2),
      stat: this.#interface.stat.value,
      light: this.#interface.theme.value === 'light',
      photo: this.#boxOf(photo),
      text: [...around.querySelectorAll('[data-keep-clear]')].flatMap((node) => this.#boxOf(node) ?? []),
      hours: this.hours,
      coverId: this.#coverId.value,
    };
    const timeline = this.#timeline.days.value;
    const key = JSON.stringify([
      this.#style.value,
      { ...scene, hours: scene.hours.length },
      colors,
      timeline?.length,
      timeline?.at(-1)?.day,
      portrait?.src,
      this.#arrivals,
    ]);
    if (key === this.#painted) return;

    const canvas = document.createElement('canvas');
    let drawn = false;
    this.#covers.during(() => {
      /** @type {ArtScene['cover']} */
      const cover = (id, size) => this.#covers.get(id, size);
      drawn = paint(canvas, { ...scene, colors, timeline, portrait, cover });
    });
    if (!drawn) return;
    this.#painted = key;
    this.#show(layers, canvas, `${width}|${height}`);
  }

  /**
   * Puts a drawing on top of the ones before it. A resize replaces them at once.
   *
   * @param {Element} layers
   * @param {HTMLCanvasElement} canvas
   * @param {string} size
   */
  #show(layers, canvas, size) {
    canvas.className = 'absolute inset-0 w-full h-full';
    const before = [...layers.children];
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still || (before.length > 0 && size !== this.#size)) {
      layers.replaceChildren(canvas);
      this.#size = size;
      return;
    }
    this.#size = size;

    layers.append(canvas);
    canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: 'ease' });
    for (const layer of before) {
      const { opacity } = getComputedStyle(layer);
      for (const animation of layer.getAnimations()) animation.cancel();
      layer
        .animate([{ opacity }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease', fill: 'forwards' })
        .finished.then(
          () => layer.remove(),
          () => {},
        );
    }
  }

  /** @param {Element | null} node @returns {Box | null} */
  #boxOf(node) {
    const rect = node?.getBoundingClientRect();
    if (!rect || rect.width === 0) return null;
    const origin = this.getBoundingClientRect();
    return {
      x: Math.round(rect.left - origin.left),
      y: Math.round(rect.top - origin.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
  }
}

/**
 * The cover of the first row that has one.
 *
 * @param {unknown} data What the API sent for a slide.
 * @returns {string | null}
 */
function firstCover(data) {
  if (!Array.isArray(data)) return null;
  for (const row of data) {
    const id = row?.album_id || row?.artist_id;
    if (typeof id === 'string' && id) return id;
  }
  return null;
}

await defineComponent({ tag: 'app-art', element: AppArt, module: import.meta.url });
