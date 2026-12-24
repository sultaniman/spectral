# Resource queries and composable plots

## Context

The [headless controller](headless-controller.md),
[plot handle](plot-handle-and-local-display.md) and
[framework bindings](react-and-solid-bindings.md) already own analysis state, geometry,
rendering and native subscriptions. Applications need access to those resources without
mounting every built-in visual layer.

## Decision

Expose `selectAnalysisResource` and `createAnalysisActions` from `@spectrals/controller`.
The projection borrows the shared `SpectrogramReadModel` and, when available, the raw
dense result. It distinguishes initial loading, active processing, visible refinement,
background overview preparation, limited coverage, cancellation and errors. Cached data
can remain available after an error or cancellation. The actions run analysis with an
explicit executor or tiled options and use the controller's current source. Retry
refreshes an attached tiled session or reruns the supplied dense executor.

Both adapters expose equivalent resource queries through native subscriptions.

| Resource | React                 | Solid                    |
| -------- | --------------------- | ------------------------ |
| Analysis | `useSpectralAnalysis` | `createSpectralAnalysis` |
| Waveform | `useWaveform`         | `createWaveform`         |
| Player   | `usePlayerState`      | `createPlayerState`      |

React queries return a reactive value. Solid queries expose a `snapshot` accessor and
actions. The hooks borrow the controller, player or waveform resource, and do not dispose
them or start work implicitly. Waveform queries include data, progress, error, and loading
and refinement flags, plus update, retry and cancel actions.

The browser viewer exposes `mountWaveformRoot` and `mountSpectrogramRoot`. These own the
plot handle, geometry, interactions and, for waveform roots, one shared waveform resource.
`mountPart` attaches one visual part and returns its DOM element and an idempotent
disposer. Each part can be registered once per root. Available parts are surface, time
axis, vertical axis, playhead, cursor, selection, annotations and loading. Selection owns
its preview and resize handles. Axis parts independently control gutters unless the root
reserves them for alignment.

Removing a surface releases its renderer and cache. Removing a waveform surface leaves the
root's envelope resource available to other children. Removing an overlay clears only its
own SVG content, and playback updates do not rebuild unrelated layers. The existing
convenience viewers use the same root and register all default parts.

The framework adapters provide `WaveformRoot`, `SpectrogramRoot` and visual part
components, including `WaveformSurface`, `SpectrogramSurface`, `TimeAxis`,
`FrequencyAxis`, `AmplitudeAxis`, `Playhead`, `CursorLayer`, `SelectionLayer`,
`AnnotationLayer` and `LoadingIndicator`. Their children can use `usePlotContext` and the
framework's plot snapshot or selector hook. The generated parts retain the shared
`data-spectral-*` styling contract.

Framework roots forward native host attributes and refs. Visual part components accept
classes, styles and an accessible label. Applications that need direct DOM access can work
with the element returned by the browser root's `mountPart` API.

`mountPlotNavigation` and both framework `PlotNavigation` components borrow the same
controller as the plots. Hosts place the controls using their layout. The controls can
unmount independently from the plot. Select mode supports modifier-drag to pan, and
embedded plots can require the same modifier for wheel zoom.

## Example

```tsx
<WaveformRoot controller={controller} wheelZoom style={{ height: 160 }}>
  <WaveformSurface />
  <TimeAxis />
  <Playhead />
  <SelectionLayer />
</WaveformRoot>
```

For a controller with its source already attached, React applications can use
`useSpectralAnalysis({ executor }, controller)` and call `run()` explicitly. Solid
applications use `createSpectralAnalysis({ executor }, () => controller)` and read
`snapshot().data`. Passing tiled options selects the viewport-driven analysis path.

A root can omit any visual part and can share its controller with a second root. A
separate recording can use its own controller, analysis executor and player. Framework
unmounting removes the plot and its owned resources while leaving borrowed application
owners available.

## Verification

Regression coverage exercises analysis and overview availability, borrowed-resource
cleanup in both frameworks, React Strict Mode, independent part registration and disposal,
waveform resource retention, canvas cache cleanup, and gesture cancellation on source
replacement.

The one-minute mono 44.1 kHz smoke benchmark recorded the following single-run
observations before viewer decomposition and on the completed consolidation.

| Metric                         |    Before | Completed |
| ------------------------------ | --------: | --------: |
| Animation frame gap P95        |   16.8 ms |   16.7 ms |
| Spectrogram content redraw P95 |    4.5 ms |    5.2 ms |
| Peak retained analysis bytes   | 7,738,092 | 7,738,092 |
| Peak raster cache bytes        | 4,443,240 | 4,443,240 |
| Worker requests                |        34 |        34 |
