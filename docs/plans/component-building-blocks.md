# Composable audio visualization components

**Status** In progress. For components you can use today, see the
[React reference](../../packages/react/README.md),
[Solid reference](../../packages/solid/README.md), and
[DOM viewer reference](../../packages/viewer/README.md).

## Foundation already in use

The controller owns analysis, shared timeline, and interactions. The player owns the media
clock and transport. Each plot owns its geometry and local display settings. Plot layers
borrow that state, and the app owns layout, source pairing, and annotation persistence.

| Foundation                                                                 | Decision and verification                                                                                                       |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Waveform-only navigation and shared time across plots                      | [Shared timeline](../adr/shared-timeline-and-selectors.md)                                                                      |
| Plot handles, selectors, data resources, and independent plot parts        | [Plot handles](../adr/plot-handle-and-local-display.md) and [composable plots](../adr/resource-queries-and-composable-plots.md) |
| Shared layout and styling, with framework-specific control implementations | [Component styling](../adr/component-styling-and-ark-ui.md) and [Solid 2 revision](../adr/solid-2-bindings.md)                  |
| Playback controls, playback ranges, and controller synchronization         | [Composable player](../adr/composable-audio-player.md)                                                                          |
| Annotation editing, linked previews, resizing, and playback                | [Annotation editor](interactive-annotation-editor.md#verification)                                                              |
| Worker waveform extraction and stable data surfaces during overlay changes | [Worker reductions](../adr/worker-reductions.md) and [raster caching](../adr/canvas2d-raster-cache.md)                          |

## Remaining plot and display work

- [ ] Add independent frequency viewports. Keep time shared on the controller. A plot's
      axes, overlays, readouts, and hit testing must use the same local coordinates.
- [ ] Add reusable channel, palette, frequency scale, intensity range, and amplitude
      controls, with a matching color legend. Read plot-local settings inside a plot and
      use explicit controller defaults for controls mounted elsewhere.
- [ ] Add analysis and waveform status components for loading, refinement, errors, and
      cancellation. Use the existing resource snapshots.
- [ ] Extend the styling contract for plot surfaces, axes, overlays, sliders, and
      annotations. Use CSS for SVG and HTML appearance and typed options for geometry and
      Canvas rendering. Update the changed layer while preserving analysis and unaffected
      caches. Check palette and legend agreement across independently styled views.
- [ ] Document stable input props, native attributes, part names, theme tokens, geometry
      options, keyboard behavior, and cleanup. Keep the complete viewer APIs alongside
      individual parts.

## Remaining playback and timeline work

- [ ] Add a playback connection binding that disconnects when its provider changes. Verify
      it sends one seek or playback command for each action.
- [ ] Expose playback following controls. **Off** keeps the window fixed. **When outside**
      reveals the playhead after it leaves the window. **Center** keeps it near the middle
      and clamps at the timeline ends. Preserve zoom, support manual suspension and
      explicit resume, and coalesce tracking updates to animation frames.
- [ ] Finish tool behavior for inspect, click-to-seek, time selection, and time-frequency
      selection. Reuse the current zoom and pan controls. Verify which tool takes each
      gesture, including pointer capture, cancellation, and keyboard navigation.
- [ ] Add an optional full-recording timeline overview with a draggable viewport window
      and seek targets. Reuse the reduced data as the viewport moves.
- [ ] Extend verification of transport-only use, two or more linked plots, boundary
      tracking, and cleanup in both adapters.

## Examples and verification

- [ ] Show equivalent examples in both frameworks for a standalone waveform and player,
      linked plots, two channel views, annotations, and custom visuals that read the data
      directly.
- [ ] Build a gallery with compact and expanded controls, per-instance styles, and
      loading, empty, and error states.
- [ ] Check keyboard, pointer, and touch interactions, focus restoration, slider bounds
      and accessible value text, portal styles, and custom child composition. Verify that
      styling changes preserve plot mounts and analysis.
- [ ] Run the [workspace checks](../development.md#check-a-change). Compare frame gaps,
      redraw time, cache occupancy, and analysis requests on the same
      [benchmark workloads](../../apps/benchmarks/README.md).

Multiple recordings and sample-accurate mixing need a separate transport plan with
explicit time offsets and per-recording budgets. Future adapters and renderers can use the
same controller and plot contracts.
