# Use Spectral in Solid 2

Add `@spectral/browser` and `@spectral/solid` as `workspace:*` dependencies in your app.
Run `pnpm install` and `pnpm build` from the repository root. Add this component as
`Recording.tsx` in your browser app.

```tsx
import { onCleanup } from 'solid-js';
import { createBrowserSession } from '@spectral/browser';
import {
  PlayerProvider,
  PlayPauseButton,
  SeekSlider,
  SpectralProvider,
  WaveformViewer,
} from '@spectral/solid';
import '@spectral/solid/styles.css';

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
        <WaveformViewer style={{ height: '160px' }} />
      </PlayerProvider>
    </SpectralProvider>
  );
}
```

Render the component from `App.tsx` or any client-side page.

```tsx
import { Recording } from './Recording';

export default function App() {
  return <Recording />;
}
```

Choose a file and press **Play**. Call `createWaveformSession` inside the component so
Solid can release the waveform and dispose the session when the component unmounts.
`attachPlot('waveform')` requests decoded samples. For a spectrogram, use
`SpectrogramViewer` and change the helper's plot registration to
`attachPlot('spectrogram')`.

For loading and open errors in your own UI, subscribe to the session and read
`session.getSnapshot()`. See the [Solid component reference](../packages/solid/README.md)
for individual plot parts and playback controls.
