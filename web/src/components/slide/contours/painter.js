import { around, boxOf } from '../scene.js';
import { CORNER, PORTRAIT } from './artwork.js';
import { flow } from './fields.js';
import { rampOf, rampOffset, STAT_PALETTES } from './palettes.js';

/** @import { Slide } from '../../../models/types.js' */
/** @import { Scene } from '../scene.js' */
/** @import { Field } from './fields.js' */
/** @import { Palette } from './palettes.js' */

/** Design units in one field unit. Landscape cards spread the same shapes wider. */
const FIELD_SIZE = /** @type {const} */ ({ portrait: 540, square: 540, landscape: 620 });

/** Canvas pixels per design unit. Exports draw a card at twice its size on screen. */
const DETAIL = /** @type {const} */ ({ portrait: 2, square: 1.5, landscape: 1.5 });

/** Contours are soft, so a field is worked out on a grid this much coarser than the canvas. */
const COARSE = 4;

/** Half the width inside the longest streak's ring, in design units. */
const STREAK_RADIUS = /** @type {const} */ ({ portrait: 216, square: 160, landscape: 240 });

const HOUR = Math.PI / 12;

/** What each canvas shows, so a repeated layout skips the drawing. @type {WeakMap<HTMLCanvasElement, string>} */
const painted = new WeakMap();

/**
 * Draws the Contours style: glowing bands behind the text, the clock's dial, and the
 * texture on the highlighted bar.
 *
 * @param {Scene} scene
 */
export function paintContours(scene) {
  const { card, slide, aspect, unit } = scene;
  const palette = STAT_PALETTES[slide.type];
  const width = card.clientWidth / unit;
  const height = card.clientHeight / unit;
  const focus = focusOf(scene);
  const listTop = (boxOf(scene, '.slide-peak') ?? boxOf(scene, '.slide-scroll'))?.y ?? height;
  const dial =
    slide.type === 'listening-clock' && aspect === 'portrait' ? boxOf(scene, '.slide-dial') : null;

  const art = card.querySelector('.slide-art');
  if (art instanceof HTMLCanvasElement) {
    const key = JSON.stringify([
      slide.type,
      aspect,
      rounded([width, height, listTop]),
      focus && rounded(Object.values(focus)),
      dial && [rounded(Object.values(dial)), slide.bars.map((b) => b.percent)],
    ]);
    paintOnce(art, key, () => {
      const size = FIELD_SIZE[aspect];
      const canvas = {
        width: width / size,
        height: height / size,
        listTop: listTop / size,
        focus: focus && { x: focus.x / size, y: focus.y / size, radius: focus.radius / size },
      };
      const field =
        aspect === 'portrait'
          ? PORTRAIT[slide.type](canvas)
          : CORNER[slide.type]({ ...canvas, wide: aspect === 'landscape' });
      const detail = DETAIL[aspect];
      const context = paintField(
        art,
        Math.round(width * detail),
        Math.round(height * detail),
        field,
        palette,
        size * detail,
      );
      if (dial && context) {
        context.scale(detail, detail);
        drawDial(context, slide, dial.x + dial.width / 2, dial.y + dial.height / 2, palette);
      }
    });
  }

  for (const bar of card.querySelectorAll('.bar-art')) {
    if (!(bar instanceof HTMLCanvasElement) || bar.clientWidth === 0) continue;
    const w = Math.round((bar.clientWidth / unit) * 2);
    const h = Math.round((bar.clientHeight / unit) * 2);
    paintOnce(bar, `${slide.type}|${w}|${h}`, () => {
      // The texture keeps its scale on thin and on tall bars, centred on either.
      const size = Math.max(w, h / 2.25);
      const bands = flow({ shape: 83, bands: 7, angle: h > w ? 0.95 : 0.5, bend: 0.4 });
      const shift = (size - w) / 2 / size;
      paintField(bar, w, h, (x, y) => 0.46 + 0.44 * bands(x + shift, y), palette, size);
    });
  }
}

/**
 * The circle the artwork surrounds: the #1 artist's photo, or the longest streak.
 *
 * @param {Scene} scene
 * @returns {{ x: number, y: number, radius: number } | null}
 */
function focusOf(scene) {
  if (scene.slide.type === 'top-artists') {
    const photo = boxOf(scene, '.slide-cover');
    return (
      photo && {
        x: photo.x + photo.width / 2,
        y: photo.y + photo.height / 2,
        radius: photo.width / 2,
      }
    );
  }
  if (scene.slide.type === 'streak') {
    const figure = boxOf(scene, '.slide-figure');
    const title = boxOf(scene, '.slide-title');
    if (!figure) return null;
    const box = scene.aspect === 'portrait' && title ? around(figure, title) : figure;
    return {
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
      radius: STREAK_RADIUS[scene.aspect],
    };
  }
  return null;
}

/** @param {number[]} values */
function rounded(values) {
  return values.map((v) => Math.round(v));
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {string} key
 * @param {() => void} paint
 */
function paintOnce(canvas, key, paint) {
  if (painted.get(canvas) === key) return;
  paint();
  painted.set(canvas, key);
}

/**
 * Fills a canvas with a field, coloured by a palette and finished with grain.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {number} width In pixels.
 * @param {number} height
 * @param {Field} field
 * @param {Palette} palette
 * @param {number} size Pixels in one field unit.
 * @returns {CanvasRenderingContext2D | null}
 */
function paintField(canvas, width, height, field, palette, size) {
  canvas.width = Math.max(width, 1);
  canvas.height = Math.max(height, 1);
  const context = canvas.getContext('2d');

  const coarse = document.createElement('canvas');
  coarse.width = Math.max(Math.round(width / COARSE), 1);
  coarse.height = Math.max(Math.round(height / COARSE), 1);
  const draft = coarse.getContext('2d');
  if (!context || !draft) return null;

  const ramp = rampOf(palette);
  const image = draft.createImageData(coarse.width, coarse.height);
  const stepX = width / coarse.width / size;
  const stepY = height / coarse.height / size;
  for (let row = 0, at = 0; row < coarse.height; row += 1) {
    for (let column = 0; column < coarse.width; column += 1, at += 4) {
      const from = rampOffset(field((column + 0.5) * stepX, (row + 0.5) * stepY));
      image.data[at] = ramp[from] ?? 0;
      image.data[at + 1] = ramp[from + 1] ?? 0;
      image.data[at + 2] = ramp[from + 2] ?? 0;
      image.data[at + 3] = 255;
    }
  }
  draft.putImageData(image, 0, 0);

  context.imageSmoothingQuality = 'high';
  context.drawImage(coarse, 0, 0, width, height);
  addGrain(context, width, height);
  return context;
}

/** @type {HTMLCanvasElement | undefined} */
let grainTile;

/**
 * Film grain, strongest on the bright bands and faint on the ground.
 *
 * @param {CanvasRenderingContext2D} context
 * @param {number} width
 * @param {number} height
 */
function addGrain(context, width, height) {
  grainTile ??= drawGrainTile(512);
  const pattern = context.createPattern(grainTile, 'repeat');
  if (!pattern) return;
  context.save();
  context.fillStyle = pattern;
  context.globalCompositeOperation = 'overlay';
  context.globalAlpha = 0.42;
  context.fillRect(0, 0, width, height);
  context.globalCompositeOperation = 'screen';
  context.globalAlpha = 0.028;
  context.fillRect(0, 0, width, height);
  context.restore();
}

/** @param {number} size @returns {HTMLCanvasElement} */
function drawGrainTile(size) {
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const context = tile.getContext('2d');
  if (!context) return tile;
  const image = context.createImageData(size, size);
  for (let at = 0; at < image.data.length; at += 4) {
    // Three draws add up to something close to a bell curve.
    const value = 128 + (Math.random() + Math.random() + Math.random() - 1.5) * 120;
    image.data[at] = value;
    image.data[at + 1] = value;
    image.data[at + 2] = value;
    image.data[at + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  return tile;
}

/**
 * The clock as 24 wedges, whose area carries the plays.
 *
 * @param {CanvasRenderingContext2D} context In design units.
 * @param {Slide} slide
 * @param {number} cx
 * @param {number} cy
 * @param {Palette} palette
 */
function drawDial(context, slide, cx, cy, palette) {
  const inner = 92;
  const outer = 226;
  const gap = 0.022;

  context.strokeStyle = 'rgb(255 255 255 / 0.18)';
  context.lineWidth = 1;
  context.beginPath();
  context.arc(cx, cy, outer, 0, Math.PI * 2);
  context.stroke();

  slide.bars.forEach((bar, hour) => {
    const reach = Math.sqrt(
      inner ** 2 + Math.max(bar.percent / 100, 0.004) * (outer ** 2 - inner ** 2),
    );
    const middle = hour * HOUR - Math.PI / 2;
    const from = middle - HOUR / 2 + gap;
    const to = middle + HOUR / 2 - gap;
    const wedge = new Path2D();
    wedge.arc(cx, cy, inner, from, to);
    wedge.arc(cx, cy, reach, to, from, true);
    wedge.closePath();
    if (!bar.peak) {
      context.fillStyle = '#2fa3b8';
      context.fill(wedge);
      return;
    }
    const texture = document.createElement('canvas');
    const bands = flow({ shape: 61, bands: 7, angle: 0.7, bend: 0.4 });
    paintField(texture, 300, 300, (x, y) => 0.46 + 0.44 * bands(x, y), palette, 300);
    context.save();
    context.clip(wedge);
    const x = cx + Math.cos(middle) * ((inner + reach) / 2);
    const y = cy + Math.sin(middle) * ((inner + reach) / 2);
    context.drawImage(texture, x - 75, y - 34, 150, 150);
    context.restore();
  });
}
