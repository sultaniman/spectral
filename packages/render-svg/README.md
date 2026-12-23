# @spectral/render-svg

SVG rendering and pointer bindings for waveform bars, axes, cursors, selections, resize
handles, and annotation overlays. These helpers consume geometry from
`@spectral/visualization`; the caller owns the SVG elements and application state.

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

Draw helpers replace children of their dedicated SVG or group, so keep unrelated content
in separate elements. Geometry uses the supplied plot position units; time and frequency
scales determine axis direction. The pointer bindings convert client coordinates through
each plot element's bounding rectangle, so the element must cover the plot content area.
They report cursor or selection events without storing application state; call the
returned disposer to remove listeners and end any active gesture.

`drawAnnotations` renders projected regions, markers, and labels into a dedicated group.
Set `interactive: true` to enable pointer hit targets for labels and geometry. The
`@spectral/viewer` package composes these overlays with resize handles and interaction
callbacks.

Waveform drawing borrows the envelope during the call. SVG uses DOM APIs and is intended
for browser environments. Browser interaction coverage lives in
[the browser tests](../../tests/browser/), with shared projection tests in
[visualization](../visualization/test/). See the
[SVG waveform](../../docs/adr/waveform-envelope-and-svg.md),
[axes](../../docs/adr/axis-ticks-and-svg-labels.md),
[cursor](../../docs/adr/cursor-synchronization-and-readouts.md), and
[selection](../../docs/adr/time-and-time-frequency-selections.md) decisions.
