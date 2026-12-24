/** Mount a minimal Solid plot composition for browser integration tests. */
import { createSignal, Show } from 'solid-js';
import { render } from '@solidjs/web';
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
  createPlotSnapshot,
} from '../../../../packages/solid/src/index.js';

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
  const snapshot = createPlotSnapshot();
  return (
    <output data-kind={snapshot().kind}>
      {snapshot().viewId}:{snapshot().sourceId}
    </output>
  );
}
function App() {
  const [shown, show] = createSignal(true);
  const [selection, select] = createSignal(true);
  const [stroke, setStroke] = createSignal('3px');
  const [viewId, setViewId] = createSignal('wave');
  return (
    <SpectralProvider controller={controller}>
      <button onClick={() => show(!shown())}>toggle root</button>
      <button onClick={() => select(!selection())}>toggle selection</button>
      <button onClick={() => setStroke(stroke() === '3px' ? '5px' : '3px')}>
        change style
      </button>
      <button onClick={() => setViewId(viewId() === 'wave' ? 'wave-next' : 'wave')}>
        replace root
      </button>
      <button onClick={() => setSource('second')}>replace source</button>
      <Show when={shown()}>
        <WaveformRoot
          id="wave-root"
          data-owner="application"
          ref={(element) => {
            element.dataset.refAttached = 'yes';
          }}
          viewId={viewId()}
          class="wave-host"
          style={{ width: '400px', height: '200px' }}
          aria-label="Wave host"
        >
          <WaveformSurface />
          <TimeAxis />
          <AmplitudeAxis />
          <Playhead
            class="custom-playhead"
            style={{ '--spectral-playhead-stroke-width': stroke() }}
            aria-label="Position"
          />
          <Show when={selection()}>
            <SelectionLayer />
          </Show>
          <Snapshot />
        </WaveformRoot>
      </Show>
      <SpectrogramRoot
        viewId="spectrogram"
        class="spectrogram-host"
        style={{ width: '400px', height: '200px' }}
      >
        <SpectrogramSurface />
        <TimeAxis />
        <FrequencyAxis />
        <Snapshot />
      </SpectrogramRoot>
      <WaveformRoot
        viewId="parts-only"
        class="parts-only-host"
        style={{ width: '400px', height: '200px' }}
      >
        <WaveformSurface />
        <Playhead />
        <Show when={selection()}>
          <SelectionLayer />
        </Show>
      </WaveformRoot>
    </SpectralProvider>
  );
}
render(() => <App />, document.getElementById('root')!);
