<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/spectral-logo-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/spectral-logo-light.svg">
    <img src="docs/assets/spectral-logo-light.svg" alt="" width="23" height="24">
  </picture>
  Spectral
</h1>

Spectral is a TypeScript toolkit for audio analysis, playback, and annotation, with
waveform and spectrogram viewers for the browser.

## Install Spectral

Spectral packages are being prepared for npm. After publication, choose the packages your
app imports:

- [Browser tools](docs/content/installation.mdx#browser-tools) for sessions, playback, and
  plots.
- [React or Solid](docs/content/installation.mdx#framework-bindings) for framework
  components.
- [Individual packages](docs/content/installation.mdx#individual-packages) for analysis
  and other lower-level APIs.

## Try Spectral

Use Node.js 24 and the pnpm version pinned in [`package.json`](package.json). From the
repository root, run the following commands.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @spectrals/solid-playground dev
```

Open the address printed by the dev command. The playground starts with a waveform and
spectrogram. Use **Open audio** or **Open URL** to inspect another recording.

## Run another example

Run the command from the repository root after building.

| To try                                        | Run                                                    |
| --------------------------------------------- | ------------------------------------------------------ |
| React playground                              | `pnpm --filter @spectrals/react-playground dev`        |
| Analyze samples without a UI                  | `node --import tsx packages/core/examples/headless.ts` |
| Analyze or embed audio in a plain browser app | `pnpm --filter @spectrals/browser-example dev`         |

On the browser example server, `/` shows worker analysis and annotation export.
`/embed.html` lets you mount and remove the player and plots independently. For a test
recording, use the [speech fixture](validation/audio/speech-libri1.wav).

## Find the right guide

- [Run the documentation site](docs/README.md) to try the inline waveform, spectrogram,
  and annotation examples.
- [Integrate Spectral](docs/integration.md) to open recordings in a browser app or analyze
  decoded samples.
- [Find a package](packages/README.md) for API examples and behavior.
- [Use the playgrounds](apps/README.md) to navigate plots, play selections, and edit
  annotations.
- [Develop in the workspace](docs/development.md) to build, test, or reproduce numerical
  results.
- [Architecture decisions](docs/adr/README.md) and the
  [product specification](docs/specs/spectral-product-and-technical-spec.md) explain the
  design and planned work.
