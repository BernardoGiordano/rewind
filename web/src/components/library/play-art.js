import { pickSheets } from '../art/cutpaper.js';
import { cutSizes, wellCuts } from '../slide/cutpaper/cuts.js';
import { drawPapercut } from '../slide/cutpaper/paper.js';
import { discLines, strokeLines } from '../slide/grooves/lines.js';
import { paintOnce } from '../slide/paint-once.js';
import { ringCount, sheetCount } from './play-marks.js';

/** @import { InterfaceColors } from '../../models/interface-colors.js' */
/** @import { CardStyle } from '../../services/card-style.js' */
/** @import { Wave } from '../slide/cutpaper/cuts.js' */
/** @import { TileKind } from './play-marks.js' */

/**
 * A tile and what it shows, in CSS pixels.
 *
 * @typedef {object} Tile
 * @property {number} width
 * @property {number} height
 * @property {number} plays
 * @property {TileKind} kind
 * @property {number} place Its position on the page, so two cuts beside each other differ.
 * @property {InterfaceColors} colors
 */

/** @type {Partial<Record<CardStyle, (canvas: HTMLCanvasElement, tile: Tile, detail: number) => void>>} */
const PAINTERS = { grooves: drawRecord, cutpaper: drawCut };

/** Whether covers show their plays in a style. Elsewhere the cover stands alone. @param {CardStyle} style */
export function marksPlays(style) {
  return style in PAINTERS;
}

/**
 * Draws the plays of an album or artist behind its cover: the rings of a record, or
 * sheets of paper cut open.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {CardStyle} style
 * @param {Omit<Tile, 'width' | 'height'>} tile
 */
export function paintPlays(canvas, style, tile) {
  const paint = PAINTERS[style];
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!paint || width === 0) return;
  const detail = Math.min(Math.max(devicePixelRatio, 1), 2);
  const key = JSON.stringify([style, width, height, detail, tile]);
  paintOnce(canvas, key, () => paint(canvas, { ...tile, width, height }, detail));
}

const FLAT = new Array(24).fill(0);

/**
 * An album's record slips out of its sleeve, and an artist's runs around their photo.
 * The sheet places the cover to match.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {Tile} tile
 * @param {number} detail
 */
function drawRecord(canvas, { width, height, plays, kind, colors }, detail) {
  canvas.width = Math.round(width * detail);
  canvas.height = Math.round(height * detail);
  const context = canvas.getContext('2d');
  if (!context) return;
  context.scale(detail, detail);

  const rings = new Array(ringCount(plays, kind)).fill(FLAT);
  const album = kind === 'albums';
  const outer = album ? height * 0.44 : width / 2 - 1;
  const disc = {
    x: album ? width - outer : width / 2,
    y: height / 2,
    inner: album ? outer / 2 : width * 0.35 + 4,
    outer: outer - 1,
  };
  if (album) {
    context.fillStyle = colors.fillStrong;
    context.beginPath();
    context.arc(disc.x, disc.y, outer, 0, Math.PI * 2);
    context.fill();
  }
  const { accent } = colors;
  strokeLines(
    context,
    discLines({ ...disc, rings, widest: 2.4, swing: 0, near: accent, far: accent }),
  );
}

/** @type {readonly Wave[]} */
const WAVES = [
  [0.034, 0.021, 1.1],
  [-0.027, 0.043, 2.3],
  [0.054, -0.035, 0.7],
  [0.014, 0.066, 4.2],
];

/** The cover is this much smaller than its tile, as the sheet sets it. */
const COVER = 0.706;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {Tile} tile
 * @param {number} detail
 */
function drawCut(canvas, { width, height, plays, kind, place, colors }, detail) {
  const half = (width * COVER) / 2;
  const sheets = pickSheets(colors.sheets, sheetCount(plays, kind));
  const well = {
    x: width / 2,
    y: height / 2,
    halfWidth: half,
    halfHeight: half,
    power: kind === 'albums' ? 6 : 2,
    swing: 12,
    waves: WAVES.map(([across, down, start]) => /** @type {Wave} */ ([across, down, start + place * 1.7])),
  };
  // The widest cut stays inside the tile.
  const cuts = wellCuts(well, cutSizes(sheets.length, 103 + sheets.length * 5.5));
  drawPapercut(canvas, width, height, detail, {
    ground: colors.surface,
    covers: false,
    stacks: [cuts.map((cut, i) => ({ cut, color: sheets[i] ?? '' }))],
    shadow: { drop: 2.5, blur: 3, strength: 0.34 },
  });
}
