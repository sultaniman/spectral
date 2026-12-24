# Spectral

Spectral is a TypeScript toolkit for audio analysis, playback, and annotation, with
waveform and spectrogram viewers for the browser.

## Quickstart

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @spectral/solid-playground dev
```

Open [the Annotations playground](http://127.0.0.1:5173/annotations) to try the sample.
Use **Open audio** for a WAV or MP3 file, or **Open URL** for an HTTP(S) recording. If
Vite uses a different port, open `/annotations` at the address printed in the terminal.

## Examples

Run these commands from the repository root after building.

| Try              | Command                                                | Open or inspect                                                                        |
| ---------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| React playground | `pnpm --filter @spectral/react-playground dev`         | [Analysis workspace](http://127.0.0.1:5173/)                                           |
| Headless DSP     | `node --import tsx packages/core/examples/headless.ts` | [STFT and Mel example](packages/core/examples/headless.ts). The STFT peak is 1,000 Hz. |
| Browser analysis | `pnpm --filter @spectral/browser-example dev`          | [Worker spectrogram and annotation export](http://127.0.0.1:5175/)                     |
| Browser embed    | Same browser example server                            | [Independent player, waveform, and spectrogram](http://127.0.0.1:5175/embed.html)      |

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
