# Integrate Spectral

| You have                                           | Start here                                                                  |
| -------------------------------------------------- | --------------------------------------------------------------------------- |
| Decoded samples and want a spectrogram or features | [Core analysis](../packages/core/README.md#compute-a-power-spectrogram)     |
| A browser app and want file playback or plots      | [Browser example](#mount-browser-tools-without-a-framework)                 |
| A React or Solid app                               | [React](react-integration.md) or [Solid](solid-integration.md)              |
| An audio source that exposes bounded reads         | [Worker analysis](../packages/workers/README.md#analyze-a-source-in-chunks) |

After npm publication, install the packages your app uses, for example
`pnpm add @spectrals/browser`. In this repository, use `workspace:*` dependencies and run
`pnpm install` and `pnpm build` from the repository root.

## Mount browser tools without a framework

Add `@spectrals/browser`. Put these elements on your page.

```html
<label>Audio file <input id="audio-file" type="file" accept="audio/*" /></label>
<div id="player"></div>
<div id="waveform" style="height: 160px"></div>
```

Run this code after the elements exist.

```ts
import { createBrowserSession, mountPlayer, mountWaveform } from '@spectrals/browser';
import '@spectrals/browser/styles.css';

const session = createBrowserSession();
const input = document.querySelector<HTMLInputElement>('#audio-file')!;
const unmountPlayer = mountPlayer(
  document.querySelector<HTMLElement>('#player')!,
  session,
);
const unmountWaveform = mountWaveform(
  document.querySelector<HTMLElement>('#waveform')!,
  session,
);

function openFile() {
  const file = input.files?.[0];
  if (file) void session.setSource(file);
}

input.addEventListener('change', openFile);

// Call when the surrounding view is removed.
export function unmountRecording() {
  input.removeEventListener('change', openFile);
  unmountWaveform();
  unmountPlayer();
  session.dispose();
}
```

Choose a file and press **Play**. Pass the session to `mountSpectrogram` to add a
spectrogram, or mount only the player if you need playback. Give every plot host a height.
For a live example where you can toggle each tool, use the
[browser embed](../apps/browser-example/README.md#mount-tools-independently).

## Open a file or URL

`session.setSource` accepts `File`, `Blob`, `URL`, or a URL string. For a remote
recording, the server must allow your app's origin through CORS. Relative URLs resolve
against the document. Playback can start while the waveform or spectrogram prepares. Read
`session.getSnapshot().error` for fetch and decode errors. The player and controller
snapshots report transport and analysis errors respectively.

A browser plot decodes the whole recording into PCM. For long recordings, the spectrogram
can compute and cache the visible analysis in tiles. The decoded samples still need to fit
in memory. See
[decoding and memory](../packages/audio-file/README.md#browser-decoding-and-memory).

## Choose your own analysis plan

Use `@spectrals/controller` with `@spectrals/workers` when you need to supply decoded
samples or choose the transform settings. Set the source with `controller.setSource` and
run the executor with `controller.analyze`. To add synchronized playback, pass the
matching encoded recording to `@spectrals/player` and connect it to the controller. See
[worker analysis](../packages/workers/README.md#analyze-decoded-samples) and
[playback](../packages/player/README.md).

## Create and persist annotations

1. Give the recording a stable absolute IRI and pass it as the controller's `sourceId`.
   Reuse it when reopening the recording.
2. Use `createAnnotationDraft` for editor input. Convert the draft with
   `annotationFromDraft` on Save, then add or update the committed annotation on the
   controller. Time coordinates use seconds, frequency coordinates use hertz, and channel
   indices start at zero.
3. Save the committed records in your app or export Web Annotation JSON-LD. To preserve an
   imported document's original metadata or unsupported selectors, keep the full import
   record and export that record again.

For a controlled panel and editor, follow the
[annotation components recipe](../packages/annotations/README.md#wire-an-annotation-editor).
For playback from an annotation, use
[annotation playback](../packages/player/README.md#annotation-playback).
