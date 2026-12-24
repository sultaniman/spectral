# Shared plot handle and local display settings

**Status** Accepted.

## Context

The [React and Solid binding decision](react-and-solid-bindings.md) uses the same mounted
browser viewer in both frameworks. The
[component building blocks plan](../plans/component-building-blocks.md) requires
independent views to borrow shared analysis and timeline state while owning presentation
and geometry. Existing combined viewers need to support changes to their presentation and
callbacks without discarding rendering resources.

## Decision

Expose `createPlotHandle(element, controller, kind, options)` from `@spectrals/viewer`. It
borrows the plot element and controller and owns the stable view ID, cached
`PlotSnapshot`, subscriptions, measurement, animation-frame scheduling and cleanup. The
snapshot exposes the controller snapshot, source identity, time range, dimensions, pixel
ratio, scales and effective local display values. Reuse unchanged coordinate scales across
controller updates. Measure the element on scheduled rendering frames and resize
notifications.

The existing `mountWaveform` and `mountSpectrogram` functions use this lifecycle. Their
return values remain callable disposers and expose a borrowed `plot` handle and
`setOptions` for changes within the mount's lifetime. React and Solid convenience viewers
forward display overrides and update options without remounting. A new controller, kind or
view ID creates a new mount.

`PlotDisplayOverrides` supports a local channel index, waveform amplitude limit, spectral
color map and intensity mapper. Omitted values follow the controller. A channel
unavailable for the current view's data produces an unavailable channel. Color maps and
intensity mappers are borrowed immutable values, so applications replace their identities
when changing settings. Time and spectral viewport navigation continue to follow the
shared controller. Per-view frequency windows and independently mountable framework plot
roots are later steps in the component plan.

Both viewers retain their existing CSS classes and `data-layer` selectors. They also
expose `data-spectral-component` values `waveform-viewer` and `spectrogram-viewer` with
parts `root`, `plot`, `surface`, `overlay`, `axes`, `time-axis`, `vertical-axis`,
`selection`, `selection-preview`, `cursor`, `playhead` and `annotations`. These hooks
support independent styling of existing layers while preserving the
[component styling contract](component-styling-and-ark-ui.md).

Both viewers accept optional `axes: { time?: boolean; vertical?: boolean }` settings,
which also work through the React and Solid bindings. Each axis is visible by default.
Hiding an axis retains its gutter and coordinate mapping, so linked plots stay aligned and
existing interactions keep their geometry.

Waveform viewers also accept optional `waveformStyle` settings for peak or signed mode,
gap ratio, minimum bar height, and corner radius. These settings affect SVG geometry only.
Changing them reuses the loaded envelope and keeps the view ID and time/amplitude mapping.
SVG bars expose `data-spectral-part="bar"` for application CSS.

Each mounted waveform owns one `WaveformResource`, exposed through its borrowed `waveform`
property. `createWaveformResource` also supports headless consumers with cached snapshots,
subscriptions, cancellation and retry. A completed envelope can remain available during
refinement or failure. Source, loader, viewport and geometry changes reconcile the current
request, and superseded results cannot replace newer data.

The spectrogram surface owns its raster cache and temporary overview display. Axes and SVG
overlays have independent invalidation keys, so a change to the playback position does not
recreate selections, annotations or cursor markers. The plot root owns its pointer,
resize, pan and wheel bindings and cancels in-progress gestures when the source changes.

## Verification

Viewer unit and browser tests cover cached geometry and scale identity, resource cleanup,
independent channel and palette settings, waveform-only navigation, and unchanged
controller display state. React and Solid browser checks cover option changes without
remounting, Strict Mode and owner cleanup. Existing viewer timing tests preserve the
distinction between raster/data-surface work and overlay updates.
