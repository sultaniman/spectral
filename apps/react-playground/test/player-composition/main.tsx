import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserSession, Player } from '../../../../packages/react/src/index.js';
import '@spectrals/react/styles.css';

const session = createBrowserSession();
const attachPlot = session.attachPlot;
let attached = 0;
session.attachPlot = (kind) => {
  const release = attachPlot(kind);
  document.body.dataset.activePlots = String(++attached);
  return () => {
    release();
    document.body.dataset.activePlots = String(--attached);
  };
};

function Fixture() {
  const [showWaveform, setShowWaveform] = useState(false);
  return (
    <Player.Root session={session}>
      <label>
        Audio file
        <input
          type="file"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) void session.setSource(file);
          }}
        />
      </label>
      <button onClick={() => setShowWaveform((visible) => !visible)}>
        Toggle waveform
      </button>
      <Player.PlayPauseButton />
      {showWaveform && <Player.Waveform style={{ height: 120 }} />}
      <Player.SeekSlider />
      <Player.MuteButton />
      <Player.VolumeSlider />
    </Player.Root>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Fixture />
  </StrictMode>,
);
