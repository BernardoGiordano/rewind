import {
  computed,
  defineComponent,
  inject,
  locale,
  num,
  signal,
  SignalElement,
  t,
} from '@srljs/core';

import { HERO_COVERS, slideFor } from '../../models/slide.js';
import { CARD_STYLE } from '../../services/card-style.js';
import { TIME_UNIT } from '../../services/time-unit.js';
import { REWIND_RANGE } from '../../shell/rewind-range.js';
import { REWIND_SORT } from '../../shell/rewind-sort.js';
import { duration, durationValue } from '../../template-globals.js';
import { watch } from '../../utils/watch.js';
import { AppCover } from '../cover.js';
import { STAT_NAVIGATOR } from '../dashboard/stat-navigator.js';
import { STAT_STORE } from '../dashboard/stat-store.js';
import { AppEqualizer } from '../equalizer.js';
import { AppPanCover } from '../pan-cover.js';
import { requestArtist } from './artist-click.js';
import { fitText } from './fit-text.js';
import { paintContours } from './contours/painter.js';
import { AppSlideRow } from './slide-row.js';

/** @import { SlideFormat, SlideRow } from '../../models/types.js' */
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

/** @type {Record<CardStyle, (scene: Scene) => void>} */
const PAINTERS = { contours: paintContours };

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
    }),
  );

  rangeLabel = inject(REWIND_RANGE).label;
  dialHours = ['00', '06', '12', '18'];

  slide = computed(() => {
    const type = this.#nav.current.value;
    return slideFor(type, this.#store.data[type].value, this.#format.value);
  });

  frame = computed(() => FRAMES[this.#aspect.value]);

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
      this.#requestLayout();
    });

    const contents = new MutationObserver(() => this.#requestLayout());
    contents.observe(this, { childList: true, characterData: true, subtree: true });
    const size = new ResizeObserver(() => this.#requestLayout());
    size.observe(this);
    document.fonts.addEventListener('loadingdone', () => this.#requestLayout(), {
      signal: this.lifetime,
    });

    this.lifetime.addEventListener(
      'abort',
      () => {
        contents.disconnect();
        size.disconnect();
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

    for (const node of card.querySelectorAll('[data-fit]')) {
      if (node instanceof HTMLElement) fitText(node);
    }

    const aspect = this.#aspect.value;
    const design = DESIGN_SIZE[aspect];
    const unit = Math.min(card.clientWidth / design.width, card.clientHeight / design.height);
    PAINTERS[this.#style.value]({ card, slide, aspect, unit });
  }
}

await defineComponent({
  tag: 'app-slide',
  element: AppSlide,
  module: import.meta.url,
  uses: [AppSlideRow, AppCover, AppPanCover, AppEqualizer],
});
