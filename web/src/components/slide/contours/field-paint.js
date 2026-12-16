import { ease } from './fields.js';
import { rampOf, rampOffset } from './palettes.js';

/** @import { Field } from './fields.js' */
/** @import { Palette } from './palettes.js' */

/** Contours are soft, so a field is worked out on a grid this much coarser than the canvas. */
const COARSE = 4;

/**
 * Fills a canvas with a field, coloured by a palette and finished with grain.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {number} width In pixels.
 * @param {number} height
 * @param {Field} field
 * @param {Palette} palette
 * @param {number} size Pixels in one field unit.
 * @param {number} [grain] Its strength. Paper shows it more than the dark does.
 * @returns {CanvasRenderingContext2D | null}
 */
export function paintField(canvas, width, height, field, palette, size, grain = 1) {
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
  addGrain(context, width, height, grain);
  return context;
}

/**
 * Clears the ground around the bands, so the page shows there instead of its colour under
 * grain.
 *
 * @param {CanvasRenderingContext2D} context As `paintField` left it.
 * @param {number} width In pixels.
 * @param {number} height
 * @param {Field} field
 * @param {number} size Pixels in one field unit.
 * @param {number} ground The height up to which the palette is all ground.
 */
export function clearGround(context, width, height, field, size, ground) {
  const coarse = document.createElement('canvas');
  coarse.width = Math.max(Math.round(width / COARSE), 1);
  coarse.height = Math.max(Math.round(height / COARSE), 1);
  const draft = coarse.getContext('2d');
  if (!draft) return;

  const image = draft.createImageData(coarse.width, coarse.height);
  const stepX = width / coarse.width / size;
  const stepY = height / coarse.height / size;
  for (let row = 0, at = 3; row < coarse.height; row += 1) {
    for (let column = 0; column < coarse.width; column += 1, at += 4) {
      const value = field((column + 0.5) * stepX, (row + 0.5) * stepY);
      image.data[at] = ease(ground * 0.5, ground, value) * 255;
    }
  }
  draft.putImageData(image, 0, 0);

  context.save();
  context.globalCompositeOperation = 'destination-in';
  context.imageSmoothingQuality = 'high';
  context.drawImage(coarse, 0, 0, width, height);
  context.restore();
}

/** @type {HTMLCanvasElement | undefined} */
let grainTile;

/**
 * Film grain, strongest on the bright bands and faint on the ground.
 *
 * @param {CanvasRenderingContext2D} context
 * @param {number} width
 * @param {number} height
 * @param {number} strength
 */
function addGrain(context, width, height, strength) {
  grainTile ??= drawGrainTile(512);
  const pattern = context.createPattern(grainTile, 'repeat');
  if (!pattern) return;
  context.save();
  context.fillStyle = pattern;
  context.globalCompositeOperation = 'overlay';
  context.globalAlpha = 0.42 * strength;
  context.fillRect(0, 0, width, height);
  context.globalCompositeOperation = 'screen';
  context.globalAlpha = 0.028 * strength;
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
