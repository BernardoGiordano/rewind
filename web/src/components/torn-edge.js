import { defineComponent, SignalElement } from '@srljs/core';

/** Where the two lines run inside the element. The lower sheet ends at its 16th pixel. */
const EDGE = 20;
const SEAM = 12;

/** The furthest a line strays to either side. The page never ends short of the sheet
    below it, nor does the seam start past it. */
const SWAY = 4;

/** The right end of the element, past everything it draws. */
const WIDTH = 26;

/** Longer than any window. The element clips it. */
const LENGTH = 4320;
const STEP = 12;

/**
 * The torn left edge of a sheet of paper, over the one below it. Cut Paper lays the page
 * on the sidebar and the sidebar on the rail. Other styles draw a line there and hide it.
 *
 * It lies over both sheets and draws only what shows between them: a strip of a third
 * sheet, and the shadows. The page itself runs up to the tear, artwork and grain included.
 *
 * Its colour is a role of `app.css`, so it fades with the page.
 */
export class AppTornEdge extends SignalElement {
  static properties = { seed: { type: Number } };

  /** Two edges with different seeds do not run in step. */
  seed = 1;

  get clipId() {
    return `torn-edge-${String(this.seed).replace('.', '-')}`;
  }

  get clip() {
    return `clip-path: url(#${this.clipId})`;
  }

  /** All that lies left of the page. */
  get beside() {
    return areaFrom(tornLine(EDGE, this.seed), 0);
  }

  /** The page, for its shadow. */
  get sheet() {
    return areaFrom(tornLine(EDGE, this.seed), WIDTH);
  }

  /** The sheet that shows between the page and the one below it. */
  get seam() {
    return areaFrom(tornLine(SEAM, this.seed * 1.7 + 2), WIDTH);
  }

  connectedCallback() {
    super.connectedCallback();
    this.classList.add('torn-edge');
    this.setAttribute('aria-hidden', 'true');
  }
}

/**
 * An uneven line from top to bottom.
 *
 * @param {number} x
 * @param {number} seed
 */
function tornLine(x, seed) {
  const points = [];
  for (let y = -STEP; y <= LENGTH; y += STEP) {
    const sway =
      Math.sin(y * 0.0135 + seed) +
      0.55 * Math.sin(y * 0.031 + seed * 2.3) +
      0.3 * Math.sin(y * 0.067 + seed * 4);
    points.push(`${(x + (SWAY * sway) / 1.85).toFixed(1)} ${y}`);
  }
  return points.join('L');
}

/** The area between a line and a side of the element. @param {string} line @param {number} side */
function areaFrom(line, side) {
  return `M${line}L${side} ${LENGTH}L${side} ${-STEP}Z`;
}

await defineComponent({ tag: 'app-torn-edge', element: AppTornEdge, module: import.meta.url });
