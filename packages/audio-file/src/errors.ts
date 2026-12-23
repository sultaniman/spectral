/** @file Typed errors for parsing and decoding failures. */

/** Distinguishes container, encoding, and browser-decoder failures for callers. */
export type AudioFileErrorCode =
  | 'unsupported-format'
  | 'unsupported-encoding'
  | 'malformed-file'
  | 'decoder-unavailable'
  | 'decode-failed';

/** Parsing or browser decoding error with a stable diagnostic code. */
export class AudioFileError extends Error {
  readonly code: AudioFileErrorCode;

  constructor(code: AudioFileErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'AudioFileError';
    this.code = code;
  }
}
