import { inject, signal, token } from '@srljs/core';

import { rangeSlug } from '../../models/range.js';
import { REWIND_RANGE } from '../../shell/rewind-range.js';
import { overlaps } from '../../utils/overlaps.js';
import { STAT_NAVIGATOR } from './stat-navigator.js';

/** @import { InjectionToken } from '@core/foundation/types.js' */
/** @import { AppSlide } from '../slide/slide.js' */

/** @typedef {'portrait' | 'square' | 'landscape'} CardMode */

const CARD_MODE_KEY = 'rewind.cardMode';

/** Marks truncating text that fits on screen, so the export skips its ellipsis. */
const FITS_ATTR = 'data-export-fits';

/** Marks list entries the card's edge cuts through, so the export leaves them out. */
const CUT_ATTR = 'data-export-cut';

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

    const { default: html2canvas } = await import('../../../vendor/html2canvas-pro.esm.js');

    // html2canvas measures text a little wider than the browser does, so a truncating
    // element sized to its own text, such as a short genre name, gains an ellipsis in
    // the image. Mark the ones that fit on screen and let their clones clip instead.
    const fitting = withoutIgnored(card, () =>
      [...card.querySelectorAll('*')].filter(
        (node) => getComputedStyle(node).textOverflow === 'ellipsis' && node.scrollWidth <= node.clientWidth,
      ),
    );
    for (const node of fitting) node.setAttribute(FITS_ATTR, '');

    // On screen a fade hides the edge of a long list. html2canvas draws no masks, so an
    // entry that shows in part would end in a hard cut.
    const cut = [...card.querySelectorAll('.slide-scroll > li')].filter((entry) => !showsWhole(entry));
    for (const node of cut) node.setAttribute(CUT_ATTR, '');

    // html2canvas caches at most 100 images and evicts the oldest first, so a list of
    // 99 covers below the featured one drops the featured cover from the image. Only
    // the covers that show in the card go to the export.
    /** @type {Set<Element>} */
    const hidden = new Set(
      [...card.querySelectorAll('img')].filter((img) => !overlaps(img, img.closest('.slide-scroll') ?? card)),
    );

    let canvas;
    try {
      canvas = await html2canvas(card, {
        scale: 2,
        useCORS: true,
        backgroundColor: null,
        ignoreElements: (element) => element.classList.contains('export-ignore') || hidden.has(element),
        onclone: (doc) => {
          doc.querySelectorAll('.export-show').forEach((node) => {
            if (!hasInlineStyle(node)) return;
            node.style.opacity = '1';
            // On screen it makes room for the buttons beside it.
            node.style.maxWidth = 'none';
          });
          doc.querySelectorAll(`[${FITS_ATTR}]`).forEach((node) => {
            if (hasInlineStyle(node)) node.style.textOverflow = 'clip';
          });
          doc.querySelectorAll(`[${CUT_ATTR}]`).forEach((node) => {
            if (hasInlineStyle(node)) node.style.visibility = 'hidden';
          });
        },
      });
    } finally {
      for (const node of fitting) node.removeAttribute(FITS_ATTR);
      for (const node of cut) node.removeAttribute(CUT_ATTR);
    }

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

/**
 * Whether a node of the export clone takes inline styles. html2canvas builds the clone
 * from nodes of both the page and its iframe, so `instanceof HTMLElement` misses some.
 *
 * @param {Element} node
 * @returns {node is HTMLElement}
 */
function hasInlineStyle(node) {
  return 'style' in node;
}

/**
 * Run `measure` with the card's `.export-ignore` elements out of the layout, as the
 * export draws it. Nothing paints before they return, so the screen never changes.
 *
 * @template T
 * @param {Element} card
 * @param {() => T} measure
 * @returns {T}
 */
function withoutIgnored(card, measure) {
  const ignored = [...card.querySelectorAll('.export-ignore')].filter(hasInlineStyle);
  const display = ignored.map((node) => node.style.display);
  for (const node of ignored) node.style.display = 'none';
  try {
    return measure();
  } finally {
    ignored.forEach((node, i) => {
      node.style.display = display[i] ?? '';
    });
  }
}

/**
 * Whether a list entry's content is inside its list from top to bottom. The space under
 * the content may run past the edge.
 *
 * @param {Element} entry
 */
function showsWhole(entry) {
  const frame = entry.parentElement?.getBoundingClientRect();
  if (!frame) return true;
  const { top } = entry.getBoundingClientRect();
  const shown = [...entry.children].filter((child) => child.getClientRects().length > 0);
  const { bottom } = (shown.at(-1) ?? entry).getBoundingClientRect();
  return top >= frame.top - 1 && bottom <= frame.bottom + 1;
}

/** @returns {CardMode} */
function readCardMode() {
  const stored = localStorage.getItem(CARD_MODE_KEY);
  return stored === 'square' || stored === 'landscape' ? stored : 'portrait';
}
