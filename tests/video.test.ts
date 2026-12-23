// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { SoundtrackSong } from '../web/src/models/types.js';
import {
  clampSlideSeconds,
  clockTime,
  SLIDE_SECONDS,
  soundtrackRuns,
  videoFrames,
  videoSize,
} from '../web/src/models/video.js';

const song = (id: string): SoundtrackSong => ({
  id,
  title: id,
  artist: 'A',
  album_id: 'x',
  duration: 200,
});

const [a, b] = [song('a'), song('b')] as [SoundtrackSong, SoundtrackSong];

describe('videoSize', () => {
  it('fits each card shape to 1080 by 1920', () => {
    expect(videoSize(450, 800)).toEqual({ width: 1080, height: 1920 });
    expect(videoSize(600, 600)).toEqual({ width: 1080, height: 1080 });
    expect(videoSize(1280, 720)).toEqual({ width: 1920, height: 1080 });
  });

  it('keeps a phone-shaped card inside the frame with even sides', () => {
    const { width, height } = videoSize(390, 844);

    expect(height).toBe(1920);
    expect(width).toBe(886);
    expect(width % 2).toBe(0);
  });
});

describe('clampSlideSeconds', () => {
  it('keeps whole seconds within the limits', () => {
    expect(clampSlideSeconds(7)).toBe(7);
    expect(clampSlideSeconds(7.4)).toBe(7);
    expect(clampSlideSeconds(0)).toBe(SLIDE_SECONDS.min);
    expect(clampSlideSeconds(600)).toBe(SLIDE_SECONDS.max);
  });
});

describe('clockTime', () => {
  it('writes minutes and seconds', () => {
    expect(clockTime(42)).toBe('0:42');
    expect(clockTime(60)).toBe('1:00');
    expect(clockTime(125)).toBe('2:05');
  });
});

describe('videoFrames', () => {
  const frames = videoFrames(3, 10, 0.6);
  const end = (frame: { timestamp: number; duration: number }) => frame.timestamp + frame.duration;

  it('covers the whole video without gaps or overlaps', () => {
    expect(frames[0]?.timestamp).toBe(0);
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i]?.timestamp).toBeCloseTo(end(frames[i - 1]!), 9);
    }
    expect(end(frames.at(-1)!)).toBeCloseTo(30, 9);
  });

  it('keeps one frame rate through still cards and fades', () => {
    expect(frames).toHaveLength(30 * 30);
    expect(new Set(frames.map((frame) => frame.duration))).toEqual(new Set([1 / 30]));
  });

  it('starts each card on a key frame, after the fade into it', () => {
    const keys = frames.filter((frame) => frame.keyFrame);

    expect(keys.map((frame) => frame.card)).toEqual([0, 1, 2]);
    expect(keys.every((frame) => frame.blend === 0)).toBe(true);
    expect(keys[1]?.timestamp).toBeCloseTo(10.3, 9);
  });

  it.each([SLIDE_SECONDS.min, SLIDE_SECONDS.max])('shows each card for %i seconds', (seconds) => {
    const timed = videoFrames(3, seconds, 0.6);
    const keys = timed.filter((frame) => frame.keyFrame);

    expect(end(timed.at(-1)!)).toBeCloseTo(3 * seconds, 9);
    expect(keys[2]!.timestamp - keys[1]!.timestamp).toBeCloseTo(seconds, 9);
  });

  it('fades into the next card around each cut', () => {
    const fade = frames.filter((frame) => frame.card === 0 && frame.blend > 0);

    expect(fade).toHaveLength(18);
    expect(fade[0]?.timestamp).toBeCloseTo(9.7, 9);
    expect(end(fade.at(-1)!)).toBeCloseTo(10.3, 9);
    expect(fade.map((frame) => frame.blend)).toEqual(
      [...fade.map((frame) => frame.blend)].sort((x, y) => x - y),
    );
    expect(fade.at(-1)!.blend).toBeLessThan(1);
  });

  it('shows the last card to the end without a fade', () => {
    expect(frames.filter((frame) => frame.card === 2).every((frame) => frame.blend === 0)).toBe(
      true,
    );
  });

  it('has nothing to show without cards', () => {
    expect(videoFrames(0, 10, 0.6)).toEqual([]);
  });
});

describe('soundtrackRuns', () => {
  it('plays one song across the cards that share it', () => {
    expect(soundtrackRuns([a, a, a], 10, 1)).toEqual([{ song: a, start: 0, end: 30 }]);
  });

  it('crossfades two songs around their cut', () => {
    expect(soundtrackRuns([a, a, b], 10, 1)).toEqual([
      { song: a, start: 0, end: 20.5 },
      { song: b, start: 19.5, end: 30 },
    ]);
  });

  it('starts a song again when it comes back after another', () => {
    expect(soundtrackRuns([a, b, a], 10, 1).map((run) => run.song.id)).toEqual(['a', 'b', 'a']);
  });

  it('keeps cards without a song quiet', () => {
    expect(soundtrackRuns([null, a, null], 10, 1)).toEqual([{ song: a, start: 9.5, end: 20.5 }]);
    expect(soundtrackRuns([null, null], 10, 1)).toEqual([]);
  });
});
