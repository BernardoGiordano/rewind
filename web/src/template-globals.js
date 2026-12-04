import { inject, locale, num, registerTemplateGlobals, t } from '@srljs/core';

import { TIME_UNIT } from './services/time-unit.js';
import { formatDayName, formatYearMonthWithYear, padHour } from './utils/format.js';

export { padHour };

/**
 * `part` as a percentage of `whole`, for bar widths. Zero when `whole` is.
 *
 * @param {number} part
 * @param {number} whole
 * @returns {number}
 */
export function percentOf(part, whole) {
  return whole > 0 ? (part / whole) * 100 : 0;
}

/**
 * A number with between `minFraction` and `maxFraction` fraction digits.
 *
 * @param {number} value
 * @param {number} minFraction
 * @param {number} maxFraction
 * @returns {string}
 */
export function decimal(value, minFraction, maxFraction) {
  return num(value, { minimumFractionDigits: minFraction, maximumFractionDigits: maxFraction });
}

/**
 * A percentage given out of 100, such as `12.5%`.
 *
 * @param {number} value
 * @param {number} minFraction
 * @param {number} maxFraction
 * @returns {string}
 */
export function percent(value, minFraction, maxFraction) {
  return num(value / 100, {
    style: 'percent',
    minimumFractionDigits: minFraction,
    maximumFractionDigits: maxFraction,
  });
}

/**
 * A listening time in the chosen unit, without the unit, such as `3.2` or `192`.
 * Hours keep one decimal and minutes are whole.
 *
 * @param {number} minutes
 * @returns {string}
 */
export function durationValue(minutes) {
  return inject(TIME_UNIT).unit.value === 'hours'
    ? decimal(minutes / 60, 1, 1)
    : decimal(minutes, 0, 0);
}

/**
 * A listening time in the chosen unit, with the unit, such as `3.2h` or `192m`.
 *
 * @param {number} minutes
 * @returns {string}
 */
export function duration(minutes) {
  const unit = inject(TIME_UNIT).unit.value === 'hours' ? 'units.hours' : 'units.minutes';
  return t(unit, { value: durationValue(minutes) });
}

/**
 * A decade the API names by its first year, such as `1990s`.
 *
 * @param {number | string} start
 * @returns {string}
 */
export function decade(start) {
  return t('units.decade', { decade: String(start) });
}

/**
 * `"2025-01"` as `"Jan 25"`.
 *
 * @param {string} yearMonth
 * @returns {string}
 */
export function monthYear(yearMonth) {
  return formatYearMonthWithYear(yearMonth, locale.value);
}

/**
 * A day name the API sent, such as `Monday`, in the active language.
 *
 * @param {string} name
 * @returns {string}
 */
export function weekday(name) {
  return formatDayName(name, locale.value);
}

/**
 * A day name the API sent, abbreviated, such as `Mon`.
 *
 * @param {string} name
 * @returns {string}
 */
export function weekdayShort(name) {
  return formatDayName(name, locale.value, true);
}

/**
 * Helpers every template can name. Templates pipe a value through a formatter, so
 * `{{ song.total_minutes | duration }}` calls `duration(song.total_minutes)`, and each
 * `:` adds an argument. srl registers `t`, `num` and `dt` itself. Each reads `locale`,
 * and the durations also read the time unit, so a template that uses one renders again
 * when either changes.
 */
registerTemplateGlobals({
  decimal,
  percent,
  duration,
  durationValue,
  decade,
  monthYear,
  weekday,
  weekdayShort,
  padHour,
  percentOf,
});
