import { StrictMode, useEffect, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import {
  createBrowserSession,
  type BrowserSession,
  PlayerProvider,
  PlayPauseButton,
  SeekSlider,
  SpectralProvider,
  SpectrogramViewer,
  WaveformViewer,
} from '@spectrals/react';
import '@spectrals/react/styles.css';
import '../recording.css';

function Recording({ session }: { session: BrowserSession }) {
  const { fileName, isOpening, error } = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
  );

  return (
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
        <p role="status">{isOpening ? 'Opening recording…' : fileName}</p>
        {error && <p role="alert">{error}</p>}
        <section aria-label="Playback" className="transport">
          <PlayPauseButton />
          <SeekSlider />
        </section>
        <h2>Waveform</h2>
        <WaveformViewer aria-label="Waveform" className="waveform" />
        <h2>Spectrogram</h2>
        <SpectrogramViewer aria-label="Spectrogram" className="spectrogram" />
      </PlayerProvider>
    </SpectralProvider>
  );
}

function App() {
  const [session, setSession] = useState<BrowserSession>();

  useEffect(() => {
    const nextSession = createBrowserSession();
    const releaseWaveform = nextSession.attachPlot('waveform');
    const releaseSpectrogram = nextSession.attachPlot('spectrogram');
    setSession(nextSession);

    return () => {
      releaseSpectrogram();
      releaseWaveform();
      nextSession.dispose();
    };
  }, []);

  return (
    <main>
      <h1>React recording inspector</h1>
      {session && <Recording session={session} />}
    </main>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing app root');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
