/**
 * The shapes the API returns and the dashboard passes around. Modules reach them with
 * `@import`, so the browser never loads this file.
 */

/** The window of listening history a range-aware section reads. */
export type StatRange =
  | { kind: 'all-time' }
  | { kind: 'year'; year: string }
  | { kind: 'custom'; from: string; to: string };

/** What ranked lists order by. Each ranked row shows both figures either way. */
export type StatSort = 'plays' | 'time';

/**
 * The range as query params, `null` where the param does not apply, so one object both
 * writes the current range and clears the params belonging to the other kinds.
 */
export interface RangeParams {
  year: string | null;
  from: string | null;
  to: string | null;
  range: string | null;
}

/** Anything with a `get`, so this reads a `URLSearchParams` and a plain map alike. */
export interface ParamReader {
  get(name: string): string | null;
}

/** A one-click window the period panel offers next to the years. */
export interface RangePreset {
  labelKey: string;
  range: StatRange;
}

/**
 * Translation for code that builds text outside a template. The browser passes srl's
 * `t` and the active locale; tests pass a bundle of their own.
 */
export interface I18n {
  t(key: string, params?: Readonly<Record<string, unknown>>): string;
  locale: string;
}

export interface TopSong {
  id: string;
  title: string;
  artist: string;
  album: string;
  plays: number;
  total_minutes: number;
  album_id: string;
  artist_id: string;
  /** The hour of day of each play, oldest first, on the #1 song only. */
  play_hours?: number[];
}

export interface TopArtist {
  artist: string;
  plays: number;
  unique_tracks: number;
  total_minutes: number;
  artist_id: string;
  /** The hour of day of each play, oldest first, on the #1 artist only. */
  play_hours?: number[];
}

export interface TopAlbum {
  album: string;
  album_artist: string;
  plays: number;
  total_minutes: number;
  album_id: string;
  artist_id: string;
  /** The hour of day of each play, oldest first, on the #1 album only. */
  play_hours?: number[];
}

export interface TopGenre {
  genre: string;
  plays: number;
  total_minutes: number;
  /** The genre's top album. */
  album_id: string;
  /** The song the genres slide plays, on the #1 genre only. */
  song?: SoundtrackSong;
}

export interface ListeningSummary {
  total_plays: number;
  unique_songs: number;
  unique_artists: number;
  unique_albums: number;
  total_minutes: number;
  total_days: number;
}

export interface ListeningClock {
  hour: number;
  plays: number;
  total_minutes: number;
  /** The hour's top album. */
  album_id: string;
  /** The song the clock slide plays, on the busiest hour only. */
  song?: SoundtrackSong;
}

export interface MonthlyTrend {
  month: string;
  plays: number;
  unique_songs: number;
  unique_artists: number;
  total_minutes: number;
  /** The month's top album. */
  album_id: string;
}

export interface DayOfWeek {
  day: string;
  plays: number;
  total_minutes: number;
  /** The weekday's top album. */
  album_id: string;
}

export interface ListeningStreak {
  streak_start: string;
  streak_end: string;
  streak_days: number;
}

export interface LateNightTrack {
  id: string;
  title: string;
  artist: string;
  late_night_plays: number;
  late_night_minutes: number;
  album_id: string;
  artist_id: string;
}

export interface OnRepeatEntry {
  id: string;
  the_date: string;
  title: string;
  artist: string;
  artist_id: string;
  album_id: string;
  plays_that_day: number;
}

export interface SongOfMonth {
  id: string;
  month: string;
  title: string;
  artist: string;
  plays: number;
  total_minutes: number;
  album_id: string;
  artist_id: string;
}

export interface FavoriteDecade {
  decade: number;
  total_plays: number;
  unique_artists: number;
  total_minutes: number;
  /** The decade's top album. */
  album_id: string;
}

export interface RecapData {
  top_artist: TopArtist;
  top_artists: TopArtist[];
  top_songs: TopSong[];
  total_minutes: number;
  top_genre: string;
}

/** What was played on one day. Days without plays are left out. */
export interface TimelineDay {
  /** YYYY-MM-DD. */
  day: string;
  /** Plays in each of its 24 hours. */
  hours: number[];
  /** The album played most. */
  album_id: string;
  /** The album of each play between midnight and 5 AM, oldest first. */
  night_albums: string[];
}

export type StatType =
  | 'summary'
  | 'top-songs'
  | 'top-artists'
  | 'top-albums'
  | 'top-genres'
  | 'listening-clock'
  | 'monthly-trends'
  | 'day-of-week'
  | 'streak'
  | 'late-night'
  | 'on-repeat'
  | 'song-of-month'
  | 'favorite-decades'
  | 'recap';

/** A song the recap plays behind the cards. `duration` is in seconds. */
export interface SoundtrackSong {
  id: string;
  title: string;
  artist: string;
  album_id: string;
  duration: number;
}

/**
 * The song each slide plays. A slide with nothing to show has none. The top albums slide
 * picks from `albumPool`, the tracks the user played on the album.
 */
export type SoundtrackSongs = Partial<Record<StatType, SoundtrackSong>> & {
  albumPool?: SoundtrackSong[];
};

/** Each stat's response, keyed by the stat that returns it. */
export interface StatData {
  summary: ListeningSummary | null;
  'top-songs': TopSong[];
  'top-artists': TopArtist[];
  'top-albums': TopAlbum[];
  'top-genres': TopGenre[];
  'listening-clock': ListeningClock[];
  'monthly-trends': MonthlyTrend[];
  'day-of-week': DayOfWeek[];
  streak: ListeningStreak[];
  'late-night': LateNightTrack[];
  'on-repeat': OnRepeatEntry[];
  'song-of-month': SongOfMonth[];
  'favorite-decades': FavoriteDecade[];
  recap: RecapData | null;
}

export interface StatDefinition {
  type: StatType;
  labelKey: string;
  icon: string;
  yearOnly: boolean;
}

/** The five ways a slide arranges its content. */
export type SlideLayout = 'headline' | 'ranking' | 'list' | 'bars' | 'recap';

/** A song, artist or album on a slide. */
export interface SlideRow {
  key: string;
  /** What opens the row: a rank, a count such as `4x`, or a month. */
  lead: string;
  coverId: string;
  title: string;
  subtitle: string;
  /** A date that stands before the subtitle where the row has no room for `value`. */
  note: string;
  /** The figure the list is ordered by. */
  value: string;
  /** The other figure. */
  extra: string;
  /** The figure the list is ordered by without its unit, for styles that print it large. */
  count: string;
  /** Plays behind the row, for lists whose artwork counts them. 0 in the others. */
  plays: number;
  artistId: string;
  /** The song or album whose equalizer the row shows while it plays. */
  songId?: string;
  albumId?: string;
}

export interface SlideBar {
  key: string;
  label: string;
  note: string;
  value: string;
  extra: string;
  /** Length out of 100, where the longest bar is 100. */
  percent: number;
  /** The one bar the slide highlights. */
  peak: boolean;
  /** For artwork: the top album behind the bar. */
  coverId: string;
  /** For artwork: the first and last day behind the bar. */
  span: DaySpan | null;
}

/** Two days and everything between them, as YYYY-MM-DD. */
export interface DaySpan {
  from: string;
  to: string;
}

export interface SlideFact {
  label: string;
  value: string;
}

/** Everything a slide shows, as text ready to print. Parts a slide lacks are empty. */
export interface Slide {
  type: StatType;
  layout: SlideLayout;
  title: string;
  note: string;
  /** The one big figure, and the words under it. */
  number: string;
  caption: string;
  hero: SlideRow | null;
  rows: SlideRow[];
  bars: SlideBar[];
  barsTitle: string;
  facts: SlideFact[];
  lists: { key: string; title: string; rows: SlideRow[] }[];
  /** For artwork: the hour of day of each play of the hero, oldest first. */
  playHours: number[];
  /** For artwork: the first and last day the slide is about. */
  span: DaySpan | null;
}

/** How a slide writes its figures. The browser passes the active language and units. */
export interface SlideFormat extends I18n {
  num(value: number): string;
  /** A listening time with its unit, such as `3.2h`. */
  duration(minutes: number): string;
  /** A listening time without its unit. */
  durationValue(minutes: number): string;
  /** The caption under a total listening time, in the chosen unit. */
  listenedKey: string;
  /** True while ranked lists order by listening time instead of plays. */
  byTime: boolean;
  /** A stat's name, as the sidebar shows it. The summary is named after the range. */
  statLabel(type: StatType): string;
}

export interface ArtistHeatmapDay {
  day: string;
  plays: number;
}

export interface ArtistTopTrack {
  id: string;
  title: string;
  album: string;
  album_id: string;
  plays: number;
  total_minutes: number;
}

export interface ArtistTopAlbum {
  album: string;
  album_id: string;
  plays: number;
  unique_tracks: number;
  total_minutes: number;
}

export interface ArtistClockHour {
  hour: number;
  plays: number;
}

export interface ArtistDayOfWeek {
  day: string;
  plays: number;
}

export interface ArtistRankPoint {
  month: string;
  plays: number;
  rnk: number;
}

export interface ArtistSongOfMonth {
  month: string;
  title: string;
  album_id: string;
  plays: number;
  total_minutes: number;
}

export interface ArtistRecentScrobble {
  title: string;
  album: string;
  album_id: string;
  played_at: number;
}

export interface ArtistDetail {
  artist_id: string;
  artist: string | null;
  plays: number;
  unique_tracks: number;
  total_minutes: number;
  rank: number | null;
  total_artists: number | null;
  share_pct: number;
  first_scrobble: number | null;
  last_scrobble: number | null;
  lifetime_plays: number;
  lifetime_unique_tracks: number;
  played_tracks: number;
  library_tracks: number;
  heatmap: ArtistHeatmapDay[];
  top_tracks: ArtistTopTrack[];
  top_albums: ArtistTopAlbum[];
  listening_clock: ArtistClockHour[];
  day_of_week: ArtistDayOfWeek[];
  rank_trajectory: ArtistRankPoint[];
  song_of_month: ArtistSongOfMonth[];
  recent_scrobbles: ArtistRecentScrobble[];
  /** The hour of day of each play in the range, oldest first. */
  play_hours: number[];
}
