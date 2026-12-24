# @spectral/render-canvas

`drawSpectrogram` renders a model, viewport, intensity mapper, and color map to Canvas2D.
`calculateCanvasDimensions` and `resizeCanvas` size the backing store. Use
`createSpectrogramRasterCache` to reuse raster columns across draws within a byte budget.

```ts
import { calculateCanvasDimensions, resizeCanvas } from '@spectral/render-canvas';

const dimensions = calculateCanvasDimensions({
  cssWidth: 800,
  cssHeight: 300,
  devicePixelRatio: 2,
});
resizeCanvas(canvas, dimensions);
```

The caller owns the canvas, model, buffers, and cache. Clear or replace the cache after
modifying data in place because cache keys use buffer identity. The default RGBA backing
store budget is 128 MiB.

The renderer maps time left to right and high frequencies to the top. Sampling backing
pixel centers can skip narrow peaks at wide zoom levels. A model overview can fill missing
detail. The renderer leaves other missing values transparent and clears a zero-frame
model.

See the [Canvas2D renderer](../../docs/adr/canvas2d-spectrogram-renderer.md),
[raster cache](../../docs/adr/canvas2d-raster-cache.md), and
[overview](../../docs/adr/spectrogram-overview.md) decisions, plus [package tests](test/).
