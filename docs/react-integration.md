# Use Spectral in React

## Play a recording

See the [installation guide](content/installation.mdx) for setup.

### Create the recording component

Create `Recording.tsx` with a file picker, waveform, and playback controls.

```tsx
import { useEffect, useState } from 'react';
import { createBrowserSession, Player, type BrowserSession } from '@spectrals/react';
import '@spectrals/react/styles.css';

export function Recording() {
  const [session, setSession] = useState<BrowserSession>();

  useEffect(() => {
    const nextSession = createBrowserSession();
    setSession(nextSession);
    return () => nextSession.dispose();
  }, []);

  if (!session) return null;

  return (
    <Player.Root session={session}>
      <section aria-label="Audio player">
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
        <Player.PlayPauseButton />
        <Player.Waveform aria-label="Waveform" style={{ height: 160 }} />
        <Player.SeekSlider />
        <Player.MuteButton />
        <Player.VolumeSlider showValue />
      </section>
    </Player.Root>
  );
}
```

### Render the component

Render the component from `App.tsx` or a client page. In a React Server Components app,
add `'use client'` at the top of `Recording.tsx`.

```tsx
import { Recording } from './Recording';

export default function App() {
  return <Recording />;
}
```

### Open a recording

Choose a file and press **Play**. Click the waveform or drag its playhead to seek. Use the
playback position slider to seek with the keyboard.

`Player.Root` shares the session with its descendants without adding a DOM element.
Arrange the parts in your own layout. `Player.Waveform` requests decoded samples while
mounted. The effect disposes the session when `Recording` unmounts.

### Show a spectrogram

Import `SpectrogramViewer` from `@spectrals/react` and render it inside `Player.Root` with
an explicit height. In the effect, call `nextSession.attachPlot('spectrogram')` and call
its returned release function before disposing the session. Keep `Player.Waveform` in the
layout to show both plots.

### Report loading and errors

In a component that receives the mounted session, use
`useSyncExternalStore(session.subscribe, session.getSnapshot)` to read `isOpening`,
`fileName`, and `error`. The browser session reports file and decoding errors in that
snapshot.

## Component reference

See the [React component reference](../packages/react/README.md) for individual plot parts
and playback controls.
