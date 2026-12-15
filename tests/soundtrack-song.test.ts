// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SoundtrackSong, SoundtrackSongs } from '../web/src/models/types.js';
import { songFor } from '../web/src/components/dashboard/soundtrack-song.js';

const song = (id: string): SoundtrackSong => ({
  id,
  title: id,
  artist: 'A',
  album_id: 'x',
  duration: 200,
});

const [top, first, second, third, stranger] = ['top', 'first', 'second', 'third', 'stranger'].map(
  song,
) as [SoundtrackSong, SoundtrackSong, SoundtrackSong, SoundtrackSong, SoundtrackSong];

const SONGS: SoundtrackSongs = {
  summary: top,
  'top-songs': top,
  'top-albums': first,
  albumPool: [first, second, third],
};

/** Every song the albums slide can pick, from the lowest random number to the highest. */
const picks = (current: SoundtrackSong | null, arriving: boolean, songs = SONGS) => {
  const ids = [0, 0.5, 0.999].map((value) => {
    vi.spyOn(Math, 'random').mockReturnValue(value);
    return songFor(songs, 'top-albums', current, arriving)?.id;
  });
  return [...new Set(ids)];
};

afterEach(() => vi.restoreAllMocks());

describe('songFor on the top albums slide', () => {
  it('picks any track of the pool when nothing plays', () => {
    expect(picks(null, true)).toEqual(['first', 'second', 'third']);
  });

  it('picks another track than the current one on each visit', () => {
    expect(picks(second, true)).toEqual(['first', 'third']);
  });

  it('keeps the current track when the songs reload and the pool still has it', () => {
    expect(picks(second, false)).toEqual(['second']);
  });

  it('picks a new track when the songs reload without the current one', () => {
    expect(picks(stranger, false)).toEqual(['first', 'second', 'third']);
  });

  it('plays the only track of a pool of one', () => {
    const songs = { ...SONGS, albumPool: [first] };

    expect(picks(first, true, songs)).toEqual(['first']);
    expect(picks(top, true, songs)).toEqual(['first']);
  });

  it('keeps the current song when the album has no playable track', () => {
    expect(picks(top, true, { summary: first, 'top-songs': top, albumPool: [] })).toEqual(['top']);
  });
});

describe('songFor on the other slides', () => {
  it("plays the slide's own song", () => {
    expect(songFor(SONGS, 'top-songs', second, true)).toBe(top);
  });

  it('keeps a track of the album pool on a slide without a song', () => {
    expect(songFor(SONGS, 'late-night', third, true)).toBe(third);
  });

  it("falls back to the range's top song when the soundtrack lacks the current one", () => {
    expect(songFor(SONGS, 'late-night', stranger, true)).toBe(top);
    expect(songFor({}, 'late-night', stranger, true)).toBeNull();
  });
});
