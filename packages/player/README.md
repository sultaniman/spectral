# @spectral/player

Browser media transport independent of the visualization. `createPlayer` exposes playback,
seeking, volume, looping, playback ranges and snapshots. `connectPlayer` optionally
synchronizes a player with a shared controller; control-policy exports provide common
labels, formatting and action decisions for UI adapters.

```ts
import { createPlayer, connectPlayer } from '@spectral/player';
import { createController } from '@spectral/controller';

const player = createPlayer();
const controller = createController();
const disconnect = connectPlayer(player, controller, { followPlayback: true });
player.setSource('/audio/example.mp3');
// Call player.play() in response to a user gesture.
disconnect();
player.dispose();
controller.dispose();
```

The player owns its audio element and any object URL it creates for a blob; the caller
retains the original source. The connection borrows both stores and returns an unsubscribe
function; disconnecting does not dispose either. Dispose the player to release its media
resources and listeners. Playback can reject under browser autoplay policy.

## Annotation playback

Use `createAnnotationPlayback` with a player and controller that represent the same
recording. The controller must contain committed annotations with their source ID. Create
the helper before the player connection so its `followSelection` callback can suspend
selection following while an annotation plays.

```ts
import { createAnnotationPlayback, connectPlayer } from '@spectral/player';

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

See [composable audio player](../../docs/adr/composable-audio-player.md). Package tests
live in `test/`.
