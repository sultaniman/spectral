# Playground applications

The React and Solid playgrounds open audio from files or URLs, render synchronized
waveform and spectrogram plots, and play selected regions. Their custom spectrum readout
works with the built-in plots hidden.

From the workspace root, install dependencies and build the workspace packages.

```sh
pnpm install --frozen-lockfile
pnpm build
```

Start either playground.

```sh
pnpm --filter @spectral/react-playground dev
pnpm --filter @spectral/solid-playground dev
```

React uses [port 5173](http://127.0.0.1:5173) and Solid uses
[port 5174](http://127.0.0.1:5174). Rebuild affected workspace packages after editing
their source. Both apps expose `build`, `preview`, and `typecheck` scripts.

For a file-to-spectrogram integration using public APIs, run the
[browser example](browser-example/README.md).

## Open a recording

Use **Open audio** for a local file or **Open URL** for a direct HTTP or HTTPS audio URL.
The playground fetches the complete recording before decoding. Playback and analysis use
those same bytes. For a cross-origin URL, the server must allow the playground's origin
through CORS.

A failed fetch or decode leaves the current recording open.

## Views and playback

**Theme** switches between monochrome light and dark. The spectrogram palette is a
separate setting. The analysis workspace offers square, rounded, filled, and signed
waveforms.

Solid includes dedicated pages with their own playback and analysis sessions.

| Page                                      | Workflow                                                                                                       |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Player & waveform** (`/player`)         | Select a time range on the waveform and play it. Hide the waveform for a transport-only view.                  |
| **Player & spectrogram** (`/spectrogram`) | Select a time or time-frequency range and play its time interval. Inspect the bounds in the selection readout. |
| **Annotations** (`/annotations`)          | Edit and audition example regions in a focused inspector.                                                      |

Loop repeats the selected interval. Clear the selection to restore full-recording
playback. Channel selection changes the displayed or inspected channel. The player uses
the original encoded recording and the browser's normal audio output.

## Plot navigation

The timeline header places zoom and pan controls at the top right. **Zoom selection** fits
the committed region, preserving the current frequency range for time-only selections.
Wheel zoom over a spectrogram follows the pointer on both axes. Shift + wheel zooms only
time, and Alt + wheel zooms only frequency. **Fit** restores the full domain. Waveform
wheel zoom changes time only. Double-click or double-tap inside a plot to restore its full
view while keeping the selection.

Hold Ctrl or Command and drag to pan while preserving the selection. You can also select
**Pan** or drag with the middle mouse button. The left and right buttons pan through time,
and the up and down buttons pan through frequency. Panning uses the plot's display scale.

Drag a selection edge or corner to resize it. Escape cancels the resize. The player and
**Zoom selection** use the new bounds on release. During playback, committing a selection
constrains the player to that interval. Playback pauses at the end or repeats the interval
with Loop enabled.

## Annotations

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

The Solid annotations page starts with a time range, a channel-specific time-frequency
region, a time marker, and a frequency range. **Load sample** restores the example
collection. Opening another recording starts a fresh collection for that source.

Use **Import** and **Export** in the panel for Web Annotation JSON-LD files. Imports
report duplicates, unsupported records and mismatched sources. Original imported documents
remain available for download, and edited imports export in the canonical profile. Reopen
the same audio bytes from a file or URL on a browser with SHA-256 support to reimport the
corresponding annotations. Imported frequency bounds survive differences in browser decode
rates. Plots show the portion within the current frequency range.

Export changes before replacing a recording or leaving an annotation workspace in the
Solid playground. Cancel the warning to keep working on the current edits.

## Long recordings

The browser
[decodes the whole recording](../packages/audio-file/README.md#browser-decoding-and-memory).
If the complex STFT would exceed 64 MiB, the playground analyzes viewport tiles with the
same transform settings. **Fit view** shows a peak-reduced overview. Zoom in for full
resolution and pan to request another range.

Workers build waveform envelopes and fit overviews in bounded blocks. Plots retain visible
content during refinement and cancel obsolete work when the source changes.

## Browser benchmarks

Run `pnpm benchmark` to measure an initial one-minute mono scenario with the actual worker
analysis and browser viewer. See the [benchmark instructions](benchmarks/README.md) for
recording size, channel, and sample rate options, the full workload matrix, and the JSON
report fields.
