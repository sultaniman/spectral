# @spectrals/player

Install with `pnpm add @spectrals/player`.

Control browser playback, seeking, volume, and looping. For a player with built-in
controls, see the
[browser integration](https://github.com/sultaniman/spectral/blob/main/docs/integration.md#mount-browser-tools-without-a-framework).

## Play a recording

```ts
import { createPlayer } from '@spectrals/player';

export function preparePlayer(source: File | string) {
  const player = createPlayer();
  player.setSource(source);
  return player;
}
```

Call `player.play()` in a click handler and handle the rejected promise. Read
`player.getSnapshot()` for playback state, and subscribe to update your controls when it
changes. A `sourceError` requires replacing the recording. A rejected `play()` reports
through `error` and can be retried.

`player.seek(seconds)` moves the playhead. `player.playRange({ min, max })` starts at
`min` and stops at `max`, or repeats when looping. The interval uses seconds and requires
a known media duration. Call `player.dispose()` when finished. It releases the audio
element and any blob URL it created.

## Link playback to a plot

Load the matching decoded recording on the controller. Call
`connectPlayer(player, controller, { followPlayback: true, followSelection: true })` to
share the playhead, reveal it when it moves off-screen, and play within a committed
selection. Keep and call the returned disconnect function before disposing either object.
`createBrowserSession` already connects its own player and controller.

## Annotation playback

Use `createAnnotationPlayback` with a player and controller that represent the same
recording. The controller must contain committed annotations with their source ID. Create
the helper before the player connection so its `followSelection` callback can suspend
selection following while an annotation plays.

```ts
import { createAnnotationPlayback, connectPlayer } from '@spectrals/player';

const playback = createAnnotationPlayback(player, controller);
const disconnect = connectPlayer(player, controller, {
  followPlayback: true,
  followSelection: playback.followSelection,
});

const unsubscribe = playback.subscribe(() => {
  console.log(playback.getSnapshot());
});

// Invoke from user gestures with committed annotation IDs.
// playback.play(intervalId);
// playback.stop(intervalId);
// playback.jump(markerId);

unsubscribe();
playback.dispose();
disconnect();
```

`playingAnnotationId` identifies the requested or playing interval. `disabled` is true
until a media source, controller source ID, and positive media duration are available, or
after disposal. Time ranges and time-frequency regions play the original recording over
their committed time bounds. Stop leaves the playhead at its current position. Play
restarts at the annotation's start. Jump pauses playback and seeks to a time marker. Loop
and speed follow the player settings. Source replacement, deletion, or changes to the
playing annotation's region kind or time bounds end playback. A completed interval clears
the playing ID unless Loop is enabled. `dispose()` releases the helper's subscriptions and
active playback interval. The helper borrows the player and controller.

React and Solid `AnnotationPanel` components accept `play`, `stop`, and `jump` as
`onPlay`, `onStop`, and `onJump`, with `playingAnnotationId` and `disabled` from the
snapshot mapped to `playingAnnotationId` and `playbackDisabled`.

See
[composable audio player](https://github.com/sultaniman/spectral/blob/main/docs/adr/composable-audio-player.md).
