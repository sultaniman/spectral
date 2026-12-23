# Audio engineering and measurement

**Status** Proposed implementation plan.

This plan follows the
[Spectral product and technical specification](../specs/spectral-product-and-technical-spec.md)
and builds on the [DSP and audio DNN expansion plan](dsp-and-dnn-expansion.md) and the
[composable audio visualization components plan](component-building-blocks.md).

## Goal

Extend Spectral with browser-native audio measurement, critical listening, recording
quality inspection, reference comparison and non-destructive signal processing. Audio
engineers working in recording, mixing, mastering, broadcast, restoration and acoustic
measurement should be able to inspect recorded signals, reproduce measurements and
audition the regions or channels that explain a result.

Provide each measurement as a headless numerical operation and each meter or inspection
tool as an independently usable component. Demonstrate complete workflows using the
existing playgrounds. Live input is a subsequent milestone outside the initial product
scope.

## Foundation and dependencies

| Engineering capability         | Reuse from Spectral and the DSP plan                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Source integrity               | PCM and `AudioSource`, file metadata, decoding providers, DSP phase 1 resampling and channel mixing           |
| Level and loudness measurement | Existing RMS features and decibel conversion, DSP phases 1–2 resampling, gain and filters                     |
| Frequency analysis             | Complex STFT, DSP phase 3 PSD, band energy, phase, cross-correlation, coherence and reference spectra         |
| Stereo analysis                | DSP phase 1 channel mixing and phase 3 cross-channel measurements                                             |
| Restoration and audition       | DSP phase 2 filtering, phase 4 inverse FFT/STFT and phase 5 pitch and onset features where useful             |
| Comparison and reporting       | Shared timeline, selection, annotation, player, component contexts and DSP phase 8 spectrum and feature plots |
| Bounded execution              | Worker cancellation, chunked source reads, processing state and memory limits                                 |

DSP plan phase numbers in this document refer to the DSP and audio DNN expansion plan.
General-purpose transforms, filters, resampling, channel operations and features retain
their implementation sequence there. Engineering-specific requirements below extend those
primitives through measurement conventions, test cases and application workflows.

## Architecture and measurement contracts

```mermaid
flowchart TD
  S[PCM or AudioSource] --> M[Measurement and quality analysis]
  R[Optional reference source] --> M
  S --> P[Non-destructive processing]
  P --> D[Derived PCM]
  D --> M
  S --> L[Listening and monitoring]
  D --> L
  R --> L
  M --> V[Meters, plots and event overlays]
  M --> E[Measurement reports and annotations]
  D --> W[Audio export]
  L --> V
```

- Place measurement algorithms and reusable processing functions in `packages/core`, using
  existing PCM, feature, spectral and result contracts. Keep units, precision, bounds and
  numerical behavior available in headless results.
- Extend `packages/audio-file` with source-preserving decoding and audio export providers.
  Keep file operations independent of analysis and processing.
- Use `packages/workers` for bounded file analysis, reductions, region inspection and
  derived audio rendering. Stateful operations retain filter history and absolute sample
  positions across chunks.
- Reuse `packages/visualization` for numerical projections and `packages/viewer` for
  browser plot lifecycles. Build React and Solid meters, analyzers and controls on the
  shared component contracts.
- Extend playback and monitoring through `packages/player` or an optional browser audio
  integration built on its transport contract. Keep monitoring gain, channel routing and
  playback effects distinct from measured source or explicitly rendered derived PCM.
- Use the existing source-relative timeline and annotation interchange for quality events.
  Retain source identity throughout measurements, playback and report export. Represent
  comparisons between recordings with explicit source timelines and alignment offsets.
- Establish new package boundaries when independent consumers justify them. Record
  accepted numerical, transport and interchange decisions in ADRs.

### Units and calibration

| Quantity                          | Required convention                                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Sample peak, RMS and crest factor | Explicit full-scale amplitude reference, RMS reference convention, channel and interval scope                 |
| True peak                         | Estimated intersample peak in dBTP using a documented interpolation method and sample rate                    |
| Loudness                          | LUFS (absolute) or LU (relative), measurement duration, channel layout, weighting and gating profile          |
| Spectrum and PSD                  | Document window gain, one-sided scaling, amplitude or power reference, frequency resolution and density units |
| Stereo correlation and phase      | Defined normalization, averaging interval, channel order, phase units and behavior at zero energy             |
| Frequency response and distortion | Reference input, measurement method, bandwidth, test level and ratio units                                    |
| Acoustic sound pressure           | Physical calibration, microphone sensitivity and gain, reference pressure and calibration provenance          |

Use the source amplitude unit when a physical calibration is available. Label measurements
in dBFS only when the digital full-scale reference is defined. Enable sound pressure level
measurements in dB SPL only through an explicit calibrated input path. Preserve the
existing [raw spectrum](../adr/magnitude-and-power.md) and
[decibel conversion](../adr/decibel-conversion.md) contracts and introduce calibrated
spectral scaling as explicit operations.

Measurement results identify source and channel layout, source and effective sample rates,
analyzed half-open sample/time interval, effective configuration, units, reference,
precision and method version. Include a validity state for unavailable measurements,
including silence, insufficient duration, invalid calibration and unsupported channel
layouts. Running measurements carry their covered interval and completion state. Display
smoothing, viewport range and monitor gain are separate presentation and playback
settings.

## Implementation sequence

### 1. Source integrity and basic measurement

**Dependencies** Existing PCM, decoding, STFT and RMS contracts, plus DSP phases 1–3 as
required for each operation.

- [ ] **Native-rate PCM access.** Add a source-preserving WAV PCM provider with explicit
      sample-format conversion, sample rate, channel order, bit depth and full-scale
      mapping. Support bounded range reads for supported seekable uncompressed files.
      Evaluate WAVE_FORMAT_EXTENSIBLE channel masks and additional lossless decoder
      providers. Record encoded and decoded rates and any resampling for browser-decoded
      inputs. Verify integer and float WAV samples, multichannel order, malformed
      metadata, amplitude extrema and native-rate frequency coordinates.
- [ ] **Sample and level measurements.** Extend the DSP plan's peak, RMS, DC and clipping
      summaries with crest factor, peak locations, duration, headroom and
      interval-specific per-channel statistics. Define digital full scale, silence,
      over-range float samples and empty intervals. Verify known signals, gain changes,
      channel isolation, exact sample offsets and bounded reductions.
- [ ] **Calibrated spectrum analyzer.** Reuse DSP phase 3 band energy and PSD. Add
      window-corrected tone amplitude, power and density projections with explicit
      DC/Nyquist handling, averaging, peak hold and frequency resolution. Verify known
      peak levels, off-bin tones, noise power, integrated PSD and different window and FFT
      lengths. Keep display smoothing and peak hold reset behavior explicit.
- [ ] **Measurement range and readouts.** Compute full-record and selected-interval
      summaries using source sample coordinates. Display original and effective rates,
      channel layout, sample index, time, units and measurement validity. Verify
      selections at fractional sample boundaries, source replacement and playback
      synchronization.

**Checkpoint** A caller can inspect a native-rate PCM recording, measure its levels and
frequency content, and reproduce the results from a headless or bounded source workflow.

### 2. Loudness, true peak and dynamics

**Dependencies** Phase 1 level reference and source integrity, DSP phase 1 band-limited
resampling and phase 2 gain and filtering.

- [ ] **True-peak measurement.** Implement an oversampled peak estimator using a
      documented interpolation filter, intersample peak policy and block-boundary state.
      Return per-channel and programme maximum true peak, with optional time location.
      Validate against the supported profile of
      [ITU-R BS.1770](https://www.itu.int/rec/R-REC-BS.1770-5-202311-I/en) and
      high-frequency, phase-offset and intersample-overshoot fixtures.
- [ ] **Programme loudness.** Implement a named BS.1770-5 profile with K-weighting,
      channel-layout weights and gated integration for supported sample rates and layouts.
      Return integrated loudness and time-series momentary and short-term loudness
      following [EBU Tech 3341](https://tech.ebu.ch/docs/tech/tech3341.pdf). Verify mono,
      stereo, supported surround layouts, silence, gain differences, duration and gate
      behavior. Use explicit channel layouts and validate the filter at each supported
      rate.
- [ ] **Loudness range and dynamics.** Implement LRA following
      [EBU Tech 3342](https://tech.ebu.ch/docs/tech/tech3342.pdf), with
      sufficient-duration signaling. Provide peak-to-loudness ratio, crest-factor tracks
      and configurable envelope statistics with named definitions. Verify dynamics across
      level steps, changing programme loudness and short recordings.
- [ ] **Incremental meters.** Support level and loudness measurement over irregular chunks
      with persistent filter and integration state. Define reset, seek, partial and final
      results. Use bounded accumulation or a suitable two-pass source for exact gated and
      percentile statistics, and identify any separately offered approximate running
      estimates. Verify chunk equivalence, EOF and fixed memory budgets.
- [ ] **Loudness targets and gain planning.** Provide a versioned target containing
      integrated-loudness and true-peak limits, a measured gain recommendation, and
      predicted headroom. Use [EBU R128](https://tech.ebu.ch/publications/r128/) as the
      first named delivery profile. Allow application-defined targets. Verify
      already-normalized, silent, short and peak-constrained sources, and remeasure any
      actually processed output.
- [ ] **Meter components.** Provide independently usable level meters with hold/reset,
      true-peak indicators, loudness readouts and synchronized loudness/dynamics tracks.
      Verify reset and measurement scope, scale labels, accessible values and
      viewport-independent measurements. Validate standards-related meters using the
      published [EBU Loudness Test Set](https://tech.ebu.ch/loudness/), recording
      supported profiles and measured tolerances.

**Checkpoint** Complete a loudness and peak assessment of a recording or selected interval
and display the result using reusable meters. Publish validation results before making a
standards-compliance claim.

### 3. Stereo and multichannel inspection

**Dependencies** DSP phase 1 explicit channel mixing, phase 3 cross-channel analysis and
reusable plot roots from the component plan.

- [ ] **Mid/side and channel matrix.** Provide reversible stereo mid/side encoding and
      decoding with a documented normalization convention, explicit mono downmix and
      configurable channel routing using shared mixing primitives. Verify round trips,
      identical and opposite-polarity inputs, amplitude and channel metadata.
- [ ] **Stereo measurements.** Extend phase and coherence results with time-domain
      correlation, level balance, mid/side energy ratios and mono compatibility summaries.
      Define averaging windows, channel pair identity and silence handling. Verify mono,
      opposite polarity, independently generated noise, delay and gain imbalance.
- [ ] **Stereo imaging and waveform components.** Add a goniometer/vectorscope with
      defined channel-to-axis mapping, correlation meter, channel balance meter and
      oscilloscope with selectable scale and time range. Allow independent L/R and
      mid/side views, and reuse synchronized waveform, cursor and selection semantics.
      Verify known in-phase and opposite-phase geometry and bounded point reduction.
- [ ] **Multichannel measurement workflow.** Support independent channel views and
      explicitly selected channel pairs. Retain channel layout and distinguish
      per-channel, pair-wise and programme measurements in exported results. Verify
      selections and channel changes across linked plots.

**Checkpoint** A caller can diagnose stereo imbalance, polarity inversion and potential
mono cancellation using numerical results, channel views and stereo imaging components.

### 4. Recording quality inspection

**Dependencies** Phase 1 summaries, DSP phase 2 filters and quality measurements, phase 3
spectral and cross-channel measurements, and annotation model.

- [ ] **Time-domain event detection.** Detect configurable silence, dropouts, clipped or
      over-range regions, DC offset, discontinuities and probable clicks/pops. Return
      sample-aligned intervals or markers, measured evidence, thresholds and channel
      identity. Verify minimum duration, event merging, chunk-boundary continuity, noise
      and legitimate transients.
- [ ] **Noise and interference inspection.** Estimate noise floor and SNR with a supplied
      noise-only interval or an explicitly named estimation method. Detect narrowband
      interference, including configurable 50/60 Hz hum and harmonics, using calibrated
      spectra and band measurements. Verify reference noise, hum amplitudes, mixed signals
      and legitimate harmonics.
- [ ] **Channel quality indicators.** Identify configurable level imbalance, possible
      polarity reversal, sustained negative correlation and channel time offsets. Report
      measured values and evidence. Verify intentional stereo effects, disconnected
      channels and delayed correlated inputs.
- [ ] **Quality event overlays and reports.** Adapt detected events to the existing Web
      Annotation data model with source, time, frequency and channel semantics where
      applicable. Support filtering, navigation, audition, manual confirmation and export.
      Preserve the detector and version, measurement values and thresholds in report
      provenance.
- [ ] **Detector validation.** Build labeled synthetic recordings with planted defects and
      licensed real audio containing both defects and legitimate transients or tonal
      content. Record timing error, missed events and false positives by detector and
      configuration. Expose suspected defects as reviewable findings.

**Checkpoint** Scan a recording for specified quality events, navigate and audition a
finding on the timeline, and export a reproducible quality report with source-linked
annotations.

### 5. Critical listening and reference comparison

**Dependencies** Existing player and shared timeline, DSP phases 1–3 mixing, filters,
delay and reference spectra, DSP phase 4 reconstruction for time-frequency audition, and
component-plan synchronization extensions for distinct recordings.

- [ ] **PCM monitoring and precise playback.** Extend the existing transport with a
      PCM-capable browser playback path for derived or selected signals. Retain native
      media playback for compatible encoded sources. Support sample-index selection,
      repeatable gapless region loops where supported, seek and playback rate. Define
      scheduling precision, latency and source-to-playback time mapping. Verify region
      endpoints and repeated loops with captured deterministic output, source replacement
      and teardown.
- [ ] **Channel and frequency audition.** Add channel solo/mute, mono and mid/side
      monitoring, and band-limited audition using the shared channel and filtering
      operations. Expose selection-relative playback with explicit filter cutoff,
      transition and delay behavior. For time-frequency masks, use phase-preserving
      complex coefficients and validated inverse STFT. Verify impulse and tone isolation,
      reconstruction and monitor bypass.
- [ ] **Recording alignment.** Compose cross-correlation and explicit time-offset
      operations to estimate and adjust sample alignment between a reference and test
      recording. Handle mismatched sample rates through the shared resampler, including
      delay and coverage. Verify known integer delays, fractional-delay behavior where
      supported, ambiguous alignments and unequal durations.
- [ ] **Loudness-matched A/B comparison.** Link independent source timelines through
      explicit offsets and switch monitoring between aligned recordings or between
      original and processed PCM. Offer peak, RMS or integrated-loudness matching with
      declared measurement scope, gain and headroom. Use controlled transitions and verify
      switch timing, matching accuracy and independent source identity.
- [ ] **Difference and reference views.** Reuse spectrum/PSD comparisons and supply
      aligned difference PCM, null-test residual levels and residual spectrum. Expose any
      applied gain, resampling, polarity or alignment correction. Verify identical
      sources, known gain/phase differences, delay, distortion and shared overlapping
      intervals.

**Checkpoint** Load a reference and test recording, align a selected passage, compare
matched playback and spectra, and inspect and listen to their difference.

### 6. System and acoustic measurement

**Dependencies** Calibrated spectrum and phase measurements, DSP phase 3
cross-power/coherence and phase 4 inverse FFT, plus native-rate access and recorded
reference signals.

- [ ] **Reference signal generation.** Provide reproducible sine, multitone, impulse,
      linear/logarithmic sweep and seeded white/pink noise sources with requested
      amplitude, frequency, duration and sample rate. Verify spectral content,
      repeatability, gain and sample boundaries.
- [ ] **Impulse and transfer response.** Measure a system from supplied excitation and
      recorded response using documented correlation, deconvolution or cross-spectral
      estimators. Report impulse response, magnitude, phase and coherence with valid
      frequency ranges and unreliable-bin handling. Verify known FIR/IIR systems, gain,
      delay, noise and frequency-dependent response against independent references.
- [ ] **Group delay and decay.** Derive group delay from unwrapped phase on valid
      frequency intervals. Add impulse-response decay curves and reverberation-time
      estimates with defined filtering, noise-floor and fit-range requirements. Verify
      synthetic delays and known exponential decays, insufficient decay and noisy
      measurements.
- [ ] **Distortion measurement.** Implement THD and THD+N for defined test-tone and
      bandwidth conditions. Specify fundamental estimation, harmonic inclusion, residual
      measurement, weighting and denominator convention. Verify known harmonic amplitudes,
      injected noise, near-Nyquist limits and insufficient resolution.
- [ ] **Physical calibration.** Accept caller-supplied calibration factors and metadata
      for microphone or instrument measurements. Define calibration validity, reference
      units and the input gain and channel configuration associated with calibration.
      Verify known reference pressures, gain changes and missing calibration.
- [ ] **Measurement plots.** Add shared frequency-response (magnitude and phase),
      group-delay, impulse-response and decay plots with reference overlays, physical
      units, accessible readouts and exportable numerical data. Reuse DSP phase 8 spectrum
      plots and shared geometry.

**Checkpoint** Measure a recorded test signal against its reference, inspect impulse and
transfer response and distortion, and reproduce the result with a documented measurement
configuration.

### 7. Non-destructive processing and restoration

**Dependencies** DSP phases 1–2 gain, resampling and filters, phase 4 inverse STFT, phase
5 features where applicable, and phases 2, 4 and 5 of this plan for measurement, defect
inspection and audition.

- [ ] **Equalization.** Extend shared filter design with parameterized bell, shelf, pass
      and notch filters and expose their response and phase. Support ordered filter chains
      and synchronized response plots. Verify cutoff, gain, Q, numerical stability, filter
      state and predictable delay.
- [ ] **Dynamics processing.** Implement compressor, expander/gate and limiter primitives
      with explicit threshold, ratio, knee, detector, attack/release, linking and
      lookahead when applicable. Return gain-reduction tracks and latency metadata. Verify
      known level steps, envelope behavior, short inputs, transients, chunk continuity and
      remeasured true peaks for any true-peak limiter profile.
- [ ] **Spectral masks.** Define editable attenuation masks in source time and frequency,
      project them onto explicit complex STFT cells and reconstruct through the DSP plan's
      inverse STFT. Support region audition and smooth boundaries with documented
      interpolation and overlap-add coverage. Verify all-pass and zero masks, retained
      phase, region coordinates and reconstruction error.
- [ ] **Restoration operations.** Compose DC removal, hum notches, configurable noise
      reduction using a reference noise profile, and local de-click repair. Report
      effective parameters and modified region. Verify known defect reduction, retained
      signal content, discontinuities and boundaries. Use controlled listening comparisons
      and numerical measurements on licensed recordings.
- [ ] **Processing chain and preview.** Define a serializable ordered chain referencing an
      immutable source and selected intervals, with independent preview and committed
      render configuration. Preserve channel identity, gain, transform latency, original
      duration and source-time mapping. Support editing operation parameters, bypass and
      revision history through application-owned state. Verify reordering, repeated
      renders, selection boundaries, cancellation and sample ownership.
- [ ] **Rendered audio export.** Render to owned PCM or a bounded output stream and add a
      WAV export provider with explicit sample rate, channel layout, sample format,
      quantization and clipping policy. Support optional seeded dither when reducing to
      integer precision. Measure the rendered result for selected loudness and true-peak
      targets. Verify metadata and sample round trips, overflow, quantization, dither
      reproducibility, output limits and cancelled exports.

**Checkpoint** Apply a documented processing chain to a recording or region, audition
changes with A/B comparison, remeasure the derived output and export it as a new audio
resource.

### 8. Live measurement and monitoring (subsequent milestone)

**Dependencies** Stateful DSP and metering algorithms, bounded incremental execution,
browser audio integration and a dedicated live-source contract. Settle the relevant
product scope and real-time transport contract in a specification before stabilizing
public live APIs.

- [ ] **Live source adapter.** Accept microphone and application-supplied audio streams or
      audio graph inputs through a browser integration. Record actual sample rate, channel
      configuration, capture settings and input clock. Define permission, pause, device
      change, discontinuity, overflow and end-of-stream behavior. Test synthetic inputs
      and lifecycle before microphone integration.
- [ ] **Real-time processing path.** Evaluate AudioWorklet for bounded audio-thread work,
      using workers for heavier analysis and a defined bounded buffer and overflow policy.
      Keep the numerical algorithms reusable in file and live processing. Verify sequence
      continuity, latency, throughput, reset, dropped-block reporting and equivalence to
      offline measurements for the same captured PCM.
- [ ] **Live visualization.** Reuse spectrum, waveform/oscilloscope, spectrogram, level,
      loudness and stereo imaging components with a rolling time window and sample-clock
      timestamps. Decouple visual refresh from audio block processing. Verify gaps, device
      changes, UI responsiveness and cleanup.
- [ ] **Live measurement capture.** Allow explicit measurement sessions, meter reset and
      report export over the actual covered interval. Support optional recording through
      an application-managed sink and source identity for saved annotations. Verify
      partial/final statistics and bounded retention during long sessions.

**Checkpoint** Run bounded live measurements with clearly identified source-clock coverage
and measured latency, and reproduce the recorded measurements through the file-analysis
path.

## Integration recipes and interchange

- [ ] **Mastering inspection.** Load a stereo mix, inspect calibrated spectrum, loudness,
      true peak, crest factor and stereo image, compare with a reference, and export a
      measurement report with a caller-selected target profile.
- [ ] **Recording quality review.** Load a long recording through a bounded PCM provider,
      scan for quality findings, audition selected events, add manual annotations and
      export the findings and annotations for downstream review.
- [ ] **System measurement.** Generate a test signal, load a recorded response, inspect
      transfer response and distortion, and export units, calibration and reference
      configuration.
- [ ] **Restoration preview.** Inspect a defect, apply a filter or spectral mask, compare
      source and derived audio, measure residual changes and export processed PCM/WAV.
- [ ] **Reusable component gallery.** Demonstrate meters, stereo imaging, oscilloscope,
      spectrum, response and feature plots in both playgrounds with the same underlying
      headless APIs. Verify standalone use, independent display settings, linked
      selections, keyboard interaction, accessible value text and disposal.
- [ ] **Measurement report export.** Provide a versioned machine-readable JSON report with
      optional CSV series export. Include source identity, region, channel/layout, units,
      effective configuration, validity/completion, calibration and reference/profile
      versions, measured values and quality events. Reuse Web Annotation JSON-LD for
      source-linked regions. Verify numerical round trips, coordinate precision and
      reproducibility from the recorded configuration. Document serialization of
      unavailable and silence-related values.

## Validation and release gates

- [ ] Record equations, units, references, algorithm settings, precision, supported
      rates/layouts, boundary conditions and measured tolerances for every measurement and
      processor. Keep implementation decisions in `docs/adr/` and fixtures and reports
      under `validation/`.
- [ ] Use independent NumPy/SciPy references, applicable standards test signals and
      deterministic fixtures covering silence, full-scale and over-range float PCM,
      intersample peaks, known harmonics, multichannel polarity, delays, filters, sweeps,
      noise and injected defects. Pin reference and test-set versions and respect fixture
      redistribution licenses.
- [ ] Validate file-rate preservation, signal scaling, channel mapping, sample
      coordinates, render latency, reconstruction, standard-specific test tolerances and
      unavailable measurement states. Extend coverage across 44.1, 48, 96 and 192 kHz
      where supported, with explicit validation of additional rates.
- [ ] Verify dense, chunked and worker equivalence where supported, including irregular
      chunk sizes, unknown duration, EOF, seek/reset, cancellation and stale results.
      Record algorithm workspace and output budgets and any whole-record or second-pass
      requirements.
- [ ] Benchmark long stereo and multichannel recordings, concurrent meter/plot updates,
      repeated audition and comparison, processing preview and export. For live analysis,
      measure audio processing deadlines, dropped blocks, end-to-end latency and UI frame
      gaps using reproducible environments and configurations.
- [ ] Run relevant package tests, `pnpm typecheck`, `pnpm build` and `pnpm test:browser`
      for the implemented scope. Publish measured numerical and performance reports before
      declaring each milestone stable.

## Priorities and independent workstreams

| Priority | Workstream                                        | Can start after                                                         |
| -------- | ------------------------------------------------- | ----------------------------------------------------------------------- |
| P0       | Source integrity and basic measurements           | Existing PCM, file and feature contracts                                |
| P0       | Loudness, true peak and dynamics measurement      | Full-scale conventions and DSP phases 1–2                               |
| P0       | Calibrated spectrum                               | Existing STFT and DSP phase 3 scaling/PSD                               |
| P1       | Stereo and multichannel inspection                | DSP phases 1 and 3                                                      |
| P1       | Quality event detection and reports               | Basic measurements, corresponding DSP features and annotation contracts |
| P1       | Frequency/channel audition and selection playback | Shared filters, mixing and PCM playback contract                        |
| P2       | Reference alignment, A/B and null tests           | Delay, gain and independent source synchronization                      |
| P2       | System and acoustic measurement                   | Calibrated spectra, cross-spectral analysis and reconstruction          |
| P3       | Processing, restoration and export                | Shared filters, inverse STFT, measurement and audition contracts        |
| P4       | Live measurement                                  | Stateful bounded operations and live browser integration                |

Start with native-rate PCM access, full-scale measurement conventions and basic calibrated
meters. Loudness and true peak can proceed as soon as the shared resampling and filtering
primitives are available. Spectrum, stereo and quality inspection can advance as their
respective DSP and visualization contracts stabilize.
