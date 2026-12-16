import { clearGround, paintField } from '../slide/contours/field-paint.js';
import { distance, ease, flow, lift, ring, waves } from '../slide/contours/fields.js';
import { paletteOn } from '../slide/contours/palettes.js';
import { roundOf } from './scene.js';

/** @import { Field } from '../slide/contours/fields.js' */
/** @import { ArtPainter, ArtScene } from './scene.js' */

/** Bands are soft, so more pixels than this add nothing. */
const MOST_DETAIL = 1.5;

/** Grain is louder on paper than in the dark. */
const PAPER_GRAIN = 0.4;

/** How far a row's band comes in, as a part of the row's width. */
const BAND = 0.26;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {ArtScene} scene
 * @param {Field} field
 * @param {string} ground
 * @param {number} size CSS pixels in one field unit.
 */
function paint(canvas, { width, height, detail, stat, light }, field, ground, size) {
  const fine = Math.min(detail, MOST_DETAIL);
  const w = Math.round(width * fine);
  const h = Math.round(height * fine);
  const palette = paletteOn(stat, ground, light);
  const grain = light ? PAPER_GRAIN : 1;
  const context = paintField(canvas, w, h, field, palette, size * fine, grain);
  if (context) clearGround(context, w, h, field, size * fine, palette[0]?.[0] ?? 0);
  return true;
}

/**
 * Bands that come in from the top right and end above the period.
 *
 * @type {ArtPainter}
 */
export function drawPeriod(canvas, scene) {
  const rings = distance({
    shape: 3,
    x: 0.96,
    y: 0.1,
    bend: 0.12,
    stretchX: 1.25,
    stretchY: 0.8,
    angle: 0.2,
  });
  const edge = waves(5);
  const text = scene.text.map((box) => ({
    right: (box.x + box.width) / scene.width,
    top: box.y / scene.width,
  }));
  /** 0 on a text and 1 at some distance above it or beside it. @type {Field} */
  const clear = (x, y) =>
    text.reduce((most, { right, top }) => {
      const inside = (1 - ease(right, right + 0.16, x)) * ease(top - 0.16, top - 0.02, y);
      return Math.min(most, 1 - inside);
    }, 1);
  /** @type {Field} */
  const field = (x, y) => {
    const side = 0.42 * ease(0.3, 1, x);
    return (
      lift(ring(rings(x, y), 17)) *
      (1 - ease(0.12 + side, 0.3 + side, y + 0.03 * edge(x, y))) *
      clear(x, y)
    );
  };
  return paint(canvas, scene, field, scene.colors.surfaceSunken, scene.width);
}

/**
 * A glowing end for the row of the current stat.
 *
 * @type {ArtPainter}
 */
export function drawCurrent(canvas, scene) {
  const { width, text } = scene;
  const label = Math.max(...text.map((box) => box.x + box.width), 0) / width;
  const from = Math.min(Math.max(label + 0.05, 0.6), 1 - BAND / 2);
  const bands = flow({ shape: 21, bands: 12, angle: 1.1, bend: 0.34 });
  const edge = waves(8);
  /** @type {Field} */
  const field = (x, y) =>
    lift(bands(x, y + 0.75)) * ease(from, from + BAND, x - 0.05 + 0.05 * edge(x, y * 3));
  return paint(canvas, scene, field, scene.colors.surfaceSunken, width);
}

/**
 * Bands around the artist's photo, which reach out to the top right.
 *
 * @type {ArtPainter}
 */
export function drawArtist(canvas, scene) {
  if (!scene.photo) return false;
  const photo = roundOf(scene.photo);
  // The photo spans the same part of the field at any size.
  const size = photo.radius / 0.233;
  const x0 = photo.x / size;
  const y0 = photo.y / size;
  const rings = distance({ shape: 31, x: x0, y: y0, bend: 0.035 });
  const edge = waves(12);
  /** @type {Field} */
  const field = (x, y) => {
    const far = rings(x, y);
    const side = ease(-0.22, 0.42, (x - x0) * 0.8 - (y - y0));
    return (
      lift(ring(far, 27), 0.36) *
      (1 - ease(0.27 + 0.3 * side, 0.355 + 0.46 * side, far + 0.02 * edge(x, y)))
    );
  };
  return paint(canvas, scene, field, scene.colors.surface, size);
}
