// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import { resolveRange } from '../server/range.ts';
import { soundtrackFor } from '../server/soundtrack.ts';
import { useTimezone } from './timezone.js';

// New York is UTC-5 in winter and UTC-4 from 9 March 2025.
useTimezone('America/New_York');

/** Seconds since the epoch for a UTC time. */
const utc = (year: number, month: number, day: number, hour = 0, minute = 0) =>
  Date.UTC(year, month - 1, day, hour, minute) / 1000;

describe('resolveRange in the server timezone', () => {
  it('starts and ends a year at local midnight', () => {
    expect(resolveRange('2025', undefined, undefined)).toEqual({
      startTs: utc(2025, 1, 1, 5),
      endTs: utc(2026, 1, 1, 5),
    });
  });

  it('ends a custom range at local midnight after its last day, across a DST change', () => {
    expect(resolveRange(undefined, '2025-03-01', '2025-03-31')).toEqual({
      startTs: utc(2025, 3, 1, 5),
      endTs: utc(2025, 4, 1, 4),
    });
  });

  it('rejects a day the calendar does not have', () => {
    expect(() => resolveRange(undefined, '2025-02-29', '2025-03-31')).toThrow(
      'Invalid date: 2025-02-29',
    );
  });
});

describe('soundtrackFor in the server timezone', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`CREATE TABLE media_file (id TEXT, title TEXT, artist TEXT, artist_id TEXT,
        album_id TEXT, duration REAL, missing INTEGER, year INTEGER, tags TEXT,
        disc_number INTEGER, track_number INTEGER);
      CREATE TABLE scrobbles (user_id TEXT, media_file_id TEXT, submission_time INTEGER);`);

    const song = db.prepare(
      `INSERT INTO media_file VALUES (?, ?, 'A', 'a', 'x', 200, 0, 2020, '{}', 1, 1)`,
    );
    for (const id of ['party', 'evening', 'night']) song.run(id, id);
    db.exec(`CREATE TABLE media_file_artists AS SELECT id AS media_file_id, artist_id,
      'artist' AS role FROM media_file`);

    const scrobble = db.prepare(`INSERT INTO scrobbles VALUES ('listener', ?, ?)`);

    // 22:00 on New Year's Eve in New York, already 2025 in UTC.
    for (let i = 0; i < 5; i++) scrobble.run('party', utc(2025, 1, 1, 3, i * 5));

    // 21:00 on 6 January in New York, the small hours in UTC.
    for (let i = 0; i < 3; i++) scrobble.run('evening', utc(2025, 1, 7, 2, i * 5));

    // 03:00 on 7 January in New York, the morning in UTC.
    scrobble.run('night', utc(2025, 1, 7, 8));
  });

  it('leaves out listens from before local midnight on New Year', () => {
    const songs = soundtrackFor(db, 'listener', resolveRange('2025', undefined, undefined));
    expect(songs['top-songs']?.id).toBe('evening');
  });

  it('counts late-night listens by the local hour', () => {
    const songs = soundtrackFor(db, 'listener', resolveRange('2025', undefined, undefined));
    expect(songs['late-night']?.id).toBe('night');
  });
});
