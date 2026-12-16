/** What each canvas shows, so a repeated layout skips the drawing. @type {WeakMap<HTMLCanvasElement, string>} */
const painted = new WeakMap();

/**
 * @param {HTMLCanvasElement} canvas
 * @param {string} key Everything the picture depends on, the card style included.
 * @param {() => void} paint
 */
export function paintOnce(canvas, key, paint) {
  if (painted.get(canvas) === key) return;
  paint();
  painted.set(canvas, key);
}
