// @vitest-environment node
import { readFileSync } from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { THEMES, ThemeService } from '../web/src/services/theme.js';

// The library needs a browser to load, and the service takes only these two from it.
vi.mock('@srljs/core', () => ({
  signal: (value: unknown) => ({ value }),
  token: (name: string) => name,
}));

/** The script of `index.html` that runs before the first paint. */
const [, script = ''] =
  /<script>([\s\S]*?)<\/script>/.exec(
    readFileSync(new URL('../web/index.html', import.meta.url), 'utf8'),
  ) ?? [];

/** The theme classes on the page after `run`, in a browser with this choice and system. */
function classesAfter(run: () => void, stored: string | null, systemDark: boolean): string[] {
  const classes = new Set<string>();
  const toggle = (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name));
  vi.stubGlobal('document', { documentElement: { classList: { toggle } } });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => (key === 'rewind.theme' ? stored : null),
  });
  vi.stubGlobal('matchMedia', () => ({ matches: systemDark }));
  run();
  return [...classes].sort();
}

const beforePaint = () => new Function(script)();

afterEach(() => vi.unstubAllGlobals());

describe('the theme before the first paint', () => {
  it.each([
    ['light', true, []],
    ['dark', false, ['dark']],
    ['black', false, ['black', 'dark']],
    [null, true, ['dark']],
    [null, false, []],
  ])('for a stored %s with a dark system %s is %j', (stored, systemDark, classes) => {
    expect(classesAfter(beforePaint, stored, systemDark)).toEqual(classes);
  });

  it('is the one ThemeService applies', () => {
    for (const stored of [...THEMES.map(({ id }) => id), 'unknown', null]) {
      for (const systemDark of [true, false]) {
        expect(classesAfter(beforePaint, stored, systemDark), `${stored} ${systemDark}`).toEqual(
          classesAfter(() => new ThemeService().initialize(), stored, systemDark),
        );
      }
    }
  });
});
