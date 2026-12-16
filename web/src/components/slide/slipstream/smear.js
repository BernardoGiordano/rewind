import { blurRows, clamp, cropOf, enrich, readPixels, toCanvas, vivid } from './pixels.js';

/** @import { Box } from '../scene.js' */
/** @import { Cover, Pixels } from './pixels.js' */

/**
 * How a trail fades: it is solid at the cover and loses `1 / fade` of its length to the
 * card, down to `keep` at the far end.
 *
 * @typedef {{ fade: number, keep: number }} Trail
 */

/** Steps along a trail. It is smooth that way, so few are enough. */
const STEPS = 96;

/** More rows than this add nothing to a trail. */
const MOST_ROWS = 320;

/** The copy furthest back in a stack: how much it blurs, as a part of its width, and fades. */
const FURTHEST = { blur: 0.32, fade: 0.51 };

/** A cover's rows of blocks stay visible in a sliver, like the bands of a print. */
const SLIVER_ROWS = 100;

/** A sliver wider than this shows a slice of its cover, and a thinner one a single column. */
const WIDEST_COLUMN = 24;

/** @type {WeakMap<Cover, Pixels>} */
const sliverPixels = new WeakMap();

/**
 * A cover at the right end of a box, smeared to the left over the rest of it. `upright`
 * puts the cover on top and the trail below.
 *
 * @param {CanvasRenderingContext2D} context In design units.
 * @param {Cover} cover
 * @param {Box} box
 * @param {object} look
 * @param {Trail} look.trail
 * @param {number} look.detail Canvas pixels per design unit.
 * @param {number} [look.length] The cover's share of the length. As long as the box is deep by default.
 * @param {{ x: number, y: number }} [look.focus]
 * @param {boolean} [look.upright]
 */
export function drawSmear(context, cover, box, look) {
  const { trail, detail, focus, upright = false } = look;
  const [long, deep] = upright ? [box.height, box.width] : [box.width, box.height];
  const length = Math.min(look.length ?? deep, long);
  const ratio = upright ? deep / length : length / deep;
  const crop = cropOf(cover, ratio, focus);
  const { x, y } = box;
  const tail = long - length;

  context.imageSmoothingQuality = 'high';
  if (tail > 0.5) {
    const rows = Math.min(Math.ceil(deep * detail), MOST_ROWS);
    const columns = Math.max(Math.round((rows * length) / deep), 2);
    const image = trailOf(readPixels(cover, crop, columns, rows, upright), trail);
    context.save();
    if (upright) context.transform(0, -1, 1, 0, x, y + box.height);
    else context.translate(x, y);
    // The overlap hides the seam between the trail and the cover.
    context.drawImage(image, 0, 0, tail + 0.5, deep);
    context.restore();
  }
  context.drawImage(
    cover,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    upright ? x : x + tail,
    y,
    upright ? deep : length,
    upright ? length : deep,
  );
}

/**
 * The trail a cover leaves. Its colours start at the cover's near edge and come from
 * deeper inside the cover the further they are from it.
 *
 * @param {Pixels} cover
 * @param {Trail} trail
 */
function trailOf(cover, { fade, keep }) {
  const bright = vivid(cover, 0.92, 1.45);
  const { width, height } = cover;
  const drawn = { width: STEPS, height, data: new Float32Array(STEPS * height * 3) };
  for (let x = 0; x < STEPS; x += 1) {
    const away = (STEPS - x - 0.5) / STEPS;
    const from = Math.min(Math.floor(width * (0.02 + 0.62 * away ** 1.6)), width - 1);
    for (let y = 0; y < height; y += 1) {
      for (let c = 0; c < 3; c += 1) {
        drawn.data[(y * STEPS + x) * 3 + c] = bright.data[(y * width + from) * 3 + c] ?? 0;
      }
    }
  }

  const near = blurRows(drawn, STEPS * 0.16);
  const far = blurRows(near, STEPS * 0.4);
  for (let x = 0; x < STEPS; x += 1) {
    const edge = clamp(((x + 0.5) / STEPS - 0.86) / 0.14);
    for (let y = 0; y < height; y += 1) {
      for (let c = 0; c < 3; c += 1) {
        const i = (y * STEPS + x) * 3 + c;
        const first = y * width * 3 + c;
        const smeared = ((near.data[i] ?? 0) + (far.data[i] ?? 0)) / 2;
        const joint = 0.35 * (cover.data[first] ?? 0) + 0.65 * (bright.data[first] ?? 0);
        drawn.data[i] = smeared * (1 - edge) + joint * edge;
      }
    }
  }
  return toCanvas(drawn, (x) => clamp(((x + 0.5) / STEPS) * fade + keep) ** 1.1);
}

/**
 * One copy of a cover per play, each further back than the next, the last one in full.
 *
 * @param {CanvasRenderingContext2D} context In design units.
 * @param {Cover} cover
 * @param {{ x: number, y: number, size: number, step: number, copies: number }} stack The left copy, and the way to the next.
 * @param {string} ground
 * @param {number} detail Canvas pixels per design unit.
 */
export function drawStack(context, cover, { x, y, size, step, copies }, ground, detail) {
  const crop = cropOf(cover, 1);
  const pixels = readPixels(cover, crop, ...square(Math.min(Math.ceil(size * detail), MOST_ROWS)));
  context.imageSmoothingQuality = 'high';
  for (let i = 0; i < copies - 1; i += 1) {
    // Three copies behind the front one reach the full effect, and so do more of them.
    const depth = (copies - 1 - i) / Math.max(copies - 1, 3);
    const copy = toCanvas(blurRows(pixels, pixels.width * FURTHEST.blur * depth));
    context.fillStyle = ground;
    context.fillRect(x + i * step, y, size, size);
    context.globalAlpha = 1 - FURTHEST.fade * depth;
    context.drawImage(copy, x + i * step, y, size, size);
    context.globalAlpha = 1;
  }
  const front = x + (copies - 1) * step;
  context.drawImage(cover, crop.x, crop.y, crop.width, crop.height, front, y, size, size);
}

/**
 * Thin upright cuts of covers side by side, one per entry. An entry without a cover
 * leaves its place empty.
 *
 * @param {CanvasRenderingContext2D} context In design units.
 * @param {readonly (Cover | undefined)[]} covers
 * @param {Box} box
 * @param {object} look
 * @param {number} look.detail Canvas pixels per design unit.
 * @param {string} look.ground `#rrggbb`. Smeared slivers run into it where an entry has no cover.
 * @param {readonly [number, number, number]} [look.tint] Multiplies red, green and blue.
 * @param {boolean} [look.smeared] Whether the cuts run into each other towards the left.
 */
export function drawSlivers(context, covers, box, { detail, ground, tint, smeared = false }) {
  if (covers.length === 0) return;
  const sliced = isSliced(box, covers.length);
  const width = Math.max(Math.round(box.width * detail), 1);
  const height = sliced ? Math.min(Math.ceil(box.height * detail), MOST_ROWS) : SLIVER_ROWS;
  const cuts = { width, height, data: new Float32Array(width * height * 3) };
  if (smeared) fillWith(cuts.data, ground);
  const drawn = new Uint8Array(width);

  covers.forEach((cover, i) => {
    if (!cover) return;
    const from = Math.round((i * width) / covers.length);
    const to = Math.round(((i + 1) * width) / covers.length);
    // Days with the same album next to each other cut it in different places.
    const place = 0.2 + 0.6 * (((i * 37) % 100) / 100);
    const cut = sliced
      ? sliceOf(cover, place, to - from, height, box.width / covers.length / box.height)
      : columnOf(cover, place);
    for (let y = 0; y < height; y += 1) {
      for (let x = from; x < to; x += 1) {
        const source = (y * cut.width + (sliced ? x - from : 0)) * 3;
        for (let c = 0; c < 3; c += 1) {
          cuts.data[(y * width + x) * 3 + c] = (cut.data[source + c] ?? 0) * (tint?.[c] ?? 1);
        }
      }
    }
    drawn.fill(1, from, to);
  });

  const image = smeared ? toCanvas(smearedLeft(cuts)) : toCanvas(cuts, (x) => drawn[x] ?? 0);
  context.imageSmoothingEnabled = smeared || sliced;
  context.drawImage(image, box.x, box.y, box.width, box.height);
  context.imageSmoothingEnabled = true;
}

/**
 * Whether so many slivers in a box are wide enough to show slices of their covers.
 *
 * @param {Box} box
 * @param {number} count
 */
export function isSliced({ width }, count) {
  return width / Math.max(count, 1) > WIDEST_COLUMN;
}

/**
 * An upright slice of a cover, in the cover's own proportions.
 *
 * @param {Cover} cover
 * @param {number} place From 0 at its left edge to 1.
 * @param {number} width In pixels, as is the height.
 * @param {number} height
 * @param {number} ratio Width over height of the slice on the card.
 * @returns {Pixels}
 */
function sliceOf(cover, place, width, height, ratio) {
  const crop = cropOf(cover, ratio, { x: place, y: 0.5 });
  return vivid(readPixels(cover, crop, width, height), 0.95, 1.2);
}

/**
 * One column of a cover.
 *
 * @param {Cover} cover
 * @param {number} place From 0 at its left edge to 1.
 * @returns {Pixels}
 */
function columnOf(cover, place) {
  let pixels = sliverPixels.get(cover);
  if (!pixels) {
    const read = readPixels(cover, cropOf(cover, 1), ...square(SLIVER_ROWS));
    pixels = vivid(read, 0.95, 1.35);
    sliverPixels.set(cover, pixels);
  }
  const { width, height, data } = pixels;
  const column = Math.floor(place * (width - 1));
  const colors = new Float32Array(height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let c = 0; c < 3; c += 1) {
      colors[y * 3 + c] = data[(y * width + column) * 3 + c] ?? 0;
    }
  }
  return { width: 1, height, data: enrich(colors, 1, 1.35) };
}

/**
 * Sharp at the right edge, and more and more blurred towards the left one.
 *
 * @param {Pixels} cuts
 * @returns {Pixels}
 */
function smearedLeft(cuts) {
  const { width, height, data } = cuts;
  const soft = blurRows(cuts, width / 40).data;
  const softer = blurRows(blurRows(cuts, width / 14), width / 14).data;
  const result = new Float32Array(data.length);
  for (let x = 0; x < width; x += 1) {
    const away = (1 - x / width) * 2;
    for (let i = x * 3; i < data.length; i += width * 3) {
      for (let c = i; c < i + 3; c += 1) {
        const middle = soft[c] ?? 0;
        result[c] =
          away < 1
            ? (data[c] ?? 0) * (1 - away) + middle * away
            : middle * (2 - away) + (softer[c] ?? 0) * (away - 1);
      }
    }
  }
  return { width, height, data: result };
}

/**
 * Lets the foot of a box sink into the ground, so text below it stays readable.
 *
 * @param {CanvasRenderingContext2D} context In design units.
 * @param {Box} box
 * @param {number} depth The part that fades.
 * @param {string} ground `#rrggbb`.
 */
export function sinkInto(context, { x, y, width, height }, depth, ground) {
  const foot = y + height;
  const gradient = context.createLinearGradient(0, foot - depth, 0, foot);
  for (let stop = 0; stop <= 1; stop += 0.1) {
    const opacity = Math.round((1 - (1 - stop) ** 1.15) * 255);
    gradient.addColorStop(stop, `${ground}${opacity.toString(16).padStart(2, '0')}`);
  }
  context.fillStyle = gradient;
  context.fillRect(x, foot - depth, width, depth + 1);
}

/** @param {Float32Array} data @param {string} color `#rrggbb`. */
function fillWith(data, color) {
  const channels = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255);
  for (let i = 0; i < data.length; i += 1) data[i] = channels[i % 3] ?? 0;
}

/** @param {number} size @returns {[number, number]} */
function square(size) {
  return [size, size];
}
