import type { Database } from 'better-sqlite3';
import { creditedArtists, creditsArtist } from './artists.ts';
import type { Range } from './range.ts';
import { DEFAULT_SORT, rankBy, type Sort } from './sort.ts';

/** A song the recap plays. `duration` is in seconds. */
export type SoundtrackSong = {
  id: string;
  title: string;
  artist: string;
  album_id: string;
  duration: number;
};

/** The stat keys a slide plays by. */
type SoundtrackStat =
  | 'summary'
  | 'top-songs'
  | 'top-artists'
  | 'top-albums'
  | 'top-genres'
  | 'favorite-decades'
  | 'recap'
  | 'listening-clock'
  | 'monthly-trends'
  | 'day-of-week'
  | 'streak'
  | 'late-night'
  | 'on-repeat'
  | 'song-of-month';

/**
 * One song per stat slide, plus the tracks the user played on the top album.
 */
export type Soundtrack = Partial<Record<SoundtrackStat, SoundtrackSong>> & {
  albumPool?: SoundtrackSong[];
};

/** The busiest hour of a range and the song its clock slide plays, if any. */
export type PeakHour = { hour: number; song: SoundtrackSong | undefined };

/** The #1 genre of a range and the song its genres slide plays, if any. */
export type TopGenreSong = { genre: string; song: SoundtrackSong | undefined };

const SONG_COLUMNS = 'mf.id, mf.title, mf.artist, mf.album_id, mf.duration';

const HOUR = `CAST(strftime('%H', s.submission_time, 'unixepoch', 'localtime') AS INTEGER)`;
const MONTH = `strftime('%Y-%m', s.submission_time, 'unixepoch', 'localtime')`;
const WEEKDAY = `strftime('%w', s.submission_time, 'unixepoch', 'localtime')`;
const DAY = `date(s.submission_time, 'unixepoch', 'localtime')`;
const GENRE = `g.value->>'$.value'`;

/**
 * One song per stat slide, tied to what the slide shows over the range.
 *
 * A slide that ranks songs plays its #1 row. A slide that ranks something else plays
 * the top song inside its #1 entry: the top artist, album, genre or decade, the
 * busiest hour, weekday or month, or the longest streak. Songs and entries rank by
 * `sort`, as the cards do. A slide with nothing to show gets no song. The top album
 * also brings the tracks the user played on it, which its slide plays in rotation.
 */
export function soundtrackFor(
  db: Database,
  uid: string,
  range: Range,
  sort: Sort = DEFAULT_SORT,
): Soundtrack {
  const songs = new SongQuery(db, uid, range, sort);
  const top = songs.top();
  const byEntry = rankBy(sort);
  const album = songs.topKey('mf.album_id', byEntry);

  const result: Soundtrack = {
    summary: top,
    'top-songs': top,
    'top-artists': songs.byArtist(songs.topArtist()),
    'top-albums': songs.within('mf.album_id', album),
    albumPool: songs.albumPool(album),
    'top-genres': songs.topGenreSong()?.song,
    'favorite-decades': songs.inDecade(songs.topDecade()),
    recap: top,
  };

  // These slides exist only for a bounded range.
  if (range) {
    const streak = songs.longestStreak();
    Object.assign(result, {
      'listening-clock': songs.peakHour()?.song,
      'monthly-trends': songs.within(MONTH, songs.topKey(MONTH, 'COUNT(*) DESC')),
      'day-of-week': songs.within(WEEKDAY, songs.topKey(WEEKDAY, 'COUNT(*) DESC')),
      streak: streak
        ? songs.top(` AND ${DAY} BETWEEN ? AND ?`, [streak.start, streak.end])
        : undefined,
      'late-night': songs.top(` AND ${HOUR} BETWEEN 0 AND 4`),
      'on-repeat': songs.onRepeat(),
      'song-of-month': songs.songOfMonths(),
    });
  }

  return result;
}

/**
 * The busiest hour of `range` and its top song, the same song the clock slide plays.
 * The listening clock sends it with the hours, so the card names it without music.
 */
export function peakHourFor(
  db: Database,
  uid: string,
  range: NonNullable<Range>,
  sort: Sort = DEFAULT_SORT,
): PeakHour | undefined {
  return new SongQuery(db, uid, range, sort).peakHour();
}

/**
 * The #1 genre of `range` and its top song, the same song the genres slide plays.
 * The top genres send it on their first row, so the card names it without music.
 */
export function topGenreFor(
  db: Database,
  uid: string,
  range: Range,
  sort: Sort = DEFAULT_SORT,
): TopGenreSong | undefined {
  return new SongQuery(db, uid, range, sort).topGenreSong();
}

/** Queries over one user's scrobbles in one range, ranked by one sort. */
class SongQuery {
  readonly #db: Database;
  readonly #uid: string;
  readonly #range: Range;
  readonly #sort: Sort;

  constructor(db: Database, uid: string, range: Range, sort: Sort) {
    this.#db = db;
    this.#uid = uid;
    this.#range = range;
    this.#sort = sort;
  }

  /**
   * The top song among scrobbles matching `filter`, skipping missing files. Songs end
   * on the id, as the cards' do, so a tie breaks the same way.
   */
  top(filter = '', params: unknown[] = []): SoundtrackSong | undefined {
    return this.#get<SoundtrackSong>(
      `SELECT ${SONG_COLUMNS}
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id
      WHERE s.user_id = ?${this.#rangeSql()} AND COALESCE(mf.missing, 0) = 0${filter}
      GROUP BY mf.id ORDER BY ${rankBy(this.#sort)}, mf.id LIMIT 1`,
      [...this.#params(), ...params],
    );
  }

  /** The top song whose `key` expression equals `value`. */
  within(key: string, value: unknown): SoundtrackSong | undefined {
    if (value === undefined || value === null) return undefined;
    return this.top(` AND ${key} = ?`, [value]);
  }

  /** The hour with the most plays, the lowest on a tie, and its top song by `sort`. */
  peakHour(): PeakHour | undefined {
    const hour = this.topKey(HOUR, 'COUNT(*) DESC');
    if (typeof hour !== 'number') return undefined;
    return { hour, song: this.within(HOUR, hour) };
  }

  /** The value of `key` that ranks first by `order` over the range, the lowest value on a tie. */
  topKey(key: string, order: string): unknown {
    return this.#get<{ value: unknown }>(
      `SELECT ${key} AS value
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id
      WHERE s.user_id = ?${this.#rangeSql()}
      GROUP BY 1 ORDER BY ${order}, 1 LIMIT 1`,
      this.#params(),
    )?.value;
  }

  /** The top artist, counting a play for every artist the track credits, the lowest id on a tie. */
  topArtist(): string | undefined {
    return this.#get<{ value: string }>(
      `SELECT mfa.artist_id AS value
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id
      ${creditedArtists()}
      WHERE s.user_id = ?${this.#rangeSql()}
      GROUP BY 1 ORDER BY ${rankBy(this.#sort)}, 1 LIMIT 1`,
      this.#params(),
    )?.value;
  }

  /** The top song that credits `artist`. */
  byArtist(artist: string | undefined): SoundtrackSong | undefined {
    if (artist === undefined) return undefined;
    return this.top(` AND ${creditsArtist()}`, [artist]);
  }

  topGenre(): string | undefined {
    return this.#get<{ value: string }>(
      `SELECT ${GENRE} AS value
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id,
        json_each(json_extract(mf.tags, '$.genre')) AS g
      WHERE s.user_id = ?${this.#rangeSql()}
        AND ${GENRE} IS NOT NULL AND TRIM(${GENRE}) != ''
      GROUP BY 1 ORDER BY ${rankBy(this.#sort)}, 1 LIMIT 1`,
      this.#params(),
    )?.value;
  }

  /** The genre that ranks first by `sort`, the lowest name on a tie, and its top song. */
  topGenreSong(): TopGenreSong | undefined {
    const genre = this.topGenre();
    if (genre === undefined) return undefined;
    return { genre, song: this.inGenre(genre) };
  }

  inGenre(genre: string | undefined): SoundtrackSong | undefined {
    if (genre === undefined) return undefined;
    const filter = ` AND EXISTS (SELECT 1 FROM json_each(json_extract(mf.tags, '$.genre')) AS g
      WHERE ${GENRE} = ?)`;
    return this.top(filter, [genre]);
  }

  /** The tracks the user played on the album, most played first, then in track order. */
  albumPool(albumId: unknown): SoundtrackSong[] {
    if (albumId === undefined || albumId === null) return [];
    return this.#all<SoundtrackSong>(
      `SELECT ${SONG_COLUMNS}
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id
      WHERE s.user_id = ?${this.#rangeSql()} AND mf.album_id = ? AND COALESCE(mf.missing, 0) = 0
      GROUP BY mf.id
      ORDER BY COUNT(*) DESC, COALESCE(mf.disc_number, 1), COALESCE(mf.track_number, 1), mf.id`,
      [...this.#params(), albumId],
    );
  }

  /** All time ranks decades from annotated play counts, as the card does, because scrobbles start late. */
  topDecade(): number | undefined {
    if (this.#range) {
      return this.#get<{ value: number }>(
        `SELECT (mf.year / 10) * 10 AS value
        FROM scrobbles s
        JOIN media_file mf ON s.media_file_id = mf.id
        WHERE s.user_id = ?${this.#rangeSql()} AND mf.year > 0
        GROUP BY 1 ORDER BY ${rankBy(this.#sort)}, 1 LIMIT 1`,
        this.#params(),
      )?.value;
    }
    return this.#get<{ value: number }>(
      `SELECT (mf.year / 10) * 10 AS value
      FROM annotation a
      JOIN media_file mf ON a.item_id = mf.id
      WHERE a.item_type = 'media_file' AND a.user_id = ? AND a.play_count > 0 AND mf.year > 0
      GROUP BY 1 ORDER BY ${rankBy(this.#sort, 'SUM(a.play_count)', 'SUM(mf.duration * a.play_count)')}, 1
      LIMIT 1`,
      [this.#uid],
    )?.value;
  }

  inDecade(decade: number | undefined): SoundtrackSong | undefined {
    if (decade === undefined) return undefined;
    return this.top(' AND mf.year >= ? AND mf.year < ?', [decade, decade + 10]);
  }

  /** Ordered like the streak card, so its first row is this one. */
  longestStreak(): { start: string; end: string } | undefined {
    return this.#get<{ start: string; end: string }>(
      `WITH days AS (
        SELECT DISTINCT ${DAY} AS day
        FROM scrobbles s
        WHERE s.user_id = ?${this.#rangeSql()}
      ),
      numbered AS (
        SELECT day, julianday(day) - ROW_NUMBER() OVER (ORDER BY day) AS streak_group
        FROM days
      )
      SELECT MIN(day) AS start, MAX(day) AS end
      FROM numbered GROUP BY streak_group
      ORDER BY COUNT(*) DESC, MIN(day) DESC LIMIT 1`,
      this.#params(),
    );
  }

  /** The song played most times in a single day, at least three. */
  onRepeat(): SoundtrackSong | undefined {
    return this.#get<SoundtrackSong>(
      `SELECT ${SONG_COLUMNS}
      FROM scrobbles s
      JOIN media_file mf ON s.media_file_id = mf.id
      WHERE s.user_id = ?${this.#rangeSql()} AND COALESCE(mf.missing, 0) = 0
      GROUP BY ${DAY}, mf.id HAVING COUNT(*) >= 3
      ORDER BY COUNT(*) DESC, ${DAY} DESC, mf.id LIMIT 1`,
      this.#params(),
    );
  }

  /** The song that tops the most months, then the one that ranks highest in those months. */
  songOfMonths(): SoundtrackSong | undefined {
    return this.#get<SoundtrackSong>(
      `WITH monthly AS (
        SELECT mf.id AS id, COUNT(*) AS plays, SUM(mf.duration) AS seconds,
          ROW_NUMBER() OVER (PARTITION BY ${MONTH} ORDER BY ${rankBy(this.#sort)}, mf.id) AS rn
        FROM scrobbles s
        JOIN media_file mf ON s.media_file_id = mf.id
        WHERE s.user_id = ?${this.#rangeSql()}
        GROUP BY ${MONTH}, mf.id
      )
      SELECT ${SONG_COLUMNS}
      FROM monthly m
      JOIN media_file mf ON mf.id = m.id
      WHERE m.rn = 1 AND COALESCE(mf.missing, 0) = 0
      GROUP BY mf.id
      ORDER BY COUNT(*) DESC, ${rankBy(this.#sort, 'SUM(m.plays)', 'SUM(m.seconds)')}, mf.id LIMIT 1`,
      this.#params(),
    );
  }

  #rangeSql(): string {
    return this.#range ? ' AND s.submission_time >= ? AND s.submission_time < ?' : '';
  }

  /** The user, then the range bounds when there is a range. */
  #params(): unknown[] {
    return this.#range ? [this.#uid, this.#range.startTs, this.#range.endTs] : [this.#uid];
  }

  #all<T>(sql: string, params: unknown[]): T[] {
    return this.#db.prepare(sql).all(...params) as T[];
  }

  #get<T>(sql: string, params: unknown[]): T | undefined {
    return this.#db.prepare(sql).get(...params) as T | undefined;
  }
}
