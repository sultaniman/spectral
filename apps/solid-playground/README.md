# Solid playground

Solid Router loads `src/routes` for the analysis workspace (`/`), waveform player
(`/player`), spectrogram player (`/spectrogram`), and annotation examples
(`/annotations`). Each route owns its controller, player, and source session. The active
route supplies the studio header's file actions.

From the workspace root, install dependencies and build workspace packages, then run
`pnpm --filter @spectral/solid-playground dev`. The development server uses port 5174. Run
`pnpm --filter @spectral/solid-playground typecheck` or
`pnpm --filter @spectral/solid-playground build` to check the app.

See the [playground guide](../README.md) for plot navigation, playback, and annotations.
