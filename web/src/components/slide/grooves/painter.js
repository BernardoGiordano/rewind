import { playsByMonthDay, playsByWeekday } from '../../../models/listening-rings.js';
import { paintOnce } from '../paint-once.js';
import { boxOf, boxOfNode } from '../scene.js';
import {
  barLines,
  clamp,
  discLines,
  drawGlowing,
  ridgeHeight,
  ridgeLines,
  strokeLines,
  swellLines,
} from './lines.js';
import { NIGHT_ENDS, playsPerSmallRing, ringsOf } from './rings.js';

/** @import { Box, Scene } from '../scene.js' */

/** A drawing for the card's main canvas, with what it depends on. @typedef {{ key: unknown, draw: (context: CanvasRenderingContext2D) => void }} Artwork */

/** Space the rings keep from text. */
const MARGIN = 8;

/** The parts rings stay out of. */
const TEXT =
  '.slide-title, .slide-hero, .slide-rows, .slide-facts, .slide-list, .slide-others, .slide-peak';

/** Where the overlapping records of a repeated song sit: the first and last centre, and their radius. */
const CHAIN = /** @type {const} */ ({
  portrait: { from: 86, to: 454, y: 112, radius: 108, rings: 15 },
  square: { from: 412, to: 676, y: 86, radius: 84, rings: 14 },
  landscape: { from: -10, to: 260, y: 470, radius: 143, rings: 16 },
});

/** A song played more often than this in a day still draws this many, so they stay apart. */
const MOST_RECORDS = 6;

/** Where the night record rises: its centre on the horizon, and its radius. */
const MOON = /** @type {const} */ ({
  portrait: { x: 270, y: 236, label: 54, radius: 275 },
  square: { x: 530, y: 188, label: 40, radius: 196 },
  landscape: { x: 212, y: 620, label: 48, radius: 220 },
});

/** Where a wide card shows the record of the year's most played month. */
const TOP_MONTH = /** @type {const} */ ({
  portrait: null,
  square: { x: 588, y: 72, radius: 102 },
  landscape: { x: 196, y: 476, radius: 152 },
});

/** Width of one value in a ridge: an hour's plays, or a day's. */
const HOUR_SPREAD = 0.62;
const DAY_SPREAD = 0.55;

const FLAT = new Array(24).fill(0);

/**
 * Draws the Grooves style: listening as the grooves of a record, as ridges over the
 * hours or days, and as bars of parallel lines.
 *
 * @param {Scene} scene
 */
export function paintGrooves(scene) {
  const { card, slide, aspect, unit } = scene;
  // Lines are thin, so the canvas follows the screen. Exports are twice its size.
  const detail = clamp(Math.ceil(unit * 4) / 2, 2, 3);

  const art = card.querySelector('.slide-art');
  if (art instanceof HTMLCanvasElement) {
    const artwork = artworkOf(scene);
    const width = card.clientWidth / unit;
    const height = card.clientHeight / unit;
    const key = JSON.stringify([
      'grooves',
      slide.type,
      aspect,
      detail,
      width,
      height,
      artwork?.key,
    ]);
    paintOnce(art, key, () => {
      drawGlowing(art, width, height, detail, (context) => artwork?.draw(context));
    });
  }

  if (slide.type === 'top-genres' || slide.type === 'favorite-decades') paintBars(scene, detail);
  if (slide.type === 'day-of-week' || slide.type === 'monthly-trends') paintRidges(scene, detail);
  if (slide.type === 'song-of-month') paintSmallRecords(scene, detail);
}

/**
 * @param {Scene} scene
 * @returns {Artwork | null}
 */
function artworkOf(scene) {
  switch (scene.slide.type) {
    case 'summary':
    case 'streak':
      return recordAround(scene, '.slide-disc');
    case 'top-songs':
    case 'top-artists':
      return recordAround(scene, '.slide-cover');
    case 'recap':
      return recordAround(scene, '.slide-photo');
    case 'top-albums':
      return recordInSleeve(scene);
    case 'listening-clock':
      return swellingClock(scene);
    case 'late-night':
      return nightRecord(scene);
    case 'on-repeat':
      return recordChain(scene);
    case 'song-of-month':
      return topMonthRecord(scene);
    default:
      return null;
  }
}

/**
 * A record whose label is a round part of the card: a figure, a cover or a photo.
 *
 * @param {Scene} scene
 * @param {string} label
 * @returns {Artwork | null}
 */
function recordAround(scene, label) {
  const record = ringsOf(scene.slide, scene.timeline);
  const box = boxOf(scene, label);
  if (!record || !box) return null;

  const { x, y } = middleOf(box);
  const radius = box.width / 2;
  const disc = {
    x,
    y,
    inner: radius + clamp(radius * 0.13, 10, 18),
    outer: roomAround(scene, x, y),
    rings: record.rings,
    // A single play makes a low bump, so the rings of a song stay easy to count.
    swing: record.unit === 'plays' && record.size === 1 ? 2.3 : 4,
    ...ringColors(scene),
  };
  return { key: rounded(disc), draw: (context) => strokeLines(context, discLines(disc)) };
}

/**
 * The #1 album's cover as a sleeve, with the record half out of it.
 *
 * @param {Scene} scene
 * @returns {Artwork | null}
 */
function recordInSleeve(scene) {
  const record = ringsOf(scene.slide, scene.timeline);
  const sleeve = boxOf(scene, '.slide-cover');
  if (!record || !sleeve) return null;

  const x = sleeve.x + sleeve.width - 2;
  const y = sleeve.y + sleeve.height / 2;
  const disc = {
    x,
    y,
    inner: sleeve.width * 0.21,
    outer: Math.min(sleeve.width * 0.525, roomAround(scene, x, y)),
    rings: record.rings,
    ...ringColors(scene),
  };
  const accent = colorsOf(scene)('accent');
  return {
    key: rounded(disc),
    draw: (context) => {
      strokeLines(context, discLines(disc));
      fillCircle(context, x, y, sleeve.width * 0.158, accent);
    },
  };
}

/**
 * The clock as one ring around its figure, swollen by the plays of each hour.
 *
 * @param {Scene} scene
 * @returns {Artwork | null}
 */
function swellingClock(scene) {
  const dial = boxOf(scene, '.slide-dial');
  const figure = boxOf(scene, '.slide-figure');
  if (!dial || !figure) return null;

  const swell = {
    ...middleOf(figure),
    inner: figure.width / 2 + 16,
    outer: dial.height / 2 - 34,
    hours: scene.slide.bars.map((bar) => bar.percent),
    ...ringColors(scene),
  };
  return { key: rounded(swell), draw: (context) => strokeLines(context, swellLines(swell)) };
}

/**
 * A record half over the horizon, lit from midnight until the night ends.
 *
 * @param {Scene} scene
 * @returns {Artwork | null}
 */
function nightRecord(scene) {
  const record = ringsOf(scene.slide, scene.timeline);
  if (!record) return null;

  const { x, y, label, radius } = MOON[scene.aspect];
  const disc = {
    x,
    y,
    inner: label * 1.22,
    outer: radius,
    rings: record.rings,
    ...ringColors(scene),
  };
  const night = (NIGHT_ENDS / 24) * Math.PI * 2;
  const noon = -Math.PI / 2;

  return {
    key: rounded(disc),
    draw: (context) => {
      const lines = discLines(disc);
      context.save();
      context.beginPath();
      context.rect(x - radius, y - radius, radius * 2, radius);
      context.clip();

      context.globalAlpha *= 0.3;
      strokeLines(context, lines);
      context.globalAlpha /= 0.3;

      context.beginPath();
      context.moveTo(x, y);
      context.arc(x, y, radius, noon, noon + night);
      context.clip();
      strokeLines(context, lines);
      context.restore();

      context.beginPath();
      context.arc(x, y, label, Math.PI, 0);
      context.fillStyle = disc.near;
      context.fill();
    },
  };
}

/**
 * Overlapping records, one per play of the song repeated most in a day.
 *
 * @param {Scene} scene
 * @returns {Artwork | null}
 */
function recordChain(scene) {
  const { from, to, y, radius, rings } = CHAIN[scene.aspect];
  const most = scene.slide.rows[0]?.plays;
  if (!most) return null;
  const count = Math.min(most, MOST_RECORDS);
  const colors = ringColors(scene);
  return {
    key: count,
    draw: (context) => {
      for (let i = 0; i < count; i += 1) {
        strokeLines(
          context,
          discLines({
            x: from + ((to - from) * i) / (count - 1),
            y,
            inner: radius * 0.14,
            outer: radius,
            rings: new Array(rings).fill(FLAT),
            swing: 0,
            ...colors,
          }),
        );
      }
    },
  };
}

/**
 * One larger record beside the list, with the rings of its most played song.
 *
 * @param {Scene} scene
 * @returns {Artwork | null}
 */
function topMonthRecord(scene) {
  const place = TOP_MONTH[scene.aspect];
  const plays = Math.max(...scene.slide.rows.map((row) => row.plays), 0);
  if (!place || plays === 0) return null;

  const { x, y, radius } = place;
  const label = radius * 0.3;
  const disc = {
    x,
    y,
    inner: label * 1.3,
    outer: radius,
    rings: new Array(Math.ceil(plays / playsPerSmallRing(scene.slide))).fill(FLAT),
    swing: 0,
    ...ringColors(scene),
  };
  const accent = colorsOf(scene)('accent');
  return {
    key: plays,
    draw: (context) => {
      strokeLines(context, discLines(disc));
      fillCircle(context, x, y, label, accent);
    },
  };
}

/** @param {Scene} scene @param {number} detail */
function paintBars(scene, detail) {
  const color = colorsOf(scene);
  for (const canvas of scene.card.querySelectorAll('.bar-art')) {
    const box = boxOfNode(scene, canvas);
    if (!(canvas instanceof HTMLCanvasElement) || !box) continue;
    const { width, height } = box;
    const peak = canvas.closest('.is-peak') !== null;
    const near = color(peak ? 'peak-near' : 'near');
    const far = color(peak ? 'peak-far' : 'far');
    const key = JSON.stringify(['grooves', detail, width, height, near, far]);
    paintOnce(canvas, key, () => {
      drawGlowing(canvas, width, height, detail, (context) =>
        strokeLines(context, barLines({ width, height, near, far })),
      );
    });
  }
}

/**
 * Each bar as a ridge over the hours of its weekday or the days of its month.
 *
 * @param {Scene} scene
 * @param {number} detail
 */
function paintRidges(scene, detail) {
  const { card, slide, timeline } = scene;
  if (!timeline) return;
  const hourly = slide.type === 'day-of-week';
  const plays = hourly ? playsByWeekday(timeline) : playsByMonthDay(timeline);
  const spread = hourly ? HOUR_SPREAD : DAY_SPREAD;
  const rows = slide.bars.map((bar) => plays.get(bar.key) ?? []);
  const most = Math.max(...rows.map((values) => ridgeHeight(values, spread)), 1);
  const color = colorsOf(scene);
  const ground = color('ground');

  card.querySelectorAll('.bar').forEach((row, i) => {
    const canvas = row.querySelector('.bar-art');
    const box = boxOfNode(scene, canvas);
    const values = rows[i] ?? [];
    if (!(canvas instanceof HTMLCanvasElement) || !box || values.length === 0) return;
    const { width, height } = box;
    const peak = slide.bars[i]?.peak;
    const key = JSON.stringify(['grooves', slide.type, detail, width, height, peak, most, values]);
    paintOnce(canvas, key, () => {
      const { shape, lines } = ridgeLines({
        width,
        height,
        values,
        spread,
        most,
        near: color(peak ? 'peak-near' : 'near'),
        far: color(peak ? 'peak-far' : 'far'),
      });
      drawGlowing(canvas, width, height, detail, (context) => {
        context.fillStyle = ground;
        context.fill(shape);
        strokeLines(context, lines);
      });
    });
  });
}

/**
 * A small record around the cover of each row, with a ring per play.
 *
 * @param {Scene} scene
 * @param {number} detail
 */
function paintSmallRecords(scene, detail) {
  const { card, slide } = scene;
  const size = playsPerSmallRing(slide);
  const colors = ringColors(scene);
  card.querySelectorAll('.slide-rows > li').forEach((row, i) => {
    const canvas = row.querySelector('.row-art');
    const box = boxOfNode(scene, canvas);
    const cover = boxOfNode(scene, row.querySelector('.row-cover'));
    const plays = slide.rows[i]?.plays ?? 0;
    if (!(canvas instanceof HTMLCanvasElement) || !box || !cover || plays === 0) return;
    const { width, height } = box;
    const key = JSON.stringify(['grooves', detail, width, height, cover.width, plays, size]);
    paintOnce(canvas, key, () => {
      const lines = discLines({
        x: width / 2,
        y: height / 2,
        inner: cover.width / 2 + 3,
        outer: width / 2 - 1,
        rings: new Array(Math.max(Math.round(plays / size), 1)).fill(FLAT),
        widest: 1.8,
        swing: 0,
        ...colors,
      });
      drawGlowing(canvas, width, height, detail, (context) => strokeLines(context, lines));
    });
  });
}

/**
 * The largest circle around a point that keeps clear of the card's text.
 *
 * @param {Scene} scene
 * @param {number} x
 * @param {number} y
 */
function roomAround(scene, x, y) {
  let room = Infinity;
  for (const node of scene.card.querySelectorAll(TEXT)) {
    const box = boxOfNode(scene, node);
    if (!box) continue;
    const dx = Math.max(box.x - x, 0, x - box.x - box.width);
    const dy = Math.max(box.y - y, 0, y - box.y - box.height);
    room = Math.min(room, Math.hypot(dx, dy));
  }
  return Number.isFinite(room) ? room - MARGIN : 0;
}

/** @param {Box} box */
function middleOf({ x, y, width, height }) {
  return { x: x + width / 2, y: y + height / 2 };
}

/**
 * Reads the colours of the slide from the style sheet, by custom property name.
 *
 * @param {Scene} scene
 * @returns {(name: string) => string}
 */
function colorsOf({ card }) {
  const style = getComputedStyle(card);
  return (name) => style.getPropertyValue(`--${name}`).trim();
}

/** @param {Scene} scene */
function ringColors(scene) {
  const color = colorsOf(scene);
  return { near: color('near'), far: color('far') };
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {number} x
 * @param {number} y
 * @param {number} radius
 * @param {string} color
 */
function fillCircle(context, x, y, radius, color) {
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fillStyle = color;
  context.fill();
}

/**
 * Drops the fractions that layouts differ by, so an unmoved drawing keeps its key.
 *
 * @param {Record<string, unknown>} drawing
 */
function rounded(drawing) {
  return Object.entries(drawing).map(([, value]) =>
    typeof value === 'number' ? Math.round(value * 10) / 10 : value,
  );
}
