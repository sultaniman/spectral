# DSP and audio DNN expansion

**Status** Proposed implementation plan.

Source specification:
[Spectral product and technical specification](../specs/spectral-product-and-technical-spec.md).
Related roadmap:
[composable audio visualization components](component-building-blocks.md).

The [audio engineering and measurement plan](audio-engineering-and-measurement.md) builds
on these DSP primitives for calibrated metering, recording quality review, critical
listening, reference comparisons and non-destructive processing.

## Goal

Extend Spectral into a browser-native audio preprocessing and DSP toolkit. Applications
should be able to compose numerical operations, extract reproducible inputs for deep
neural networks (DNNs), inspect intermediate representations, and synchronize model
outputs with existing audio visualizations.

The same numerical operations must be usable in headless DSP workflows, worker jobs, model
adapters, and interactive applications. Model training and inference can be supplied by
downstream applications through their chosen runtime.

## Current foundation

| Area               | Available today                                                                                  | Proposed extension                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Audio input        | Planar PCM, sample-rate metadata, channel labels, chunked `AudioSource`                          | Explicit resampling, channel selection and mixing, preprocessing                                |
| Fourier analysis   | Complex STFT, magnitude, power, decibels                                                         | Arbitrary-size FFT support where needed, reconstruction, phase, PSD and band energy             |
| Feature extraction | Mel spectrogram, MFCC, RMS, centroid, bandwidth, rolloff, flux                                   | Pitch, flatness, contrast, deltas, PCEN, onset detection, CQT, chroma and wavelets              |
| Execution          | Dense analysis, workers, chunked STFT, tiled results, bounded cache                              | Stateful preprocessing, bounded feature iteration and batched model input preparation           |
| Visualization      | Canvas spectrogram, SVG waveform, source-relative time, cursor, selection, annotation and player | Spectrum and feature plots, prediction overlays and embedding inspection                        |
| Validation         | Versioned NumPy and SciPy fixtures and performance benchmarks                                    | Reference profiles, transform-specific tolerances, reconstruction checks and model-input parity |

The [STFT contract](../adr/core-and-stft.md) currently uses radix-2 FFT sizes,
left-aligned frames, zero-padded tails and explicit options. The
[Mel contract](../adr/mel-spectrogram.md) already supports frequency limits, filter scale
and normalization. The [acoustic feature contract](../adr/acoustic-features.md) provides
frame-wise scalar results per channel with numerical metadata.

## Architecture

```mermaid
flowchart TD
  S[PCM or AudioSource] --> P[Signal preprocessing]
  P --> F[Complex STFT or alternative transform]
  F --> A[Acoustic and spectral features]
  F --> R[Reconstruction]
  P --> T[Model input preparation]
  A --> T
  T --> M[Application model runtime]
  M --> O[Timestamped predictions and embeddings]
  F --> V[Composable visualization]
  A --> V
  O --> V
  O --> E[Dataset and annotation export]
  A --> E
```

- Start DSP and feature functions in `packages/core` with named public exports. Reuse its
  PCM, framing, precision, buffer limits and result metadata conventions.
- Extend `packages/workers` with execution adapters once the corresponding core operations
  have defined chunk and state semantics. Reuse cancellation, transferable buffers,
  backpressure and bounded execution.
- Keep model-specific profiles, tensor preparation and runtime adapters in a logical
  interoperability layer. Evaluate an independently consumable package when concrete
  consumers justify one. Any runtime integration is optional and depends on the numerical
  layer.
- Use `packages/visualization` for numerical projections and `packages/viewer` for browser
  plot lifecycles. React and Solid consume the same contracts through the
  [component building-block plan](component-building-blocks.md).
- Preserve source-relative seconds, channel identity, units, effective configuration and
  precision throughout the pipeline. Document resampling delays, padding, segment offsets
  and any mapping from output frames to source time.
- Retain explicit buffer ownership. Each output declares whether it borrows, copies or
  transfers storage. Apply memory limits to intermediate buffers as well as result
  buffers, and bound the number of concurrent jobs.

### Frequency range semantics

Expose frequency bounds independently at each level where they have a numerical meaning.

| Setting        | Meaning                                                                                             |
| -------------- | --------------------------------------------------------------------------------------------------- |
| Viewport range | Visible frequency region of an existing result                                                      |
| Analysis range | Valid frequency interval used by a transform or filter bank, such as Mel `fMin` and `fMax`          |
| Feature bands  | Named physical frequency intervals used for band energy or aggregation                              |
| PCM filtering  | Signal modification before subsequent analysis, with a defined filter response and transition bands |
| Model profile  | Fixed sample rate, frequency coverage and related preprocessing conventions required by the model   |

Use the full interval from DC to Nyquist as the default frequency coverage for a general
linear analysis. Validate model and feature bounds against the effective sample rate.
Cropping a linear spectrum, configuring a Mel filter bank and filtering PCM have different
numerical effects. Changing the visible viewport must preserve the numerical feature
values and model input.

### Model preprocessing profiles

A profile is a versioned, serializable description of how to prepare model input. It
should specify only the operations required by a particular model and support composition
from the same public numerical primitives.

| Profile field            | Examples                                                                                              |
| ------------------------ | ----------------------------------------------------------------------------------------------------- |
| Input signal             | Sample rate, channel policy, amplitude scale, resampling convention                                   |
| Segmentation             | Input duration or sample count, overlap, truncation, padding side and value                           |
| Transform                | Raw PCM, complex STFT, log-Mel or MFCC, with FFT size, window, hop and edge handling where applicable |
| Frequency representation | `fMin`, `fMax`, Mel scale, bin count and filter normalization                                         |
| Value processing         | Magnitude or power, log base, reference, floor, mean/variance or fixed-statistic normalization        |
| Output                   | Data type, dimension order, tensor shape, padding mask where required and source time mapping         |
| Provenance               | Model and profile version, reference implementation/version and effective configuration               |

Initial compatibility targets include a raw-waveform Wav2Vec2 profile and a log-Mel
Whisper profile. Wav2Vec2 establishes the resampling, normalization and padding path.
Whisper requires exact parity with its configured 400-point FFT, windowing, framing, Mel
filters and log compression. Extend the FFT and framing capabilities before claiming
Whisper compatibility. PANNs provides a further log-Mel compatibility target with 32 kHz
sampling and a 50 Hz–14 kHz Mel range in its 32 kHz/64-band configuration.

## Implementation sequence

Each unchecked item is an independently verifiable implementation slice. Complete the
numerical acceptance criteria and relevant quality gates before adding each operation to a
public compatibility profile. Record accepted numerical conventions in `docs/adr/` and use
the existing numerical fixtures and reports under `validation/`.

### 1. Signal preparation

**Dependencies** Existing PCM and audio-source contracts. Primary location:
`packages/core/src/dsp/` and `packages/core/src/pcm.ts`.

- [ ] **Channel selection and mixing.** Support individual channels, explicit weighted
      mixes and a documented mono mix. Verify channel isolation, phase cancellation,
      metadata, amplitude and unchanged input buffers for mono, stereo and multichannel
      signals.
- [ ] **Band-limited resampling.** Implement deterministic sample-rate conversion with
      anti-alias filtering, defined output-length rounding, delay and boundary handling.
      Compare against a configured SciPy reference for 44.1/48 kHz to 16 kHz, integer and
      rational ratios, impulses, passband tones, rejected high-frequency tones and short
      inputs.
- [ ] **Chunked resampling and mixing.** Retain filter history and fractional sample
      position across blocks. Expose bounded source reads and target-rate absolute sample
      offsets. Verify batch equivalence for irregular chunks, known and unknown length,
      EOF, cancellation and documented seek behavior.

**Checkpoint** A caller can prepare a mono 16 kHz signal from multichannel PCM with
reproducible values and time coordinates, using an in-memory or bounded source path.

### 2. Signal normalization and filtering

**Dependencies** Phase 1 signal preparation. Primary location: `packages/core/src/dsp/`.

- [ ] **Signal normalization and gain.** Implement peak, RMS, and zero-mean/unit-variance
      normalization with explicit channel and statistics scope. Define silence, clipping,
      zero variance and amplitude units. Verify scale invariance where applicable and
      compare deterministic fixtures.
- [ ] **FIR filtering.** Provide lowpass, highpass, bandpass and bandstop filters with
      explicit coefficient, cutoff and transition design conventions. Verify impulse and
      frequency responses, DC handling and causal delay against SciPy.
- [ ] **IIR filtering.** Introduce stable second-order-section filtering with explicit
      initial conditions, coefficient convention and state. Verify impulse response,
      passband/stopband behavior, finite values and block continuity. Add zero-phase
      filtering only with an explicit finite-recording edge policy.
- [ ] **Pre-emphasis, DC removal and quality measurements.** Provide configurable
      pre-emphasis and DC removal. Add clipping counts, peak and RMS summaries, and SNR
      estimates when a noise reference or estimation method is available. Verify known
      synthetic inputs and clearly identify the analysis method.

**Checkpoint** Signal preprocessing is reusable without a viewer. Whole-record statistics
use a suitable two-pass source or supplied statistics when bounded execution is requested.
Stateful filters preserve continuity across blocks.

### 3. Spectral measurements and channel comparison

**Dependencies** Existing STFT and magnitude/power results, with the normalization
conventions from phase 2. Primary location: `packages/core/src/features/`,
`packages/core/src/stft/` and `packages/visualization` for projections.

- [ ] **Frequency-band energy.** Measure configurable named bands from a specified linear
      spectral quantity. Document edge-bin weighting, one-sided scaling, relative versus
      absolute values and units. Test known tones, overlapping bands, out-of-range bands
      and normalization across sample rates.
- [ ] **Power spectral density (PSD).** Implement periodogram and Welch estimates with
      explicit detrending, window normalization, overlap, one-sided scaling and units such
      as amplitude squared per hertz. Verify frequency-integrated power, noise spectra and
      SciPy parity. Support bounded accumulation of segments.
- [ ] **Spectral flatness and contrast.** Define the spectrum quantity, frequency bands,
      numerical floor and quantile behavior. Verify silence, pure tones, noise and
      multiple channels using independent fixtures.
- [ ] **Phase and cross-channel analysis.** Extract phase from complex coefficients and
      implement phase difference, cross-correlation with delay estimates, cross-power
      spectral density and magnitude-squared coherence. Verify known phase shifts, sample
      delays and correlated/independent signals. Document phase wrapping and
      zero-magnitude behavior.
- [ ] **Reference spectrum and deviation.** Allow callers to derive or supply a versioned
      reference PSD or band-energy vector from a baseline time range. Calculate
      differences or log ratios against matching units, frequency axes and conventions.
      Verify known gain changes, missing reference frequencies and zero floors.

**Checkpoint** A caller can compare the spectra or frequency-band measurements of two
channels and inspect how a selected interval differs from a reference spectrum. The units
and reference configuration remain available to custom visuals.

### 4. Fourier compatibility and reconstruction

**Dependencies** Existing complex STFT and its numerical contract. Can proceed
independently of new scalar features. Primary location: `packages/core/src/dsp/` and
`packages/core/src/stft/`.

- [ ] **Inverse FFT.** Reuse the forward FFT implementation where practical and add real
      inverse reconstruction from one-sided complex coefficients with explicit scaling and
      Hermitian reconstruction. Compare impulse, DC, Nyquist, complex coefficient and
      random round trips against NumPy.
- [ ] **Inverse STFT.** Implement weighted overlap-add reconstruction using recorded
      forward window and hop, explicit original sample count and reconstruction coverage.
      Define behavior for uncovered samples at zero-valued window boundaries, and verify
      reconstructable regions, padding, overlapping frames and supported windows.
- [ ] **Additional FFT sizes and framing conventions.** Evaluate a browser-compatible FFT
      strategy for non-power-of-two lengths, including 400, and add explicit centered
      framing and padding modes where required by reference profiles. Verify existing
      radix-2 results, reference coefficients, coordinate metadata, short inputs and chunk
      equivalence.
- [ ] **Instantaneous frequency and reassigned coordinates.** Introduce phase-derived
      frequency estimates and evaluate reassigned spectrograms using documented
      derivative/window conventions. Verify stationary and swept tones, low-energy
      behavior and valid coordinates.

**Checkpoint** Forward and inverse operations round-trip within measured tolerances for
supported coverage. The FFT and framing options needed by the first log-Mel model profile
are available without changing existing defaults.

### 5. Advanced acoustic features and time-frequency transforms

**Dependencies** Existing features and phases 1–4 as needed by each algorithm. Primary
location: `packages/core/src/features/` and transform-specific modules in
`packages/core/src/`.

- [ ] **Delta and delta-delta features.** Estimate temporal derivatives of MFCCs or
      another feature matrix with an explicit regression window, edge handling and time
      units. Verify constant and ramp inputs, reference values and chunk-boundary context.
- [ ] **PCEN (per-channel energy normalization).** Define input magnitude scaling,
      compression parameters, smoothing initialization and persistent state. Compare
      against configured librosa fixtures and verify equivalence across arbitrary chunk
      boundaries.
- [ ] **Pitch and voicing.** Implement a reference fundamental-frequency estimator, such
      as YIN, with configurable frequency bounds. Return pitch in hertz and
      voicing/confidence metadata with explicit unvoiced behavior. Verify known tones,
      harmonics, chirps, silence and noise.
- [ ] **Onset detection.** Build an onset-strength sequence and a documented
      peak-selection policy on existing spectral primitives. Report source-relative event
      times and verify synthetic attacks, repeated notes and edge behavior.
- [ ] **Constant-Q transform (CQT).** Define bins per octave, minimum frequency, variable
      window lengths and normalization. Validate logarithmically spaced bin coordinates,
      tone localization, reference parity and resource bounds.
- [ ] **Chroma features.** Aggregate pitch-class energy using explicit tuning, octave
      mapping and normalization. Verify pitch-class periodicity and chord fixtures, with a
      documented chroma axis.
- [ ] **Continuous wavelet transform (CWT).** Start with a defined wavelet family,
      scale-to-frequency mapping and edge convention. Verify transient localization,
      chirps, scale-dependent frequency coordinates, reference values and bounded
      execution where supported.

**Checkpoint** A headless caller can produce time-aligned feature series and additional
time-frequency representations, with each operation independently documented and
validated. Add nonuniform coordinate support to visualizations as required by CQT and CWT.

### 6. Composable preprocessing and model profiles

**Dependencies** Signal preparation and normalization, existing Mel/MFCC transforms, and
any FFT/framing changes required by the selected model. Primary location: a headless
interoperability module built on `packages/core` with execution support in
`packages/workers`.

- [ ] **Pipeline and segmentation.** Define a typed configuration for ordered, reusable
      operations and source-time mapping. Support fixed-length segments, overlap,
      truncation, padding, masks and empty/short inputs. Verify segment boundaries and
      timestamps through resampling and centered frames.
- [ ] **Model input normalization.** Support fixed training statistics and
      recording/segment statistics with explicit axes and scope. Verify deterministic
      behavior under batching and constant inputs. Retain the configured log scale and
      reference independently of visualization settings.
- [ ] **Versioned waveform profile.** Implement one specific Wav2Vec2 configuration with
      its effective sample rate, normalization, padding and mask policy. Compare the
      prepared arrays and masks against the pinned reference extractor.
- [ ] **Versioned log-Mel profiles.** Implement one specific Whisper configuration and one
      PANNs configuration after their transform requirements are satisfied. Use
      deterministic waveform fixtures and compare tensor shapes, values, normalization,
      time mapping and padding against their pinned preprocessing code.

**Checkpoint** A caller can select a documented profile and obtain model-compatible
numerical inputs from the same PCM source used by the viewer. Profile identity and
effective settings are reproducible and independent of viewport, color map or display
dynamic range.

### 7. Tensor interoperability, execution and datasets

**Dependencies** Phase 6 profiles and the existing worker lifecycle. Primary location: the
interoperability layer, `packages/workers`, and `packages/annotations` for dataset
interchange.

- [ ] **Tensor interchange.** Provide typed array data with explicit data type, shape,
      dimension order and ownership, including waveform and time-frequency layouts.
      Implement only necessary transposition and packing. Verify indexing across channels,
      frames and bins and compatible copy/transfer behavior.
- [ ] **Runtime integration examples.** Demonstrate converting prepared tensors to ONNX
      Runtime Web and TensorFlow.js inputs through optional adapters or recipes. Compare
      model input and output shapes using a small reproducible inference example. Keep
      runtime lifecycles and dependencies outside the DSP core.
- [ ] **Bounded batch and worker processing.** Add cancellable async iteration over
      recordings and segment batches, with maximum in-flight jobs and byte budgets for
      input, workspaces and output. Verify backpressure, stale-result rejection, transfer
      ownership, batch parity, cancellation and cleanup. Document random-access and
      whole-recording dependencies for stateful operations.
- [ ] **Data augmentation.** Introduce seeded gain/noise mixing, time masking, frequency
      masking and time/frequency transformations where their coordinate mapping is
      defined. Verify reproducibility, shape, valid mask bounds and label/annotation
      transformations for time-altering augmentation.
- [ ] **Dataset export.** Stream segments, features and source-linked labels with a
      manifest containing profile identity, source ID, covered time/frequency ranges,
      layout, dtype and annotation provenance. Reuse the Web Annotation model and support
      a simple documented JSON/typed-array interchange with a Python round-trip example.
      Preserve recording or group identity so downstream tools can keep overlapping
      segments together when splitting datasets.

**Checkpoint** Prepare and export an annotated dataset through a bounded worker path, then
consume a prepared batch from an external model runtime. Verify memory use by varying
recording length and batch size under fixed budgets.

### 8. Feature and prediction visualization

**Dependencies** Numerical outputs from phases 3–5, tensor and provenance conventions from
phases 6–7, and reusable plot roots from the
[component plan](component-building-blocks.md). Primary location:
`packages/visualization`, `packages/viewer`, React and Solid bindings, and playground
recipes.

- [ ] **Spectrum and feature plots.** Add independently usable spectrum/PSD plots,
      reference-spectrum comparisons and time-series feature tracks. Reuse physical
      coordinate mappings, units, cursor readouts, selections and shared time where
      appropriate. Verify selected-interval analysis and synchronized plots across
      channels.
- [ ] **Alternative transform surfaces.** Render supported CQT and wavelet outputs using
      their actual frequency or scale coordinates. Add pitch, onset and band-energy
      overlays as optional layers. Verify axes, readouts, selections and rendering with
      uneven frequency spacing.
- [ ] **Prediction tracks and overlays.** Define model-supplied frame scores, time
      intervals, time-frequency regions and confidence values with model/profile
      provenance. Map segment offsets and model frame timing to source seconds. Support
      synchronized prediction inspection, optional thresholding and explicit conversion to
      user annotations using the existing interchange contract.
- [ ] **Embedding inspection.** Accept timestamped embedding vectors with documented
      dimensions and model identity. Support external two-dimensional projections through
      a custom or reusable plot and link selected points to waveform/spectrogram regions.
      Verify bounded loading and navigation across recordings.
- [ ] **End-to-end integration recipes.** Demonstrate standalone headless preprocessing,
      channel comparison with a reference spectrum, and model inference with synchronized
      predictions in both Vite playgrounds. Verify that custom visuals can consume
      intermediate numerical results and that high-frequency playback or cursor updates
      reuse cached data and rendering resources.

**Checkpoint** Model outputs and conventional DSP outputs can be explored together in a
browser while retaining source alignment, annotation interoperability and independent
component composition.

## Validation and release gates

For every numerical operation, document the formula, effective configuration, expected
error, supported precision, required state, input/output shape and units. Add
deterministic fixtures against pinned NumPy, SciPy, librosa or model reference
implementations as applicable. Include these checks in each phase.

- [ ] Mathematical properties, including impulse response, alias rejection, energy,
      reconstruction, phase relationships and finite behavior near zero.
- [ ] Shape, layout, time and frequency coordinates, channel metadata, dtype and
      validation of unsupported inputs.
- [ ] Batch/chunk/worker equivalence where supported, including irregular chunk sizes,
      final padding, seek semantics, cancellation and state reset.
- [ ] Memory and performance measurements with representative short and long recordings,
      multiple channels, sample rates from 8 to 96 kHz and fixed input/output/cache
      budgets. Record latency, throughput, maximum working-set estimates and browser frame
      gaps in the existing benchmark harness.
- [ ] Model profile parity using deterministic fixtures and pinned preprocessing versions.
      Where a reference model can be exercised, compare its outputs within documented
      tolerances as an integration check.
- [ ] Browser and runtime adapter checks, including source replacement, disposal, stale
      results and synchronized source-time projection.

Use the existing verification commands `pnpm exec vitest run packages/core/test`,
`pnpm typecheck`, `pnpm build`, and `pnpm test:browser` for the relevant scope. Extend the
`validation:*:report` and benchmark scripts with focused scenarios as each algorithm
becomes available. Record measured tolerances and performance results before declaring a
capability stable.

## Dependencies and parallel work

| Workstream                            | Can start after                                                    |
| ------------------------------------- | ------------------------------------------------------------------ |
| Channel mixing and resampling         | Existing PCM contracts                                             |
| Signal normalization and filters      | PCM operations and ownership conventions                           |
| Spectral features, PSD and coherence  | Existing STFT and agreed scaling conventions                       |
| Inverse FFT and STFT                  | Existing complex STFT                                              |
| Pitch, deltas, PCEN, CQT and wavelets | Their respective numerical inputs and metadata conventions         |
| First waveform model profile          | Resampling, mixing, normalization and segmentation                 |
| First log-Mel model profiles          | Exact FFT, framing, filter bank and value-processing compatibility |
| Tensor exports and batch execution    | Profile and buffer ownership contracts                             |
| Feature plots and prediction overlays | Corresponding result contracts and shared component contexts       |

The next implementation milestone is channel handling and resampling. It establishes a
reusable signal preparation path for both raw-waveform DNNs and conventional spectral
analysis. Fourier compatibility and independent spectral feature work can advance in
parallel after the relevant contracts have been defined.

## References

- [SciPy signal processing](https://docs.scipy.org/doc/scipy/reference/signal.html) for
  resampling, filter design, correlation, PSD and coherence.
- [NumPy FFT](https://numpy.org/doc/stable/reference/routines.fft.html) for Fourier and
  inverse transform conventions.
- [librosa feature extraction](https://librosa.org/doc/latest/feature.html) and
  [PCEN](https://librosa.org/doc/0.10.2/generated/librosa.pcen.html) for feature and
  normalization conventions.
- [Wav2Vec2 feature extraction](https://huggingface.co/docs/transformers/model_doc/wav2vec2)
  for waveform input normalization, sample rate and padding.
- [Whisper audio preprocessing](https://github.com/openai/whisper/blob/main/whisper/audio.py)
  and
  [PANNs reference implementation](https://github.com/qiuqiangkong/audioset_tagging_cnn)
  for model-specific spectral inputs.

Pin the exact library or model reference revision used at implementation time and record
it in the associated validation metadata and ADR.
