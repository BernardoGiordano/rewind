import { inject } from '@srljs/core';

import { soundtrackRuns } from '../../models/video.js';
import { NAVIDROME } from '../../services/navidrome.js';
import { startOffset } from './soundtrack-song.js';

/** @import { SoundtrackSong } from '../../models/types.js' */

/** The mix's sample rate. AAC and Opus encoders both take it. */
export const SAMPLE_RATE = 48_000;

/** The level each song plays at, a decibel under full scale, so loud masters don't clip once encoded. */
const LEVEL = 0.89;

/** MP3 tops out at 320 kbit/s, so this many bytes hold a second of any MP3 stream. */
const MP3_MAX_BYTES_PER_SECOND = 320_000 / 8;

/**
 * The soundtrack of a video of the cards, mixed offline.
 *
 * Each song starts where the dashboard starts it and fades in and out around its cards,
 * so neighbouring songs crossfade. A song shorter than its stretch starts over.
 *
 * @param {readonly (SoundtrackSong | null)[]} songs The song of each card.
 * @param {number} slideSeconds How long each card shows.
 * @param {number} fadeSeconds How long one song takes to fade into the next.
 * @param {AbortSignal} signal
 * @returns {Promise<AudioBuffer | null>} Null when no card has a song.
 */
export async function mixSoundtrack(songs, slideSeconds, fadeSeconds, signal) {
  const runs = soundtrackRuns(songs, slideSeconds, fadeSeconds);
  if (runs.length === 0) return null;

  const context = new OfflineAudioContext({
    numberOfChannels: 2,
    length: Math.ceil(songs.length * slideSeconds * SAMPLE_RATE),
    sampleRate: SAMPLE_RATE,
  });

  // One download per song, long enough for its longest stretch.
  /** @type {Map<string, number>} */
  const longest = new Map();
  for (const run of runs) {
    longest.set(run.song.id, Math.max(longest.get(run.song.id) ?? 0, run.end - run.start));
  }
  /** @type {Map<string, AudioBuffer>} */
  const decoded = new Map();
  for (const run of runs) {
    if (decoded.has(run.song.id)) continue;
    const seconds = longest.get(run.song.id) ?? 0;
    decoded.set(run.song.id, await loadSong(context, run.song, seconds, signal));
  }

  for (const run of runs) {
    const source = context.createBufferSource();
    source.buffer = decoded.get(run.song.id) ?? null;
    source.loop = true;

    const gain = context.createGain();
    gain.gain.setValueAtTime(0, run.start);
    gain.gain.linearRampToValueAtTime(LEVEL, run.start + fadeSeconds);
    gain.gain.setValueAtTime(LEVEL, run.end - fadeSeconds);
    gain.gain.linearRampToValueAtTime(0, run.end);

    source.connect(gain).connect(context.destination);
    source.start(run.start);
    source.stop(run.end);
  }
  return context.startRendering();
}

/**
 * The first `seconds` of `song` from its start offset, decoded.
 *
 * Navidrome transcodes the song to MP3 from the offset, which every browser decodes. The
 * download stops once it holds enough, since the stream runs to the end of the song.
 *
 * @param {BaseAudioContext} context
 * @param {SoundtrackSong} song
 * @param {number} seconds
 * @param {AbortSignal} signal
 * @returns {Promise<AudioBuffer>}
 */
async function loadSong(context, song, seconds, signal) {
  const url = inject(NAVIDROME).streamUrl(song.id, {
    offset: startOffset(song.duration),
    transcode: true,
  });
  const response = await fetch(url, { signal });
  if (!response.ok || !response.body) throw new Error(`Song ${song.id} did not stream`);

  const reader = response.body.getReader();
  /** @type {Uint8Array<ArrayBuffer>[]} */
  const chunks = [];
  let size = 0;
  const enough = Math.ceil((seconds + 1) * MP3_MAX_BYTES_PER_SECOND);
  while (size < enough) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  await reader.cancel();

  return context.decodeAudioData(await new Blob(chunks).arrayBuffer());
}
