# @spectrals/solid

Install with `pnpm add @spectrals/solid`.

Solid components for playback, waveforms, spectrograms, and annotation editing. Use the
complete viewers or compose a plot from individual parts.

For the usual file-backed setup, import `createBrowserSession` from `@spectrals/solid`. It
creates and connects the controller and player; you can also provide your own.

For a file-backed app, follow the
[Solid setup](https://github.com/sultaniman/spectral/blob/main/docs/solid-integration.md).

## Compose a waveform player

Pass a session from `createBrowserSession()` to `Player.Root` and arrange the parts in
your own layout. Open a file or URL with `session.setSource()`.

```tsx
import { Player, type BrowserSession } from '@spectrals/solid';
import '@spectrals/solid/styles.css';

function WaveformPlayer(props: { session: BrowserSession }) {
  return (
    <Player.Root session={props.session}>
      <section aria-label="Audio player">
        <Player.PlayPauseButton />
        <Player.Waveform aria-label="Waveform" style={{ height: '120px' }} />
        <Player.SeekSlider />
        <Player.MuteButton />
        <Player.VolumeSlider />
      </section>
    </Player.Root>
  );
}
```

`Player.Root` provides context without adding a DOM element. `Player.Waveform` requests
waveform data while mounted and seeks when the listener clicks the waveform or drags the
playhead. Keep `Player.SeekSlider` for keyboard seeking. The application owns the session
and calls `session.dispose()` when finished.

For a transport-only player, pass `player` to `Player.Root`. For a custom source setup,
also pass the controller you paired with the transport using `connectPlayer`.

## Compose a plot

`SpectrogramViewer` and `WaveformViewer` mount the default layers. Use `SpectrogramRoot`
and `WaveformRoot` to mount each surface, axis, or overlay separately. Share a controller
across synchronized plots. Read the enclosing root's state with `usePlotContext`,
`createPlotSnapshot`, and `createPlotSelector`.

Place `<PlotNavigation frequency />` anywhere in the provider to control the shared
viewport. You can also pass `controller` and place it outside the provider. Use the
component's `class` or `style` for placement. See the
[plot gestures](https://github.com/sultaniman/spectral/blob/main/packages/viewer/README.md#plot-navigation).

## Annotation controls

`AnnotationPanel` and `AnnotationEditor` accept controlled props and work standalone.
Supply the collection, active ID, and action callbacks to the panel. Bind the editor's
`draft`, `onChange`, `onSave`, and `onCancel` props. `createAnnotationDraft` and
`annotationFromDraft` convert between inputs and committed annotations. Draft coordinates
remain text so editors preserve fractional input.

Optional `onPlay`, `onStop`, and `onJump` callbacks provide interval playback and marker
seeking from the annotation panel. The host supplies `playingAnnotationId` and
`playbackDisabled`. See
[annotation playback](https://github.com/sultaniman/spectral/blob/main/packages/player/README.md#annotation-playback)
for the reusable player integration.

`AnnotationLayer` displays the controller's committed annotations, draft preview, and
active focus in linked plots. Pass `annotationInteraction` to a plot root to receive
selection and resize gestures. See
[annotation component usage](https://github.com/sultaniman/spectral/blob/main/packages/annotations/README.md#wire-an-annotation-editor).

## State and ownership

`createSpectralSnapshot` and `createPlayerSnapshot` return reactive accessors with
owner-bound subscriptions. Their selectors retain equal selections. Pass controller or
player accessors to rebind subscriptions on replacement. `createSpectralAnalysis` provides
analysis state and run, retry, and cancel actions. `createWaveform` subscribes to a
waveform resource, and `createPlayerState` exposes a player accessor and snapshot. The
application owns the borrowed objects and starts and disposes them explicitly.

Unmounting a root, viewer, or part releases the resources it created. Changing a plot
root's identity disposes its old plot and waveform resource.

Player controls include play/pause, stop, seek, time, duration, volume, mute, rate, loop,
and status. Use `Button`, `Select`, `Checkbox`, and `RangeSlider` independently of a
player.

## Styling and verification

Import `@spectrals/solid/styles.css` for the shared styles. See the
[styling recipe](https://github.com/sultaniman/spectral/blob/main/packages/viewer/README.md#style-a-viewer-or-control)
for theme and part overrides.

See the
[framework bindings](https://github.com/sultaniman/spectral/blob/main/docs/adr/react-and-solid-bindings.md),
[composable plots](https://github.com/sultaniman/spectral/blob/main/docs/adr/resource-queries-and-composable-plots.md),
[styling](https://github.com/sultaniman/spectral/blob/main/docs/adr/component-styling-and-ark-ui.md),
and
[player](https://github.com/sultaniman/spectral/blob/main/docs/adr/composable-audio-player.md)
decisions. Run `pnpm --filter @spectrals/solid typecheck`. Browser composition and
subscription coverage lives in `tests/browser/composable-plot-bindings.spec.ts` and
`tests/browser/plot-bindings.spec.ts`.
