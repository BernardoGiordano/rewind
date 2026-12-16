/** @import { CardStyle } from '../services/card-style.js' */
/** @import { Theme } from '../services/theme.js' */

/**
 * The colours of one slide, as its card style's sheet sets them. A style leaves out what
 * it does not use.
 *
 * @typedef {object} SlidePalette
 * @property {string} ground
 * @property {string} ink
 * @property {string} muted
 * @property {string} accent
 * @property {string} bar
 * @property {string} near
 * @property {string} far
 * @property {string[]} sheets From the top down.
 */

/**
 * The colours of the interface. Each of the first group is a `--color-*` token of
 * `app.css`, and the rest are for the painters.
 *
 * @typedef {object} InterfaceColors
 * @property {string} surface
 * @property {string} surfaceSunken
 * @property {string} surfaceRaised
 * @property {string} fill
 * @property {string} fillRaised
 * @property {string} fillStrong
 * @property {string} edge
 * @property {string} edgeRaised
 * @property {string} ink
 * @property {string} inkBody
 * @property {string} inkSoft
 * @property {string} inkMuted
 * @property {string} inkFaint
 * @property {string} selected
 * @property {string} onSelected
 * @property {string} accent
 * @property {string} accentStrong
 * @property {string} onAccent
 * @property {string} rail
 * @property {string} onRail
 * @property {string} seam The sheet that shows between two others.
 * @property {string} near
 * @property {string} far
 * @property {string[]} sheets What cuts open onto, from the top down.
 */

/** What a style decides. The rest follows from it. @typedef {Omit<InterfaceColors, 'fillRaised' | 'edgeRaised' | 'inkBody' | 'inkFaint' | 'accentStrong' | 'near' | 'far' | 'sheets'> & Partial<InterfaceColors>} Choice */

const BLACK = '#000000';
const WHITE = '#ffffff';

/** The least contrast of text, a little above what WCAG asks for. */
const LEGIBLE = 4.55;

/** @type {Record<CardStyle, (palette: SlidePalette, theme: Theme) => Choice>} */
const CHOICES = { grooves, contours, cutpaper, slipstream };

/**
 * The interface around a slide, in its colours. Light, dark and black are three grounds
 * of the same palette.
 *
 * @param {CardStyle} style
 * @param {Theme} theme
 * @param {SlidePalette} palette
 * @returns {InterfaceColors}
 */
export function interfaceColors(style, theme, palette) {
  const choice = CHOICES[style](palette, theme);
  const grounds = [choice.surfaceSunken, choice.surface, choice.surfaceRaised, choice.fill];
  const inkMuted = legible(choice.inkMuted, grounds);
  return {
    near: choice.accent,
    far: choice.accent,
    sheets: [],
    fillRaised: choice.fill,
    edgeRaised: choice.edge,
    inkBody: choice.ink,
    inkFaint: inkMuted,
    accentStrong: mix(choice.accent, choice.ink, 0.18),
    ...choice,
    inkMuted,
  };
}

/** The tokens of `app.css`, as custom properties. @param {InterfaceColors} colors @returns {[string, string][]} */
export function colorTokens({ near, far, sheets, ...tokens }) {
  return Object.entries(tokens).map(([name, color]) => [
    `--color-${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`,
    color,
  ]);
}

/**
 * @param {(name: string) => string} read The value of a custom property.
 * @returns {SlidePalette}
 */
export function slidePalette(read) {
  return {
    ground: read('--ground'),
    ink: read('--ink'),
    muted: read('--muted'),
    accent: read('--accent'),
    bar: read('--bar'),
    near: read('--near'),
    far: read('--far'),
    sheets: read('--sheets').split(/\s+/).filter(Boolean),
  };
}

/** @param {SlidePalette} palette @param {Theme} theme @returns {Choice} */
function grooves({ ground, ink, accent, muted, near, far }, theme) {
  if (theme === 'light') {
    const surface = mix(WHITE, far, 0.07);
    const sunken = mix(WHITE, far, 0.16);
    const strong = legible(far, [sunken, surface], 4.8);
    return {
      ...flat({ surface, sunken, raised: WHITE, ink: ground }),
      fill: mix(WHITE, far, 0.14),
      fillStrong: mix(WHITE, far, 0.26),
      edge: mix(sunken, ground, 0.2),
      inkSoft: mix(ground, sunken, 0.15),
      inkMuted: mix(ground, sunken, 0.42),
      ...highlight(strong, surface),
      near: strong,
      far: mix(far, surface, 0.35),
    };
  }
  const black = theme === 'black';
  const sunken = black ? BLACK : mix(ground, BLACK, 0.16);
  return {
    ...flat({
      surface: black ? BLACK : mix(ground, BLACK, 0.42),
      sunken,
      raised: black ? mix(ground, BLACK, 0.1) : mix(ground, accent, 0.09),
      ink,
    }),
    fill: black ? mix(BLACK, accent, 0.12) : mix(ground, accent, 0.1),
    fillStrong: black ? mix(BLACK, accent, 0.22) : mix(ground, accent, 0.2),
    edge: black ? mix(BLACK, accent, 0.26) : mix(sunken, accent, 0.22),
    inkSoft: mix(ink, muted, 0.35),
    inkMuted: muted,
    ...highlight(accent, ground),
    near,
    far,
  };
}

/** @param {SlidePalette} palette @param {Theme} theme @returns {Choice} */
function contours({ accent, bar }, theme) {
  if (theme === 'light') {
    const surface = '#f6f5f2';
    const sunken = '#eae8e3';
    return {
      ...flat({ surface, sunken, raised: WHITE, ink: '#0d0d0f' }),
      fill: '#e2e0da',
      fillStrong: '#d5d3cc',
      edge: '#c9c7c1',
      inkSoft: '#2b2b30',
      inkMuted: '#5d5c63',
      ...highlight(legible(mix(bar, accent, 0.2), [sunken, surface], 4.8), surface),
    };
  }
  const black = theme === 'black';
  return {
    ...flat({
      surface: black ? BLACK : '#1b1b1f',
      sunken: black ? BLACK : '#131316',
      raised: black ? '#131316' : '#26262b',
      ink: '#f6f5f2',
    }),
    fill: black ? '#1b1b1f' : '#26262b',
    fillStrong: black ? '#2b2b31' : '#37373e',
    edge: black ? '#33333a' : '#3a3a41',
    inkSoft: '#d6d5d4',
    inkMuted: '#a9a8ae',
    ...highlight(accent, '#0d0d0f'),
  };
}

/** Covers bring the colour here, so the interface keeps to ink. @param {SlidePalette} palette @param {Theme} theme @returns {Choice} */
function slipstream({ ground, ink, muted }, theme) {
  if (theme === 'light') {
    const surface = mix(WHITE, ground, 0.035);
    return {
      ...flat({ surface, sunken: mix(WHITE, ground, 0.09), raised: WHITE, ink: ground }),
      fill: mix(WHITE, ground, 0.13),
      fillStrong: mix(WHITE, ground, 0.22),
      edge: mix(WHITE, ground, 0.24),
      inkSoft: mix(ground, WHITE, 0.14),
      inkMuted: mix(ground, WHITE, 0.36),
      ...highlight(ground, surface),
    };
  }
  const black = theme === 'black';
  const sunken = black ? BLACK : mix(ground, BLACK, 0.04);
  return {
    ...flat({
      surface: black ? BLACK : mix(ground, BLACK, 0.38),
      sunken,
      raised: black ? mix(ground, BLACK, 0.1) : mix(ground, WHITE, 0.07),
      ink,
    }),
    fill: black ? mix(BLACK, WHITE, 0.14) : mix(ground, WHITE, 0.1),
    fillStrong: black ? mix(BLACK, WHITE, 0.24) : mix(ground, WHITE, 0.2),
    edge: black ? mix(BLACK, WHITE, 0.24) : mix(ground, WHITE, 0.2),
    inkSoft: mix(ink, muted, 0.4),
    inkMuted: muted,
    ...highlight(ink, sunken),
  };
}

/** Late night is the one dark sheet among the slides. The interface takes its papers light side up. */
const NIGHT = {
  ground: '#d9dcfb',
  ink: '#14164a',
  muted: '#3b4199',
  sheets: ['#b3b8f4', '#8a91e6', '#636bd0', '#444baf', '#30358a', '#1b1e58'],
};

/**
 * Page, sidebar and rail are sheets over each other. In the light the cuts through them
 * get darker, and in the dark they glow.
 *
 * @param {SlidePalette} palette
 * @param {Theme} theme
 * @returns {Choice}
 */
function cutpaper(palette, theme) {
  const { ground, ink, muted, sheets } = luminance(palette.ground) < 0.2 ? NIGHT : palette;
  const first = sheets[0] ?? ground;
  const last = sheets.at(-1) ?? ink;

  if (theme === 'light') {
    return {
      surface: mix(ground, WHITE, 0.55),
      surfaceSunken: ground,
      surfaceRaised: mix(ground, WHITE, 0.8),
      fill: mix(ground, WHITE, 0.2),
      fillStrong: mix(ground, first, 0.5),
      edge: mix(ground, ink, 0.24),
      ink,
      inkSoft: mix(ink, ground, 0.1),
      inkMuted: muted,
      accent: legible(muted, ground, 5),
      onAccent: mix(ground, WHITE, 0.6),
      selected: last,
      onSelected: mix(ground, WHITE, 0.6),
      rail: first,
      onRail: legible(ink, first),
      seam: sheets[1] ?? first,
      sheets,
    };
  }

  const black = theme === 'black';
  const light = mix(ground, WHITE, 0.5);
  const below = sheets.at(-2) ?? last;
  const sunken = black ? BLACK : mix(last, BLACK, 0.12);
  const raised = black ? mix(last, BLACK, 0.3) : carrying(last, light, 9);
  const inkMuted = legible(mix(ground, sunken, 0.22), [sunken, raised]);
  return {
    surface: black ? BLACK : mix(last, BLACK, 0.42),
    surfaceSunken: sunken,
    surfaceRaised: raised,
    fill: black ? mix(last, BLACK, 0.45) : carrying(mix(below, last, 0.4), inkMuted, 4.8),
    fillStrong: carrying(mix(below, last, 0.2), light, 5),
    edge: black ? mix(last, ground, 0.2) : mix(sunken, ground, 0.28),
    ink: light,
    inkSoft: mix(light, ground, 0.5),
    inkMuted,
    accent: legible(first, [sunken, raised]),
    onAccent: legible(last, first),
    selected: first,
    onSelected: legible(ink, first),
    rail: black ? BLACK : carrying(mix(below, last, 0.35), light, 5),
    onRail: light,
    seam: sheets.at(-3) ?? below,
    sheets: [...sheets].reverse().slice(black ? 0 : 1),
  };
}

/** Rail and sidebar in one colour. @param {{ surface: string, sunken: string, raised: string, ink: string }} colors */
function flat({ surface, sunken, raised, ink }) {
  return {
    surface,
    surfaceSunken: sunken,
    surfaceRaised: raised,
    ink,
    rail: sunken,
    onRail: ink,
    seam: sunken,
  };
}

/** The current choice and the buttons in one colour. @param {string} color @param {string} text */
function highlight(color, text) {
  return { accent: color, onAccent: text, selected: color, onSelected: text };
}

/**
 * Darkens or lightens a colour until it reads on every ground.
 *
 * @param {string} color
 * @param {string | readonly string[]} grounds All light or all dark.
 * @param {number} [least]
 */
function legible(color, grounds, least = LEGIBLE) {
  const all = [grounds].flat();
  const away = luminance(all[0] ?? BLACK) > 0.3 ? BLACK : WHITE;
  return step(color, away, (shade) => all.every((ground) => contrast(shade, ground) >= least));
}

/** Darkens a ground until light text reads on it. @param {string} ground @param {string} text @param {number} least */
function carrying(ground, text, least) {
  return step(ground, BLACK, (shade) => contrast(text, shade) >= least);
}

/** @param {string} color @param {string} towards @param {(shade: string) => boolean} done */
function step(color, towards, done) {
  const steps = 60;
  for (let i = 0; i < steps; i += 1) {
    const shade = mix(color, towards, i / steps);
    if (done(shade)) return shade;
  }
  return towards;
}

/**
 * `part` of one colour in another, through oklab as `color-mix` does.
 *
 * @param {string} a `#rrggbb`, as is `b`.
 * @param {string} b
 * @param {number} part
 */
export function mix(a, b, part) {
  const from = toLab(a);
  const to = toLab(b);
  return toHex(from.map((value, i) => value + ((to[i] ?? 0) - value) * part));
}

/** The contrast ratio of WCAG, from 1 to 21. @param {string} a @param {string} b */
export function contrast(a, b) {
  const [dark = 0, light = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

/** @param {string} color */
function luminance(color) {
  const [r, g, b] = linear(color);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** @param {string} color @returns {[number, number, number]} Linear red, green and blue. */
function linear(color) {
  /** @param {number} at */
  const channel = (at) => {
    const value = parseInt(color.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return [channel(1), channel(3), channel(5)];
}

/** @param {string} color @returns {number[]} */
function toLab(color) {
  const [r, g, b] = linear(color);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** @param {number[]} lab */
function toHex([L = 0, a = 0, b = 0]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const channels = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((value) => {
    const held = Math.min(Math.max(value, 0), 1);
    const encoded = held <= 0.0031308 ? held * 12.92 : 1.055 * held ** (1 / 2.4) - 0.055;
    return Math.round(encoded * 255)
      .toString(16)
      .padStart(2, '0');
  });
  return `#${channels.join('')}`;
}
