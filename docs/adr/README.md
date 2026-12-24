# Architecture decisions

These records document Spectral’s contracts, numerical conventions, and trade-offs. See
the [product specification](../specs/spectral-product-and-technical-spec.md) for scope and
delivery phases.

| Decision                                                                          | Area                                                                                     |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [Core package and batch STFT](core-and-stft.md)                                   | Browser-safe package boundary, PCM, source reads, framing, FFT, and numerical validation |
| [Audio file parsing and decoding](audio-file-parsing-and-decoding.md)             | WAV/MP3 metadata, Web Audio decoding, and buffer ownership                               |
| [Magnitude and power](magnitude-and-power.md)                                     | Raw one-sided scalar spectra, units, precision, and metadata                             |
| [Decibel conversion](decibel-conversion.md)                                       | Explicit reference and floor, shared scalar conversion                                   |
| [Mel spectrograms](mel-spectrogram.md)                                            | Frequency conventions, triangular filters, and nonuniform coordinates                    |
| [Mel-frequency cepstral coefficients](mfcc.md)                                    | Orthonormal DCT-II and coefficient metadata                                              |
| [Frame-wise acoustic features](acoustic-features.md)                              | Centroid, bandwidth, rolloff, flux, and RMS                                              |
| [Cross-library audio validation](cross-library-and-real-audio-validation.md)      | Reference parity, licensed recording fixtures, and reproducible reports                  |
| [Visualization coordinate model](visualization-coordinate-model.md)               | Borrowed results, axis cells, display scales, and readouts                               |
| [Viewport navigation](viewport-navigation.md)                                     | Stateless zoom, pan, clamping, and visible cells                                         |
| [Intensity and color mapping](intensity-and-color-mapping.md)                     | Dynamic range, color interpolation, palette data, and lookup tables                      |
| [Canvas2D spectrogram rasterization](canvas2d-spectrogram-renderer.md)            | Backing-store sizing, pixel-center sampling, and reference bitmap semantics              |
| [Waveform envelopes and SVG rendering](waveform-envelope-and-svg.md)              | PCM extrema, time-aligned bar geometry, and SVG rendering                                |
| [Axis ticks and SVG labels](axis-ticks-and-svg-labels.md)                         | Time, frequency, and amplitude tick generation, formatting, and SVG axes                 |
| [Cursor synchronization and readouts](cursor-synchronization-and-readouts.md)     | Shared cursor time, local frequency, numerical readouts, and crosshair overlays          |
| [Time and time-frequency selections](time-and-time-frequency-selections.md)       | Physical ranges, data-cell intersection, synchronized overlays, and drag lifecycle       |
| [Web Annotation interoperability](web-annotation-interoperability.md)             | Native annotations, compact JSON-LD, collection interchange, and persistent overlays     |
| [Headless controller](headless-controller.md)                                     | Shared snapshots, source and analysis lifecycle, display state, interaction actions      |
| [Shared timeline and selectors](shared-timeline-and-selectors.md)                 | Independent time navigation, result reconciliation, and granular framework subscriptions |
| [Web Worker analysis](web-worker-analysis.md)                                     | Batch processing, transferable buffers, stage progress, and cancellation                 |
| [Chunked STFT and incremental analysis](chunked-stft-and-incremental-analysis.md) | Bounded source reads, frame continuity, and incremental worker results                   |
| [Viewport-driven tile cache](viewport-driven-tile-cache.md)                       | Bounded tile scheduling, sparse data access, and shared viewport rendering               |
| [React and Solid bindings](react-and-solid-bindings.md)                           | Native snapshot subscriptions, shared browser viewer, and framework playgrounds          |
| [Solid 2 bindings](solid-2-bindings.md)                                           | Solid runtime, router, compiler and native controls                                      |
| [Plot handle and local display](plot-handle-and-local-display.md)                 | Shared geometry and lifecycle, view-local presentation, stable styling parts             |
| [Resource queries and composable plots](resource-queries-and-composable-plots.md) | Native resource subscriptions, independently mounted plot parts and lifecycle            |
| [Component styling and Ark UI](component-styling-and-ark-ui.md)                   | Headless control primitives, shared style hooks, and renderer customization              |
| [Composable audio player](composable-audio-player.md)                             | Native transport, playback synchronization, framework access, and viewport following     |
| [Browser embed mounts](browser-embed-mounts.md)                                   | Independent DOM mounts that share a player, recording, and analysis session              |
| [Spectrogram overview](spectrogram-overview.md)                                   | Bounded peak aggregation, full-recording fit, and detail fallback                        |
| [Performance instrumentation](performance-instrumentation.md)                     | Worker and viewer timings, cache accounting, and reproducible browser benchmarks         |
| [Worker-side reductions](worker-reductions.md)                                    | Bounded streaming waveform extrema and spectrogram overview aggregation                  |
| [Canvas2D raster column caching](canvas2d-raster-cache.md)                        | Packed raster columns, bounded reuse, and viewer invalidation                            |

Use descriptive kebab-case filenames for new decisions. Record changes to an accepted
decision through a new ADR that links to the previous one.
