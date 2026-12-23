# Cursor synchronization and readouts

**Status** Accepted.

## Decision

Keep cursor coordinates in `@spectral/visualization` as a small readonly value with the
originating view ID, time in seconds, and an optional frequency in hertz. The application
owns the current cursor and can share it through the future controller and framework
bindings. Use the existing coordinate scales to invert pointer positions and project the
shared cursor into each plot.

`@spectral/render-svg` provides a browser pointer binding and a crosshair renderer for
both Canvas and SVG plots.

## Context

Waveform and spectrogram views can have different display widths, visible ranges, and
underlying time resolutions. Sharing a pixel position or an analysis frame index would
make their cursor positions diverge. Sharing time in seconds preserves alignment across
resizing and navigation. The originating spectrogram's frequency coordinate is meaningful
for its local vertical axis.

## Consequences

### Coordinates and readouts

- `cursorFromPosition` inverts current plot coordinates through the supplied scales. The
  time domain is half-open and the frequency domain includes both endpoints. A pointer
  outside the plot produces no cursor. Waveform movements supply time and a view ID.
- `projectCursor` returns local crosshair coordinates for shared time within each view's
  visible range. The horizontal frequency line appears in its originating view when the
  frequency is still within its current domain.
- `readSpectrogramCursor` resolves the originating cursor to the actual spectral cell
  using `SpectrogramModel.query`. It includes the frame start, bin center, indices, stored
  value, quantity, and unit. A bin that merely touches a cropped frequency boundary has no
  visible readout.
- `readWaveformSample` resolves the shared time to the original sample in the requested
  PCM channel. It returns the signed sample, its actual start time and frame index, and
  the sample unit. It checks the selected channel and sample without scanning the full
  audio. The padded tail of a spectrogram can contain a spectral cell beyond the PCM
  duration, where the waveform readout is absent.

Cursor coordinates remain continuous and sample or bin coordinates describe the data
actually read. The source result and PCM ownership follow the existing analysis and
visualization contracts.

### Browser interaction

`bindCursorInteraction` registers pointer listeners on caller-provided, independently
sized plot elements. Each element covers the plot's content rectangle. It reads the
current scales on each move and maps client coordinates from the element's bounding
rectangle to the scale's position units. Client coordinates and the bounding rectangle
share viewport-relative CSS coordinates.
[Bounding rectangle](https://developer.mozilla.org/en-US/docs/Web/API/Element/getBoundingClientRect),
[pointer client coordinates](https://developer.mozilla.org/en-US/docs/Web/API/MouseEvent/clientX).

Pointer exit or cancellation clears the cursor only when the corresponding view owns it.
Disposing removes all listeners and clears an active cursor. Application layout must align
the interactive rectangle with the plot content, including any SVG aspect ratio or
letterboxing.

`drawCursor` writes vertical time and optional horizontal frequency lines inside a
dedicated SVG group. Their stroke inherits `currentColor`. Place cursor overlays beside
the waveform SVG and above the spectrogram Canvas, with pointer events disabled on the
overlay SVG. The data plots and axis groups can be redrawn independently.
[SVG pointer events](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/pointer-events).

## Verification

Unit tests exercise shared time, origin-scoped frequency, nonlinear frequency scales,
exact and cropped boundaries, original PCM samples at 44.1 kHz, and the difference between
spectral padding and PCM duration. Browser tests cover pointer mapping between differently
sized plot elements, crosshair synchronization, readout values, plot preservation,
ownership, and listener disposal.
