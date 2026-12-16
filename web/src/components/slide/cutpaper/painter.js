import { paintOnce } from '../paint-once.js';
import { boxOf, boxOfNode } from '../scene.js';
import {
  cutSizes,
  roundCut,
  sizeBeside,
  squareCut,
  straightCuts,
  wedgeCuts,
  wellCuts,
} from './cuts.js';
import { streakLayers } from './layers.js';
import { drawPapercut } from './paper.js';

/** @import { StatType } from '../../../models/types.js' */
/** @import { Box, Scene } from '../scene.js' */
/** @import { Wave, Well } from './cuts.js' */
/** @import { Papercut, Shadow, Sheet } from './paper.js' */

/** What lies under the card's top sheet, with what it depends on. @typedef {Pick<Papercut, 'stacks' | 'shadow' | 'open'> & { key: unknown }} Artwork */

/** The least contrast between the range label and the sheet below it. */
const LEGIBLE = 4;

/** Space the cuts keep from text, in percent of the deepest cut. */
const MARGIN = 2;

/** The parts cuts stay out of. */
const TEXT =
  '.slide-title, .slide-note, .slide-hero, .slide-rows, .slide-facts, .slide-list, .slide-others';

/** @type {Artwork} */
const PLAIN = { key: null, stacks: [], shadow: { drop: 0, blur: 0, strength: 0 } };

const WELL_SHADOW = { drop: 8, blur: 10, strength: 0.36 };
const THIN_SHADOW = { drop: 5, blur: 6, strength: 0.29 };
const BAR_SHADOW = { drop: 4, blur: 5, strength: 0.43 };

/**
 * An uneven cut around one part of a card. The deepest cut fills that part.
 *
 * @typedef {object} Hollow
 * @property {string} part
 * @property {{ portrait: number, square: number, landscape: number }} widest The top cut, in percent of the deepest.
 * @property {number} power
 * @property {number} swing
 * @property {number} [wideSwing] On square and landscape cards.
 * @property {readonly Wave[]} waves
 * @property {boolean} [photo] Whether the deepest cut opens onto a photo.
 */

/** @type {Partial<Record<StatType, Hollow>>} */
const HOLLOWS = {
  summary: {
    part: '.slide-disc',
    widest: { portrait: 222, square: 192, landscape: 172 },
    power: 2,
    swing: 26,
    waves: [
      [0.0208, -0.00785, 6.13],
      [0.0211, 0.01174, 2.36],
      [0.00492, -0.01469, 5.47],
      [-0.02892, -0.00814, 3.0],
      [-0.02516, 0.01178, 6.18],
      [-0.02141, 0.02294, 5.83],
    ],
  },
  streak: {
    part: '.slide-disc',
    widest: { portrait: 234, square: 220, landscape: 190 },
    power: 2,
    swing: 30,
    wideSwing: 16,
    waves: [
      [-0.01003, -0.02648, 2.16],
      [0.02251, 0.00651, 0.92],
      [-0.00373, -0.01854, 2.87],
      [0.0273, -0.00425, 5.3],
      [-0.02902, -0.01041, 0.12],
      [0.01515, -0.01274, 1.46],
    ],
  },
  'top-songs': {
    part: '.slide-covers',
    widest: { portrait: 187, square: 172, landscape: 152 },
    power: 3.2,
    swing: 26,
    waves: [
      [-0.01473, 0.02812, 2.0],
      [0.00698, -0.02856, 2.46],
      [-0.01798, 0.00743, 0.67],
      [-0.01668, 0.00224, 1.61],
      [0.00634, 0.01456, 5.11],
      [-0.01514, 0.00798, 3.71],
    ],
  },
  'top-artists': {
    part: '.slide-covers',
    widest: { portrait: 196, square: 166, landscape: 158 },
    power: 2,
    swing: 30,
    waves: [
      [-0.02191, 0.00813, 5.7],
      [-0.00062, 0.02377, 2.26],
      [0.00086, -0.02284, 1.27],
      [-0.01676, -0.00167, 0.31],
      [0.01431, 0.01228, 0.1],
      [0.00391, -0.0278, 0.13],
    ],
    photo: true,
  },
  'top-albums': {
    part: '.slide-covers',
    widest: { portrait: 158, square: 143, landscape: 146 },
    power: 3.4,
    swing: 24,
    waves: [
      [0.02621, -0.00785, 0.79],
      [0.01341, -0.02569, 2.2],
      [-0.02399, -0.00168, 2.13],
      [-0.01926, -0.01842, 5.41],
      [-0.01077, 0.01754, 3.73],
      [0.03019, -0.00475, 0.37],
    ],
  },
  recap: {
    part: '.slide-photo',
    widest: { portrait: 164, square: 158, landscape: 146 },
    power: 2.3,
    swing: 24,
    waves: [
      [-0.0193, 0.0195, 4.21],
      [-0.00529, -0.01999, 6.26],
      [0.03095, -0.00047, 1.21],
      [-0.01006, -0.02328, 3.8],
      [-0.02253, -0.0111, 1.5],
      [-0.01323, 0.00297, 5.27],
    ],
    photo: true,
  },
};

/** The most a layer of a streak shows, in percent of the deepest cut. A few weeks make a small cut. */
const WIDEST_LAYER = 30;

/** A photo reaches this far past its cut, whose edge is never quite the plain shape. */
const PHOTO_EDGE = 4;

/** The moon of the late night slide, at the bottom of a cut through a dark sheet. */
const MOON = {
  places: {
    portrait: { x: 270, y: 116, radius: 74, widest: 262 },
    square: { x: 560, y: 92, radius: 46, widest: 262 },
    landscape: { x: 190, y: 470, radius: 82, widest: 230 },
  },
  shadow: { ...WELL_SHADOW, strength: 0.43 },
  /** @type {readonly Wave[]} */
  waves: [
    [-0.01757, -0.01558, 3.26],
    [0.02299, 0.00092, 6.08],
    [-0.00987, 0.00737, 1.53],
    [0.02821, -0.00996, 2.98],
    [0.01006, 0.00911, 6.17],
    [0.02003, 0.00858, 2.57],
  ],
};

/** The same cut made again and again: the first one, and how the next ones move and shrink. */
const REPEATS = /** @type {const} */ ({
  portrait: { x: 212, y: 112, radius: 196, right: 31, down: 3, less: 33 },
  square: { x: 474, y: 70, radius: 150, right: 24, down: 2, less: 25 },
  landscape: { x: 130, y: 470, radius: 250, right: 40, down: 5, less: 42 },
});

/** Wide cards show an empty window beside the months, where the list leaves room. */
const WINDOWS = /** @type {const} */ ({
  portrait: null,
  square: { x: 490, y: 84, radius: 92, right: 14, down: 0, less: 16 },
  landscape: { x: 150, y: 480, radius: 190, right: 28, down: 0, less: 32 },
});

/** The clock's dial: where its wedges start, and how far the busiest hour reaches. */
const DIAL = { inner: 88, outer: 232 };

/** Sheets in a bar, a wedge or a window, and how much further in each one starts. */
const STRAIGHT_SHEETS = 4;
const STEP = 4;
const COLUMN_STEP = /** @type {const} */ ({ portrait: 7, square: 6, landscape: 8 });
const WINDOW_STEP = 3.5;

/**
 * Draws the Cut Paper style: sheets of coloured paper with cuts inside each other, deeper
 * and darker towards the figure, cover or photo they surround.
 *
 * @param {Scene} scene
 */
export function paintCutPaper(scene) {
  const { card, slide, aspect, unit } = scene;
  // Edges are crisp, so the canvas follows the screen. Exports are twice its size.
  const detail = Math.min(Math.max(Math.ceil(unit * 4) / 2, 2), 3);
  const color = colorsOf(card);

  const art = card.querySelector('.slide-art');
  if (art instanceof HTMLCanvasElement) {
    const { key: drawing, stacks, shadow, open } = artworkOf(scene) ?? PLAIN;
    const width = card.clientWidth / unit;
    const height = card.clientHeight / unit;
    const label = boxOf(scene, '.slide-range');
    const slip = label && stacks.some((sheets) => hides(sheets, label, color.ink)) ? label : null;
    const key = JSON.stringify([
      'cutpaper',
      slide.type,
      aspect,
      detail,
      width,
      height,
      drawing,
      slip && Object.values(slip).map(round),
    ]);
    paintOnce(art, key, () => {
      drawPapercut(art, width, height, detail, {
        ground: color.ground,
        covers: true,
        stacks,
        shadow,
        open,
        slip: slip && slipUnder(slip, width),
      });
    });
  }

  const step = slide.type === 'day-of-week' ? COLUMN_STEP[aspect] : STEP;
  for (const canvas of card.querySelectorAll('.bar-art')) {
    const sheets = canvas.closest('.is-peak') ? color.peakSheets : color.sheets;
    paintWindow(scene, canvas, { ...color, sheets }, step, detail);
  }
  for (const canvas of card.querySelectorAll('.row-art')) {
    paintWindow(scene, canvas, color, WINDOW_STEP, detail);
  }
}

/**
 * Straight cuts that fill a small canvas: a bar, or the window around a cover.
 *
 * @param {Scene} scene
 * @param {Element} canvas
 * @param {{ ground: string, sheets: readonly string[] }} color
 * @param {number} step
 * @param {number} detail
 */
function paintWindow(scene, canvas, { ground, sheets }, step, detail) {
  const box = boxOfNode(scene, canvas);
  if (!(canvas instanceof HTMLCanvasElement) || !box) return;
  const { width, height } = box;
  const key = JSON.stringify(['cutpaper', detail, width, height, step, sheets]);
  paintOnce(canvas, key, () => {
    const cuts = straightCuts({ x: 0, y: 0, width, height }, step, STRAIGHT_SHEETS);
    const stacks = [sheetsOf(cuts, sheets)];
    drawPapercut(canvas, width, height, detail, {
      ground,
      covers: false,
      stacks,
      shadow: BAR_SHADOW,
    });
  });
}

/**
 * @param {Scene} scene
 * @returns {Artwork | null}
 */
function artworkOf(scene) {
  switch (scene.slide.type) {
    case 'listening-clock':
      return scene.aspect === 'portrait' ? dialOfWedges(scene) : null;
    case 'late-night':
      return moonlight(scene);
    case 'on-repeat':
      return repeatedCuts(scene, REPEATS[scene.aspect], roundCut);
    case 'song-of-month':
      return repeatedCuts(scene, WINDOWS[scene.aspect], squareCut);
    default:
      return hollow(scene);
  }
}

/**
 * Uneven cuts around a figure, a cover or a photo.
 *
 * @param {Scene} scene
 * @returns {Artwork | null}
 */
function hollow(scene) {
  const { slide, aspect, card } = scene;
  const plan = HOLLOWS[slide.type];
  const box = plan && boxOf(scene, plan.part);
  if (!plan || !box) return null;

  const { widest, power, waves, photo = false } = plan;
  const swing = (aspect !== 'portrait' && plan.wideSwing) || plan.swing;
  const edge = photo ? PHOTO_EDGE : 0;
  const well = {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
    halfWidth: box.width / 2 - edge,
    halfHeight: box.height / 2 - edge,
    power,
    swing,
    waves,
  };
  const top = Math.min(widest[aspect], roomAround(scene, well));

  if (slide.type === 'streak') {
    if (!slide.span) return null;
    const { count } = streakLayers(slide.span);
    return wellArtwork(
      well,
      cutSizes(count, Math.min(top, 100 + (count - 1) * WIDEST_LAYER), 1),
      spreadOver(colorsOf(card).sheets, count),
      THIN_SHADOW,
    );
  }

  const colors = colorsOf(card).sheets;
  // A photo takes the place of the deepest sheet.
  const count = colors.length + (photo ? 1 : 0);
  return { ...wellArtwork(well, cutSizes(count, top), colors, WELL_SHADOW), open: photo };
}

/**
 * @param {Scene} scene
 * @returns {Artwork}
 */
function moonlight(scene) {
  const { x, y, radius, widest } = MOON.places[scene.aspect];
  const well = {
    x,
    y,
    halfWidth: radius,
    halfHeight: radius,
    power: 2,
    swing: 22,
    waves: MOON.waves,
  };
  const colors = colorsOf(scene.card).sheets;
  const top = Math.min(widest, roomAround(scene, well));
  return wellArtwork(well, cutSizes(colors.length, top, 1), colors, MOON.shadow);
}

/**
 * The same cut, each one smaller and further to the right.
 *
 * @param {Scene} scene
 * @param {{ x: number, y: number, radius: number, right: number, down: number, less: number } | null} place
 * @param {(x: number, y: number, radius: number) => Path2D} shape
 * @returns {Artwork | null}
 */
function repeatedCuts({ card }, place, shape) {
  if (!place) return null;
  const { x, y, radius, right, down, less } = place;
  const colors = colorsOf(card).sheets;
  const cuts = colors.map((_, i) => shape(x + i * right, y + i * down, radius - i * less));
  return { key: null, stacks: [sheetsOf(cuts, colors)], shadow: WELL_SHADOW };
}

/**
 * The hours of the day as wedges around the clock's figure.
 *
 * @param {Scene} scene
 * @returns {Artwork | null}
 */
function dialOfWedges(scene) {
  const figure = boxOf(scene, '.slide-figure');
  if (!figure) return null;
  const x = figure.x + figure.width / 2;
  const y = figure.y + figure.height / 2;
  const { sheets, peakSheets } = colorsOf(scene.card);
  const stacks = scene.slide.bars.map((bar, hour) => {
    const wedge = { x, y, ...DIAL, hour, length: bar.percent / 100 };
    return sheetsOf(wedgeCuts(wedge, STEP, STRAIGHT_SHEETS), bar.peak ? peakSheets : sheets);
  });
  const key = [round(x), round(y), scene.slide.bars.map((bar) => round(bar.percent))];
  return { key, stacks, shadow: BAR_SHADOW };
}

/**
 * @param {Well} well
 * @param {number[]} sizes
 * @param {readonly string[]} colors
 * @param {Shadow} shadow
 * @returns {Artwork}
 */
function wellArtwork(well, sizes, colors, shadow) {
  const { x, y, halfWidth, halfHeight } = well;
  return {
    key: [x, y, halfWidth, halfHeight, ...sizes].map(round),
    stacks: [sheetsOf(wellCuts(well, sizes), colors)],
    shadow,
  };
}

/**
 * @param {readonly Path2D[]} cuts From the top down.
 * @param {readonly string[]} colors
 * @returns {Sheet[]}
 */
function sheetsOf(cuts, colors) {
  return cuts.map((cut, i) => ({ cut, color: colors[i] ?? '' }));
}

/**
 * Whether a text gets lost on the sheets it runs over.
 *
 * @param {readonly Sheet[]} sheets
 * @param {Box} box
 * @param {string} ink
 */
function hides(sheets, { x, y, width, height }, ink) {
  const probe = document.createElement('canvas').getContext('2d');
  if (!probe) return false;
  return sheets.some(({ cut, color }) => {
    if (contrast(color, ink) >= LEGIBLE) return false;
    for (let part = 0; part <= 1; part += 1 / 16) {
      const at = x + width * part;
      if (probe.isPointInPath(cut, at, y) || probe.isPointInPath(cut, at, y + height)) return true;
    }
    return false;
  });
}

/**
 * A strip of paper for the range label, from the edge of the card.
 *
 * @param {Box} label
 * @param {number} width The card's.
 */
function slipUnder(label, width) {
  const path = new Path2D();
  const x = label.x - 12;
  path.roundRect(x, label.y - 9, width - x + 10, label.height + 18, 3);
  return path;
}

/**
 * As many colours as there are sheets, evenly picked. The last one is always the deepest.
 *
 * @param {readonly string[]} colors
 * @param {number} count
 */
function spreadOver(colors, count) {
  const last = colors.length - 1;
  return Array.from({ length: count }, (_, i) => {
    return colors[Math.round(last - ((count - 1 - i) * last) / Math.max(count - 1, 1))] ?? '';
  });
}

/**
 * The widest cut that keeps clear of the card's text.
 *
 * @param {Scene} scene
 * @param {Well} well
 */
function roomAround(scene, well) {
  let room = Infinity;
  for (const node of scene.card.querySelectorAll(TEXT)) {
    const box = boxOfNode(scene, node);
    if (box) room = Math.min(room, sizeBeside(well, box) - MARGIN);
  }
  return Math.max(room, 100);
}

/**
 * The paper of a slide, from its style sheet. Sheets run from the top down.
 *
 * @param {HTMLElement} card
 */
function colorsOf(card) {
  const style = getComputedStyle(card);
  /** @param {string} name */
  const list = (name) => style.getPropertyValue(name).trim().split(/\s+/);
  return {
    ground: style.getPropertyValue('--ground').trim(),
    ink: style.getPropertyValue('--ink').trim(),
    sheets: list('--sheets'),
    peakSheets: list('--peak-sheets'),
  };
}

/** The WCAG contrast of two colours, written as `#rrggbb`. @param {string} a @param {string} b */
function contrast(a, b) {
  const [light = 0, dark = 0] = [lightness(a), lightness(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** @param {string} color */
function lightness(color) {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
    const part = parseInt(color.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** @param {number} value */
function round(value) {
  return Math.round(value * 10) / 10;
}
