# @spectral/render-canvas

Canvas2D reference rendering for spectrogram read models. `drawSpectrogram` combines a
visualization model, viewport, intensity mapper, and color map;
`calculateCanvasDimensions` and `resizeCanvas` manage backing-store dimensions. An
optional bounded `createSpectrogramRasterCache` reuses raster columns across draws.

```ts
import { calculateCanvasDimensions, resizeCanvas } from '@spectral/render-canvas';

const dimensions = calculateCanvasDimensions({
  cssWidth: 800,
  cssHeight: 300,
  devicePixelRatio: 2,
});
resizeCanvas(canvas, dimensions);
```

The caller owns the canvas, model, input buffers, and cache lifecycle. Keep borrowed model
buffers stable while drawing and caching. Clear or replace the cache when modifying data
in place; identity-based cache keys assume stable values. Cache contents are bounded and
may be evicted. Backing-store sizing checks an RGBA budget, defaulting to 128 MiB.

The renderer maps time left to right and high frequencies to the top, sampling each
backing pixel at its center. Narrow peaks may be skipped when zoomed out. Missing display
values remain transparent; an optional model overview can fill missing detail. A
zero-frame model clears the bitmap.

See the [Canvas2D renderer](../../docs/adr/canvas2d-spectrogram-renderer.md),
[raster cache](../../docs/adr/canvas2d-raster-cache.md), and
[overview](../../docs/adr/spectrogram-overview.md) decisions, plus [package tests](test/).
