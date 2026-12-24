# Use the Spectral playgrounds

Run one of these commands from the repository root after
[installing and building](../docs/development.md). Open the address printed by the
command.

| Playground | Command                                         |
| ---------- | ----------------------------------------------- |
| React      | `pnpm --filter @spectrals/react-playground dev` |
| Solid      | `pnpm --filter @spectrals/solid-playground dev` |

To try the published React and Solid packages, run the
[standalone npm consumer apps](consumers/README.md).

## Open a recording

Choose **Open audio** for a local file, **Open URL** for a direct HTTP(S) audio URL, or
**Load sample** to restore the demo. For an audio URL on a different origin, the server
must allow access through CORS. A failed fetch or decode leaves the current recording
open.

Both playgrounds have an analysis workspace at `/`. Use **Player & waveform** (`/player`)
to play time ranges, **Player & spectrogram** (`/spectrogram`) to inspect and play
time-frequency regions, or **Annotations** (`/annotations`) to edit and audition examples.

## Navigate and play

| To                                    | Do this                                                                                                                             |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Select and play part of the recording | Drag across a plot, then press **Play**. **Loop** repeats the interval. Use **Clear selection** to restore full-recording playback. |
| Resize a selection                    | Drag an edge or corner. Release to keep the new bounds or press Escape to cancel.                                                   |
| Zoom to a selection                   | Choose **Zoom selection**. A time-only selection keeps the current frequency range.                                                 |
| Zoom around the pointer               | Scroll over a plot. On a spectrogram, hold Shift for time only or Alt for frequency only. Waveform zoom affects time.               |
| Pan without losing the selection      | Hold Ctrl or Command and drag. You can also use the middle mouse button, **Pan** mode, or the arrow buttons.                        |
| Restore the full view                 | Choose **Fit** or double-click or double-tap inside the plot. The selection stays active.                                           |

**Theme** changes the interface colors. The spectrogram palette is a separate setting.
Channel selection changes what you see and inspect. Playback uses the original recording.

## Annotations

1. Drag a selection and choose **Annotate selection**. To start from a time marker, choose
   **Add** in the **Annotations** panel.
2. Enter a label, time or frequency bounds, and an optional channel or color. Valid edits
   appear on linked plots as you type. Choose **Create** or **Save** to commit the
   annotation, or **Cancel** to discard changes.
3. Select a row or click the region on a plot. Use **Edit selected** to reopen the editor,
   **Reveal** to navigate to the region, or **Delete** to remove it. In selection mode you
   can also drag a region's resize handles to edit its draft.
4. Choose **Play** on an interval to hear that part of the recording, or **Jump** on a
   marker to move the playhead. The main player's selection stays available.

Use **Export** to save JSON-LD. To reimport it, open the same recording first and choose
**Import**. The app checks recording identity from the encoded bytes when the browser
supports SHA-256. It reports duplicates, unsupported records, and records for a different
recording. If you need the original imported JSON-LD, download it from the import list.
Edited imports export in Spectral's format.

Export changes before switching recordings or leaving an annotation workspace. If you see
a warning, cancel it to return to the current edits.

## Long recordings

The browser decodes the whole recording first. If the estimated complex STFT would exceed
64 MiB, the playground analyzes the visible time range in tiles. **Fit** shows an
overview. Zoom in for full detail, then pan to request a different range. Workers build
waveform envelopes and overviews in bounded blocks.
[Decoding and memory](../packages/audio-file/README.md#browser-decoding-and-memory)

For app code, see the [browser examples](browser-example/README.md). To measure
performance, use the [browser benchmark](benchmarks/README.md).

## Playground code

Both framework apps keep route entry points in `src/routes`. Look in `src/analysis` for
the analysis and annotation workspaces, `src/player` for the standalone plots and playback
controls, and `src/studio` for the header and navigation. The shared workspace provides
the sessions, recording actions, and display helpers used by both apps.
[Playground feature structure](../docs/adr/playground-feature-structure.md)
