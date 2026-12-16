import { ringsOverPlays, ringsOverTime } from '../../models/listening-rings.js';
import { discLines, strokeLines } from '../slide/grooves/lines.js';
import { distanceTo, drawIn, roundOf } from './scene.js';

/** @import { ArtPainter } from './scene.js' */

/** The handle of the sidebar sits in the middle of its record, at this height. */
const HANDLE = 30;
const PERIOD = { inner: 26, least: 72, outer: 158 };

/** Space between a photo and its first ring, and between the last ring and text. */
const GAP = 10;
const WIDEST_RECORD = 372;

/** Rings closer together than this run into each other. */
const NARROWEST = 3.2;

/** The foot of the artist's record runs out over this much. */
const FADE = 90;

/**
 * The listening of the period as a record around the sidebar's handle.
 *
 * @type {ArtPainter}
 */
export function drawPeriod(canvas, scene) {
  const { width, timeline, text, colors } = scene;
  if (!timeline) return false;
  const { rings } = ringsOverTime(timeline);
  const middle = { x: width, y: HANDLE };
  const clear = Math.min(...text.map((box) => distanceTo(middle, box))) - GAP;
  const outer = Math.max(Math.min(PERIOD.outer, clear), PERIOD.least);
  const disc = { ...middle, inner: PERIOD.inner, outer, rings };
  drawIn(canvas, scene, (context) => {
    strokeLines(context, discLines({ ...disc, near: colors.near, far: colors.far }));
  });
  return true;
}

/**
 * The artist's plays as a record around their photo.
 *
 * @type {ArtPainter}
 */
export function drawArtist(canvas, scene) {
  const { width, height, photo, text, hours, colors } = scene;
  if (!photo) return false;
  const { x, y, radius } = roundOf(photo);
  const clear = Math.min(...text.map((box) => distanceTo({ x, y }, box))) - GAP;
  const outer = Math.min(WIDEST_RECORD, clear);
  const inner = radius + GAP;

  drawIn(canvas, scene, (context) => {
    if (outer <= inner || hours.length === 0) return;
    const most = Math.max(Math.floor((outer - inner) / NARROWEST), 1);
    const { rings } = ringsOverPlays(hours, most);
    strokeLines(
      context,
      discLines({ x, y, inner, outer, rings, near: colors.near, far: colors.far }),
    );
    if (y + outer <= height) return;
    const foot = context.createLinearGradient(0, height - FADE, 0, height);
    foot.addColorStop(0, 'rgb(0 0 0 / 0)');
    foot.addColorStop(1, '#000');
    context.globalCompositeOperation = 'destination-out';
    context.fillStyle = foot;
    context.fillRect(0, height - FADE, width, FADE);
  });
  return true;
}
