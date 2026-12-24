/**
 * The part of Mediabunny 1.66.8 the video export calls. The module beside this file is
 * the package's own minified ESM build, `dist/bundles/mediabunny.min.mjs`, copied
 * unchanged. MPL-2.0 licensed, see its header. The source is at
 * https://github.com/Vanilagy/mediabunny and in the `mediabunny` npm package.
 */

export type VideoCodec = 'avc' | 'hevc' | 'vp9' | 'av1' | 'vp8' | 'prores';

export type AudioCodec = 'aac' | 'opus' | 'mp3' | 'vorbis' | 'flac';

export type QualityLevel = 'very-low' | 'low' | 'medium' | 'high' | 'very-high';

export class Quality {
  constructor(level: QualityLevel);
}

export abstract class OutputFormat {
  /** With its leading dot, such as `.mp4`. */
  get fileExtension(): string;
  get mimeType(): string;
}

export class Mp4OutputFormat extends OutputFormat {
  constructor(options?: { fastStart?: false | 'in-memory' | 'reserve' | 'fragmented' });
}

export class WebMOutputFormat extends OutputFormat {
  constructor();
}

export abstract class Target {}

export class BufferTarget extends Target {
  /** Null until the output is finalized. */
  buffer: ArrayBuffer | null;
  constructor();
}

export abstract class VideoSource {}

export abstract class AudioSource {}

export class CanvasSource extends VideoSource {
  constructor(
    canvas: HTMLCanvasElement | OffscreenCanvas,
    config: { codec: VideoCodec; quality: Quality; keyFrameInterval?: number },
  );
  /**
   * Encodes the canvas as it is now. Times are in seconds. Await it for backpressure.
   * An encoder ignores the options of other codecs.
   */
  add(
    timestamp: number,
    duration?: number,
    options?: { keyFrame?: boolean; avc?: { quantizer: number } },
  ): Promise<void>;
}

export class AudioBufferSource extends AudioSource {
  constructor(config: { codec: AudioCodec; quality: Quality });
  /** Encodes `buffer` right after the previous one. Await it for backpressure. */
  add(buffer: AudioBuffer): Promise<void>;
}

export class Output<F extends OutputFormat = OutputFormat, T extends Target = Target> {
  readonly format: F;
  readonly target: T;
  state: 'pending' | 'started' | 'canceled' | 'finalizing' | 'finalized';
  constructor(options: { format: F; target: T });
  /** `frameRate` snaps every timestamp to it and tells the encoder what to expect. */
  addVideoTrack(source: VideoSource, metadata?: { frameRate?: number }): unknown;
  addAudioTrack(source: AudioSource): unknown;
  start(): Promise<void>;
  finalize(): Promise<void>;
  cancel(): Promise<void>;
}

export function getFirstEncodableVideoCodec(
  codecs: VideoCodec[],
  options?: { width?: number; height?: number },
): Promise<VideoCodec | null>;

export function getFirstEncodableAudioCodec(
  codecs: AudioCodec[],
  options?: { numberOfChannels?: number; sampleRate?: number },
): Promise<AudioCodec | null>;
