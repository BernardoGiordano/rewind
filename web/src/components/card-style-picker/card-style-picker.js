import { defineComponent, inject, SignalElement } from '@srljs/core';

import { CARD_STYLE, CARD_STYLES } from '../../services/card-style.js';

/** The card style switch. It stays away while there is only one style to pick. */
export class AppCardStylePicker extends SignalElement {
  #cardStyle = inject(CARD_STYLE);

  styles = CARD_STYLES;
  current = this.#cardStyle.style;

  connectedCallback() {
    super.connectedCallback();
    this.classList.add('block');
    this.hidden = CARD_STYLES.length < 2;
  }

  /** @param {string} id */
  choose(id) {
    const style = CARD_STYLES.find((s) => s.id === id);
    if (style) this.#cardStyle.select(style.id);
  }
}

await defineComponent({
  tag: 'app-card-style-picker',
  element: AppCardStylePicker,
  module: import.meta.url,
});
