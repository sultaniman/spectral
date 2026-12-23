# @spectral/react

React bindings for Spectral's browser controller, player, and viewer. The adapter offers
native external-store subscriptions, ready-made viewers, and independently composable plot
parts and controls. It supports React 18 and 19 and is a private workspace package.

## Composing a view

Supply application-owned controller and player instances through providers or directly to
individual components. For example, given an existing controller and player:

```tsx
import type { SpectralController } from '@spectral/controller';
import type { SpectralPlayer } from '@spectral/player';
import {
  PlayerProvider,
  PlayPauseButton,
  SeekSlider,
  SpectralProvider,
  WaveformRoot,
  WaveformSurface,
  TimeAxis,
  Playhead,
} from '@spectral/react';
import '@spectral/react/styles.css';

function Workspace({
  controller,
  player,
}: {
  controller: SpectralController;
  player: SpectralPlayer;
}) {
  return (
    <div data-spectral-theme="light">
      <SpectralProvider controller={controller}>
        <PlayerProvider player={player}>
          <PlayPauseButton />
          <SeekSlider />
          <WaveformRoot style={{ height: 160 }}>
            <WaveformSurface />
            <TimeAxis />
            <Playhead />
          </WaveformRoot>
        </PlayerProvider>
      </SpectralProvider>
    </div>
  );
}
```

A player must be connected to the controller by the application for synchronized playback;
the providers alone do not link them.

`SpectrogramViewer` and `WaveformViewer` mount the default layers. For custom layouts,
`SpectrogramRoot` and `WaveformRoot` own a plot and let children mount surfaces, axes,
playhead, cursor, selection, annotation, and loading parts individually. Share a
controller between roots to synchronize their state; use separate controllers for
independent workspaces. `usePlotContext`, `usePlotSnapshot`, and `usePlotSelector` provide
access to the enclosing root and plot state.

## Annotation controls

`AnnotationPanel` and `AnnotationEditor` accept controlled props and can be mounted
without a controller, player, or plot provider. Supply the collection and active ID to the
panel, use `onSelect`, `onAdd`, `onEdit`, and optional import/export callbacks to handle
actions, and bind the editor's `draft`, `onChange`, `onSave` and `onCancel` props. Use
`createAnnotationDraft` and `annotationFromDraft` from `@spectral/annotations` to convert
between draft inputs and committed annotation records. Numeric fields preserve fractional
coordinates as text in the draft.

Optional `onPlay`, `onStop`, and `onJump` callbacks provide interval playback and marker
seeking from the annotation panel. The host supplies `playingAnnotationId` and
`playbackDisabled`. See [annotation playback](../player/README.md#annotation-playback) for
the reusable player integration.

`AnnotationLayer` displays the controller's committed annotations, draft preview, and
active focus in linked plots. Pass `annotationInteraction` to a plot root to receive
selection and resize gestures. See
[annotation component usage](../README.md#controlled-annotation-panels-and-editors).

## State and ownership

`useSpectralSnapshot` and `usePlayerSnapshot` use React's `useSyncExternalStore`;
`useSpectralSelector` and `usePlayerSelector` retain equal selections. Providers and hooks
borrow their controller and player. `useSpectralAnalysis` exposes controller-owned data
and explicit run, retry, and cancel actions; `useWaveform` subscribes to a borrowed
waveform resource; `usePlayerState` exposes a borrowed player and snapshot. These hooks do
not start work implicitly or dispose the borrowed objects. The application owns their
disposal.

A plot root disposes its own plot and, for waveform roots, its waveform resource on
unmount or identity change. Individual part unmounts release their own viewer resources. A
convenience viewer similarly cleans up its mounted view. Unmounting these does not dispose
the controller or player.

Player controls include play/pause, stop, seek, time, duration, volume, mute, rate, loop,
and status. General `Button`, `Select`, `Checkbox`, and `RangeSlider` components can also
be used independently.

## Styling and verification

The optional stylesheet imports the shared viewer baseline in the `spectral` CSS layer.
Set `data-spectral-theme="light"` or `"dark"` on an ancestor, or supply your own styles.
Override tokens such as `--spectral-accent`, `--spectral-background`,
`--spectral-control-height`, and `--spectral-slider-thumb-size`. Target stable
`data-spectral-component` and `data-spectral-part` attributes; slider parts include
`root`, `control`, `track`, `range`, `thumb`, and `input`.

See the [framework bindings](../../docs/adr/react-and-solid-bindings.md),
[composable plots](../../docs/adr/resource-queries-and-composable-plots.md),
[styling](../../docs/adr/component-styling-and-ark-ui.md), and
[player](../../docs/adr/composable-audio-player.md) decisions. Run
`pnpm --filter @spectral/react typecheck` and `pnpm exec vitest run packages/react/test`;
browser composition and subscription coverage also lives in
`tests/browser/composable-plot-bindings.spec.ts` and
`tests/browser/plot-bindings.spec.ts`.
