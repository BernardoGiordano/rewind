import { paintOnce } from '../paint-once.js';
import { around, boxOf } from '../scene.js';
import { CORNER, PORTRAIT } from './artwork.js';
import { paintField } from './field-paint.js';
import { flow } from './fields.js';
import { STAT_PALETTES } from './palettes.js';

/** @import { Slide } from '../../../models/types.js' */
/** @import { Scene } from '../scene.js' */
/** @import { Palette } from './palettes.js' */

/** Design units in one field unit. Landscape cards spread the same shapes wider. */
const FIELD_SIZE = /** @type {const} */ ({ portrait: 540, square: 540, landscape: 620 });

/** Canvas pixels per design unit. Exports draw a card at twice its size on screen. */
const DETAIL = /** @type {const} */ ({ portrait: 2, square: 1.5, landscape: 1.5 });

/** Half the width inside the longest streak's ring, in design units. */
const STREAK_RADIUS = /** @type {const} */ ({ portrait: 216, square: 160, landscape: 240 });

const HOUR = Math.PI / 12;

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
      'contours',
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
    paintOnce(bar, `contours|${slide.type}|${w}|${h}`, () => {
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
