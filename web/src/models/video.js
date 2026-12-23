/** @import { SoundtrackSong } from './types.js' */

/** The largest frame along its long side and its short side, in pixels. */
const LONG_SIDE = 1920;
const SHORT_SIDE = 1080;

/**
 * Frames per second, the same all through the video. Players stutter when a still
 * stretch with few frames runs into a fade with many.
 */
export const FRAME_RATE = 30;

/** How long a card may show, in seconds. The shortest leaves room for the fades around it. */
export const SLIDE_SECONDS = { min: 3, max: 20 };

/**
 * One frame of the video.
 *
 * @typedef {object} VideoShot
 * @property {number} timestamp In seconds.
 * @property {number} duration In seconds.
 * @property {number} card The index of the card it shows.
 * @property {number} blend How much of the next card shows through, from 0 to 1.
 * @property {boolean} keyFrame Whether it is encoded whole, without the frames before it.
 */

/**
 * A stretch of the video that one song plays under.
 *
 * @typedef {object} SoundtrackRun
 * @property {SoundtrackSong} song
 * @property {number} start In seconds.
 * @property {number} end In seconds.
 */

/**
 * The frame size for a card of `width` by `height`. The card keeps its shape and grows
 * or shrinks to fit 1080 by 1920, turned to match the card. Encoders want even sides.
 *
 * @param {number} width
 * @param {number} height
 * @returns {{ width: number, height: number }}
 */
export function videoSize(width, height) {
  const scale = Math.min(LONG_SIDE / Math.max(width, height), SHORT_SIDE / Math.min(width, height));
  return { width: even(width * scale), height: even(height * scale) };
}

/**
 * The nearest whole number of seconds a card may show for.
 *
 * @param {number} seconds
 * @returns {number}
 */
export function clampSlideSeconds(seconds) {
  return Math.min(SLIDE_SECONDS.max, Math.max(SLIDE_SECONDS.min, Math.round(seconds)));
}

/**
 * A length of time as minutes and seconds, such as `2:05`.
 *
 * @param {number} seconds
 * @returns {string}
 */
export function clockTime(seconds) {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/**
 * The frames of a video that shows `cards` cards for `slideSeconds` each.
 *
 * Around each cut a card fades into the next over `fadeSeconds`. The first frame that
 * shows a card alone is a key frame. Key frames are large, so none falls within a fade.
 *
 * @param {number} cards
 * @param {number} slideSeconds
 * @param {number} fadeSeconds
 * @returns {VideoShot[]}
 */
export function videoFrames(cards, slideSeconds, fadeSeconds) {
  const count = Math.round(cards * slideSeconds * FRAME_RATE);

  /** @type {VideoShot[]} */
  const frames = [];
  for (let i = 0; i < count; i++) {
    const middle = (i + 0.5) / FRAME_RATE;
    const cut = Math.round(middle / slideSeconds);
    const faded = (middle - cut * slideSeconds) / fadeSeconds + 0.5;
    const fading = cut > 0 && cut < cards && faded > 0 && faded < 1;

    const card = fading ? cut - 1 : Math.floor(middle / slideSeconds);
    frames.push({
      timestamp: i / FRAME_RATE,
      duration: 1 / FRAME_RATE,
      card,
      blend: fading ? smoothstep(faded) : 0,
      keyFrame: card !== frames.at(-1)?.card,
    });
  }
  return frames;
}

/**
 * The stretches of the video each song plays under, given the song of each card.
 *
 * Cards in a row with the same song share one stretch, so the song carries on across
 * them as it does on the dashboard. A stretch begins half a fade before its first card
 * and ends half a fade after its last, so two songs crossfade around the cut. The first
 * stretch begins with the video and the last ends with it. Cards without a song stay quiet.
 *
 * @param {readonly (SoundtrackSong | null)[]} songs
 * @param {number} slideSeconds
 * @param {number} fadeSeconds
 * @returns {SoundtrackRun[]}
 */
export function soundtrackRuns(songs, slideSeconds, fadeSeconds) {
  const half = fadeSeconds / 2;

  /** @type {{ song: SoundtrackSong | null, first: number, end: number }[]} */
  const groups = [];
  songs.forEach((song, card) => {
    const group = groups.at(-1);
    if (group && group.song?.id === song?.id) group.end = card + 1;
    else groups.push({ song, first: card, end: card + 1 });
  });

  return groups.flatMap(({ song, first, end }) => {
    if (!song) return [];
    return [
      {
        song,
        start: first === 0 ? 0 : first * slideSeconds - half,
        end: end === songs.length ? end * slideSeconds : end * slideSeconds + half,
      },
    ];
  });
}

/** @param {number} value */
function even(value) {
  return Math.max(2, Math.floor(value / 2) * 2);
}

/** Eases from 0 to 1 so a fade starts and lands gently. @param {number} x */
function smoothstep(x) {
  return x * x * (3 - 2 * x);
}
