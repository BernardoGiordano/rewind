/**
 * SQL for the artists credited on a track. Navidrome splits a multi-value artist
 * tag into one `media_file_artists` row per artist, so "X feat. Y" credits both
 * X and Y, and a play of the track counts for each of them.
 */

/** Joins `mfa` once for each artist credited on the track whose id is `track`. */
export function creditedArtists(track = 'mf.id'): string {
  return `JOIN media_file_artists mfa ON mfa.media_file_id = ${track} AND mfa.role = 'artist'`;
}

/** True when track `mf` credits the artist bound to `param`. */
export function creditsArtist(param = '?'): string {
  return `mf.id IN (SELECT media_file_id FROM media_file_artists
    WHERE role = 'artist' AND artist_id = ${param})`;
}
