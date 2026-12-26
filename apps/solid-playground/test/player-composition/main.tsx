import { createSignal, Show } from 'solid-js';
import { render } from '@solidjs/web';
import { createBrowserSession, Player } from '../../../../packages/solid/src/index.js';
import '@spectrals/solid/styles.css';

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
  const [showWaveform, setShowWaveform] = createSignal(false);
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
      <Show when={showWaveform()}>
        <Player.Waveform style={{ height: '120px' }} />
      </Show>
      <Player.SeekSlider />
      <Player.MuteButton />
      <Player.VolumeSlider />
    </Player.Root>
  );
}

render(Fixture, document.getElementById('root')!);
