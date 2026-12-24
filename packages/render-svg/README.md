# @spectrals/render-svg

Install with `pnpm add @spectrals/render-svg`.

Draw waveforms, axes, cursors, selections, and annotations into SVG elements your app
owns. Use
[the viewer package](https://github.com/sultaniman/spectral/blob/main/packages/viewer/README.md)
to mount a complete plot with those parts.

## Draw a waveform

Give the SVG a width and height in your layout. Pass the same time range to a waveform and
spectrogram to align them. This example uses channel 0 and a full-scale amplitude of 1.

```ts
import { waveformEnvelope, type PcmSignal } from '@spectrals/core';
import { drawWaveform } from '@spectrals/render-svg';
import { waveformFrameRange, type NumericRange } from '@spectrals/visualization';

export function renderWaveform(
  svg: SVGSVGElement,
  pcm: PcmSignal,
  timeSeconds: NumericRange,
) {
  const { width, height } = svg.getBoundingClientRect();
  const bucketCount = Math.max(1, Math.ceil(width / 12));
  const frames = waveformFrameRange(pcm, timeSeconds);
  const envelope = waveformEnvelope(pcm, { ...frames, bucketCount });

  drawWaveform(svg, {
    envelope,
    timeSeconds,
    width,
    height,
    channelIndex: 0,
    amplitudeLimit: 1,
  });
}
```

Draw methods replace the target's children. Keep unrelated SVG content in a different
element. Set `mode: 'signed'` to show negative and positive extrema. Use CSS `color` to
style the bars. Redraw with the new time range and dimensions after a viewport or size
change.
[Waveform geometry](https://github.com/sultaniman/spectral/blob/main/docs/adr/waveform-envelope-and-svg.md)

## Draw axes

Use a separate SVG group for each axis and leave space for labels. Use displayed plot
dimensions in SVG units even when the canvas uses a larger backing bitmap.

```ts
import { drawAxis } from '@spectrals/render-svg';
import { createLinearScale, createTimeTicks } from '@spectrals/visualization';

export function drawTimeAxis(group: SVGGElement) {
  const time = createLinearScale({ min: 0, max: 10 }, { start: 0, end: 800 });
  drawAxis(group, {
    range: time.range,
    ticks: createTimeTicks(time),
    side: 'bottom',
    offset: 0,
  });
}
```

Use `createFrequencyTicks` or `createAmplitudeTicks` for the vertical axis. Reuse the time
ticks across plots that share the same horizontal scale.
[Axis ticks and labels](https://github.com/sultaniman/spectral/blob/main/docs/adr/axis-ticks-and-svg-labels.md)

## Wire overlays and gestures

Keep overlays in a pointer-transparent SVG over the plot. Give each layer its own group.

| Layer      | Wire it up                                                                                                                                                                           | Runnable coverage                                                                                                 |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Cursor     | Bind the plot elements with `bindCursorInteraction`. Project cursor updates through current scales with `projectCursor` and draw with `drawCursor`.                                  | [Cursor example](https://github.com/sultaniman/spectral/blob/main/tests/browser/cursor-interaction.spec.ts)       |
| Selection  | Use `bindSelectionInteraction` with a mode and bounds for each plot. Handle preview, commit, clear, and cancel events. Project and draw with `projectSelection` and `drawSelection`. | [Selection example](https://github.com/sultaniman/spectral/blob/main/tests/browser/selection-interaction.spec.ts) |
| Annotation | Filter and project records with `projectAnnotation` for the current source, channel, and scales. Draw them with `drawAnnotations`. Set `interactive: true` for annotation targets.   | [Annotation example](https://github.com/sultaniman/spectral/blob/main/tests/browser/annotations.spec.ts)          |

Keep the current scales available to each binding after a resize or viewport change. Call
the returned disposer when you remove the plot.
