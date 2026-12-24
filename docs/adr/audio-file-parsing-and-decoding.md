# Audio file parsing and decoding

**Status** Accepted.

## Decision

Use the private `@spectrals/audio-file` package for byte-level WAV and MP3 metadata,
browser-native whole-file decoding, and seekable access to decoded PCM. Keep parsing
independent of transforms and Web Audio. Reuse the PCM contracts and validator from
`@spectrals/core`.

## Context

File metadata describes the encoded source. Browser decoding can resample it to a
different rate, so file metadata alone cannot define the analysis coordinates. Browser
codec availability also varies by environment and file.

## Consequences

- `parseAudioMetadata` identifies supported formats from an `ArrayBuffer` or view. WAV
  parsing supports little-endian RIFF integer PCM (8/16/24/32-bit) and IEEE float
  (32/64-bit) with exact duration. WAVE_FORMAT_EXTENSIBLE and WAV tags are outside the
  current parser coverage.
- MP3 parsing supports MPEG-1, MPEG-2 and MPEG-2.5 Layer III. It reads sample rate and
  channel count from the first frame and ID3v1 title, artist and album when present. It
  skips ID3v2 and excludes free-format frames. Duration and source bit depth are
  unavailable from this parser. Unavailable fields are `null`.
- Distinguish unsupported container, unsupported encoding, malformed input, decoder
  unavailable, and decoder failed errors. Browser media support hints are advisory; the
  actual decoder checks the payload.
- The caller supplies the Web Audio context. `decodeAudio` copies the encoded input before
  decoding and copies decoded Float32 channel data into caller-owned arrays. The PCM
  sample rate is the decoded buffer rate; parsed metadata retains the original file rate.
- Whole-file decoding can hold encoded bytes, their copy, the browser's decoded buffer,
  and returned PCM simultaneously. `createPcmSource` borrows stable in-memory PCM and
  returns fresh arrays on range reads. It provides seekability over decoded memory, with
  no bounded-memory file-decoding guarantee.

## Reference and verification

[Audio-file package usage](../../packages/audio-file/README.md) records format coverage
and memory behavior. Parsing follows the
[RIFF layout](https://learn.microsoft.com/en-us/windows/win32/xaudio2/resource-interchange-file-format--riff-),
[WAVEFORMATEX](https://learn.microsoft.com/en-us/windows/win32/api/mmreg/ns-mmreg-waveformatex),
[MPEG-1 audio](https://www.iso.org/standard/22412.html),
[MPEG-2 audio](https://www.iso.org/standard/26797.html),
[ID3v2](https://id3.org/id3v2.4.0-structure), and [ID3v1](https://id3.org/ID3v1)
conventions for supported fields.
[Web Audio decoding](https://webaudio.github.io/web-audio-api/#dom-baseaudiocontext-decodeaudiodata)
defines browser decoding and resampling.

Package tests cover malformed headers, format support, source read ranges, cancellation,
and ownership. The Chromium integration loads 44.1 kHz stereo WAV and mono MP3, decodes
through a 48 kHz context, and verifies metadata, decoded PCM, and analysis frequencies.
