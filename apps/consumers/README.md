# Try Spectral from npm

These Vite apps install `@spectrals/react@0.0.1` or `@spectrals/solid@0.0.1` with their
framework dependencies. Each app has its own lockfile and uses only the published adapter
and its stylesheet to open and inspect recordings.

From the repository root, start either app with Node.js 24 and pnpm 10.28.2.

| App   | Install and run                                                                            | Address                 |
| ----- | ------------------------------------------------------------------------------------------ | ----------------------- |
| React | `cd apps/consumers/react && pnpm install --ignore-workspace --frozen-lockfile && pnpm dev` | `http://127.0.0.1:5183` |
| Solid | `cd apps/consumers/solid && pnpm install --ignore-workspace --frozen-lockfile && pnpm dev` | `http://127.0.0.1:5184` |

Use **Open audio** to choose a local recording, or try the
[speech fixture](../../validation/audio/speech-libri1.wav). Check that the waveform and
spectrogram show the same recording, then seek with the slider and press **Play**. Choose
another recording to see both plots update.

Run `pnpm build` from either app to check the published TypeScript declarations and build
for production. Run `pnpm preview` to try the resulting bundle.
