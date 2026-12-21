import { describe, expect, it } from 'vitest';

import { slideFor } from '../web/src/models/slide.js';
import { STAT_DEFINITIONS } from '../web/src/models/stats.js';
import type { SlideFormat, StatData } from '../web/src/models/types.js';
import { bundleI18n } from './i18n.js';

function format(
  options: { locale?: string; byTime?: boolean; minutes?: boolean } = {},
): SlideFormat {
  const i18n = bundleI18n(options.locale ?? 'en');
  const num = (value: number, digits = 0) =>
    new Intl.NumberFormat(i18n.locale, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(value);
  const durationValue = (m: number) => (options.minutes ? num(m) : num(m / 60, 1));
  return {
    ...i18n,
    num: (value) => num(value),
    durationValue,
    duration: (m) => `${durationValue(m)}${options.minutes ? 'm' : 'h'}`,
    listenedKey: options.minutes ? 'cards.minutesListened' : 'cards.hoursListened',
    byTime: options.byTime ?? false,
    statLabel: (type) => i18n.t(STAT_DEFINITIONS.find((d) => d.type === type)?.labelKey ?? ''),
  };
}

const songs: StatData['top-songs'] = [
  {
    id: 's1',
    title: 'One',
    artist: 'A',
    album: 'X',
    plays: 29,
    total_minutes: 120,
    album_id: 'x',
    artist_id: 'a',
  },
  {
    id: 's2',
    title: 'Two',
    artist: 'B',
    album: 'Y',
    plays: 25,
    total_minutes: 390,
    album_id: 'y',
    artist_id: 'b',
  },
];

describe('ranking slides', () => {
  it('hands the play hours of the first entry to the artwork', () => {
    const [first, ...rest] = songs;
    const data = [{ ...first!, play_hours: [18, 7] }, ...rest];

    expect(slideFor('top-songs', data, format())?.playHours).toEqual([18, 7]);
    expect(slideFor('top-songs', songs, format())?.playHours).toEqual([]);
  });

  it('lead with the first entry and its play count', () => {
    const slide = slideFor('top-songs', songs, format());
    expect(slide).toMatchObject({
      layout: 'ranking',
      title: 'Top Songs',
      number: '29',
      caption: 'plays · 2.0h',
    });
    expect(slide?.hero?.title).toBe('One');
    expect(slide?.rows.map((r) => [r.lead, r.value, r.extra])).toEqual([
      ['1', '29', '2.0h'],
      ['2', '25', '6.5h'],
    ]);
  });

  it('lead with listening time when the list is ranked by it', () => {
    const slide = slideFor('top-songs', songs, format({ byTime: true }));
    expect(slide).toMatchObject({ number: '2.0h', caption: '29 plays', note: '2.0h · 29 plays' });
    expect(slide?.rows[1]).toMatchObject({ value: '6.5h', extra: '25' });
  });

  it('keep their title when nothing was played', () => {
    expect(slideFor('top-songs', [], format())).toMatchObject({
      title: 'Top Songs',
      hero: null,
      rows: [],
    });
  });
});

describe('bar slides', () => {
  it('measure genres by the figure they are ranked by', () => {
    const genres = [
      { genre: 'Pop', plays: 10, total_minutes: 40, album_id: 'x' },
      { genre: 'Metal', plays: 5, total_minutes: 80, album_id: 'y' },
    ];
    expect(slideFor('top-genres', genres, format())?.bars.map((b) => b.percent)).toEqual([100, 50]);
    expect(
      slideFor('top-genres', genres, format({ byTime: true }))?.bars.map((b) => b.percent),
    ).toEqual([50, 100]);
  });

  it('show all 24 hours and highlight the busiest, the earliest on a tie', () => {
    const slide = slideFor(
      'listening-clock',
      [
        { hour: 7, plays: 4, total_minutes: 1, album_id: 'x' },
        {
          hour: 18,
          plays: 8,
          total_minutes: 1,
          album_id: 'y',
          song: { id: 's', title: 'T', artist: 'A', album_id: 'x', duration: 1 },
        },
        { hour: 20, plays: 8, total_minutes: 1, album_id: 'x' },
      ],
      format(),
    );
    expect(slide?.bars).toHaveLength(24);
    expect(slide?.bars.filter((b) => b.peak).map((b) => b.label)).toEqual(['18']);
    expect(slide?.bars[7]).toMatchObject({ percent: 50, coverId: 'x' });
    expect(slide?.bars[8]).toMatchObject({ percent: 0, coverId: '' });
    expect(slide).toMatchObject({ number: '18:00', note: '8 plays', hero: { title: 'T' } });
  });

  it('name the year only when months span several', () => {
    const month = (m: string) => ({
      month: m,
      plays: 1,
      unique_songs: 1,
      unique_artists: 2,
      total_minutes: 60,
      album_id: 'x',
    });
    const labels = (months: string[]) =>
      slideFor('monthly-trends', months.map(month), format())?.bars.map((b) => b.label);
    expect(labels(['2026-01', '2026-02'])).toEqual(['Jan', 'Feb']);
    expect(labels(['2025-12', '2026-01'])).toEqual(['Dec 25', 'Jan 26']);
    expect(slideFor('monthly-trends', [month('2026-01')], format())?.bars[0]?.note).toBe(
      '1 song · 2 artists · 1.0h',
    );
  });

  it('survive a range without plays', () => {
    expect(slideFor('day-of-week', [], format())?.bars).toEqual([]);
    expect(slideFor('listening-clock', [], format())).toMatchObject({
      number: '',
      note: '',
      hero: null,
    });
  });
});

describe('headline slides', () => {
  it('write the total in the chosen unit', () => {
    const data = {
      total_plays: 3532,
      unique_songs: 1660,
      unique_artists: 188,
      unique_albums: 374,
      total_minutes: 21063.9,
      total_days: 14.6,
    };
    expect(slideFor('summary', data, format())).toMatchObject({
      number: '351.1',
      caption: 'hours listened',
    });
    expect(slideFor('summary', data, format({ minutes: true }))).toMatchObject({
      number: '21,064',
      caption: 'minutes listened',
    });
    expect(slideFor('summary', data, format({ locale: 'it' }))?.number).toBe('351,1');
    expect(slideFor('summary', null, format())).toBeNull();
  });

  it('measure other streaks against the longest', () => {
    const slide = slideFor(
      'streak',
      [
        { streak_start: '2026-02-09', streak_end: '2026-02-12', streak_days: 4 },
        { streak_start: '2026-05-01', streak_end: '2026-05-01', streak_days: 1 },
      ],
      format(),
    );
    expect(slide).toMatchObject({
      number: '4',
      caption: 'consecutive days',
      note: 'Feb 9 – Feb 12',
      barsTitle: 'Other streaks',
    });
    expect(slide?.bars).toMatchObject([
      {
        label: '1 day',
        value: 'May 1 – May 1',
        percent: 25,
        span: { from: '2026-05-01', to: '2026-05-01' },
      },
    ]);
  });
});

describe('list slides', () => {
  it('open with the play count of the day, dated', () => {
    const slide = slideFor(
      'on-repeat',
      [
        {
          id: 's',
          the_date: '2026-08-26',
          title: 'T',
          artist: 'A',
          artist_id: 'a',
          album_id: 'x',
          plays_that_day: 4,
        },
      ],
      format(),
    );
    expect(slide?.rows[0]).toMatchObject({
      lead: '4x',
      value: 'Aug 26',
      note: 'Aug 26',
      subtitle: 'A',
    });
  });

  it('print the ranked figure of a month without its unit', () => {
    const songs = [
      {
        id: 's',
        month: '2026-01',
        title: 'T',
        artist: 'A',
        plays: 14,
        total_minutes: 96,
        album_id: 'x',
        artist_id: 'a',
      },
    ];
    expect(slideFor('song-of-month', songs, format())?.rows[0]).toMatchObject({
      count: '14',
      value: '14 plays',
    });
    expect(slideFor('song-of-month', songs, format({ byTime: true }))?.rows[0]?.count).toBe('1.6h');
  });

  it('date entries with the year when they span several', () => {
    const entry = (the_date: string) => ({
      id: the_date,
      the_date,
      title: 'T',
      artist: 'A',
      artist_id: 'a',
      album_id: 'x',
      plays_that_day: 3,
    });
    expect(
      slideFor('on-repeat', [entry('2025-08-26'), entry('2026-01-02')], format())?.rows[0]?.value,
    ).toBe('Aug 26, 2025');
  });
});

it('the recap lists artists with both figures', () => {
  const artist = {
    artist: 'A',
    plays: 528,
    unique_tracks: 214,
    total_minutes: 2059.6,
    artist_id: 'a',
  };
  const slide = slideFor(
    'recap',
    {
      top_artist: artist,
      top_artists: [artist],
      top_songs: songs,
      total_minutes: 60,
      top_genre: 'Pop',
    },
    format(),
  );
  expect(slide?.lists[0]?.rows[0]?.subtitle).toBe('528 plays · 34.3h');
  expect(slide?.facts).toEqual([
    { label: 'hours listened', value: '1.0' },
    { label: 'top genre', value: 'Pop' },
  ]);
});
