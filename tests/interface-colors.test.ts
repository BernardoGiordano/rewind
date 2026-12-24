import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  colorTokens,
  contrast,
  interfaceColors,
  mix,
  slidePalette,
} from '../web/src/models/interface-colors.js';
import { STAT_DEFINITIONS } from '../web/src/models/stats.js';

const STYLES = ['grooves', 'contours', 'cutpaper', 'slipstream'] as const;
const THEMES = ['light', 'dark', 'black'] as const;

/** The custom properties a slide gets from its style's sheet. */
function palettesOf(style: string) {
  const sheet = readFileSync(
    new URL(`../web/src/components/slide/${style}/${style}.css`, import.meta.url),
    'utf8',
  );
  const start = sheet.indexOf(`:is(html, app-slide)[data-look='${style}'] {`);
  const block = sheet.slice(start, sheet.indexOf('\n}\n', start));
  const perSlide = /((?:&\[data-stat='[\w-]+'\],?\s*)+)\{([^}]*)\}/g;

  const read = (text: string) =>
    Object.fromEntries(
      [...text.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value]),
    );
  const shared = read(block.replace(perSlide, ''));
  return (stat: string) => {
    const own = [...block.matchAll(perSlide)].filter(([, names]) => names?.includes(`'${stat}'`));
    const values = Object.assign({}, shared, ...own.map(([, , text]) => read(text ?? '')));
    return slidePalette((name) => values[name] ?? '');
  };
}

describe('interfaceColors', () => {
  const cases = STYLES.flatMap((style) => {
    const palette = palettesOf(style);
    return STAT_DEFINITIONS.flatMap(({ type }) =>
      THEMES.map((theme) => ({ style, type, theme, palette: palette(type) })),
    );
  });

  it('reads a palette for every slide of every style', () => {
    expect(cases).toHaveLength(4 * 14 * 3);
    for (const { palette } of cases) expect(palette.ground).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('keeps text readable on every ground, for all slides, styles and themes', () => {
    const unreadable = cases.flatMap(({ style, type, theme, palette }) => {
      const c = interfaceColors(style, theme, palette);
      const pairs: [string, string, string][] = [
        ...(['ink', 'inkBody', 'inkSoft', 'inkMuted', 'inkFaint'] as const).flatMap((text) =>
          (['surface', 'surfaceSunken', 'surfaceRaised', 'fill'] as const).map(
            (ground): [string, string, string] => [`${text} on ${ground}`, c[text], c[ground]],
          ),
        ),
        ['ink on fillStrong', c.ink, c.fillStrong],
        ['accent on surface', c.accent, c.surface],
        ['accent on surfaceSunken', c.accent, c.surfaceSunken],
        ['onAccent on accent', c.onAccent, c.accent],
        ['onSelected on selected', c.onSelected, c.selected],
        ['onRail on rail', c.onRail, c.rail],
      ];
      return pairs
        .filter(([, text, ground]) => contrast(text, ground) < 4.5)
        .map(([name, text, ground]) => `${style} ${type} ${theme}: ${name}, ${text} ${ground}`);
    });

    expect(unreadable).toEqual([]);
  });

  it('keeps black pages black', () => {
    for (const { style, theme, palette } of cases) {
      if (theme !== 'black') continue;
      const { surface, surfaceSunken, rail } = interfaceColors(style, theme, palette);
      expect([surface, surfaceSunken, rail]).toEqual(['#000000', '#000000', '#000000']);
    }
  });

  it('stays close to the surface the page opens with, in the dark themes', () => {
    const sheet = readFileSync(new URL('../web/src/app.css', import.meta.url), 'utf8');
    for (const { style, type, theme, palette } of cases) {
      if (theme === 'light') continue;
      const [, opening = ''] =
        new RegExp(`html\\.${theme} \\{\\s*--color-surface: (#[0-9a-f]{6});`).exec(sheet) ?? [];
      const { surface } = interfaceColors(style, theme, palette);
      expect(contrast(surface, opening), `${style} ${type} ${theme}`).toBeLessThan(1.6);
    }
  });
});

describe('colorTokens', () => {
  it('names the tokens of the style sheet and leaves out what only painters use', () => {
    const [first] = STYLES;
    const tokens = new Map(colorTokens(interfaceColors(first, 'dark', palettesOf(first)('summary'))));

    expect(tokens.has('--color-surface-sunken')).toBe(true);
    expect(tokens.has('--color-sheets')).toBe(false);
    for (const color of tokens.values()) expect(color).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('mix', () => {
  it('goes from one colour to the other', () => {
    expect(mix('#1c0f3a', '#ffc494', 0)).toBe('#1c0f3a');
    expect(mix('#1c0f3a', '#ffc494', 1)).toBe('#ffc494');
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#636363');
  });
});
