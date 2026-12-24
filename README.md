# Spectral

Spectral is a TypeScript toolkit for audio analysis, playback, and annotation, with
waveform and spectrogram viewers for the browser.

## Quickstart

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @spectral/solid-playground dev
```

Open the URL Vite prints to view the sample recording's waveform and spectrogram. Use
**Open audio** or **Open URL** to load another recording.

## Examples

Run these commands from the repository root after building. For a browser example, open
the URL Vite prints.

| Try              | Command                                                | What it runs                                                                           |
| ---------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| React playground | `pnpm --filter @spectral/react-playground dev`         | Analysis workspace                                                                     |
| Headless DSP     | `node --import tsx packages/core/examples/headless.ts` | [STFT and Mel example](packages/core/examples/headless.ts). The STFT peak is 1,000 Hz. |
| Browser analysis | `pnpm --filter @spectral/browser-example dev`          | Worker spectrogram and annotation export at `/`                                        |
| Browser embed    | Same browser example server                            | Independent player, waveform, and spectrogram at `/embed.html`                         |

Use [the speech fixture](validation/audio/speech-libri1.wav) to try the browser examples
with a file from the checkout.

## Developer docs

- [Integrate Spectral](docs/integration.md) to choose packages, load recordings, mount
  views, and manage annotations.
- [Develop in the workspace](docs/development.md) to build packages, run checks, and
  reproduce numerical validation.
- [Package reference](packages/README.md) for APIs and recipes.
- [Playground guide](apps/README.md) for controls and workflows.
- [Architecture decisions](docs/adr/README.md) and
  [product specification](docs/specs/spectral-product-and-technical-spec.md) for
  contracts.

The packages are private workspace dependencies. Build them in this checkout and use
`workspace:*` in a consumer's manifest.
