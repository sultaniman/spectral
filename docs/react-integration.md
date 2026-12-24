# Use Spectral in React

## Play a recording

After npm publication, install `@spectrals/browser` and `@spectrals/react` with
`pnpm add @spectrals/browser @spectrals/react`. In this repository, use `workspace:*`
dependencies and run `pnpm install` and `pnpm build` from the repository root. Create
`Recording.tsx`.

```tsx
import { useEffect, useState } from 'react';
import { createBrowserSession, type BrowserSession } from '@spectrals/browser';
import {
  PlayerProvider,
  PlayPauseButton,
  SeekSlider,
  SpectralProvider,
  WaveformViewer,
} from '@spectrals/react';
import '@spectrals/react/styles.css';

function useWaveformSession() {
  const [session, setSession] = useState<BrowserSession>();

  useEffect(() => {
    const nextSession = createBrowserSession();
    const releaseWaveform = nextSession.attachPlot('waveform');
    setSession(nextSession);

    return () => {
      releaseWaveform();
      nextSession.dispose();
    };
  }, []);

  return session;
}

export function Recording() {
  const session = useWaveformSession();
  if (!session) return null;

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
        <WaveformViewer aria-label="Waveform" style={{ height: 160 }} />
      </PlayerProvider>
    </SpectralProvider>
  );
}
```

Render the component from `App.tsx` or a client page. In a React Server Components app,
add `'use client'` at the top of `Recording.tsx`.

```tsx
import { Recording } from './Recording';

export default function App() {
  return <Recording />;
}
```

Choose a file and press **Play**. The session shares one recording and playhead between
the waveform and player. `attachPlot('waveform')` requests decoded samples. The effect
releases the plot attachment and disposes the session when the component unmounts.

### Show a spectrogram

Replace `WaveformViewer` with `SpectrogramViewer` and pass `'spectrogram'` to `attachPlot`
in the effect. To display both plots, register both kinds on the same session and release
both attachments in cleanup.

### Report loading and errors

In a component that receives the mounted session, use
`useSyncExternalStore(session.subscribe, session.getSnapshot)` to read `isOpening`,
`fileName`, and `error`. The browser session reports file and decoding errors in that
snapshot.

## Component reference

See the [React component reference](../packages/react/README.md) for individual plot parts
and playback controls.
