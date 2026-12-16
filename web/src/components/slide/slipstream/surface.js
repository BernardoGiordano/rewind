/** @import { Cover } from './pixels.js' */

const GRAIN_SIZE = 192;
const GRAIN_STRENGTH = 0.022;

/** Bands and blocks of a drawing that stands in for a cover. */
const BANDS = 16;
const STAND_IN_SIZE = 96;
const MOST_STAND_INS = 300;

/** @type {HTMLCanvasElement | null} */
let grain = null;

/** @type {Map<string, HTMLCanvasElement>} */
const standIns = new Map();

/**
 * Sizes a canvas and draws on it in design units, then adds a fine grain to what was drawn.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {{ width: number, height: number }} size In design units.
 * @param {number} detail Canvas pixels per design unit.
 * @param {(context: CanvasRenderingContext2D) => void} draw
 */
export function drawGrainy(canvas, { width, height }, detail, draw) {
  canvas.width = Math.max(Math.round(width * detail), 1);
  canvas.height = Math.max(Math.round(height * detail), 1);
  const context = canvas.getContext('2d');
  if (!context) return;

  context.scale(canvas.width / width, canvas.height / height);
  draw(context);

  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalCompositeOperation = 'source-atop';
  const pattern = context.createPattern(grainTile(), 'repeat');
  if (!pattern) return;
  context.fillStyle = pattern;
  context.fillRect(0, 0, canvas.width, canvas.height);
}

/**
 * A cover made of the slide's own colours, for albums without one. The same album always
 * gets the same drawing. The ground mutes it, because trails and slivers enrich colours.
 *
 * @param {string} id
 * @param {readonly string[]} colors
 * @param {string} ground
 * @returns {Cover}
 */
export function standInFor(id, colors, ground) {
  const key = `${id}|${ground}|${colors.join()}`;
  const known = standIns.get(key);
  if (known) return known;

  const canvas = document.createElement('canvas');
  canvas.width = STAND_IN_SIZE;
  canvas.height = STAND_IN_SIZE;
  const context = canvas.getContext('2d');
  const random = randomFrom(id);
  const pick = () => colors[Math.floor(random() * colors.length)] ?? '#888888';
  if (context) {
    const base = context.createLinearGradient(0, 0, 0, STAND_IN_SIZE);
    base.addColorStop(0, pick());
    base.addColorStop(1, pick());
    context.fillStyle = ground;
    context.fillRect(0, 0, STAND_IN_SIZE, STAND_IN_SIZE);
    context.globalAlpha = 0.4;
    context.fillStyle = base;
    context.fillRect(0, 0, STAND_IN_SIZE, STAND_IN_SIZE);
    for (let i = 0; i < BANDS; i += 1) {
      context.globalAlpha = 0.15 + random() * 0.6;
      context.fillStyle = pick();
      const left = random() < 0.5 ? 0 : random() * STAND_IN_SIZE * 0.6;
      const height = (0.02 + random() ** 2 * 0.2) * STAND_IN_SIZE;
      context.fillRect(left, random() * STAND_IN_SIZE, STAND_IN_SIZE * (0.3 + random()), height);
    }
  }
  if (standIns.size >= MOST_STAND_INS) standIns.clear();
  standIns.set(key, canvas);
  return canvas;
}

/** A tile of light and dark specks. */
function grainTile() {
  if (grain) return grain;
  grain = document.createElement('canvas');
  grain.width = GRAIN_SIZE;
  grain.height = GRAIN_SIZE;
  const context = grain.getContext('2d');
  if (!context) return grain;

  const image = context.createImageData(GRAIN_SIZE, GRAIN_SIZE);
  const random = randomFrom('grain');
  for (let i = 0; i < image.data.length; i += 4) {
    const speck = (random() + random() + random() - 1.5) * 2 * GRAIN_STRENGTH;
    image.data.fill(speck > 0 ? 255 : 0, i, i + 3);
    image.data[i + 3] = Math.abs(speck) * 255;
  }
  context.putImageData(image, 0, 0);
  return grain;
}

/** Numbers from 0 to 1 that only depend on the text. @param {string} text */
function randomFrom(text) {
  let state = 2166136261;
  for (const letter of text) state = Math.imul(state ^ letter.charCodeAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
