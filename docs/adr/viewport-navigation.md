# Stateless display-space viewport navigation

**Status** Accepted.

## Decision

`createViewportModel` uses time and frequency axis extents, optional explicit crops, and
the selected display scale to establish navigation bounds. It accepts and returns plain
viewport ranges in seconds and hertz. Empty axes yield no model. Keep viewport state in
the caller, which can later share it with a controller or multiple custom views.

## Context

Zoom and pan must feel consistent on linear, logarithmic and Mel displays while the stored
viewport remains meaningful in physical coordinates. Dense rendering should also find the
cells intersecting the visible range without scanning the full spectrum.

## Consequences

Normalize the full allowed bounds into `[0, 1]` using the existing
[coordinate scales](visualization-coordinate-model.md). Perform navigation in this space
and invert the transformed endpoints into seconds and hertz.

- For a normalized interval `[a, b]` with width `w`, zoom factor `f > 0` requests width
  `w / f`. The lower endpoint is `a + (w - w / f) * r`, with anchor `r` measured from the
  lower coordinate in `[0, 1]`. The default anchor is `0.5`. Factor greater than one zooms
  in and less than one zooms out.
- Pan fraction `p` requests `[a + p * w, b + p * w]`. Positive fractions move toward
  increasing coordinates regardless of position orientation.
- Clamp to bounds while preserving the requested span where possible and retaining the
  anchor until the interval reaches a bound. Zoom out to the full extent returns the exact
  bounds. Factor one, zero pan and outward pan at an existing boundary preserve the
  original ranges. Reject invalid parameters and spans that collapse at floating-point
  precision. Each dimension can change independently.
- The model snapshots bounds and display scale settings. A logarithmic view requires a
  positive frequency lower bound supplied explicitly when an axis includes DC. Starting
  viewports must lie inside the bounds and have representable spans.

### Visibility and position mapping

`visibleCellRange(axis, range)` clips the query to the axis extent and returns
`{ start, endExclusive }` for all cells with positive-width intersection. A cell touching
only a viewport endpoint is excluded. Empty or fully out-of-extent ranges yield an empty
index range. Use exact existing cell boundaries for lookup, preserving half-open time
intervals and the inclusive highest frequency endpoint. `viewportModel.visibleRanges`
returns frame and bin index ranges together.

`viewportModel.scales` maps current time and frequency ranges to caller-defined position
intervals. Renderers can intersect partially visible cells with the viewport before
mapping, including clipping the DC cell at a positive log-frequency bound. This geometry
is independent of pixels, device pixel ratio, interaction events, and rendering backend.

## Verification

[Viewport model](../../packages/visualization/src/viewport.ts) |
[Range calculations](../../packages/visualization/src/viewport-range.ts) |
[Visible cells](../../packages/visualization/src/visible-cells.ts). Tests cover anchored
zoom, independent axes, clamping, extreme factors and rounding, empty inputs, nonuniform
Mel cells, and exact endpoint visibility. WAV and MP3 browser integrations zoom and pan
logarithmic and Mel views, verify visible ranges, and query actual stored peak values
through the viewport scales.
