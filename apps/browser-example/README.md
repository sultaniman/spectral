# Browser integration examples

From the repository root, install dependencies and build the workspace using the
[development setup](../../docs/development.md). Start the example server.

```sh
pnpm --filter @spectral/browser-example dev
```

| Example            | Development                                       | Production preview                                |
| ------------------ | ------------------------------------------------- | ------------------------------------------------- |
| Worker analysis    | [`/`](http://127.0.0.1:5175/)                     | [`/`](http://127.0.0.1:4175/)                     |
| Independent mounts | [`/embed.html`](http://127.0.0.1:5175/embed.html) | [`/embed.html`](http://127.0.0.1:4175/embed.html) |

## Analyze audio in a worker

Choose a short WAV or MP3 file, such as
[the speech fixture](../../validation/audio/speech-libri1.wav). Drag on the spectrogram
and choose **Export selection as Web Annotation**. To import the JSON-LD in a playground,
open the same recording bytes first. The example uses the SHA-256 digest of the encoded
audio as its source ID. This requires localhost or HTTPS.

Read [src/main.ts](src/main.ts) for the sequence from Web Audio decoding through worker
analysis to annotation export. The app closes the audio context and disposes its
controller and viewer on teardown.

The example decodes the whole recording and limits the dense transform output to 64 MiB.
Browser decoding can change the sample rate. See
[audio decoding and memory](../../packages/audio-file/README.md#browser-decoding-and-memory)
and [long recordings in the playground](../README.md#long-recordings).

## Mount tools independently

Choose a file or enter an audio URL. Toggle **Player**, **Waveform**, and **Spectrogram**
to mount and unmount each independently. Leave only **Player** checked to play without
decoding PCM or starting analysis.

See [src/embed.ts](src/embed.ts) for source status, mount lifetimes, and session cleanup.
The [browser package](../../packages/browser/README.md) provides the mount APIs.

## Preview a production build

```sh
pnpm --filter @spectral/browser-example build
pnpm --filter @spectral/browser-example preview
```

Use the production preview links above. The build produces both HTML pages and the
analysis worker.
