import type { Database } from 'better-sqlite3';
import type { Range } from './range.ts';
import { DEFAULT_SORT, rankBy, type Sort } from './sort.ts';

/** What the plays of one group share. */
export type AlbumGroup = 'day' | 'hour' | 'weekday' | 'month' | 'genre' | 'decade';

/** A group as the queries name it: a date, an hour, 0 for Sunday, YYYY-MM, a genre or a year. */
type GroupKey = string | number;

const playedAt = (format: string) =>
  `strftime('${format}', s.submission_time, 'unixepoch', 'localtime')`;

const KEYS: Record<AlbumGroup, string> = {
  day: playedAt('%Y-%m-%d'),
  hour: `CAST(${playedAt('%H')} AS INTEGER)`,
  weekday: `CAST(${playedAt('%w')} AS INTEGER)`,
  month: playedAt('%Y-%m'),
  genre: `g.value->>'$.value'`,
  decade: '(mf.year / 10) * 10',
};

/**
 * The album that ranks first by `sort` in each group of plays, the lowest id on a tie.
 * Card styles draw its cover for the group.
 */
export function topAlbumsBy(
  db: Database,
  uid: string,
  range: Range,
  group: AlbumGroup,
  sort: Sort = DEFAULT_SORT,
): Map<GroupKey, string> {
  const { from, params, plays, time } = playsOf(uid, range, group);
  const rows = db
    .prepare(
      `SELECT key, album_id FROM (
        SELECT ${KEYS[group]} AS key, mf.album_id AS album_id,
          ROW_NUMBER() OVER (
            PARTITION BY ${KEYS[group]} ORDER BY ${rankBy(sort, plays, time)}, mf.album_id
          ) AS place
        ${from}
        GROUP BY 1, mf.album_id
      ) WHERE place = 1`,
    )
    .all(...params) as { key: GroupKey; album_id: string }[];
  return new Map(rows.map((row) => [row.key, row.album_id]));
}

/** The plays to group, and the SQL that counts and times them. */
function playsOf(uid: string, range: Range, group: AlbumGroup) {
  // All time ranks decades from annotated play counts, as their card does.
  if (group === 'decade' && !range) {
    return {
      from: `FROM annotation a
        JOIN media_file mf ON a.item_id = mf.id
        WHERE a.item_type = 'media_file' AND a.user_id = ? AND a.play_count > 0 AND mf.year > 0`,
      params: [uid],
      plays: 'SUM(a.play_count)',
      time: 'SUM(mf.duration * a.play_count)',
    };
  }

  const genres = group === 'genre' ? `, json_each(json_extract(mf.tags, '$.genre')) AS g` : '';
  const dated = group === 'decade' ? ' AND mf.year > 0' : '';
  const within = range ? ' AND s.submission_time >= ? AND s.submission_time < ?' : '';
  return {
    from: `FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id${genres}
      WHERE s.user_id = ?${within}${dated}`,
    params: range ? [uid, range.startTs, range.endTs] : [uid],
    plays: 'COUNT(*)',
    time: 'SUM(mf.duration)',
  };
}
