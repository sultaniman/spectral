# `@spectrals/audio-file`

Inspect WAV and MP3 file metadata and decode audio to planar PCM in the browser. The
returned PCM is ready for `@spectrals/core` analysis.

```ts
import { decodeAudio, parseAudioMetadata } from '@spectrals/audio-file';
import { stft } from '@spectrals/core';

export async function analyzeFile(file: File, context: BaseAudioContext) {
  const bytes = await file.arrayBuffer();
  const metadata = parseAudioMetadata(bytes);
  const pcm = await decodeAudio(bytes, context);
  const spectrum = stft(pcm, {
    fftSize: 1024,
    windowLength: 1024,
    hopSize: 256,
    window: 'hann-periodic',
    precision: 'float32',
  });
  return { metadata, pcm, spectrum };
}
```

## Audio URLs

Fetch the encoded bytes and pass them to `decodeAudio`. Cross-origin servers must allow
the app's origin through CORS. This path reads the whole response into memory.

```ts
import { decodeAudio } from '@spectrals/audio-file';

export async function decodeAudioUrl(url: string | URL, context: BaseAudioContext) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Audio request failed (${response.status})`);

  return decodeAudio(await response.arrayBuffer(), context);
}
```

## Metadata

`parseAudioMetadata` accepts an `ArrayBuffer` or an array-buffer view and identifies
formats from bytes. It can run without Web Audio. Unavailable values are `null`.

- WAV metadata covers little-endian RIFF with PCM integer samples at 8, 16, 24, or 32 bits
  and IEEE float at 32 or 64 bits. It includes sample rate, channel count, bit depth, and
  duration. The parser excludes WAVE_FORMAT_EXTENSIBLE and WAV tags.
- MP3 metadata covers MPEG-1, MPEG-2, and MPEG-2.5 Layer III. It includes sample rate and
  channel count from the first frame, with title, artist, and album from ID3v1 when
  present. Bit depth and duration are unavailable. The parser skips ID3v2 and excludes
  free-format MP3.

`AudioFileError.code` identifies unsupported containers (`unsupported-format`),
unsupported encodings (`unsupported-encoding`), and malformed headers (`malformed-file`).
Browser decoding checks the audio payload separately.

## Browser decoding and memory

`getBrowserAudioCapabilities()` reports Web Audio availability and the browser's
`canPlayType` hints for WAV and MP3. Actual support depends on the browser and file
encoding. `decodeAudio` uses the context supplied by the caller and reports
`decoder-unavailable` or `decode-failed` when decoding cannot proceed.

`decodeAudio` copies the encoded input before handing it to Web Audio and returns
caller-owned Float32 channel arrays in decoded order. `pcm.sampleRate` is the decoded
buffer's rate. The metadata retains the original file rate.
[Web Audio decoding specification](https://www.w3.org/TR/webaudio/#dom-baseaudiocontext-decodeaudiodata)

The decoder reads the whole file into memory. Allow for the encoded input, its copy, the
browser's decoded buffer, and the returned PCM. `createPcmSource(pcm)` provides seekable
reads over PCM already in memory. It applies the same PCM validation and diagnostics as
`@spectrals/core` analysis. Hold its input stable for the life of the source. Each read
returns fresh channel arrays owned by the reader.

## Browser verification

Run `pnpm build`, `pnpm exec playwright install --only-shell chromium`, then
`pnpm test:browser`. Tests verify metadata, channel order, decoded rate, and STFT peaks
for a 16-bit stereo WAV and mono MPEG-1 Layer III MP3. The 44.1 kHz fixtures decode
through a 48 kHz context. They passed on Chromium headless shell 159.0.8154.6 on macOS
arm64.

The test's MP3 fixture is a generated 750 Hz tone. Recreate it with FFmpeg and
`libmp3lame`.

```sh
ffmpeg -f lavfi -i sine=frequency=750:sample_rate=44100:duration=0.25 \
  -c:a libmp3lame -b:a 64k -map_metadata -1 -write_xing 0 tests/browser/fixtures/750hz.mp3
```

See the
[audio file parsing and decoding decision](https://github.com/sultaniman/spectral/blob/main/docs/adr/audio-file-parsing-and-decoding.md),
[package tests](https://github.com/sultaniman/spectral/tree/main/packages/audio-file/test),
and [browser tests](https://github.com/sultaniman/spectral/tree/main/tests/browser) for
the supported parsing, decoding, and buffer ownership contracts.
