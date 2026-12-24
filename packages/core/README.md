# @spectrals/core

Install with `pnpm add @spectrals/core`.

Compute spectrograms, waveform envelopes, and acoustic features from decoded audio samples
or an `AudioSource`. Core analysis works without the DOM.

From the repository root, build and run the
[headless example](https://github.com/sultaniman/spectral/blob/main/packages/core/examples/headless.ts).
Its STFT peak should be at 1,000 Hz.

```sh
pnpm --filter @spectrals/core build
node --import tsx packages/core/examples/headless.ts
```

## Compute a power spectrogram

A `PcmSignal` holds one array per channel. All channels use the same precision and contain
`frameCount` samples each. `sampleRate` is in hertz. Use `sampleUnit: null` when the
samples have no declared unit.

```ts
import { powerSpectrogram, stft, type PcmSignal } from '@spectrals/core';

const samples = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0]);
const pcm = {
  channels: [samples],
  frameCount: samples.length,
  sampleRate: 8,
  sampleUnit: null,
  precision: 'float32',
} satisfies PcmSignal;

const spectrum = stft(pcm, {
  fftSize: 4,
  windowLength: 4,
  hopSize: 4,
  window: 'rectangular',
  precision: 'float64',
});
const power = powerSpectrogram(spectrum);

const frame = 1;
const bin = 1;
const offset = frame * power.shape.binCount + bin;
const timeSeconds = power.axes.time.start + frame * power.axes.time.step; // 0.5
const frequencyHz = power.axes.frequency.start + bin * power.axes.frequency.step; // 2
const value = power.channels[0][offset]; // 1
```

Each result channel stores one frame after another. STFT channels store separate `real`
and `imaginary` arrays. Scalar spectrograms store one array per channel. `fftSize / 2 + 1`
bins cover frequencies from DC to Nyquist. Frames start at successive hop positions, and
the final window is padded with zeros when needed. The FFT uses Float64 working buffers
and stores the result in the requested precision. The default result limit is 128 MiB. To
change it, pass `{ maxOutputBytes }` as the third argument to `stft`. See the
[STFT conventions](https://github.com/sultaniman/spectral/blob/main/docs/adr/core-and-stft.md).

## Convert power to Mel bands or decibels

```ts
import { decibelSpectrogram, melSpectrogram, mfcc } from '@spectrals/core';

const mel = melSpectrogram(power, {
  bandCount: 2,
  minFrequency: 0,
  maxFrequency: power.sampleRate / 2,
  scale: 'slaney',
  normalization: 'none',
});
const melDb = decibelSpectrogram(mel, { reference: 1, floorDb: -80 });
const coefficients = mfcc(melDb, { coefficientCount: 2 });
```

Read a Mel band's center in hertz from `mel.axes.frequency.values[band]`. MFCCs include
coefficient zero and store `coefficientCount` values per frame. Use `decibelSpectrogram`
with raw magnitude or FFT power too. It uses 20 log10 for magnitude and 10 log10 for
power. The result records the reference and floor. Choose a reference that matches your
measurement. See the
[decibel](https://github.com/sultaniman/spectral/blob/main/docs/adr/decibel-conversion.md),
[Mel](https://github.com/sultaniman/spectral/blob/main/docs/adr/mel-spectrogram.md), and
[MFCC](https://github.com/sultaniman/spectral/blob/main/docs/adr/mfcc.md) conventions.

## Extract one feature per frame

| I want to measure                                | Call                                                   | Output      |
| ------------------------------------------------ | ------------------------------------------------------ | ----------- |
| Where the spectrum is centered                   | `spectralCentroid(magnitude)`                          | Hz          |
| How far the spectrum spreads from its center     | `spectralBandwidth(magnitude)`                         | Hz          |
| Where a fraction of the frame's power is reached | `spectralRolloff(power, { fraction: 0.85 })`           | Hz          |
| How much magnitude changes from frame to frame   | `spectralFlux(magnitude)`                              | Sample unit |
| RMS amplitude                                    | `rmsEnergy(pcm, { windowLength, hopSize, precision })` | Sample unit |

Create `magnitude` with `magnitudeSpectrogram(spectrum)`. Centroid, bandwidth, and rolloff
preserve the absolute start times of STFT blocks. Flux requires a result with time
starting at zero. Use `waveformEnvelope(pcm, { bucketCount })` for per-channel minimum and
maximum values suitable for plotting.
[Acoustic feature conventions](https://github.com/sultaniman/spectral/blob/main/docs/adr/acoustic-features.md)

## Read large sources in chunks

Use `stftChunks(source, settings, { framesPerChunk, maxReadFrames, signal })` with an
`AudioSource` whose asynchronous `read` method returns PCM by sample-frame range. Each
yielded block has an absolute analysis-frame start and an STFT result. `readStftBlocks`
exposes the aligned PCM blocks if you supply your own analysis. See
[chunked STFT](https://github.com/sultaniman/spectral/blob/main/docs/adr/chunked-stft-and-incremental-analysis.md)
and
[worker examples](https://github.com/sultaniman/spectral/blob/main/packages/workers/README.md#analyze-a-source-in-chunks).

Keep input buffers stable during analysis. A synchronous transform borrows its input and
returns fresh arrays. Source reads return fresh arrays owned by the caller. `validatePcm`
checks metadata, array lengths, and sample values. `validateAudioSource` checks provider
metadata. `snapshotAudioSource` copies that metadata and binds its reader.

[Numerical validation and reports](https://github.com/sultaniman/spectral/blob/main/docs/development.md#reproduce-numerical-results)
describe how to rerun the comparisons.
