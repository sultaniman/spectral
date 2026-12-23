# Composable audio visualization components

**Status** Implementation in progress.

Related decisions: [headless controller](../adr/headless-controller.md),
[React and Solid bindings](../adr/react-and-solid-bindings.md),
[shared timeline and selectors](../adr/shared-timeline-and-selectors.md),
[plot handle and local display](../adr/plot-handle-and-local-display.md),
[component styling and Ark UI](../adr/component-styling-and-ark-ui.md),
[composable audio player](../adr/composable-audio-player.md),
[worker reductions](../adr/worker-reductions.md),
[Canvas2D raster cache](../adr/canvas2d-raster-cache.md), and
[Web Annotation interoperability](../adr/web-annotation-interoperability.md).

## Goal

Provide a set of independently usable components for audio playback, waveforms,
spectrograms, shared timeline navigation, cursor and playhead tracking, selections, and
annotation workflows. Applications should compose their own layout, controls, visual
styling, and custom data views through the same shared analysis and interaction contracts.

Both React and Solid receive equivalent capabilities. The existing all-in-one
`WaveformViewer` and `SpectrogramViewer` become convenient compositions of the smaller
building blocks. The headless packages remain usable independently of any mounted visual
component.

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

Use the existing package boundaries. The browser viewer package owns reusable plot and DOM
lifecycles, while `render-canvas` and `render-svg` own their rendering operations.
`visualization` owns coordinate transforms and renderer-independent projections. React and
Solid bind those building blocks to native component lifecycles. The controller and player
continue to be the authoritative state owners.

Use Ark UI for complex interactive controls in the framework bindings. Import individual
primitives from `@ark-ui/react` and `@ark-ui/solid` using their component entry points.
Keep the controller, player, viewer, visualization and renderer packages independent of
Ark UI and framework runtimes. Applications can use the underlying headless APIs with
their own control components.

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

All cross-view time coordinates use source-relative seconds. Each plot maps those
coordinates to its own dimensions. Frequency and amplitude axes remain local to the plot's
data and display settings. Raw numerical data continues to be borrowed from its owner.

The default synchronized workspace uses one controller for the recording and one optional
player. A standalone player requires only a player. A standalone waveform requires a
source or supplied envelope and a usable time range. A standalone spectrogram can use a
precomputed result without an audio player or decoded PCM.

## Proposed component catalog

Names below describe the intended React and Solid exports. The exact component prop
signatures will be established in the first implementation phase.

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
| Playback            | `PlayPauseButton`, `StopButton`, `SeekSlider`, `CurrentTime`, `Duration`, `VolumeSlider`, `MuteButton`, `PlaybackRateSelect`, `LoopToggle` | Accessible control primitives composed around the player                                                                     |
| Synchronization     | `PlaybackSync`, follow toggle, follow status                                                                                               | Connect transport and controller with optional tracking and explicit lifecycle                                               |
| Annotations         | `AnnotationLayer`, `AnnotationPanel`, `AnnotationEditor`, annotation actions                                                               | Render or navigate records, create from selections, edit and export by stable identifier                                     |
| Convenience views   | Existing `WaveformViewer`, `SpectrogramViewer`, optional example `PlayerControls`                                                          | Compose a complete working interface from the primitives with sensible defaults                                              |

Use plain named exports for tree shaking and consistent interfaces across frameworks.
Provide equivalent component capabilities, style hooks and accessible behavior in React
and Solid.

## Styling and customization

### Control implementation

Use native HTML elements for straightforward buttons, text readouts, checkboxes and form
inputs. Use Ark UI for controls that benefit from its keyboard, focus, selection and
pointer interaction behavior.

| Spectral component or use case                                     | Implementation approach                                                |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Play/pause, stop, mute, zoom, fit, clear and annotation actions    | Native buttons with accessible names and applicable pressed states     |
| `SeekSlider`, `VolumeSlider`, `AmplitudeScaleControl`              | Ark UI Slider with separately stylable track, range and thumb          |
| `DynamicRangeControl` and frequency-range controls                 | Ark UI multi-thumb Slider with labeled bounds and numeric inputs       |
| Channel, palette, frequency scale, playback rate and follow policy | Native select or Ark UI Select for customizable dropdowns              |
| Interaction mode and display options                               | Native radio group or Ark UI Radio Group / Toggle Group as appropriate |
| Annotation menus, popovers and editor fields                       | Ark UI Menu, Popover and Field where the presentation requires them    |
| Waveform, spectrogram, axes, timeline overview and overlays        | Spectral plot primitives and shared visualization/rendering packages   |

Bind Ark UI's controlled values to the player or plot/controller actions. Ark UI owns
transient widget interaction state, including focus, open menus and dragging. The shared
player/controller continues to own playback, display and selection values. Define slider
bounds and units from the relevant snapshot, preserve validation and clamping, and support
pointer and keyboard changes. Separate transient slider previews from committed actions
where updates would trigger expensive analysis, keeping readouts and display values
consistent throughout the interaction.

### Public styling contract

- Components accept framework-native `className` (React) or `class` (Solid), `style`, refs
  and applicable HTML/SVG attributes. Forward them to the documented root element.
  Preserve internal functional styles, event handlers, accessibility attributes and
  references when composing user-provided elements.
- Identify independently stylable DOM elements with both `data-spectral-component` and
  `data-spectral-part`. For example, the `seek-slider` component exposes `root`, `track`,
  `range` and `thumb`. A plot exposes `surface`, `axis`, `playhead`, `cursor`, `selection`
  and annotation parts as appropriate. Document the anatomy of each multipart component.
- Use `data-spectral-state` for mutually exclusive Spectral states such as `idle`,
  `running`, `ready` and `error`. Expose independently applicable states through
  appropriate native attributes or namespaced presence attributes, such as `aria-pressed`
  and `data-spectral-dragging`. Preserve Ark UI's own `data-scope`, `data-part` and state
  attributes on its underlying elements. The documented Spectral attributes form the
  shared styling contract across framework adapters.
- Use scoped, inheritable `--spectral-*` CSS custom properties in the example styles for
  colors, spacing, typography, borders and control sizes. Allow application and
  per-instance overrides, including a configurable portal container for dropdowns and
  popovers so they can inherit the intended theme. Keep the primitives
  presentation-neutral, with the functional layout and positioning required for their
  operation. Preserve the existing visual defaults and CSS classes on convenience viewers.
- Expose multipart controls as independently composable parts where needed, with a default
  composition for simple use. Accept custom children for labels, icons and content, and
  use Ark UI's framework-specific `asChild` composition for appropriate custom elements
  while preserving keyboard and focus behavior. Use the existing headless hooks and
  actions for completely custom controls or layouts.

Ship a shared opt-in monochrome baseline stylesheet from `@spectral/viewer/styles.css`,
also available from the React and Solid adapters' `styles.css` exports. Use
low-specificity CSS layers and inheritable `--spectral-*` tokens with light and dark
scopes. The playgrounds use the default stylesheet and offer monochrome light and dark
themes. Applications can use CSS Modules, utility classes or another styling approach with
the same components. The examples should cover compact and expanded transport, standalone
plots, synchronized overlays and channel views, display settings, annotation tools, and
empty/loading/error states. Demonstrate independent per-instance overrides of the same
components.

### Playground CSS consolidation

Use the existing Vite CSS Modules support for component and route layout styles. Keep the
public component stylesheet and theme definitions as plain CSS with stable data-part
selectors and inheritable tokens. Splitting the playground stylesheet should preserve the
cascade and avoid duplicating the shared control recipe.
[Vite CSS Modules](https://vite.dev/guide/features.html#css-modules).

- Colocate `*.module.css` files with framework-specific playground components and routes.
  Keep layouts used by both frameworks in shared component modules. Keep shared tokens,
  theme scopes, reset rules and reusable control recipes in explicit shared stylesheets.
  Limit global selectors inside modules to documented Spectral parts and intentional
  integration boundaries.
- Use cascade layers to establish stylesheet precedence and native CSS nesting for closely
  related states and parts. Keep nesting shallow and preserve low-specificity consumer
  overrides.
- Prefer Grid, Flexbox, logical properties, intrinsic sizing, `clamp()`, `minmax()` and
  container size queries for responsive component layouts. Use subgrid where shared tracks
  improve alignment. Preserve the plot geometry and coordinate mapping contracts when
  adopting container-based layouts.
- Use `:where()`, `:is()` and `:has()` where they simplify selectors, and `color-mix()`
  for theme-derived UI colors. Keep interactive state authoritative in the existing
  controls and controller. Preserve focus visibility, reduced-motion and forced-colors
  behavior.
- Target [Baseline Widely available](https://web.dev/baseline) for essential styling. Use
  newly available features as progressive enhancements where appropriate and retain usable
  fallbacks. Verify the supported browser target before relying on newer features or
  adding CSS transforms.

### Plot and renderer customization

SVG and HTML layers support normal CSS styling, including waveform and axis colors, font
sizes, tick strokes, playhead and cursor appearance, selection fills and borders, and
annotation highlights. Use `currentColor` and documented part attributes where applicable.
Use typed options for geometry, including waveform bar spacing and radius, axis margins
and tick formatting, and overlay handle dimensions. Apply layout changes through the
shared plot geometry so axes, data, hit testing and overlays remain aligned.

Canvas pixel appearance uses typed renderer and display options. Use the existing
color-map and intensity-mapping contracts for built-in or custom spectral palettes,
explicit intensity ranges and references, and the actual `ColorLegend` values. Canvas
background and other pixel-level appearance options should resolve to concrete render
inputs. If an application derives those inputs from CSS variables, resolve them at the
browser integration boundary and update the view when the effective values change. Keep
renderer settings independent of the UI theme and preserve numerical units, source buffers
and display/readout semantics.

Scope visual invalidation to the changed layer. CSS-only control and overlay
customizations should preserve analysis and data-surface caches. Changes to
raster-dependent color maps, intensity ranges or geometry invalidate only the relevant
render resources. Verify independent themes, plot sizes and settings within one
synchronized workspace.

### Styling example

The following illustrates the proposed component and styling contract. The same CSS
applies to an equivalent Solid composition using `class`.

```tsx
<section className="compact-transport">
  <PlayPauseButton className="transport-button" />
  <SeekSlider />
  <CurrentTime />
</section>
```

```css
.compact-transport {
  --spectral-accent: #136c5b;
  --spectral-control-radius: 6px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.transport-button {
  color: white;
  background: var(--spectral-accent);
  border-radius: var(--spectral-control-radius);
}

.compact-transport [data-spectral-component='seek-slider'][data-spectral-part='thumb'] {
  background: var(--spectral-accent);
  border-radius: 50%;
}
```

## Component behavior and composition

### Shared timeline and plot-local settings

The controller currently derives `timeRange` from a spectrogram viewport or falls back to
the full known source duration. The first foundation task makes time range an
independently navigable domain so waveform-only applications can zoom, pan and follow
playback. Preserve the existing spectrogram extent semantics, including transform padding
at the tail, and expose the source duration separately for media seeking and waveform
clipping.

Proposed time actions are `setTimeRange`, `zoomTime`, `panTime` and `fitTime`, with
existing viewport methods delegating time changes to the same logic. A result arriving
after waveform navigation reconciles the requested interval with the new valid domain.
Tiled analysis continues to request the shared time interval under its current cache
limits.

The existing controller channel and display parameters remain default settings. A plot
root may specify a local channel, frequency viewport or scale, color map, intensity range,
or waveform amplitude limit. Two spectrogram plots can therefore render different channels
or display scales from one analysis session while sharing their time range. Each custom
readout uses the selected plot's channel and scale. Scope independent time windows to
separate controllers until a multi-view demand policy is designed and benchmarked.

### Plot context contract

The reusable browser plot handle should provide a cached snapshot and subscriptions for
geometry, derived scales, selected channel, time range and source identity. It owns resize
observation and schedules visual updates. Layers borrow this context and register
independent rendering work. Each layer releases its observers, cache or resources on
removal. Interaction bindings belong to the plot root so overlapping overlays cannot
register conflicting pointer handlers.

The following is a conceptual interface, using existing visualization types wherever
possible. Bindings expose the appropriate discriminated data state and scales to each
plot's children.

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
        readonly scales:
          | { readonly time: CoordinateScale; readonly amplitude: CoordinateScale }
          | undefined;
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

The plot context exposes the controller's existing model and projection operations to
custom spectral visuals, including `query`, `valueAt`, `displayValueAt`, `displayFrameAt`,
and tiled availability. A waveform root exposes its envelope resource independently of the
built-in surface so multiple custom children can consume the same completed envelope.
Explicit supplied envelopes take precedence over automatic worker extraction. Pending
waveform work is cancelled when its source or request identity changes. A shared
externally owned envelope can be passed to multiple roots without repeating extraction.

Frequency, time and plot geometry invalidations should follow the existing reference
renderer policies. Data surfaces keep their raster or waveform resources resident between
cursor, playhead and annotation updates. Fine-grained controller/player selectors keep a
static control or custom React tree from rendering on each transport tick when its
selected state stays the same.

### Interaction and tracking

Define a plot-level tool policy so click-to-seek, drag-to-select, navigation and
inspection have deterministic ownership. Initial modes are inspect, seek, time selection
and time-frequency selection, with pan/zoom behavior shared where applicable. A drag
threshold distinguishes a seek click from a selection drag. Time-frequency selection uses
both physical axes, while a waveform selection uses the time axis.

The playhead, pointer cursor and selection preview are distinct state. The browser player
is the playback clock. Cursor movement publishes the pointer's source time and
view-specific frequency. Selection commits use normalized half-open intervals. Annotation
selections and active annotation identifiers have distinct semantics from the transient
drag preview.

The controller's `fitSelection()` action fits the committed region within the available
timeline and frequency bounds. Time-only selections preserve the current frequency
viewport. Viewers can opt into pointer-anchored wheel zoom with `wheelZoom`, and the
playback connection keeps a fitted selection in view when playback stops at its endpoint.

Viewers can opt into `dragMode` for selection and pan tools. Primary-button dragging
follows the selected tool and middle-button dragging pans temporarily. Pointer capture
keeps a pan gesture active outside the plot, viewport updates are coalesced, and panning
preserves committed selections. The Solid playground shares its navigation toolbar across
plot workspaces.

`PlaybackSync` borrows the current controller and player. Start from the existing
`connectPlayer` behavior and extend follow policy incrementally:

| Policy       | Behavior                                                                                |
| ------------ | --------------------------------------------------------------------------------------- |
| Off          | Keep the current timeline range while projecting the playhead if visible                |
| When outside | Move the range to reveal the playhead after it leaves the viewport, preserving zoom     |
| Center       | Keep the playhead near the viewport center while playing, clamping at the timeline ends |

Manual panning or selection can suspend follow until the user resumes tracking. Transport
seeking, pointer inspection and annotation navigation write through the relevant
authoritative state owner. A single connection must prevent redundant seek/play commands
and cleanly disconnect on provider replacement. Tracking must also work in a waveform-only
workspace.

Center following should coalesce viewport updates to animation frames and move the window
only after a meaningful displacement in display coordinates. Playback tracking should
preserve the measured raster-cache and analysis-cache behavior while preventing
high-frequency transport updates from driving unrelated component rerenders.

### Annotation workflow

Retain the existing annotation model and source-linked W3C interchange. Provide shared
operations to select, create, update and remove records by stable identifier. Creation
from a committed selection uses `annotationRegionFromSelection` and the current source
identity; frequency-dependent regions can carry the selected channel identifier. An
application can supply its collection and react to changes for persistence.

`AnnotationLayer` projects visible regions into the local plot. The standalone
`AnnotationPanel` and `AnnotationEditor` offer accessible controls for inspection, textual
body/label editing, navigation and deletion. An active annotation identifier can
coordinate highlight between views and list. Region editing handles are a separate step
following correct marker and selection semantics. The host application supplies source
IRIs and persistence and chooses navigation or playback behavior when an annotation is
activated.

### Example composition

The following illustrates the proposed React API, with an equivalent Solid composition.
The application creates and owns the controller and player and loads the matching analysis
and media sources. Each root can provide a different local channel or display
configuration.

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
    <AnnotationPanel {...annotationPanelProps} />
    <AnnotationEditor {...annotationEditorProps} />
  </PlayerProvider>
</SpectralProvider>
```

## Implementation sequence

### 1. Shared timeline contract

- [x] Implement independent time-range derivation and time-only navigation actions for
      known PCM, seekable sources and result-only workspaces. Reuse shared range and
      viewport math.
- [x] Preserve the time window when compatible analysis results arrive. Validate and clamp
      the range when a source changes, and keep tiled scheduling tied to the shared time
      interval.
- [x] Verify waveform-only zoom/pan/fit, spectral compatibility, unknown duration, padded
      result boundaries, and source replacement using controller and visualization tests.
- [x] Add browser coverage for the independent waveform-only navigation recipe.

### 2. Granular bindings and reusable plot roots

- [x] Add cached selector subscriptions for controller and player in React and Solid.
      Preserve the existing full-snapshot hooks.
- [x] Expose paired analysis, waveform and player resource queries with borrowed data,
      loading, refinement, error and cancellation state, and explicit resource actions.
      See the [resource query decision](../adr/resource-queries-and-composable-plots.md).
- [x] Extract the shared browser plot lifecycle (host geometry, view ID, scales, render
      invalidation, attach/detach) into a reusable `PlotHandle` in `packages/viewer`, used
      by the existing viewers.
- [x] Add local channel, waveform amplitude, color map and intensity overrides to mounted
      viewers and both framework bindings. Verify independent display settings, callback
      updates without remount, and Strict Mode/owner cleanup.
- [ ] Add view-local frequency viewport overrides.
- [x] Add view-scoped context and independently mountable typed React/Solid plot roots.
- [x] Select compatible Ark UI releases for the existing React 18/19 and Solid 1.x
      targets. Add the framework-specific dependency only within each binding package,
      using per-component imports. Validate the browser library builds and peer dependency
      compatibility. Both adapters pin Ark UI 5.40.3.
- [x] Establish shared component anatomy, namespaced styling attributes, native prop
      forwarding and opt-in CSS tokens for the first player controls and existing viewer
      parts.
- [x] Publish the optional monochrome baseline stylesheet through the browser viewer and
      both adapters. Demonstrate light and dark scopes, application theme customization,
      and per-instance overrides.
- [ ] Extend the styling contract to independent plot surfaces, axes, overlays, range
      controls, annotations and typed renderer options.

### 3. Surfaces and independent layers

- [x] Extract spectrogram and waveform surfaces. Introduce the waveform data resource and
      keep current worker extraction, cancellation, supplied-envelope and raster-cache
      behavior.
- [x] Separate axis, playhead, cursor, selection and annotation mounts using the existing
      shared projection and SVG renderer functions.
- [ ] Add reusable display and status primitives that use the local plot context, with
      explicit controller defaults for out-of-plot controls. Implement Ark UI-backed
      sliders, including multi-thumb range controls, and customizable selects where
      needed. Verify units, bounds, live value text and accessible names.
- [ ] Add per-view SVG and HTML styling hooks and typed raster presentation options.
      Verify custom palette/legend parity, independently styled synchronized plots and
      layer-specific invalidation.
- [x] Rebuild the existing combined viewers from the same primitives. Verify
      pixel/coordinate parity, layer composition and no content redraw from overlay-only
      state changes. Expose data context for a custom waveform and spectrogram.

### 4. Player and tracking components

- [x] Add native playback buttons, readouts, rate select, loop toggle, player status and
      the Ark UI-backed seek and volume sliders around the existing player API. Both
      playgrounds compose these independently usable primitives with shared styles,
      accessible labels, keyboard interaction, value text and disabled states.
- [ ] Demonstrate the player primitives in a standalone player-only playground recipe in
      both frameworks. Solid's `/player` page composes the player and waveform without
      STFT analysis, supports playback of a selected time interval, and can hide the
      waveform for a player-only view.
- [ ] Add a lifecycle-safe playback connection binding and follow controls. Extend follow
      modes using the shared time navigation contract, manual interaction suspension and
      explicit resume.
- [ ] Verify playback-only use, two or more synchronized plots, seek/play/pause/stop,
      tracking near timeline boundaries and teardown without orphaned subscriptions or
      feedback loops.

### 5. Timeline tools and annotations

- [ ] Introduce the explicit tool policy and reusable timeline navigation controls. Verify
      click/drag ownership, pointer capture cancellation, keyboard navigation and
      time-frequency selection in the appropriate plot.
- [ ] Add an optional full-duration timeline overview with the current viewport window.
      Verify resetting, dragging and seeking without recomputing the full spectrogram on
      every interaction.
- [x] Implement the standalone annotation panel, layer and selection-backed creation
      primitives with source, channel and region semantics. Define controlled collection
      changes and active annotation focus.
- [x] Implement metadata editing, activation/navigation and deletion, using the Ark UI
      popover and shared controlled editor. Verify W3C export/import round trips across
      the component workflow.
- [x] Add direct annotation hit-testing and optional region editing handles, building on
      the completed [interactive annotation editor](interactive-annotation-editor.md).

### 6. Integration recipes and compatibility checks

- [x] Adopt the first player control styling recipe in both playgrounds. Verify playback,
      seek and volume keyboard actions, native controls, CSS variable overrides and
      synchronized analysis in Chromium.
- [ ] Demonstrate the same primitive composition in both playgrounds, including standalone
      waveform, standalone player, linked waveform/spectrogram, two channel views,
      annotations and data-only custom visuals.
- [ ] Build a component gallery in both playgrounds using shared opt-in CSS recipes.
      Demonstrate compact and expanded controls, alternate themes, per-instance custom
      styling, custom content and independent component use, including empty/loading/error
      states.
- [x] Consolidate the playground CSS into component-scoped modules and shared theme and
      primitive stylesheets using modern Baseline CSS features. Verify responsive layouts,
      theme overrides, computed plot insets, keyboard focus and the visual parity of
      existing playground recipes.
- [ ] Document public component inputs, controlled state, lifecycle, part names, state
      attributes, customization hooks, supported CSS tokens and typed renderer settings.
      Retain the convenience viewer APIs and their existing styling hooks.
- [ ] Verify keyboard, pointer and touch interactions, focus and accessible names under
      customized styles. Check multi-thumb slider labels and constraints, portal styling
      and focus restoration, custom child composition, equivalent React/Solid part/state
      attributes and style changes without remount or analysis recomputation.
- [ ] Run the complete numerical, unit, browser, typecheck and build suites. Compare the
      same benchmark scenarios for frame gaps, content redraw latency, cache occupancy and
      repeated analysis requests. Check keyboard navigation and accessible names for the
      control and annotation workflows.

The initial timeline, selectors, plot handle and player-control implementation passes the
workspace build and type checks, all 903 unit and numerical tests, and all 27 Chromium
tests. Independent plot roots, separately mounted data surfaces and overlays, configurable
frequency viewports, display and annotation controls, follow policies and the full
component gallery remain in scope for the following implementation stages.

This sequencing allows player control primitives to proceed in parallel with plot-surface
work once their subscription contracts are stable. Shared controller time-range semantics
and plot context should be settled first.

## Follow-up capabilities

Build additional synchronization between distinct recording sessions when a concrete
multi-track workflow is ready. A future sync group can link selected timeline domains with
explicit time offsets and independent analysis budgets. A single shared controller already
covers multiple views of one recording. Simultaneous playback of independent audio tracks,
sample-accurate mixing and alignment analysis warrant their own transport and
synchronization plan.

Additional framework adapters and accelerated renderers can reuse the browser plot and
layer contracts once the component API is stable. Performance comparisons should use the
existing reproducible browser benchmark harness.
