import { signal, token } from '@srljs/core';

/** @import { InjectionToken } from '@core/foundation/types.js' */

/**
 * Black is dark on pure black, for OLED screens.
 *
 * @typedef {'light' | 'dark' | 'black'} Theme
 */

/**
 * What the reader picks. System follows the device between light and dark.
 *
 * @typedef {Theme | 'system'} ThemeChoice
 */

const THEME_KEY = 'rewind.theme';
const SYSTEM_DARK = '(prefers-color-scheme: dark)';

/** @type {readonly { id: ThemeChoice, labelKey: string }[]} */
export const THEMES = [
  { id: 'system', labelKey: 'theme.system' },
  { id: 'light', labelKey: 'theme.light' },
  { id: 'dark', labelKey: 'theme.dark' },
  { id: 'black', labelKey: 'theme.black' },
];

/** @type {InjectionToken<ThemeService>} */
export const THEME = token('Theme');

/**
 * The reader's choice, remembered in the browser, and the theme it puts on the page.
 * Dark and black both apply `html.dark`, and black adds `html.black`.
 */
export class ThemeService {
  choice = signal(/** @type {ThemeChoice} */ ('system'));

  /** The theme on the page. System resolves to light or dark. */
  theme = signal(/** @type {Theme} */ ('light'));

  /**
   * Before the first render. The page paints even earlier, so a script in `index.html`
   * sets the same classes ahead of this.
   */
  initialize() {
    matchMedia(SYSTEM_DARK).addEventListener('change', () => this.#apply(this.choice.value));
    this.#apply(readChoice());
  }

  /** @param {ThemeChoice} choice */
  select(choice) {
    this.#apply(choice);
    localStorage.setItem(THEME_KEY, choice);
  }

  /** @param {ThemeChoice} choice */
  #apply(choice) {
    const theme = choice === 'system' ? systemTheme() : choice;
    this.choice.value = choice;
    this.theme.value = theme;
    const root = document.documentElement.classList;
    root.toggle('dark', theme !== 'light');
    root.toggle('black', theme === 'black');
  }
}

/** @returns {ThemeChoice} */
function readChoice() {
  const stored = THEMES.find((t) => t.id === localStorage.getItem(THEME_KEY));
  return stored?.id ?? 'system';
}

/** @returns {Theme} */
function systemTheme() {
  return matchMedia(SYSTEM_DARK).matches ? 'dark' : 'light';
}
