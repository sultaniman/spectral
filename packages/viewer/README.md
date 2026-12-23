# @spectral/viewer

Framework-independent DOM viewers for waveform and spectrogram plots. `mountWaveform` and
`mountSpectrogram` mount complete viewers; their root variants allow individual surface,
axes, cursor, playhead, selection, annotation and loading parts to be mounted separately.
`createPlotHandle` and `createWaveformResource` expose lower-level geometry and envelope
lifecycle primitives. Import `@spectral/viewer/styles.css` for the supplied styles.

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

Viewers borrow their controller and source buffers. A root owns its DOM, plot handle,
mounted parts and waveform resource, and disposes them together; it does not dispose the
controller. Waveform resources cancel superseded work and may retain an overview while
detail loads. Spectrogram content uses Canvas2D and a raster cache; waveform and overlays
use SVG. Local plot display overrides can differ while navigation and interactions remain
shared.

The annotation layer renders committed records and the controller's transient preview.
Supply `annotationInteraction` to enable plot selection and resize handles. The host
receives annotation IDs and physical regions through `onSelect` and `onResize`, and owns
the edit draft. The resize phases are `start`, `preview`, `commit`, `cancel`, and `tap`
for stationary handle clicks. See the
[annotation components guide](../README.md#controlled-annotation-panels-and-editors).

See
[resource queries and composable plots](../../docs/adr/resource-queries-and-composable-plots.md),
[plot handle and local display](../../docs/adr/plot-handle-and-local-display.md), and
[Canvas2D raster cache](../../docs/adr/canvas2d-raster-cache.md). Package tests live in
`test/`.
