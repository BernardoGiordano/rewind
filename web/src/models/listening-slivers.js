/** Different covers the slivers of one card may load. A year of listening has twice as many. */
export const MOST_COVERS = 60;

/** Slivers that stay apart on a card. */
const MOST_SLIVERS = 365;

/**
 * Picks the covers that become slivers, for lists of albums with one entry per day or
 * play. Each list keeps its order.
 *
 * All lists share the covers a card may load. Every list gets its most frequent album.
 * The most frequent albums of the first list come next, then those of all lists. Days
 * and plays of other albums are left out.
 *
 * @param {readonly (readonly string[])[]} lists
 * @param {number} [most]
 * @returns {string[][]}
 */
export function sliversOf(lists, most = MOST_COVERS) {
  const thinned = lists.map((albums) => evenly(albums.filter(Boolean), MOST_SLIVERS));
  /** @type {Set<string>} */
  const kept = new Set();
  for (const albums of thinned) {
    const [top] = byCount(albums);
    if (top && kept.size < most) kept.add(top[0]);
  }
  keepMostFrequent(kept, thinned[0] ?? [], most);
  keepMostFrequent(kept, thinned.flat(), most);
  return thinned.map((albums) => albums.filter((album) => kept.has(album)));
}

/**
 * Adds the most frequent of `albums` until `kept` holds `most`.
 *
 * @param {Set<string>} kept
 * @param {readonly string[]} albums
 * @param {number} most
 */
function keepMostFrequent(kept, albums, most) {
  const others = byCount(albums).filter(([album]) => !kept.has(album));
  const room = most - kept.size;
  if (room === 0) return;
  const fewest = others[room - 1]?.[1] ?? 0;
  const sure = others.filter(([, count]) => count > fewest);
  // Albums of a single day are many. An even pick keeps all parts of the year on the card.
  const tied = others.filter(([, count]) => count === fewest);
  for (const [album] of [...sure, ...evenly(tied, room - sure.length)]) kept.add(album);
}

/** Each album with how often it appears, the most frequent first. @param {readonly string[]} albums */
function byCount(albums) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const album of albums) counts.set(album, (counts.get(album) ?? 0) + 1);
  return [...counts].sort(([, a], [, b]) => b - a);
}

/**
 * At most `count` entries, evenly spaced over the list.
 *
 * @template T
 * @param {T[]} list
 * @param {number} count
 * @returns {T[]}
 */
function evenly(list, count) {
  if (list.length <= count) return list;
  /** @param {number} i */
  const share = (i) => Math.floor((i * count) / list.length);
  return list.filter((_, i) => share(i) !== share(i - 1));
}
