# Composable audio player

## Context

The headless controller stores playback time and playing state for synchronized
visualization. Applications also need an independent transport that can be controlled
through custom React, Solid, and future framework components.

## Decision

The private `@spectral/player` package exposes `createPlayer()`, a browser playback
transport using an owned `HTMLAudioElement`. It accepts a browser-playable URL or encoded
`Blob`, including a local `File`. For local files the transport creates and releases
object URLs. Playback uses the browser's media clock and native seeking rather than
re-encoding decoded PCM. Web Audio decoding and numerical analysis remain separate from
the transport.

The player exposes a cached snapshot and subscriptions along with `setSource`, `play`,
`pause`, `stop`, `seek`, volume, mute, playback rate, loop, and disposal actions. The
snapshot reports source, time, duration when known, status, seeking, playing, and playback
errors. Media events drive state changes, and animation-frame updates publish smooth
playback positions while playing. The browser controls playback permission. A rejected
current `play()` request is observable and can be retried by the user. Replacing the
source or pausing invalidates pending play requests.

`playRange({ min, max })` plays a source-relative time interval in seconds once the media
duration is known. Its end is bounded by the media duration. The transport checks the
media clock during playback and seeks to the selected endpoint when pausing at completion.
Looping repeats the active interval. `setPlaybackRange()` updates the active bounds
without restarting playback already inside them. Pausing preserves the interval for
resumption, while stopping, seeking outside it, replacing the source, or completing a
non-looping interval clears it. `clearPlaybackRange()` removes the interval while
preserving the playing state and position. The snapshot exposes the active `playbackRange`
independently of the controller's current visual selection. The React and Solid play/pause
buttons accept a selection as their optional `range` and resume an active matching
interval after a pause.

`connectPlayer(player, controller, { followPlayback, followSelection })` borrows both
stores and synchronizes the media clock and controller playback state. Controller seek and
playing actions control the connected transport. The connection stops old playback on
analysis source replacement while the application supplies the matching encoded resource.
Optional playback following preserves the viewport's width and frequency range while
moving its time range to reveal the playback position. This naturally triggers
viewport-driven tiled analysis. With `followSelection`, committing or resizing a selection
during playback applies its time bounds immediately. Playback continues within the range,
moves to the start when earlier, and pauses at the end when later unless loop is enabled.
Clearing the selection releases the bounds. All playgrounds enable this option.
Disconnection removes subscriptions, while the application's owner disposes the player and
controller.

`followSelection` also accepts a callback so a host may suspend selection following while
playing a separate interval. `createAnnotationPlayback(player, controller)` provides this
policy, reads the committed annotation by ID, and plays its interval through `playRange`.
It publishes the playing annotation ID and playback availability through a snapshot and
subscriptions. Stop releases the interval and leaves the playhead at its current position.
Natural completion, source replacement, record removal, and temporal geometry changes end
annotation playback. Marker navigation pauses and seeks to the annotated timestamp. The
helper borrows both stores and is disposed before its player and controller.

Both React and Solid expose a separate `PlayerProvider` and a framework-native player
snapshot hook or accessor. Applications can compose the playback provider with the
spectral controller provider or pass a player explicitly. Each playground implements its
own transport controls using these headless primitives. The sample fixture is encoded as a
small PCM WAV for native playback, while uploaded files retain their original encoding.

## Verification

Test native events, snapshot identity, seeking before metadata, source replacement, object
URL ownership, playback rejection and cancellation, and controller synchronization.
Chromium tests cover play, pause, stop, seek, player controls, playhead projection, and
viewport following in large tiled recordings, as well as annotation playback and selection
independence.

## References

- [HTMLMediaElement](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement)
- [HTMLMediaElement playback permission and promise](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/play)
- [HTMLMediaElement time and seeking](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/currentTime)
- [Blob URL ownership](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Schemes/blob)
