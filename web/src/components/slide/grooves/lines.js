/** Points around a ring. */
const SAMPLES = 720;
const PER_HOUR = SAMPLES / 24;
const TURN = Math.PI * 2;

/** How much smaller than the canvas the glow is drawn. Scaling it back up blurs it. */
const GLOW_SCALE = 14;
const GLOW_STRENGTH = 0.34;

/**
 * A line of the artwork, in design units.
 *
 * @typedef {{ path: Path2D, color: string, width: number }} Line
 */

/**
 * A record: one ring per entry of `rings`, pushed outwards where the plays are. Midnight
 * is at the top and the hours run clockwise.
 *
 * @typedef {object} Disc
 * @property {number} x
 * @property {number} y
 * @property {number} inner Radius of the first ring.
 * @property {number} outer Radius no ring passes.
 * @property {number[][]} rings Plays per hour.
 * @property {number} [widest] The most space between two rings.
 * @property {number} [swing] Height of a busy hour, in ring spacings.
 * @property {string} near Colour of the first ring.
 * @property {string} far Colour of the last ring.
 */

/**
 * @param {Disc} disc
 * @returns {Line[]}
 */
export function discLines({ x, y, inner, outer, rings, widest = 30, swing = 4, near, far }) {
  const last = rings.length - 1;
  const step = Math.min(widest, Math.max(outer - inner, 0) / Math.max(last + swing, 1));
  const height = Math.min(step * swing, 26);
  const width = clamp(0.45 + step * 0.2, 0.9, 1.7);

  const curves = rings.map((hours) => dayCurve(hours, 0.75));
  const peaks = curves.map((curve) => Math.max(...curve)).filter((peak) => peak > 0);
  const usual = peaks.reduce((sum, peak) => sum + peak, 0) / Math.max(peaks.length, 1) || 1;

  return curves.map((curve, i) => ({
    // Flattens towards `height`, so one huge hour stays out of the rings around it.
    path: ringPath(x, y, (at) => {
      return inner + i * step + height * Math.tanh((0.75 * (curve[at] ?? 0)) / usual);
    }),
    color: blend(near, far, last > 0 ? i / last : 0),
    width,
  }));
}

/**
 * One day as a ring that swells with the plays of each hour, in nested lines.
 *
 * @param {{ x: number, y: number, inner: number, outer: number, hours: number[], near: string, far: string }} swell
 * @returns {Line[]}
 */
export function swellLines({ x, y, inner, outer, hours, near, far }) {
  const count = 19;
  const step = 1.1;
  const curve = dayCurve(hours, 0.62);
  const peak = Math.max(...curve) || 1;
  const height = outer - inner - count * step;
  return Array.from({ length: count }, (_, i) => {
    const part = i / (count - 1);
    return {
      path: ringPath(x, y, (at) => inner + i * step + (height * part * (curve[at] ?? 0)) / peak),
      color: blend(near, far, part),
      width: 1.35,
    };
  });
}

/**
 * A curve over evenly spaced values, with nested lines down to its baseline. The shape
 * closes under the curve, so a ridge can cover the one behind it.
 *
 * @param {{ width: number, height: number, values: readonly number[], spread: number, most: number, near: string, far: string }} ridge
 *   `most` is the value that reaches the full height.
 * @returns {{ shape: Path2D, lines: Line[] }}
 */
export function ridgeLines({ width, height, values, spread, most, near, far }) {
  const count = 9;
  const points = 320;
  const base = height - 2;
  const curve = Array.from(
    { length: points + 1 },
    (_, at) => (bumps(values, (at / points) * values.length, spread) / most) * (height - 4),
  );

  /** @param {number} part */
  const pathAt = (part) => {
    const path = new Path2D();
    curve.forEach((rise, at) => path.lineTo((at / points) * width, base - rise * part));
    return path;
  };
  const shape = pathAt(1);
  shape.lineTo(width, height);
  shape.lineTo(0, height);
  shape.closePath();

  const lines = Array.from({ length: count }, (_, i) => {
    const part = i / (count - 1);
    return { path: pathAt(part), color: blend(far, near, part), width: part === 1 ? 2 : 1.1 };
  });
  return { shape, lines };
}

/**
 * The highest point of a curve drawn by `ridgeLines`.
 *
 * @param {readonly number[]} values
 * @param {number} spread
 */
export function ridgeHeight(values, spread) {
  return Math.max(...values.map((_, i) => bumps(values, i + 0.5, spread)), 0);
}

/**
 * A bar made of parallel grooves, pointed at its end like a stack of rings seen flat.
 *
 * @param {{ width: number, height: number, near: string, far: string }} bar
 * @returns {Line[]}
 */
export function barLines({ width, height, near, far }) {
  const spacing = 3.1;
  const count = Math.max(Math.round(height / spacing), 1);
  const middle = (count - 1) / 2;
  return Array.from({ length: count }, (_, i) => {
    const off = Math.abs(i - middle) / Math.max(middle, 1);
    const y = height / 2 + (i - middle) * spacing;
    const path = new Path2D();
    path.moveTo(0, y);
    path.lineTo(Math.max(width - 3 * off * off * middle, 2), y);
    return { path, color: blend(near, far, off), width: 1.6 };
  });
}

/** @param {CanvasRenderingContext2D} context @param {readonly Line[]} lines */
export function strokeLines(context, lines) {
  context.lineJoin = 'round';
  for (const { path, color, width } of lines) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.stroke(path);
  }
}

/**
 * Sizes a canvas and draws on it in design units, over a soft glow of the same drawing.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {number} width In design units.
 * @param {number} height
 * @param {number} detail Canvas pixels per design unit.
 * @param {(context: CanvasRenderingContext2D) => void} draw
 */
export function drawGlowing(canvas, width, height, detail, draw) {
  canvas.width = Math.max(Math.round(width * detail), 1);
  canvas.height = Math.max(Math.round(height * detail), 1);
  const context = canvas.getContext('2d');

  const glow = document.createElement('canvas');
  glow.width = Math.max(Math.ceil(canvas.width / GLOW_SCALE), 1);
  glow.height = Math.max(Math.ceil(canvas.height / GLOW_SCALE), 1);
  const soft = glow.getContext('2d');
  if (!context || !soft) return;

  soft.scale(detail / GLOW_SCALE, detail / GLOW_SCALE);
  draw(soft);
  context.imageSmoothingQuality = 'high';
  context.globalAlpha = GLOW_STRENGTH;
  context.drawImage(glow, 0, 0, glow.width * GLOW_SCALE, glow.height * GLOW_SCALE);
  context.globalAlpha = 1;

  context.scale(detail, detail);
  draw(context);
}

/**
 * Plays per hour as a smooth curve around the clock.
 *
 * @param {readonly number[]} hours
 * @param {number} spread Width of one play, in hours.
 * @returns {Float32Array}
 */
function dayCurve(hours, spread) {
  const curve = new Float32Array(SAMPLES);
  const reach = Math.ceil(spread * 4 * PER_HOUR);
  hours.forEach((plays, hour) => {
    if (plays === 0) return;
    const middle = (hour + 0.5) * PER_HOUR;
    for (let at = middle - reach; at <= middle + reach; at += 1) {
      const i = (at + SAMPLES) % SAMPLES;
      curve[i] = (curve[i] ?? 0) + plays * bell((at - middle) / (spread * PER_HOUR));
    }
  });
  return curve;
}

/**
 * @param {readonly number[]} values
 * @param {number} at
 * @param {number} spread
 */
function bumps(values, at, spread) {
  let sum = 0;
  const from = Math.max(Math.floor(at - 4 * spread - 1), 0);
  const to = Math.min(Math.ceil(at + 4 * spread), values.length - 1);
  for (let i = from; i <= to; i += 1) sum += (values[i] ?? 0) * bell((at - i - 0.5) / spread);
  return sum;
}

/** @param {number} far */
function bell(far) {
  return Math.exp(-0.5 * far * far);
}

/**
 * @param {number} x
 * @param {number} y
 * @param {(sample: number) => number} radius
 */
function ringPath(x, y, radius) {
  const path = new Path2D();
  for (let at = 0; at < SAMPLES; at += 1) {
    const r = radius(at);
    const angle = (at / SAMPLES) * TURN;
    path.lineTo(x + r * Math.sin(angle), y - r * Math.cos(angle));
  }
  path.closePath();
  return path;
}

/** @type {CanvasRenderingContext2D | null | undefined} */
let probe;

/** @param {string} color A CSS colour. @returns {number[]} Red, green and blue. */
function channels(color) {
  probe ??= document.createElement('canvas').getContext('2d');
  if (!probe) return [0, 0, 0];
  probe.fillStyle = color;
  const hex = String(probe.fillStyle);
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
}

/** @param {string} a @param {string} b @param {number} part @returns {string} */
export function blend(a, b, part) {
  const to = channels(b);
  const mixed = channels(a).map((from, i) => Math.round(from + ((to[i] ?? 0) - from) * part));
  return `rgb(${mixed.join(' ')})`;
}

/** @param {number} value @param {number} least @param {number} most */
export function clamp(value, least, most) {
  return Math.min(Math.max(value, least), most);
}
