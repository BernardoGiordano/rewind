// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import type { Range } from '../server/range.ts';
import type { Sort } from '../server/sort.ts';
import { topAlbumsBy, type AlbumGroup } from '../server/top-album.ts';
import { useTimezone } from './timezone.js';

// One hour ahead of UTC in winter, so an hour or a day read in UTC would be caught.
useTimezone('Europe/Rome');

const YEAR_2025 = {
  startTs: Date.UTC(2024, 11, 31, 23) / 1000,
  endTs: Date.UTC(2025, 11, 31, 23) / 1000,
};

const genres = (...names: string[]) => JSON.stringify({ genre: names.map((value) => ({ value })) });

let db: Database.Database;

beforeEach(() => {
  db = new Database(':memory:');
  db.exec(`CREATE TABLE media_file (id TEXT, album_id TEXT, duration REAL, year INTEGER, tags TEXT);
    CREATE TABLE scrobbles (user_id TEXT, media_file_id TEXT, submission_time INTEGER);
    CREATE TABLE annotation (user_id TEXT, item_id TEXT, item_type TEXT, play_count INTEGER);`);

  const song = db.prepare('INSERT INTO media_file VALUES (?, ?, ?, ?, ?)');
  song.run('short', 'x', 100, 1994, genres('Rock', 'Pop'));
  song.run('long', 'y', 900, 1991, genres('Rock'));
  song.run('new', 'z', 200, 2021, genres('Pop'));
  song.run('undated', 'z', 200, 0, '{}');

  const play = db.prepare('INSERT INTO scrobbles VALUES (?, ?, ?)');
  // Monday 6 January, 11:00 in Rome.
  play.run('listener', 'short', Date.UTC(2025, 0, 6, 10) / 1000);
  play.run('listener', 'short', Date.UTC(2025, 0, 6, 10, 10) / 1000);
  play.run('listener', 'long', Date.UTC(2025, 0, 6, 10, 20) / 1000);
  // Sunday 12 January, midnight in Rome.
  play.run('listener', 'new', Date.UTC(2025, 0, 11, 23) / 1000);
  play.run('listener', 'undated', Date.UTC(2025, 1, 3, 10) / 1000);
  play.run('listener', 'new', Date.UTC(2026, 0, 5, 10) / 1000);
  play.run('someone', 'long', Date.UTC(2025, 0, 11, 23) / 1000);

  const annotate = db.prepare('INSERT INTO annotation VALUES (?, ?, ?, ?)');
  annotate.run('listener', 'short', 'media_file', 2);
  annotate.run('listener', 'long', 'media_file', 40);
});

const top = (range: Range, group: AlbumGroup, sort?: Sort) =>
  Object.fromEntries(topAlbumsBy(db, 'listener', range, group, sort));

describe('topAlbumsBy', () => {
  it('finds the top album of each local day, hour, weekday and month', () => {
    expect(top(YEAR_2025, 'day')).toEqual({
      '2025-01-06': 'x',
      '2025-01-12': 'z',
      '2025-02-03': 'z',
    });
    expect(top(YEAR_2025, 'hour')).toEqual({ 0: 'z', 11: 'x' });
    expect(top(YEAR_2025, 'weekday')).toEqual({ 0: 'z', 1: 'x' });
    expect(top(YEAR_2025, 'month')).toEqual({ '2025-01': 'x', '2025-02': 'z' });
  });

  it('ranks albums by listening time when asked to', () => {
    expect(top(YEAR_2025, 'month', 'time')).toMatchObject({ '2025-01': 'y' });
  });

  it('counts a song under each of its genres', () => {
    expect(top(YEAR_2025, 'genre')).toEqual({ Rock: 'x', Pop: 'x' });
    expect(top(null, 'genre', 'time')).toEqual({ Rock: 'y', Pop: 'z' });
  });

  it('skips songs without a year in decades', () => {
    expect(top(YEAR_2025, 'decade')).toEqual({ 1990: 'x', 2020: 'z' });
  });

  it('reads annotated play counts for the decades of all time', () => {
    expect(top(null, 'decade')).toEqual({ 1990: 'y' });
  });

  it('picks the lowest id on a tie', () => {
    db.exec(`INSERT INTO media_file VALUES ('twin', 'a', 200, 2021, '{}');
      INSERT INTO scrobbles VALUES ('listener', 'twin', ${Date.UTC(2025, 0, 11, 23, 5) / 1000});`);

    expect(top(YEAR_2025, 'day')).toMatchObject({ '2025-01-12': 'a' });
  });
});
