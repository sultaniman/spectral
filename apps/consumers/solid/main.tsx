import { createSignal, onCleanup } from 'solid-js';
import { render } from '@solidjs/web';
import {
  createBrowserSession,
  PlayerProvider,
  PlayPauseButton,
  SeekSlider,
  SpectralProvider,
  SpectrogramViewer,
  WaveformViewer,
} from '@spectrals/solid';
import '@spectrals/solid/styles.css';
import '../recording.css';

function App() {
  const session = createBrowserSession();
  const releaseWaveform = session.attachPlot('waveform');
  const releaseSpectrogram = session.attachPlot('spectrogram');
  const [snapshot, setSnapshot] = createSignal(session.getSnapshot());
  const unsubscribe = session.subscribe(() => setSnapshot(session.getSnapshot()));

  onCleanup(() => {
    unsubscribe();
    releaseSpectrogram();
    releaseWaveform();
    session.dispose();
  });

  return (
    <main>
      <h1>Solid recording inspector</h1>
      <SpectralProvider controller={session.controller}>
        <PlayerProvider player={session.player}>
          <label>
            Open audio
            <input
              type="file"
              accept="audio/*"
              onChange={(event) => {
                const input = event.currentTarget;
                const file = input.files?.[0];
                input.value = '';
                if (file) void session.setSource(file);
              }}
            />
          </label>
          <p role="status">
            {snapshot().isOpening ? 'Opening recording…' : snapshot().fileName}
          </p>
          {snapshot().error && <p role="alert">{snapshot().error}</p>}
          <section aria-label="Playback" class="transport">
            <PlayPauseButton />
            <SeekSlider />
          </section>
          <h2>Waveform</h2>
          <WaveformViewer aria-label="Waveform" class="waveform" />
          <h2>Spectrogram</h2>
          <SpectrogramViewer aria-label="Spectrogram" class="spectrogram" />
        </PlayerProvider>
      </SpectralProvider>
    </main>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing app root');

render(() => <App />, root);
