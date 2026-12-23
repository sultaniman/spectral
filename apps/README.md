# Playground applications

Both Vite applications use the shared controller, browser viewer, and Web Worker analysis pipeline. They include local audio decoding, synchronized waveform and spectrogram views, a framework-specific custom spectrum that works with the built-in plots disabled, and composable playback controls synchronized with the shared controller.

The playgrounds start with the shared monochrome dark stylesheet and grayscale spectrogram palette. Use **Theme** in the header to switch to monochrome light or the Darkroom custom theme. Theme changes apply to the interface and SVG layers. The spectrogram palette remains an independent display setting.

The Solid playground also demonstrates the shared controlled slider, native controls, and a waveform style selector for square, rounded, filled, and signed envelopes.

Use the **Player & waveform** navigation link in Solid to open `/player`. This page connects the player directly to a waveform-only controller. It supports opening audio, playing or looping a selected time interval, timeline navigation, waveform styling, and hiding the waveform for a transport-only view. The Solid playground uses Solid Router with lazy-loaded page files under `src/routes`; `index.tsx` maps to `/`, and other page filenames map to their corresponding paths. Each page owns and disposes its own playback and analysis session.

When a recording's complex STFT would exceed the playground's 64 MiB batch budget, the playground uses viewport-driven tile analysis at the same transform settings. It opens the first cache-sized time window and keeps a compact waveform overview of the recording. Pan and zoom to request other ranges. Select **Fit view** to show the entire recording using the bounded, peak-reduced overview. Zoom in to restore full analysis resolution.

Waveform extraction and first-fit spectrogram overview generation use bounded worker reduction jobs. Waveform content appears as soon as its envelope is available, and the viewer cancels obsolete extraction requests when the source changes.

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

## Browser benchmarks

Run `pnpm benchmark` to measure an initial one-minute mono scenario with the actual worker analysis and browser viewer. See the [benchmark instructions](benchmarks/README.md) for recording size, channel, and sample rate options, the full workload matrix, and the JSON report fields.
