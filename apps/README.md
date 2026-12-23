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

The analysis workspaces provide an **Annotations** panel in the inspector. Commit a plot
selection and choose **Annotate selection** to create a source-relative region, or use
**Add** to start with a time marker. The editor supports time and frequency regions,
channel restrictions, text labels, a qualitative color palette and a custom RGB color.
Theme default removes the annotation color. The editor stays open during plot navigation
and commits changes only when you choose **Create** or **Save**. Choose a row to activate
the annotation across applicable plots, then use **Edit selected** to change it,
**Reveal** to navigate to its geometry, or **Delete** to remove it. Annotation activation
and editing leave the playback selection independent.

Click an annotation's region or label in selection mode to activate it directly. Drag the
active annotation's time or frequency edges and corners to resize its draft, or click a
resize handle to open the editor. Changing valid numeric bounds in the editor also
previews the geometry in both linked plots. Save commits the changed region, and Cancel
restores the original annotation.

Choose the **Play** action on a time range or time-frequency annotation to hear the
original recording over its committed time interval. The row changes to **Stop** while
playing. Loop and speed use the existing transport settings. Stopping or reaching the end
restores the Play action, and a time marker provides a **Jump** action to its timestamp.
Frequency-only annotations have a selection action. The existing playback selection
remains available for the main player controls.

Use the **Annotations** navigation link in Solid to open `/annotations`. The harmonic
study starts with four colored example annotations: a time range, a channel-specific
time-frequency region, a time marker, and a frequency range. Select or edit any of them
using the same panel and plot popover. The dedicated page keeps the inspector focused on
annotations, with plot navigation and playback controls available. **Load sample**
restores the example collection; opening another recording starts a fresh collection for
that source.

Use **Import** and **Export** in the panel for Web Annotation JSON-LD files. Imports
report duplicates, unsupported records and mismatched sources. Original imported documents
remain available for download, and edited imports export in the canonical profile. Reopen
identical local audio bytes on a browser with SHA-256 support to reimport the
corresponding annotations. Export annotations before replacing the recording, or cancel
the replacement prompt to continue editing.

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
