import { StrictMode, useCallback, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createController } from '@spectral/controller';
import { createPlayer, connectPlayer } from '@spectral/player';
import { decodeAudio } from '@spectral/audio-file';
import {
  SpectralProvider,
  PlayerProvider,
  SpectrogramViewer,
  WaveformViewer,
  useSpectralController,
  useSpectralSnapshot,
} from '@spectral/react';
import { createDemoPcm } from '@spectral/playground-shared/demo-audio';
import { createDemoWave } from '@spectral/playground-shared/playback';
import { PlayerControls } from './PlayerControls.js';
import { startPlaygroundAnalysis } from '@spectral/playground-shared/analysis';
import '@spectral/playground-shared/playground.css';

const controller = createController();
const player = createPlayer();
const disconnectPlayer = connectPlayer(player, controller, { followPlayback: true });
let loadRevision = 0;
function loadSample() {
  loadRevision++;
  const pcm = createDemoPcm();
  startPlaygroundAnalysis(controller, pcm);
  player.setSource(createDemoWave(pcm));
}
loadSample();

function CustomSpectrum() {
  const snapshot = useSpectralSnapshot();
  const model = snapshot.tiled?.model ?? snapshot.spectrogram;
  if (!model || model.time.count === 0 || !snapshot.display.intensity)
    return <p className="empty">No spectrum available.</p>;
  const timeRange = snapshot.timeRange;
  const time =
    snapshot.cursor?.timeSeconds ?? (timeRange ? (timeRange.min + timeRange.max) / 2 : model.time.coordinateAt(0));
  const frame = model.time.indexAt(time) ?? 0;
  const values = Array.from({ length: 48 }, (_, i) => {
    const start = Math.floor((i * model.frequency.count) / 48);
    const end = Math.max(start + 1, Math.floor(((i + 1) * model.frequency.count) / 48));
    let peak = 0;
    for (let bin = start; bin < Math.min(end, model.frequency.count); bin++) {
      const value = model.displayValueAt
        ? model.displayValueAt(snapshot.channelIndex ?? 0, frame, bin)
        : model.valueAt(snapshot.channelIndex ?? 0, frame, bin);
      if (value !== undefined) peak = Math.max(peak, snapshot.display.intensity!.toIntensity(value));
    }
    return peak;
  });
  return (
    <svg
      className="custom-chart"
      data-testid="custom-spectrum"
      role="img"
      aria-label="Custom spectrum profile"
      viewBox="0 0 480 156"
      preserveAspectRatio="none"
    >
      {values.map((value, i) => (
        <rect key={i} x={i * 10} y={156 - Math.max(2, value * 150)} width="7" height={Math.max(2, value * 150)} />
      ))}
    </svg>
  );
}

function App() {
  const c = useSpectralController();
  const s = useSpectralSnapshot();
  const [error, setError] = useState<string>();
  const [waveform, setWaveform] = useState(true);
  const [spectrogram, setSpectrogram] = useState(true);
  const [builtins, setBuiltins] = useState(true);
  const onViewerError = useCallback(
    (cause: unknown) => setError(cause instanceof Error ? cause.message : 'Viewer error'),
    [],
  );
  const range = s.timeRange;
  const selection = s.selectionPreview ?? s.selections.at(-1);
  const analysisError = s.analysis.status === 'error' ? s.analysis.error : undefined;
  const inspectTime = s.cursor?.timeSeconds ?? (range ? (range.min + range.max) / 2 : 0);

  async function openFile(file: File) {
    setError(undefined);
    const revision = ++loadRevision;
    let context: AudioContext | undefined;
    try {
      context = new AudioContext();
      const source = await decodeAudio(await file.arrayBuffer(), context);
      if (revision !== loadRevision) return;
      startPlaygroundAnalysis(c, source);
      player.setSource(file);
    } catch (cause) {
      if (revision === loadRevision) setError(cause instanceof Error ? cause.message : 'Could not open audio file');
    } finally {
      if (context)
        await context.close().catch((cause: unknown) => {
          if (revision === loadRevision)
            setError(cause instanceof Error ? cause.message : 'Could not close audio context');
        });
    }
  }

  return (
    <main className="playground">
      <header className="playground-header">
        <div>
          <h1>Spectral playground</h1>
          <p className="subtitle">Explore sound across time and frequency.</p>
        </div>
        <span className="framework-label">React</span>
      </header>
      <section className="toolbar" aria-label="View controls">
        <button
          className="primary"
          onClick={() => {
            setError(undefined);
            loadSample();
          }}
        >
          Load sample
        </button>
        <label>
          Open audio{' '}
          <input
            type="file"
            accept="audio/*"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) void openFile(file);
            }}
          />
        </label>
        <button onClick={() => c.zoom({ time: { factor: 2 } })}>Zoom in</button>
        <button onClick={() => c.zoom({ time: { factor: 0.5 } })}>Zoom out</button>
        <button onClick={() => c.pan({ time: -0.5 })}>Pan left</button>
        <button onClick={() => c.pan({ time: 0.5 })}>Pan right</button>
        <button onClick={() => c.resetViewport()}>Fit view</button>
        <label>
          Palette{' '}
          <select onChange={(e) => c.setColorMap(e.target.value as 'viridis' | 'magma')}>
            <option value="viridis">Viridis</option>
            <option value="magma">Magma</option>
          </select>
        </label>
      </section>
      {(error !== undefined || s.analysis.status === 'error') && (
        <p className="error" role="alert">
          {error ?? (analysisError instanceof Error ? analysisError.message : String(analysisError))}
        </p>
      )}
      <PlayerControls />
      <div className="workspace">
        <div className="main-column">
          <section className="panel">
            <div className="panel-header">
              <h2>Built-in views</h2>
            </div>
            <div className="toolbar">
              <label className="checkbox-row">
                <input type="checkbox" checked={builtins} onChange={(e) => setBuiltins(e.target.checked)} /> Built-in
                plots
              </label>
              <label className="checkbox-row">
                <input type="checkbox" checked={waveform} onChange={(e) => setWaveform(e.target.checked)} /> Waveform
              </label>
              <label className="checkbox-row">
                <input type="checkbox" checked={spectrogram} onChange={(e) => setSpectrogram(e.target.checked)} />{' '}
                Spectrogram
              </label>
            </div>
            {builtins && waveform && (
              <>
                <div className="panel-header">
                  <h3>Waveform</h3>
                </div>
                <WaveformViewer className="plot-host waveform-host" onError={onViewerError} />
              </>
            )}
            {builtins && spectrogram && (
              <>
                <div className="panel-header">
                  <h3>Spectrogram</h3>
                </div>
                <SpectrogramViewer className="plot-host spectrogram-host" onError={onViewerError} />
              </>
            )}
          </section>
        </div>
        <aside className="side-column">
          <section className="panel">
            <div className="panel-header">
              <h2>Custom spectrum</h2>
            </div>
            <CustomSpectrum />
            <p className="hint">Peak intensity across frequency at the inspected time.</p>
            <label className="control-row">
              Inspect time{' '}
              <input
                type="range"
                min={range?.min ?? 0}
                max={range?.max ?? 1}
                step="any"
                value={Math.max(range?.min ?? 0, Math.min(range?.max ?? 1, inspectTime))}
                disabled={!range}
                onChange={(e) => c.setCursor({ viewId: 'custom-spectrum', timeSeconds: Number(e.target.value) })}
              />
            </label>
          </section>
          <section className="panel">
            <div className="panel-header">
              <h2>Readout</h2>
              <span className="status" data-testid="analysis-status" role="status">
                {s.analysis.status}
              </span>
            </div>
            <dl className="readout">
              {s.tiled && (
                <div data-testid="analysis-mode">
                  <dt>Analysis</dt>
                  <dd>
                    {s.tiled.overviewActive
                      ? s.tiled.model.overview
                        ? `Overview · ${s.tiled.model.overview.framesPerBucket} frames/bucket`
                        : 'Preparing overview'
                      : `Tiled · ${s.tiled.cachedTiles} cached`}
                  </dd>
                </div>
              )}
              <div>
                <dt>Source</dt>
                <dd>{s.source ? `${s.sourceDurationSeconds?.toFixed(2) ?? '—'} s` : 'None'}</dd>
              </div>
              <div>
                <dt>Viewport</dt>
                <dd data-testid="viewport-readout">
                  {range ? `${range.min.toFixed(2)}–${range.max.toFixed(2)} s` : '—'}
                </dd>
              </div>
              <div>
                <dt>Cursor</dt>
                <dd data-testid="cursor-readout">
                  {s.cursor
                    ? `${s.cursor.timeSeconds.toFixed(2)} s${s.cursor.frequencyHz === undefined ? '' : ` · ${s.cursor.frequencyHz.toFixed(0)} Hz`}`
                    : '—'}
                </dd>
              </div>
              <div>
                <dt>Selection</dt>
                <dd data-testid="selection-readout">
                  {selection
                    ? `${selection.timeSeconds.min.toFixed(2)}–${selection.timeSeconds.max.toFixed(2)} s${selection.frequencyHz ? ` · ${selection.frequencyHz.min.toFixed(0)}–${selection.frequencyHz.max.toFixed(0)} Hz` : ''}`
                    : '—'}
                </dd>
              </div>
            </dl>
            {s.tiled?.limited && (
              <p className="hint">
                {s.tiled.overviewActive
                  ? s.tiled.model.overview
                    ? 'Peak overview of the recording. Zoom in for full analysis resolution.'
                    : 'Preparing the full recording overview…'
                  : 'This view exceeds the tile cache. Zoom in or pan to inspect another region.'}
              </p>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}
const root = createRoot(document.getElementById('root')!);
root.render(
  <StrictMode>
    <SpectralProvider controller={controller}>
      <PlayerProvider player={player}>
        <App />
      </PlayerProvider>
    </SpectralProvider>
  </StrictMode>,
);
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    loadRevision++;
    root.unmount();
    disconnectPlayer();
    player.dispose();
    controller.dispose();
  });
