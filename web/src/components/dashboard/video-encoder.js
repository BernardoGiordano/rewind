import { FRAME_RATE, videoFrames } from '../../models/video.js';
import { SAMPLE_RATE } from './soundtrack-mix.js';

/** @import { AudioCodec, OutputFormat, VideoCodec } from '../../../vendor/mediabunny.esm.js' */

/** How long one card takes to fade into the next, in seconds. */
const CARD_FADE_SECONDS = 0.6;

/**
 * The H.264 quantizer of a fade's frames, coarser than the 22 of a still card. Every
 * pixel changes in a fade, and at 22 its frames outgrow what players decode in time.
 */
const FADE_QUANTIZER = 34;

/**
 * A container and the encoders the browser has for it.
 *
 * @typedef {object} VideoPlan
 * @property {OutputFormat} format
 * @property {VideoCodec} video
 * @property {AudioCodec | null} audio Null when the video goes without sound.
 */

/**
 * What a video of the cards is made from.
 *
 * @typedef {object} VideoRecording
 * @property {readonly Blob[]} cards Each card as an image, in order.
 * @property {{ width: number, height: number }} size
 * @property {AudioBuffer | null} soundtrack As long as the video, or null for none.
 * @property {number} slideSeconds How long each card shows.
 */

/**
 * The container and encoders for a video of `size`.
 *
 * MP4 with H.264 and AAC plays everywhere, so it comes first. Browsers without an AAC
 * encoder get WebM with Opus. A browser that can encode no sound at all still gets a
 * silent video.
 *
 * @param {{ width: number, height: number }} size
 * @param {boolean} withSound Whether there is a soundtrack to encode.
 * @returns {Promise<VideoPlan | null>} Null when the browser can encode no video.
 */
export async function planVideo(size, withSound) {
  const mb = await import('../../../vendor/mediabunny.esm.js');
  const containers = [
    {
      format: () => new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
      video: /** @type {VideoCodec[]} */ (['avc']),
      audio: /** @type {AudioCodec[]} */ (['aac']),
    },
    {
      format: () => new mb.WebMOutputFormat(),
      video: /** @type {VideoCodec[]} */ (['vp9', 'vp8', 'av1']),
      audio: /** @type {AudioCodec[]} */ (['opus']),
    },
  ];

  const options = await Promise.all(
    containers.map(async (container) => ({
      container,
      video: await mb.getFirstEncodableVideoCodec(container.video, size),
      audio: withSound
        ? await mb.getFirstEncodableAudioCodec(container.audio, {
            numberOfChannels: 2,
            sampleRate: SAMPLE_RATE,
          })
        : null,
    })),
  );
  const chosen =
    options.find((option) => option.video && (option.audio || !withSound)) ??
    options.find((option) => option.video);
  if (!chosen?.video) return null;
  return { format: chosen.container.format(), video: chosen.video, audio: chosen.audio };
}

/**
 * Encodes the cards and their soundtrack as `plan` says.
 *
 * Only the card on screen and the one after it are decoded at a time. Each card's
 * stretch of the soundtrack goes in after its frames, so the two tracks stay interleaved.
 *
 * @param {VideoPlan} plan
 * @param {VideoRecording} recording
 * @param {(share: number) => void} progress Called with the share of frames encoded.
 * @param {AbortSignal} signal
 * @returns {Promise<Blob>}
 */
export async function encodeVideo(plan, recording, progress, signal) {
  const mb = await import('../../../vendor/mediabunny.esm.js');
  const { cards, size, soundtrack, slideSeconds } = recording;

  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas');

  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: plan.format, target });
  const video = new mb.CanvasSource(canvas, {
    codec: plan.video,
    quality: new mb.Quality('high'),
  });
  output.addVideoTrack(video, { frameRate: FRAME_RATE });
  const audio =
    plan.audio && soundtrack
      ? new mb.AudioBufferSource({ codec: plan.audio, quality: new mb.Quality('high') })
      : null;
  if (audio) output.addAudioTrack(audio);

  /** @type {(ImageBitmap | undefined)[]} */
  const bitmaps = [];
  /** @param {number} index */
  const bitmap = async (index) => {
    const blob = cards[index];
    if (!blob) return null;
    return (bitmaps[index] ??= await createImageBitmap(blob));
  };
  /**
   * Frees a card that has had all its frames and adds its stretch of the soundtrack.
   *
   * @param {number} card
   */
  const finish = async (card) => {
    bitmaps[card]?.close();
    bitmaps[card] = undefined;
    if (audio && soundtrack) await audio.add(stretch(soundtrack, card, slideSeconds));
  };

  try {
    await output.start();
    const frames = videoFrames(cards.length, slideSeconds, CARD_FADE_SECONDS);
    let current = 0;
    for (const [index, frame] of frames.entries()) {
      signal.throwIfAborted();
      if (frame.card !== current) {
        await finish(current);
        current = frame.card;
      }

      // The canvas keeps its picture while a card holds still.
      if (frame.keyFrame || frame.blend > 0) {
        const shown = await bitmap(frame.card);
        if (!shown) throw new Error(`Card ${frame.card} is missing`);
        context.globalAlpha = 1;
        context.drawImage(shown, 0, 0, size.width, size.height);
        const next = frame.blend > 0 ? await bitmap(frame.card + 1) : null;
        if (next) {
          context.globalAlpha = frame.blend;
          context.drawImage(next, 0, 0, size.width, size.height);
        }
      }

      await video.add(frame.timestamp, frame.duration, {
        keyFrame: frame.keyFrame,
        ...(frame.blend > 0 && { avc: { quantizer: FADE_QUANTIZER } }),
      });
      progress((index + 1) / frames.length);
    }
    await finish(current);

    await output.finalize();
  } catch (error) {
    if (output.state !== 'finalized') await output.cancel();
    throw error;
  } finally {
    for (const shown of bitmaps) shown?.close();
  }

  if (!target.buffer) throw new Error('The video came out empty');
  return new Blob([target.buffer], { type: plan.format.mimeType });
}

/**
 * The part of `soundtrack` under card `card`.
 *
 * @param {AudioBuffer} soundtrack
 * @param {number} card
 * @param {number} slideSeconds
 * @returns {AudioBuffer}
 */
function stretch(soundtrack, card, slideSeconds) {
  const rate = soundtrack.sampleRate;
  const start = Math.round(card * slideSeconds * rate);
  const end = Math.min(soundtrack.length, Math.round((card + 1) * slideSeconds * rate));
  const part = new AudioBuffer({
    length: end - start,
    numberOfChannels: soundtrack.numberOfChannels,
    sampleRate: rate,
  });
  for (let channel = 0; channel < soundtrack.numberOfChannels; channel++) {
    part.copyToChannel(soundtrack.getChannelData(channel).subarray(start, end), channel);
  }
  return part;
}
