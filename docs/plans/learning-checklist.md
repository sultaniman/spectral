# Spectral learning checklist

**Current focus** Composable audio playback and transport synchronization.

Check off a topic once you can explain it, work through a small example, and relate it to
Spectral's implementation or a numerical reference. Add new topics as development
progresses.

## Audio fundamentals and ingestion

- [ ] **Digital audio and PCM.** Understand sample rate, amplitude, bit depth, sample
      frames, channels, duration, and real-valued waveform samples.
- [ ] **Sampling theory.** Understand the Nyquist frequency, aliasing, and why sample rate
      limits the frequencies that can be represented.
- [ ] **Audio containers and codecs.** Understand WAV/RIFF chunk structure, integer and
      floating-point PCM, MP3 frame headers, and metadata extraction.
- [ ] **Decoding and resampling.** Explain how browser-native decoding produces PCM, and
      how the decoded sample rate determines analysis coordinates.
- [ ] **Buffer representation and ownership.** Understand planar versus interleaved audio,
      typed arrays, buffer copying, and seekable range reads.
- [ ] **Practice.** Load a stereo WAV, inspect its metadata, decode it at a different
      sample rate, and calculate the duration and sample count from the decoded PCM.

[Audio ingestion implementation](../../packages/audio-file/src/index.ts) |
[PCM contracts](../adr/core-and-stft.md)

## Fourier analysis and STFT

- [ ] **Sinusoids.** Understand frequency, amplitude, phase, periodicity, and the
      relationship between time and frequency domains.
- [ ] **Complex numbers.** Interpret real and imaginary components, magnitude, phase, and
      complex exponential notation in the DFT.
- [ ] **DFT and FFT.** Understand the discrete Fourier transform, what the FFT computes,
      radix-2 decomposition, and the cost of each algorithm.
- [ ] **FFT bins.** Calculate frequency coordinates from sample rate and FFT size.
      Understand DC, Nyquist, negative frequencies, and the one-sided spectrum of a real
      signal.
- [ ] **Window functions.** Explain rectangular and periodic Hann windows, spectral
      leakage, and the effect of windowing on amplitude and frequency resolution.
- [ ] **STFT framing.** Understand frame length, FFT size, hop size, overlap, zero
      padding, frame alignment, and the time-frequency resolution trade-off.
- [ ] **Spectrogram coordinates and layout.** Locate a coefficient by frame, frequency
      bin, and channel. Derive time coordinates and frequency coordinates from the
      transform configuration.
- [ ] **Practice.** Generate a sinusoid with a known frequency. Predict its dominant FFT
      bin, then change the window size and hop size and inspect the resulting STFT.

[STFT design](../adr/core-and-stft.md) |
[FFT implementation](../../packages/core/src/dsp/fft.ts) |
[STFT implementation](../../packages/core/src/stft/stft.ts)

## Magnitude, power, and decibels

- [ ] **Magnitude and phase.** Calculate magnitude from real and imaginary STFT
      coefficients and recover their phase.
- [ ] **Power spectrogram.** Calculate squared magnitude and understand how its units
      relate to the input quantity.
- [ ] **Normalization and spectral density.** Investigate FFT scaling, window
      normalization, one-sided scaling, power spectral density, and their effect on
      reported values.
- [ ] **Logarithms and decibels.** Explain logarithmic ratios and why amplitude and power
      use different dB conversion factors.
- [ ] **Reference levels.** Understand how an explicit reference sets the zero-dB point
      and investigate common reference conventions such as dBFS and dB SPL.
- [ ] **Floors and dynamic range.** Understand zero and near-zero values, numerical
      floors, clamping, and display range mapping.
- [ ] **Practice.** Calculate the dB change when magnitude doubles and power quadruples.
      Compare both conversions in Spectral using consistent references, then test silence
      and extreme ratios.

[Magnitude and power design](../adr/magnitude-and-power.md) |
[Decibel conversion design](../adr/decibel-conversion.md)

## Mel filter banks and Mel spectrograms

- [ ] **Mel scale.** Explain the motivation for a perceptual frequency scale and how hertz
      and Mel coordinates relate.
- [ ] **Scale conventions.** Compare the HTK and Slaney Mel formulas and understand how
      the convention changes filter placement.
- [ ] **Filter bank construction.** Convert Mel-spaced frequency points to hertz, map them
      to FFT frequencies, and build overlapping triangular filters.
- [ ] **Frequency limits and filter count.** Explore how `fMin`, `fMax`, sample rate, FFT
      size, and the number of Mel bands affect the result. Inspect cases where sparse FFT
      bins interact with narrow filters.
- [ ] **Filter normalization.** Compare peak-normalized and area-normalized filters and
      investigate their effect on band values and units.
- [ ] **Mel projection.** Follow the weighted aggregation of frequency-bin power into Mel
      bands. Understand the filter bank matrix dimensions and the resulting spectrogram
      axes and layout.
- [ ] **Log-Mel spectrogram.** Understand when to apply decibel or logarithmic conversion
      to Mel-band values, which reference to use, and how this affects silence and dynamic
      range.
- [ ] **Practice.** Plot a small Mel filter bank. Apply it to a power spectrum with a
      single active bin, calculate a band's weighted value by hand, and compare the result
      with a configured Python reference.

[Mel decision](../adr/mel-spectrogram.md) |
[Filter-bank implementation](../../packages/core/src/mel/filter-bank.ts) |
[Mel spectrogram implementation](../../packages/core/src/mel/spectrogram.ts) |
[Mel report generator](../../validation/reports/generate-mel-report.ts)

## MFCCs and cepstral analysis

- [ ] **Discrete cosine transform.** Understand the DCT-II basis, orthonormal scaling, and
      its relationship to the spectral envelope.
- [ ] **Cepstral coefficients.** Explain why the zero-order coefficient summarizes the
      log-Mel frame and what variation across higher coefficients represents.
- [ ] **Coefficient truncation.** Explore how retaining fewer coefficients changes the
      representation of broad spectral shape and fine spectral detail.
- [ ] **Reference and floor effects.** Investigate how log-Mel reference levels and
      clamping influence the cepstral features.
- [ ] **Practice.** Calculate the DCT of a constant log-Mel frame and a two-band frame by
      hand. Compare the results with SciPy's orthonormal DCT-II and Spectral's output.

[MFCC decision](../adr/mfcc.md) |
[MFCC implementation](../../packages/core/src/features/mfcc.ts) |
[MFCC report generator](../../validation/reports/generate-mfcc-report.ts)

## Acoustic feature extraction

- [ ] **Spectral centroid.** Explain how magnitude weighting locates the center of the
      spectrum and how a change in frequency or amplitude moves that center.
- [ ] **Spectral bandwidth.** Calculate the magnitude-weighted spread around the centroid
      and understand the role of normalization.
- [ ] **Spectral rolloff.** Use cumulative power to find a threshold frequency and compare
      the results for different fractions.
- [ ] **Spectral flux.** Calculate the distance between consecutive spectra and
      investigate how frequency content and amplitude changes influence it.
- [ ] **RMS energy.** Understand mean squared amplitude, root-mean-square amplitude, and
      the effects of window size, hop size, and tail padding.
- [ ] **Practice.** Construct a spectrum with two active bins and predict its centroid,
      bandwidth, and rolloff. Change one bin in the next frame and calculate flux, then
      compare RMS on constant and partially padded PCM frames.

[Acoustic feature decision](../adr/acoustic-features.md) |
[Spectral features](../../packages/core/src/features/spectral.ts) |
[RMS implementation](../../packages/core/src/features/rms.ts) |
[Numerical report generator](../../validation/reports/generate-acoustic-feature-report.ts)

## Visualization coordinates and scales

- [ ] **Axis coordinates and cell bounds.** Distinguish frame starts, FFT bin centers, Mel
      band centers, and the intervals used to display their values.
- [ ] **Affine coordinate mapping.** Map a domain to a position interval, invert the
      mapping, and reverse the position direction for vertical frequency axes.
- [ ] **Logarithmic and Mel display scales.** Understand transformed domains and inverse
      mappings, and distinguish display coordinates from the analysis bins and filter
      supports.
- [ ] **Coordinate lookup.** Trace binary search across exact cell boundaries and explain
      the choice of cell when a query lands on a boundary.
- [ ] **Practice.** Map a time and frequency coordinate to a screen position, invert the
      position, and inspect the corresponding stored value using the shared spectrogram
      model. Repeat with a Mel result and a descending frequency position range.

[Visualization model design](../adr/visualization-coordinate-model.md) |
[Implementation](../../packages/visualization/src/index.ts)

## Viewport navigation

- [ ] **Normalized display space.** Explain how a seconds or hertz range maps onto a unit
      interval, and why navigation in transformed coordinates makes logarithmic and Mel
      views behave consistently.
- [ ] **Anchored zoom.** Derive the new interval around an anchor fraction and explain how
      changing the zoom factor preserves the coordinate below the cursor.
- [ ] **Pan and boundary clamping.** Translate a visible interval by a fraction of its
      width and work through cases that reach either allowed boundary.
- [ ] **Visible cell ranges.** Calculate the frame and bin indices whose cells overlap a
      viewport, including partially visible cells and exact boundary ties.
- [ ] **Practice.** Zoom a logarithmic frequency viewport around a known tone, pan toward
      either boundary, and use the viewport's coordinate scales and visible ranges to
      inspect the same stored values.

[Viewport design](../adr/viewport-navigation.md) |
[Implementation](../../packages/visualization/src/viewport.ts)

## Intensity mapping and color

- [ ] **Dynamic range.** Understand how an upper dB level and range width determine the
      display floor, and how changing the range affects spectral contrast.
- [ ] **Value normalization.** Map stored magnitude, power, or decibel values into the
      unit intensity interval and calculate clipping at both endpoints.
- [ ] **Color interpolation.** Understand encoded sRGB channels, straight alpha, color
      stops, and rounding to byte values.
- [ ] **Color lookup tables.** Construct an equally spaced RGBA lookup table and calculate
      the nearest entry for a normalized intensity. Compare lookup-table quantization with
      direct interpolation.
- [ ] **Practice.** Map a tone and a silent frame into colors with two dynamic ranges.
      Compare the raw-to-decibel mapper with mapping an existing decibel spectrogram, and
      test the same range across channels.

[Color mapping design](../adr/intensity-and-color-mapping.md) |
[Intensity mapping](../../packages/visualization/src/intensity.ts) |
[Color maps](../../packages/visualization/src/color-map.ts)

## Canvas2D rasterization

- [ ] **CSS size and backing pixels.** Calculate backing-store dimensions from a CSS size
      and device pixel ratio, including fractional ratios. Explain why changing canvas
      dimensions resets its bitmap.
- [ ] **Pixel-center sampling.** Invert a backing-pixel center into seconds and hertz,
      then locate the underlying frame and frequency cell using the shared axis model.
- [ ] **Raster memory layout.** Calculate the interleaved RGBA offset for a row and column
      and select a color from the shared lookup table.
- [ ] **Raster caching and invalidation.** Trace a borrowed frame through color mapping
      and packed RGBA column reuse. Identify which viewport, palette and source changes
      invalidate cached work, and estimate cache occupancy under the byte and column
      budgets.
- [ ] **Frequency orientation and clipping.** Explain why high frequencies map toward the
      top of the bitmap and how a positive logarithmic viewport lower bound handles a
      partially visible DC cell.
- [ ] **Practice.** Draw a small known spectrogram into a Canvas2D context, predict
      several pixel colors, then compare them with readouts from the model while zooming
      and changing the device pixel ratio.

[Canvas2D decision](../adr/canvas2d-spectrogram-renderer.md) |
[Renderer implementation](../../packages/render-canvas/src/spectrogram.ts)

[Raster caching decision](../adr/canvas2d-raster-cache.md) |
[Column cache](../../packages/render-canvas/src/raster-cache.ts)

## Waveform envelopes and SVG rendering

- [ ] **Sample frames and time.** Derive sample-cell boundaries from the sample rate and
      convert a visible time interval into a half-open frame range.
- [ ] **Min/max aggregation.** Partition an uneven frame count into buckets and calculate
      the signed extrema of each. Compare the result with averaging or picking one sample
      per bucket when the signal contains a sharp transient.
- [ ] **Peak and signed displays.** Compare a symmetric absolute-peak bar with a signed
      min/max bar for signals that have a DC offset or asymmetric transients. Understand
      how an explicit amplitude limit preserves a consistent vertical scale.
- [ ] **Viewport-aligned geometry.** Project the actual bucket boundaries into screen
      coordinates, clip partially visible buckets, and leave the part of the view outside
      the source duration empty.
- [ ] **SVG geometry.** Calculate the width, height, position, and corner radius of a
      rounded bar. Understand how `viewBox` maps user coordinates to the allocated CSS
      viewport and how `currentColor` controls the fill.
- [ ] **Practice.** Extract a four-bucket envelope from a stereo PCM fixture with one
      impulse in each channel. Draw peak and signed waveforms, zoom in, and verify that
      the impulse positions align with the spectrogram's time scale.

[Waveform decision](../adr/waveform-envelope-and-svg.md) |
[Envelope extraction](../../packages/core/src/waveform.ts) |
[Bar geometry](../../packages/visualization/src/waveform.ts) |
[SVG renderer](../../packages/render-svg/src/waveform.ts)

## Axis ticks and SVG labels

- [ ] **Linear tick steps.** Choose a step from the 1–2–5 sequence for a visible time or
      amplitude range. Compare zero-anchored ticks before and after a small pan.
- [ ] **Nonlinear tick placement.** Compare logarithmic decade ticks with evenly spaced
      ticks in Mel coordinates. Convert the Mel ticks back to hertz and project them
      through the selected frequency scale.
- [ ] **Label formatting and spacing.** Format fractional seconds and hertz values with
      enough precision to distinguish ticks. Calculate the spacing after projection into
      SVG units when the axis runs bottom to top.
- [ ] **Practice.** Build a time scale for a waveform and spectrogram with the same
      viewport and width. Verify that time ticks share x positions, then compare the
      vertical axes in linear, logarithmic, and Mel views and check that zero amplitude is
      at the waveform midpoint.

[Axis decision](../adr/axis-ticks-and-svg-labels.md) |
[Time and amplitude ticks](../../packages/visualization/src/ticks.ts) |
[Frequency ticks](../../packages/visualization/src/frequency-ticks.ts) |
[SVG axis](../../packages/render-svg/src/axis.ts)

## Cursor synchronization and readouts

- [ ] **Inverse coordinate mapping.** Convert a pointer position in a plot to continuous
      time and frequency. Compare the resulting frequency under linear, logarithmic, and
      Mel display scales.
- [ ] **Continuous and sampled coordinates.** Distinguish the pointer time from the actual
      PCM sample start and the spectral frame start. Follow cell lookup when the cursor
      lies on a frame or bin boundary.
- [ ] **Synchronized views.** Project the same time into two plots with different widths
      or viewports. Explain why a spectrogram frequency belongs to its originating view
      and when a cursor falls outside another view.
- [ ] **Readout units.** Distinguish PCM amplitude from waveform envelope extrema and raw
      magnitude, power, or decibel spectrogram values; inspect each result's units.
- [ ] **Practice.** Hover over a spectrogram and a waveform sharing a time range. Check
      the crosshair positions and the corresponding PCM and spectral values at a known
      transient, including a padded spectral interval and a zoomed frequency view.

[Cursor decision](../adr/cursor-synchronization-and-readouts.md) |
[Coordinate and spectral readouts](../../packages/visualization/src/cursor.ts) |
[Waveform readouts](../../packages/visualization/src/waveform.ts) |
[Browser binding and SVG cursor](../../packages/render-svg/src/cursor.ts)

## Time and time-frequency selections

- [ ] **Half-open ranges.** Normalize forward and reverse drags into source-relative time
      and frequency intervals. Calculate which sample cells or analysis cells intersect a
      selection, including exact endpoint ties.
- [ ] **Selection clipping.** Intersect a physical region with a viewport or the source
      duration. Understand how clipping before projection avoids invalid logarithmic
      coordinates when a region includes DC.
- [ ] **Cross-view geometry.** Project the same selection into a waveform and a
      spectrogram with different widths and frequency scales. Explain how a time-frequency
      region projects to a time span in the waveform.
- [ ] **Interaction lifecycle.** Trace pointer capture, drag preview, commit,
      click-to-clear, and cancellation. Explain how application-owned committed state
      survives a canceled gesture.
- [ ] **Practice.** Select an audio segment from the waveform, then choose a narrower
      frequency region on the spectrogram. Inspect the selected sample, frame, and bin
      ranges and compare the overlay after zooming or panning.

[Selection decision](../adr/time-and-time-frequency-selections.md) |
[Selection model](../../packages/visualization/src/selection.ts) |
[Pointer interaction](../../packages/render-svg/src/selection-interaction.ts) |
[SVG selection](../../packages/render-svg/src/selection.ts)

## Annotations and Web Annotation interoperability

- [ ] **Annotation identity and resource identity.** Distinguish an annotation IRI, the
      audio source IRI, and a collection or page IRI. Understand why local recordings need
      application-managed persistent identity.
- [ ] **Selectors and refinements.** Express a time interval as a Media Fragment. Refine
      it with absolute frequency bounds and an optional source channel. Compare the
      semantics of a point marker with a half-open interval.
- [ ] **JSON-LD contexts.** Follow how compact names map to vocabulary IRIs, including the
      Spectral extensions, and how context inheritance works for embedded collection
      pages.
- [ ] **Interoperability and opaque records.** Compare native projection with the imported
      document snapshot. Preserve unfamiliar selectors and metadata across an
      import/export round trip.
- [ ] **Practice.** Create an annotation from a time-frequency selection, export a
      collection, reimport it, and draw its overlay in the waveform and spectrogram.
      Repeat using an external temporal annotation.

[Annotation decision](../adr/web-annotation-interoperability.md) |
[Spectral vocabulary](../specs/annotation-vocabulary.md) |
[Native model](../../packages/annotations/src/model.ts) |
[Web Annotation adapter](../../packages/annotations/src/web-annotation.ts)

## Headless controller and analysis task lifecycle

- [ ] **External snapshot stores.** Understand subscription invalidation, stable snapshot
      identity, immutable interaction state, and how React and Solid can consume the same
      store.
- [ ] **Data ownership.** Trace the references from decoded PCM and analysis results
      through the controller to the renderers. Explain why repeated cursor updates need no
      buffer copies.
- [ ] **Task cancellation and races.** Trace an `AbortSignal` through an asynchronous
      provider and consider late progress, success, and failure after a source
      replacement. Understand why synchronous DSP must yield or run on a worker for
      responsive cancellation.
- [ ] **State transitions.** Explain how changes to the result, viewport, channel, display
      settings, selections, and playback position affect the shared snapshot and
      independent overlays.
- [ ] **Practice.** Subscribe two views to one controller, start an analysis, replace its
      source before completion, then run another analysis and drive shared cursor,
      selection, and playback state.

[Controller decision](../adr/headless-controller.md) |
[Public contracts](../../packages/controller/src/types.ts) |
[Controller](../../packages/controller/src/controller.ts) |
[Analysis runner](../../packages/controller/src/analysis.ts)

## Off-main-thread analysis with Web Workers

- [ ] **Worker lifecycle.** Create a dedicated module worker, send a job, and trace
      progress, completion, errors, and termination.
- [ ] **Structured cloning and transferables.** Compare copying a typed array with
      transferring its underlying `ArrayBuffer`. Inspect the original PCM, transferred
      snapshots, and returned results.
- [ ] **Cancellation and concurrency.** Cancel synchronous DSP through worker termination
      and follow the controller's task identity checks during source replacement.
- [ ] **Progress and memory.** Estimate PCM copy overhead and result buffer sizes, and
      explain what stage-based progress measures.
- [ ] **Worker packaging.** Follow the module URL from the built client to the dedicated
      worker asset and understand why the worker bundles its dependencies.
- [ ] **Practice.** Run the same Mel analysis synchronously and in a worker. Compare the
      results, render the original waveform during analysis, then cancel and retry.

[Worker decision](../adr/web-worker-analysis.md) |
[Worker client](../../packages/workers/src/client.ts) |
[Analysis pipeline](../../packages/workers/src/execute.ts) |
[Buffer transfers](../../packages/workers/src/transfer.ts)

## Chunked STFT and incremental analysis

- [ ] **Window halos and overlap.** Derive the number of samples needed to compute `K`
      consecutive frames, then work out which samples the reader retains for the next
      chunk.
- [ ] **Global frame coordinates.** Map an absolute analysis index to the sample offset
      and time in seconds. Explain how each result tile keeps local buffer indexing and
      global axis coordinates.
- [ ] **End-of-source semantics.** Compare a known-length source with short reads from an
      unknown-length source. Work through the final partial windows when the window is
      longer than the hop.
- [ ] **Backpressure and resource budgets.** Trace an async iterator from a source read to
      a yielded worker result. Estimate live PCM, overlap, FFT scratch, and tile result
      memory, then explain why the consumer controls result retention.
- [ ] **Practice.** Compare a batch spectrogram against incremental Mel tiles from a
      sequential source. Vary tile size and maximum read size, cancel a job, and request a
      bounded frame range from a seekable source.

[Chunked analysis decision](../adr/chunked-stft-and-incremental-analysis.md) |
[Source reader](../../packages/core/src/stft/chunks.ts) |
[STFT kernel](../../packages/core/src/stft/stft.ts) |
[Worker client](../../packages/workers/src/client.ts)

## Bounded tile caching and viewport-driven analysis

- [ ] **Tile alignment and coordinate mapping.** Project a viewport into absolute frame
      indices, align its boundaries to tile starts, and map a global frame to a tile-local
      buffer offset.
- [ ] **LRU eviction and byte accounting.** Compare count limits with buffer-byte limits.
      Work through cache hit and eviction order while panning through overlapping views,
      including a partial final tile.
- [ ] **Demand scheduling.** Derive a bounded target interval for an oversized viewport
      and trace one tile request at a time. Follow cancellation of an obsolete request and
      explain how stale completions are discarded.
- [ ] **Sparse rendering and shared state.** Sample a loaded and unloaded cell using the
      global coordinate model. Explain why display changes reuse cached numerical values
      and why eviction does not immediately free caller-retained snapshots.
- [ ] **Practice.** Pan and zoom a large source with a small tile cache. Observe requested
      ranges, hits, evictions, missing cells, and the controller's progress. Compare a
      fully loaded viewport against the dense reference renderer.

[Tile cache decision](../adr/viewport-driven-tile-cache.md) |
[Scheduler](../../packages/controller/src/tiled-analysis.ts) |
[Sparse spectrogram model](../../packages/visualization/src/spectrogram.ts) |
[Worker provider](../../packages/workers/src/tiled.ts)

## React and Solid bindings

- [ ] **External store subscriptions.** Trace the controller's snapshot and subscriber
      callbacks through React's `useSyncExternalStore`. Explain why snapshot identity and
      stable subscription functions matter.
- [ ] **Solid reactive ownership.** Trace the controller accessor, signal and cleanup as a
      provider's controller changes or a component unmounts.
- [ ] **Controller ownership.** Mount multiple views on one borrowed controller in React
      Strict Mode or Solid. Understand which resources each viewer disposes and when the
      application disposes the controller.
- [ ] **Render invalidation.** Distinguish changes that require a new Canvas raster from
      changes to SVG cursor and selection overlays. Inspect resize and device-pixel-ratio
      behavior.
- [ ] **Practice.** Run each playground, turn off both built-in views, and use the custom
      spectrum's inspector and viewport controls. Remount the views and verify shared
      data, cursor, and selection state.

[Binding decision](../adr/react-and-solid-bindings.md) |
[React](../../packages/react/src/bindings.tsx) |
[Solid](../../packages/solid/src/bindings.tsx) |
[Shared viewer](../../packages/viewer/src/index.ts)

## Audio playback and transport synchronization

- [ ] **Native media playback.** Follow the lifecycle of a URL or encoded audio blob from
      metadata loading through play, pause, seek, and ended events. Compare its clock with
      the decoded analysis timeline.
- [ ] **Media resources and cancellation.** Trace object URL creation and disposal,
      browser play permission, and what happens when a source is replaced during an
      unresolved play request.
- [ ] **Bidirectional synchronization.** Follow a controller seek to the native media
      element and a media clock update back into the controller. Explain how the
      connection avoids feedback loops and follows a playback position outside the
      viewport.
- [ ] **Practice.** Play and seek a long recording with tiled analysis enabled. Customize
      volume or speed controls in one integration and verify the shared playhead and
      viewport.

[Player decision](../adr/composable-audio-player.md) |
[Transport](../../packages/player/src/player.ts) |
[Controller connection](../../packages/player/src/controller.ts)

## Spectrogram overviews

- [ ] **Peak pooling.** Aggregate consecutive STFT frames independently for each frequency
      bin and channel. Compare the overview with simple center sampling and explain why
      short transients remain visible.
- [ ] **Resolution-aware reads.** Distinguish exact spectral cells from overview display
      values and estimate the memory cost of both representations.
- [ ] **Practice.** Fit a long recording into a short plot, zoom to a transient, and
      compare the overview with the detailed tiles without changing transform settings.

[Overview decision](../adr/spectrogram-overview.md) |
[Tiled model](../../packages/visualization/src/spectrogram.ts) |
[Worker provider](../../packages/workers/src/tiled.ts)

## Browser performance instrumentation

- [ ] **Monotonic clocks and worker latency.** Measure a worker job end to end and compare
      its elapsed time with execution time measured inside the worker. Explain the
      remaining preparation, startup, transfer, and scheduling costs.
- [ ] **Cache effectiveness and memory accounting.** Derive a hit ratio from requests and
      compare retained cache bytes with temporary buffers and the decoded PCM size.
- [ ] **Rendering and responsiveness.** Compare content redraws with overlay updates,
      observe animation-frame gaps, and identify long main-thread tasks. Explain how
      canvas device pixel ratio affects pixel work.
- [ ] **Reproducible benchmarks.** Compare short and long recordings using the same sample
      rate, FFT parameters, viewport, and browser. Evaluate cold and warm cache results
      and repeat runs to estimate variance.

[Performance instrumentation decision](../adr/performance-instrumentation.md)

## Worker-side reductions

- [ ] **Streaming extrema.** Derive waveform and spectrogram reduction equations and
      follow a bucket that crosses multiple PCM or STFT blocks. Compare the streamed
      result against the batch result.
- [ ] **Transfer ownership and backpressure.** Trace worker start, block acknowledgement,
      final result and cancellation. Estimate cumulative transferred bytes and the largest
      simultaneously retained block.
- [ ] **Asynchronous invalidation.** Trace a waveform request through viewport changes and
      source replacement. Explain how abort signals and result identity prevent stale
      display data.
- [ ] **Practice.** Compare benchmark reports before and after the reduction changes.
      Inspect worker job counts, transferred bytes, first-fit latency and main-thread
      timing.

[Worker-side reduction decision](../adr/worker-reductions.md)

## Numerical validation and engineering

- [ ] **Floating-point arithmetic.** Understand Float32 and Float64 precision, rounding,
      overflow, underflow, and accuracy near zero.
- [ ] **Reference conventions.** Recreate Spectral's STFT settings in NumPy or SciPy and
      compare numerical results under the same framing, normalization, and precision.
- [ ] **Error measurements.** Calculate absolute and relative error, understand
      scale-aware tolerances, and interpret the measured errors in validation reports.
- [ ] **Deterministic fixtures.** Understand why silence, impulses, sinusoids, stereo
      signals, short signals, and padded frames make good reference cases.
- [ ] **Memory and browser integration.** Estimate result buffer sizes, understand
      ownership and allocation limits, and follow an encoded file through the browser
      analysis pipeline.

[STFT report generator](../../validation/reports/generate-stft-report.ts) |
[Spectrogram report generator](../../validation/reports/generate-spectrogram-report.ts) |
[Decibel report generator](../../validation/reports/generate-decibel-report.ts)

## Upcoming topics

- [ ] Cepstral feature dynamics, including delta and second-order delta coefficients.
- [ ] Svelte and Web Component adapters, including reactive lifecycle and embedding.
- [ ] Accelerated rendering and multiresolution cache design.

[Product roadmap](../specs/spectral-product-and-technical-spec.md#9-delivery-sequence)
