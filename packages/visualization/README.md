# @spectrals/visualization

Install with `pnpm add @spectrals/visualization`.

Use these models when you need to query analysis data or draw a custom plot. Use
[@spectrals/viewer](https://github.com/sultaniman/spectral/blob/main/packages/viewer/README.md)
for a ready-made waveform or spectrogram.

## Read the value at a plot position

Pass a scalar spectrogram to `createSpectrogramModel`. Its axes expose coordinates, cell
bounds, and lookup. `createViewportModel` returns `undefined` for an empty result.

```ts
import {
  createSpectrogramModel,
  createViewportModel,
  type SpectrogramData,
} from '@spectrals/visualization';

export function valueAtPixel(result: SpectrogramData, x: number, y: number) {
  const model = createSpectrogramModel(result);
  const navigation = createViewportModel(model, { frequencyScale: 'linear' });
  if (!navigation) return undefined;

  const viewport = navigation.zoom(navigation.bounds, {
    time: { factor: 2, anchor: 0.25 },
  });
  const scales = navigation.scales(viewport, {
    time: { start: 0, end: 800 },
    frequency: { start: 400, end: 0 },
  });

  return model.query(0, scales.time.fromPosition(x), scales.frequency.fromPosition(y));
}
```

The x-position increases with time. The y-position decreases as frequency increases.
Source ranges ascend in seconds or hertz. Display position ranges can run in either
direction. When using a logarithmic frequency scale on data that includes 0 Hz, set a
positive `frequencyBounds.min`. Use `visibleRanges` to find the frame and bin ranges to
draw. Their ends are exclusive.
[Coordinates](https://github.com/sultaniman/spectral/blob/main/docs/adr/visualization-coordinate-model.md)
·
[Pan and zoom](https://github.com/sultaniman/spectral/blob/main/docs/adr/viewport-navigation.md)

## Map a level to a color

Use `mode: 'stored'` when the result is already in decibels or you want the display range
to use its original units. To display linear magnitude or power in decibels, use
`mode: 'decibels'` and supply `sourceQuantity` and `reference`.

```ts
import { createColorMap, createIntensityMapper } from '@spectrals/visualization';

const intensity = createIntensityMapper({ mode: 'stored', range: { min: -80, max: 0 } });
const palette = createColorMap('viridis');
const color = palette.sample(intensity.toIntensity(-40));
```

Use `palette.createLookupTable(256)` to get an RGBA table, and
`lookupColorIndex(normalizedIntensity, 256)` to find a table entry.
[Intensity and color conventions](https://github.com/sultaniman/spectral/blob/main/docs/adr/intensity-and-color-mapping.md)

## Draw cursors, selections, and annotations

Project source coordinates through the current scales after zoom, pan, or resize.
`projectCursor` can draw shared cursor time in another view. It only projects cursor
frequency into the view that produced it. Use `projectSelection` for a playback selection
and `projectAnnotation` for a saved region in the current source and channel. See the
[SVG renderer](https://github.com/sultaniman/spectral/blob/main/packages/render-svg/README.md)
for drawing and gesture wiring.

Models borrow result buffers and Mel axis arrays. Keep them unchanged while the model uses
them. Tiled models copy tile records and borrow tile results. Exact lookup returns
`undefined` for unloaded cells. An overview can supply reduced values for display.
