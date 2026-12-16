import {
  computed,
  defineComponent,
  inject,
  locale,
  num,
  signal,
  SignalElement,
  t,
  untracked,
} from '@srljs/core';

import { HERO_COVERS, slideFor } from '../../models/slide.js';
import { summaryTitle } from '../../models/stats.js';
import { CARD_STYLE } from '../../services/card-style.js';
import { NAVIDROME } from '../../services/navidrome.js';
import { TIME_UNIT } from '../../services/time-unit.js';
import { REWIND_RANGE } from '../../shell/rewind-range.js';
import { REWIND_SORT } from '../../shell/rewind-sort.js';
import { duration, durationValue } from '../../template-globals.js';
import { overlaps } from '../../utils/overlaps.js';
import { watch } from '../../utils/watch.js';
import { AppCover } from '../cover.js';
import { STAT_NAVIGATOR } from '../dashboard/stat-navigator.js';
import { STAT_STORE } from '../dashboard/stat-store.js';
import { TIMELINE_STORE } from '../dashboard/timeline-store.js';
import { AppEqualizer } from '../equalizer.js';
import { AppPanCover, COVER_FOCUS } from '../pan-cover.js';
import { requestArtist } from './artist-click.js';
import { CoverImages } from './cover-images.js';
import { fitText } from './fit-text.js';
import { paintContours } from './contours/painter.js';
import { layerLegend } from './cutpaper/layers.js';
import { paintCutPaper } from './cutpaper/painter.js';
import { paintGrooves } from './grooves/painter.js';
import { legendOf, TIMELINE_STATS } from './grooves/rings.js';
import { AppSlideRow } from './slide-row.js';
import { paintSlipstream, SLIVER_STATS } from './slipstream/painter.js';

/** @import { Slide, SlideFormat, SlideRow, StatType, TimelineDay } from '../../models/types.js' */
/** @import { CardStyle } from '../../services/card-style.js' */
/** @import { CardMode } from '../dashboard/dashboard-state.js' */
/** @import { Scene } from './scene.js' */

/** Card sizes per shape. Portrait and square keep their proportions, landscape fills the page. */
const FRAMES = /** @type {const} */ ({
  portrait:
    'w-full h-full medium-up:w-auto medium-up:h-[min(100cqh-68px-4rem,(100cqw-6rem)*16/9)] medium-up:aspect-[9/16]',
  square:
    'w-full h-full medium-up:w-auto medium-up:h-[min(100cqh-68px-4rem,100cqw-6rem)] medium-up:aspect-square',
  landscape: 'w-full h-full medium-up:w-full medium-up:h-screen',
});

/**
 * The size each shape is designed at. Style sheets place everything in these units,
 * through `--u`, and painters receive their measurements in them.
 */
const DESIGN_SIZE = /** @type {const} */ ({
  portrait: { width: 540, height: 960 },
  square: { width: 720, height: 720 },
  landscape: { width: 1280, height: 720 },
});

/**
 * What a card style adds to its sheet.
 *
 * @typedef {object} Look
 * @property {(scene: Scene) => void} paint
 * @property {ReadonlySet<StatType>} [timelineStats] Slides that draw from the days of the range.
 * @property {boolean} [drawsCovers] Whether the painter draws covers, so it paints as they arrive.
 * @property {(slide: Slide, timeline: readonly TimelineDay[] | null) => { key: string, count: number } | null} [legend]
 *   The line that explains the artwork.
 */

/** @type {Record<CardStyle, Look>} */
const LOOKS = {
  grooves: { paint: paintGrooves, timelineStats: TIMELINE_STATS, legend: legendOf },
  contours: { paint: paintContours },
  cutpaper: { paint: paintCutPaper, legend: layerLegend },
  slipstream: { paint: paintSlipstream, timelineStats: SLIVER_STATS, drawsCovers: true },
};

/** How long an export waits for the next cover before it goes without, in milliseconds. */
const PATIENCE = 5000;

/** How long a card that grows or shrinks has to rest before its artwork is drawn again, in milliseconds. */
const REST = 120;

/** Labels under charts that run over the hours of a day or the days of a month. @type {Partial<Record<StatType, string[]>>} */
const AXES = {
  'day-of-week': ['00', '06', '12', '18', '24'],
  'monthly-trends': ['1', '10', '20', '31'],
};

/**
 * The stat on screen as a card, in the chosen style and shape.
 *
 * The template holds every word and figure. A style adds a sheet, which places them, and
 * a painter, which draws the artwork on the canvases around them. The painter runs after
 * each layout, because it draws around what it measures.
 */
export class AppSlide extends SignalElement {
  #store = inject(STAT_STORE);
  #nav = inject(STAT_NAVIGATOR);
  #sort = inject(REWIND_SORT);
  #unit = inject(TIME_UNIT);
  #style = inject(CARD_STYLE).style;
  #range = inject(REWIND_RANGE);
  #timeline = inject(TIMELINE_STORE);
  #navidrome = inject(NAVIDROME);
  #coverFocus = inject(COVER_FOCUS);

  #aspect = signal(/** @type {CardMode} */ ('portrait'));

  #format = computed(
    /** @returns {SlideFormat} */ () => ({
      t,
      num,
      duration,
      durationValue,
      locale: locale.value,
      listenedKey:
        this.#unit.unit.value === 'hours' ? 'cards.hoursListened' : 'cards.minutesListened',
      byTime: this.#sort.current.value === 'time',
      summaryTitle: summaryTitle(this.#range.current.value, { t, locale: locale.value }),
    }),
  );

  rangeLabel = this.#range.label;
  dialHours = ['00', '06', '12', '18'];

  slide = computed(() => {
    const type = this.#nav.current.value;
    return slideFor(type, this.#store.data[type].value, this.#format.value);
  });

  frame = computed(() => FRAMES[this.#aspect.value]);

  axis = computed(() => AXES[this.#nav.current.value] ?? []);

  legend = computed(() => {
    const slide = this.slide.value;
    const legend = slide && LOOKS[this.#style.value].legend?.(slide, this.#timeline.days.value);
    return legend ? t(legend.key, { count: legend.count }) : '';
  });

  drawsCovers = computed(() => LOOKS[this.#style.value].drawsCovers === true);

  /** The hero's cover, with the next albums behind it for styles that show several. */
  covers = computed(
    /** @returns {SlideRow[]} */ () => {
      const slide = this.slide.value;
      return slide?.type === 'top-albums'
        ? slide.rows.slice(0, HERO_COVERS)
        : (slide?.rows.slice(0, 1) ?? []);
    },
  );

  #frameRequest = 0;

  /** Width over height of the card at its last layout. */
  #proportion = 0;

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  #resting;

  #covers = new CoverImages(this.#navidrome, () => this.#requestLayout());

  /** @returns {CardMode} */
  get aspect() {
    return this.#aspect.value;
  }

  set aspect(aspect) {
    this.#aspect.value = aspect;
  }

  connectedCallback() {
    super.connectedCallback();

    // Style sheets select on these.
    watch(this, () => {
      const slide = this.slide.value;
      this.dataset['look'] = this.#style.value;
      this.dataset['aspect'] = this.#aspect.value;
      this.dataset['stat'] = slide?.type ?? '';
      this.dataset['layout'] = slide?.layout ?? '';
      void this.#timeline.days.value;
      void this.#navidrome.configKnown.value;
      this.#requestLayout();
    });

    // The trail beside a photo follows its crop.
    watch(this, () => {
      const id = this.slide.value?.hero?.coverId;
      if (!id || !this.drawsCovers.value) return;
      void this.#coverFocus.get(id);
      this.#requestLayout();
    });

    watch(this, () => {
      const type = this.slide.value?.type;
      const range = this.#range.current.value;
      void this.#navidrome.historyVersion.value;
      if (!type || !LOOKS[this.#style.value].timelineStats?.has(type)) return;
      untracked(() => void this.#timeline.load(range));
    });

    const contents = new MutationObserver(() => this.#requestLayout());
    contents.observe(this, { childList: true, characterData: true, subtree: true });
    const size = new ResizeObserver(() => this.#resized());
    size.observe(this);
    document.fonts.addEventListener('loadingdone', () => this.#requestLayout(), {
      signal: this.lifetime,
    });
    // A cover in the page loads without changing it. Its event only shows on the way down.
    this.addEventListener(
      'load',
      () => {
        if (this.drawsCovers.value) this.#requestLayout();
      },
      { capture: true, signal: this.lifetime },
    );

    this.lifetime.addEventListener(
      'abort',
      () => {
        contents.disconnect();
        size.disconnect();
        this.#covers.clear();
        clearTimeout(this.#resting);
        cancelAnimationFrame(this.#frameRequest);
        this.#frameRequest = 0;
      },
      { once: true },
    );
  }

  /** @param {Event} event */
  openHero(event) {
    requestArtist(this, this.slide.value?.hero?.artistId, event);
  }

  /** @param {KeyboardEvent} event */
  openHeroOnEnter(event) {
    if (event.key === 'Enter') this.openHero(event);
  }

  /**
   * A bar's length as a CSS variable from 0 to 1, which a sheet turns into a width or a height.
   *
   * @param {number} percent
   */
  length(percent) {
    return `--length: ${percent / 100}`;
  }

  /**
   * Resolves once the artwork shows every cover it needs, or when they stop arriving. An
   * export of the card waits for it.
   */
  async artworkFinished() {
    const { drawsCovers, timelineStats } = LOOKS[this.#style.value];
    if (!drawsCovers) return;

    const type = this.slide.value?.type;
    const missing = () => {
      const days = type && timelineStats?.has(type) && !this.#timeline.days.value ? 1 : 0;
      const images = [...this.querySelectorAll('img')].filter(
        (image) => !image.complete && overlaps(image, image.closest('.slide-scroll') ?? this),
      );
      return days + this.#covers.loading + images.length;
    };

    this.#layout();
    let left = missing();
    let since = performance.now();
    while (left > 0 && performance.now() - since < PATIENCE) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      if (missing() === left) continue;
      // What arrived may need more, as the days of the range need their covers.
      this.#layout();
      left = missing();
      since = performance.now();
    }
  }

  /**
   * A card that keeps its proportions scales its artwork along, so that waits for the size
   * to settle. Other artwork would be out of place, so it is drawn before the card shows.
   */
  #resized() {
    clearTimeout(this.#resting);
    const card = this.querySelector('.slide');
    if (!card || card.clientHeight === 0) return;
    const proportion = card.clientWidth / card.clientHeight;
    if (Math.abs(proportion - this.#proportion) < 0.01) {
      this.#resting = setTimeout(() => this.#requestLayout(), REST);
    } else {
      this.#layout();
    }
  }

  /** Fits and paints once before the next frame, however many changes arrive first. */
  #requestLayout() {
    if (this.#frameRequest) return;
    this.#frameRequest = requestAnimationFrame(() => {
      this.#frameRequest = 0;
      this.#layout();
    });
  }

  #layout() {
    const slide = this.slide.value;
    const card = this.querySelector('.slide');
    if (!slide || !(card instanceof HTMLElement) || card.clientWidth === 0) return;

    this.#proportion = card.clientWidth / card.clientHeight;

    // Titles that share their line with the range keep clear of it.
    const range = card.querySelector('.slide-range');
    card.style.setProperty('--range-width', `${range?.clientWidth ?? 0}px`);

    for (const node of card.querySelectorAll('[data-fit]')) {
      if (node instanceof HTMLElement) fitText(node);
    }

    const aspect = this.#aspect.value;
    const design = DESIGN_SIZE[aspect];
    const unit = Math.min(card.clientWidth / design.width, card.clientHeight / design.height);
    const timeline = this.#timeline.days.value;
    const covers = this.#covers;
    covers.during(() => {
      LOOKS[this.#style.value].paint({ card, slide, aspect, unit, timeline, covers });
    });
  }
}

await defineComponent({
  tag: 'app-slide',
  element: AppSlide,
  module: import.meta.url,
  uses: [AppSlideRow, AppCover, AppPanCover, AppEqualizer],
});
