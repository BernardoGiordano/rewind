import type { Database } from 'better-sqlite3';
import { creditsArtist } from './artists.ts';
import type { Range } from './range.ts';
import { topAlbumsBy } from './top-album.ts';

/** What was played on one day. Card styles draw from it. */
export type TimelineDay = {
  /** YYYY-MM-DD. */
  day: string;
  /** Plays in each of its 24 hours. */
  hours: number[];
  /** The album played most. */
  album_id: string;
  /** The album of each play between midnight and 5 AM, oldest first. */
  night_albums: string[];
};

/** What a ranked list ranks. */
export type RankedItem = 'song' | 'artist' | 'album';

const DAY = `date(s.submission_time, 'unixepoch', 'localtime')`;
const HOUR = `CAST(strftime('%H', s.submission_time, 'unixepoch', 'localtime') AS INTEGER)`;

const MATCHES: Record<RankedItem, string> = {
  song: 'mf.id = ?',
  artist: creditsArtist(),
  album: 'mf.album_id = ?',
};

/** Every day of `range` with plays, oldest first. Days without plays are left out. */
export function timelineFor(db: Database, uid: string, range: Range): TimelineDay[] {
  const { sql, params } = within(range);
  const rows = db
    .prepare(
      `SELECT ${DAY} AS day, ${HOUR} AS hour, COUNT(*) AS plays
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id
      WHERE s.user_id = ?${sql}
      GROUP BY day, hour ORDER BY day, hour`,
    )
    .all(uid, ...params) as { day: string; hour: number; plays: number }[];

  const albums = topAlbumsBy(db, uid, range, 'day');
  const nights = nightAlbums(db, uid, range);

  const days: TimelineDay[] = [];
  for (const { day, hour, plays } of rows) {
    let entry = days.at(-1);
    if (entry?.day !== day) {
      entry = {
        day,
        hours: new Array<number>(24).fill(0),
        album_id: albums.get(day) ?? '',
        night_albums: nights.get(day) ?? [],
      };
      days.push(entry);
    }
    entry.hours[hour] = plays;
  }
  return days;
}

/** The albums played between midnight and 5 AM, one per play, by day. */
function nightAlbums(db: Database, uid: string, range: Range): Map<string, string[]> {
  const { sql, params } = within(range);
  const rows = db
    .prepare(
      `SELECT ${DAY} AS day, mf.album_id
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id
      WHERE s.user_id = ?${sql} AND ${HOUR} < 5
      ORDER BY s.submission_time`,
    )
    .all(uid, ...params) as { day: string; album_id: string }[];

  const nights = new Map<string, string[]>();
  for (const { day, album_id } of rows) {
    const night = nights.get(day);
    if (night) night.push(album_id);
    else nights.set(day, [album_id]);
  }
  return nights;
}

/** The hour of day of each play of one song, artist or album, oldest play first. */
export function playHoursFor(
  db: Database,
  uid: string,
  range: Range,
  item: RankedItem,
  id: string,
): number[] {
  const { sql, params } = within(range);
  const rows = db
    .prepare(
      `SELECT ${HOUR} AS hour
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id
      WHERE s.user_id = ?${sql} AND ${MATCHES[item]}
      ORDER BY s.submission_time`,
    )
    .all(uid, ...params, id) as { hour: number }[];
  return rows.map((row) => row.hour);
}

function within(range: Range): { sql: string; params: number[] } {
  return range
    ? {
        sql: ' AND s.submission_time >= ? AND s.submission_time < ?',
        params: [range.startTs, range.endTs],
      }
    : { sql: '', params: [] };
}
