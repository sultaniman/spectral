# Workspace packages

Each package has a local README covering its purpose, public API, usage, and important
ownership or implementation conventions.

- [Core](core/README.md)
- [Audio file](audio-file/README.md)
- [Visualization](visualization/README.md)
- [Canvas renderer](render-canvas/README.md)
- [SVG renderer](render-svg/README.md)
- [Annotations](annotations/README.md)
- [Controller](controller/README.md)
- [Audio player](player/README.md)
- [Viewer](viewer/README.md)
- [Workers](workers/README.md)
- [React bindings](react/README.md)
- [Solid bindings](solid/README.md)

## `@spectral/core`

Compute a batch STFT from decoded PCM. Add `@spectral/core` as a `workspace:*` dependency
in a workspace consumer and run `pnpm build` before importing the package.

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

`validatePcm(signal)` checks the PCM format, channel lengths, and finite samples without
copying buffers; it throws `TypeError` or `RangeError` for invalid input.

The [core and STFT decision](../docs/adr/core-and-stft.md) defines framing, buffer
ownership, output limits, and numerical conventions.

### Reproduce numerical validation

The generated report records measured errors and the FFT source hash. Reports are
generated locally from committed fixtures and report scripts. The fixtures were generated
with Python 3.12.14 and NumPy 2.2.6. From the repository root with Python 3.12 available,
run:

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

Magnitude and squared magnitude preserve the STFT coordinates, storage precision, and raw
one-sided scaling. Power uses the squared input unit. Each result owns its channel arrays
and metadata.

See the [numerical conventions](../docs/adr/magnitude-and-power.md). To regenerate the
scalar reference fixtures and report with the pinned Python environment from above, run
the following commands.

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

Magnitude uses 20 log10 and power uses 10 log10 relative to the supplied reference. Both
preserve the spectrogram coordinates and storage precision, and record the source
quantity, reference, source unit, and floor in `result.decibel`.

See the [decibel conventions](../docs/adr/decibel-conversion.md). To regenerate the
reference fixtures and report with the pinned Python environment from above, run the
following commands.

```sh
"$venv_dir/bin/python" validation/python/generate_decibel_fixtures.py
pnpm exec oxfmt validation/fixtures/decibels.json
pnpm validation:decibels:report
```

### Mel spectrograms

Project a linear power spectrogram onto triangular Mel bands. Specify the number of bands,
the frequency range in hertz, the Mel scale, and the filter normalization.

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

The output preserves frame timing and channel order, and records the nonuniform center
frequencies, triangular filter points, and effective options. Both HTK and Slaney scales
and optional Slaney area normalization are supported.

See the [Mel conventions](../docs/adr/mel-spectrogram.md). To regenerate the reference
fixtures and report with the pinned Python environment from above, run the following
commands.

```sh
"$venv_dir/bin/python" validation/python/generate_mel_fixtures.py
pnpm exec oxfmt validation/fixtures/mel.json
pnpm validation:mel:report
```

### Mel-frequency cepstral coefficients

Compute cepstral features from the log-Mel spectrogram using the orthonormal DCT-II. The
requested count includes coefficient zero.

```ts
import { mfcc } from '@spectral/core';

const features = mfcc(melDb, { coefficientCount: 2 });
```

Each result contains one coefficient array per channel, indexed in frame-major order by
`frameIndex * features.shape.coefficientCount + coefficientIndex`. The metadata records
the input STFT, Mel and decibel settings and the DCT convention.

See the [MFCC conventions](../docs/adr/mfcc.md). To regenerate the reference fixtures and
SciPy numerical report with the pinned Python environment from above, run the following
commands.

```sh
"$venv_dir/bin/python" validation/python/generate_mfcc_fixtures.py
pnpm exec oxfmt validation/fixtures/mfcc.json
pnpm validation:mfcc:report
```

### Frame-wise acoustic features

Extract scalar time series from the magnitude and power spectrograms and decoded PCM.

```ts
import {
  rmsEnergy,
  spectralBandwidth,
  spectralCentroid,
  spectralFlux,
  spectralRolloff,
} from '@spectral/core';

const centroid = spectralCentroid(magnitude);
const bandwidth = spectralBandwidth(magnitude);
const rolloff = spectralRolloff(power, { fraction: 0.85 });
const flux = spectralFlux(magnitude);
const rms = rmsEnergy(pcm, { windowLength: 4, hopSize: 4, precision: 'float64' });
```

Each result stores one value per frame and channel. Centroid, bandwidth, and rolloff are
in hertz. Flux and RMS retain the source amplitude unit. The effective settings, time
coordinates, storage precision, and channel labels are available in the returned result.

See the [acoustic feature conventions](../docs/adr/acoustic-features.md). To regenerate
the reference fixtures and numerical report with the pinned Python environment from above,
run the following commands.

```sh
"$venv_dir/bin/python" validation/python/generate_acoustic_feature_fixtures.py
pnpm exec oxfmt validation/fixtures/acoustic-features.json
pnpm validation:acoustic-features:report
```

### Cross-library and real-audio validation

The public analysis pipeline is also compared against pinned librosa and SciPy reference
values using deterministic signals and
[licensed recording excerpts](../validation/audio/README.md). See the
[validation decision](../docs/adr/cross-library-and-real-audio-validation.md) for the
corresponding numerical conventions and provenance.

Run the comparison tests and regenerate their numerical report from the committed
fixtures:

```sh
pnpm validation:cross-library:report
```

To regenerate the reference data with the pinned Python environment from above:

```sh
"$venv_dir/bin/python" validation/python/generate_cross_library_fixtures.py
pnpm exec oxfmt validation/fixtures/cross-library.json
pnpm validation:cross-library:report
```

## `@spectral/audio-file`

Read WAV and MP3 metadata and decode files to PCM with Web Audio.
[Usage and format coverage](./audio-file/README.md)

## `@spectral/visualization`

Inspect scalar STFT or Mel spectrograms, map coordinates to positions, and query values
using the same operations available to future built-in renderers.

```ts
import {
  createFrequencyScale,
  createLinearScale,
  createSpectrogramModel,
} from '@spectral/visualization';

const model = createSpectrogramModel(magnitudeDb);

if (model.time.extent && model.frequency.extent) {
  const horizontal = createLinearScale(model.time.extent, { start: 0, end: 800 });
  const vertical = createFrequencyScale(
    model.frequency.extent,
    { start: 400, end: 0 },
    'linear',
  );

  const hit = model.query(0, horizontal.fromPosition(160), vertical.fromPosition(200));
}
```

The model borrows the original spectrogram, so custom visuals can access `model.result`
without copying value buffers. Each axis exposes coordinates, cell bounds, and coordinate
lookup. Frequency mappings support linear, logarithmic, and HTK or Slaney Mel display
scales. Logarithmic views require a positive domain minimum.

See the [visualization model design](../docs/adr/visualization-coordinate-model.md) for
ownership, boundary rules, and scale behavior.

### Viewport navigation

Use the model's axis extents to establish navigation bounds. Zoom and pan return new time
and frequency ranges, which can be stored in application state and passed to the shared
coordinate and visibility calculations.

```ts
import { createViewportModel } from '@spectral/visualization';

const navigation = createViewportModel(model, { frequencyScale: 'linear' });

if (navigation) {
  const zoomed = navigation.zoom(navigation.bounds, {
    time: { factor: 2, anchor: 0.25 },
  });
  const viewport = navigation.pan(zoomed, { time: 0.15 });
  const { frames, bins } = navigation.visibleRanges(viewport);
  const scales = navigation.scales(viewport, {
    time: { start: 0, end: 800 },
    frequency: { start: 400, end: 0 },
  });
}
```

For logarithmic views whose source contains DC, set an explicit positive
`frequencyBounds.min`. The [viewport design](../docs/adr/viewport-navigation.md) describes
transformed-space navigation, clamping, and visible cell ranges.

### Intensity and color mapping

Specify a display range in the units of the stored result, or map raw magnitude or power
to dB with an explicit reference. Color maps can be sampled directly or converted to a
shared RGBA lookup table.

```ts
import {
  createColorMap,
  createDecibelRange,
  createIntensityMapper,
  lookupColorIndex,
} from '@spectral/visualization';

const mapper = createIntensityMapper({
  mode: 'stored',
  range: createDecibelRange(0, 80),
});
const palette = createColorMap('viridis');
const color = palette.sample(mapper.toIntensity(-40));

const table = palette.createLookupTable(256);
const index = lookupColorIndex(mapper.toIntensity(-40), 256);
const rgba = table.subarray(index * 4, index * 4 + 4);
```

The display range remains explicit and consistent across views, channels, and renderers.
See the [color mapping conventions](../docs/adr/intensity-and-color-mapping.md) for the
raw-to-dB mapper, interpolation, and lookup table semantics.

## `@spectral/render-canvas`

Draw a scalar spectrogram using the shared coordinate, viewport, intensity, and color
APIs. Give the canvas its CSS size through application layout, then resize the backing
bitmap for the device pixel ratio.

```ts
import { drawSpectrogram, resizeCanvas } from '@spectral/render-canvas';
import {
  createColorMap,
  createDecibelRange,
  createIntensityMapper,
  createViewportModel,
} from '@spectral/visualization';

const navigation = createViewportModel(model, { frequencyScale: 'linear' });
const ctx = canvas.getContext('2d', { colorSpace: 'srgb', alpha: true });

if (ctx) {
  const { width, height } = canvas.getBoundingClientRect();
  resizeCanvas(canvas, {
    cssWidth: width,
    cssHeight: height,
    devicePixelRatio: window.devicePixelRatio,
  });

  drawSpectrogram(ctx, {
    model,
    viewportModel: navigation,
    viewport: navigation?.bounds,
    channelIndex: 0,
    intensity: createIntensityMapper({
      mode: 'stored',
      range: createDecibelRange(0, 80),
    }),
    colorMap: createColorMap('viridis'),
  });
}
```

Repeat the resize operation when the CSS size or device pixel ratio changes, and draw with
the current viewport whenever the view changes. The renderer samples actual backing-pixel
centers using the shared data model. See the
[Canvas2D rasterization decision](../docs/adr/canvas2d-spectrogram-renderer.md) for
sizing, output budget, color mapping, and sampling conventions.

Create an optional persistent cache with `createSpectrogramRasterCache()` and pass it as
`rasterCache` to each `drawSpectrogram` call. The default cache retains at most 16 MiB of
packed columns and 4,096 entries. Use `getSnapshot()` for counters and `clear()` when
releasing the view's analysis resources. The built-in browser viewer manages its cache
automatically. See the [raster caching decision](../docs/adr/canvas2d-raster-cache.md).

## `@spectral/render-svg`

Draw a rounded-bar waveform into a dedicated SVG element. Pass the same time range as the
spectrogram to align the views. Choose a bucket count from the display width to control
bar density.

```ts
import { waveformEnvelope, type PcmSignal } from '@spectral/core';
import { drawWaveform } from '@spectral/render-svg';
import { waveformFrameRange, type NumericRange } from '@spectral/visualization';

function renderWaveform(svg: SVGSVGElement, pcm: PcmSignal, timeSeconds: NumericRange) {
  const { width, height } = svg.getBoundingClientRect();
  const bucketCount = Math.max(1, Math.ceil(width / 12));
  const frames = waveformFrameRange(pcm, timeSeconds);
  const envelope = waveformEnvelope(pcm, { ...frames, bucketCount });

  drawWaveform(svg, {
    envelope,
    timeSeconds,
    width,
    height,
    channelIndex: 0,
    amplitudeLimit: 1,
  });
}
```

This example uses an amplitude limit of `1` for normalized PCM. Use `mode: 'signed'` to
display signed minima and maxima. Set the SVG's CSS `color` to style its bars. Each draw
replaces the SVG's children. Use the envelope directly or call `createWaveformBars` from
`@spectral/visualization` to render with React, Solid, or another view.
[Waveform architecture decision](../docs/adr/waveform-envelope-and-svg.md).

### Spectrogram and waveform axes

Give the axes an SVG overlay with one `<g>` per axis. Use the data plot's bounds in the
overlay's coordinate system and leave space for the labels. For a high-DPI canvas, use the
displayed plot size in SVG units. Share the time domain and position range with the
waveform to align its ticks with the spectrogram.

```ts
import { drawAxis } from '@spectral/render-svg';
import {
  createAmplitudeTicks,
  createFrequencyTicks,
  createLinearScale,
  createTimeTicks,
} from '@spectral/visualization';

const time = { start: plotLeft, end: plotLeft + plotWidth };
const frequency = { start: plotTop + plotHeight, end: plotTop };
const scales = navigation.scales(viewport, { time, frequency });
const timeTicks = createTimeTicks(scales.time);

drawAxis(timeGroup, {
  range: time,
  ticks: timeTicks,
  side: 'bottom',
  offset: frequency.start,
});
drawAxis(frequencyGroup, {
  range: frequency,
  ticks: createFrequencyTicks(scales.frequency, navigation.frequencyScale),
  side: 'left',
  offset: plotLeft,
});

const amplitude = { start: waveformTop + waveformHeight, end: waveformTop };
const amplitudeScale = createLinearScale(
  { min: -amplitudeLimit, max: amplitudeLimit },
  amplitude,
);
drawAxis(amplitudeGroup, {
  range: amplitude,
  ticks: createAmplitudeTicks(amplitudeScale),
  side: 'left',
  offset: plotLeft,
});
```

Reuse `timeTicks` for the waveform when both plots share the same horizontal coordinates.
Use `minSpacing` or a custom `format` when labels need more room or another unit. The same
`{ value, position, label }` records can be rendered by a custom view.
[Axis architecture decision](../docs/adr/axis-ticks-and-svg-labels.md).

### Synchronized cursor and readouts

Use the plot elements as pointer targets and put cursor groups in separate SVG overlays
with `pointer-events: none`. The `getScales` callbacks should return the current
coordinate scales in the respective overlay position units after a viewport or size
change. Store the cursor in application state if other views also consume it.

```ts
import { bindCursorInteraction, drawCursor } from '@spectral/render-svg';
import {
  projectCursor,
  readSpectrogramCursor,
  readWaveformSample,
} from '@spectral/visualization';

const disposeCursor = bindCursorInteraction(
  [
    { element: canvas, viewId: 'spectrum', getScales: getSpectrumScales },
    { element: waveformSvg, viewId: 'waveform', getScales: getWaveformScales },
  ],
  (cursor) => {
    const spectrum = getSpectrumScales();
    const wave = getWaveformScales();

    drawCursor(spectrumCursorGroup, {
      projection: projectCursor(cursor, 'spectrum', spectrum),
      time: spectrum.time.range,
      vertical: spectrum.frequency.range,
    });
    drawCursor(waveformCursorGroup, {
      projection: projectCursor(cursor, 'waveform', wave),
      time: wave.time.range,
      vertical: waveformPositionRange,
    });

    const spectral = readSpectrogramCursor(
      model,
      channelIndex,
      cursor,
      'spectrum',
      spectrum,
    );
    const sample = cursor && readWaveformSample(pcm, channelIndex, cursor.timeSeconds);
    updateReadout({ cursor, spectral, sample });
  },
);
```

The cursor time stays continuous across both views. The sample and spectral readouts
expose their actual coordinates and units. Call `disposeCursor()` when the plots are
removed. A headless or framework integration can also call `cursorFromPosition` and
`projectCursor` directly for its own interaction and overlay rendering.
[Cursor architecture decision](../docs/adr/cursor-synchronization-and-readouts.md).

### Time and time-frequency selections

Attach selection groups to the same pointer-transparent SVG overlays used for cursors.
Keep the committed selection in application state and use the gesture events to render a
preview. This example assumes nonempty PCM and corresponding views.

```ts
import { bindSelectionInteraction, drawSelection } from '@spectral/render-svg';
import { projectSelection, type Selection } from '@spectral/visualization';

let committed: Selection | undefined;
const getBounds = () => ({
  timeSeconds: { min: 0, max: pcm.frameCount / pcm.sampleRate },
});

function renderSelection(selection: Selection | undefined) {
  const spectrum = getSpectrumScales();
  const wave = getWaveformScales();

  drawSelection(
    spectrumSelectionGroup,
    projectSelection(selection, spectrum, spectrum.frequency.range),
  );
  drawSelection(
    waveformSelectionGroup,
    projectSelection(selection, wave, waveformPositionRange),
  );
}

const disposeSelection = bindSelectionInteraction(
  [
    {
      element: canvas,
      viewId: 'spectrum',
      getScales: getSpectrumScales,
      getMode: () => 'time-frequency',
      getBounds,
    },
    {
      element: waveformSvg,
      viewId: 'waveform',
      getScales: getWaveformScales,
      getMode: () => 'time',
      getBounds,
    },
  ],
  (event) => {
    if (event.type === 'preview') {
      renderSelection(event.selection ?? committed);
      return;
    }

    if (event.type === 'commit') committed = event.selection;
    if (event.type === 'clear') committed = undefined;
    renderSelection(committed);
  },
);
```

Use `getMode: () => 'time'` for a time-only spectrogram gesture. Reproject the committed
selection when the viewport changes and call `disposeSelection()` when removing the plots.
For touch dragging, use a plot `touch-action` style appropriate to the application's
scrolling and gesture policy. `selectedSpectrogramCells(model, selection)` returns the
intersecting frame and bin ranges, and `waveformFrameRange(pcm, selection.timeSeconds)`
provides the PCM frame range.
[Selection architecture decision](../docs/adr/time-and-time-frequency-selections.md).

## `@spectral/annotations`

Create a persistent annotation from a committed selection. Supply the original audio
resource's stable IRI. Spectral generates an annotation UUID URN at creation when an ID is
omitted.

```ts
import {
  annotationRegionFromSelection,
  createAnnotation,
  createTextualBody,
  exportWebAnnotation,
  importWebAnnotation,
  exportWebAnnotationCollection,
} from '@spectral/annotations';

const annotation = createAnnotation({
  source: sourceIri,
  region: annotationRegionFromSelection(selection),
  body: createTextualBody('Voiced segment', { purpose: 'tagging' }),
  motivation: 'tagging',
  color: '#22D3EE',
});

const json = exportWebAnnotation(annotation);
const imported = importWebAnnotation(json);
const collection = exportWebAnnotationCollection({
  id: collectionIri,
  pageId: pageIri,
  items: [imported],
});
```

The model also supports `{ kind: 'time-point', timeSeconds }` and
`{ kind: 'frequency-range', frequencyHz, channelIndex }`. Time and frequency intervals use
`{ min, max }` in seconds and hertz. An omitted channel index applies the annotation
across source channels.

Annotation color is optional and stored as a normalized six-digit RGB hex string. Omit it
to use the renderer's theme color. The interchange adapter supports the
[canonical vocabulary](../docs/ns/annotation.jsonld) and its
[companion context](../docs/ns/annotation-context.jsonld), including offline legacy
documents using the previous Markdown namespace.

`importWebAnnotation` returns the original JSON document snapshot and an optional native
`annotation`. Keep the imported record when preserving unfamiliar selectors or metadata
and export that record to retain the document. Use `importWebAnnotationPage` and
`importWebAnnotationCollection` for bulk documents and their embedded annotations. Linked
pages remain available as IRIs for the application to resolve.

### Persistent annotation overlays

Project annotations into the current view of their source. Use a dedicated group in a
pointer-transparent overlay SVG.

```ts
import { projectAnnotation } from '@spectral/visualization';
import { drawAnnotations } from '@spectral/render-svg';

const view = {
  source: sourceIri,
  channelIndex,
  scales: getSpectrumScales(),
  vertical: frequencyPositionRange,
};
const projection = imported.annotation && projectAnnotation(imported.annotation, view);

drawAnnotations(annotationGroup, projection ? [projection] : []);
```

Repeat projection on viewport or channel changes, using the waveform time scale and
position range for the waveform overlay. Textual bodies provide display labels. See the
[annotation interoperability decision](../docs/adr/web-annotation-interoperability.md) and
[extension vocabulary](../docs/specs/annotation-vocabulary.md).

## `@spectral/controller`

Use one controller to coordinate the analysis result, shared viewport, display settings,
cursor, selections, annotations, and playback state. Custom visuals consume the same
snapshot as the built-in renderers.

```ts
import { createController } from '@spectral/controller';
import { powerSpectrogram, stft } from '@spectral/core';

const controller = createController();
const unsubscribe = controller.subscribe(() => render(controller.getSnapshot()));
controller.setSource(pcm, sourceIri);

await controller.analyze(({ source, signal, reportProgress }) => {
  if (!('channels' in source)) throw new TypeError('Expected decoded PCM');

  signal.throwIfAborted();
  const result = powerSpectrogram(
    stft(source, {
      fftSize: 1024,
      windowLength: 1024,
      hopSize: 256,
      window: 'hann-periodic',
      precision: 'float32',
    }),
  );
  reportProgress(1);
  return result;
});

controller.setIntensity({
  mode: 'decibels',
  sourceQuantity: 'power',
  reference: 1,
  range: { min: -80, max: 0 },
});
controller.zoom({ time: { factor: 2 } });

const { result, spectrogram, viewportModel, viewport, timeRange, source } =
  controller.getSnapshot();
```

The provider can also be asynchronous and read from an `AudioSource`. Pass an existing
scalar spectrogram to `setResult(result, sourceIri)` to use the controller with
precomputed data. The controller borrows the source and result buffers. `cancel()` signals
the running task, and a newer source or analysis invalidates its pending result.

For spectrogram rendering, pass the snapshot's `spectrogram`, `viewportModel`, `viewport`,
`channelIndex`, and `display.intensity` and `display.colorMap` to the Canvas renderer when
available. Derive local coordinate scales from
`viewportModel.scales(viewport, positions)`. For a waveform, use `timeRange` and `source`
with your own bar density and dimensions. Each view chooses its own position ranges.

The existing bindings accept the controller actions directly.

```ts
const disposeCursor = bindCursorInteraction(plots, controller.setCursor);
const disposeSelection = bindSelectionInteraction(
  selectionPlots,
  controller.updateSelection,
);

controller.setAnnotations(annotations);
controller.setPlayback({ timeSeconds: 1.5, playing: true });
```

Use `controller.addAnnotation(annotation)` to append a record,
`controller.updateAnnotation(annotation)` to replace one by its ID, and
`controller.removeAnnotation(id)` to remove it. `controller.setActiveAnnotation(id)`
coordinates active focus in the persistent annotation overlays independently of playback
selection. `controller.setAnnotationPreview(annotation)` displays a temporary new or
edited annotation across linked views. Clear it with
`controller.setAnnotationPreview(undefined)` when saving or discarding a draft.

Synchronize playback with the application's transport. The controller exposes `seek`,
`setPlaying`, and `setPlayback` for this shared state. When removing the views, dispose of
their pointer bindings, unsubscribe, and call `controller.dispose()` to cancel work and
release controller-held data.

`getSnapshot()` and `subscribe()` are stable closure-bound functions for future reactive
framework bindings. See the
[headless controller decision](../docs/adr/headless-controller.md) for ownership,
lifecycle, defaults, and cancellation behavior.

## `@spectral/workers`

Run the controller's spectrogram analysis on a dedicated browser worker.

```ts
import { createWorkerAnalysisExecutor } from '@spectral/workers';

const executor = createWorkerAnalysisExecutor({
  output: 'power',
  stft: {
    fftSize: 1024,
    windowLength: 1024,
    hopSize: 256,
    window: 'hann-periodic',
    precision: 'float32',
  },
  decibels: { reference: 1, floorDb: -80 },
});

controller.setSource(pcm, sourceIri);
await controller.analyze(executor);
```

The controller's progress and cancellation APIs work with the worker executor. The
standalone analyzer also returns complex STFT, MFCC, acoustic features, and waveform
envelope results.

```ts
import { createWorkerAnalyzer } from '@spectral/workers';

const analyzer = createWorkerAnalyzer();
const abort = new AbortController();
const envelope = await analyzer.analyze(
  pcm,
  {
    output: 'waveform-envelope',
    waveform: { bucketCount: 500 },
  },
  { signal: abort.signal, reportProgress: (fraction) => console.log(fraction) },
);
analyzer.dispose();
```

Each analyzer runs one job at a time. It copies in-memory PCM before transferring the
samples and returns result buffers to the caller. Applications can continue to use their
original PCM for visualizations and playback. The optional `createWorker` factory allows
applications to supply a dedicated module worker from their own bundle. See the
[Web Worker analysis decision](../docs/adr/web-worker-analysis.md) for lifecycle and
buffer ownership.

For bounded asynchronous waveform extraction, use `extractWaveformEnvelope` with in-memory
PCM or a known-length audio source.

```ts
import { extractWaveformEnvelope } from '@spectral/workers';

const envelope = await extractWaveformEnvelope(
  audioSource,
  { bucketCount: 2048 },
  { signal: abort.signal },
);
```

The worker accumulates extrema over the original absolute sample buckets and returns a
`WaveformEnvelopeResult`. The built-in browser viewer uses this path automatically. An
explicit envelope or an optional `loadEnvelope` callback lets integrations supply their
own implementation. See the
[worker-side reduction decision](../docs/adr/worker-reductions.md).

### Incremental analysis for large sources

Use `stftChunks` for caller-provided `AudioSource` instances that support bounded reads.
It yields the same STFT result contract in tiles with absolute time coordinates.

```ts
import { stftChunks } from '@spectral/core';

for await (const { startFrame, result } of stftChunks(
  audioSource,
  {
    fftSize: 1024,
    windowLength: 1024,
    hopSize: 256,
    window: 'hann-periodic',
    precision: 'float32',
  },
  { framesPerChunk: 128, maxReadFrames: 16384, signal: abort.signal },
)) {
  consumeTile(startFrame, result);
}
```

Use `analyzeAudioSource` from `@spectral/workers` with the same reader limits and a
spectrogram plan to compute scalar tiles off the main thread.

```ts
import { analyzeAudioSource } from '@spectral/workers';

for await (const { startFrame, result } of analyzeAudioSource(
  audioSource,
  {
    output: 'power',
    stft: {
      fftSize: 1024,
      windowLength: 1024,
      hopSize: 256,
      window: 'hann-periodic',
      precision: 'float32',
    },
    decibels: { reference: 1, floorDb: -80 },
  },
  { framesPerChunk: 128, maxReadFrames: 16384, signal: abort.signal },
)) {
  renderTile(startFrame, result);
}
```

Each scalar tile is compatible with `createSpectrogramModel`. Set `startFrame` and
`endFrame` on a seekable source to compute a bounded half-open range of analysis frames.
Use an `AbortSignal` to cancel the stream, and retain only the result tiles the
application needs. See the
[incremental analysis decision](../docs/adr/chunked-stft-and-incremental-analysis.md) for
the read and memory bounds.

### Viewport-driven spectrogram tiles

For a known-length, seekable `AudioSource`, configure the shared controller to retrieve
tiles as the visible time range changes.

```ts
import { createController } from '@spectral/controller';
import { createWorkerTiledAnalysisProvider } from '@spectral/workers';

const controller = createController();
const provider = createWorkerTiledAnalysisProvider({
  output: 'power',
  stft: {
    fftSize: 1024,
    windowLength: 1024,
    hopSize: 256,
    window: 'hann-periodic',
    precision: 'float32',
  },
  decibels: { reference: 1, floorDb: -80 },
});

controller.setSource(audioSource, sourceIri);
controller.startTiledAnalysis({
  provider,
  framesPerTile: 128,
  maxTiles: 16,
  maxBytes: 64 * 1024 * 1024,
});

const unsubscribe = controller.subscribe(() => {
  const { tiled, viewport, viewportModel, channelIndex, display } =
    controller.getSnapshot();
  if (
    tiled &&
    viewport &&
    viewportModel &&
    display.intensity &&
    channelIndex !== undefined
  ) {
    drawSpectrogram(context, {
      model: tiled.model,
      viewport,
      viewportModel,
      channelIndex,
      intensity: display.intensity,
      colorMap: display.colorMap,
    });
  }
});
```

Call `controller.setViewport`, `zoom`, or `pan` to navigate. `tiled.model.tiles` exposes
the cached results and their absolute frame starts to custom visuals. Read an individual
cell using `tiled.model.query` or `valueAt`. Missing values are `undefined`, and Canvas
leaves those pixels transparent. Use `tiled.limited`, `requestedFrames`, and `cachedBytes`
to present availability and cache status. Worker providers also produce a bounded
time-reduced overview for wide views. Use `tiled.model.displayValueAt` for overview-aware
rendering and `valueAt` or `query` for exact cached values. Call `cancel()` to stop
loading and `refreshTiledAnalysis()` to retry the current viewport. Unsubscribe and
dispose of the controller when removing the view.

See the [tile cache decision](../docs/adr/viewport-driven-tile-cache.md) for scheduling
and buffer ownership.

### Performance instrumentation

Worker analyzers, analysis executors, and tiled providers accept an optional
`onPerformance` callback. Successful jobs report elapsed client-side latency, worker
execution duration when available, and transferred input and output bytes. The tiled
controller snapshot exposes cumulative `cacheHits`, `cacheMisses`, and `cacheEvictions`
alongside `cachedBytes` and `overviewBytes`.

The shared viewer and framework viewer components accept an optional `onRender` callback.
Use it to compare content redraw time with total render callback time and record plot
dimensions. For a standalone measurement, see the
[browser benchmark harness](../apps/benchmarks/README.md) and
[instrumentation decision](../docs/adr/performance-instrumentation.md).

## `@spectral/react` and `@spectral/solid`

Both framework adapters accept a borrowed `SpectralController` and expose the same shared
snapshot and actions to custom visuals, even when no built-in viewer is mounted.

### React

```tsx
import {
  SpectralProvider,
  SpectrogramViewer,
  useSpectralSnapshot,
} from '@spectral/react';

function CustomReadout() {
  const snapshot = useSpectralSnapshot();
  const model = snapshot.tiled?.model ?? snapshot.spectrogram;
  const value =
    model &&
    snapshot.cursor?.frequencyHz !== undefined &&
    snapshot.channelIndex !== undefined
      ? model.query(
          snapshot.channelIndex,
          snapshot.cursor.timeSeconds,
          snapshot.cursor.frequencyHz,
        )
      : undefined;
  return <output>{value?.value ?? '—'}</output>;
}

<SpectralProvider controller={controller}>
  <SpectrogramViewer style={{ height: 320 }} />
  <CustomReadout />
</SpectralProvider>;
```

### Solid

```tsx
import {
  SpectralProvider,
  SpectrogramViewer,
  createSpectralSnapshot,
} from '@spectral/solid';

function CustomReadout() {
  const snapshot = createSpectralSnapshot();
  const model = () => snapshot().tiled?.model ?? snapshot().spectrogram;
  return <output>{model()?.time.count ?? 0} frames</output>;
}

<SpectralProvider controller={controller}>
  <SpectrogramViewer style={{ height: '320px' }} />
  <CustomReadout />
</SpectralProvider>;
```

Each package exports `WaveformViewer` and `useSpectralController` as well. A React
consumer can pass an explicit controller to the hook, and a Solid consumer can pass a
controller accessor to `createSpectralSnapshot`. Providers are optional for explicit
controllers. Viewer elements need a sized host. An optional waveform envelope or custom
loader lets integrations provide waveform data; the viewer also requests envelopes
asynchronously for supported sources. See the
[worker reduction decision](../docs/adr/worker-reductions.md).

### Controlled annotation panels and editors

`AnnotationPanel` and `AnnotationEditor` are available in both adapters. They can mount as
independent controls without a plot, player, or provider. The host owns the collection,
active ID and temporary form draft. Use the headless annotation model to initialize and
validate drafts and commit them to native annotations.

```tsx
import { AnnotationPanel, AnnotationEditor } from '@spectral/react';
import { annotationFromDraft } from '@spectral/annotations';

<>
  <AnnotationPanel
    annotations={annotations}
    activeAnnotationId={activeId}
    onSelect={setActiveId}
    onAdd={beginNewDraft}
    onEdit={beginEditDraft}
    onImport={importFile}
    onExport={exportCollection}
  />
  {draft && (
    <AnnotationEditor
      draft={draft}
      bounds={{ durationSeconds, maxFrequencyHz, channelCount }}
      onChange={setDraft}
      onSave={(value) => {
        const annotation = annotationFromDraft(value, sourceIri, previous, {
          durationSeconds,
          maxFrequencyHz,
          channelCount,
        });
        commitAnnotation(annotation);
      }}
      onCancel={closeEditor}
    />
  )}
</>;
```

In the example, `beginNewDraft` calls `createAnnotationDraft()` and `beginEditDraft`
passes the selected native annotation to `createAnnotationDraft(previous)`. The host can
update an externally stored collection or use the controller's annotation actions. The
panel's Import and Export callbacks and the editor's Delete, Reveal and Use current
selection callbacks are optional. Both controls support the same style hooks as the other
Spectral controls. The Solid versions use the same prop and draft shape.

Supply `onPlay`, `onStop`, and `onJump` to add controlled playback actions to the panel.
`playingAnnotationId` switches the active interval's action to Stop and `playbackDisabled`
controls availability independently of the annotation editing actions. Use
`createAnnotationPlayback` from `@spectral/player` to provide these actions for a shared
controller and player. Its snapshot supplies the playing ID and availability. See
[annotation playback](player/README.md#annotation-playback).

Pass `annotationInteraction` to the waveform or spectrogram plot root to enable direct
annotation selection and interval resize handles. Its `onSelect` callback receives the
annotation and view IDs, and `onResize` receives the gesture phase and physical annotation
region. A `tap` phase completes a stationary resize handle interaction, allowing the host
to keep its editor draft open with the current values. A host can apply the region from
resize previews and commits to its editor draft and publish the resulting preview through
the controller, then commit the annotation on Save.

### Default styles and customization

Import the optional stylesheet using `@spectral/react/styles.css`,
`@spectral/solid/styles.css`, or `@spectral/viewer/styles.css` for the browser viewer. All
three expose the same framework-independent monochrome recipe. Components use a light
baseline without a theme scope. Wrap any collection of components in an element with
`data-spectral-theme="light"` or `data-spectral-theme="dark"` to choose a theme locally.

```tsx
import { PlayPauseButton, SeekSlider } from '@spectral/react';
import '@spectral/react/styles.css';

<section data-spectral-theme="dark" className="my-transport">
  <PlayPauseButton />
  <SeekSlider />
</section>;
```

```css
.my-transport {
  --spectral-accent: #d7cdff;
  --spectral-accent-foreground: #111;
  --spectral-control-radius: 6px;
  --spectral-slider-thumb-size: 16px;
}
```

The recipe styles documented `data-spectral-component` and `data-spectral-part` attributes
inside the `spectral` cascade layer. Normal application CSS and per-instance
`--spectral-*` values can customize individual parts. Importing the stylesheet only
affects Spectral parts and explicit theme scopes. Components remain usable with completely
application-defined styling. Choose spectrogram colors through the controller or plot
display API.

The Solid adapter also exports `Button`, `Select`, `Checkbox` and a controlled
`RangeSlider`. The range, seek and volume sliders use the same named parts and styling
variables. The native controls share the stylesheet's `controlSize` presets (`sm`, `md`,
`lg` for buttons and selects).

Common tokens include `--spectral-text-xs` through `--spectral-text-xl`,
`--spectral-font-family`, `--spectral-font-mono`, `--spectral-line-height-normal`,
`--spectral-space-1` through `--spectral-space-5`, and the `--spectral-control-height*`
sizes. Slider controls expose `--spectral-slider-track-height`,
`--spectral-slider-track-radius`, `--spectral-slider-track`, `--spectral-slider-fill`,
`--spectral-slider-thumb-size`, `--spectral-slider-thumb-radius` and
`--spectral-slider-thumb-color`.

Solid's `WaveformViewer` accepts `waveformStyle` for bar geometry. Use CSS for the
waveform fill, opacity, stroke and axis presentation.

```tsx
<WaveformViewer
  class="compact-waveform"
  waveformStyle={{ mode: 'signed', gapRatio: 0.1, borderRadius: 0, minBarHeight: 1 }}
  style={{
    height: '120px',
    '--spectral-waveform': '#aaa',
    '--spectral-waveform-bar-opacity': '0.8',
  }}
/>
```

`gapRatio` controls the spacing within each envelope bucket, `borderRadius` controls its
corner radius, and `mode` selects symmetric peaks or signed extrema. These options update
the existing viewer without remounting. The waveform surface exposes each SVG rectangle
with `data-spectral-part="bar"` for finer styling.

The framework adapters unsubscribe and remove their view resources on unmount. The caller
owns controller disposal and can replace source or analysis results through the controller
API independently of the visual components. See the
[framework binding decision](../docs/adr/react-and-solid-bindings.md) and
[playground instructions](../apps/README.md).

## `@spectral/player`

Create a browser playback transport using a URL or local audio file. Connect it to the
shared controller when you want transport actions and playhead position synchronized
across views.

```ts
import { createPlayer, connectPlayer } from '@spectral/player';

const player = createPlayer();
const disconnect = connectPlayer(player, controller, { followPlayback: true });

player.setSource(file);
await player.play(); // Call from a user gesture.
player.seek(5);
player.setVolume(0.75);
player.pause();
```

The transport is independent of audio decoding and analysis. You can connect it to a
controller that already has the corresponding source or analysis result. Supply the
matching encoded resource when the recording changes. `getSnapshot()` and `subscribe()`
expose the media clock, duration, status, volume, mute, playback rate, loop, and errors
without mounting controls.

Compose `PlayerProvider` with `SpectralProvider`, and use `usePlayerSnapshot` and
`usePlayer` in React, or `createPlayerSnapshot` and `usePlayer` in Solid, to build custom
transport controls. The providers borrow the player and controller. On application
teardown, call `disconnect()`, `player.dispose()`, and `controller.dispose()`.

For annotation playback, create `createAnnotationPlayback(player, controller)` before
connecting the player. Pass `playback.followSelection` into `connectPlayer` to preserve
the controller's selection during annotation playback. The helper exposes `play(id)`,
`stop(id)`, `jump(id)`, and a subscribable snapshot. Dispose it before disposing the
player or controller. See [the player guide](player/README.md#annotation-playback).

See the [composable player decision](../docs/adr/composable-audio-player.md) for source
ownership and playback synchronization.
