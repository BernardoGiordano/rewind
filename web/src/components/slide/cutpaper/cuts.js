/** @import { Box } from '../scene.js' */

const TURN = Math.PI * 2;

/** Points around an uneven cut. */
const POINTS = 240;

/** An uneven cut follows its plain shape up to this size, in percent of the deepest cut. */
const STEADY = 92;

/** Each deeper sheet shows a little less than the one above it. */
const NARROWING = 1.2;

/** Corner radius of a straight cut. */
const CORNER = 5;

/** Space between two wedges of a dial, on each side. */
const WEDGE_GAP = 1.6;

/** One wave of an uneven edge: how fast it runs across and down, and where it starts. @typedef {readonly [number, number, number]} Wave */

/**
 * Cuts inside each other around one centre, like layers of torn paper. Their sizes are
 * percentages of the deepest cut.
 *
 * @typedef {object} Well
 * @property {number} x
 * @property {number} y
 * @property {number} halfWidth Half the width of the deepest cut.
 * @property {number} halfHeight
 * @property {number} power The shape: 2 is an ellipse, more is squarer.
 * @property {number} swing How far an edge strays from its shape.
 * @property {readonly Wave[]} waves
 */

/**
 * Sizes of nested cuts, the widest first and the deepest, which is 100, last.
 *
 * @param {number} count
 * @param {number} widest
 * @param {number} [narrowing] 1 spaces the cuts evenly.
 */
export function cutSizes(count, widest, narrowing = NARROWING) {
  return Array.from({ length: count }, (_, i) => {
    return 100 + (widest - 100) * ((count - 1 - i) / Math.max(count - 1, 1)) ** narrowing;
  });
}

/**
 * The size of the cut whose edge runs through a point.
 *
 * @param {Well} well
 * @param {number} x
 * @param {number} y
 */
function sizeAt({ x: cx, y: cy, halfWidth, halfHeight, power, swing, waves }, x, y) {
  const across = Math.abs((x - cx) / halfWidth) ** power;
  const down = Math.abs((y - cy) / halfHeight) ** power;
  const size = 100 * (across + down) ** (1 / power);
  if (size <= STEADY) return size;
  const sway = waves.reduce((sum, [kx, ky, start], i) => {
    return sum + Math.sin(x * kx + y * ky + start) / (1 + i * 0.3);
  }, 0);
  return size + swing * (sway / 2.6) * Math.min((size - STEADY) / 100, 1.2);
}

/**
 * The widest cut that stays out of a box.
 *
 * @param {Well} well
 * @param {Box} box
 */
export function sizeBeside(well, { x, y, width, height }) {
  let least = Infinity;
  for (let part = 0; part <= 1; part += 1 / 32) {
    least = Math.min(
      least,
      sizeAt(well, x + width * part, y),
      sizeAt(well, x + width * part, y + height),
      sizeAt(well, x, y + height * part),
      sizeAt(well, x + width, y + height * part),
    );
  }
  return least;
}

/**
 * @param {Well} well
 * @param {readonly number[]} sizes From `cutSizes`.
 * @returns {Path2D[]}
 */
export function wellCuts(well, sizes) {
  const { x, y, halfWidth, halfHeight, power } = well;
  const step = Math.min(halfWidth, halfHeight) * 0.02;
  const inwards = [...sizes].reverse();
  /** @type {[number, number][][]} */
  const edges = inwards.map(() => []);

  for (let i = 0; i < POINTS; i += 1) {
    const dx = Math.cos((i / POINTS) * TURN);
    const dy = Math.sin((i / POINTS) * TURN);
    const plain =
      (Math.abs(dx / halfWidth) ** power + Math.abs(dy / halfHeight) ** power) ** (1 / power);
    let far = STEADY / 100 / plain;
    let size = STEADY;
    let before = size;
    // One walk outwards meets the cuts from the deepest to the widest.
    inwards.forEach((wanted, at) => {
      while (size < wanted) {
        far += step;
        before = size;
        size = sizeAt(well, x + dx * far, y + dy * far);
      }
      const back = size > before ? ((size - wanted) / (size - before)) * step : 0;
      edges[at]?.push([x + dx * (far - back), y + dy * (far - back)]);
    });
  }
  return edges.reverse().map(smoothPath);
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} radius
 */
export function roundCut(x, y, radius) {
  const path = new Path2D();
  path.arc(x, y, radius, 0, TURN);
  return path;
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} radius Half of its side.
 */
export function squareCut(x, y, radius) {
  const path = new Path2D();
  path.roundRect(x - radius, y - radius, 2 * radius, 2 * radius, CORNER);
  return path;
}

/**
 * Straight cuts inside each other, each `step` further in. A small box holds fewer.
 *
 * @param {Box} box
 * @param {number} step
 * @param {number} count
 * @returns {Path2D[]}
 */
export function straightCuts({ x, y, width, height }, step, count) {
  const cuts = [];
  for (let i = 0; i < count; i += 1) {
    const inset = i * step;
    const w = width - 2 * inset;
    const h = height - 2 * inset;
    if (w <= 0 || h <= 0) break;
    const path = new Path2D();
    path.roundRect(x + inset, y + inset, w, h, Math.min(Math.max(CORNER - inset, 0), w / 2, h / 2));
    cuts.push(path);
  }
  return cuts;
}

/**
 * The wedge of one hour on a dial, as cuts inside each other. Its area follows its
 * length, so a busy hour does not look busier than it is.
 *
 * @param {{ x: number, y: number, inner: number, outer: number, hour: number, length: number }} wedge
 *   `length` runs from 0 to 1.
 * @param {number} step
 * @param {number} count
 * @returns {Path2D[]}
 */
export function wedgeCuts({ x, y, inner, outer, hour, length }, step, count) {
  const middle = (hour / 24) * TURN - Math.PI / 2;
  const half = TURN / 48;
  const end = Math.sqrt(inner ** 2 + length * (outer ** 2 - inner ** 2));
  const cuts = [];
  for (let i = 0; i < count; i += 1) {
    const inset = i * step;
    const side = WEDGE_GAP + inset;
    // Its sides run straight, so a deep cut comes to a point before it reaches the inner edge.
    const from = Math.max(inner + inset, side / Math.sin(half));
    const to = end - inset;
    if (to - from < 0.5) break;
    const near = half - Math.asin(side / from);
    const far = half - Math.asin(side / to);
    const path = new Path2D();
    path.arc(x, y, to, middle - far, middle + far);
    path.arc(x, y, from, middle + near, middle - near, true);
    path.closePath();
    cuts.push(path);
  }
  return cuts;
}

/**
 * A closed curve through the middles between points.
 *
 * @param {[number, number][]} points
 */
function smoothPath(points) {
  const path = new Path2D();
  const last = points[points.length - 1];
  const first = points[0];
  if (!first || !last) return path;
  path.moveTo((last[0] + first[0]) / 2, (last[1] + first[1]) / 2);
  points.forEach(([x, y], i) => {
    const next = points[i + 1] ?? first;
    path.quadraticCurveTo(x, y, (x + next[0]) / 2, (y + next[1]) / 2);
  });
  path.closePath();
  return path;
}
