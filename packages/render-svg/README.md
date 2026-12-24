# @spectral/render-svg

SVG rendering and pointer bindings for waveforms, axes, cursors, selections, resize
handles, and annotations. Pass geometry from `@spectral/visualization` into caller-owned
SVG elements.

```ts
import { drawAxis } from '@spectral/render-svg';
import { createLinearScale, createTimeTicks } from '@spectral/visualization';

const time = createLinearScale({ min: 0, max: 10 }, { start: 0, end: 800 });
drawAxis(axisGroup, {
  range: time.range,
  ticks: createTimeTicks(time),
  side: 'bottom',
  offset: 0,
});
```

Draw helpers replace the target's children. Keep unrelated SVG content in a separate
element. The scales determine axis direction in plot position units. Pointer bindings map
client coordinates through the plot element's bounding rectangle. Bind them to an element
that covers the plot content. The caller stores cursor and selection events and calls the
returned disposer to end gestures and remove listeners.

`drawAnnotations` renders projected regions, markers, and labels into a dedicated group.
Set `interactive: true` to enable pointer hit targets for labels and geometry. The
`@spectral/viewer` package composes these overlays with resize handles and interaction
callbacks.

Waveform drawing borrows the envelope during the call. See the
[SVG waveform](../../docs/adr/waveform-envelope-and-svg.md),
[axes](../../docs/adr/axis-ticks-and-svg-labels.md),
[cursor](../../docs/adr/cursor-synchronization-and-readouts.md), and
[selection](../../docs/adr/time-and-time-frequency-selections.md) decisions.
