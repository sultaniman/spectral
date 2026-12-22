# Playground applications

Both Vite applications use the shared controller, browser viewer, and Web Worker analysis pipeline. They include local audio decoding, synchronized waveform and spectrogram views, and a framework-specific custom spectrum that works with the built-in plots disabled.

When a recording's complex STFT would exceed the playground's 64 MiB batch budget, the playground uses viewport-driven tile analysis at the same transform settings. It opens the first cache-sized time window and keeps a compact waveform overview of the recording. Pan and zoom to request other ranges.

From the workspace root, install dependencies and build the workspace packages once.

```sh
pnpm install
pnpm build
```

Start either playground in a separate terminal.

```sh
pnpm --filter @spectral/react-playground dev
pnpm --filter @spectral/solid-playground dev
```

React starts at `http://127.0.0.1:5173` and Solid at `http://127.0.0.1:5174`. The projects live in `apps/react-playground` and `apps/solid-playground`. Rebuild affected workspace packages when working on their implementation. Each app also exposes `build`, `preview`, and `typecheck` scripts.
