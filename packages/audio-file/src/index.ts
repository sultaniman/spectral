/** @file Public browser audio metadata, decoding, and PCM source APIs. */

export { decodeAudio, getBrowserAudioCapabilities } from './decode.js';
export type { BrowserAudioCapabilities } from './decode.js';
export { AudioFileError } from './errors.js';
export type { AudioFileErrorCode } from './errors.js';
export type { AudioFileMetadata } from './metadata.js';
export { parseAudioMetadata } from './parse.js';
export { createPcmSource } from './pcm-source.js';
