import { defineComponent, SignalElement } from '@srljs/core';

/** Where the edge runs inside the element, and how far it strays. */
const EDGE = 16;
const SWAY = 3.2;

/** The sheet between the two shows this much further left. */
const SEAM = 7;

/** Just past the furthest the edge strays, so little of what lies beside it is covered. */
const WIDTH = 22;

/** Longer than any window. The element clips it. */
const LENGTH = 4320;
const STEP = 12;

/**
 * The torn left edge of a sheet of paper, over the one below it. Cut Paper lays the page
 * on the sidebar and the sidebar on the rail. Other styles draw a line there and hide it.
 *
 * Its colours are roles of `app.css`, so they fade with the page.
 */
export class AppTornEdge extends SignalElement {
  static properties = { seed: { type: Number } };

  /** Two edges with different seeds do not run in step. */
  seed = 1;

  get sheet() {
    return tornFrom(EDGE, this.seed);
  }

  get seam() {
    return tornFrom(EDGE - SEAM, this.seed * 1.7 + 2);
  }

  connectedCallback() {
    super.connectedCallback();
    this.classList.add('torn-edge');
    this.setAttribute('aria-hidden', 'true');
  }
}

/**
 * The area right of an uneven line from top to bottom.
 *
 * @param {number} x
 * @param {number} seed
 */
function tornFrom(x, seed) {
  const points = [];
  for (let y = -STEP; y <= LENGTH; y += STEP) {
    const sway =
      Math.sin(y * 0.0135 + seed) +
      0.55 * Math.sin(y * 0.031 + seed * 2.3) +
      0.3 * Math.sin(y * 0.067 + seed * 4);
    points.push(`${(x + (SWAY * sway) / 1.2).toFixed(1)} ${y}`);
  }
  return `M${points.join('L')}L${WIDTH} ${LENGTH}L${WIDTH} ${-STEP}Z`;
}

await defineComponent({ tag: 'app-torn-edge', element: AppTornEdge, module: import.meta.url });
