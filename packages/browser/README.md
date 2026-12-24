# @spectrals/browser

Install with `pnpm add @spectrals/browser`.

Open a recording and mount a player, waveform, or spectrogram in a browser app. Use the
[file-picker example](https://github.com/sultaniman/spectral/blob/main/docs/integration.md#mount-browser-tools-without-a-framework)
to get started.

## Add or remove a tool

Create one session with `createBrowserSession()`. Pass it to each mount so the player and
plots share a recording, playhead, and selection. Mount any combination, and give each
plot host a height.

| Call                                                                 | What it does                                              |
| -------------------------------------------------------------------- | --------------------------------------------------------- |
| `mountPlayer(host, session)`                                         | Plays the encoded recording using native browser playback |
| `mountWaveform(host, session)`                                       | Decodes PCM and displays a waveform                       |
| `mountSpectrogram(host, session)`                                    | Decodes PCM and starts spectrogram analysis in a worker   |
| `mountPlotNavigation(host, session.controller, { frequency: true })` | Adds zoom, pan, and fit buttons                           |

Each tool mount returns a cleanup function. The navigation mount returns a handle with
`dispose()`. Unmount tools before disposing their session. While the session stays open,
you can remove and remount a plot without replacing the player's recording. Ctrl or
Command plus drag pans. Ctrl or Command plus wheel zooms around the pointer.

## Replace the recording

Pass a `File`, `Blob`, `URL`, or URL string to `session.setSource`. Relative URLs resolve
against the document. For a cross-origin URL, the server must allow the app's origin
through CORS. One request supplies the same bytes to all mounted tools.

Use `session.subscribe(listener)` and `session.getSnapshot()` to display the file name,
opening state, and fetch or decode errors. Playback can begin while plots prepare. If Web
Audio fails to decode PCM, the player retains its encoded recording.

Player-only sessions skip PCM decoding. When a plot needs samples, the browser decodes the
whole recording. Spectrogram tiles limit transform and cache memory for large recordings.
See
[decoding and memory](https://github.com/sultaniman/spectral/blob/main/packages/audio-file/README.md#browser-decoding-and-memory).
