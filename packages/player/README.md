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

See [composable audio player](../../docs/adr/composable-audio-player.md). Package tests
live in `test/`.
