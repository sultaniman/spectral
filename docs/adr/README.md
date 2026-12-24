# Architecture decisions

Read these records for the reasoning and contracts behind Spectral. For working examples,
start with the [integration guide](../integration.md) or
[package directory](../../packages/README.md). For planned capabilities and release
criteria, see the
[product specification](../specs/spectral-product-and-technical-spec.md).

## Project decisions

- [MIT license](mit-license.md)

## Audio and numerical results

- [Core package and batch STFT](core-and-stft.md)
- [Audio file parsing and decoding](audio-file-parsing-and-decoding.md)
- [Magnitude and power](magnitude-and-power.md)
- [Decibel conversion](decibel-conversion.md)
- [Mel spectrograms](mel-spectrogram.md)
- [Mel-frequency cepstral coefficients](mfcc.md)
- [Frame-wise acoustic features](acoustic-features.md)
- [Cross-library audio validation](cross-library-and-real-audio-validation.md)

## Drawing and plot interaction

- [Visualization coordinate model](visualization-coordinate-model.md)
- [Viewport navigation](viewport-navigation.md)
- [Intensity and color mapping](intensity-and-color-mapping.md)
- [Canvas2D spectrogram rasterization](canvas2d-spectrogram-renderer.md)
- [Waveform envelopes and SVG rendering](waveform-envelope-and-svg.md)
- [Axis ticks and SVG labels](axis-ticks-and-svg-labels.md)
- [Cursor synchronization and readouts](cursor-synchronization-and-readouts.md)
- [Time and time-frequency selections](time-and-time-frequency-selections.md)
- [Plot handle and local display](plot-handle-and-local-display.md)
- [Canvas2D raster column caching](canvas2d-raster-cache.md)

## Analysis lifecycle and large recordings

- [Headless controller](headless-controller.md)
- [Shared timeline and selectors](shared-timeline-and-selectors.md)
- [Web Worker analysis](web-worker-analysis.md)
- [Chunked STFT and incremental analysis](chunked-stft-and-incremental-analysis.md)
- [Viewport-driven tile cache](viewport-driven-tile-cache.md)
- [Spectrogram overview](spectrogram-overview.md)
- [Worker-side reductions](worker-reductions.md)
- [Performance instrumentation](performance-instrumentation.md)

## Playback, annotations, and app integration

- [Composable audio player](composable-audio-player.md)
- [Web Annotation interoperability](web-annotation-interoperability.md)
- [Browser embed mounts](browser-embed-mounts.md)
- [React and Solid bindings](react-and-solid-bindings.md)
- [React 19 and Solid 2 baseline](framework-version-baseline.md)
- [React playground file routes](react-playground-file-routes.md)
- [Solid playground file routes](solid-playground-file-routes.md)
- [Playground feature structure](playground-feature-structure.md)
- [Solid 2 bindings](solid-2-bindings.md)
- [Resource queries and composable plots](resource-queries-and-composable-plots.md)
- [Component styling and Ark UI](component-styling-and-ark-ui.md)
- [Static documentation site](static-documentation-site.md)

Use descriptive kebab-case filenames for new decisions. Record changes to an accepted
decision through a new ADR that links to the previous one.
