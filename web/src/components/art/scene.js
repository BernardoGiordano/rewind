/** @import { InterfaceColors } from '../../models/interface-colors.js' */
/** @import { StatType, TimelineDay } from '../../models/types.js' */
/** @import { CoverImage } from '../slide/cover-images.js' */
/** @import { Box } from '../slide/scene.js' */

/**
 * The places of the interface that carry artwork: the head of the sidebar, the row of the
 * current stat, and the top of the artist page.
 *
 * @typedef {'period' | 'current' | 'artist'} ArtPlace
 */

/**
 * What a painter draws for. Boxes are in CSS pixels, from the top left of the artwork.
 *
 * @typedef {object} ArtScene
 * @property {number} width
 * @property {number} height
 * @property {number} detail Canvas pixels per CSS pixel.
 * @property {StatType} stat The slide whose colours the page wears.
 * @property {InterfaceColors} colors
 * @property {boolean} light Whether the theme is light.
 * @property {Box | null} photo
 * @property {CoverImage} portrait The image in the photo.
 * @property {readonly Box[]} text What the artwork stays out of.
 * @property {readonly TimelineDay[] | null} timeline Null until it loads.
 * @property {readonly number[]} hours The hour of each play of the artist, oldest first.
 * @property {string | null | undefined} coverId The slide's first cover, null without one, or undefined until it is known.
 * @property {(id: string, size: number) => CoverImage} cover
 */

/**
 * Sizes the canvas and draws on it. Returns false while something it needs is missing,
 * and the artwork before it stays.
 *
 * @typedef {(canvas: HTMLCanvasElement, scene: ArtScene) => boolean} ArtPainter
 */

/**
 * @param {HTMLCanvasElement} canvas
 * @param {ArtScene} scene
 * @param {(context: CanvasRenderingContext2D) => void} draw In CSS pixels.
 */
export function drawIn(canvas, { width, height, detail }, draw) {
  canvas.width = Math.max(Math.round(width * detail), 1);
  canvas.height = Math.max(Math.round(height * detail), 1);
  const context = canvas.getContext('2d');
  if (!context) return;
  context.scale(detail, detail);
  draw(context);
}

/** The centre and radius of a round photo. @param {Box} box */
export function roundOf({ x, y, width, height }) {
  return { x: x + width / 2, y: y + height / 2, radius: Math.min(width, height) / 2 };
}

/**
 * How far a point is from the nearest edge of a box.
 *
 * @param {{ x: number, y: number }} point
 * @param {Box} box
 */
export function distanceTo(point, box) {
  const across = Math.max(box.x - point.x, 0, point.x - box.x - box.width);
  const down = Math.max(box.y - point.y, 0, point.y - box.y - box.height);
  return Math.hypot(across, down);
}
