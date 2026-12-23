# `@spectral/core`

Browser-safe, framework-independent PCM analysis. The package provides batch and chunked
STFT, magnitude and power spectrograms, decibel and Mel conversion, MFCCs, frame-wise
acoustic features, and waveform envelopes. It does not decode files or render views.

```ts
import { decibelSpectrogram, powerSpectrogram, stft } from '@spectral/core';

const samples = new Float32Array([0, 0.5, 0, -0.5]);
const pcm = {
  channels: [samples],
  frameCount: samples.length,
  precision: 'float32' as const,
  sampleRate: 48_000,
  sampleUnit: null,
};
const spectrum = stft(pcm, {
  fftSize: 4,
  windowLength: 4,
  hopSize: 2,
  window: 'hann-periodic',
  precision: 'float32',
});
const power = powerSpectrogram(spectrum);
const db = decibelSpectrogram(power, { reference: 1, floorDb: -80 });
```

`PcmSignal` holds equal-length planar Float32 or Float64 channel arrays. `validatePcm`
checks format and finite samples. `AudioSource` supplies asynchronous sample-frame reads;
`validateAudioSource` checks metadata, `snapshotAudioSource` copies metadata and binds the
provider's read method, and `hasAudioChunkShape` and `hasAudioChunkChannels` check read
coordinates and planar buffer layout without scanning sample values. `readStftBlocks` and
`stftChunks` support bounded analysis, optional abort signals, and seekable start
positions. `waveformEnvelope` reduces PCM to per-channel extrema, and
`createWaveformBucketEdges` exposes its bucket geometry.

STFT frames start at hop-spaced sample positions and pad the tail with zeros. Results are
one-sided, frame-major, unnormalized complex coefficients from DC through Nyquist;
coordinates, units, and effective settings travel with each result.
`magnitudeSpectrogram`, `powerSpectrogram`, `melSpectrogram`, `decibelSpectrogram`, and
`mfcc` build on these results. `rmsEnergy`, `spectralCentroid`, `spectralBandwidth`,
`spectralRolloff`, and `spectralFlux` produce per-frame features. Frequency conversion is
also available through `frequencyToMel` and `melToFrequency`, and `createDecibelConverter`
creates a scalar converter. Centroid, bandwidth, and rolloff preserve absolute STFT block
times. Flux requires a zero-time origin until cross-block frame state is supported.

Synchronous operations borrow their input buffers during the call and allocate result
buffers for the caller. Source reads return caller-owned buffers; keep provider data
stable while reading. Analysis computes FFTs with Float64 workspace and stores results in
the requested precision. The default result-buffer limit is 128 MiB; execution options can
set `maxOutputBytes`. Chunked analysis also limits input block sizes.

See the [core and STFT decision](../../docs/adr/core-and-stft.md),
[chunked analysis decision](../../docs/adr/chunked-stft-and-incremental-analysis.md), and
decisions for [magnitude and power](../../docs/adr/magnitude-and-power.md),
[Mel](../../docs/adr/mel-spectrogram.md), [MFCC](../../docs/adr/mfcc.md), and
[acoustic features](../../docs/adr/acoustic-features.md). Unit and numerical coverage is
in [test](test/), including cross-library references.
