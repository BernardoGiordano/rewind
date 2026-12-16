import { computed, currentPath, effect, signal, token, untracked } from '@srljs/core';

import { colorTokens, interfaceColors, slidePalette } from '../models/interface-colors.js';

/** @import { InjectionToken, ReadonlySignal } from '@core/foundation/types.js' */
/** @import { InterfaceColors } from '../models/interface-colors.js' */
/** @import { StatType } from '../models/types.js' */
/** @import { CardStyleService } from './card-style.js' */
/** @import { ThemeService } from './theme.js' */

/** Pages without a slide borrow the colours of the one closest to them. @type {readonly { path: string, stat: StatType }[]} */
const BORROWED = [
  { path: '/library', stat: 'top-albums' },
  { path: '/artist', stat: 'top-artists' },
  { path: '/login', stat: 'summary' },
];

/** How long the page takes from the colours of one slide to the next. */
export const FADE_MS = 500;

/** @type {InjectionToken<InterfaceStyle>} */
export const INTERFACE_STYLE = token('InterfaceStyle');

/**
 * Dresses the app like the card on screen. The card style brings fonts, shapes and
 * artwork, the slide brings colours, and the theme picks the ground under both.
 *
 * Sheets select on `data-look` and `data-stat` of the page. The colours become the
 * `--color-*` tokens, which `app.css` fades from one slide to the next.
 */
export class InterfaceStyle {
  #cardStyle;
  #theme;

  #colors = signal(/** @type {InterfaceColors | null} */ (null));

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  #fading;

  /** The slide whose colours the page wears. @type {ReadonlySignal<StatType>} */
  stat;

  theme;

  /** What the painters draw with. Null until the first page. */
  colors = computed(() => this.#colors.value);

  /**
   * @param {CardStyleService} cardStyle
   * @param {ThemeService} theme
   * @param {{ upcoming: ReadonlySignal<StatType> }} navigator
   */
  constructor(cardStyle, theme, navigator) {
    this.#cardStyle = cardStyle;
    this.#theme = theme;
    this.theme = theme.theme;
    this.stat = computed(() => {
      const borrowed = BORROWED.find(({ path }) => currentPath.value.startsWith(path));
      return borrowed?.stat ?? navigator.upcoming.value;
    });
  }

  /** Before the first render, so the page never paints in other colours. */
  initialize() {
    document.documentElement.style.setProperty('--fade', `${FADE_MS}ms ease`);
    effect(() => this.#apply());
  }

  #apply() {
    const look = this.#cardStyle.style.value;
    const theme = this.#theme.theme.value;
    const root = document.documentElement;
    root.dataset['look'] = look;
    root.dataset['stat'] = this.stat.value;

    const style = getComputedStyle(root);
    const palette = slidePalette((name) => style.getPropertyValue(name).trim());
    if (!palette.ground) return;

    const colors = interfaceColors(look, theme, palette);
    // The first colours stand at once. Only later ones fade in.
    if (untracked(() => this.#colors.value)) this.#fade(root);
    for (const [name, color] of colorTokens(colors)) root.style.setProperty(name, color);
    this.#colors.value = colors;
  }

  /** @param {HTMLElement} root */
  #fade(root) {
    root.toggleAttribute('data-fading', true);
    clearTimeout(this.#fading);
    this.#fading = setTimeout(() => root.toggleAttribute('data-fading', false), FADE_MS + 100);
  }
}
