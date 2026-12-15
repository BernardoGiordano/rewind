/** @import { SoundtrackSong, SoundtrackSongs, StatType } from '../../models/types.js' */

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
