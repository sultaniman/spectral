# @spectrals/viewer

Install with `pnpm add @spectrals/viewer`.

Mount waveform and spectrogram viewers in the DOM with `mountWaveform` and
`mountSpectrogram`. Their root variants mount surfaces, axes, cursor, playhead, selection,
annotation, and loading parts separately. `createPlotHandle` and `createWaveformResource`
provide geometry and envelope data. Import `@spectrals/viewer/styles.css` for the default
styles.

To compose a plot, pass an existing controller and a host with a CSS height.

```ts
import type { SpectralController } from '@spectrals/controller';
import { mountWaveformRoot } from '@spectrals/viewer';
import '@spectrals/viewer/styles.css';

export function mountWaveformWithPlayhead(
  host: HTMLElement,
  controller: SpectralController,
) {
  const viewer = mountWaveformRoot(host, controller);
  viewer.mountPart('surface');
  viewer.mountPart('playhead');
  return () => viewer.dispose();
}
```

Set decoded audio on the controller with `setSource` to populate the waveform. The
returned function removes the view. For a full plot, use `mountWaveform(host, controller)`
with the same cleanup pattern.

Viewers borrow their controller and source buffers. A root disposes its DOM, plot handle,
mounted parts, and waveform resource. Dispose the controller separately. A waveform
resource cancels superseded work and may retain an overview while detail loads. The
spectrogram uses Canvas2D and waveform and overlays use SVG. Plots can use different
display settings while sharing navigation and interactions.

## Plot navigation

Set `dragMode: 'select'` to keep ordinary drag for selection and enable panning with
Ctrl-drag, Command-drag, or middle-button drag. Set `dragMode: 'pan'` for ordinary drag to
pan. In selection mode, drag the active selection's body to move it or drag a handle to
resize it. Press Escape before releasing the pointer to cancel the change.

Set `wheelZoom: 'modifier'` on an embedded plot to zoom with Ctrl or Command and let an
ordinary wheel gesture scroll the page. `wheelZoom: true` also zooms with the ordinary
wheel.

Supply `onPlayheadScrub` to make the waveform playhead draggable. The callback receives
source-relative seconds to pass to the player’s `seek` method.

`mountPlotNavigation(host, controller, { frequency: true })` puts keyboard-accessible
zoom, pan, and fit controls in any host. The plots and controls share the controller.
Position the host with your layout or CSS and dispose the controls when unmounting.

For a complete file-to-plot example using the worker executor, run the
[browser integration example](https://github.com/sultaniman/spectral/blob/main/apps/browser-example/README.md).

## Annotations

The annotation layer renders committed records and the controller's transient preview.
Supply `annotationInteraction` to enable plot selection and resize handles. The host
receives annotation IDs and physical regions through `onSelect` and `onResize`, and owns
the edit draft. Add `onMove` to let users drag annotation bodies or labels while
preserving their time and frequency spans. Move and resize gestures emit `start`,
`preview`, `commit`, and `cancel`. A stationary click on a resize handle emits `tap`. See
[the editor wiring](https://github.com/sultaniman/spectral/blob/main/packages/annotations/README.md#wire-an-annotation-editor).

## Style a viewer or control

Import the stylesheet for the package you use. The browser, React, Solid, and viewer
packages share styles in the `spectral` CSS layer. Set `data-spectral-theme="dark"` on an
ancestor for the dark palette. Override `--spectral-*` properties on a wrapper to scope
changes to its descendants.

```css
.recording-view {
  --spectral-accent: #d7cdff;
  --spectral-slider-thumb-size: 16px;
  --spectral-waveform: #aaa;
}
```

Use `data-spectral-component` and `data-spectral-part` to target individual elements, such
as slider `thumb` or waveform `bar`. Set the spectrogram palette through the plot's
display options. Use `waveformStyle` for bar geometry, such as signed extrema, spacing,
and corner radius. See the
[stylesheet](https://github.com/sultaniman/spectral/blob/main/packages/viewer/styles.css)
for available tokens and the
[styling decision](https://github.com/sultaniman/spectral/blob/main/docs/adr/component-styling-and-ark-ui.md)
for part names.

See
[resource queries and composable plots](https://github.com/sultaniman/spectral/blob/main/docs/adr/resource-queries-and-composable-plots.md),
[plot handle and local display](https://github.com/sultaniman/spectral/blob/main/docs/adr/plot-handle-and-local-display.md),
and
[Canvas2D raster cache](https://github.com/sultaniman/spectral/blob/main/docs/adr/canvas2d-raster-cache.md).
