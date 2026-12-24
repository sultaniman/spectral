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
annotation or choose **Open audio** for a local WAV or MP3. Drag on the spectrogram,
choose **Annotate selection**, save the draft, and export the collection as JSON-LD.
Reopen the same recording before importing its annotations.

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

The packages are private workspace dependencies. Build them in this checkout before
running the examples.

## Audio input

The examples and playgrounds are tested in Chromium. Decoding uses Web Audio, so codec
support depends on the browser. The browser decodes the whole file into memory. Tiled
analysis limits analysis work and cache size after decoding.

For URL playback, pass a URL to `player.setSource(url)`. To analyze audio from a URL,
fetch the bytes and pass them to `decodeAudio`. The server must allow cross-origin fetches
when the file is on another origin. The playground file picker opens local files. See
[audio input and decoding](packages/audio-file/README.md).

## Development

```sh
pnpm test
pnpm typecheck
pnpm format:check
pnpm exec playwright install --only-shell chromium
pnpm test:browser
```

See the [package guide](packages/README.md) for APIs, the
[specification](docs/specs/spectral-product-and-technical-spec.md) for contracts and
release criteria, and the [architecture decisions](docs/adr/README.md) for design choices.
