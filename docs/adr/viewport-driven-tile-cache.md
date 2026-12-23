# Viewport-driven tile cache

## Context

The [chunked STFT path](chunked-stft-and-incremental-analysis.md) yields independent,
globally positioned result tiles. Interactive navigation requires a predictable way to
find the required tiles, retain overlapping results during a pan, and discard results when
the recording or analysis configuration changes.

## Decision

The headless controller exposes
`startTiledAnalysis({ provider, framesPerTile, maxTiles, maxBytes })` for known-length,
seekable `AudioSource` instances. The provider describes the transform with a zero-frame
scalar spectrogram and loads requested half-open analysis-frame ranges.
`createWorkerTiledAnalysisProvider` adapts the existing worker execution pipeline to this
contract. Sequential and unknown-length sources continue to use the incremental iterator.

The controller constructs one global time axis from the source length and hop size and
uses the descriptor's frequency axis. Each tile covers an aligned range of `framesPerTile`
analysis frames, clipped at the recording's end. It contains all frequencies and channels.
The cache belongs to one source and one provider attachment. A source change, plan
replacement, dense result replacement, or controller disposal invalidates that cache.
Display changes leave its numerical results reusable.

## Cache and scheduling

The default tile size is 256 analysis frames, the default cache holds at most 16 tiles and
64 MiB of tile buffers. A viewport is mapped to the intersecting global frame ranges using
the shared coordinate model. The scheduler computes the aligned tile interval
arithmetically and caps the requested interval by both cache budgets before enumerating
tiles. For oversized viewports, select a bounded contiguous interval, favoring its center.
The snapshot reports a `limited` state when the requested interval cannot cover the full
viewport.

Schedule one relevant tile request at a time. Retain the active request if it remains
wanted by a new viewport. Abort obsolete requests, and check request identity before
accepting a result. Validate returned tile shape, origin, frequency coordinates,
precision, quantity, and transform settings against the descriptor. Preserve target tiles
and evict off-target results in least-recently-used order before insertion. Byte
accounting includes distinct backing buffers within each tile, including Mel coordinate
arrays. The descriptor, FFT scratch, active reads and transfers, and snapshots retained by
callers have their own memory costs.

`cancel()` stops the current tiled task and preserves cached tiles.
`refreshTiledAnalysis()` retries the current viewport. A subsequent viewport change
requests its newly visible tiles. A provider failure is observable in the controller's
analysis state.

## Shared data access

`ControllerSnapshot.tiled` exposes the global sparse spectrogram model, sorted cached
tiles, visible and requested frame ranges, cache usage, and the limited flag. Its model
offers direct `valueAt(channel, globalFrame, bin)` and
`query(channel, timeSeconds, frequencyHz)` access, returning `undefined` for unloaded
cells. The consumer borrows immutable result references and should release old snapshots
to allow evicted buffers to be collected.

`detailCoverage` and `displayCoverage` independently report `none`, `partial`, or
`complete` coverage of visible frames. Display coverage may be complete through the
overview while detail coverage is partial. `refinement` reports whether exact detail is
loading, complete, limited by the current policy, or stopped. The analysis state is
`limited` when the bounded request finishes without complete display coverage. A provider
returning backing buffers that exceed the cache budget produces an error and permits an
explicit retry. The read model retains its identity during progress-only publications.

The same global viewport drives Canvas2D, axes, cursor readouts, selections, and waveform
time ranges. The Canvas reference renderer samples the sparse data through the same
coordinate path as dense results and leaves unloaded pixels transparent. Framework
bindings can subscribe to the controller and use this model for custom visuals, numerical
inspection, or their own renderers.

The cache stores transform-resolution tiles. The
[spectrogram overview decision](spectrogram-overview.md) extends this cache with a bounded
peak-reduced representation of the full recording.

## Verification

Test aligned range selection, size accounting, eviction and cache hits, cancellation and
stale completions, source replacement, bounded work for huge viewports, and shared
rendering. Compare fully loaded tiled pixels and readouts with the same dense results and
verify that unloaded cells remain transparent.
