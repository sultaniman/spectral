# File-based routing in the Solid playground

Use TanStack Router with `@tanstack/solid-router` pinned to `2.0.0-rc.12` for the Solid 2
playground. The playground routes match the React playground: analysis at `/`, waveform
playback at `/player`, spectrogram playback at `/spectrogram`, and the annotated sample at
`/annotations`.

The root route owns the persistent header, theme, navigation, and unknown-path fallback.
Route-owned source sessions register the active header actions and release them when a
route leaves. `/player.html` redirects to `/player` with history replacement. Moving
between pages prompts before discarding unsaved annotation edits.

Track the generated route tree with the route files so fresh checkouts can typecheck and
build without a separate setup step. The playground remains a browser client and does not
change the Solid package's public API.
