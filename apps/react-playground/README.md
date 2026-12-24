# React playground

The React playground mounts one analysis workspace. The app owns the controller and
player, and the source session borrows them.

From the workspace root, install dependencies and build workspace packages, then run
`pnpm --filter @spectral/react-playground dev`. The development server uses port 5173. Run
`pnpm --filter @spectral/react-playground typecheck` or
`pnpm --filter @spectral/react-playground build` to check the app.

See the [playground guide](../README.md) for plot navigation, playback, and annotations.
