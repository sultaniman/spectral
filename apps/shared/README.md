# Playground shared code

The React and Solid playgrounds share source sessions, sample audio, worker selection,
waveform presets, and styles through the subpaths in `package.json`. Each app owns and
disposes the controller and player. Local recording IDs use the SHA-256 digest of the
encoded file when available, with a session-only fallback.

The annotation workspace clears drafts and imported originals when the recording changes.
The controller owns committed annotations and the active ID. The anchor registry projects
draft regions through mounted plots to position the editor. `createAnnotationPlayback`
handles interval playback and marker navigation.

`playground.css` applies the theme and base styles after the Spectral component styles.
Theme selection updates the document root. The spectrogram palette is independent.

See the [playground guide](../README.md). Run shared tests from the workspace root with
`pnpm exec vitest run apps/shared/test`.
