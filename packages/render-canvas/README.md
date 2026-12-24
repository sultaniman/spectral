# @spectrals/render-canvas

Install with `pnpm add @spectrals/render-canvas`.

Draw a scalar spectrogram onto Canvas2D. Use the same model and viewport for rendering and
pointer readouts.

## Draw a decibel spectrogram

Give the canvas a CSS width and height. Pass a model containing decibel values to `draw`.
For linear values, choose an intensity range in the stored units or
[map them to decibels](https://github.com/sultaniman/spectral/blob/main/packages/visualization/README.md#map-a-level-to-a-color).

```ts
import { drawSpectrogram, resizeCanvas } from '@spectrals/render-canvas';
import {
  createColorMap,
  createIntensityMapper,
  createViewportModel,
  type SpectrogramReadModel,
} from '@spectrals/visualization';

const intensity = createIntensityMapper({ mode: 'stored', range: { min: -80, max: 0 } });
const colorMap = createColorMap('viridis');

export function draw(canvas: HTMLCanvasElement, model: SpectrogramReadModel) {
  const { width, height } = canvas.getBoundingClientRect();
  resizeCanvas(canvas, {
    cssWidth: width,
    cssHeight: height,
    devicePixelRatio: window.devicePixelRatio,
  });

  const context = canvas.getContext('2d');
  if (!context) return;

  const viewportModel = createViewportModel(model, { frequencyScale: 'linear' });
  drawSpectrogram(context, {
    model,
    viewportModel,
    viewport: viewportModel?.bounds,
    channelIndex: 0,
    intensity,
    colorMap,
  });
}
```

Redraw when the data, viewport, or display settings change. Resize the backing store when
the canvas size or device pixel ratio changes. For zoom and pan, pass `viewportModel` and
`viewport` to `drawSpectrogram`.
[Canvas sizing and sampling](https://github.com/sultaniman/spectral/blob/main/docs/adr/canvas2d-spectrogram-renderer.md)

## Reuse raster columns

Create one `createSpectrogramRasterCache()` per view and pass it as `rasterCache` on each
draw. The default cache holds up to 16 MiB and 4,096 entries. Call `clear()` if you modify
the buffers in place or release the analysis. Cache keys use buffer identity. Built-in
viewers manage the cache for you.
[Raster cache](https://github.com/sultaniman/spectral/blob/main/docs/adr/canvas2d-raster-cache.md)

The renderer draws time left to right and high frequencies at the top. It samples pixel
centers, which can miss narrow peaks when zoomed far out. An overview can fill missing
detail. Missing values without an overview appear transparent.
