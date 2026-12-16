/** @import { StatType } from '../../../models/types.js' */

export const GROUND = '#0d0d0f';

/**
 * What a field's height turns into, from the ground up through the glowing rim to the far
 * side of the crest. Each entry is a height from 0 to 1 and its colour.
 *
 * @typedef {readonly (readonly [number, string])[]} Palette
 */

/** @satisfies {Record<string, Palette>} */
const PALETTES = {
  violet: [
    [0.22, GROUND],
    [0.36, '#2a1d6e'],
    [0.5, '#6f5cf0'],
    [0.62, '#b3a6ff'],
    [0.73, '#e2f3ff'],
    [0.84, '#7fb9ff'],
    [0.93, '#5f7d2c'],
    [1, '#1d2a12'],
  ],
  moss: [
    [0.22, GROUND],
    [0.36, '#26380f'],
    [0.5, '#6f9a24'],
    [0.61, '#cdea6a'],
    [0.72, '#dffaf4'],
    [0.83, '#66cfd8'],
    [0.93, '#4a4fc4'],
    [1, '#1a1a4a'],
  ],
  ember: [
    [0.22, GROUND],
    [0.36, '#521413'],
    [0.5, '#e2513a'],
    [0.6, '#ff9f87'],
    [0.71, '#e3f6ff'],
    [0.82, '#7fb2fb'],
    [0.92, '#6a4fe0'],
    [1, '#1f1650'],
  ],
  lagoon: [
    [0.22, GROUND],
    [0.36, '#0b3140'],
    [0.5, '#168fb0'],
    [0.61, '#7fe0ea'],
    [0.72, '#ecfbff'],
    [0.82, '#a9a4ff'],
    [0.92, '#e0604a'],
    [1, '#4a1513'],
  ],
  amber: [
    [0.22, GROUND],
    [0.36, '#3d2407'],
    [0.5, '#d98514'],
    [0.61, '#ffcc73'],
    [0.72, '#f2fbf2'],
    [0.82, '#8fb6ff'],
    [0.92, '#5b49c9'],
    [1, '#1b1547'],
  ],
  orchid: [
    [0.22, GROUND],
    [0.36, '#3c0f45'],
    [0.5, '#c53fc4'],
    [0.61, '#f7a6ea'],
    [0.72, '#e9f6ff'],
    [0.82, '#8cc4ff'],
    [0.92, '#5348c8'],
    [1, '#19164a'],
  ],
  night: [
    [0.26, GROUND],
    [0.42, '#15163f'],
    [0.56, '#3c3fb0'],
    [0.68, '#8f95ff'],
    [0.79, '#dfe9ff'],
    [0.9, '#7ea7f0'],
    [1, '#2b3c86'],
  ],
};

/** @type {Record<StatType, Palette>} */
export const STAT_PALETTES = {
  summary: PALETTES.violet,
  'top-songs': PALETTES.moss,
  'top-artists': PALETTES.ember,
  'top-albums': PALETTES.lagoon,
  'top-genres': PALETTES.amber,
  'listening-clock': PALETTES.lagoon,
  'monthly-trends': PALETTES.moss,
  'day-of-week': PALETTES.ember,
  streak: PALETTES.ember,
  'late-night': PALETTES.night,
  'on-repeat': PALETTES.orchid,
  'song-of-month': PALETTES.amber,
  'favorite-decades': PALETTES.lagoon,
  recap: PALETTES.orchid,
};

/**
 * The same bands printed on paper: the colours between the ground and the far side of the
 * crest, at the heights of {@link PAPER_STOPS}.
 *
 * @type {Map<Palette, readonly string[]>}
 */
const PAPER = new Map([
  [PALETTES.violet, ['#d9d2ff', '#a99bff', '#7c69f5', '#4a38c4', '#8fc0ff', '#cfe28f']],
  [PALETTES.moss, ['#e1efb4', '#b5d65a', '#7fa22e', '#3f5c12', '#6fd0d8', '#a7abf5']],
  [PALETTES.ember, ['#ffd3c8', '#ff9f87', '#e2513a', '#8f2417', '#8db9fb', '#b9a8f7']],
  [PALETTES.lagoon, ['#c4eff4', '#7fd8e4', '#1d9aba', '#0b5268', '#b4b0ff', '#f3a493']],
  [PALETTES.amber, ['#ffe7bd', '#ffc766', '#e08c15', '#7d4a08', '#a3c0ff', '#b3a7ee']],
  [PALETTES.orchid, ['#fbd5f5', '#f0a0e4', '#c53fc4', '#6d1a72', '#9dcbff', '#a9a2ee']],
  [PALETTES.night, ['#d5d8ff', '#a6acff', '#6a6fe8', '#33369c', '#a9c4fb', '#bcc6f2']],
]);

const PAPER_STOPS = [0.36, 0.5, 0.62, 0.72, 0.84, 0.93];

/** @type {Map<string, Palette>} */
const grounded = new Map();

/**
 * A slide's bands on another ground, for the interface around the card.
 *
 * @param {StatType} stat
 * @param {string} ground
 * @param {boolean} light Whether the ground is paper.
 * @returns {Palette}
 */
export function paletteOn(stat, ground, light) {
  const key = `${stat}|${ground}`;
  const known = grounded.get(key);
  if (known) return known;

  const bands = STAT_PALETTES[stat];
  const print = light ? PAPER.get(bands) : undefined;
  const first = bands[0]?.[0] ?? 0;
  /** @type {Palette} */
  const palette = print
    ? [[0.2, ground], ...PAPER_STOPS.map(stop), [1, ground]]
    : [[first, ground], ...bands.slice(1)];
  grounded.set(key, palette);
  return palette;

  /** @param {number} height @param {number} i @returns {[number, string]} */
  function stop(height, i) {
    return [height, print?.[i] ?? ground];
  }
}

const STEPS = 1024;

/** @type {Map<Palette, Uint8ClampedArray>} */
const ramps = new Map();

/**
 * The palette as {@link STEPS} RGB triples, so a field looks its colours up.
 *
 * @param {Palette} palette
 * @returns {Uint8ClampedArray}
 */
export function rampOf(palette) {
  const cached = ramps.get(palette);
  if (cached) return cached;
  const ramp = new Uint8ClampedArray(STEPS * 3);
  for (let i = 0; i < STEPS; i += 1) {
    const height = i / (STEPS - 1);
    const above = palette.findIndex(([stop]) => stop >= height);
    const [to, toColour] = palette[Math.max(above, 0)] ?? [1, GROUND];
    const [from, fromColour] = palette[Math.max(above - 1, 0)] ?? [0, GROUND];
    const mix = to > from ? (height - from) / (to - from) : 0;
    const a = channels(fromColour);
    const b = channels(toColour);
    for (let c = 0; c < 3; c += 1)
      ramp[i * 3 + c] = (a[c] ?? 0) + ((b[c] ?? 0) - (a[c] ?? 0)) * mix;
  }
  ramps.set(palette, ramp);
  return ramp;
}

/** @param {number} height @returns {number} The offset of its triple in a ramp. */
export function rampOffset(height) {
  return Math.round(Math.min(1, Math.max(0, height)) * (STEPS - 1)) * 3;
}

/** @param {string} hex @returns {number[]} */
function channels(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}
