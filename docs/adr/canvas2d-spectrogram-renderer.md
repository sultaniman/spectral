# Canvas2D spectrogram rasterization

**Status** Accepted.

## Decision

Use the private `@spectrals/render-canvas` workspace package as the first spectrogram
renderer. It accepts a caller-owned Canvas2D context and the existing
[spectrogram model](visualization-coordinate-model.md),
[viewport](viewport-navigation.md),
[intensity mapper and color map](intensity-and-color-mapping.md). It renders the visible
region synchronously into a single RGBA `ImageData` and writes it to the backing bitmap.

## Context

The reference renderer must interpret analysis coordinates and colors exactly as custom
visuals do. At fractional pixel scales, projected cell rectangles can leave seams or
overlap. Inverse mapping from backing-pixel centers to the existing axis cells provides a
deterministic reference raster for later accelerated renderers. It also avoids attempting
to project the nonpositive portion of a DC cell through a logarithmic scale.

## Consequences

### Backing-store sizing

`calculateCanvasDimensions` derives integer backing width and height by rounding the
requested CSS dimensions multiplied by an explicit positive device pixel ratio. CSS
dimensions are finite and nonnegative. `resizeCanvas` sets only the changed backing
dimensions, leaving CSS layout to the caller. Assigning a canvas dimension resets its
drawing state and bitmap, so unchanged dimensions must be preserved.
[Canvas width behavior](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/width) |
[Device pixel ratio](https://developer.mozilla.org/en-US/docs/Web/API/Window/devicePixelRatio).

The resize helper and renderer check nonnegative representable backing dimensions and the
RGBA byte count before allocation, with a default raster buffer budget of 128 MiB and an
explicit `maxRasterBytes` override. The budget limits the RGBA image buffer. The browser's
backing bitmap, index arrays, palette and platform canvas limits also affect memory. A
zero backing dimension produces no raster work.

### Rasterization

`drawSpectrogram` reads the actual backing size from the context. The caller supplies the
channel index, current viewport, viewport model, intensity mapper, and color map. For a
nonempty result, the viewport must be inside the data model's axis extents and its
navigation bounds.

- Use viewport scales with time positions `[0, width]` and descending frequency positions
  `[height, 0]`. For each column and row, invert the pixel center (`x + 0.5` or `y + 0.5`)
  and resolve the frame or bin index through the existing axis lookup. Compute these index
  arrays once per draw.
- At each pixel with a valid frame and bin, read the selected channel's actual value, map
  it to intensity, and select the nearest entry of a shared 256-sample RGBA lookup table.
  Use the same color quantization rule as future renderers. Leave pixels without a
  matching cell transparent.
- A raw-to-decibel intensity mapper must match the source quantity. Stored-value intensity
  mapping can display all scalar results supported by the model.
- Write one sRGB RGBA image to the bitmap at `(0, 0)` using `putImageData`. The context's
  transform and drawing state do not determine the pixel coordinates. Use an alpha-enabled
  sRGB context for direct RGBA display. An empty spectrogram with no viewport produces a
  transparent image, replacing previous pixels.

[Canvas pixel manipulation](https://html.spec.whatwg.org/multipage/canvas.html#pixel-manipulation)
defines the underlying `ImageData` and `putImageData` behavior. The caller owns the
context and result; the renderer neither mutates the numerical source nor retains it after
the draw.

Pixel-center sampling chooses one existing cell per pixel. At a zoomed-out scale, narrow
peaks between sampled centers can be missed. Any aggregation or peak-preservation policy
should be an explicit shared visualization decision so Canvas and WebGL agree. The
reference draw covers the full current backing bitmap; scheduling, partial invalidation,
overlays, axes, and caching are subsequent layers.

The [raster column caching decision](canvas2d-raster-cache.md) documents the optimized
pixel path, optional bounded cache, and viewer invalidation rules that preserve these
conventions.

## Verification

Unit and Chromium integration tests verify exact raster bytes against model queries for
small linear, logarithmic and nonuniform Mel views, including partial cells and DC
clipping, stereo channel selection, transparent colors, fractional device pixel ratios,
and resize behavior. Tests also cover output budgets, empty displays and invalid input.
All 34 renderer unit tests and the Canvas2D browser integration test pass.
