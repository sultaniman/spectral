# React playground

Inspect a recording with synchronized waveform, spectrogram, playback, and annotations.

From the repository root, [install and build](../../docs/development.md), then run:

```sh
pnpm --filter @spectrals/react-playground dev
```

Open the address printed by the command.

| Page           | Use it to                                                |
| -------------- | -------------------------------------------------------- |
| `/`            | Inspect a recording with linked waveform and spectrogram |
| `/player`      | Select and play time ranges from a waveform              |
| `/spectrogram` | Inspect and play regions from a spectrogram              |
| `/annotations` | Edit and audition annotations                            |

See the [playground guide](../README.md) for controls and the
[React integration](../../docs/react-integration.md) for app code.

## Add a page

Add a file under [`src/routes`](src/routes/) and export its `Route` with
`createFileRoute`. For example, `routes/index.tsx` maps to `/`. Run the app or build it to
regenerate `src/routeTree.gen.ts` after adding or renaming a route. Keep the generated
file with the route changes so a fresh checkout can type-check immediately.
[TanStack file naming conventions](https://tanstack.com/router/latest/docs/routing/file-naming-conventions)
