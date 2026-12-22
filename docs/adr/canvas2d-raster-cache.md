# Canvas2D raster column caching

## Context

The reference [Canvas2D renderer](canvas2d-spectrogram-renderer.md) maps each backing-pixel center to an existing analysis frame and frequency bin. Browser benchmarks recorded spectrogram content redraws of approximately 23–27 ms at P95. The rasterizer repeatedly resolved the same data frame, and the viewer sometimes redrew on analysis progress even when its visible buffers had stayed the same.

## Decision

The spectrogram read model optionally exposes `displayFrameAt`, a borrowed contiguous frequency row represented by a stable typed array and offset. Dense and tiled models implement this accessor with the same display semantics as their scalar queries, including overview precedence and detailed-tile fallback. Custom models can continue using the scalar read contract.

The renderer resolves a display frame once per sampled column. It maps the selected frequency bins to packed RGBA column colors, reuses consecutive repeated frame and bin samples, and writes the raster with native-order 32-bit pixel storage. The existing pixel-center coordinate, color quantization, alpha and missing-data conventions remain the reference.

Applications may create a `SpectrogramRasterCache` and pass it to `drawSpectrogram`. The cache retains colored columns indexed by weak identity of the source value array and frame offset. It holds a single active intensity, palette and frequency-row mapping. Changes to that mapping clear cached columns. Time navigation can reuse columns whenever it samples the same source frame. Missing columns are never retained, so newly arrived tile data is immediately eligible for rendering.

Cached borrowed values, intensity mappings and color maps must stay stable under their respective identities. A custom visual that changes one in place must clear its cache before the next draw.

The least-recently-used cache defaults to 16 MiB of packed pixel buffers and 4,096 columns. Its limits are independently configurable. Source identity keys do not pin evicted numerical data buffers. Cache bookkeeping and a single frequency-row mapping also consume memory. The per-draw raster allocation continues to use its existing `maxRasterBytes` limit.

Each mounted spectrogram viewer owns a cache and clears it when the source or analysis representation changes and on disposal. The viewer invalidates the raster when the displayed data, viewport, channel, intensity, palette or backing dimensions change. Analysis status and progress updates with unchanged visible buffer identities skip the content redraw. Interaction overlays remain independently scheduled.

Cache statistics include cumulative lookups, misses and capacity evictions, together with current retained column count and bytes. Viewer render samples and benchmark action reports expose these counters. Repeated adjacent samples reused within a draw require no cache lookup.

## Verification

Compare exact RGBA output for dense, sparse and overview models, custom scalar readers, log-frequency and nonuniform Mel mappings, arbitrary alpha and missing data. Test cache reuse after model snapshot recreation and viewport changes, invalidation on source and display mapping changes, capacity limits, and progress-only updates. Re-run the same browser workloads to compare content redraw distributions and frame gaps.
