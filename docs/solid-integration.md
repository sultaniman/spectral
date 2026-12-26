# Use Spectral in Solid

## Play a recording

See the [installation guide](content/installation.mdx) for setup.

### Create the recording component

Create `Recording.tsx` in your client-rendered Solid app with a file picker, waveform, and
playback controls.

```tsx
import { onCleanup } from 'solid-js';
import { createBrowserSession, Player } from '@spectrals/solid';
import '@spectrals/solid/styles.css';

export function Recording() {
  const session = createBrowserSession();
  onCleanup(() => session.dispose());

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
        <Player.Waveform aria-label="Waveform" style={{ height: '160px' }} />
        <Player.SeekSlider />
        <Player.MuteButton />
        <Player.VolumeSlider showValue />
      </section>
    </Player.Root>
  );
}
```

### Render the component

Render the component from `App.tsx` or a client page. In a server-rendered app, mount
`Recording` on the client so `createBrowserSession()` can initialize browser playback.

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
mounted. `onCleanup` disposes the session when `Recording` unmounts.

### Show a spectrogram

Import `SpectrogramViewer` from `@spectrals/solid` and render it inside `Player.Root` with
an explicit height. Call `session.attachPlot('spectrogram')` in `Recording` and call its
returned release function before disposing the session in `onCleanup`. Keep
`Player.Waveform` in the layout to show both plots.

### Report loading and errors

Initialize a signal from `session.getSnapshot()`. In a `session.subscribe` callback, set
that signal to the latest snapshot. Use `isOpening`, `fileName`, and `error` in the UI,
and pass the unsubscribe function to `onCleanup`.

## Component reference

See the [Solid component reference](../packages/solid/README.md) for individual plot parts
and playback controls.
