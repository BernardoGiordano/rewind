import { cutSizes, sizeBeside, wellCuts } from '../slide/cutpaper/cuts.js';
import { drawPapercut } from '../slide/cutpaper/paper.js';
import { roundOf } from './scene.js';

/** @import { Wave, Well } from '../slide/cutpaper/cuts.js' */
/** @import { ArtPainter } from './scene.js' */

/** @type {readonly Wave[]} */
const PERIOD_WAVES = [
  [0.021, 0.013, 1.1],
  [-0.017, 0.027, 2.3],
  [0.034, -0.022, 0.7],
  [0.009, 0.041, 4.2],
];

/** @type {readonly Wave[]} */
const ARTIST_WAVES = [
  [0.013, 0.008, 1.9],
  [-0.0105, 0.0167, 3.1],
  [0.0211, -0.0136, 1.5],
  [0.0056, 0.0254, 5],
];

/** The top cut, in percent of the deepest. */
const WIDEST = 172;

/** Space the cuts keep from text, in percent of the deepest cut. */
const MARGIN = 4;

/** A photo reaches this far past its cut, whose edge is never quite the plain shape. */
const PHOTO_EDGE = 12;

/**
 * Evenly picked sheets, the first and the last among them.
 *
 * @param {readonly string[]} sheets
 * @param {number} count
 */
export function pickSheets(sheets, count) {
  const last = sheets.length - 1;
  return Array.from({ length: count }, (_, i) => {
    return sheets[Math.round((i * last) / Math.max(count - 1, 1))] ?? '#000000';
  });
}

/**
 * The cut the period lies in.
 *
 * @type {ArtPainter}
 */
export function drawPeriod(canvas, { width, height, detail, colors }) {
  /** @type {Well} */
  const well = {
    x: width / 2,
    y: 86,
    halfWidth: 92,
    halfHeight: 50,
    power: 2.3,
    swing: 22,
    waves: PERIOD_WAVES,
  };
  const sheets = pickSheets(colors.sheets, 5);
  const cuts = wellCuts(well, cutSizes(sheets.length, 170));
  drawPapercut(canvas, width, height, detail, {
    ground: colors.surfaceSunken,
    covers: false,
    stacks: [cuts.map((cut, i) => ({ cut, color: sheets[i] ?? '' }))],
    shadow: { drop: 3, blur: 4, strength: 0.34 },
  });
  return true;
}

/**
 * The artist's photo at the bottom of a cut. The deepest one is open, so the photo under
 * the canvas shows through it.
 *
 * @type {ArtPainter}
 */
export function drawArtist(canvas, { width, height, detail, colors, photo, text }) {
  if (!photo) return false;
  const { x, y } = roundOf(photo);
  /** @type {Well} */
  const well = {
    x,
    y,
    halfWidth: photo.width / 2 - PHOTO_EDGE,
    halfHeight: photo.height / 2 - PHOTO_EDGE,
    power: 2.3,
    swing: 22,
    waves: ARTIST_WAVES,
  };
  const foot = { x: 0, y: height, width, height: 1 };
  const room = Math.min(...[...text, foot].map((box) => sizeBeside(well, box)));
  const widest = Math.min(WIDEST, Math.max(room - MARGIN, 108));
  const sheets = pickSheets(colors.sheets, 7);
  const cuts = wellCuts(well, cutSizes(sheets.length, widest));
  drawPapercut(canvas, width, height, detail, {
    ground: colors.surface,
    covers: false,
    stacks: [cuts.map((cut, i) => ({ cut, color: sheets[i] ?? '' }))],
    shadow: { drop: 5, blur: 7, strength: 0.36 },
    open: true,
  });
  return true;
}
