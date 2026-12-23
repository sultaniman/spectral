# Playground shared code

This private workspace package supplies browser-only source sessions, sample audio, worker
analysis selection, workspace helpers, waveform presets, and styles to the React and Solid
playgrounds. Import the named subpaths in `package.json`; it is not a public library entry
point. The source session borrows its controller and player, so each application owns and
disposes them. Local recording IDs use an SHA-256 digest of the encoded file when the
browser exposes the digest API, with a session-only fallback.

The annotation workspace owns form drafts and imported document provenance while the
controller owns the committed annotations and active ID. Its source guard clears draft and
interchange state when the recording changes. The anchor registry borrows mounted plot
handles and elements to project draft regions into viewport-relative popover anchors. The
playgrounds use `createAnnotationPlayback` from `@spectral/player` for annotation playback
and marker navigation.

`playground.css` layers the playground theme and base styles after the Spectral component
styles. The CSS modules style workspace regions without coupling them to either framework.
Theme selection updates the document root; spectrogram palette selection remains
independent.

Run the applications and see their feature and interaction guide in
[the playground README](../README.md). Run shared session tests from the workspace root
with `pnpm exec vitest run apps/shared/test`.
