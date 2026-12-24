import { overlaps } from '../../utils/overlaps.js';

/** @import { AppSlide } from '../slide/slide.js' */

/** Marks truncating text that fits on screen, so the capture skips its ellipsis. */
const FITS_ATTR = 'data-export-fits';

/** Marks list entries the card's edge cuts through, so the capture leaves them out. */
const CUT_ATTR = 'data-export-cut';

/**
 * Draws the card on screen to a canvas, `scale` times its size, without its live parts.
 *
 * @param {AppSlide} card
 * @param {{ scale: number, squareCorners?: boolean }} options `squareCorners` fills the
 *   rounded corners, as a video frame has no transparency.
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function captureCard(card, { scale, squareCorners = false }) {
  const { default: html2canvas } = await import('../../../vendor/html2canvas-pro.esm.js');

  // html2canvas measures text a little wider than the browser does, so a truncating
  // element sized to its own text, such as a short genre name, gains an ellipsis in
  // the image. Mark the ones that fit on screen and let their clones clip instead.
  // Browsers never truncate an inline element, and Firefox gives it a scroll width but
  // no client width, so an inline element always counts as fitting.
  const fitting = withoutIgnored(card, () =>
    [...card.querySelectorAll('*')].filter((node) => {
      const { display, textOverflow } = getComputedStyle(node);
      if (textOverflow !== 'ellipsis') return false;
      return display === 'inline' || node.scrollWidth <= node.clientWidth;
    }),
  );
  for (const node of fitting) node.setAttribute(FITS_ATTR, '');

  // On screen a fade hides the edge of a long list. html2canvas draws no masks, so an
  // entry that shows in part would end in a hard cut.
  const cut = [...card.querySelectorAll('.slide-scroll > li')].filter(
    (entry) => !showsWhole(entry),
  );
  for (const node of cut) node.setAttribute(CUT_ATTR, '');

  // html2canvas caches at most 100 images and evicts the oldest first, so a list of
  // 99 covers below the featured one drops the featured cover from the image. Only
  // the covers that show in the card go to the capture.
  /** @type {Set<Element>} */
  const hidden = new Set(
    [...card.querySelectorAll('img')].filter(
      (img) => !overlaps(img, img.closest('.slide-scroll') ?? card),
    ),
  );

  try {
    return await html2canvas(card, {
      scale,
      useCORS: true,
      backgroundColor: null,
      ignoreElements: (element) =>
        element.classList.contains('export-ignore') || hidden.has(element),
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
        if (squareCorners) {
          doc.querySelectorAll('.slide').forEach((node) => {
            if (hasInlineStyle(node)) node.style.borderRadius = '0';
          });
        }
      },
    });
  } finally {
    for (const node of fitting) node.removeAttribute(FITS_ATTR);
    for (const node of cut) node.removeAttribute(CUT_ATTR);
  }
}

/**
 * Whether a node of the capture clone takes inline styles. html2canvas builds the clone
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
 * capture draws it. Nothing paints before they return, so the screen never changes.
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
