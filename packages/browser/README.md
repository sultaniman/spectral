# `@spectral/browser`

Mount a player, a waveform, or a spectrogram in a browser app. Each mount takes a host
element and returns a cleanup function. Use the same session to link playback, selection,
and the recording across mounts.

```ts
import {
  createBrowserSession,
  mountPlayer,
  mountPlotNavigation,
  mountSpectrogram,
  mountWaveform,
} from '@spectral/browser';
import '@spectral/browser/styles.css';

export function mountTools(
  hosts: {
    player: HTMLElement;
    waveform: HTMLElement;
    spectrogram: HTMLElement;
    navigation: HTMLElement;
  },
  recording: File | URL,
) {
  const session = createBrowserSession();
  const unmount = [
    mountPlayer(hosts.player, session),
    mountWaveform(hosts.waveform, session),
    mountSpectrogram(hosts.spectrogram, session),
  ];
  const navigation = mountPlotNavigation(hosts.navigation, session.controller, {
    frequency: true,
  });
  void session.setSource(recording);

  return () => {
    navigation.dispose();
    for (const dispose of unmount) dispose();
    session.dispose();
  };
}
```

Give plot hosts a height. The host app owns the layout and source picker. Mount any subset
of tools and remove or add them while the recording is open. The session owns the
controller and player. Unmount tools before disposing their session.

Ctrl-drag or Command-drag pans a plot. Ctrl-wheel or Command-wheel zooms around the
pointer, while an ordinary wheel gesture scrolls the page. `mountPlotNavigation` takes a
separate host element and returns a handle with `dispose()`.

`setSource` accepts a `File`, `Blob`, or HTTP(S) URL. Relative URLs resolve against the
document. The session fetches a URL once and supplies the same bytes to playback and
plots. Cross-origin servers must allow the app's origin through CORS. Subscribe to the
session to display its loading state and `error` from `getSnapshot()`. Playback becomes
available as soon as the recording opens. Plot decoding continues separately, and a plot
decode error leaves the recording available to the player.

Player-only sessions skip Web Audio decoding and analysis. A waveform needs PCM but skips
the spectrogram transform. Mounting a spectrogram starts worker analysis. The browser
still decodes the whole recording when a plot needs PCM.

Add `@spectral/browser` as a `workspace:*` dependency. See the
[integration guide](../../docs/integration.md#mount-browser-tools) for a file picker and
status readout, or run the
[browser embed example](../../apps/browser-example/README.md#mount-tools-independently).
