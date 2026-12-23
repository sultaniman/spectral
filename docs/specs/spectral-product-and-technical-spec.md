# Spectral

## Product and Technical Specification

**Status:** Draft v0.2  
**Product:** Open-source, browser-first TypeScript toolkit  
**Primary audience:** Audio researchers and speech developers  
**Primary goal:** Provide a numerically validated path from audio files or sample sources
to inspectable analysis data and interactive visualizations.

## 1. Product definition

Spectral is a framework-agnostic JavaScript/TypeScript library for parsing audio inputs,
decoding audio, analyzing signals, extracting spectral data, and visualizing results in
the browser.

The product combines:

- Audio and metadata parsing through replaceable providers.
- Browser-native decoding where the browser supports the format.
- Signal-processing primitives and documented transforms.
- Numerical results that applications can inspect and export.
- Renderer-independent visualization and interaction models.
- Canvas2D rendering as the first reference backend, with GPU backends added behind the
  same rendering contract.
- Optional workers and framework adapters.

Numerical reliability and coordinate correctness are core product requirements. The
toolkit is infrastructure for applications that need to inspect audio; it is not a digital
audio workstation.

The supported runtime is modern browser JavaScript. DOM-free packages should avoid browser
globals so they remain portable, but Node.js compatibility is not a 1.0 requirement.

### 1.1 Primary users and jobs

Researchers and speech developers are the first audience. Secondary users include
developers of scientific and educational tools, audio inspection applications, and digital
forensics software.

Primary jobs:

1. **Analyze audio without a UI.** Supply decoded samples or an audio source, run a
   configured transform, and access values, coordinates, units, and processing metadata.
2. **Inspect audio interactively.** Load a supported file, view a spectrogram, inspect
   time and frequency values, navigate the view, and select regions.
3. **Process recordings larger than memory-friendly batch inputs.** Supply a chunked
   source and compute or render bounded regions progressively.
4. **Integrate with an application.** Use the headless APIs directly or through framework
   bindings to build custom visualizations, overlays, and synchronized views.

### 1.2 Goals

- Support WAV, MP3, and additional formats available through browser or optional decoder
  providers.
- Provide STFT, Mel spectrograms, and additional time-frequency transforms.
- Provide reusable spectral feature extraction and numerical outputs independent of
  rendering.
- Validate numerical results against configured NumPy, SciPy, and librosa reference
  implementations.
- Support batch and incremental analysis.
- Support file parsing, metadata access, audio decoding, and analysis as separable
  capabilities.
- Provide accurate time/frequency mapping and interactive visualizations.
- Support Web Annotation Data Model import and export for audio segments and
  spectrogram-region annotations.
- Support Canvas2D first and optional accelerated renderers later.
- Keep core processing independent of the DOM and UI frameworks.
- Allow individual capabilities to be adopted without requiring the full viewer.
- Give custom visualizations access to analysis results, visualization semantics, and
  shared interaction state through public APIs and framework bindings.
- Support open-source and commercial downstream applications under a permissive project
  license.
- Publish reproducible validation reports, benchmarks, API documentation, and browser
  compatibility notes.

### 1.3 Non-goals

- Building a full audio editor or DAW.
- Implementing proprietary audio codecs.
- Requiring a server, Python, WebAssembly, or native modules at runtime.
- Supporting live audio streaming in the initial product.
- Establishing forensic authenticity from a spectrogram.
- Making AI-generated interpretation a core capability.

## 2. Design principles

1. **Build bottom up.** Define the data exchanged between parsing, sources, analysis,
   results, visualization, and rendering before adding framework-specific APIs.
2. **Keep responsibilities separable.** Analysis can run without a renderer; rendering can
   consume supplied results without a decoder.
3. **Record numerical meaning.** Results carry the transform configuration, coordinates,
   quantity, units, precision, and normalization needed to interpret them.
4. **Use a reference renderer.** Canvas2D defines baseline visual behavior and broad
   compatibility. Accelerated renderers implement the same visualization contract.
5. **Support batch and chunked data.** The data model must not require every input or
   output to occupy one contiguous in-memory array.
6. **Reuse replaceable primitives.** Prefer established FFT and parsing implementations
   behind internal interfaces when they meet correctness, browser, licensing, and
   maintenance requirements.
7. **Measure before making performance claims.** Establish targets from representative
   workloads and publish the parameters and environment.
8. **Keep Python in development workflows.** NumPy, SciPy, and librosa are validation
   references, not production dependencies.

### 2.1 Architecture approach

The project uses a bottom-up, contract-first approach while preserving the full product
scope.

| Approach                                                   | Trade-off                                                                                                                                      |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Build a complete viewer first                              | Validates an integrated experience early, but risks coupling data and analysis APIs to the first renderer.                                     |
| Split every layer into a published package immediately     | Maximizes independent adoption up front, but fixes package boundaries before their maintenance value is known.                                 |
| Define layer contracts, then implement in dependency order | Establishes stable data and numerical boundaries first; requires discipline to keep early contracts useful across later renderers and sources. |

The selected approach is the third. Implement and validate the data path from parsing and
audio sources through analysis, results, and visualization semantics. Use Canvas2D as the
first renderer, then add GPU rendering and framework adapters against shared contracts.
Package boundaries remain logical until independent publication is useful.

## 3. Layered architecture

The layers below describe dependency direction and contracts. They are not a requirement
to publish one package per layer. Package boundaries can be adjusted as usage and
maintenance costs become clear.

```text
File --> parsing/metadata --> decoder --> audio source
                                            |
                                            v
                                DSP primitives
                                            |
                                            v
                             analysis and extraction
                                            |
                                            v
                                 results and interchange
                                            |
                                            v
                               visualization semantics
                                            |
                                            v
                                    renderer interface
                                      +-----+-----+
                                      v           v
                                    Canvas      WebGL

Controller coordinates sources, analysis, viewport, renderers, playback,
and annotations. Framework adapters consume the controller and viewer APIs.
```

The diagram shows data flow and coordination, not a required import graph. The controller
depends on renderer interfaces; concrete renderers are supplied by the consuming
application.

### 3.1 Parsing and metadata

Parsing identifies container, codec, and descriptive metadata where available. Parsing
metadata is optional when an application already has decoded samples.

Responsibilities:

- Identify supported containers and codecs.
- Extract available sample rate, channel count/layout, bit depth, duration, and tags.
- Report missing or unavailable metadata without fabricating values.
- Provide browser capability detection for browser-native decoding.
- Keep metadata access independent from PCM analysis.

Metadata completeness varies by file format and provider. Every field must indicate when
it is unavailable or inferred.

### 3.2 Decoding and audio sources

Provider-neutral contracts represent decoded audio. A browser provider uses Web Audio APIs
where supported and documents browser-specific format support.

Responsibilities:

- Convert supported encoded audio into PCM samples.
- Expose sample rate, channel count, frame count where known, and channel data.
- Define seeking, short-read, end-of-source, and cancellation behavior.
- Keep source ownership and sample-buffer lifetime explicit.
- Offer a chunked source path for bounded-memory processing when the decoder or source
  supports range access.

Browser-native whole-buffer decoding is acceptable for moderate files. It is not a
bounded-memory streaming implementation and must not be described as one. The initial
product does not require live input.

The library must not claim lossless preservation of the original encoded samples after
decoding.

Bounded-memory support is a source capability, not a guarantee for every input format. The
initial implementation must accept caller-provided chunked PCM sources. Each file decoder
advertises whether it can provide chunked or range access; a WAV or MP3 extension alone
does not imply that capability.

### 3.3 DSP primitives

The DSP layer provides reusable numerical operations:

- FFT and inverse FFT, including real-valued input support.
- Hann, Hamming, Blackman-Harris, and additional documented windows.
- Complex and real-valued array operations.
- Magnitude, power, decibel conversion, and normalization.
- Frame extraction, overlap, and padding helpers.

FFT implementations are hidden behind a replaceable backend. Float32 and Float64 are
supported where the chosen algorithm and backend provide meaningful behavior. Precision is
reported in outputs.

### 3.4 Analysis and feature extraction

Analysis transforms convert audio sources or decoded signals into numerical
representations. Feature extractors may consume audio or transform results and produce
additional numerical series.

Initial transforms:

- STFT.
- Magnitude and power spectrograms.
- Mel spectrogram.
- Mel-frequency cepstral coefficients (MFCCs).
- Spectral centroid, bandwidth, rolloff, flux, and RMS energy.
- Linear, logarithmic, and Mel display-coordinate support; logarithmic display remains
  distinct from a Mel transform.
- Multiresolution STFT.

Later transforms and extractors:

- Constant-Q transform.
- Continuous wavelet transform.
- Reassigned spectrogram.
- Additional cepstral representations.
- Additional spectral features through built-in or optional providers.

Every transform or extractor declares:

- Accepted input forms and channel behavior.
- Output shape, quantity, units, and coordinate conventions.
- Normalization, windowing, padding, and centering behavior.
- Precision and expected numerical error.
- Batch, chunked, worker, and cancellation capabilities.
- Algorithm name, version where applicable, and complete effective configuration.

### 3.5 Results and interchange

Results are independent of renderers. Applications can inspect, serialize, compare, or
render them.

The result model must describe:

- Transform or extractor identity.
- Dimensions and memory layout.
- Time and frequency coordinates, including nonuniform bins.
- Value quantity and units.
- Precision and normalization.
- Effective processing configuration and relevant source metadata.
- Whether data is complete, incremental, or tiled.

Dense typed-array output is supported for moderate workloads. Chunked or tiled results are
supported for incremental workloads. Rendering must not require one permanently allocated
full-size matrix.

The initial dense matrix layout is frame-major:

```text
index = frameIndex * binCount + binIndex
```

The public result contract may expose dense and chunked forms without forcing all
transforms to use the same storage strategy. Any view or transfer semantics must document
whether buffers are copied, shared, or transferred.

### 3.6 Visualization semantics

This layer defines how results map to a view, independently of Canvas, WebGL, or UI
framework.

Responsibilities:

- Time and frequency axes and their coordinate transforms.
- Linear, logarithmic, and Mel display scales.
- Viewport, zoom, and pan calculations.
- Cursor-to-coordinate conversion and spectral readout.
- Selection coordinate conversion.
- Layer and overlay descriptions.
- Value-to-intensity mapping, color maps, and dynamic range.
- Tick generation and formatting.

All visible coordinates and readouts must correspond to the actual transform coordinates.
A display scale must not be presented as if it changed the underlying analysis bins.

Expose coordinate transforms, spectral value queries, viewport calculations, and display
mapping through public renderer-independent APIs. Custom visuals and the built-in
renderers use these same operations and interpret the same analysis results.

The [visualization coordinate model decision](../adr/visualization-coordinate-model.md)
defines the implemented axis cell geometry, coordinate scales, and borrowed spectrogram
query APIs.

The [viewport navigation decision](../adr/viewport-navigation.md) defines the stateless
viewport ranges, display-space zoom and pan operations, and visible frame and bin
calculations.

The [intensity and color mapping decision](../adr/intensity-and-color-mapping.md) defines
scalar intensity mapping, explicit dynamic range, color interpolation, and shared lookup
table semantics.

The [waveform envelope and SVG rendering decision](../adr/waveform-envelope-and-svg.md)
defines signed amplitude extrema, shared time coordinates, and renderer-independent bar
geometry for custom visuals.

The [axis ticks and SVG labels decision](../adr/axis-ticks-and-svg-labels.md) defines
scale-aware tick generation, label formatting, and an SVG axis renderer shared by the
spectrogram and waveform.

The [cursor synchronization decision](../adr/cursor-synchronization-and-readouts.md)
defines shared time, view-specific frequency, PCM and spectral readouts, and browser
pointer binding.

The
[time and time-frequency selection decision](../adr/time-and-time-frequency-selections.md)
defines physical selection ranges, data-cell intersection, synchronized geometry, and drag
interaction.

### 3.7 Renderers

**Canvas2D** is the first renderer and the reference for visual behavior.

The [Canvas2D rasterization decision](../adr/canvas2d-spectrogram-renderer.md) defines the
initial shared-data raster path, backing-store sizing, and pixel-center sampling
convention.

The [Canvas2D raster cache](../adr/canvas2d-raster-cache.md) reuses packed display columns
under explicit byte and column limits while preserving the reference raster semantics.

It must support:

- High-DPI rendering and responsive resizing.
- Configurable color maps and dynamic range.
- Viewport-based drawing and partial updates.
- Caching where it improves measured workloads.
- Axes, cursor, selections, and overlays supplied through visualization semantics.
- Visual and coordinate tests against the renderer-independent model.

**SVG** is the initial waveform renderer. It draws rounded bars from PCM envelopes using
the shared time scale and supports centered peak and signed amplitude displays.

**WebGL2** is an optional later renderer. It may use textures and shaders for spectral
color mapping and scaling. It must handle resource disposal and context loss, and provide
a fallback path to Canvas where available.

GPU-based spectral generation is a separate capability from GPU rendering. The renderer
API must not assume that transform data lives permanently on the GPU.

### 3.8 Controller, interaction, and annotations

The headless controller coordinates source lifecycle, analysis tasks, viewport state,
playback synchronization, cursor state, selections, events, and render invalidation.

It must:

- Avoid requiring a UI framework.
- Support explicit cancellation and disposal.
- Coordinate renderer interfaces without owning renderer-specific behavior.
- Make resource ownership and lifecycle visible to the caller.
- Allow multiple views or layers to share results and synchronization state.
- Expose a subscribable context containing the current analysis result or incremental
  result access, analysis status, viewport, active channel, display settings, cursor,
  selections, annotations, and playback state where applicable.
- Support headless use of that context and controller actions throughout the controller
  lifecycle.

Context consumers can subscribe to result replacement, incremental availability, and
interaction changes. Results and state must have documented ownership and lifetimes. Data
access must support dense results and bounded incremental access without requiring a
second full spectrogram allocation for each consumer.

The [headless controller decision](../adr/headless-controller.md) defines the implemented
dense-result snapshot store, provider lifecycle, display state, interaction actions, and
render invalidation.

Annotations are an independent data model for time markers, time ranges, frequency ranges,
time-frequency regions, labels, and optional six-digit RGB hex color. The package provides
adapters to import and export W3C Web Annotation Data Model JSON-LD. The controller
supports collection replacement, addition, update by stable ID, removal and active
annotation focus independently of playback selections. It can also publish a transient
annotation preview across linked views while the committed collection remains available
for persistence and interchange. Persistence and source identity remain the consuming
application's responsibility.

The React and Solid adapters provide standalone controlled annotation panels and editors,
as well as overlays. The analysis playgrounds demonstrate the annotation workspace with a
plot-anchored editor, source-relative time and frequency fields, activation, explicit
navigation to a region, and file import/export. The plot roots support opt-in direct
annotation selection and interval resize gestures. Valid changes to editor drafts preview
immediately in linked plots; committing replaces the original record and cancellation
discards the preview. Annotation panels can expose controlled playback actions for time
intervals and timestamp navigation for markers. The player package provides
`createAnnotationPlayback` to coordinate these actions with the recording's existing
transport and preserve the committed playback selection. The playgrounds derive local
source IDs from the SHA-256 digest of encoded audio on browsers with secure digest
capability.

#### W3C Web Annotation interoperability

The annotation package supports individual Annotation objects and bulk
AnnotationCollection/AnnotationPage JSON-LD as interchange formats. It does not require an
annotation server or the Web Annotation Protocol.

For a time-range segment on an audio resource, export an Annotation whose target is a
SpecificResource. Its source is the audio resource IRI, and its selector is a
FragmentSelector conforming to Media Fragments URI 1.0. Encode the segment as a temporal
fragment in seconds, such as `t=12.4,18.7`. The interval is half-open: start is included
and end is excluded. Times are relative to the source audio timeline, not the current
viewport.

For a time-frequency region, refine the temporal FragmentSelector with a toolkit-defined
FrequencyRangeSelector. The extension records absolute frequency bounds in hertz and,
where applicable, channel identifiers. Frequency bounds are also half-open. They describe
the analyzed signal, not screen pixels or a logarithmic display coordinate. A
frequency-only region uses the same extension without a temporal FragmentSelector. A
time-point marker uses a toolkit-defined TimePointSelector rather than a zero-width time
interval.

The [Spectral annotation vocabulary](annotation-vocabulary.md) defines the frequency and
time-point extension IRIs, context, units, boundary rules, source channel semantics, and
the optional `spectral:color` property. A
[machine-readable RDF vocabulary](../ns/annotation.jsonld) and
[companion JSON-LD context](../ns/annotation-context.jsonld) specify the canonical
namespace. Spectral recognizes the companion context locally and accepts the legacy
Markdown-based namespace for existing documents. General Web Annotation consumers can read
the temporal target and may ignore the toolkit-specific refinements.

Bodies use Web Annotation bodies such as TextualBody for comments, labels, or
descriptions. Preserve motivation and other standard properties when importing and
exporting. Preserve unknown properties and selector types as opaque data when possible; do
not silently discard unsupported information.

Each exported Annotation must have a stable IRI. The package may generate a UUID URN when
the caller does not provide an annotation IRI. The host application supplies the target
audio resource IRI, including for local files; the toolkit must not imply that a temporary
object URL is a persistent identity.

Illustrative time-frequency annotation:

```json
{
  "@context": [
    "http://www.w3.org/ns/anno.jsonld",
    {
      "spectral": "https://sultaniman.github.io/spectral/ns/annotation.jsonld#"
    }
  ],
  "id": "urn:uuid:00000000-0000-4000-8000-000000000001",
  "type": "Annotation",
  "motivation": "commenting",
  "body": {
    "type": "TextualBody",
    "value": "Voiced segment"
  },
  "target": {
    "type": "SpecificResource",
    "source": "https://example.org/audio/recording.wav",
    "selector": {
      "type": "FragmentSelector",
      "conformsTo": "http://www.w3.org/TR/media-frags/",
      "value": "t=12.4,18.7",
      "refinedBy": {
        "type": "spectral:FrequencyRangeSelector",
        "spectral:minFrequencyHz": 220,
        "spectral:maxFrequencyHz": 1200
      }
    }
  },
  "spectral:color": "#22D3EE"
}
```

The [annotation interoperability decision](../adr/web-annotation-interoperability.md)
defines the supported compact JSON-LD profile and handling of opaque documents.

References: [W3C Web Annotation Data Model](https://www.w3.org/TR/annotation-model/) and
[Media Fragments URI 1.0](https://www.w3.org/TR/media-frags/).

### 3.9 Workers and framework adapters

Workers provide optional off-main-thread analysis, cancellation, progress, transferable
data, incremental delivery, and bounded task queues.

The [Web Worker analysis decision](../adr/web-worker-analysis.md) defines the implemented
dense batch worker API, transferable buffer ownership, and cancellation lifecycle.

Framework adapters are thin bindings over the shared controller and viewer APIs:

- React component and hook.
- Solid component and reactive integration.
- Svelte component and lifecycle binding.
- Standard Web Component.
- Standalone embed bundle built from the Web Component or lower-level APIs.

Adapters may manage framework lifecycle and event forwarding. They must not duplicate DSP,
transform, or viewport mathematics.

React and Solid provide framework-native reactive access to the shared controller,
analysis results, and visualization context. React hooks and Solid reactive accessors
expose the same capabilities as the headless API. Consumers can use them to render their
own heatmaps, charts, axes, cursors, and overlays, including views synchronized with a
built-in viewer. A consumer can acquire the reactive context and perform controller
actions without mounting a Spectral rendering component.

## 4. Core API contracts

These examples illustrate required information, not final API names.

The [core package and batch STFT decision](../adr/core-and-stft.md) specifies the
implemented TypeScript contracts and numerical conventions.

### 4.1 In-memory audio

`PcmSignal` represents decoded floating-point PCM at a single sample rate. It holds one
typed array per channel, all of the same precision and frame count. Analysis borrows the
buffers for the duration of the call.

### 4.2 Chunked audio source

`AudioSource` reads PCM by absolute sample frame offset. The contract specifies short
reads at EOF, unknown length, cancellation, and caller ownership of returned buffers.
Chunked processing follows the batch pipeline through the
[incremental analysis decision](../adr/chunked-stft-and-incremental-analysis.md).

### 4.3 Analysis request and result

Phase 1 takes explicit STFT options and returns raw complex coefficients with dimensions,
coordinates, precision, and effective settings. Any future defaults must be documented and
stable. A compatibility profile can select conventions matching a named reference
implementation.

The implemented transform contracts are
[raw magnitude and power spectrograms](../adr/magnitude-and-power.md),
[decibel conversion with explicit references and floors](../adr/decibel-conversion.md),
[Mel spectrograms with explicit nonuniform frequency coordinates](../adr/mel-spectrogram.md),
[MFCCs with a cepstral coefficient axis](../adr/mfcc.md), and
[frame-wise acoustic features](../adr/acoustic-features.md).

### 4.4 Viewer

```ts
const viewer = createSpectrogramViewer({
  container,
  renderer: 'canvas',
  source: result,
  frequencyScale: 'log',
  colorMap: 'viridis',
});

viewer.setViewport({
  startTime: 4,
  endTime: 12,
  minFrequency: 40,
  maxFrequency: 12000,
});

viewer.dispose();
```

Analysis and visualization remain independently callable. The viewer may accept
precomputed results or coordinate analysis through the headless controller.

## 5. Numerical conventions and validation

Numerical correctness is a product requirement. Every transform needs a reference
definition, deterministic fixtures, and measured error reports.

### 5.1 Conventions to define

Before a transform API is declared stable, specify:

- FFT scaling and inverse scaling.
- Window coefficients and any window normalization.
- Frame start positions, centering, padding, and edge behavior.
- One-sided versus two-sided output and scaling of one-sided spectra.
- Whether values represent complex coefficients, magnitude, power, or decibels.
- Decibel reference, floor, and handling near zero.
- Time and frequency coordinate definitions.
- Channel combination or isolation behavior.
- Mel filterbank formula, normalization, and frequency limits.

These choices are part of the public numerical contract. Reference profiles must name the
implementation and version whose conventions they reproduce.

### 5.2 Validation levels

1. **Primitive correctness:** FFT/inverse FFT, window coefficients, complex operations,
   magnitude, power, decibel conversion, and normalization.
2. **Transform parity:** shapes, coordinates, coefficients where applicable,
   magnitude/power values, and edge behavior against configured Python references.
3. **Mathematical properties:** reconstruction, applicable energy properties, sinusoid
   peaks, impulse response, streaming/batch equivalence, and channel isolation.
4. **Rendering correctness:** value-to-pixel mapping, axes, color maps, viewport
   transforms, and Canvas/WebGL parity.

Use absolute and relative error:

```text
abs(actual - expected) <= atol + rtol * abs(expected)
```

Initial investigation targets are 1e-5 relative error for Float32 and 1e-10 for Float64.
These are candidates, not universal promises. Each transform and precision mode must
publish measured tolerances and absolute-error behavior near zero.

### 5.3 Reference fixtures and reports

Deterministic fixtures include silence, sinusoids, closely spaced tones, chirps, impulses,
fixed-seed white and pink noise, clipped signals, stereo signals, short inputs, and
non-power-of-two sample lengths.

Cover sample rates of 8, 16, 44.1, 48, and 96 kHz where relevant.

The
[cross-library and real-audio validation decision](../adr/cross-library-and-real-audio-validation.md)
extends the synthetic fixtures with independent library comparisons and versioned,
licensed recording excerpts. The comparison configuration translates reference-library
framing, scaling, and feature conventions to the applicable Spectral contract.

Python fixture generation records:

- Input and expected output arrays.
- Transform configuration and conventions.
- Reference library versions.
- Data type, precision, and expected shape.
- Test-signal seed and generation method.

CI produces machine-readable and human-readable reports with measured errors, environment,
and reference versions. Large fixtures may be generated in dedicated validation jobs. No
numerical claim is published without supporting results.

## 6. Performance and large recordings

The toolkit supports synchronous processing for small inputs, asynchronous APIs, optional
worker execution, incremental frame computation, cancellation, progress, and partial
result delivery.

For chunked sources, the processing path uses bounded reads, overlapping windows,
incremental or tiled results, viewport-aware work where possible, and bounded caches with
documented invalidation.

The toolkit must distinguish:

- A whole-buffer workflow that decodes and retains a complete recording.
- A chunked workflow whose source and processing path support bounded memory.

Browser-native whole-buffer decoding does not satisfy the second category.

The initial bounded-memory path is guaranteed for caller-provided chunked PCM sources.
File-format providers may add bounded-memory support when their parsing and decoding
implementations support it, and must report that capability explicitly.

Benchmarks cover:

- Parsing and decoding where applicable.
- Analysis startup and total time.
- Initial rendering.
- Zooming and panning.
- Dynamic-range changes.
- Cache hits and misses.
- Memory use and worker overhead.
- Short, medium, and long recordings (1, 10, and 60 minutes), mono and stereo, at common
  sample rates.

Record browser, operating system, hardware, runtime version, and analysis parameters.
Establish performance targets from measurements before publishing them.

See the [performance instrumentation decision](../adr/performance-instrumentation.md) for
the worker and viewer timing contracts, cache counters, and benchmark measurement
conventions.

## 7. Technology and dependency strategy

### 7.1 Preferred development stack

| Concern                    | Preferred choice          |
| -------------------------- | ------------------------- |
| Language                   | TypeScript                |
| Package manager            | pnpm                      |
| Monorepo orchestration     | pnpm recursive scripts    |
| Packaging                  | tsup                      |
| Unit tests                 | Vitest                    |
| Browser tests              | Playwright                |
| Versioning                 | Changesets                |
| Initial renderer           | Canvas2D                  |
| Later accelerated renderer | WebGL2                    |
| Worker communication       | Typed Web Worker messages |
| Reference validation       | NumPy, SciPy, librosa     |

These are preferred choices, subject to repository setup and dependency evaluation.

### 7.2 Candidate libraries

| Capability         | Candidate         | Evaluation                                                                                |
| ------------------ | ----------------- | ----------------------------------------------------------------------------------------- |
| FFT                | fft.js            | Verify precision, maintenance, browser behavior, and license behind an internal interface |
| General DSP        | @thi.ng/dsp       | Reuse selected primitives if conventions and API fit                                      |
| Spectral features  | Meyda             | Optional provider; compare outputs with reference fixtures                                |
| Audio decoding     | Web Audio API     | Primary browser provider; detect and document browser support                             |
| Audio metadata     | music-metadata    | Optional parser/provider                                                                  |
| WAV encoding       | @audio/encode-wav | Evaluate for reuse or implement only the required stable surface                          |
| GPU infrastructure | PixiJS            | Optional; compare with direct WebGL2 for bundle and lifecycle cost                        |
| Web Components     | Lit               | Optional integration infrastructure                                                       |

Candidate status is not a commitment. Evaluate correctness, maintenance, browser
compatibility, bundle size, tree shaking, performance, TypeScript support, licensing, and
security footprint. Wrap critical processing dependencies behind replaceable internal
interfaces. Avoid dependencies used only to avoid a small, stable algorithm.

### 7.3 Licensing

Select MIT or Apache-2.0 before the first public release. Required runtime dependencies
must be compatible with the selected license. GPL or AGPL code is excluded from
distributed runtime packages unless a separate licensing decision changes this rule.

Record dependency versions, licenses, and notices; audit them during releases.

## 8. Monorepo organization

The workspace has twelve implemented packages. Additional packages below describe the
planned structure. Publish packages incrementally when independent adoption justifies the
maintenance and compatibility cost. The [core package decision](../adr/core-and-stft.md)
describes the current internal contract, DSP, and analysis boundaries.

```text
spectral/
|-- packages/
|   |-- core/             # PCM, DSP, analysis, result contracts (implemented)
|   |-- audio-file/       # Parsing, Web Audio, PCM source adapter (implemented)
|   |-- visualization/    # Coordinates, viewport, color semantics (implemented)
|   |-- render-canvas/    # Reference renderer (implemented)
|   |-- render-svg/       # SVG waveform renderer (implemented)
|   |-- render-webgl/     # Optional accelerated renderer (deferred)
|   |-- controller/       # Headless state and task coordination (implemented)
|   |-- workers/          # Optional worker execution (implemented)
|   |-- annotations/      # Native models and W3C Web Annotation adapters (implemented)
|   |-- viewer/           # Shared browser viewer (implemented)
|   |-- player/           # Composable browser playback transport (implemented)
|   |-- react/            # React bindings (implemented)
|   |-- solid/            # Solid bindings (implemented)
|   |-- svelte/
|   |-- elements/         # Web Component
|   `-- embed/
|-- apps/
|   |-- react-playground/ # Vite React example (implemented)
|   |-- solid-playground/ # Vite Solid example (implemented)
|   |-- docs/
|   `-- benchmarks/
|-- validation/
|   |-- python/
|   |-- fixtures/
|   `-- reports/
|-- tests/
|   |-- numerical/
|   |-- integration/
|   `-- browser/
|-- docs/
|   |-- adr/              # Accepted architecture and numerical decisions
|   |-- plans/            # Active plans and learning checklist
|   `-- specs/            # Product specification
|-- pnpm-workspace.yaml
|-- tsconfig.json
|-- vitest.config.ts
`-- package.json
```

Import direction must remain acyclic. DSP and analysis have no DOM or UI framework
dependency. Parsing providers remain independent of analysis. Renderers consume
visualization contracts. Framework bindings consume the shared controller and viewer APIs.

## 9. Delivery sequence

The phases sequence work by dependency and validation readiness. They preserve the broad
product scope; later phases add capabilities without redefining earlier data contracts.

### Phase 1: Contracts and reference pipeline

**Status** Implemented. [Core package and batch STFT](../adr/core-and-stft.md).

Deliver core audio/source/result contracts, numerical convention decisions for STFT,
deterministic Python fixtures, FFT backend abstraction, window functions, and a validated
batch STFT path.

**Acceptance:** A caller can analyze supplied PCM with explicit configuration, inspect
coordinates and units, and reproduce outputs against versioned Python references within
documented tolerances.

### Phase 2: Parsing, metadata, and browser decoding

**Status** Implemented.
[Audio file parsing and decoding](../adr/audio-file-parsing-and-decoding.md).

Deliver WAV and browser-supported MP3 workflows, metadata providers, capability detection,
clear errors for unsupported formats, and sample-source adapters.

**Acceptance:** A browser consumer can load supported files, inspect available metadata,
decode to documented PCM, and pass the result to analysis. Browser-dependent support and
whole-buffer memory behavior are documented.

### Phase 3: Analysis and extraction

**Status** Implemented. See the [analysis decisions](../adr/README.md).

Deliver magnitude and power outputs, decibel conversion, Mel spectrograms, MFCCs,
multichannel behavior, and initial acoustic features (spectral centroid, bandwidth,
rolloff, flux, and RMS energy). Add conventions, fixtures, and reports per transform.

**Acceptance:** Every published transform has a stable configuration contract,
coordinates, units, numerical conventions, and reproducible validation evidence.

### Phase 4: Visualization model and Canvas viewer

**Status** Library foundations implemented. The visualization coordinates, viewport
navigation, intensity and color mapping, Canvas2D spectrogram rasterization, SVG
waveforms, shared axes, synchronized cursor readouts, selections, and annotation overlays
and interchange are implemented.

Deliver linear and logarithmic frequency views, configurable color maps and dynamic range,
waveforms with shared time coordinates, axes, cursor readout, zoom and pan, responsive and
high-DPI rendering, time/time-frequency selections, and W3C Web Annotation import/export
for supported segment selectors.

**Acceptance:** A consumer can load a supported file, display a Canvas spectrogram,
inspect coordinates and values, navigate the view, select a region, access the underlying
numerical result, and round-trip supported time and time-frequency segment annotations
through W3C JSON-LD. A custom visual can query values and map coordinates using the same
public visualization APIs as Canvas.

### Phase 5: Controller, workers, and large-source path

**Status** In progress. The headless controller, dense analysis lifecycle, progress and
cancellation, shared view and interaction state, and playback synchronization through the
[composable player](../adr/composable-audio-player.md) are implemented. Off-main-thread
dense batch analysis is implemented through Web Workers. Chunked STFT and incremental
worker analysis are implemented for bounded PCM sources and seekable frame ranges. A
[bounded tile cache and shared viewport-driven analysis](../adr/viewport-driven-tile-cache.md)
are implemented for known-length seekable sources. Sparse scalar results support Canvas
rendering and direct custom visual and cursor access. A
[bounded spectrogram overview](../adr/spectrogram-overview.md) covers full recordings at
wide zoom levels.

[Worker-side reductions](../adr/worker-reductions.md) implement bounded asynchronous
waveform extraction and spectrogram overview aggregation with one worker per job.

Deliver headless interaction state, playback synchronization, task cancellation and
progress, worker execution, chunked STFT, incremental/tiled results, viewport-aware
computation where supported, and bounded caching.

**Acceptance:** A chunked source can be analyzed and inspected progressively with
documented read and cache bounds; main-thread interaction remains responsive in
representative browser workloads. A headless consumer can subscribe to the current result
and visualization context and synchronize multiple views through shared controller
actions.

### Phase 6: Framework integrations and accelerated rendering

**Status** React and Solid bindings, the shared browser viewer, and two Vite playgrounds
are implemented. The [binding decision](../adr/react-and-solid-bindings.md) documents the
shared APIs and lifecycle. WebGL2 is deferred pending performance benchmarks.

The [component building-block plan](../plans/component-building-blocks.md) covers the
proposed next steps for standalone and synchronized views, reusable playback controls,
tracking policies, annotation workflows, and shared plot and data contexts.

Deliver React, Solid, Svelte, Web Components, and standalone embedding. Evaluate WebGL2
rendering with fallback behavior when benchmarks warrant acceleration. Add cross-renderer
and adapter contract checks.

**Acceptance:** Integrations share the same analysis and controller behavior; Canvas and
WebGL agree on coordinate and color semantics within defined rendering tolerances. React
and Solid each include tested examples of a fully custom visualization using the public
reactive data and context and of a custom view synchronized with the built-in viewer.

### Phase 7: Extended transforms and ecosystem

Evaluate and add CQT, wavelet, reassigned, cepstral, advanced feature providers, exports,
examples, recipes, and compatibility reports as each capability meets the validation bar.

The [DSP and audio DNN expansion plan](../plans/dsp-and-dnn-expansion.md) proposes the
sequence for signal preprocessing, spectral measurements, advanced transforms,
reproducible model inputs, dataset interchange, and feature and prediction visualization.

The
[audio engineering and measurement plan](../plans/audio-engineering-and-measurement.md)
builds on that sequence for calibrated measurements, loudness and stereo metering,
recording quality inspection, reference comparisons, critical listening, system
measurement, and non-destructive processing and export. Live measurement is proposed as a
subsequent milestone.

**Acceptance:** Each added capability has documented use, numerical behavior, reference
fixtures where applicable, packaging, and compatibility notes.

## 10. Quality gates and release criteria

Every published package passes:

1. Type checking and relevant unit tests.
2. Numerical validation for algorithms that produce numerical outputs.
3. Browser and integration checks for browser-facing behavior.
4. Package export, build, and bundle checks.
5. Dependency and license audits.

Rendering packages also pass screenshot and interaction checks. Performance-sensitive
changes are compared with recorded benchmark baselines. Breaking changes to numerical
behavior require explicit release notes and semantic versioning.

### Alpha

- Stable core contracts for audio sources and results.
- Validated STFT and Python fixture pipeline.
- Parsing and browser decoding for initial supported formats.
- Canvas viewer and a working researcher/speech-developer workflow.
- Initial documentation and browser limitations.

### Beta

- Additional transforms and extraction.
- Workers and incremental large-source path.
- WebGL renderer.
- Framework and Web Component integrations.
- Reproducible benchmarks and compatibility reporting.

### 1.0

- Stable public APIs and numerical conventions.
- Documented format and browser support.
- Reproducible validation for every supported transform.
- Tested packaging, lifecycle, and disposal behavior.
- Established performance baselines and large-file limitations.
- Complete getting-started, API, integration, interoperability, and performance
  documentation.
- Semantic versioning policy for API and numerical changes.
- Stable W3C annotation import/export behavior for supported segment selectors.

## 11. Documentation

Documentation covers:

- Getting started and standalone analysis.
- Parsing, metadata, and WAV/MP3 behavior.
- Transform explanations and numerical conventions.
- Python interoperability and validation reports.
- React, Solid, Svelte, Web Component, and embed integrations.
- Working with chunked sources and large recordings.
- Performance limits and browser compatibility.
- Visualization customization, coordinate systems, and renderer selection.
- Headless React and Solid integration, custom visualization examples, reactive data
  access, and result ownership.
- W3C Web Annotation import/export, temporal selectors, and toolkit-specific frequency
  selectors.
- Custom source, decoder, transform, feature, and renderer providers.

A public validation report lists supported transforms, compatibility profiles, reference
versions, measured errors, and tested environments.

## 12. Risks and responses

| Risk                                              | Response                                                                                                  |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Numerical results differ between libraries        | Define conventions and validate explicit profiles against versioned fixtures                              |
| Browser codec support varies                      | Detect support at runtime and document tested browser behavior                                            |
| Whole-buffer decoding consumes too much memory    | State its limits and provide a chunked path for capable sources and decoders                              |
| Result storage becomes too large                  | Support incremental and tiled results; bound caches                                                       |
| GPU output differs from Canvas                    | Keep visualization semantics shared and use Canvas as the reference                                       |
| Framework integrations drift                      | Keep adapters thin and check them against shared controller contracts                                     |
| W3C consumers cannot interpret frequency regions  | Use standard temporal selectors, define a documented extension vocabulary, and preserve unknown selectors |
| Package fragmentation slows development           | Treat package boundaries as logical first and publish only when independently useful                      |
| Dependencies change maintenance or license status | Track versions, notices, and periodic audits; keep critical dependencies replaceable                      |
| Advanced transforms delay foundational quality    | Sequence them after stable source, result, and validation contracts                                       |

## 13. Decisions and open implementation questions

### Decisions recorded in this specification

- Researchers and speech developers are the primary audience.
- Modern browser JavaScript is the supported runtime; Node.js compatibility is not
  required for 1.0.
- Parsing, analysis, extraction, visualization, and rendering are all part of the intended
  product.
- Work proceeds bottom up through explicit data contracts and layer boundaries.
- Canvas2D is the first reference renderer; GPU rendering is a later backend.
- W3C Web Annotation JSON-LD is the annotation interchange format; temporal segments use
  Media Fragments selectors.
- Frequency ranges and time points use documented toolkit selector extensions.
- DSP and analysis remain independent of the DOM and UI frameworks.
- Python is for development validation only.
- Whole-buffer browser decoding is not described as bounded-memory processing.
- Broad capability is delivered in dependency order; phase sequencing is not a scope
  reduction.

### To settle before the relevant API is stable

- Any future STFT defaults and the first named SciPy/librosa compatibility profile
  (current options are explicit).
- Per-transform normalization and channel policies for additional transforms.
- Buffer ownership and mutability rules for additional incremental sources and results.
- Metadata accuracy and availability for additional formats and providers.
- Which optional parsing, FFT, DSP, and rendering candidates meet project requirements.
- The initial browser and operating-system support matrix.
- Measured numerical tolerances and performance targets for each supported workload.
- Which file decoder providers, if any, support bounded-memory access for each format.

These are explicit implementation decisions, not reasons to weaken the product goals.
Resolve each before the public contract that depends on it becomes stable.

## 14. Success criteria

The toolkit succeeds when researchers and speech developers can use the same documented
data model to parse or supply audio, run validated analysis and feature extraction,
inspect numerical values, and build interactive visualizations without reimplementing the
coordinate, rendering, and interaction foundations for each application.
