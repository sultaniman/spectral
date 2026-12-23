# React playground

This Vite application demonstrates the React adapter with a combined analysis workspace
and shared controller, player, source session, and styles. It mounts one workspace without
a router. The application owns the controller and player, while the shared source session
borrows them.

From the workspace root, install dependencies and build workspace packages, then run
`pnpm --filter @spectral/react-playground dev`. The development server uses port 5173. Run
`pnpm --filter @spectral/react-playground typecheck` or
`pnpm --filter @spectral/react-playground build` to check the app.

The shared theme starts dark and can be changed in the header; the spectrogram palette is
a separate setting. See [the playground guide](../README.md) for interactions and test
scenarios.
