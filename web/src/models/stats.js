import { rangePresets, sameRange } from './range.js';

/** @import { I18n, StatDefinition, StatRange } from './types.js' */

/** @type {StatDefinition[]} */
export const STAT_DEFINITIONS = [
  { type: 'summary', labelKey: 'stats.summary', icon: 'heroMusicalNote', yearOnly: false },
  { type: 'top-songs', labelKey: 'stats.topSongs', icon: 'heroEllipsisHorizontalCircle', yearOnly: false },
  { type: 'top-artists', labelKey: 'stats.topArtists', icon: 'heroMicrophone', yearOnly: false },
  { type: 'top-albums', labelKey: 'stats.topAlbums', icon: 'heroSquare3Stack3d', yearOnly: false },
  { type: 'top-genres', labelKey: 'stats.topGenres', icon: 'heroSparkles', yearOnly: false },
  { type: 'listening-clock', labelKey: 'stats.listeningClock', icon: 'heroClock', yearOnly: true },
  { type: 'monthly-trends', labelKey: 'stats.monthlyTrends', icon: 'heroChartBar', yearOnly: true },
  { type: 'day-of-week', labelKey: 'stats.dayOfWeek', icon: 'heroCalendarDays', yearOnly: true },
  { type: 'streak', labelKey: 'stats.streak', icon: 'heroFire', yearOnly: true },
  { type: 'late-night', labelKey: 'stats.lateNight', icon: 'heroMoon', yearOnly: true },
  { type: 'on-repeat', labelKey: 'stats.onRepeat', icon: 'heroArrowPath', yearOnly: true },
  { type: 'song-of-month', labelKey: 'stats.songOfMonth', icon: 'heroTrophy', yearOnly: true },
  { type: 'favorite-decades', labelKey: 'stats.favoriteDecades', icon: 'heroRadio', yearOnly: false },
  { type: 'recap', labelKey: 'stats.recap', icon: 'heroHeart', yearOnly: false },
];

/**
 * The summary card's title follows the chosen listening period.
 *
 * @param {StatRange} range
 * @param {I18n} i18n
 * @param {Date} [today]
 * @returns {string}
 */
export function summaryTitle(range, i18n, today = new Date()) {
  if (range.kind === 'year') {
    if (range.year === String(today.getFullYear())) return i18n.t('stats.summary');
    return i18n.t('stats.summaryByRange.year', { year: range.year });
  }
  if (range.kind === 'all-time') return i18n.t('stats.summaryByRange.allTime');

  /** @param {ReturnType<typeof rangePresets>} presets */
  const matches = (presets) =>
    presets.find((p) => p.labelKey !== 'range.preset.allTime' && sameRange(p.range, range));
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const preset = matches(rangePresets(today)) ?? matches(rangePresets(yesterday));
  if (preset) return i18n.t(preset.labelKey.replace('range.preset.', 'stats.summaryByRange.'));
  return i18n.t('stats.summaryByRange.custom');
}

/**
 * A stat's label for the current range, so the summary reads the same everywhere.
 *
 * @param {StatDefinition} def
 * @param {StatRange} range
 * @param {I18n} i18n
 * @param {Date} [today]
 * @returns {string}
 */
export function statLabel(def, range, i18n, today = new Date()) {
  return def.type === 'summary' ? summaryTitle(range, i18n, today) : i18n.t(def.labelKey);
}
