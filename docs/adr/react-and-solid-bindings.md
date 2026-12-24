# React and Solid bindings

## Context

The headless controller provides a cached snapshot, stable subscription functions, shared
viewport and interaction state, dense results, and bounded tiled results. Framework
integrations need to expose these capabilities through native reactivity and render the
same data with the reference Canvas2D and SVG renderers.

## Decision

For the usual file-backed setup, both framework packages depend on `@spectrals/browser`
and re-export its session factory and session types. The shared session owns its
controller and player and is disposed by the application. This gives framework users one
direct Spectral dependency while retaining the lower-level APIs for custom ownership and
setup.

Use `@spectrals/react` and `@spectrals/solid` packages. Their bindings borrow an
application-supplied controller. Each adapter exposes a context provider, a controller
accessor, and a reactive snapshot API available independently of visual components.

React uses `useSyncExternalStore` in `useSpectralSnapshot(controller?)`. React's
`SpectralProvider` supplies a controller to descendants, or a component can pass one
explicitly. Solid uses a signal and an owner-bound subscription in
`createSpectralSnapshot(() => controller)`, with `SpectralProvider` supplying a reactive
controller accessor. The APIs expose the actual controller snapshot, including source,
result, tiled model, viewport, display, cursor, selection, annotation, and playback state.
Custom visuals can use result buffers directly or call the model's `valueAt` and `query`
methods.

Both packages provide `SpectrogramViewer` and `WaveformViewer` built on the private
`@spectrals/viewer` browser layer. This layer mounts the same Canvas and SVG renderers,
projects annotations and selections, synchronizes cursors, and handles resize and
animation-frame redraw scheduling. Canvas data changes invalidate the raster and
interaction changes update overlays. The waveform viewer requests envelopes asynchronously
for in-memory PCM and known-length seekable sources. Integrations can supply an envelope
or custom loader. See the [worker reduction decision](worker-reductions.md) for request
scope, cancellation, and source constraints.

Unmounting a viewer or changing its controller removes the view's subscriptions, pointer
bindings, resize observation, scheduled draws, and owned DOM. Framework providers and
hooks leave the borrowed controller under application ownership. The owner disposes it
when the application is finished. This also permits React Strict Mode effect remounts and
multiple independent or synchronized views.

## Playground projects

`apps/react-playground` and `apps/solid-playground` are separate Vite projects. Both use a
shared deterministic PCM fixture and stylesheet, accept local audio, analyze it through
the worker adapter, and demonstrate viewport navigation, palettes, shared pointer
readouts, and a custom spectral profile. The custom profile has direct reactive access and
an inspect-time control that works when both built-in views are unmounted.

Each playground workspace creates an application-owned source session that borrows its
controller and player. The session coordinates decoding, replacement, cancellation of
stale requests and cleanup. The sample uses a stable source identifier, and each local
recording receives an app-owned source IRI for annotation targeting. The source session
does not dispose borrowed owners. Analysis executors are created per run to allow
independent workspaces to perform analysis concurrently.

Player control policies and default formatters are shared through `@spectrals/player`. The
framework bindings keep their native event handling and reactivity. The playground
readouts subscribe independently of layout and player controls.

The React and Solid playgrounds and adapters target
[React 19 and Solid 2](framework-version-baseline.md). See the
[Solid 2 migration](solid-2-bindings.md) for the Solid-specific changes.

WebGL2 remains an optional later renderer. Canvas2D is used by both framework playgrounds.
An accelerated implementation will follow benchmark evidence and retain the shared data
and visualization semantics.

## References

- [React useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore)
- [Solid lifecycle cleanup](https://docs.solidjs.com/reference/lifecycle/on-cleanup)
- [Vite library mode](https://vite.dev/guide/build.html#library-mode)
- [Vite Solid plugin](https://docs.solidjs.com/reference/vite-plugin-solid/)
