# @spectral/visualization

Renderer-independent models for waveform and spectrogram display, viewport navigation,
axes, ticks, color mapping, cursors, selections, and annotation projection.

```ts
import { createLinearScale, createTimeTicks } from '@spectral/visualization';

const time = createLinearScale({ min: 0, max: 10 }, { start: 0, end: 800 });
const ticks = createTimeTicks(time);
const x = time.toPosition(2.5);
```

Physical time is measured in seconds and frequency in hertz. Numeric domains ascend;
output position ranges may descend, as for frequency increasing upward. Time cells are
half-open; frequency axes include their final endpoint. Visible cell ranges have exclusive
ends. Cursor time can be shared across views, while cursor frequency is projected only
into its originating view.

`projectAnnotation` projects a native annotation into the supplied source, channel, and
scale context. `annotationSelection` resolves interval geometry in source coordinates for
resize handles, with frequency-only regions spanning the view's time domain.

`createSpectrogramModel` borrows the result and buffers, which must stay alive and
unchanged. `createTiledSpectrogramModel` snapshots tile records but borrows their results
and buffers. Exact queries return `undefined` for unloaded cells. An optional overview
supplies reduced values for display. Mel axes borrow their coordinate arrays. The package
copies color stops and returns new lookup tables.

See the [coordinate model](../../docs/adr/visualization-coordinate-model.md),
[viewport navigation](../../docs/adr/viewport-navigation.md),
[color mapping](../../docs/adr/intensity-and-color-mapping.md), and
[selection](../../docs/adr/time-and-time-frequency-selections.md) decisions.
