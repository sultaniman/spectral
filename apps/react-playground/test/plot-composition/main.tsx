/** Mount a minimal React plot composition for browser integration tests. */
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createController } from '@spectrals/controller';
import {
  SpectralProvider,
  WaveformRoot,
  SpectrogramRoot,
  WaveformSurface,
  SpectrogramSurface,
  TimeAxis,
  AmplitudeAxis,
  FrequencyAxis,
  Playhead,
  SelectionLayer,
  usePlotSnapshot,
} from '../../../../packages/react/src/index.js';
import type { CSSProperties } from 'react';

const controller = createController();
const setSource = (id: string) =>
  controller.setSource(
    {
      precision: 'float32',
      frameCount: 100,
      sampleRate: 100,
      sampleUnit: 'V',
      channels: [new Float32Array(100)],
    },
    id,
  );
setSource('first');
function Snapshot() {
  const snapshot = usePlotSnapshot();
  return (
    <output data-kind={snapshot.kind}>
      {snapshot.viewId}:{snapshot.sourceId}
    </output>
  );
}
function App() {
  const [shown, show] = useState(true);
  const [selection, select] = useState(true);
  const [stroke, setStroke] = useState('3px');
  const [viewId, setViewId] = useState('wave');
  return (
    <SpectralProvider controller={controller}>
      <button onClick={() => show(!shown)}>toggle root</button>
      <button onClick={() => select(!selection)}>toggle selection</button>
      <button onClick={() => setStroke(stroke === '3px' ? '5px' : '3px')}>
        change style
      </button>
      <button onClick={() => setViewId(viewId === 'wave' ? 'wave-next' : 'wave')}>
        replace root
      </button>
      <button onClick={() => setSource('second')}>replace source</button>
      {shown && (
        <WaveformRoot
          id="wave-root"
          data-owner="application"
          ref={(element) => {
            if (!element) return;

            element.dataset.refAttached = 'yes';
            return () => {
              element.dataset.refAttached = 'released';
            };
          }}
          viewId={viewId}
          className="wave-host"
          style={{ width: 400, height: 200 }}
          aria-label="Wave host"
        >
          <WaveformSurface />
          <TimeAxis />
          <AmplitudeAxis />
          <Playhead
            className="custom-playhead"
            style={{ '--spectral-playhead-stroke-width': stroke } as CSSProperties}
            aria-label="Position"
          />
          {selection && <SelectionLayer />}
          <Snapshot />
        </WaveformRoot>
      )}
      <SpectrogramRoot
        viewId="spectrogram"
        className="spectrogram-host"
        style={{ width: 400, height: 200 }}
      >
        <SpectrogramSurface />
        <TimeAxis />
        <FrequencyAxis />
        <Snapshot />
      </SpectrogramRoot>
    </SpectralProvider>
  );
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
