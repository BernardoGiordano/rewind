/** Canvas pixels in one tile of grain, and how many of them cover a design unit. */
const TILE = 512;
const GRAIN_PER_UNIT = 2;

/** How far grain lightens or darkens the paper, on a scale of 255. */
const FINE_GRAIN = 2.6;
const COARSE_GRAIN = 2.9;

/**
 * A sheet seen through a cut in the one above it.
 *
 * @typedef {{ cut: Path2D, color: string }} Sheet
 */

/**
 * The shadow a cut's edge throws on the sheet below, in design units. Light comes from above.
 *
 * @typedef {{ drop: number, blur: number, strength: number }} Shadow
 */

/**
 * @typedef {object} Papercut
 * @property {string} ground The colour of the top sheet.
 * @property {boolean} covers Whether the top sheet fills the canvas. Otherwise only its cuts show.
 * @property {readonly (readonly Sheet[])[]} stacks The sheets below, each stack from the top down.
 * @property {Shadow} shadow
 * @property {boolean} [open] Leaves the deepest cut clear, so the page shows through it.
 * @property {Path2D | null} [slip] A loose piece of the top sheet, lying over the cuts.
 */

/**
 * Sizes a canvas and draws sheets of paper on it in design units.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {number} width In design units.
 * @param {number} height
 * @param {number} detail Canvas pixels per design unit.
 * @param {Papercut} papercut
 */
export function drawPapercut(canvas, width, height, detail, papercut) {
  const { ground, covers, stacks, shadow, open = false, slip } = papercut;
  canvas.width = Math.max(Math.round(width * detail), 1);
  canvas.height = Math.max(Math.round(height * detail), 1);
  const context = canvas.getContext('2d');
  if (!context) return;
  context.scale(detail, detail);

  const whole = new Path2D();
  whole.rect(0, 0, width, height);
  if (covers) {
    context.fillStyle = ground;
    context.fill(whole);
  }

  /** @type {(() => void)[]} */
  const openings = [];
  for (const sheets of stacks) {
    sheets.forEach(({ cut, color }, i) => {
      const above = sheets[i - 1]?.color ?? ground;
      if (open && i === sheets.length - 1) {
        openings.push(() => drawSheet(context, cut, null, above, shadow));
      } else {
        drawSheet(context, cut, color, above, shadow);
      }
    });
  }
  if (covers) addGrain(context, whole);
  else for (const [top] of stacks) if (top) addGrain(context, top.cut);

  // Grain covers what it falls on, so clear cuts come last.
  for (const draw of openings) draw();

  if (slip) {
    context.save();
    context.shadowColor = 'rgb(0 0 0 / 0.35)';
    context.shadowBlur = 8 * detail;
    context.shadowOffsetY = 3 * detail;
    context.fillStyle = ground;
    context.fill(slip);
    context.restore();
    addGrain(context, slip);
  }
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {Path2D} cut
 * @param {string | null} color Null clears the canvas inside the cut.
 * @param {string} above The colour of the sheet with the cut. It fills the soft pixels of the edge.
 * @param {Shadow} shadow
 */
function drawSheet(context, cut, color, above, { drop, blur, strength }) {
  const { a: scale } = context.getTransform();
  const width = context.canvas.width / scale;
  const height = context.canvas.height / scale;

  context.save();
  context.clip(cut);
  if (color === null) {
    context.clearRect(0, 0, width, height);
  } else {
    context.fillStyle = color;
    context.fillRect(0, 0, width, height);
  }

  // The sheet around the cut lies outside the clip, so only its shadow shows.
  const margin = 4 * blur + drop;
  const sheet = new Path2D();
  sheet.rect(-margin, -margin, width + 2 * margin, height + 2 * margin);
  sheet.addPath(cut);
  context.shadowColor = `rgb(0 0 0 / ${strength})`;
  context.shadowBlur = 2 * blur * scale;
  context.shadowOffsetY = drop * scale;
  context.fillStyle = above;
  context.fill(sheet, 'evenodd');
  context.restore();
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {Path2D} area
 */
function addGrain(context, area) {
  const { light, dark } = grainTiles();
  const { a: scale } = context.getTransform();
  context.save();
  context.clip(area);
  context.scale(1 / GRAIN_PER_UNIT, 1 / GRAIN_PER_UNIT);

  /** @param {HTMLCanvasElement} tile @param {GlobalCompositeOperation} mode */
  const spread = (tile, mode) => {
    const pattern = context.createPattern(tile, 'repeat');
    if (!pattern) return;
    context.globalCompositeOperation = mode;
    context.fillStyle = pattern;
    context.fillRect(
      0,
      0,
      (context.canvas.width / scale) * GRAIN_PER_UNIT,
      (context.canvas.height / scale) * GRAIN_PER_UNIT,
    );
  };
  // One adds its tile to the colours below, the other takes its tile away from them.
  spread(light, 'lighter');
  spread(dark, 'difference');
  context.restore();
}

/** @type {{ light: HTMLCanvasElement, dark: HTMLCanvasElement } | undefined} */
let tiles;

/** How much lighter each pixel gets, and how much darker, as two tiles made once. */
function grainTiles() {
  if (tiles) return tiles;
  const half = TILE / 2;
  const coarse = Float32Array.from({ length: half * half }, noise);
  const grain = Float32Array.from({ length: TILE * TILE }, (_, i) => {
    const x = i % TILE;
    const y = (i - x) / TILE;
    const here = coarse[(y >> 1) * half + (x >> 1)] ?? 0;
    const beside = coarse[(((y + 1) >> 1) % half) * half + (((x + 1) >> 1) % half)] ?? 0;
    return noise() * FINE_GRAIN + ((here + beside) / 2) * COARSE_GRAIN;
  });
  tiles = { light: tileOf(grain, 1), dark: tileOf(grain, -1) };
  return tiles;
}

/**
 * @param {Float32Array} grain
 * @param {1 | -1} side Which half of the grain to keep.
 */
function tileOf(grain, side) {
  const tile = document.createElement('canvas');
  tile.width = TILE;
  tile.height = TILE;
  const context = tile.getContext('2d');
  const image = context?.createImageData(TILE, TILE);
  if (!context || !image) return tile;
  grain.forEach((value, i) => {
    // Most grain is less than a step of colour, so it rounds up or down at random.
    const level = Math.max(value * side, 0) + Math.random() - 0.5;
    image.data.fill(level, i * 4, i * 4 + 3);
    image.data[i * 4 + 3] = 255;
  });
  context.putImageData(image, 0, 0);
  return tile;
}

/** A random number around 0, rarely beyond 2 or -2. */
function noise() {
  return (Math.random() + Math.random() + Math.random() - 1.5) * 2;
}
