import { StrictMode, useCallback, useMemo, useState, type CSSProperties } from 'react';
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
  useSpectralSelector,
} from '@spectral/react';
import { createDemoPcm, defaultSpectrogramPlan } from '@spectral/playground-shared/demo-audio';
import { createDemoWave } from '@spectral/playground-shared/playback';
import { startPlaygroundAnalysis } from '@spectral/playground-shared/analysis';
import {
  SAMPLE_NAME,
  analysisStatus,
  applyWorkspaceTheme,
  channelLabel,
  defaultScaleVisibility,
  displayChannelCount,
  formatFrequency,
  paletteGradient,
  sameWorkspace,
  scaleVisibilityOptions,
  selectWorkspace,
  setDisplayRange,
  setFrequencyScale,
  sourceChannelCount,
  spectrumProfile,
  workspaceThemeOptions,
  type ScaleVisibility,
  type WorkspaceTheme,
} from '@spectral/playground-shared/workspace';
import { PlayerControls } from './PlayerControls.js';
import '@spectral/react/styles.css';
import '@spectral/playground-shared/playground.css';

const controller = createController();
controller.setColorMap('grayscale');
const player = createPlayer();
const disconnectPlayer = connectPlayer(player, controller, { followPlayback: true, followSelection: true });
let loadRevision = 0;

function loadSample() {
  loadRevision++;
  const pcm = createDemoPcm();
  startPlaygroundAnalysis(controller, pcm);
  player.setSource(createDemoWave(pcm));
}
loadSample();

function SpectrumInspector({ showFrequencyAxis }: { showFrequencyAxis: boolean }) {
  const s = useSpectralSelector(selectWorkspace, sameWorkspace);
  const c = useSpectralController();
  const { values, time, frequencyMax } = spectrumProfile(s);
  const range = s.timeRange;
  const channelCount = displayChannelCount(s);
  const inspectTime = Math.max(range?.min ?? 0, Math.min(range?.max ?? 1, time));
  const inspectProgress = range && range.max > range.min ? (inspectTime - range.min) / (range.max - range.min) : 0;

  return (
    <section className="inspector-section spectrum-section">
      <div className="panel-header">
        <h2>Spectrum</h2>
        <span className="technical-value">{time.toFixed(2)} s</span>
      </div>
      <div className="spectrum-chart">
        {values.length ? (
          <svg
            className="custom-chart"
            data-testid="custom-spectrum"
            role="img"
            aria-label="Custom spectrum profile"
            viewBox="0 0 480 120"
            preserveAspectRatio="none"
          >
            {[24, 48, 72, 96].map((y) => (
              <line key={y} x1={0} x2={480} y1={y} y2={y} />
            ))}
            {values.map((value, i) => {
              const step = 480 / values.length;
              const height = Math.max(1, value * 116);
              return <rect key={i} x={i * step} y={120 - height} width={Math.max(1, step - 3)} height={height} />;
            })}
          </svg>
        ) : (
          <p className="empty">Spectrum unavailable</p>
        )}
        {showFrequencyAxis && (
          <div className="spectrum-axis">
            <span>0 Hz</span>
            <span>{formatFrequency(frequencyMax / 2)}</span>
            <span>{formatFrequency(frequencyMax)}</span>
          </div>
        )}
      </div>
      <div className="range-label">
        <span>{channelCount ? channelLabel(s.channelIndex ?? 0, channelCount) : 'Channel'}</span>
        <span>Peak intensity</span>
      </div>
      <label className="inspect-time">
        <span>Inspect time</span>
        <input
          type="range"
          min={range?.min ?? 0}
          max={range?.max ?? 1}
          step="any"
          value={inspectTime}
          style={{ '--spectral-native-slider-progress': `${inspectProgress * 100}%` } as CSSProperties}
          disabled={!range}
          onChange={(e) => c.setCursor({ viewId: 'custom-spectrum', timeSeconds: Number(e.target.value) })}
        />
      </label>
    </section>
  );
}

function PlotPane({
  channel,
  count,
  waveform,
  spectrogram,
  scales,
  onError,
}: {
  channel?: number;
  count: number;
  waveform: boolean;
  spectrogram: boolean;
  scales: ScaleVisibility;
  onError: (cause: unknown) => void;
}) {
  const display = useMemo(() => (channel === undefined ? undefined : { channelIndex: channel }), [channel]);
  const waveformAxes = useMemo(
    () => ({ time: scales.time, vertical: scales.amplitude, reserveSpace: true }),
    [scales.time, scales.amplitude],
  );
  const spectrogramAxes = useMemo(
    () => ({ time: scales.time, vertical: scales.frequency, reserveSpace: true }),
    [scales.time, scales.frequency],
  );
  const label = channel === undefined ? undefined : channelLabel(channel, count);

  return (
    <div className="plot-stack">
      {label && (
        <div className="channel-strip">
          <span className="channel-marker">{channel === 0 ? 'L' : 'R'}</span>
          <strong>{label} channel</strong>
        </div>
      )}
      {waveform && (
        <section className="plot-section waveform-section">
          <div className="plot-title">
            <h3>Waveform</h3>
            <span>Amplitude</span>
          </div>
          <WaveformViewer className="plot-host waveform-host" display={display} axes={waveformAxes} onError={onError} />
        </section>
      )}
      {spectrogram && (
        <section className="plot-section spectrogram-section">
          <div className="plot-title">
            <h3>Spectrogram</h3>
            <span>Power · STFT</span>
          </div>
          <SpectrogramViewer
            className="plot-host spectrogram-host"
            display={display}
            axes={spectrogramAxes}
            onError={onError}
          />
        </section>
      )}
    </div>
  );
}

function App() {
  const c = useSpectralController();
  const s = useSpectralSelector(selectWorkspace, sameWorkspace);
  const [fileName, setFileName] = useState(SAMPLE_NAME);
  const [error, setError] = useState<string>();
  const [opening, setOpening] = useState(false);
  const [waveform, setWaveform] = useState(true);
  const [spectrogram, setSpectrogram] = useState(true);
  const [builtins, setBuiltins] = useState(true);
  const [compare, setCompare] = useState(false);
  const [scales, setScales] = useState(defaultScaleVisibility);
  const [theme, setTheme] = useState<WorkspaceTheme>('dark');
  const onViewerError = useCallback(
    (cause: unknown) => setError(cause instanceof Error ? cause.message : 'Viewer error'),
    [],
  );
  const range = s.timeRange;
  const selection = s.selectionPreview ?? s.selections.at(-1);
  const analysisError = s.analysis.status === 'error' ? s.analysis.error : undefined;
  const channels = displayChannelCount(s);
  const sourceChannels = sourceChannelCount(s);
  const comparison = compare && channels >= 2;
  const intensityRange = s.display.intensity?.options.range;
  const dynamicRange = intensityRange ? intensityRange.max - intensityRange.min : 80;
  const dynamicRangeValue = Math.min(80, Math.max(20, dynamicRange));
  const palette = typeof s.display.colorMapDefinition === 'string' ? s.display.colorMapDefinition : 'viridis';
  const scale =
    typeof s.display.viewportOptions.frequencyScale === 'string' ? s.display.viewportOptions.frequencyScale : 'linear';
  const sampleRate = s.source?.sampleRate;
  const status = analysisStatus(s.analysis, opening);

  async function openFile(file: File) {
    setError(undefined);
    setOpening(true);
    const revision = ++loadRevision;
    let context: AudioContext | undefined;
    try {
      context = new AudioContext();
      const source = await decodeAudio(await file.arrayBuffer(), context);
      if (revision !== loadRevision) return;
      startPlaygroundAnalysis(c, source);
      player.setSource(file);
      setFileName(file.name);
      if (source.channels.length < 2) setCompare(false);
      setOpening(false);
    } catch (cause) {
      if (revision === loadRevision) setError(cause instanceof Error ? cause.message : 'Could not open audio file');
    } finally {
      if (revision === loadRevision) setOpening(false);
      if (context)
        await context.close().catch((cause: unknown) => {
          if (revision === loadRevision)
            setError(cause instanceof Error ? cause.message : 'Could not close audio context');
        });
    }
  }

  return (
    <main className="studio">
      <header className="studio-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          <h1>Spectral</h1>
        </div>
        <div className="recording">
          <span className="recording-icon" aria-hidden="true" />
          <div className="recording-text">
            <strong title={fileName}>{fileName}</strong>
            <span>
              {sampleRate ? formatFrequency(sampleRate) : '—'} <span className="separator">/</span>{' '}
              {sourceChannels === 2 ? 'Stereo' : sourceChannels === 1 ? 'Mono' : `${sourceChannels} channels`}{' '}
              <span className="separator">/</span> {s.sourceDurationSeconds?.toFixed(2) ?? '—'} s
            </span>
          </div>
        </div>
        <div className="file-actions">
          <label className="theme-picker">
            Theme
            <select
              value={theme}
              onChange={(event) => {
                const next = event.target.value as WorkspaceTheme;
                setTheme(next);
                applyWorkspaceTheme(next);
              }}
            >
              {workspaceThemeOptions.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button
            onClick={() => {
              setError(undefined);
              setOpening(false);
              setFileName(SAMPLE_NAME);
              loadSample();
            }}
          >
            Load sample
          </button>
          <label className="file-picker primary">
            <span className="icon icon-folder" aria-hidden="true" />
            Open audio
            <input
              type="file"
              accept="audio/*"
              aria-label="Open audio"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) void openFile(file);
                event.currentTarget.value = '';
              }}
            />
          </label>
        </div>
      </header>
      <section className="studio-toolbar" aria-label="View controls">
        <div className="view-tabs" aria-label="Workspace layout">
          <button aria-pressed={!comparison} onClick={() => setCompare(false)}>
            <span className="icon icon-timeline" aria-hidden="true" />
            Single view
          </button>
          <button aria-pressed={comparison} disabled={channels < 2} onClick={() => setCompare(true)}>
            <span className="icon icon-compare" aria-hidden="true" />
            Compare channels
          </button>
        </div>
        <div className="toolbar-navigation" aria-label="Timeline navigation">
          <div className="tool-group">
            <button
              className="icon-button"
              data-spectral-component="button"
              data-spectral-part="root"
              data-spectral-icon-only=""
              aria-label="Zoom out"
              title="Zoom out"
              disabled={!range}
              onClick={() => c.zoomTime({ factor: 0.5 })}
            >
              <span className="icon icon-minus" data-spectral-part="icon" aria-hidden="true" />
            </button>
            <button
              className="icon-button"
              data-spectral-component="button"
              data-spectral-part="root"
              data-spectral-icon-only=""
              aria-label="Zoom in"
              title="Zoom in"
              disabled={!range}
              onClick={() => c.zoomTime({ factor: 2 })}
            >
              <span className="icon icon-plus" data-spectral-part="icon" aria-hidden="true" />
            </button>
          </div>
          <div className="tool-group">
            <button
              className="icon-button"
              data-spectral-component="button"
              data-spectral-part="root"
              data-spectral-icon-only=""
              aria-label="Pan left"
              title="Pan left"
              disabled={!range}
              onClick={() => c.panTime(-0.5)}
            >
              <span className="icon icon-left" data-spectral-part="icon" aria-hidden="true" />
            </button>
            <button
              className="icon-button"
              data-spectral-component="button"
              data-spectral-part="root"
              data-spectral-icon-only=""
              aria-label="Pan right"
              title="Pan right"
              disabled={!range}
              onClick={() => c.panTime(0.5)}
            >
              <span className="icon icon-right" data-spectral-part="icon" aria-hidden="true" />
            </button>
          </div>
          <button className="fit-button" aria-label="Fit view" disabled={!range} onClick={() => c.fitTime()}>
            <span className="icon icon-fit" aria-hidden="true" />
            Fit
          </button>
        </div>
        <span className="toolbar-window">{range ? `${range.min.toFixed(2)} – ${range.max.toFixed(2)} s` : '—'}</span>
        <span className="analysis-indicator" data-testid="analysis-indicator" data-status={status.status} role="status">
          <i aria-hidden="true" />
          {status.label}
          {status.progress !== undefined && (
            <span className="analysis-progress" aria-hidden="true">
              {status.progress}%
            </span>
          )}
        </span>
      </section>
      {(error !== undefined || s.analysis.status === 'error') && (
        <p className="error" role="alert">
          {error ?? (analysisError instanceof Error ? analysisError.message : String(analysisError))}
        </p>
      )}
      <div className="workspace">
        <div className="main-column">
          <section
            className="timeline-panel"
            aria-label="Audio timeline"
            data-spectral-busy={opening ? '' : undefined}
            aria-busy={opening}
          >
            <div className="timeline-heading">
              <div>
                <h2>{comparison ? 'Channel comparison' : 'Timeline'}</h2>
                <span className="technical-value">
                  {comparison ? 'Shared time' : channels ? channelLabel(s.channelIndex ?? 0, channels) : '—'}
                </span>
              </div>
              {builtins && spectrogram && scales.legend && intensityRange && (
                <div className="color-legend">
                  <span>{intensityRange.min.toFixed(0)} dB</span>
                  <i style={{ background: paletteGradient(s) }} />
                  <span>{intensityRange.max.toFixed(0)} dB</span>
                </div>
              )}
            </div>
            {builtins && (waveform || spectrogram) ? (
              <div className={`plot-layout${comparison ? ' comparison-layout' : ''}`}>
                {comparison ? (
                  <>
                    <PlotPane
                      key="left"
                      channel={0}
                      count={channels}
                      waveform={waveform}
                      spectrogram={spectrogram}
                      scales={scales}
                      onError={onViewerError}
                    />
                    <PlotPane
                      key="right"
                      channel={1}
                      count={channels}
                      waveform={waveform}
                      spectrogram={spectrogram}
                      scales={scales}
                      onError={onViewerError}
                    />
                  </>
                ) : (
                  <PlotPane
                    key="single"
                    count={channels}
                    waveform={waveform}
                    spectrogram={spectrogram}
                    scales={scales}
                    onError={onViewerError}
                  />
                )}
              </div>
            ) : (
              <div className="timeline-empty">
                <span className="icon icon-timeline" aria-hidden="true" />
                <h3>Plots hidden</h3>
                <button
                  onClick={() => {
                    setBuiltins(true);
                    if (!waveform && !spectrogram) {
                      setWaveform(true);
                      setSpectrogram(true);
                    }
                  }}
                >
                  Show plots
                </button>
              </div>
            )}
            <div className="timeline-foot">
              {scales.time && <span>Time in seconds</span>}
              <div className="layer-key">
                <span>
                  <i className="key-playhead" />
                  Playhead
                </span>
                <span>
                  <i className="key-cursor" />
                  Cursor
                </span>
                <span>
                  <i className="key-selection" />
                  Selection
                </span>
              </div>
            </div>
          </section>
        </div>
        <aside className="side-column" aria-label="Analysis inspector">
          <div className="inspector-heading">
            <span className="icon icon-inspector" aria-hidden="true" />
            <h2>Inspector</h2>
          </div>
          <section className="inspector-section display-section">
            <div className="panel-header">
              <h2>Display</h2>
            </div>
            <div className="control-row view-checkboxes">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  data-spectral-component="checkbox"
                  data-spectral-part="root"
                  aria-label="Built-in plots"
                  checked={builtins}
                  onChange={(event) => setBuiltins(event.target.checked)}
                />
                Plots
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  data-spectral-component="checkbox"
                  data-spectral-part="root"
                  checked={waveform}
                  onChange={(event) => setWaveform(event.target.checked)}
                />
                Waveform
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  data-spectral-component="checkbox"
                  data-spectral-part="root"
                  checked={spectrogram}
                  onChange={(event) => setSpectrogram(event.target.checked)}
                />
                Spectrogram
              </label>
            </div>
            <fieldset className="scale-visibility">
              <legend>Scales</legend>
              {scaleVisibilityOptions.map(({ key, label }) => (
                <label key={key} className="checkbox-row">
                  <input
                    type="checkbox"
                    data-spectral-component="checkbox"
                    data-spectral-part="root"
                    checked={scales[key]}
                    onChange={(event) => setScales({ ...scales, [key]: event.target.checked })}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            <label className="control-row">
              <span>{comparison ? 'Inspect channel' : 'Channel'}</span>
              <select
                aria-label="Channel"
                value={s.channelIndex ?? 0}
                disabled={channels <= 1}
                onChange={(event) => c.setChannelIndex(Number(event.target.value))}
              >
                {Array.from({ length: Math.max(1, channels) }, (_, index) => (
                  <option key={index} value={index}>
                    {channelLabel(index, Math.max(1, channels))}
                  </option>
                ))}
              </select>
            </label>
            <label className="control-row">
              <span>Frequency scale</span>
              <select
                value={scale}
                disabled={!s.viewportModel}
                onChange={(event) => setFrequencyScale(c, event.target.value as 'linear' | 'log')}
              >
                <option value="linear">Linear</option>
                <option value="log">Logarithmic</option>
              </select>
            </label>
            <label className="control-row">
              <span>Palette</span>
              <select
                value={palette}
                onChange={(event) => c.setColorMap(event.target.value as 'viridis' | 'magma' | 'grayscale')}
              >
                <option value="viridis">Viridis</option>
                <option value="magma">Magma</option>
                <option value="grayscale">Grayscale</option>
              </select>
            </label>
            <label className="range-field">
              <span className="range-label">
                <span>Dynamic range</span>
                <strong>{dynamicRange.toFixed(0)} dB</strong>
              </span>
              <input
                type="range"
                aria-label="Dynamic range"
                min={20}
                max={80}
                step={5}
                value={dynamicRangeValue}
                style={
                  { '--spectral-native-slider-progress': `${((dynamicRangeValue - 20) / 60) * 100}%` } as CSSProperties
                }
                disabled={!intensityRange}
                onChange={(event) => setDisplayRange(c, Number(event.target.value))}
              />
              <span className="range-label">
                <span>20 dB</span>
                <span>80 dB</span>
              </span>
            </label>
          </section>
          <SpectrumInspector showFrequencyAxis={scales.frequency} />
          <section className="inspector-section readout-section">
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
                <dd>{s.sourceDurationSeconds?.toFixed(2) ?? '—'} s</dd>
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
            <button
              className="clear-selection"
              disabled={!selection}
              onClick={() => c.updateSelection({ type: 'clear' })}
            >
              Clear selection
            </button>
            {s.tiled?.limited && (
              <p className="hint">
                {s.tiled.overviewActive
                  ? s.tiled.model.overview
                    ? 'Peak overview of the recording. Zoom in for full analysis resolution.'
                    : 'Preparing the full recording overview…'
                  : 'This view exceeds the tile cache. Zoom in or pan to inspect another region.'}
              </p>
            )}
            <div className="transform-meta">
              <span>FFT {defaultSpectrogramPlan.stft.fftSize}</span>
              <span>Hop {defaultSpectrogramPlan.stft.hopSize}</span>
              <span>Hann</span>
            </div>
          </section>
        </aside>
      </div>
      <PlayerControls selection={s.selections.at(-1)?.timeSeconds} />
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
