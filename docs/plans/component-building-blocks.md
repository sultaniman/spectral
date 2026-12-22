# Composable audio visualization components

**Status** Proposed implementation plan.

Related decisions: [headless controller](../adr/headless-controller.md), [React and Solid bindings](../adr/react-and-solid-bindings.md), [composable audio player](../adr/composable-audio-player.md), [worker reductions](../adr/worker-reductions.md), [Canvas2D raster cache](../adr/canvas2d-raster-cache.md), and [Web Annotation interoperability](../adr/web-annotation-interoperability.md).

## Goal

Provide a set of independently usable components for audio playback, waveforms, spectrograms, shared timeline navigation, cursor and playhead tracking, selections, and annotation workflows. Applications should compose their own layout, controls, visual styling, and custom data views through the same shared analysis and interaction contracts.

Both React and Solid receive equivalent capabilities. The existing all-in-one `WaveformViewer` and `SpectrogramViewer` become convenient compositions of the smaller building blocks. The headless packages remain usable independently of any mounted visual component.

## Current foundation

| Area              | Existing implementation                                                     | Gap for composition                                                                     |
| ----------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Analysis and data | Dense and tiled spectrograms, PCM sources, worker reductions                | Expose local view data and waveform envelope readiness to custom components             |
| Waveform          | SVG renderer and asynchronous envelope extraction                           | Independent time navigation, explicit envelope resource and separately mountable layers |
| Spectrogram       | Canvas2D renderer, bounded raster cache and overview fallback               | Separate raster from axes, overlays and interaction controls                            |
| Player            | Native player, headless actions, snapshots and `connectPlayer`              | Reusable accessible controls and configurable connection lifecycle                      |
| Synchronization   | One shared controller, cursor and selection coordinates, playback following | Explicit tools, follow behavior, view-local settings and selective subscriptions        |
| Annotations       | Validated regions, projections, overlays and W3C JSON-LD adapters           | Reusable creation, selection, editing and list components                               |
| Bindings          | Native React and Solid providers, full snapshot hooks, combined viewers     | Shared plot primitives, granular subscriptions and consistent composition APIs          |

## Architecture

Use the existing package boundaries. The browser viewer package owns reusable plot and DOM lifecycles, while `render-canvas` and `render-svg` own their rendering operations. `visualization` owns coordinate transforms and renderer-independent projections. React and Solid bind those building blocks to native component lifecycles. The controller and player continue to be the authoritative state owners.

```mermaid
flowchart TD
  S[Audio source / precomputed result] --> C[Shared spectral controller]
  M[Encoded media source] --> P[Player]
  P <-->|PlaybackSync| C
  C --> T[Shared timeline and interaction state]
  T --> W[Waveform root]
  T --> G[Spectrogram root]
  T --> A[Annotation list / editor]
  P --> PC[Player controls]
  W --> WS[Waveform surface]
  G --> GS[Spectrogram surface]
  W --> L1[Axis and overlay layers]
  G --> L2[Axis and overlay layers]
  W --> X[Custom waveform visual]
  G --> Y[Custom spectral visual]
  A --> C
```

### State ownership and synchronization

| Owner                    | State                                                                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Controller               | Source identity, analysis lifecycle, dense/tiled data, shared time range, cursor, selection preview, committed selections and annotations |
| Player                   | Media source, authoritative playback position, duration, transport state, volume, mute, rate and loop                                     |
| Playback connection      | Seek/play synchronization, playback-follow policy and feedback-loop prevention                                                            |
| Plot root                | View ID, plot dimensions, pixel ratio, geometry, view-local display settings and current tool mode                                        |
| Surface or data resource | Waveform envelope lifecycle or spectrogram raster cache, plus render invalidation and owned resources                                     |
| Application              | Resource loading, analysis plan, source pairing, annotation persistence, layout and styling                                               |

All cross-view time coordinates use source-relative seconds. Each plot maps those coordinates to its own dimensions. Frequency and amplitude axes remain local to the plot's data and display settings. Raw numerical data continues to be borrowed from its owner.

The default synchronized workspace uses one controller for the recording and one optional player. A standalone player requires only a player. A standalone waveform requires a source or supplied envelope and a usable time range. A standalone spectrogram can use a precomputed result without an audio player or decoded PCM.

## Proposed component catalog

Names below describe the intended React and Solid exports. The exact component prop signatures will be established in the first implementation phase.

| Building block      | Components or headless APIs                                                                                                                | Responsibility                                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| State and context   | `SpectralProvider`, `PlayerProvider`, `useSpectralSelector` / `createSpectralSelector`, player equivalents                                 | Borrow state owners and expose fine-grained subscriptions                                                                    |
| Plot context        | `WaveformRoot`, `SpectrogramRoot`, `usePlotContext`                                                                                        | Host layout, stable view identity, source-specific and local display context, coordinate scales and layer registration       |
| Data surfaces       | `WaveformSurface`, `SpectrogramSurface`                                                                                                    | Render envelope bars or spectral pixels and own their bounded rendering resources                                            |
| Data access         | Waveform data accessor, spectral model accessor, viewport projection accessor                                                              | Expose pending/ready/error and actual borrowed data, including headless and custom visuals                                   |
| Axes                | `TimeAxis`, `FrequencyAxis`, `AmplitudeAxis`                                                                                               | Draw aligned ticks and labels with customizable formatting and placement                                                     |
| Display controls    | `ChannelSelect`, `ColorMapSelect`, `FrequencyScaleSelect`, `DynamicRangeControl`, `AmplitudeScaleControl`, `ColorLegend`                   | Configure plot-local display settings and communicate the actual intensity scale                                             |
| Tracking            | `Playhead`, `CursorLayer`, `CursorReadout`                                                                                                 | Project playback and pointer locations independently and expose numerical readouts                                           |
| Timeline navigation | `ZoomInButton`, `ZoomOutButton`, `FitViewButton`, `PanButton`, `TimelineOverview`                                                          | Navigate shared time in seconds, show the full timeline and its visible range, select seek targets and expose enabled states |
| Status              | `AnalysisStatus`, `WaveformStatus`, `PlayerStatus`                                                                                         | Present local progress, readiness, cancellation and errors, with live feedback where appropriate                             |
| Selection           | `SelectionLayer`, selection controls, shared tool policy                                                                                   | Preview, commit and clear time or time-frequency regions                                                                     |
| Playback            | `PlayPauseButton`, `StopButton`, `SeekSlider`, `CurrentTime`, `Duration`, `VolumeSlider`, `MuteButton`, `PlaybackRateSelect`, `LoopToggle` | Accessible native control primitives composed around the player                                                              |
| Synchronization     | `PlaybackSync`, follow toggle, follow status                                                                                               | Connect transport and controller with optional tracking and explicit lifecycle                                               |
| Annotations         | `AnnotationLayer`, `AnnotationMarker`, `AnnotationList`, `AnnotationEditor`, annotation actions                                            | Render or navigate records, create from selections, edit and export by stable identifier                                     |
| Convenience views   | Existing `WaveformViewer`, `SpectrogramViewer`, optional example `PlayerControls`                                                          | Compose a complete working interface from the primitives with sensible defaults                                              |

Use plain named exports for tree shaking and consistent interfaces across frameworks. Components accept class/style and appropriate native attributes, with named data attributes for parts and states. Default controls use the relevant native HTML element and accessible labels. Styled layouts live in the playgrounds as recipes.

### Shared timeline and plot-local settings

The controller currently derives `timeRange` from a spectrogram viewport or falls back to the full known source duration. The first foundation task makes time range an independently navigable domain so waveform-only applications can zoom, pan and follow playback. Preserve the existing spectrogram extent semantics, including transform padding at the tail, and expose the source duration separately for media seeking and waveform clipping.

Proposed time actions are `setTimeRange`, `zoomTime`, `panTime` and `fitTime`, with existing viewport methods delegating time changes to the same logic. A result arriving after waveform navigation reconciles the requested interval with the new valid domain. Tiled analysis continues to request the shared time interval under its current cache limits.

The existing controller channel and display parameters remain default settings. A plot root may specify a local channel, frequency viewport or scale, color map, intensity range, or waveform amplitude limit. Two spectrogram plots can therefore render different channels or display scales from one analysis session while sharing their time range. Each custom readout uses the selected plot's channel and scale. Scope independent time windows to separate controllers until a multi-view demand policy is designed and benchmarked.

### Plot context contract

The reusable browser plot handle should provide a cached snapshot and subscriptions for geometry, derived scales, selected channel, time range and source identity. It owns resize observation and schedules visual updates. Layers borrow this context and register independent rendering work. Each layer releases its observers, cache or resources on removal. Interaction bindings belong to the plot root so overlapping overlays cannot register conflicting pointer handlers.

The following is a conceptual interface, using existing visualization types wherever possible. Bindings expose the appropriate discriminated data state and scales to each plot's children.

```ts
type WaveformDataState =
  | { readonly status: 'idle' | 'cancelled' }
  | { readonly status: 'running'; readonly progress: number | undefined }
  | { readonly status: 'ready'; readonly envelope: WaveformEnvelopeResult }
  | { readonly status: 'error'; readonly error: unknown };

interface PlotGeometry {
  readonly viewId: string;
  readonly sourceId: string | undefined;
  readonly width: number;
  readonly height: number;
  readonly devicePixelRatio: number;
  readonly timeRange: NumericRange | undefined;
  readonly channelIndex: number | undefined;
}

type PlotSnapshot = PlotGeometry &
  (
    | {
        readonly kind: 'waveform';
        readonly scales: { readonly time: CoordinateScale; readonly amplitude: CoordinateScale } | undefined;
        readonly waveform: WaveformDataState;
      }
    | {
        readonly kind: 'spectrogram';
        readonly scales: ViewportScales | undefined;
        readonly model: SpectrogramReadModel | undefined;
        readonly analysis: AnalysisState;
      }
  );

interface PlotHandle {
  getSnapshot(): PlotSnapshot;
  subscribe(listener: () => void): () => void;
  dispose(): void;
}
```

The plot context exposes the controller's existing model and projection operations to custom spectral visuals, including `query`, `valueAt`, `displayValueAt`, `displayFrameAt`, and tiled availability. A waveform root exposes its envelope resource independently of the built-in surface so multiple custom children can consume the same completed envelope. Explicit supplied envelopes take precedence over automatic worker extraction. Pending waveform work is cancelled when its source or request identity changes. A shared externally owned envelope can be passed to multiple roots without repeating extraction.

Frequency, time and plot geometry invalidations should follow the existing reference renderer policies. Data surfaces keep their raster or waveform resources resident between cursor, playhead and annotation updates. Fine-grained controller/player selectors keep a static control or custom React tree from rendering on each transport tick when its selected state stays the same.

### Interaction and tracking

Define a plot-level tool policy so click-to-seek, drag-to-select, navigation and inspection have deterministic ownership. Initial modes are inspect, seek, time selection and time-frequency selection, with pan/zoom behavior shared where applicable. A drag threshold distinguishes a seek click from a selection drag. Time-frequency selection uses both physical axes, while a waveform selection uses the time axis.

The playhead, pointer cursor and selection preview are distinct state. The browser player is the playback clock. Cursor movement publishes the pointer's source time and view-specific frequency. Selection commits use normalized half-open intervals. Annotation selections and active annotation identifiers have distinct semantics from the transient drag preview.

`PlaybackSync` borrows the current controller and player. Start from the existing `connectPlayer` behavior and extend follow policy incrementally:

| Policy       | Behavior                                                                                |
| ------------ | --------------------------------------------------------------------------------------- |
| Off          | Keep the current timeline range while projecting the playhead if visible                |
| When outside | Move the range to reveal the playhead after it leaves the viewport, preserving zoom     |
| Center       | Keep the playhead near the viewport center while playing, clamping at the timeline ends |

Manual panning or selection can suspend follow until the user resumes tracking. Transport seeking, pointer inspection and annotation navigation write through the relevant authoritative state owner. A single connection must prevent redundant seek/play commands and cleanly disconnect on provider replacement. Tracking must also work in a waveform-only workspace.

Center following should coalesce viewport updates to animation frames and move the window only after a meaningful displacement in display coordinates. Playback tracking should preserve the measured raster-cache and analysis-cache behavior while preventing high-frequency transport updates from driving unrelated component rerenders.

### Annotation workflow

Retain the existing annotation model and source-linked W3C interchange. Provide shared operations to select, create, update and remove records by stable identifier. Creation from a committed selection uses `annotationRegionFromSelection` and the current source identity; frequency-dependent regions can carry the selected channel identifier. An application can supply its collection and react to changes for persistence.

`AnnotationLayer` projects visible regions into the local plot. A list and editor offer an accessible alternative for inspection, textual body/label editing, navigation and deletion. An active annotation identifier can coordinate highlight between views and list. Region editing handles are a separate step following correct marker and selection semantics. The host application supplies source IRIs and persistence and chooses navigation or playback behavior when an annotation is activated.

### Example composition

The following illustrates the proposed React API, with an equivalent Solid composition. The application creates and owns the controller and player and loads the matching analysis and media sources. Each root can provide a different local channel or display configuration.

```tsx
<SpectralProvider controller={controller}>
  <PlayerProvider player={player}>
    <PlaybackSync follow="whenOutside" />
    <section className="transport">
      <PlayPauseButton />
      <CurrentTime />
      <SeekSlider />
      <Duration />
      <VolumeSlider />
      <FollowToggle />
    </section>
    <section className="timeline-controls">
      <ZoomInButton />
      <ZoomOutButton />
      <FitViewButton />
    </section>
    <WaveformRoot viewId="waveform" channelIndex={0}>
      <WaveformSurface />
      <TimeAxis />
      <Playhead />
      <CursorLayer />
      <SelectionLayer />
      <AnnotationLayer />
    </WaveformRoot>
    <SpectrogramRoot viewId="spectrogram" channelIndex={0}>
      <SpectrogramSurface />
      <FrequencyAxis />
      <TimeAxis />
      <Playhead />
      <CursorLayer />
      <SelectionLayer />
      <AnnotationLayer />
      <CustomSpectrumReadout />
    </SpectrogramRoot>
    <AnnotationList />
    <AnnotationEditor />
  </PlayerProvider>
</SpectralProvider>
```

## Implementation sequence

### 1. Shared timeline contract

- [ ] Implement independent time-range derivation and time-only navigation actions for known PCM, seekable sources and result-only workspaces. Reuse shared range and viewport math.
- [ ] Preserve the time window when compatible analysis results arrive. Validate and clamp the range when a source changes, and keep tiled scheduling tied to the shared time interval.
- [ ] Verify waveform-only zoom/pan/fit, spectral compatibility, unknown duration, padded result boundaries, and source replacement using controller and browser tests.

### 2. Granular bindings and reusable plot roots

- [ ] Add cached selector subscriptions for controller and player in React and Solid. Preserve the existing full-snapshot hooks.
- [ ] Extract the shared browser plot lifecycle (host geometry, view ID, scales, render invalidation, attach/detach) from `packages/viewer` into reusable modules within that package.
- [ ] Add local display/channel overrides, view-scoped context, and typed React/Solid plot roots. Verify views with different widths and channels, callback updates without remount, and Strict Mode/owner cleanup.

### 3. Surfaces and independent layers

- [ ] Extract spectrogram and waveform surfaces. Introduce the waveform data resource and keep current worker extraction, cancellation, supplied-envelope and raster-cache behavior.
- [ ] Separate axis, playhead, cursor, selection and annotation mounts using the existing shared projection and SVG renderer functions.
- [ ] Add reusable display and status primitives that use the local plot context, with explicit controller defaults for out-of-plot controls.
- [ ] Rebuild the existing combined viewers from the same primitives. Verify pixel/coordinate parity, layer composition and no content redraw from overlay-only state changes. Expose data context for a custom waveform and spectrogram.

### 4. Player and tracking components

- [ ] Add the native transport control primitives around the existing player API, with keyboard interaction, labels, value text, disabled states and error/status feedback. Use the same components in player-only and synchronized playground layouts.
- [ ] Add a lifecycle-safe playback connection binding and follow controls. Extend follow modes using the shared time navigation contract, manual interaction suspension and explicit resume.
- [ ] Verify playback-only use, two or more synchronized plots, seek/play/pause/stop, tracking near timeline boundaries and teardown without orphaned subscriptions or feedback loops.

### 5. Timeline tools and annotations

- [ ] Introduce the explicit tool policy and reusable timeline navigation controls. Verify click/drag ownership, pointer capture cancellation, keyboard navigation and time-frequency selection in the appropriate plot.
- [ ] Add an optional full-duration timeline overview with the current viewport window. Verify resetting, dragging and seeking without recomputing the full spectrogram on every interaction.
- [ ] Implement annotation list, layer and selection-backed creation primitives with source, channel and region semantics. Define controlled collection changes and active annotation focus.
- [ ] Implement metadata editing, activation/navigation and deletion. Add optional region editing handles once the basic components pass coordinate and keyboard-interaction checks. Verify W3C export/import round trips across the component workflow.

### 6. Integration recipes and compatibility checks

- [ ] Demonstrate the same primitive composition in both playgrounds, including standalone waveform, standalone player, linked waveform/spectrogram, two channel views, annotations and data-only custom visuals.
- [ ] Document public component inputs, controlled state, lifecycle, style hooks, layer geometry and ownership. Retain the convenience viewer APIs.
- [ ] Run the complete numerical, unit, browser, typecheck and build suites. Compare the same benchmark scenarios for frame gaps, content redraw latency, cache occupancy and repeated analysis requests. Check keyboard navigation and accessible names for the control and annotation workflows.

This sequencing allows player control primitives to proceed in parallel with plot-surface work once their subscription contracts are stable. Shared controller time-range semantics and plot context should be settled first.

## Follow-up capabilities

Build additional synchronization between distinct recording sessions when a concrete multi-track workflow is ready. A future sync group can link selected timeline domains with explicit time offsets and independent analysis budgets. A single shared controller already covers multiple views of one recording. Simultaneous playback of independent audio tracks, sample-accurate mixing and alignment analysis warrant their own transport and synchronization plan.

Additional framework adapters and accelerated renderers can reuse the browser plot and layer contracts once the component API is stable. Performance comparisons should use the existing reproducible browser benchmark harness.
