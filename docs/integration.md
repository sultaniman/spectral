# Integrate Spectral

Use [core](../packages/core/README.md) to analyze decoded samples, or
[browser](../packages/browser/README.md) to open recordings and mount tools in DOM
elements. The [React](../packages/react/README.md) and
[Solid](../packages/solid/README.md) adapters expose components for the same controller
and player.

Spectral packages are private. Add the packages you import as `workspace:*` dependencies
in your app's `package.json`, then install and build from the repository root. See
[workspace setup](development.md).

## Analyze decoded PCM

Run the headless example after building `@spectral/core`.

```sh
node --import tsx packages/core/examples/headless.ts
```

It creates a 1 kHz PCM signal, computes its STFT and power spectrogram, then projects
power onto Mel bands. The STFT peak is 1,000 Hz. The Mel peak is reported at its band's
center frequency.

Pass one `Float32Array` or `Float64Array` per channel in a `PcmSignal`. Supply the sample
rate in hertz and the number of frames per channel. Configure the FFT size, window length,
hop size, window, and output precision when calling `stft`. Read time and frequency
coordinates from the result's axes.

- Decode an encoded recording first with
  [`@spectral/audio-file`](../packages/audio-file/README.md).
- To analyze PCM in a browser worker, use
  [`@spectral/workers`](../packages/workers/README.md).
- For transform options and result layouts, see the
  [DSP recipes](../packages/README.md#spectralcore).

## Mount browser tools

Open the
[runnable embed example](../apps/browser-example/README.md#mount-tools-independently). In
your app, use one session per recording. A session owns playback and analysis state across
its mounts.

Given a file input, a status element, and hosts for the player and waveform, mount this
view and keep its returned cleanup callback.

```ts
import { createBrowserSession, mountPlayer, mountWaveform } from '@spectral/browser';
import '@spectral/browser/styles.css';

export function mountRecording(
  input: HTMLInputElement,
  status: HTMLElement,
  playerHost: HTMLElement,
  waveformHost: HTMLElement,
) {
  const session = createBrowserSession();
  const unmountPlayer = mountPlayer(playerHost, session);
  const unmountWaveform = mountWaveform(waveformHost, session);

  const updateStatus = () => {
    const { error, fileName, isOpening } = session.getSnapshot();
    status.textContent = error || (isOpening ? 'Opening audio…' : fileName);
  };
  const unsubscribe = session.subscribe(updateStatus);
  const openFile = () => {
    const file = input.files?.[0];
    if (file) void session.setSource(file);
  };
  input.addEventListener('change', openFile);
  updateStatus();

  return () => {
    input.removeEventListener('change', openFile);
    unsubscribe();
    unmountWaveform();
    unmountPlayer();
    session.dispose();
  };
}
```

Give plot hosts a height in CSS, such as `height: 160px`. Call
`mountSpectrogram(host, session)` to add worker analysis, or mount only the player to skip
PCM decoding. You can mount and remove views while the session stays open. Use
`mountPlotNavigation` for separate zoom and pan controls.

`session.setSource()` accepts a `File`, `Blob`, `URL`, or URL string. Relative URLs
resolve against the document. For a remote recording, the server must allow your app's
origin through CORS. One fetch supplies the bytes for both playback and analysis. Playback
can start while plots decode. Use the session snapshot for loading or decode errors and
the player or controller snapshot for transport or worker errors.

A plot requires decoded PCM for the whole recording. Tiled spectrogram analysis limits
transform output and cache size after decoding. See
[audio decoding and memory](../packages/audio-file/README.md#browser-decoding-and-memory).

## Use React or Solid components

Put this entry function in `main.ts` and use either adapter below in `RecordingView.tsx`.
Pass a host element and a file input to `mountApp`. Call its returned cleanup when
removing that view.

```ts
import { createBrowserSession } from '@spectral/browser';
import { mountRecordingView } from './RecordingView.js';

export function mountApp(host: HTMLElement, input: HTMLInputElement) {
  const session = createBrowserSession();
  const unmount = mountRecordingView(host, session);
  const openFile = () => {
    const file = input.files?.[0];
    if (file) void session.setSource(file);
  };
  input.addEventListener('change', openFile);

  return () => {
    input.removeEventListener('change', openFile);
    unmount();
    session.dispose();
  };
}
```

The component borrows the controller and player. Register plot demand for the lifetime of
a framework viewer. The DOM mounts in the previous section register demand themselves.

### React

```tsx
import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import type { BrowserSession } from '@spectral/browser';
import {
  PlayerProvider,
  PlayPauseButton,
  SeekSlider,
  SpectralProvider,
  WaveformViewer,
} from '@spectral/react';
import '@spectral/react/styles.css';

function RecordingView({ session }: { session: BrowserSession }) {
  useEffect(() => session.attachPlot('waveform'), [session]);

  return (
    <SpectralProvider controller={session.controller}>
      <PlayerProvider player={session.player}>
        <PlayPauseButton />
        <SeekSlider />
        <WaveformViewer style={{ height: 160 }} />
      </PlayerProvider>
    </SpectralProvider>
  );
}

export function mountRecordingView(host: HTMLElement, session: BrowserSession) {
  const root = createRoot(host);
  root.render(<RecordingView session={session} />);
  return () => root.unmount();
}
```

### Solid 2

Use `@solidjs/web` as `jsxImportSource` and `@solidjs/vite-plugin` with Vite. See
[the playground's TypeScript config](../apps/solid-playground/tsconfig.json) and
[Vite config](../apps/solid-playground/vite.config.ts).

```tsx
import { createEffect } from 'solid-js';
import { render } from '@solidjs/web';
import type { BrowserSession } from '@spectral/browser';
import {
  PlayerProvider,
  PlayPauseButton,
  SeekSlider,
  SpectralProvider,
  WaveformViewer,
} from '@spectral/solid';
import '@spectral/solid/styles.css';

function RecordingView(props: { session: BrowserSession }) {
  createEffect(
    () => props.session,
    (session) => session.attachPlot('waveform'),
  );

  return (
    <SpectralProvider controller={props.session.controller}>
      <PlayerProvider player={props.session.player}>
        <PlayPauseButton />
        <SeekSlider />
        <WaveformViewer style={{ height: '160px' }} />
      </PlayerProvider>
    </SpectralProvider>
  );
}

export function mountRecordingView(host: HTMLElement, session: BrowserSession) {
  return render(() => <RecordingView session={session} />, host);
}
```

Use `SpectrogramViewer` with `session.attachPlot('spectrogram')` for a spectrogram. Add a
sibling viewer with its own demand registration to show both. Unmount views before
disposing the session. The session already connects playback to the controller.

If your app supplies decoded PCM or needs to choose its own analysis plan, own a
controller and player directly. Call `controller.setSource(pcm, sourceId)` and
`controller.analyze(executor)`, supply the corresponding encoded source to the player, and
connect them with `connectPlayer`. See the [playback API](../packages/player/README.md)
and [worker analysis example](../apps/browser-example/src/main.ts).

## Create and persist annotations

Use the [annotation model](../packages/annotations/README.md) for native records. Regions
use seconds, hertz, and optional zero-based channel indices. Use an absolute source IRI
that identifies the recording. Keep that identity when reopening a recording so its
annotations match.

`AnnotationPanel` and `AnnotationEditor` in the React and Solid packages are controlled
components. Store the form draft separately from committed annotations. Use
`createAnnotationDraft()` to initialize the editor and `annotationFromDraft()` when
saving. An annotation layer reads the committed collection and the optional preview from
the controller.

Persist committed records in your app or export them as Web Annotation JSON-LD. Import and
export helpers operate on data supplied by the app. Preserve the imported record when you
need a round trip that keeps its original document. See the
[controlled editor recipe](../packages/README.md#controlled-annotation-panels-and-editors)
and the [annotation vocabulary](specs/annotation-vocabulary.md).
