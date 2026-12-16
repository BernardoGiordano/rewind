/** @import { StatDefinition } from './types.js' */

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
