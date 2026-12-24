# Solid playground

From the repository root, [install and build](../../docs/development.md), then run:

```sh
pnpm --filter @spectrals/solid-playground dev
```

Open the address printed by the command.

| Page           | Use it to                                                |
| -------------- | -------------------------------------------------------- |
| `/`            | Inspect a recording with linked waveform and spectrogram |
| `/player`      | Select and play time ranges from a waveform              |
| `/spectrogram` | Inspect and play regions from a spectrogram              |
| `/annotations` | Edit and audition annotations                            |

The legacy `/player.html` URL redirects to `/player`.

See the [playground guide](../README.md) for controls and the
[Solid integration](../../docs/solid-integration.md) for app code.
