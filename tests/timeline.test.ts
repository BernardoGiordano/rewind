// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import { playHoursFor, timelineFor } from '../server/timeline.ts';
import { useTimezone } from './timezone.js';

// One hour ahead of UTC in winter, so a day read in UTC would be caught.
useTimezone('Europe/Rome');

const YEAR_2025 = {
  startTs: Date.UTC(2024, 11, 31, 23) / 1000,
  endTs: Date.UTC(2025, 11, 31, 23) / 1000,
};

/** Seconds since the epoch for a UTC time in January 2025. */
const at = (day: number, hour: number, minute = 0) => Date.UTC(2025, 0, day, hour, minute) / 1000;

/** The 24 hours of a day with plays in the given ones. */
const hours = (plays: Record<number, number>) =>
  Array.from({ length: 24 }, (_, hour) => plays[hour] ?? 0);

let db: Database.Database;

const play = (song: string, time: number, user = 'listener') =>
  db.prepare('INSERT INTO scrobbles VALUES (?, ?, ?)').run(user, song, time);

beforeEach(() => {
  db = new Database(':memory:');
  db.exec(`CREATE TABLE media_file (id TEXT, album_id TEXT, duration REAL);
    CREATE TABLE media_file_artists (media_file_id TEXT, artist_id TEXT, role TEXT);
    CREATE TABLE scrobbles (user_id TEXT, media_file_id TEXT, submission_time INTEGER);
    INSERT INTO media_file VALUES ('one', 'x', 200), ('two', 'x', 200), ('three', 'y', 300);
    INSERT INTO media_file_artists VALUES ('one', 'a', 'artist'), ('two', 'b', 'artist'),
      ('two', 'a', 'artist'), ('three', 'b', 'artist'), ('three', 'a', 'albumartist');`);

  play('two', at(8, 9));
  play('one', at(6, 10));
  play('one', at(6, 10, 20));
  play('three', at(6, 23, 30));
  play('one', Date.UTC(2026, 5, 1, 12) / 1000);
  play('one', at(6, 12), 'someone');
});

describe('timelineFor', () => {
  it('counts plays per local day and hour, oldest day first', () => {
    expect(timelineFor(db, 'listener', YEAR_2025)).toEqual([
      { day: '2025-01-06', hours: hours({ 11: 2 }), album_id: 'x', night_albums: [] },
      { day: '2025-01-07', hours: hours({ 0: 1 }), album_id: 'y', night_albums: ['y'] },
      { day: '2025-01-08', hours: hours({ 10: 1 }), album_id: 'x', night_albums: [] },
    ]);
  });

  it('names the album played most on each day', () => {
    play('three', at(6, 12));
    expect(timelineFor(db, 'listener', YEAR_2025)[0]?.album_id).toBe('x');

    play('three', at(6, 13));
    expect(timelineFor(db, 'listener', YEAR_2025)[0]?.album_id).toBe('y');
  });

  it('lists the albums from midnight to 5 AM in the order they were played', () => {
    play('one', at(7, 3, 59));
    play('three', at(7, 1));
    play('one', at(7, 4));

    const nights = timelineFor(db, 'listener', YEAR_2025).map((d) => d.night_albums);
    expect(nights).toEqual([[], ['y', 'y', 'x'], []]);
  });

  it('covers everything without a range', () => {
    const days = timelineFor(db, 'listener', null).map((d) => d.day);

    expect(days).toEqual(['2025-01-06', '2025-01-07', '2025-01-08', '2026-06-01']);
  });

  it('is empty for a range without plays', () => {
    const empty = { startTs: at(20, 0), endTs: at(21, 0) };

    expect(timelineFor(db, 'listener', empty)).toEqual([]);
  });
});

describe('playHoursFor', () => {
  it('lists the hour of each play of a song, oldest first', () => {
    expect(playHoursFor(db, 'listener', YEAR_2025, 'song', 'one')).toEqual([11, 11]);
    expect(playHoursFor(db, 'listener', null, 'song', 'one')).toEqual([11, 11, 14]);
  });

  it('counts every track of an album', () => {
    expect(playHoursFor(db, 'listener', YEAR_2025, 'album', 'x')).toEqual([11, 11, 10]);
  });

  it('counts tracks that credit an artist, but not as album artist', () => {
    expect(playHoursFor(db, 'listener', YEAR_2025, 'artist', 'a')).toEqual([11, 11, 10]);
    expect(playHoursFor(db, 'listener', YEAR_2025, 'artist', 'b')).toEqual([0, 10]);
  });
});
