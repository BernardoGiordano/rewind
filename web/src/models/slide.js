import {
  formatDayMonth,
  formatDayMonthYear,
  formatDayName,
  formatYearMonth,
  formatYearMonthWithYear,
  padHour,
  parseIsoDate,
} from '../utils/format.js';
import { STAT_DEFINITIONS } from './stats.js';

/** @import { FavoriteDecade, LateNightTrack, Slide, SlideBar, SlideFormat, SlideLayout, SlideRow, StatData, StatType, TopAlbum, TopArtist, TopSong } from './types.js' */

/** Covers a ranking slide can show beside its first one. */
export const HERO_COVERS = 6;

/**
 * What the slide for a stat shows, or null before its data arrives.
 *
 * @template {StatType} K
 * @param {K} type
 * @param {StatData[K]} data
 * @param {SlideFormat} format
 * @returns {Slide | null}
 */
export function slideFor(type, data, format) {
  return BUILDERS[type](data, format);
}

/** @type {{ [K in StatType]: (data: StatData[K], f: SlideFormat) => Slide | null }} */
const BUILDERS = {
  summary: (data, f) =>
    data &&
    slide('summary', 'headline', f, {
      title: f.summaryTitle ?? f.t('stats.summary'),
      number: f.durationValue(data.total_minutes),
      caption: f.t(f.listenedKey),
      note: f.t('cards.daysOfMusic', { count: data.total_days }),
      facts: [
        { label: f.t('cards.songsPlayed'), value: f.num(data.total_plays) },
        { label: f.t('cards.artists'), value: f.num(data.unique_artists) },
        { label: f.t('cards.albums'), value: f.num(data.unique_albums) },
        { label: f.t('cards.uniqueSongs'), value: f.num(data.unique_songs) },
      ],
    }),

  'top-songs': (data, f) =>
    ranking(
      'top-songs',
      data,
      data.map((song, i) => songRow(song, i, f)),
      f,
    ),
  'top-artists': (data, f) =>
    ranking(
      'top-artists',
      data,
      data.map((artist, i) => artistRow(artist, i, f)),
      f,
    ),
  'top-albums': (data, f) =>
    ranking(
      'top-albums',
      data,
      data.map((album, i) => albumRow(album, i, f)),
      f,
    ),

  'top-genres': (data, f) => {
    const longest = Math.max(...data.map((g) => ranked(g.plays, g.total_minutes, f)), 0);
    return slide('top-genres', 'bars', f, {
      bars: data.map((g, i) => ({
        key: g.genre,
        label: g.genre,
        note: g.song ? `${g.song.title} · ${g.song.artist}` : '',
        ...figures(g.plays, g.total_minutes, f),
        percent: percent(ranked(g.plays, g.total_minutes, f), longest),
        peak: i === 0,
        coverId: g.album_id,
        span: null,
      })),
    });
  },

  'listening-clock': (data, f) => {
    const peak = busiest(data);
    const byHour = new Map(data.map((h) => [h.hour, h]));
    const song = peak?.song;
    return slide('listening-clock', 'bars', f, {
      number: peak ? `${padHour(peak.hour)}:00` : '',
      caption: f.t('cards.peak'),
      note: peak ? f.t('cards.plays', { count: peak.plays }) : '',
      hero: song
        ? row(song.id, {
            coverId: song.album_id,
            title: song.title,
            subtitle: song.artist,
            songId: song.id,
          })
        : null,
      // All 24 hours, so a quiet hour shows as an empty bar instead of a missing one.
      bars: Array.from({ length: 24 }, (_, hour) => {
        const plays = byHour.get(hour)?.plays ?? 0;
        return {
          ...bar(padHour(hour), padHour(hour), f.num(plays), percent(plays, peak?.plays ?? 0)),
          peak: hour === peak?.hour,
          coverId: byHour.get(hour)?.album_id ?? '',
        };
      }),
    });
  },

  'monthly-trends': (data, f) => {
    const peak = busiest(data);
    const label = monthLabels(data, f);
    return slide('monthly-trends', 'bars', f, {
      bars: data.map((m) => ({
        ...bar(m.month, label(m.month), f.num(m.plays), percent(m.plays, peak?.plays ?? 0)),
        note: [
          f.t('cards.songCount', { count: m.unique_songs }),
          f.t('cards.artistCount', { count: m.unique_artists }),
          f.duration(m.total_minutes),
        ].join(' · '),
        peak: m === peak,
        coverId: m.album_id,
      })),
    });
  },

  'day-of-week': (data, f) => {
    const peak = busiest(data);
    return slide('day-of-week', 'bars', f, {
      bars: data.map((d) => ({
        ...bar(
          d.day,
          formatDayName(d.day, f.locale, true),
          f.num(d.plays),
          percent(d.plays, peak?.plays ?? 0),
        ),
        peak: d === peak,
        coverId: d.album_id,
      })),
    });
  },

  streak: (data, f) => {
    const [best, ...others] = data;
    const day = dayLabels(
      data.flatMap((s) => [s.streak_start, s.streak_end]),
      f,
    );
    /** @param {{ streak_start: string, streak_end: string }} s */
    const span = (s) => f.t('range.span', { from: day(s.streak_start), to: day(s.streak_end) });
    return slide('streak', 'headline', f, {
      number: best ? f.num(best.streak_days) : '',
      caption: best ? f.t('cards.consecutiveDays', { count: best.streak_days }) : '',
      note: best ? span(best) : '',
      span: best ? { from: best.streak_start, to: best.streak_end } : null,
      barsTitle: others.length > 0 ? f.t('cards.otherStreaks') : '',
      bars: others.map((s) => ({
        ...bar(
          s.streak_start,
          f.t('cards.days', { count: s.streak_days }),
          span(s),
          percent(s.streak_days, best?.streak_days ?? 0),
        ),
        span: { from: s.streak_start, to: s.streak_end },
      })),
    });
  },

  'late-night': (data, f) =>
    slide('late-night', 'list', f, {
      note: f.t('cards.lateNightSubtitle'),
      rows: data.map((song, i) => lateNightRow(song, i, f)),
    }),

  'on-repeat': (data, f) => {
    const day = dayLabels(
      data.map((entry) => entry.the_date),
      f,
    );
    return slide('on-repeat', 'list', f, {
      note: f.t('cards.onRepeatSubtitle'),
      rows: data.map((entry) =>
        row(`${entry.the_date}|${entry.id}`, {
          lead: `${f.num(entry.plays_that_day)}x`,
          coverId: entry.album_id,
          title: entry.title,
          subtitle: entry.artist,
          note: day(entry.the_date),
          value: day(entry.the_date),
          plays: entry.plays_that_day,
          artistId: entry.artist_id,
          songId: entry.id,
        }),
      ),
    });
  },

  'song-of-month': (data, f) => {
    const label = monthLabels(data, f);
    return slide('song-of-month', 'list', f, {
      rows: data.map((song) => {
        const plays = f.t('cards.playsCompact', { count: song.plays });
        const time = f.duration(song.total_minutes);
        return row(song.month, {
          lead: label(song.month),
          coverId: song.album_id,
          title: song.title,
          subtitle: song.artist,
          value: f.byTime ? time : plays,
          extra: f.byTime ? plays : time,
          count: f.byTime ? time : f.num(song.plays),
          plays: song.plays,
          artistId: song.artist_id,
          songId: song.id,
        });
      }),
    });
  },

  'favorite-decades': (data, f) => {
    /** @param {FavoriteDecade} d */
    const size = (d) => ranked(d.total_plays, d.total_minutes, f);
    const longest = Math.max(...data.map(size), 0);
    return slide('favorite-decades', 'bars', f, {
      bars: data.map((d, i) => ({
        key: String(d.decade),
        label: f.t('units.decade', { decade: String(d.decade) }),
        note: f.t('cards.artistCount', { count: d.unique_artists }),
        ...figures(d.total_plays, d.total_minutes, f),
        percent: percent(size(d), longest),
        peak: i === 0,
        coverId: d.album_id,
        span: null,
      })),
    });
  },

  recap: (data, f) =>
    data &&
    slide('recap', 'recap', f, {
      caption: f.t('cards.topArtist'),
      hero: data.top_artist ? artistRow(data.top_artist, 0, f) : null,
      lists: [
        {
          key: 'artists',
          title: f.t('stats.topArtists'),
          rows: data.top_artists.map((artist, i) => {
            const entry = artistRow(artist, i, f);
            return { ...entry, subtitle: pair(artist.plays, artist.total_minutes, f) };
          }),
        },
        {
          key: 'songs',
          title: f.t('stats.topSongs'),
          rows: data.top_songs.map((song, i) => songRow(song, i, f)),
        },
      ],
      facts: [
        { label: f.t(f.listenedKey), value: f.durationValue(data.total_minutes) },
        { label: f.t('cards.topGenre'), value: data.top_genre },
      ],
    }),
};

/**
 * @param {StatType} type
 * @param {SlideLayout} layout
 * @param {SlideFormat} f
 * @param {Partial<Slide>} parts
 * @returns {Slide}
 */
function slide(type, layout, f, parts) {
  const labelKey = STAT_DEFINITIONS.find((d) => d.type === type)?.labelKey ?? '';
  return {
    type,
    layout,
    title: f.t(labelKey),
    note: '',
    number: '',
    caption: '',
    hero: null,
    rows: [],
    bars: [],
    barsTitle: '',
    facts: [],
    lists: [],
    playHours: [],
    span: null,
    ...parts,
  };
}

/**
 * A ranked list led by its first entry, whose figure stands large beside its cover.
 *
 * @param {StatType} type
 * @param {readonly { plays: number, total_minutes: number, play_hours?: number[] }[]} data
 * @param {SlideRow[]} rows
 * @param {SlideFormat} f
 * @returns {Slide}
 */
function ranking(type, data, rows, f) {
  const first = data[0];
  const hero = rows[0];
  if (!first || !hero) return slide(type, 'ranking', f, {});
  return slide(type, 'ranking', f, {
    hero,
    rows,
    number: hero.value,
    caption: f.byTime
      ? f.t('cards.playsCompact', { count: first.plays })
      : `${f.t('cards.playsWord', { count: first.plays })} · ${hero.extra}`,
    note: pair(first.plays, first.total_minutes, f),
    playHours: first.play_hours ?? [],
  });
}

/**
 * @param {string} key
 * @param {Partial<SlideRow>} parts
 * @returns {SlideRow}
 */
function row(key, parts) {
  return {
    key,
    lead: '',
    coverId: '',
    title: '',
    subtitle: '',
    note: '',
    value: '',
    extra: '',
    count: parts.value ?? '',
    plays: 0,
    artistId: '',
    ...parts,
  };
}

/**
 * @param {string} key
 * @param {string} label
 * @param {string} value
 * @param {number} length
 * @returns {SlideBar}
 */
function bar(key, label, value, length) {
  return {
    key,
    label,
    value,
    percent: length,
    note: '',
    extra: '',
    peak: false,
    coverId: '',
    span: null,
  };
}

/** @param {TopSong} song @param {number} i @param {SlideFormat} f */
function songRow(song, i, f) {
  return row(song.id, {
    lead: String(i + 1),
    coverId: song.album_id,
    title: song.title,
    subtitle: song.artist,
    artistId: song.artist_id,
    songId: song.id,
    ...figures(song.plays, song.total_minutes, f),
  });
}

/** @param {TopArtist} artist @param {number} i @param {SlideFormat} f */
function artistRow(artist, i, f) {
  return row(artist.artist_id, {
    lead: String(i + 1),
    coverId: artist.artist_id,
    title: artist.artist,
    subtitle: f.t('cards.tracks', { count: artist.unique_tracks }),
    artistId: artist.artist_id,
    ...figures(artist.plays, artist.total_minutes, f),
  });
}

/** @param {TopAlbum} album @param {number} i @param {SlideFormat} f */
function albumRow(album, i, f) {
  return row(album.album_id, {
    lead: String(i + 1),
    coverId: album.album_id,
    title: album.album,
    subtitle: album.album_artist,
    artistId: album.artist_id,
    albumId: album.album_id,
    ...figures(album.plays, album.total_minutes, f),
  });
}

/** @param {LateNightTrack} song @param {number} i @param {SlideFormat} f */
function lateNightRow(song, i, f) {
  return row(song.id, {
    lead: String(i + 1),
    coverId: song.album_id,
    title: song.title,
    subtitle: song.artist,
    artistId: song.artist_id,
    songId: song.id,
    ...figures(song.late_night_plays, song.late_night_minutes, f),
  });
}

/**
 * The figure a list is ordered by, then the other one.
 *
 * @param {number} plays
 * @param {number} minutes
 * @param {SlideFormat} f
 */
function figures(plays, minutes, f) {
  const count = f.num(plays);
  const time = f.duration(minutes);
  return f.byTime ? { value: time, extra: count } : { value: count, extra: time };
}

/**
 * Both figures on one line, the ranked one first, such as `46 plays · 2.5h`.
 *
 * @param {number} plays
 * @param {number} minutes
 * @param {SlideFormat} f
 */
function pair(plays, minutes, f) {
  const count = f.t('cards.playsCompact', { count: plays });
  const time = f.duration(minutes);
  return f.byTime ? `${time} · ${count}` : `${count} · ${time}`;
}

/** @param {number} plays @param {number} minutes @param {SlideFormat} f */
function ranked(plays, minutes, f) {
  return f.byTime ? minutes : plays;
}

/** @param {number} part @param {number} whole */
function percent(part, whole) {
  return whole > 0 ? (part / whole) * 100 : 0;
}

/**
 * The entry with the most plays, the first on a tie, as the server picks it.
 *
 * @template {{ plays: number }} T
 * @param {readonly T[]} list
 * @returns {T | undefined}
 */
function busiest(list) {
  return list.reduce(
    (/** @type {T | undefined} */ best, x) => (best && best.plays >= x.plays ? best : x),
    undefined,
  );
}

/**
 * Writes months as "Jan", or "Jan 25" once the list runs across calendar years.
 *
 * @param {readonly { month: string }[]} list
 * @param {SlideFormat} f
 * @returns {(yearMonth: string) => string}
 */
function monthLabels(list, f) {
  const years = new Set(list.map((m) => m.month.slice(0, 4)));
  return (yearMonth) =>
    years.size > 1
      ? formatYearMonthWithYear(yearMonth, f.locale)
      : formatYearMonth(yearMonth, f.locale);
}

/**
 * Writes days as "Mar 2", or "Mar 2, 2025" once the list runs across calendar years.
 *
 * @param {readonly string[]} isoDates
 * @param {SlideFormat} f
 * @returns {(iso: string) => string}
 */
function dayLabels(isoDates, f) {
  const years = new Set(isoDates.map((d) => d.slice(0, 4)));
  return (iso) =>
    years.size > 1
      ? formatDayMonthYear(parseIsoDate(iso), f.locale)
      : formatDayMonth(parseIsoDate(iso), f.locale);
}
