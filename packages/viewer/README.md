# @spectral/viewer

Mount waveform and spectrogram viewers in the DOM with `mountWaveform` and
`mountSpectrogram`. Their root variants mount surfaces, axes, cursor, playhead, selection,
annotation, and loading parts separately. `createPlotHandle` and `createWaveformResource`
provide geometry and envelope data. Import `@spectral/viewer/styles.css` for the default
styles.

```ts
import { createController } from '@spectral/controller';
import { mountWaveformRoot } from '@spectral/viewer';
import '@spectral/viewer/styles.css';

const controller = createController();
const viewer = mountWaveformRoot(
  document.querySelector<HTMLElement>('#plot')!,
  controller,
);
viewer.mountPart('surface');
viewer.mountPart('playhead');
// Set a source on the controller to populate the plot.
viewer.dispose();
controller.dispose();
```

Viewers borrow their controller and source buffers. A root disposes its DOM, plot handle,
mounted parts, and waveform resource. Dispose the controller separately. A waveform
resource cancels superseded work and may retain an overview while detail loads. The
spectrogram uses Canvas2D and waveform and overlays use SVG. Plots can use different
display settings while sharing navigation and interactions.

## Plot navigation

Set `dragMode: 'select'` to keep ordinary drag for selection and enable panning with
Ctrl-drag, Command-drag, or middle-button drag. Set `dragMode: 'pan'` for ordinary drag to
pan. The mode is chosen when the drag starts. Set `wheelZoom: 'modifier'` on an embedded
plot to zoom with Ctrl or Command and let an ordinary wheel gesture scroll the page.
`wheelZoom: true` also zooms with the ordinary wheel.

`mountPlotNavigation(host, controller, { frequency: true })` puts keyboard-accessible
zoom, pan, and fit controls in any host. The plots and controls share the controller.
Position the host with your layout or CSS and dispose the controls when unmounting.

For a complete file-to-plot example using the worker executor, run the
[browser integration example](../../apps/browser-example/README.md).

The annotation layer renders committed records and the controller's transient preview.
Supply `annotationInteraction` to enable plot selection and resize handles. The host
receives annotation IDs and physical regions through `onSelect` and `onResize`, and owns
the edit draft. The resize phases are `start`, `preview`, `commit`, `cancel`, and `tap`
for stationary handle clicks. See the
[annotation components guide](../README.md#controlled-annotation-panels-and-editors).

See
[resource queries and composable plots](../../docs/adr/resource-queries-and-composable-plots.md),
[plot handle and local display](../../docs/adr/plot-handle-and-local-display.md), and
[Canvas2D raster cache](../../docs/adr/canvas2d-raster-cache.md).
