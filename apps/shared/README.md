# Playground shared code

This private workspace package supplies browser-only source sessions, sample audio, worker
analysis selection, workspace helpers, waveform presets, and styles to the React and Solid
playgrounds. Import the named subpaths in `package.json`; it is not a public library entry
point. The source session borrows its controller and player, so each application owns and
disposes them.

`playground.css` layers the playground theme and base styles after the Spectral component
styles. The CSS modules style workspace regions without coupling them to either framework.
Theme selection updates the document root; spectrogram palette selection remains
independent.

Run the applications and see their feature and interaction guide in
[the playground README](../README.md). Run shared session tests from the workspace root
with `pnpm exec vitest run apps/shared/test/source-session.test.ts`.
