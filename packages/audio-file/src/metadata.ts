/** @file Container-independent audio file metadata. */

/** Container metadata; fields unavailable for a format are null. */
export interface AudioFileMetadata {
  readonly format: 'wav' | 'mp3';
  readonly codec: 'pcm-integer' | 'pcm-float' | 'mp3';
  /** Sample rate declared by the file, in hertz. */
  readonly sampleRate: number;
  readonly channelCount: number;
  /** Source PCM bit depth when defined by the encoding. */
  readonly bitDepth: number | null;
  /** Encoded duration, when available from the parsed metadata. */
  readonly durationSeconds: number | null;
  readonly durationAccuracy: 'exact' | 'estimated' | null;
  readonly tags: {
    readonly title?: string;
    readonly artist?: string;
    readonly album?: string;
  } | null;
}
