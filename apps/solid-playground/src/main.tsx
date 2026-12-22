import { createSignal, For, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { createController } from '@spectral/controller';
import { createPlayer, connectPlayer } from '@spectral/player';
import { decodeAudio } from '@spectral/audio-file';
import {
  SpectralProvider,
  PlayerProvider,
  SpectrogramViewer,
  WaveformViewer,
  createSpectralSnapshot,
} from '@spectral/solid';
import { createDemoPcm } from '@spectral/playground-shared/demo-audio';
import { createDemoWave } from '@spectral/playground-shared/playback';
import { PlayerControls } from './PlayerControls.js';
import { startPlaygroundAnalysis } from '@spectral/playground-shared/analysis';
import '@spectral/playground-shared/playground.css';

const controller = createController();
const player = createPlayer();
const disconnectPlayer = connectPlayer(player, controller, { followPlayback: true });
let loadRevision = 0;
function CustomSpectrum() {
  const snapshot = createSpectralSnapshot();
  const bars = () => {
    const s = snapshot();
    const model = s.tiled?.model ?? s.spectrogram;
    if (!model || !model.time.count || !s.display.intensity) return [];
    const range = s.timeRange;
    const time = s.cursor?.timeSeconds ?? (range ? (range.min + range.max) / 2 : 0);
    const frame = model.time.indexAt(time);
    if (frame === undefined) return [];
    const count = Math.min(48, model.frequency.count);
    return Array.from({ length: count }, (_, i) => {
      let maximum = 0;
      const start = Math.floor((i * model.frequency.count) / count);
      const end = Math.floor(((i + 1) * model.frequency.count) / count);
      for (let bin = start; bin < end; bin++) {
        const value = model.displayValueAt
          ? model.displayValueAt(s.channelIndex ?? 0, frame, bin)
          : model.valueAt(s.channelIndex ?? 0, frame, bin);
        if (value !== undefined) maximum = Math.max(maximum, s.display.intensity!.toIntensity(value));
      }
      return maximum;
    });
  };
  return (
    <section class="panel">
      <div class="panel-header">
        <h2>Custom spectrum</h2>
      </div>
      <p>Frequency profile at the shared cursor</p>
      <svg
        class="custom-chart"
        data-testid="custom-spectrum"
        aria-label="Spectrum profile"
        role="img"
        viewBox="0 0 480 100"
        preserveAspectRatio="none"
      >
        <For each={bars()}>
          {(value, index) => (
            <rect x={index() * 10} y={100 - Math.min(100, value * 100)} width="7" height={Math.min(100, value * 100)} />
          )}
        </For>
      </svg>
      <label class="control-row">
        Inspect time
        <input
          type="range"
          min={snapshot().timeRange?.min ?? 0}
          max={snapshot().timeRange?.max ?? 1}
          step="0.001"
          value={
            snapshot().cursor?.timeSeconds ?? ((snapshot().timeRange?.min ?? 0) + (snapshot().timeRange?.max ?? 1)) / 2
          }
          onInput={(event) =>
            controller.setCursor({ viewId: 'custom-spectrum', timeSeconds: Number(event.currentTarget.value) })
          }
        />
      </label>
    </section>
  );
}
function App() {
  const snapshot = createSpectralSnapshot(() => controller);
  const [builtins, setBuiltins] = createSignal(true);
  const [spectrogram, setSpectrogram] = createSignal(true);
  const [waveform, setWaveform] = createSignal(true);
  const [error, setError] = createSignal('');
  const showError = (cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause));
  function loadSample() {
    loadRevision++;
    setError('');
    const pcm = createDemoPcm();
    startPlaygroundAnalysis(controller, pcm);
    player.setSource(createDemoWave(pcm));
  }
  async function loadFile(file: File | undefined) {
    if (!file) return;
    const revision = ++loadRevision;
    let context: AudioContext | undefined;
    try {
      context = new AudioContext();
      const source = await decodeAudio(await file.arrayBuffer(), context);
      if (revision === loadRevision) {
        setError('');
        startPlaygroundAnalysis(controller, source);
        player.setSource(file);
      }
    } catch (cause) {
      if (revision === loadRevision) showError(cause);
    } finally {
      try {
        await context?.close();
      } catch (cause) {
        if (revision === loadRevision) showError(cause);
      }
    }
  }
  loadSample();
  const range = () => snapshot().timeRange;
  const selection = () => snapshot().selectionPreview ?? snapshot().selections[0];
  const analysisError = () => {
    const analysis = snapshot().analysis;
    if (analysis.status !== 'error') return '';
    return analysis.error instanceof Error ? analysis.error.message : String(analysis.error);
  };
  return (
    <SpectralProvider controller={controller}>
      <PlayerProvider player={player}>
        <main class="playground">
          <header class="playground-header">
            <div>
              <h1>Spectral playground</h1>
              <p class="subtitle">Explore audio across time and frequency.</p>
            </div>
            <span class="framework-label">Solid</span>
          </header>
          <section class="toolbar">
            <button class="primary" onClick={loadSample}>
              Load sample
            </button>
            <label>
              Audio file{' '}
              <input type="file" accept="audio/*" onChange={(event) => void loadFile(event.currentTarget.files?.[0])} />
            </label>
            <button onClick={() => controller.zoom({ time: { factor: 2 } })}>Zoom in</button>
            <button onClick={() => controller.zoom({ time: { factor: 0.5 } })}>Zoom out</button>
            <button onClick={() => controller.pan({ time: -0.5 })}>Pan left</button>
            <button onClick={() => controller.pan({ time: 0.5 })}>Pan right</button>
            <button onClick={() => controller.resetViewport()}>Fit view</button>
            <label>
              Palette{' '}
              <select onChange={(event) => controller.setColorMap(event.currentTarget.value as 'viridis' | 'magma')}>
                <option value="viridis">Viridis</option>
                <option value="magma">Magma</option>
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={builtins()}
                onChange={(event) => setBuiltins(event.currentTarget.checked)}
              />{' '}
              Built-in plots
            </label>
            <label>
              <input
                type="checkbox"
                checked={spectrogram()}
                onChange={(event) => setSpectrogram(event.currentTarget.checked)}
              />{' '}
              Spectrogram
            </label>
            <label>
              <input
                type="checkbox"
                checked={waveform()}
                onChange={(event) => setWaveform(event.currentTarget.checked)}
              />{' '}
              Waveform
            </label>
          </section>
          <p class="status" role="status" data-testid="analysis-status">
            Analysis: {snapshot().analysis.status}
          </p>
          <Show when={error() || analysisError()}>
            <p class="error" role="alert">
              {error() || analysisError()}
            </p>
          </Show>
          <PlayerControls />
          <div class="workspace">
            <div class="main-column">
              <Show when={builtins() && spectrogram()}>
                <section class="panel">
                  <div class="panel-header">
                    <h2>Spectrogram</h2>
                  </div>
                  <SpectrogramViewer class="plot-host spectrogram-host" aria-label="Spectrogram" onError={showError} />
                </section>
              </Show>
              <Show when={builtins() && waveform()}>
                <section class="panel">
                  <div class="panel-header">
                    <h2>Waveform</h2>
                  </div>
                  <WaveformViewer class="plot-host waveform-host" aria-label="Waveform" onError={showError} />
                </section>
              </Show>
            </div>
            <aside class="side-column">
              <CustomSpectrum />
              <section class="panel">
                <div class="panel-header">
                  <h2>Readout</h2>
                </div>
                <dl class="readout">
                  <Show when={snapshot().tiled}>
                    {(tiled) => (
                      <div data-testid="analysis-mode">
                        <dt>Analysis</dt>
                        <dd>
                          {tiled().overviewActive
                            ? tiled().model.overview
                              ? `Overview · ${tiled().model.overview!.framesPerBucket} frames/bucket`
                              : 'Preparing overview'
                            : `Tiled · ${tiled().cachedTiles} cached`}
                        </dd>
                      </div>
                    )}
                  </Show>
                  <div>
                    <dt>Source</dt>
                    <dd>{snapshot().sourceDurationSeconds?.toFixed(2) ?? '—'} s</dd>
                  </div>
                  <div data-testid="viewport-readout">
                    <dt>Viewport</dt>
                    <dd>{range() ? `${range()!.min.toFixed(2)}–${range()!.max.toFixed(2)} s` : '—'}</dd>
                  </div>
                  <div data-testid="cursor-readout">
                    <dt>Cursor</dt>
                    <dd>
                      {snapshot().cursor
                        ? `${snapshot().cursor!.timeSeconds.toFixed(2)} s${snapshot().cursor!.frequencyHz === undefined ? '' : ` · ${snapshot().cursor!.frequencyHz!.toFixed(0)} Hz`}`
                        : '—'}
                    </dd>
                  </div>
                  <div data-testid="selection-readout">
                    <dt>Selection</dt>
                    <dd>
                      {selection()
                        ? `${selection()!.timeSeconds.min.toFixed(2)}–${selection()!.timeSeconds.max.toFixed(2)} s`
                        : '—'}
                    </dd>
                  </div>
                </dl>
                <Show when={snapshot().tiled?.limited}>
                  <p class="hint">
                    {snapshot().tiled?.overviewActive
                      ? snapshot().tiled?.model.overview
                        ? 'Peak overview of the recording. Zoom in for full analysis resolution.'
                        : 'Preparing the full recording overview…'
                      : 'This view exceeds the tile cache. Zoom in or pan to inspect another region.'}
                  </p>
                </Show>
              </section>
            </aside>
          </div>
        </main>
      </PlayerProvider>
    </SpectralProvider>
  );
}
const dispose = render(() => <App />, document.getElementById('root')!);
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    loadRevision++;
    dispose();
    disconnectPlayer();
    player.dispose();
    controller.dispose();
  });
