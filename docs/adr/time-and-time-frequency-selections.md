# Time and time-frequency selections

**Status** Accepted.

## Decision

Represent a selection in `@spectral/visualization` as a readonly time range in seconds
with an optional frequency range in hertz. The selection describes continuous
source-relative coordinates shared across views of the same audio. The ranges are
half-open, with finite, nonnegative endpoints and positive spans.

`@spectral/render-svg` provides a selection overlay and a pointer gesture binding. The
application owns the preview and committed selection values and can share them with a
future controller or framework binding.

## Context

Waveform and spectrogram previews use different sample and frequency resolutions. A
selection stored in screen positions would change its meaning when a view zooms, pans, or
switches frequency scale. Physical ranges also provide the basis for the planned temporal
and time-frequency annotations.

## Consequences

### Selection geometry and data

- `selectionPointFromPosition` clamps captured points to the plot's position intervals,
  then inverts the current coordinate scales. The last visible edge is a valid selection
  endpoint. Coordinates below zero are clipped to the start of the source timeline or DC.
- `createSelection` normalizes reverse drags and optionally intersects the result with
  supplied source bounds. Time-frequency mode requires a positive span on both axes.
  Degenerate intervals and disjoint selections produce no region. Supply the actual PCM
  duration when selecting from a spectrogram whose last display cell extends beyond the
  source.
- `projectSelection` intersects the committed or preview selection with the current
  viewport before using its scales. A time selection spans the plot height. A
  time-frequency selection clips to the frequency domain in a spectrogram and projects its
  time interval across the height of a waveform. A region can be clipped or hidden by a
  viewport while its stored coordinates retain their meaning.
- `selectedSpectrogramCells` resolves frames and bins intersecting the region using the
  same positive-width intersection conventions as viewport navigation. Time-only
  selections include all frequency bins. Applications can use `waveformFrameRange` with
  the selection's time range to access the corresponding PCM sample interval.

### Browser drag lifecycle

Configure the selection mode for each plot. A single primary pointer starts a gesture, and
the binding captures it until completion or cancellation. The anchor stays in physical
coordinates. Movement uses the latest plot scales and clamps to the plot edges when the
pointer leaves the interactive area.
[Pointer capture](https://developer.mozilla.org/en-US/docs/Web/API/Element/setPointerCapture).

- `preview` reports the provisional selection after movement beyond the drag threshold,
  which defaults to 3 CSS pixels. An undefined preview represents an empty provisional
  region.
- `commit` reports the final positive-area selection on pointer release. A click within
  the threshold emits `clear`.
- `cancel` discards the preview when the drag is degenerate, capture is lost, the pointer
  is canceled, Escape is pressed, the binding is disposed, or the plot's scales or
  selection mode become unavailable or change incompatibly. Preserve the previous
  committed selection on cancellation.
  [Lost pointer capture](https://developer.mozilla.org/en-US/docs/Web/API/Element/lostpointercapture_event).

The interaction uses the plot content rectangle, shared with the cursor pointer binding.
CSS layout and the `touch-action` policy belong to the caller. `drawSelection` replaces a
dedicated overlay group's children with a translucent SVG rectangle using `currentColor`.
Use pointer-transparent overlay SVGs so gestures reach their corresponding plots.

`projectSelectionHandles` exposes visible physical time and frequency edges and corners.
`resizeSelection` changes the dragged edges while retaining the other endpoints, and
normalizes a drag across the opposite edge. The built-in viewers render separate handle
markers and edge hit areas and pass resize targets to `bindSelectionInteraction`.
Time-only regions and waveform projections expose time edges, while spectrogram rectangles
expose both axes and corners. A resize uses the same preview, commit, and cancellation
lifecycle as a new selection, preserves the pointer's initial offset from the dragged
edge, and retains committed selections on cancellation. Resizing through a waveform
preserves any existing frequency bounds shared with the spectrogram.

Built-in viewers recognize a double-click or double-tap on the plot in selection and pan
modes. A waveform fits the full time range, and a spectrogram fits the full time and
frequency viewport. A single tap delays selection clearing briefly so the double-tap
gesture can preserve the selection. Drag gestures retain their existing selection, resize,
or pan behavior.

## Verification

Unit tests cover reverse drags, exact endpoints, source bounds, degenerate ranges,
clipping before nonlinear projection, half-open spectral cell lookup, and cross-view
geometry. Chromium tests cover shared previews and commits, drags outside the plot, source
duration clipping, Escape, click clearing, competing pointer IDs, cursor coexistence, and
disposal while preserving the original data plots.
