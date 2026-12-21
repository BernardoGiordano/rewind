/** @import { SoundtrackSong, SoundtrackSongs, StatType } from '../../models/types.js' */

/** Songs at least this long start past their intro, a quarter of the way in, at most a minute. */
const SKIP_INTRO_MIN_SECONDS = 90;
const SKIP_INTRO_MAX_SECONDS = 60;

/**
 * Where a song starts, in whole seconds.
 *
 * @param {number} duration In seconds.
 * @returns {number}
 */
export function startOffset(duration) {
  if (!(duration >= SKIP_INTRO_MIN_SECONDS)) return 0;
  return Math.floor(Math.min(duration / 4, SKIP_INTRO_MAX_SECONDS));
}

/**
 * The song of each stat when the stats play in turn, as autoplay steps through them.
 *
 * @param {SoundtrackSongs} songs
 * @param {readonly StatType[]} stats
 * @returns {(SoundtrackSong | null)[]}
 */
export function songsInTurn(songs, stats) {
  /** @type {SoundtrackSong | null} */
  let current = null;
  return stats.map((stat) => (current = songFor(songs, stat, current, true)));
}

/**
 * The song for `stat`. A slide without its own song keeps the current one, if the
 * range's soundtrack has it, or plays the range's top song.
 *
 * The top albums slide plays a random track from its pool, and each visit picks a
 * different one from the current song. While the slide stays on screen, reloaded songs
 * keep the current track if the pool still has it.
 *
 * @param {SoundtrackSongs} songs
 * @param {StatType} stat
 * @param {SoundtrackSong | null} current
 * @param {boolean} arriving Whether the slide just came on screen.
 * @returns {SoundtrackSong | null}
 */
export function songFor(songs, stat, current, arriving) {
  const pool = stat === 'top-albums' ? (songs.albumPool ?? []) : [];
  if (pool.length > 1) {
    if (!arriving && current && pool.some((song) => song.id === current.id)) return current;
    const others = pool.filter((song) => song.id !== current?.id);
    return others[Math.floor(Math.random() * others.length)];
  }

  const own = songs[stat];
  if (own) return own;
  const known = Object.values(songs).flat();
  if (current && known.some((song) => song?.id === current.id)) return current;
  return songs.summary ?? null;
}
