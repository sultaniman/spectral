# Playground applications

Both Vite applications use the shared controller, browser viewer, and Web Worker analysis
pipeline. They include local audio decoding, synchronized waveform and spectrogram views,
a framework-specific custom spectrum that works with the built-in plots disabled, and
composable playback controls synchronized with the shared controller.

The playgrounds start with the shared monochrome dark stylesheet and grayscale spectrogram
palette. Use **Theme** in the header to switch to monochrome light. Theme changes apply to
the interface and SVG layers. The spectrogram palette remains an independent display
setting.

Both analysis playgrounds demonstrate the shared controlled slider, native controls, and a
waveform style selector for square, rounded, filled, and signed envelopes. Their plot
panels compose the independent surface, axis, tracking, selection, annotation and loading
parts.

Use the **Player & waveform** navigation link in Solid to open `/player`. This page
connects the player directly to a waveform-only controller. Drag to select a time
interval, then use the normal Play/Pause control to play it. Loop repeats the selection,
and clearing the selection restores full-recording playback. The page also supports
opening audio, timeline navigation, waveform styling, toggling axes, and hiding the
waveform for a transport-only view. The Solid playground uses Solid Router with
lazy-loaded page files under `src/routes`; `index.tsx` maps to `/`, and other page
filenames map to their corresponding paths. Each page owns and disposes its own playback
and analysis session.

Use **Player & spectrogram** to open `/spectrogram`. The same transport is paired with the
spectrogram analysis pipeline, with independent palette, dynamic range, frequency scale,
axis and selection-mode controls. Drag a time-frequency rectangle or a time-only region,
then use Play/Pause to replay the selected time interval. The frequency bounds are
available in the selection readout for inspection.

Channel selection changes the displayed or inspected channel. The player uses the original
encoded recording with its normal browser audio output.

**Zoom selection** fits the committed region, preserving the current frequency range for
time-only selections. Wheel zoom over a spectrogram follows the pointer on both axes.
Shift + wheel zooms only time, and Alt + wheel zooms only frequency. **Fit** restores the
full domain. Waveform wheel zoom changes time only. Double-click or double-tap inside a
plot to restore its full view while keeping the selection.

Select **Pan** to drag the view without changing the existing selection, or drag with the
middle mouse button while using the selection tool. Left and right arrows pan through
time. Spectrogram up and down arrows pan through frequency. Pan gestures move in display
coordinates at either linear or logarithmic frequency scales.

Committed selections expose resize handles along their time boundaries and, for
spectrogram rectangles, along the frequency boundaries and corners. Drag an edge or corner
to adjust the selected region. Escape cancels the resize, and the player and Zoom
selection use the updated bounds on release. Creating or resizing a selection during
playback constrains playback immediately to that time interval. Playback pauses at the
end, or repeats the interval when Loop is enabled.

When a recording's complex STFT would exceed the playground's 64 MiB batch budget, the
playground uses viewport-driven tile analysis at the same transform settings. It opens the
entire recording in Fit view using the bounded, peak-reduced overview. Zoom in to restore
full analysis resolution, and pan to request other ranges. Select **Fit view** to return
to the full recording.

Waveform extraction and first-fit spectrogram overview generation use bounded worker
reduction jobs. Waveform content appears as soon as its envelope is available, and the
viewer cancels obsolete extraction requests when the source changes.

File opening and analysis show a pulsing status indicator. Plots display a loading label
until their first data is ready and keep their visible content while later analysis or
waveform refinement runs. The status includes a percentage when the analysis reports
progress.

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

React starts at `http://127.0.0.1:5173` and Solid at `http://127.0.0.1:5174`. The projects
live in `apps/react-playground` and `apps/solid-playground`. Rebuild affected workspace
packages when working on their implementation. Each app also exposes `build`, `preview`,
and `typecheck` scripts.

## Browser benchmarks

Run `pnpm benchmark` to measure an initial one-minute mono scenario with the actual worker
analysis and browser viewer. See the [benchmark instructions](benchmarks/README.md) for
recording size, channel, and sample rate options, the full workload matrix, and the JSON
report fields.
