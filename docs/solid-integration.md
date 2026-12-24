# Use Spectral in Solid

## Play a recording

After npm publication, install `@spectrals/browser` and `@spectrals/solid` with
`pnpm add @spectrals/browser @spectrals/solid`. In this repository, use `workspace:*`
dependencies and run `pnpm install` and `pnpm build` from the repository root. Create
`Recording.tsx` in your client-rendered Solid app.

```tsx
import { onCleanup } from 'solid-js';
import { createBrowserSession } from '@spectrals/browser';
import {
  PlayerProvider,
  PlayPauseButton,
  SeekSlider,
  SpectralProvider,
  WaveformViewer,
} from '@spectrals/solid';
import '@spectrals/solid/styles.css';

function createWaveformSession() {
  const session = createBrowserSession();
  const releaseWaveform = session.attachPlot('waveform');

  onCleanup(() => {
    releaseWaveform();
    session.dispose();
  });

  return session;
}

export function Recording() {
  const session = createWaveformSession();

  return (
    <SpectralProvider controller={session.controller}>
      <PlayerProvider player={session.player}>
        <label>
          Audio file
          <input
            type="file"
            accept="audio/*"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) void session.setSource(file);
            }}
          />
        </label>
        <PlayPauseButton />
        <SeekSlider />
        <WaveformViewer aria-label="Waveform" style={{ height: '160px' }} />
      </PlayerProvider>
    </SpectralProvider>
  );
}
```

Render the component from `App.tsx` or a client page. In a server-rendered app, mount
`Recording` on the client so `createBrowserSession()` can initialize browser playback.

```tsx
import { Recording } from './Recording';

export default function App() {
  return <Recording />;
}
```

Choose a file and press **Play**. The session shares one recording and playhead between
the waveform and player. Call `createWaveformSession` inside the component so `onCleanup`
releases the plot attachment and disposes the session when the component unmounts.
`attachPlot('waveform')` requests decoded samples.

### Show a spectrogram

Replace `WaveformViewer` with `SpectrogramViewer` and change the session's registration to
`attachPlot('spectrogram')`. To display both plots, register both kinds on the same
session and release both attachments in `onCleanup`.

### Report loading and errors

Initialize a signal from `session.getSnapshot()`. In a `session.subscribe` callback, set
that signal to the latest snapshot. Use `isOpening`, `fileName`, and `error` in the UI,
and pass the unsubscribe function to `onCleanup`.

## Component reference

See the [Solid component reference](../packages/solid/README.md) for individual plot parts
and playback controls.
