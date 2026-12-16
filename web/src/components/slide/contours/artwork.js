import { distance, ease, flow, lift, ring, waves } from './fields.js';

/** @import { StatType } from '../../../models/types.js' */
/** @import { Field } from './fields.js' */

/**
 * The card a field covers, in field units: how wide and tall it is, where the list under
 * the title starts, and the circle the artwork surrounds when the slide has one.
 *
 * @typedef {{ width: number, height: number, listTop: number, focus: { x: number, y: number, radius: number } | null }} Canvas
 */

/**
 * The contours behind each portrait slide. One field unit is the card's design width.
 *
 * @type {Record<StatType, (canvas: Canvas) => Field>}
 */
export const PORTRAIT = {
  summary: ({ width, height }) => {
    const d = distance({
      shape: 3,
      x: width - 0.18,
      y: 0.06,
      bend: 0.13,
      stretchX: 1.15,
      stretchY: 0.8,
      angle: 0.2,
    });
    const top = fromTop({
      left: 0.21,
      right: 0.62,
      soft: 0.2,
      shape: 5,
      wobble: 0.035,
      start: 0.36,
      end: 0.86,
      width,
    });
    const low = distance({
      shape: 9,
      x: width + 0.05,
      y: height + 0.1,
      bend: 0.14,
      stretchX: 1.3,
      stretchY: 0.8,
    });
    const bottom = fromBottom({
      left: -0.12,
      right: 0.15,
      soft: 0.16,
      shape: 6,
      wobble: 0.05,
      width,
      height,
    });
    return (x, y) =>
      Math.max(lift(ring(d(x, y), 20)) * top(x, y), lift(ring(low(x, y), 18)) * bottom(x, y));
  },
  'top-songs': ({ width }) => {
    const bands = flow({ shape: 21, bands: 13, angle: 1.2, bend: 0.34 });
    const top = fromTop({
      left: 0.21,
      right: 0.68,
      soft: 0.2,
      shape: 8,
      wobble: 0.035,
      start: 0.3,
      end: 0.8,
      width,
    });
    return (x, y) => lift(bands(x, y)) * top(x, y);
  },
  'top-artists': (canvas) => aroundPhoto(canvas, 0.17),
  'top-albums': topBand(flow({ shape: 41, bands: 15, angle: 2, bend: 0.36 }), 14),
  'top-genres': ({ width }) => {
    const d = distance({
      shape: 52,
      x: width - 0.38,
      y: -0.12,
      bend: 0.13,
      stretchX: 1.5,
      stretchY: 0.75,
      angle: 0.15,
    });
    return topBand((x, y) => ring(d(x, y), 30), 15)({ width });
  },
  'listening-clock': ({ width }) => {
    const d = distance({ shape: 63, x: width, y: -0.02, bend: 0.1, stretchX: 1.2, stretchY: 0.8 });
    return topBand((x, y) => ring(d(x, y), 24), 16)({ width });
  },
  'monthly-trends': topBand(flow({ shape: 74, bands: 15, angle: 1.3, bend: 0.44 }), 17),
  'day-of-week': ({ width }) => {
    const bands = flow({ shape: 83, bands: 12, angle: 0.95, bend: 0.42 });
    const top = fromTop({
      left: 0.21,
      right: 0.66,
      soft: 0.22,
      shape: 18,
      wobble: 0.035,
      start: 0.4,
      end: 0.9,
      width,
    });
    return (x, y) => lift(bands(x, y)) * top(x, y);
  },
  streak: aroundNumber,
  'late-night': ({ width }) => moon(width - 0.2, 0.25),
  'on-repeat': ({ width }) => {
    const d = distance({ shape: 111, x: width + 0.02, y: -0.04, bend: 0.022 });
    const edge = waves(22);
    const top = fromTop({
      left: 0.21,
      right: 0.44,
      soft: 0.16,
      shape: 23,
      wobble: 0.03,
      start: 0.35,
      end: 0.85,
      width,
    });
    return (x, y) => {
      const r = d(x, y);
      return lift(ring(r, 46), 0.3) * (1 - ease(0.36, 0.74, r + 0.05 * edge(x, y))) * top(x, y);
    };
  },
  'song-of-month': ({ width, height }) => {
    const band = topBand(flow({ shape: 121, bands: 14, angle: 1.1, bend: 0.4 }), 24)({ width });
    const low = flow({ shape: 124, bands: 12, angle: 1.9, bend: 0.46 });
    const bottom = fromBottom({
      left: -0.04,
      right: 0.22,
      soft: 0.16,
      shape: 25,
      wobble: 0.04,
      width,
      height,
    });
    return (x, y) => Math.max(band(x, y), lift(low(x, y)) * bottom(x, y));
  },
  'favorite-decades': topBand(flow({ shape: 131, bands: 16, angle: 1.45, bend: 0.36 }), 26),
  recap: everywhere,
};

/**
 * The contours behind square and landscape slides, which keep to one corner.
 *
 * @type {Record<StatType, (canvas: Canvas & { wide: boolean }) => Field>}
 */
export const CORNER = {
  summary: ({ width, wide }) => {
    const d = distance({
      shape: 3,
      x: width * 0.86,
      y: 0.05,
      bend: 0.13,
      stretchX: 1.2,
      stretchY: 0.8,
      angle: 0.2,
    });
    return topRight((x, y) => ring(d(x, y), 19), 5, wide ? [0.55, 1.12] : [0.22, 0.6])({ width });
  },
  'top-songs': ({ wide }) =>
    behindCover(
      flow({ shape: 21, bands: wide ? 12 : 10, angle: wide ? 1.1 : 1, bend: 0.36 }),
      wide,
    ),
  'top-artists': (canvas) => aroundPhoto(canvas, 0.05),
  'top-albums': ({ wide }) =>
    behindCover(flow({ shape: 41, bands: wide ? 12 : 10, angle: 2, bend: 0.36 }), wide),
  'top-genres': ({ width, listTop }) => {
    const d = distance({
      shape: 52,
      x: width,
      y: -0.1,
      bend: 0.13,
      stretchX: 1.3,
      stretchY: 0.8,
      angle: 0.15,
    });
    return above(listTop, topRight((x, y) => ring(d(x, y), 24), 15, [0.2, 0.52])({ width }));
  },
  'listening-clock': ({ width, listTop, wide }) => {
    const d = distance({ shape: 63, x: width, y: -0.05, bend: 0.06, stretchX: 1.3, stretchY: 0.8 });
    const field = topRight((x, y) => ring(d(x, y), 26), 31, [0.26, 0.6])({ width });
    return wide ? field : above(listTop, field);
  },
  'monthly-trends': ({ width, listTop }) =>
    above(
      listTop,
      topRight(flow({ shape: 74, bands: 12, angle: 1.3, bend: 0.44 }), 17, [0.2, 0.54])({ width }),
    ),
  'day-of-week': topRight(flow({ shape: 83, bands: 11, angle: 0.95, bend: 0.42 }), 18, [0.3, 0.66]),
  streak: aroundNumber,
  'late-night': ({ width, height, wide }) =>
    wide ? moon(0.2, height - 0.26) : moon(width - 0.2, 0.16),
  'on-repeat': ({ width, height, wide }) => {
    const x0 = wide ? -0.03 : width - 0.02;
    const y0 = wide ? height + 0.04 : -0.05;
    const d = distance({ shape: 111, x: x0, y: y0, bend: 0.022 });
    const edge = waves(22);
    const [near, far] = wide ? [0.3, 0.7] : [0.2, 0.58];
    return (x, y) =>
      lift(ring(d(x, y), 43), 0.3) *
      (1 - ease(near, far, Math.hypot(x - x0, y - y0) + 0.04 * edge(x, y)));
  },
  'song-of-month': ({ width, height, wide }) => {
    const patch = topRight(
      flow({ shape: 121, bands: 12, angle: 1.1, bend: 0.4 }),
      24,
      wide ? [0.3, 0.62] : [0.2, 0.5],
    )({ width });
    // Landscape lists run up the right side, so the patch moves to the opposite corner.
    return wide ? (x, y) => patch(width - x, height - y) : patch;
  },
  'favorite-decades': ({ width, listTop }) =>
    above(
      listTop,
      topRight(
        flow({ shape: 131, bands: 12, angle: 1.45, bend: 0.36 }),
        26,
        [0.2, 0.54],
      )({ width }),
    ),
  recap: everywhere,
};

/**
 * 1 at the top edge, fading out at a depth that runs from `left` to `right` across the card.
 *
 * @param {{ left: number, right: number, soft: number, shape: number, wobble: number, start: number, end: number, width: number }} options
 * @returns {Field}
 */
function fromTop({ left, right, soft, shape, wobble, start, end, width }) {
  const edge = waves(shape);
  return (x, y) => {
    const depth = left + (right - left) * ease(start, end, x + 1 - width) + wobble * edge(x, y);
    return 1 - ease(depth - soft, depth, y);
  };
}

/**
 * The same from the bottom edge.
 *
 * @param {{ left: number, right: number, soft: number, shape: number, wobble: number, width: number, height: number }} options
 * @returns {Field}
 */
function fromBottom({ left, right, soft, shape, wobble, width, height }) {
  const top = fromTop({ left, right, soft, shape, wobble: 0, start: 0.05, end: 0.95, width });
  const edge = waves(shape);
  return (x, y) => top(x, height - y - wobble * edge(x, y));
}

/**
 * A strip along the top that leaves the title clear.
 *
 * @param {Field} pattern
 * @param {number} shape
 * @returns {(canvas: { width: number }) => Field}
 */
function topBand(pattern, shape) {
  return ({ width }) => {
    const top = fromTop({
      left: 0.205,
      right: 0.25,
      soft: 0.15,
      shape,
      wobble: 0.03,
      start: 0.05,
      end: 0.95,
      width,
    });
    return (x, y) => lift(pattern(x, y)) * top(x, y);
  };
}

/**
 * A patch in the top right corner, whole up to `near` and gone by `far`.
 *
 * @param {Field} pattern
 * @param {number} shape
 * @param {readonly [number, number]} reach
 * @returns {(canvas: { width: number }) => Field}
 */
function topRight(pattern, shape, [near, far]) {
  const edge = waves(shape);
  return ({ width }) =>
    (x, y) =>
      lift(pattern(x, y)) *
      (1 - ease(near, far, Math.hypot((x - width) * 0.9, y * 1.02) + 0.05 * edge(x, y)));
}

/**
 * Ends a field where the list starts, so its figures stay readable.
 *
 * @param {number} listTop
 * @param {Field} field
 * @returns {Field}
 */
function above(listTop, field) {
  return (x, y) => field(x, y) * (1 - ease(listTop - 0.13, listTop - 0.01, y));
}

/**
 * A patch behind the cover in the top left corner.
 *
 * @param {Field} pattern
 * @param {boolean} wide
 * @returns {Field}
 */
function behindCover(pattern, wide) {
  const edge = waves(33);
  const [acrossX, acrossY, near, far, wobble] = wide
    ? [0.8, 0.95, 0.72, 1, 0.07]
    : [1.165, 1.333, 0.46, 0.63, 0.06];
  return (x, y) =>
    lift(pattern(x, y)) *
    (1 - ease(near, far, Math.cbrt((x / acrossX) ** 3 + (y / acrossY) ** 3) + wobble * edge(x, y)));
}

/**
 * Rings around a round photo, `spread` further out on the lower right.
 *
 * @param {Canvas} canvas
 * @param {number} spread
 * @returns {Field}
 */
function aroundPhoto({ focus }, spread) {
  const { x: cx, y: cy, radius } = focus ?? { x: 0.64, y: 0.4, radius: 0.207 };
  const scale = radius / 0.207;
  const d = distance({ shape: 31, x: cx, y: cy, bend: 0.03 * scale });
  const edge = waves(12);
  return (x, y) => {
    const r = d(x, y) / scale;
    const side = ease(-0.25, 0.35, (x - cx) / scale + 0.14 + ((y - cy) / scale) * 0.6);
    return (
      lift(ring(r, 30), 0.36) *
      (1 - ease(0.21 + 0.7 * spread * side, 0.29 + spread * side, r + 0.025 * edge(x, y)))
    );
  };
}

/** One ring with the number inside it. @param {Canvas} canvas @returns {Field} */
function aroundNumber({ focus }) {
  const { x: cx, y: cy, radius } = focus ?? { x: 0.5, y: 0.66, radius: 0.4 };
  const scale = radius / 0.4;
  const d = distance({ shape: 91, x: cx, y: cy, bend: 0.05 * scale, stretchY: 0.86 });
  const edge = waves(19);
  return (x, y) => {
    const r = d(x, y) / scale + 0.02 * edge(x, y);
    return lift(ring(r, 27), 0.34) * ease(0.4, 0.49, r) * (1 - ease(0.52, 0.64, r));
  };
}

/** A bright disc with a halo. @param {number} cx @param {number} cy @returns {Field} */
function moon(cx, cy) {
  const d = distance({ shape: 101, x: cx, y: cy, bend: 0.02 });
  const edge = waves(20);
  return (x, y) => {
    const r = d(x, y);
    const halo = ease(0.088, 0.128, r);
    const glow = lift(ring(r, 34, -1.28), 0.42) * (1 - ease(0.1, 0.385, r + 0.012 * edge(x, y)));
    return 0.77 * (1 - halo) + halo * glow;
  };
}

/** @returns {Field} */
function everywhere() {
  const bands = flow({ shape: 143, bands: 10, angle: 0.95, bend: 0.46 });
  return (x, y) => 0.36 + 0.64 * bands(x, y);
}
