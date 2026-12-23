/** @file MPEG Layer III and ID3 metadata parsing. */

import { readIdentifier } from './binary.js';
import { AudioFileError } from './errors.js';
import type { AudioFileMetadata } from './metadata.js';

// MPEG frame header layout (ISO/IEC 11172-3 and ISO/IEC 13818-3).
// https://www.iso.org/standard/22412.html
// https://www.iso.org/standard/26797.html
const FRAME_SYNC_MASK = 0xffe0;
const FRAME_HEADER_BYTES = 4;
const FRAME_SYNC_BYTES = 2;
const FRAME_VERSION_LAYER_OFFSET = 1;
const FRAME_BITRATE_SAMPLE_RATE_OFFSET = 2;
const FRAME_MODE_EMPHASIS_OFFSET = 3;

const MPEG_VERSION_SHIFT = 3;
const MPEG_LAYER_SHIFT = 1;
const MPEG_BITRATE_SHIFT = 4;
const MPEG_SAMPLE_RATE_SHIFT = 2;
const MPEG_PADDING_SHIFT = 1;
const MPEG_CHANNEL_MODE_SHIFT = 6;
const MPEG_TWO_BIT_MASK = 0b11;
const MPEG_PADDING_MASK = 0b1;

// Encoded MPEG header field values.
const MPEG1 = 3;
const MPEG2 = 2;
const MPEG2_5 = 0;
const LAYER_III = 1;
const MPEG_RESERVED_VERSION = 1;
const MPEG_RESERVED_LAYER = 0;
const MPEG_RESERVED_BITRATE_INDEX = 15;
const MPEG_RESERVED_SAMPLE_RATE_INDEX = 3;
const MPEG_RESERVED_EMPHASIS = 2;
const MPEG_FREE_BITRATE_INDEX = 0;
const MPEG_MONO_CHANNEL_MODE = 3;

// Sample-rate and frame-duration conventions for MPEG Layer III.
const MPEG2_SAMPLE_RATE_DIVISOR = 2;
const MPEG2_5_SAMPLE_RATE_DIVISOR = 4;
const MPEG1_LAYER_III_SAMPLES = 1152;
const MPEG2_LAYER_III_SAMPLES = 576;
const MPEG1_SAMPLE_RATES = [44_100, 48_000, 32_000];
const MPEG1_BITRATES_KBPS = [
  0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320,
];
const MPEG2_BITRATES_KBPS = [
  0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160,
];

// ID3v2 header layout and supported versions: https://id3.org/id3v2.4.0-structure
const TAG_ID_BYTES = 3;
const ID3V2_HEADER_BYTES = 10;
const ID3V2_VERSION_OFFSET = 3;
const ID3V2_REVISION_OFFSET = 4;
const ID3V2_FLAGS_OFFSET = 5;
const ID3V2_SIZE_OFFSET = 6;
const ID3V2_MIN_VERSION = 2;
const ID3V2_MAX_VERSION = 4;
const ID3V2_INVALID_REVISION = 0xff;
const ID3V2_SYNCHSAFE_BASE = 0x80;
const ID3V2_FOOTER_VERSION = 4;
const ID3V2_FOOTER_FLAG = 0x10;

// ID3v1 trailer layout: https://id3.org/ID3v1
const ID3V1_TAG_BYTES = 128;
const ID3V1_FIELD_BYTES = 30;
const ID3V1_TITLE_OFFSET = 3;
const ID3V1_ARTIST_OFFSET = 33;
const ID3V1_ALBUM_OFFSET = 63;

const BITS_PER_BYTE = 8;
const BITS_PER_KILOBIT = 1000;

/** Report a malformed or truncated MP3 using the public error code. */
function invalidMp3(): never {
  throw new AudioFileError('malformed-file', 'Invalid or truncated MP3 file');
}

/** Check for the ID3v2 tag prefix before reading its header. */
function hasId3v2Header(bytes: DataView): boolean {
  return (
    bytes.byteLength >= TAG_ID_BYTES && readIdentifier(bytes, 0, TAG_ID_BYTES) === 'ID3'
  );
}

/** Check the MPEG sync bits without reading past the available bytes. */
function hasFrameSync(bytes: DataView, offset: number): boolean {
  // MPEG frame headers begin with eleven set bits in big-endian order.
  return (
    offset + FRAME_SYNC_BYTES <= bytes.byteLength &&
    (bytes.getUint16(offset) & FRAME_SYNC_MASK) === FRAME_SYNC_MASK
  );
}

/** Recognize an ID3 header or MPEG frame sync prefix. */
export function hasMp3Signature(bytes: DataView): boolean {
  return hasId3v2Header(bytes) || hasFrameSync(bytes, 0);
}

/** Skip a valid ID3v2 tag to locate the first MPEG frame. */
function firstFrameOffset(bytes: DataView): number {
  if (!hasId3v2Header(bytes)) return 0;

  if (bytes.byteLength < ID3V2_HEADER_BYTES) invalidMp3();

  const version = bytes.getUint8(ID3V2_VERSION_OFFSET);
  const revision = bytes.getUint8(ID3V2_REVISION_OFFSET);
  const flags = bytes.getUint8(ID3V2_FLAGS_OFFSET);
  if (
    version < ID3V2_MIN_VERSION ||
    version > ID3V2_MAX_VERSION ||
    revision === ID3V2_INVALID_REVISION
  )
    invalidMp3();

  // ID3v2 uses a synchsafe size with seven payload bits per byte to avoid false MPEG sync words.
  let tagSize = 0;
  for (let offset = ID3V2_SIZE_OFFSET; offset < ID3V2_HEADER_BYTES; offset++) {
    const byte = bytes.getUint8(offset);
    if (byte >= ID3V2_SYNCHSAFE_BASE) invalidMp3();
    tagSize = tagSize * ID3V2_SYNCHSAFE_BASE + byte;
  }

  // The declared size excludes the header and the optional ID3v2.4 footer.
  const footerBytes =
    version === ID3V2_FOOTER_VERSION && (flags & ID3V2_FOOTER_FLAG) !== 0
      ? ID3V2_HEADER_BYTES
      : 0;
  return ID3V2_HEADER_BYTES + tagSize + footerBytes;
}

/** Validate MPEG Layer III fields and derive sample rate, channels, and frame length. */
function readFrameHeader(
  bytes: DataView,
  offset: number,
): { frameLength: number; sampleRate: number; channelCount: number } {
  if (offset + FRAME_HEADER_BYTES > bytes.byteLength || !hasFrameSync(bytes, offset))
    invalidMp3();

  const versionAndLayer = bytes.getUint8(offset + FRAME_VERSION_LAYER_OFFSET);
  const bitrateAndRate = bytes.getUint8(offset + FRAME_BITRATE_SAMPLE_RATE_OFFSET);
  const modeAndEmphasis = bytes.getUint8(offset + FRAME_MODE_EMPHASIS_OFFSET);

  // Decode the packed indices and reject reserved MPEG header fields before table lookup.
  const version = (versionAndLayer >> MPEG_VERSION_SHIFT) & MPEG_TWO_BIT_MASK;
  const layer = (versionAndLayer >> MPEG_LAYER_SHIFT) & MPEG_TWO_BIT_MASK;
  const bitrateIndex = bitrateAndRate >> MPEG_BITRATE_SHIFT;
  const sampleRateIndex = (bitrateAndRate >> MPEG_SAMPLE_RATE_SHIFT) & MPEG_TWO_BIT_MASK;
  const emphasis = modeAndEmphasis & MPEG_TWO_BIT_MASK;
  if (
    version === MPEG_RESERVED_VERSION ||
    layer === MPEG_RESERVED_LAYER ||
    bitrateIndex === MPEG_RESERVED_BITRATE_INDEX ||
    sampleRateIndex === MPEG_RESERVED_SAMPLE_RATE_INDEX ||
    emphasis === MPEG_RESERVED_EMPHASIS
  ) {
    invalidMp3();
  }

  // Free-format bitrate index zero requires additional frame inspection.
  if (layer !== LAYER_III || bitrateIndex === MPEG_FREE_BITRATE_INDEX) {
    throw new AudioFileError('unsupported-encoding', 'Unsupported MPEG audio encoding');
  }

  // MPEG-2 and MPEG-2.5 use half and quarter of the MPEG-1 sample rates.
  let sampleRate = MPEG1_SAMPLE_RATES[sampleRateIndex];
  if (version === MPEG2) sampleRate /= MPEG2_SAMPLE_RATE_DIVISOR;
  if (version === MPEG2_5) sampleRate /= MPEG2_5_SAMPLE_RATE_DIVISOR;

  // Layer III frames carry 1152 samples in MPEG-1 and 576 in the lower-rate versions.
  const sampleCount =
    version === MPEG1 ? MPEG1_LAYER_III_SAMPLES : MPEG2_LAYER_III_SAMPLES;
  const bitrates = version === MPEG1 ? MPEG1_BITRATES_KBPS : MPEG2_BITRATES_KBPS;
  const bitsPerSecond = bitrates[bitrateIndex] * BITS_PER_KILOBIT;
  const paddingBytes = (bitrateAndRate >> MPEG_PADDING_SHIFT) & MPEG_PADDING_MASK;

  // Convert the frame duration and bitrate to whole bytes, then include its padding slot.
  const frameLength =
    Math.floor(((sampleCount / BITS_PER_BYTE) * bitsPerSecond) / sampleRate) +
    paddingBytes;
  const channelCount =
    modeAndEmphasis >> MPEG_CHANNEL_MODE_SHIFT === MPEG_MONO_CHANNEL_MODE ? 1 : 2;
  return { frameLength, sampleRate, channelCount };
}

/** Read a padded ID3v1 text field. */
function readId3v1Field(bytes: DataView, start: number): string {
  let value = '';
  for (let offset = start; offset < start + ID3V1_FIELD_BYTES; offset++) {
    const byte = bytes.getUint8(offset);
    if (byte === 0) break;
    value += String.fromCharCode(byte);
  }

  return value.trim();
}

/** Extract supported ID3v1 trailer fields when present. */
function readId3v1Tags(bytes: DataView, offset: number): AudioFileMetadata['tags'] {
  // The fixed-width ID3v1 trailer begins with TAG followed by three 30-byte text fields.
  const title = readId3v1Field(bytes, offset + ID3V1_TITLE_OFFSET);
  const artist = readId3v1Field(bytes, offset + ID3V1_ARTIST_OFFSET);
  const album = readId3v1Field(bytes, offset + ID3V1_ALBUM_OFFSET);

  if (!title && !artist && !album) return null;

  return {
    ...(title && { title }),
    ...(artist && { artist }),
    ...(album && { album }),
  };
}

/** Read the first MPEG Layer III frame without decoding audio. */
export function parseMp3Metadata(bytes: DataView): AudioFileMetadata {
  const frameOffset = firstFrameOffset(bytes);
  const { frameLength, sampleRate, channelCount } = readFrameHeader(bytes, frameOffset);

  const tagOffset = bytes.byteLength - ID3V1_TAG_BYTES;
  const hasId3v1Tag =
    tagOffset >= frameOffset && readIdentifier(bytes, tagOffset, TAG_ID_BYTES) === 'TAG';
  const audioEnd = hasId3v1Tag ? tagOffset : bytes.byteLength;
  if (frameOffset + frameLength > audioEnd) invalidMp3();

  // Variable bitrate and encoded padding make the first frame insufficient for file duration.
  return {
    format: 'mp3',
    codec: 'mp3',
    sampleRate,
    channelCount,
    bitDepth: null,
    durationSeconds: null,
    durationAccuracy: null,
    tags: hasId3v1Tag ? readId3v1Tags(bytes, tagOffset) : null,
  };
}
