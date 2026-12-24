# Use Spectral in React 19

Add `@spectral/browser` and `@spectral/react` as `workspace:*` dependencies in your app.
Run `pnpm install` and `pnpm build` from the repository root. Add this component as
`Recording.tsx`.

```tsx
import { useEffect, useState } from 'react';
import { createBrowserSession, type BrowserSession } from '@spectral/browser';
import {
  PlayerProvider,
  PlayPauseButton,
  SeekSlider,
  SpectralProvider,
  WaveformViewer,
} from '@spectral/react';
import '@spectral/react/styles.css';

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
        <WaveformViewer style={{ height: 160 }} />
      </PlayerProvider>
    </SpectralProvider>
  );
}
```

Render the component from `App.tsx` or any page.

```tsx
import { Recording } from './Recording';

export default function App() {
  return <Recording />;
}
```

Choose a file and press **Play**. `useWaveformSession` creates the session after mount and
disposes it on unmount. `attachPlot('waveform')` requests decoded samples. For a
spectrogram, use `SpectrogramViewer` and change the hook's plot registration to
`attachPlot('spectrogram')`.

For loading and open errors in your own UI, subscribe to the session and read
`session.getSnapshot()`. See the [React component reference](../packages/react/README.md)
for individual plot parts and playback controls.
