/** @import { SoundtrackSong } from './types.js' */

/** The largest frame along its long side and its short side, in pixels. */
const LONG_SIDE = 1920;
const SHORT_SIDE = 1080;

/** How long one frame of a card that holds still lasts at most, in seconds. */
const HOLD_SECONDS = 1;

/** Frames per second while one card fades into the next. */
const FADE_RATE = 30;

/**
 * One frame of the video.
 *
 * @typedef {object} VideoShot
 * @property {number} timestamp In seconds.
 * @property {number} duration In seconds.
 * @property {number} card The index of the card it shows.
 * @property {number} blend How much of the next card shows through, from 0 to 1.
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
 * The frames of a video that shows `cards` cards for `slideSeconds` each.
 *
 * A card that holds still gets a frame each second, which keeps the encoder's work small.
 * Around each cut it fades into the next card over `fadeSeconds`, at 30 frames a second.
 *
 * @param {number} cards
 * @param {number} slideSeconds
 * @param {number} fadeSeconds
 * @returns {VideoShot[]}
 */
export function videoFrames(cards, slideSeconds, fadeSeconds) {
  const half = fadeSeconds / 2;
  const fadeFrames = Math.max(1, Math.round(fadeSeconds * FADE_RATE));
  const fadeStep = fadeSeconds / fadeFrames;

  /** @type {VideoShot[]} */
  const frames = [];
  for (let card = 0; card < cards; card++) {
    const last = card === cards - 1;
    const from = card === 0 ? 0 : card * slideSeconds + half;
    const to = last ? cards * slideSeconds : (card + 1) * slideSeconds - half;

    const holds = Math.ceil((to - from) / HOLD_SECONDS);
    for (let i = 0; i < holds; i++) {
      const timestamp = from + i * HOLD_SECONDS;
      frames.push({ timestamp, duration: Math.min(HOLD_SECONDS, to - timestamp), card, blend: 0 });
    }
    if (last) break;

    for (let i = 0; i < fadeFrames; i++) {
      const blend = smoothstep((i + 0.5) / fadeFrames);
      frames.push({ timestamp: to + i * fadeStep, duration: fadeStep, card, blend });
    }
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
