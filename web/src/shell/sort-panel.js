import { defineComponent, inject, SignalElement } from '@srljs/core';

import { AppIcon } from '../components/icon/icon.js';
import { TIME_UNIT, TIME_UNITS } from '../services/time-unit.js';
import { REWIND_SORT, SORTS } from './rewind-sort.js';

/** @import { StatSort } from '../models/types.js' */
/** @import { TimeUnit } from '../services/time-unit.js' */

/**
 * The one place the sort and the time unit are chosen. Each sort says what it ranks
 * first, and the unit sets how every listening time reads.
 */
export class AppSortPanel extends SignalElement {
  #sort = inject(REWIND_SORT);
  #unit = inject(TIME_UNIT);

  sorts = SORTS;
  current = this.#sort.current;
  option = this.#sort.option;

  units = TIME_UNITS;
  unit = this.#unit.unit;

  connectedCallback() {
    super.connectedCallback();
    this.classList.add('block');
  }

  /**
   * Applies the sort, then asks the host to dismiss the panel.
   *
   * @param {StatSort} sort
   */
  choose(sort) {
    this.#sort.set(sort);
    this.close();
  }

  /**
   * Applies the unit, then asks the host to dismiss the panel.
   *
   * @param {TimeUnit} unit
   */
  chooseUnit(unit) {
    this.#unit.select(unit);
    this.close();
  }

  /** Fires after a choice and on the close button, so the host can dismiss the panel. */
  close() {
    this.dispatchEvent(new CustomEvent('closed'));
  }
}

await defineComponent({
  tag: 'app-sort-panel',
  element: AppSortPanel,
  module: import.meta.url,
  uses: [AppIcon],
});
