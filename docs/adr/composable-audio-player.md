# Composable audio player

## Context

The headless controller stores playback time and playing state for synchronized visualization. Applications also need an independent transport that can be controlled through custom React, Solid, and future framework components.

## Decision

The private `@spectral/player` package exposes `createPlayer()`, a browser playback transport using an owned `HTMLAudioElement`. It accepts a browser-playable URL or encoded `Blob`, including a local `File`. For local files the transport creates and releases object URLs. Playback uses the browser's media clock and native seeking rather than re-encoding decoded PCM. Web Audio decoding and numerical analysis remain separate from the transport.

The player exposes a cached snapshot and subscriptions along with `setSource`, `play`, `pause`, `stop`, `seek`, volume, mute, playback rate, loop, and disposal actions. The snapshot reports source, time, duration when known, status, seeking, playing, and playback errors. Media events drive state changes, and animation-frame updates publish smooth playback positions while playing. The browser controls playback permission. A rejected current `play()` request is observable and can be retried by the user. Replacing the source or pausing invalidates pending play requests.

`playRange({ min, max })` plays a source-relative time interval in seconds once the media duration is known. Its end is bounded by the media duration. The transport checks the media clock during playback and seeks to the selected endpoint when pausing at completion. Looping repeats the active interval. Pausing preserves the interval for resumption, while stopping, seeking outside it, replacing the source, or completing a non-looping interval clears it. The snapshot exposes the active `playbackRange` independently of the controller's current visual selection.

`connectPlayer(player, controller, { followPlayback })` borrows both stores and synchronizes the media clock and controller playback state. Controller seek and playing actions control the connected transport. The connection stops old playback on analysis source replacement while the application supplies the matching encoded resource. Optional playback following preserves the viewport's width and frequency range while moving its time range to reveal the playback position. This naturally triggers viewport-driven tiled analysis. Disconnection removes subscriptions, while the application's owner disposes the player and controller.

Both React and Solid expose a separate `PlayerProvider` and a framework-native player snapshot hook or accessor. Applications can compose the playback provider with the spectral controller provider or pass a player explicitly. Each playground implements its own transport controls using these headless primitives. The sample fixture is encoded as a small PCM WAV for native playback, while uploaded files retain their original encoding.

## Verification

Test native events, snapshot identity, seeking before metadata, source replacement, object URL ownership, playback rejection and cancellation, and controller synchronization. Chromium tests cover play, pause, stop, seek, player controls, playhead projection, and viewport following in large tiled recordings.

## References

- [HTMLMediaElement](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement)
- [HTMLMediaElement playback permission and promise](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/play)
- [HTMLMediaElement time and seeking](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/currentTime)
- [Blob URL ownership](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Schemes/blob)
