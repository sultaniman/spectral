# Workspace packages

## `@spectral/core`

Compute a batch STFT from decoded PCM. Add `@spectral/core` as a `workspace:*` dependency in a workspace consumer and run `pnpm build` before importing the package.

```ts
import { stft, type PcmSignal } from '@spectral/core';

const samples = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0]);
const pcm = {
  precision: 'float32',
  sampleRate: 8,
  frameCount: samples.length,
  channels: [samples],
  sampleUnit: null,
} satisfies PcmSignal;

const result = stft(pcm, {
  fftSize: 4,
  windowLength: 4,
  hopSize: 4,
  window: 'rectangular',
  precision: 'float64',
});

// Frame and bin indices start at zero. Each channel stores frames consecutively.
const frameIndex = 1;
const binIndex = 1;
const offset = frameIndex * result.shape.binCount + binIndex;
const { time, frequency } = result.axes;
const timeSeconds = time.start + frameIndex * time.step; // 0.5
const frequencyHz = frequency.start + binIndex * frequency.step; // 2
const channel = result.channels[0];
const real = channel.real[offset]; // Approximately 0
const imaginary = channel.imaginary[offset]; // -1
```

`validatePcm(signal)` checks the PCM format, channel lengths, and finite samples without copying buffers; it throws `TypeError` or `RangeError` for invalid input.

The [core and STFT decision](../docs/adr/core-and-stft.md) defines framing, buffer ownership, output limits, and numerical conventions.

### Reproduce numerical validation

The generated report records measured errors and the FFT source hash. Reports are generated locally from committed fixtures and report scripts. The fixtures were generated with Python 3.12.14 and NumPy 2.2.6. From the repository root with Python 3.12 available, run:

```sh
venv_dir=$(mktemp -d)
python3.12 -m venv "$venv_dir"
"$venv_dir/bin/python" -m pip install -r validation/python/requirements.txt
"$venv_dir/bin/python" validation/python/generate_stft_fixtures.py
pnpm exec oxfmt validation/fixtures/stft.json
pnpm test
pnpm validation:stft:report
```

### Magnitude and power spectrograms

Convert the raw STFT `result` above into scalar values.

```ts
import { magnitudeSpectrogram, powerSpectrogram } from '@spectral/core';

const magnitude = magnitudeSpectrogram(result);
const power = powerSpectrogram(result);

const magnitudeValue = magnitude.channels[0][offset];
const powerValue = power.channels[0][offset];
```

Magnitude and squared magnitude preserve the STFT coordinates, storage precision, and raw one-sided scaling. Power uses the squared input unit. Each result owns its channel arrays and metadata.

See the [numerical conventions](../docs/adr/magnitude-and-power.md). To regenerate the scalar reference fixtures and report with the pinned Python environment from above, run the following commands.

```sh
"$venv_dir/bin/python" validation/python/generate_spectrogram_fixtures.py
pnpm exec oxfmt validation/fixtures/spectrogram.json
pnpm validation:spectrogram:report
```

### Decibel conversion

Convert either scalar spectrogram to dB with an explicit reference and floor.

```ts
import { decibelSpectrogram } from '@spectral/core';

const magnitudeDb = decibelSpectrogram(magnitude, { reference: 1, floorDb: -100 });
const powerDb = decibelSpectrogram(power, { reference: 1, floorDb: -100 });
```

Magnitude uses 20 log10 and power uses 10 log10 relative to the supplied reference. Both preserve the spectrogram coordinates and storage precision, and record the source quantity, reference, source unit, and floor in `result.decibel`.

See the [decibel conventions](../docs/adr/decibel-conversion.md). To regenerate the reference fixtures and report with the pinned Python environment from above, run the following commands.

```sh
"$venv_dir/bin/python" validation/python/generate_decibel_fixtures.py
pnpm exec oxfmt validation/fixtures/decibels.json
pnpm validation:decibels:report
```

### Mel spectrograms

Project a linear power spectrogram onto triangular Mel bands. Specify the number of bands, the frequency range in hertz, the Mel scale, and the filter normalization.

```ts
import { melSpectrogram } from '@spectral/core';

const mel = melSpectrogram(power, {
  bandCount: 2,
  minFrequency: 0,
  maxFrequency: power.sampleRate / 2,
  scale: 'slaney',
  normalization: 'none',
});

const bandCenterHz = mel.axes.frequency.values[0];
const melDb = decibelSpectrogram(mel, { reference: 1, floorDb: -100 });
```

The output preserves frame timing and channel order, and records the nonuniform center frequencies, triangular filter points, and effective options. Both HTK and Slaney scales and optional Slaney area normalization are supported.

See the [Mel conventions](../docs/adr/mel-spectrogram.md). To regenerate the reference fixtures and report with the pinned Python environment from above, run the following commands.

```sh
"$venv_dir/bin/python" validation/python/generate_mel_fixtures.py
pnpm exec oxfmt validation/fixtures/mel.json
pnpm validation:mel:report
```

### Mel-frequency cepstral coefficients

Compute cepstral features from the log-Mel spectrogram using the orthonormal DCT-II. The requested count includes coefficient zero.

```ts
import { mfcc } from '@spectral/core';

const features = mfcc(melDb, { coefficientCount: 2 });
```

Each result contains one coefficient array per channel, indexed in frame-major order by `frameIndex * features.shape.coefficientCount + coefficientIndex`. The metadata records the input STFT, Mel and decibel settings and the DCT convention.

See the [MFCC conventions](../docs/adr/mfcc.md). To regenerate the reference fixtures and SciPy numerical report with the pinned Python environment from above, run the following commands.

```sh
"$venv_dir/bin/python" validation/python/generate_mfcc_fixtures.py
pnpm exec oxfmt validation/fixtures/mfcc.json
pnpm validation:mfcc:report
```

### Frame-wise acoustic features

Extract scalar time series from the magnitude and power spectrograms and decoded PCM.

```ts
import { rmsEnergy, spectralBandwidth, spectralCentroid, spectralFlux, spectralRolloff } from '@spectral/core';

const centroid = spectralCentroid(magnitude);
const bandwidth = spectralBandwidth(magnitude);
const rolloff = spectralRolloff(power, { fraction: 0.85 });
const flux = spectralFlux(magnitude);
const rms = rmsEnergy(pcm, { windowLength: 4, hopSize: 4, precision: 'float64' });
```

Each result stores one value per frame and channel. Centroid, bandwidth, and rolloff are in hertz. Flux and RMS retain the source amplitude unit. The effective settings, time coordinates, storage precision, and channel labels are available in the returned result.

See the [acoustic feature conventions](../docs/adr/acoustic-features.md). To regenerate the reference fixtures and numerical report with the pinned Python environment from above, run the following commands.

```sh
"$venv_dir/bin/python" validation/python/generate_acoustic_feature_fixtures.py
pnpm exec oxfmt validation/fixtures/acoustic-features.json
pnpm validation:acoustic-features:report
```

## `@spectral/audio-file`

Read WAV and MP3 metadata and decode files to PCM with Web Audio. [Usage and format coverage](./audio-file/README.md)

## `@spectral/visualization`

Inspect scalar STFT or Mel spectrograms, map coordinates to positions, and query values using the same operations available to future built-in renderers.

```ts
import { createFrequencyScale, createLinearScale, createSpectrogramModel } from '@spectral/visualization';

const model = createSpectrogramModel(magnitudeDb);

if (model.time.extent && model.frequency.extent) {
  const horizontal = createLinearScale(model.time.extent, { start: 0, end: 800 });
  const vertical = createFrequencyScale(model.frequency.extent, { start: 400, end: 0 }, 'linear');

  const hit = model.query(0, horizontal.fromPosition(160), vertical.fromPosition(200));
}
```

The model borrows the original spectrogram, so custom visuals can access `model.result` without copying value buffers. Each axis exposes coordinates, cell bounds, and coordinate lookup. Frequency mappings support linear, logarithmic, and HTK or Slaney Mel display scales. Logarithmic views require a positive domain minimum.

See the [visualization model design](../docs/adr/visualization-coordinate-model.md) for ownership, boundary rules, and scale behavior.

### Viewport navigation

Use the model's axis extents to establish navigation bounds. Zoom and pan return new time and frequency ranges, which can be stored in application state and passed to the shared coordinate and visibility calculations.

```ts
import { createViewportModel } from '@spectral/visualization';

const navigation = createViewportModel(model, { frequencyScale: 'linear' });

if (navigation) {
  const zoomed = navigation.zoom(navigation.bounds, { time: { factor: 2, anchor: 0.25 } });
  const viewport = navigation.pan(zoomed, { time: 0.15 });
  const { frames, bins } = navigation.visibleRanges(viewport);
  const scales = navigation.scales(viewport, {
    time: { start: 0, end: 800 },
    frequency: { start: 400, end: 0 },
  });
}
```

For logarithmic views whose source contains DC, set an explicit positive `frequencyBounds.min`. The [viewport design](../docs/adr/viewport-navigation.md) describes transformed-space navigation, clamping, and visible cell ranges.

### Intensity and color mapping

Specify a display range in the units of the stored result, or map raw magnitude or power to dB with an explicit reference. Color maps can be sampled directly or converted to a shared RGBA lookup table.

```ts
import { createColorMap, createDecibelRange, createIntensityMapper, lookupColorIndex } from '@spectral/visualization';

const mapper = createIntensityMapper({ mode: 'stored', range: createDecibelRange(0, 80) });
const palette = createColorMap('viridis');
const color = palette.sample(mapper.toIntensity(-40));

const table = palette.createLookupTable(256);
const index = lookupColorIndex(mapper.toIntensity(-40), 256);
const rgba = table.subarray(index * 4, index * 4 + 4);
```

The display range remains explicit and consistent across views, channels, and renderers. See the [color mapping conventions](../docs/adr/intensity-and-color-mapping.md) for the raw-to-dB mapper, interpolation, and lookup table semantics.
