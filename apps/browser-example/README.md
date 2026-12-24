# Browser integration example

Open a local WAV or MP3 file, analyze it in a worker, and display a spectrogram with the
framework-independent viewer.

Use Node.js 24 and pnpm 10.28.2. Run from the workspace root.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @spectral/browser-example dev
```

Open [http://127.0.0.1:5175](http://127.0.0.1:5175), choose a short recording, and drag on
the plot. **Export selection as Web Annotation** downloads the region as JSON-LD. To
import that region in a playground, open the same recording bytes before importing the
file. The example uses the encoded audio's SHA-256 digest as its source ID. This requires
localhost or HTTPS.

Read [src/main.ts](src/main.ts) for the public API sequence. The app owns the Web Audio
context and controller. The viewer borrows the controller, and the worker executor ends
each worker when its job succeeds, fails, or is canceled.

The example decodes the whole recording and limits the dense transform output to 64 MiB.
Browser decoding may change the sample rate. See
[audio-file limits](../../packages/audio-file/README.md#browser-decoding-and-memory) and
the [playground guide](../README.md) for viewport-driven analysis of larger recordings.

After building the workspace packages, start the production preview.

```sh
pnpm --filter @spectral/browser-example build
pnpm --filter @spectral/browser-example preview
```

The production preview runs at [http://127.0.0.1:4175](http://127.0.0.1:4175).
