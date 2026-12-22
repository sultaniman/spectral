# Waveform envelopes and SVG rendering

**Status** Accepted.

## Decision

Extract signed per-channel PCM extrema in `@spectral/core`. Project them to bars in `@spectral/visualization` using the shared linear time scale. Render those bars in a caller-provided SVG with the private `@spectral/render-svg` package. Custom visuals can consume either the numerical envelope or the projected bars.

## Context

An overview waveform must keep short transients visible when many samples fit in one display column. Bucket minima and maxima preserve those extremes and retain polarity for scientific readouts. Keeping the time and geometry calculations in shared code lets a waveform line up with a spectrogram and gives framework bindings the same data as the built-in renderer.

The [worker-side reduction decision](worker-reductions.md) extends the same envelope conventions to bounded asynchronous extraction in the browser viewer.

## Consequences

### Envelope extraction

`waveformEnvelope` accepts batch PCM and a positive bucket count. The optional absolute frame interval is half-open and defaults to the full input. For `N` selected frames, the actual bucket count `B` is the smaller of `N` and the requested count. Each bucket covers `[edge[i], edge[i + 1])`, where `edge[i] = startFrame + floor(i × N / B)`. Every selected sample belongs to one bucket. Empty selections have zero buckets and one edge at `startFrame`.

The result maintains the PCM sample rate, unit, channel order, labels, and precision. It owns its channel min/max buffers, frame edges, and copies of any channel labels. Values are signed and no padding or amplitude normalization is applied. Extraction validates all input samples before aggregating the selected range. The default 128 MiB output budget covers edge and extrema buffers and can be overridden with `maxOutputBytes`.

### Shared geometry

`waveformFrameRange` finds the sample cells intersecting the requested time range. It compares times to frame edges in seconds so exact sample boundaries agree with the geometry even at sample rates such as 44.1 kHz. A viewport may extend beyond the PCM source, which lets it share a time range with a padded spectrogram.

`createWaveformBars` maps bucket edges to horizontal positions, clips them to the viewport, and applies the gap within each visible portion. The vertical scale is symmetric around zero and uses an explicit positive amplitude limit. Peak mode centers each bar at zero using the larger absolute extremum. Signed mode draws from the minimum to the maximum. Display clipping, minimum height, and corner radii affect geometry only. If the view changes substantially, extract a fresh envelope for its intersecting frames so clipped edge buckets reflect the current view at sample resolution.

### SVG output

`drawWaveform` writes a `viewBox` and replaces the target SVG's children with one `<rect>` per visible bar. CSS layout and the SVG's other attributes belong to the caller. Bars inherit `currentColor`. View dimensions are in SVG user units. The number of elements grows with the requested visible bucket count, so a caller can choose an appropriate density for the display width. [SVG rectangles](https://www.w3.org/TR/SVG/latest/shapes.html#RectElement), [viewBox](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/viewBox), [SVG color](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/color).

## Verification

Core and visualization tests cover nondivisible buckets, signed extrema, clipping, exact frame boundaries, silence, allocation limits, and empty views. The browser test checks SVG geometry and inherited color, redraws, and preservation of the prior SVG when validation fails.
