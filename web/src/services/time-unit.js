import { computed, signal, token } from '@srljs/core';

/** @import { InjectionToken } from '@core/foundation/types.js' */

/** @typedef {'hours' | 'minutes'} TimeUnit */

const UNIT_KEY = 'rewind.unit';

/** @type {readonly { id: TimeUnit, labelKey: string }[]} */
export const TIME_UNITS = [
  { id: 'hours', labelKey: 'timeUnit.hours' },
  { id: 'minutes', labelKey: 'timeUnit.minutes' },
];

/** @type {InjectionToken<TimeUnitService>} */
export const TIME_UNIT = token('TimeUnit');

/**
 * The unit every listening time shows in, hours or minutes, remembered in the browser.
 * The API sends minutes, and the `duration` template global converts them.
 */
export class TimeUnitService {
  #unit = signal(readUnit());

  unit = computed(() => this.#unit.value);

  /** @param {TimeUnit} unit */
  select(unit) {
    this.#unit.value = unit;
    localStorage.setItem(UNIT_KEY, unit);
  }
}

/** @returns {TimeUnit} */
function readUnit() {
  return localStorage.getItem(UNIT_KEY) === 'minutes' ? 'minutes' : 'hours';
}
