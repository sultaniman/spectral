# Headless controller

**Status** Accepted.

## Decision

Use the private `@spectral/controller` workspace package to own shared application state
and coordinate one dense spectrogram analysis at a time. Expose a cached
`ControllerSnapshot`, a subscription API, and explicit actions through
`createController()`. Each view consumes the same result and interaction coordinates and
supplies its own position ranges to the visualization model.

## Context

Spectrograms, waveforms, custom React and Solid views, and future accelerated renderers
need to share the same source, analysis, display and interaction state. The controller
must prevent stale asynchronous results from replacing a newer source or analysis while
avoiding copies of the numerical buffers.

## Consequences

### Snapshot and ownership

- `getSnapshot()` returns the same readonly state object between publications.
  `subscribe(listener)` registers synchronous invalidations and returns an unsubscribe
  function. The caller reads the initial snapshot explicitly. Reentrant publications are
  queued, and the subscriber error handler can report individual callback failures. The
  store contract supports future
  [React external store subscriptions](https://react.dev/reference/react/useSyncExternalStore)
  and Solid signals.
- Source PCM, chunk-readable `AudioSource` objects, and dense spectrogram results are
  borrowed. Keep their buffers and metadata stable while in use. The controller owns its
  frozen snapshot, viewport ranges, display definitions, and interaction records. It
  exposes the actual result and the shared spectrogram model for custom visualization and
  numerical readouts.
- `setSource` updates the source and optional host-supplied identity, clears
  source-specific result and interaction state, resets playback and intensity, and
  preserves the other display preferences. PCM is validated at attachment. Source
  providers are validated from metadata without a read. Knowing the frame count and sample
  rate gives the source duration in seconds.
- `setResult` installs a precomputed dense result, including a zero-frame result or a
  result with its own source identifier. An attached source requires matching sample rate
  and channel count. A change of explicit result-only source identity clears
  source-specific state.

### Analysis lifecycle

`analyze(executor)` invokes a caller-supplied synchronous or asynchronous analysis
provider with the current source, an `AbortSignal`, and a progress callback. The analysis
state distinguishes idle, running, ready, cancelled, and error. The latest accepted result
remains available during another analysis and after cancellation or failure. A successful
current task installs its result and ready status together. Progress accepts finite
fractions from zero to one and ignores duplicate, decreasing, or stale updates.

Tiled analysis also exposes `limited` when the configured budgets prevent complete visible
coverage. Viewport changes and their corresponding tile demand are published together, so
subscribers can associate analysis state with the current viewport.

Starting another analysis, replacing a source or result, cancellation, and disposal
invalidate the previous task before signalling abort. Cancelled or superseded promises
settle with `undefined`, and failures from the current provider reject and are retained in
the analysis state. Late completions cannot modify a newer snapshot. A task is detached
before publishing ready so reentrant subscribers can start a replacement safely.
[AbortController](https://developer.mozilla.org/en-US/docs/Web/API/AbortController).

The provider controls actual execution. Synchronous transforms run in the calling thread,
and an asynchronous provider must cooperate with cancellation to stop its work. A
sequential source aborted during a read may need reopening according to the existing
`AudioSource` contract.

### Display and interactions

The shared viewport model handles coordinate math, zoom, pan, and visible ranges. A
replacement result preserves compatible viewport bounds and settings. If configured bounds
become incompatible with a new result, navigation returns to a full linear view.
Logarithmic navigation over a DC-containing axis requires an explicit positive frequency
bound. The waveform uses the shared viewport's time range or the full known source
duration when no spectral viewport exists.

Display state includes the active channel, viewport options, color map definition and
mapper, intensity mapper, and waveform amplitude limit. Intensity defaults to a
stored-value window of `[0, 1]` for magnitude or power and `[-80, 0]` for decibels.
Consumers can set explicit intensity options. A quantity change resets incompatible
intensity settings. Color mapping and display scaling leave the source values available
for direct inspection.

Cursor, selections, selection preview, annotations, and playback position are accessible
from the same snapshot. The existing pointer binding callbacks can use `setCursor` and
`updateSelection`. Committing a gesture replaces the committed selection list with one
region, and cancelling a preview preserves the committed selections. Applications can
assign multiple selections and annotation records explicitly. Playback stores a position
and playing flag and clamps the position to the known source duration. The
[composable audio player decision](composable-audio-player.md) describes the optional
transport and two-way synchronization.

Annotation collections support `setAnnotations`, `addAnnotation`, `updateAnnotation`, and
`removeAnnotation` through the same validated snapshot path. `setActiveAnnotation` sets a
separate identifier for focus across linked plots and annotation panels. Source
replacement and removal of the active record clear that identifier. Selection, annotation
focus, and playback retain independent lifetimes.

`setAnnotationPreview` publishes the validated temporary annotation shown in place of its
committed record, or as the draft of a new record. The original annotation collection
remains available to subscribers and interchange code. Applications clear the preview on
save or cancellation, and source replacement clears it with the other interaction state.

Subscriptions provide render invalidation. Consumers can compare result, viewport,
channel, and display references to decide when to redraw the data plots, while interaction
updates redraw the relevant overlays. `dispose()` invalidates analysis, publishes a
terminal snapshot, releases source and result references, and removes subscriptions. It is
idempotent. Subsequent mutations are rejected.

## Verification

Tests cover source replacement, precomputed and empty results, snapshot identity,
subscription cleanup and reentry, playback, display settings, interaction ownership,
progress, failure, cancellation, and stale task protection. Chromium integration drives
both plots through a shared controller, verifies readouts and synchronized selections, and
checks that pointer updates preserve the data raster until the viewport changes.
