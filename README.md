# Spectral

Spectral analyzes audio in the browser and renders waveforms and spectrograms. Use the
TypeScript packages for analysis, playback, or annotation in your own app.

## Quickstart

From the repository root, use Node.js 24 and pnpm 10.28.2.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @spectral/solid-playground dev
```

Open [the Annotations playground](http://127.0.0.1:5174/annotations). Play an example
annotation, choose **Open audio** for a local WAV or MP3, or choose **Open URL** for a
remote recording. Drag on the spectrogram, choose **Annotate selection**, save the draft,
and export the collection as JSON-LD. Reopen the same recording before importing its
annotations.

For React, run `pnpm --filter @spectral/react-playground dev`. Open
[the React playground](http://127.0.0.1:5173/). Both use the same analysis and annotation
packages. See [playground controls](apps/README.md).

## Runnable examples

After `pnpm build`, run the [headless DSP example](packages/core/examples/headless.ts). It
computes STFT and Mel results for a 1 kHz test signal and prints the peak frequencies.

```sh
node --import tsx packages/core/examples/headless.ts
```

Run the [browser integration example](apps/browser-example/README.md) to decode a local
file, draw a worker-computed spectrogram, and download an annotation for a selected
region.

```sh
pnpm --filter @spectral/browser-example dev
```

Open [the browser example](http://127.0.0.1:5175/) and choose a short recording. You can
use `validation/audio/speech-libri1.wav` from this checkout.
[Fixture attribution](validation/audio/README.md)

Open [the browser embed example](http://127.0.0.1:5175/embed.html) on the same server to
mount the player, waveform, and spectrogram independently. See
[the browser package](packages/browser/README.md).

The packages are private workspace dependencies. Build them in this checkout before
running the examples.

## Audio input

The examples and playgrounds are tested in Chromium. Decoding uses Web Audio, so codec
support depends on the browser. The browser decodes the whole file into memory. Tiled
analysis limits analysis work and cache size after decoding.

**Open URL** fetches an HTTP or HTTPS recording once and uses the same bytes for playback
and analysis. Cross-origin servers must allow the playground's origin through CORS. For
your own app, see the [URL decoding recipe](packages/audio-file/README.md#audio-urls).

## Development

```sh
pnpm lint
pnpm knip
pnpm test
pnpm typecheck
pnpm format:check
pnpm exec playwright install --only-shell chromium
pnpm test:browser
```

Third-party dependency ranges live in `pnpm-workspace.yaml`. Packages declare the
dependencies they use with `catalog:` references. Workspace-wide tools live in the root
`package.json`.

See the [package guide](packages/README.md) for APIs, the
[specification](docs/specs/spectral-product-and-technical-spec.md) for contracts and
release criteria, and the [architecture decisions](docs/adr/README.md) for design choices.
