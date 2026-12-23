# Solid playground

This Vite application demonstrates the Solid adapter with a combined analysis workspace
and standalone player compositions. Solid Router loads files in `src/routes`: `/` is
analysis, `/player` pairs transport and waveform, `/spectrogram` pairs transport and
spectrogram, and `/annotations` opens the harmonic study with example annotations and a
focused annotation inspector. Each route owns its controller, player, and source session;
the persistent studio shell receives header actions from the active route.

From the workspace root, install dependencies and build workspace packages, then run
`pnpm --filter @spectral/solid-playground dev`. The development server uses port 5174. Run
`pnpm --filter @spectral/solid-playground typecheck` or
`pnpm --filter @spectral/solid-playground build` to check the app.

The shared theme starts dark and can be changed in the header; the spectrogram palette is
a separate setting. See [the playground guide](../README.md) for interactions and test
scenarios.
