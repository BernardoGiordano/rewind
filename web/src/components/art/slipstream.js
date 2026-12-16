import { contrast } from '../../models/interface-colors.js';
import { sliversOf } from '../../models/listening-slivers.js';
import { drawSlivers, drawSmear, sinkInto } from '../slide/slipstream/smear.js';
import { drawGrainy, standInFor } from '../slide/slipstream/surface.js';

/** @import { Box } from '../slide/scene.js' */
/** @import { Cover } from '../slide/slipstream/pixels.js' */
/** @import { ArtPainter, ArtScene } from './scene.js' */

/** Pixels of the covers that get cut, as on the cards, and of the one in a row. */
const SLIVER_COVER = 100;
const ROW_COVER = 100;

/** The slivers reach this far down the head of the sidebar and fade over the lower part. */
const PERIOD = { height: 150, fade: 96 };

/** Slivers that fit at the end of a row. */
const MOST_ROW_SLIVERS = 150;

/** How much of the page covers the trail under the artist's name, at first and at most. */
const SINK = { from: 0.4, to: 0.96, step: 0.04 };

/** The least contrast of the text over the trail. */
const LEGIBLE = 5;

/**
 * One sliver per day of the period, like the card of the year.
 *
 * @type {ArtPainter}
 */
export function drawPeriod(canvas, scene) {
  const { width, height, detail, colors } = scene;
  const covers = coversOfDays(scene);
  if (!covers) return false;
  const ground = colors.surfaceSunken;
  const box = { x: 0, y: 0, width, height: Math.min(PERIOD.height, height) };
  drawGrainy(canvas, { width, height }, detail, (context) => {
    drawSlivers(context, covers, box, { detail, ground, smeared: true });
    sinkInto(context, box, PERIOD.fade, ground);
  });
  return true;
}

/**
 * The slide's first cover, smeared towards its name. A slide without one gets the days.
 *
 * @type {ArtPainter}
 */
export function drawCurrent(canvas, scene) {
  const { width, height, detail, colors, text, coverId, cover } = scene;
  if (coverId === undefined) return false;

  const label = Math.max(...text.map((box) => box.x + box.width), 0) + 12;
  const left = Math.min(label, width - height * 1.5);
  const box = { x: left, y: 1, width: width - left, height: height - 2 };
  const ground = colors.surfaceSunken;

  if (coverId) {
    const image = cover(coverId, ROW_COVER);
    if (image === undefined) return false;
    const { tones, dark } = standInColors();
    const drawn = image ?? standInFor(coverId, tones, dark);
    drawGrainy(canvas, { width, height }, detail, (context) => {
      drawSmear(context, drawn, box, { trail: { fade: 1.1, keep: -0.06 }, detail });
    });
    return true;
  }

  const covers = coversOfDays(scene)?.slice(-MOST_ROW_SLIVERS);
  if (!covers) return false;
  drawGrainy(canvas, { width, height }, detail, (context) => {
    drawSlivers(context, covers, box, { detail, ground, smeared: true });
    fadeLeft(context, box, ground);
  });
  return true;
}

/**
 * The artist's photo at the right edge, smeared over the rest of the header.
 *
 * @type {ArtPainter}
 */
export function drawArtist(canvas, scene) {
  const { width, height, detail, photo, portrait } = scene;
  if (!photo || portrait === undefined) return false;
  drawGrainy(canvas, { width, height }, detail, (context) => {
    if (!portrait) return;
    const box = { x: 0, y: photo.y, width: photo.x + photo.width, height: photo.height };
    const look = { trail: { fade: 1.12, keep: -0.1 }, detail, length: photo.width };
    drawSmear(context, portrait, box, look);
    sinkUnderText(context, scene, photo);
  });
  return true;
}

/**
 * Covers the trail with the page until the text over it reads, and lets it out again
 * between the text and the photo.
 *
 * @param {CanvasRenderingContext2D} context
 * @param {ArtScene} scene
 * @param {Box} photo
 */
function sinkUnderText(context, { text, colors, detail }, photo) {
  const over = text.filter((box) => box.y < photo.y + photo.height && box.x < photo.x);
  if (over.length === 0) return;

  const right = Math.min(Math.max(...over.map((box) => box.x + box.width)), photo.x - 1);
  const samples = over.flatMap((box) => pixelsOf(context, box, detail));
  let deep = SINK.from;
  const reads = () =>
    samples.every((color) => {
      const ground = blend(color, colors.surface, deep);
      return contrast(ground, colors.inkSoft) >= LEGIBLE;
    });
  while (deep < SINK.to && !reads()) deep += SINK.step;

  const cover = context.createLinearGradient(0, 0, photo.x, 0);
  const solid = withOpacity(colors.surface, deep);
  cover.addColorStop(0, solid);
  cover.addColorStop(right / photo.x, solid);
  cover.addColorStop(1, withOpacity(colors.surface, 0));
  context.fillStyle = cover;
  context.fillRect(0, photo.y, photo.x, photo.height);
}

/**
 * A few colours from behind a text, see-through pixels left out.
 *
 * @param {CanvasRenderingContext2D} context
 * @param {Box} box
 * @param {number} detail
 * @returns {string[]} `#rrggbb`
 */
function pixelsOf(context, box, detail) {
  const small = document.createElement('canvas');
  small.width = 32;
  small.height = 8;
  const view = small.getContext('2d');
  if (!view) return [];
  view.drawImage(
    context.canvas,
    box.x * detail,
    box.y * detail,
    box.width * detail,
    box.height * detail,
    0,
    0,
    small.width,
    small.height,
  );
  const { data } = view.getImageData(0, 0, small.width, small.height);
  const colors = [];
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i + 3] ?? 0) < 8) continue;
    colors.push(hex([data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0]));
  }
  return colors;
}

/** @param {string} below @param {string} above @param {number} opacity */
function blend(below, above, opacity) {
  const top = channels(above);
  return hex(channels(below).map((value, i) => value + ((top[i] ?? 0) - value) * opacity));
}

/** @param {string} color `#rrggbb`. */
function channels(color) {
  return [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
}

/** @param {number[]} values */
function hex(values) {
  return `#${values.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`;
}

/** @param {string} color `#rrggbb`. @param {number} opacity */
function withOpacity(color, opacity) {
  return `${color}${Math.round(opacity * 255)
    .toString(16)
    .padStart(2, '0')}`;
}

/** @param {CanvasRenderingContext2D} context @param {Box} box @param {string} ground */
function fadeLeft(context, { x, y, width, height }, ground) {
  const fade = context.createLinearGradient(x, 0, x + width * 0.7, 0);
  fade.addColorStop(0, ground);
  fade.addColorStop(1, withOpacity(ground, 0));
  context.fillStyle = fade;
  context.fillRect(x - 1, y - 1, width * 0.7 + 1, height + 2);
}

/**
 * The cover of each day, or a drawing where there is none. Undefined until a cover
 * arrives, and null until the days do.
 *
 * @param {ArtScene} scene
 * @returns {(Cover | undefined)[] | null}
 */
function coversOfDays({ timeline, cover }) {
  if (!timeline) return null;
  const { tones, dark } = standInColors();
  const [days = []] = sliversOf([timeline.map((day) => day.album_id ?? '')]);
  return days.map((id) => {
    const image = cover(id, SLIVER_COVER);
    return image === null ? standInFor(id, tones, dark) : image;
  });
}

/** The slide's own tones, for albums without a cover. */
function standInColors() {
  const style = getComputedStyle(document.documentElement);
  return {
    tones: style.getPropertyValue('--tones').trim().split(/\s+/),
    dark: style.getPropertyValue('--ground').trim(),
  };
}
