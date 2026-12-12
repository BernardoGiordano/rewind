// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import { soundtrackFor } from '../server/soundtrack.ts';
import { useTimezone } from './timezone.js';

// The fixture's hours and days read in UTC.
useTimezone('UTC');

const YEAR_2025 = {
  startTs: Date.UTC(2025, 0, 1) / 1000,
  endTs: Date.UTC(2026, 0, 1) / 1000,
};

/** Seconds since the epoch for a UTC time in January 2025. */
const at = (day: number, hour: number, minute = 0) => Date.UTC(2025, 0, day, hour, minute) / 1000;

const genre = (name: string) => JSON.stringify({ genre: [{ value: name }] });

let db: Database.Database;

const ids = ({ albumPool, ...slides }: ReturnType<typeof soundtrackFor>) =>
  Object.fromEntries(Object.entries(slides).map(([stat, song]) => [stat, song?.id]));

const pool = (soundtrack: ReturnType<typeof soundtrackFor>) =>
  (soundtrack.albumPool ?? []).map((song) => song.id);

beforeEach(() => {
  db = new Database(':memory:');
  db.exec(`CREATE TABLE media_file (id TEXT, title TEXT, artist TEXT, artist_id TEXT,
      album_id TEXT, duration REAL, missing INTEGER, year INTEGER, tags TEXT,
      disc_number INTEGER, track_number INTEGER);
    CREATE TABLE scrobbles (user_id TEXT, media_file_id TEXT, submission_time INTEGER);
    CREATE TABLE annotation (item_id TEXT, item_type TEXT, user_id TEXT, play_count INTEGER);`);

  const song = db.prepare('INSERT INTO media_file VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)');
  song.run('long', 'Long', 'A', 'a', 'x', 600, 0, 1995, genre('Metal'));
  song.run('short', 'Short', 'B', 'b', 'y', 100, 0, 2015, genre('Pop'));
  song.run('other', 'Other', 'B', 'b', 'y', 120, 0, 2015, genre('Pop'));
  song.run('gone', 'Gone', 'B', 'b', 'y', 50, 1, 2015, genre('Pop'));
  song.run('theirs', 'Theirs', 'B', 'b', 'y', 100, 0, 2015, genre('Pop'));
  song.run('later', 'Later', 'B', 'b', 'y', 100, 0, 2015, genre('Pop'));

  const scrobble = db.prepare(`INSERT INTO scrobbles VALUES ('listener', ?, ?)`);

  // Other has the most plays. Long has the most minutes (Gone is short, so B does not outlisten A).
  scrobble.run('long', at(6, 10));
  scrobble.run('long', at(6, 10, 10));
  for (let i = 0; i < 4; i++) scrobble.run('short', at(7, 2, i * 5));
  for (let day = 8; day <= 12; day++) scrobble.run('other', at(day, 15));
  scrobble.run('gone', at(8, 16));
  scrobble.run('later', Date.UTC(2026, 0, 5, 12) / 1000);
  scrobble.run('later', Date.UTC(2026, 0, 5, 13) / 1000);

  // Theirs is on the top album too, but only someone else played it.
  db.prepare(`INSERT INTO scrobbles VALUES ('someone', 'theirs', ?)`).run(at(9, 12));

  db.prepare(`INSERT INTO annotation VALUES ('long', 'media_file', 'listener', 50)`).run();
  db.prepare(`INSERT INTO annotation VALUES ('short', 'media_file', 'listener', 80)`).run();
});

describe('soundtrackFor', () => {
  it('plays the first row of a slide that ranks songs, skipping missing files', () => {
    const songs = ids(soundtrackFor(db, 'listener', YEAR_2025));

    expect(songs['top-songs']).toBe('other');
    expect(songs['summary']).toBe('other');
    expect(songs['recap']).toBe('other');
    expect(songs['late-night']).toBe('short');
    expect(songs['on-repeat']).toBe('short');
  });

  it("plays the most-played song inside the slide's top entry", () => {
    const songs = ids(soundtrackFor(db, 'listener', YEAR_2025));

    // B has more plays than A, so its own most-played song plays (A would win on minutes).
    expect(songs['top-artists']).toBe('other');
    expect(songs['top-albums']).toBe('other');
    expect(songs['top-genres']).toBe('other');
    expect(songs['favorite-decades']).toBe('other');
    expect(songs['listening-clock']).toBe('other');
    expect(songs['streak']).toBe('other');
    expect(songs['song-of-month']).toBe('other');
  });

  it('ranks songs and entries by listening time when sorted by time', () => {
    const songs = ids(soundtrackFor(db, 'listener', YEAR_2025, 'time'));

    // Long has the most minutes, and A, its album, Metal and the 1990s follow it.
    expect(songs['top-songs']).toBe('long');
    expect(songs['summary']).toBe('long');
    expect(songs['recap']).toBe('long');
    expect(songs['top-artists']).toBe('long');
    expect(songs['top-albums']).toBe('long');
    expect(songs['top-genres']).toBe('long');
    expect(songs['favorite-decades']).toBe('long');
    expect(songs['streak']).toBe('long');
    expect(songs['song-of-month']).toBe('long');

    // The busiest hour still counts plays, and only Short plays late or on repeat.
    expect(songs['listening-clock']).toBe('other');
    expect(songs['late-night']).toBe('short');
    expect(songs['on-repeat']).toBe('short');

    // The pool follows the top album, which is now Long's, and holds only its own track.
    expect(pool(soundtrackFor(db, 'listener', YEAR_2025, 'time'))).toEqual(['long']);
  });

  it('ranks all-time decades by annotation play counts and leaves out year-only slides', () => {
    const songs = ids(soundtrackFor(db, 'listener', null));

    expect(songs['favorite-decades']).toBe('other');
    expect(songs).not.toHaveProperty('listening-clock');
    expect(songs).not.toHaveProperty('on-repeat');
  });

  it('ranks all-time decades by annotated minutes when sorted by time', () => {
    const songs = ids(soundtrackFor(db, 'listener', null, 'time'));

    // Fewer plays of Long outlast more plays of Short.
    expect(songs['favorite-decades']).toBe('long');
  });

  it('has no song for a range without listens', () => {
    const empty = { startTs: Date.UTC(2024, 0, 1) / 1000, endTs: Date.UTC(2025, 0, 1) / 1000 };
    const soundtrack = soundtrackFor(db, 'listener', empty);

    expect(Object.values(ids(soundtrack)).filter(Boolean)).toEqual([]);
    expect(soundtrack.albumPool).toEqual([]);
  });

  it("pools the top album's tracks the user played, most played first", () => {
    const soundtrack = soundtrackFor(db, 'listener', YEAR_2025);

    expect(ids(soundtrack)['top-albums']).toBe('other');
    expect(pool(soundtrack)).toEqual(['other', 'short']);
  });

  it('leaves a track the user never played out of the pool', () => {
    // Theirs sits on the top album, but only someone else played it, so the slide keeps its own song.
    const soundtrack = soundtrackFor(db, 'listener', YEAR_2025);

    expect(pool(soundtrack)).not.toContain('theirs');
    expect(ids(soundtrack)['top-albums']).toBe('other');
  });

  it('leaves tracks played outside the range out of the pool', () => {
    expect(pool(soundtrackFor(db, 'listener', null))).toContain('later');
    expect(pool(soundtrackFor(db, 'listener', YEAR_2025))).not.toContain('later');
  });

  it('leaves missing tracks out of the pool', () => {
    // Gone is on the top album and the listener played it in range, but its file is missing.
    expect(pool(soundtrackFor(db, 'listener', YEAR_2025))).not.toContain('gone');
  });

  it('pools nothing for a user without plays, and plays no song', () => {
    const soundtrack = soundtrackFor(db, 'stranger', YEAR_2025);

    expect(soundtrack.albumPool).toEqual([]);
    expect(Object.values(ids(soundtrack)).filter(Boolean)).toEqual([]);
  });

  it('gives every stat slide one song, never a list, with the pool beside them', () => {
    const { albumPool, ...slides } = soundtrackFor(db, 'listener', YEAR_2025);

    expect(albumPool?.length).toBeGreaterThan(1);
    for (const [stat, song] of Object.entries(slides)) {
      expect(Array.isArray(song), stat).toBe(false);
    }
  });
});
