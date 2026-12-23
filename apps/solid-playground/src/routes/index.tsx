import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { createController } from '@spectral/controller';
import { createPlayer, connectPlayer } from '@spectral/player';
import { decodeAudio } from '@spectral/audio-file';
import {
  Button,
  Checkbox,
  RangeSlider,
  Select,
  SpectralProvider,
  PlayerProvider,
  SpectrogramViewer,
  WaveformViewer,
  createSpectralSelector,
  usePlayer,
  useSpectralController,
  type WaveformStyle,
} from '@spectral/solid';
import { createDemoPcm, defaultSpectrogramPlan } from '@spectral/playground-shared/demo-audio';
import { createDemoWave } from '@spectral/playground-shared/playback';
import { startPlaygroundAnalysis } from '@spectral/playground-shared/analysis';
import {
  SAMPLE_NAME,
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
  type ScaleVisibility,
} from '@spectral/playground-shared/workspace';
import { PlayerControls } from '../PlayerControls.js';
import { useStudioHeader } from '../studio-layout.js';
import { waveformPresetOptions, waveformPresets, type WaveformPreset } from '../waveform-presets.js';

function SpectrumInspector(props: { showFrequencyAxis: boolean }) {
  const s = createSpectralSelector(selectWorkspace, sameWorkspace);
  const c = useSpectralController();
  const profile = createMemo(() => spectrumProfile(s()));
  const range = () => s().timeRange;
  const channels = () => displayChannelCount(s());

  return (
    <section class="inspector-section spectrum-section">
      <div class="panel-header">
        <h2>Spectrum</h2>
        <span class="technical-value">{profile().time.toFixed(2)} s</span>
      </div>
      <div class="spectrum-chart">
        <Show when={profile().values.length} fallback={<p class="empty">Spectrum unavailable</p>}>
          <svg
            class="custom-chart"
            data-testid="custom-spectrum"
            role="img"
            aria-label="Custom spectrum profile"
            viewBox="0 0 480 120"
            preserveAspectRatio="none"
          >
            <For each={[24, 48, 72, 96]}>{(y) => <line x1={0} x2={480} y1={y} y2={y} />}</For>
            <For each={profile().values}>
              {(value, index) => {
                const step = () => 480 / profile().values.length;
                const height = Math.max(1, value * 116);
                return <rect x={index() * step()} y={120 - height} width={Math.max(1, step() - 3)} height={height} />;
              }}
            </For>
          </svg>
        </Show>
        <Show when={props.showFrequencyAxis}>
          <div class="spectrum-axis">
            <span>0 Hz</span>
            <span>{formatFrequency(profile().frequencyMax / 2)}</span>
            <span>{formatFrequency(profile().frequencyMax)}</span>
          </div>
        </Show>
      </div>
      <div class="range-label">
        <span>{channels() ? channelLabel(s().channelIndex ?? 0, channels()) : 'Channel'}</span>
        <span>Peak intensity</span>
      </div>
      <div class="inspect-time">
        <span>Inspect time</span>
        <RangeSlider
          aria-label="Inspect time"
          min={range()?.min ?? 0}
          max={range()?.max ?? 1}
          step={0.01}
          value={Math.max(range()?.min ?? 0, Math.min(range()?.max ?? 1, profile().time))}
          valueText={`${profile().time.toFixed(2)} s`}
          disabled={!range()}
          onValueChange={(time) => c().setCursor({ viewId: 'custom-spectrum', timeSeconds: time })}
        />
      </div>
    </section>
  );
}

function PlotPane(props: {
  channel?: number;
  count: number;
  waveform: boolean;
  spectrogram: boolean;
  scales: ScaleVisibility;
  waveformStyle: WaveformStyle;
  onError: (cause: unknown) => void;
}) {
  const display = createMemo(() => (props.channel === undefined ? undefined : { channelIndex: props.channel }));
  const waveformAxes = createMemo(() => ({ time: props.scales.time, vertical: props.scales.amplitude }));
  const spectrogramAxes = createMemo(() => ({ time: props.scales.time, vertical: props.scales.frequency }));
  const label = () => (props.channel === undefined ? undefined : channelLabel(props.channel, props.count));
  return (
    <div class="plot-stack">
      <Show when={label()}>
        <div class="channel-strip">
          <span class="channel-marker">{props.channel === 0 ? 'L' : 'R'}</span>
          <strong>{label()} channel</strong>
        </div>
      </Show>
      <Show when={props.waveform}>
        <section class="plot-section waveform-section">
          <div class="plot-title">
            <h3>Waveform</h3>
            <span>Amplitude</span>
          </div>
          <WaveformViewer
            class="plot-host waveform-host"
            display={display()}
            axes={waveformAxes()}
            waveformStyle={props.waveformStyle}
            onError={props.onError}
          />
        </section>
      </Show>
      <Show when={props.spectrogram}>
        <section class="plot-section spectrogram-section">
          <div class="plot-title">
            <h3>Spectrogram</h3>
            <span>Power · STFT</span>
          </div>
          <SpectrogramViewer
            class="plot-host spectrogram-host"
            display={display()}
            axes={spectrogramAxes()}
            onError={props.onError}
          />
        </section>
      </Show>
    </div>
  );
}

function App() {
  const s = createSpectralSelector(selectWorkspace, sameWorkspace);
  const c = useSpectralController();
  const player = usePlayer();
  let loadRevision = 0;
  const [fileName, setFileName] = createSignal(SAMPLE_NAME);
  const [error, setError] = createSignal('');
  const [waveform, setWaveform] = createSignal(true);
  const [waveformPreset, setWaveformPreset] = createSignal<WaveformPreset>('square');
  const [spectrogram, setSpectrogram] = createSignal(true);
  const [builtins, setBuiltins] = createSignal(true);
  const [compare, setCompare] = createSignal(false);
  const [scales, setScales] = createSignal(defaultScaleVisibility);
  const onViewerError = (cause: unknown) => setError(cause instanceof Error ? cause.message : 'Viewer error');
  const range = () => s().timeRange;
  const selection = () => s().selectionPreview ?? s().selections.at(-1);
  const analysisError = () => {
    const analysis = s().analysis;
    return analysis.status === 'error'
      ? analysis.error instanceof Error
        ? analysis.error.message
        : String(analysis.error)
      : '';
  };
  const channels = () => displayChannelCount(s());
  const sourceChannels = () => sourceChannelCount(s());
  const comparison = () => compare() && channels() >= 2;
  const intensityRange = () => s().display.intensity?.options.range;
  const dynamicRange = () => (intensityRange() ? intensityRange()!.max - intensityRange()!.min : 80);
  const palette = () => {
    const definition = s().display.colorMapDefinition;
    return typeof definition === 'string' ? definition : 'viridis';
  };
  const scale = () => {
    const value = s().display.viewportOptions.frequencyScale;
    return typeof value === 'string' ? value : 'linear';
  };
  const sampleRate = () => s().source?.sampleRate;
  const ready = () => s().analysis.status === 'ready';

  function loadSample() {
    loadRevision++;
    const pcm = createDemoPcm();
    startPlaygroundAnalysis(c(), pcm);
    player().setSource(createDemoWave(pcm));
  }

  loadSample();
  onCleanup(() => loadRevision++);

  async function openFile(file: File) {
    setError('');
    const revision = ++loadRevision;
    let context: AudioContext | undefined;
    try {
      context = new AudioContext();
      const source = await decodeAudio(await file.arrayBuffer(), context);
      if (revision !== loadRevision) return;
      startPlaygroundAnalysis(c(), source);
      player().setSource(file);
      setFileName(file.name);
      if (source.channels.length < 2) setCompare(false);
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

  useStudioHeader({
    get fileName() {
      return fileName();
    },
    get sampleRate() {
      return sampleRate();
    },
    get channelCount() {
      return sourceChannels();
    },
    get durationSeconds() {
      return s().sourceDurationSeconds;
    },
    onLoadSample: () => {
      setError('');
      setFileName(SAMPLE_NAME);
      loadSample();
    },
    onOpenFile: openFile,
  });

  return (
    <>
      <section class="studio-toolbar" aria-label="View controls">
        <div class="view-tabs" aria-label="Workspace layout">
          <Button controlSize="sm" aria-pressed={!comparison()} onClick={() => setCompare(false)}>
            <span class="icon icon-timeline" aria-hidden="true" />
            Single view
          </Button>
          <Button
            controlSize="sm"
            aria-pressed={comparison()}
            disabled={channels() < 2}
            onClick={() => setCompare(true)}
          >
            <span class="icon icon-compare" aria-hidden="true" />
            Compare channels
          </Button>
        </div>
        <div class="toolbar-navigation" aria-label="Timeline navigation">
          <div class="tool-group">
            <Button
              class="icon-button"
              aria-label="Zoom out"
              title="Zoom out"
              disabled={!range()}
              onClick={() => c().zoomTime({ factor: 0.5 })}
            >
              <span class="icon icon-minus" aria-hidden="true" />
            </Button>
            <Button
              class="icon-button"
              aria-label="Zoom in"
              title="Zoom in"
              disabled={!range()}
              onClick={() => c().zoomTime({ factor: 2 })}
            >
              <span class="icon icon-plus" aria-hidden="true" />
            </Button>
          </div>
          <div class="tool-group">
            <Button
              class="icon-button"
              aria-label="Pan left"
              title="Pan left"
              disabled={!range()}
              onClick={() => c().panTime(-0.5)}
            >
              <span class="icon icon-left" aria-hidden="true" />
            </Button>
            <Button
              class="icon-button"
              aria-label="Pan right"
              title="Pan right"
              disabled={!range()}
              onClick={() => c().panTime(0.5)}
            >
              <span class="icon icon-right" aria-hidden="true" />
            </Button>
          </div>
          <Button class="fit-button" aria-label="Fit view" disabled={!range()} onClick={() => c().fitTime()}>
            <span class="icon icon-fit" aria-hidden="true" />
            Fit
          </Button>
        </div>
        <span class="toolbar-window">
          {range() ? `${range()!.min.toFixed(2)} – ${range()!.max.toFixed(2)} s` : '—'}
        </span>
        <span class="analysis-indicator" data-status={s().analysis.status}>
          <i />
          {ready()
            ? 'Analysis ready'
            : s().analysis.status === 'running'
              ? 'Analyzing audio'
              : s().analysis.status === 'error'
                ? 'Analysis failed'
                : 'Waiting'}
        </span>
      </section>
      <Show when={error() || analysisError()}>
        <p class="error" role="alert">
          {error() || analysisError()}
        </p>
      </Show>
      <div class="workspace">
        <div class="main-column">
          <section class="timeline-panel" aria-label="Audio timeline">
            <div class="timeline-heading">
              <div>
                <h2>{comparison() ? 'Channel comparison' : 'Timeline'}</h2>
                <span class="technical-value">
                  {comparison() ? 'Shared time' : channels() ? channelLabel(s().channelIndex ?? 0, channels()) : '—'}
                </span>
              </div>
              <Show when={builtins() && spectrogram() && scales().legend && intensityRange()}>
                <div class="color-legend">
                  <span>{intensityRange()!.min.toFixed(0)} dB</span>
                  <i style={{ background: paletteGradient(s()) }} />
                  <span>{intensityRange()!.max.toFixed(0)} dB</span>
                </div>
              </Show>
            </div>
            <Show
              when={builtins() && (waveform() || spectrogram())}
              fallback={
                <div class="timeline-empty">
                  <span class="icon icon-timeline" aria-hidden="true" />
                  <h3>Plots hidden</h3>
                  <Button
                    onClick={() => {
                      setBuiltins(true);
                      if (!waveform() && !spectrogram()) {
                        setWaveform(true);
                        setSpectrogram(true);
                      }
                    }}
                  >
                    Show plots
                  </Button>
                </div>
              }
            >
              <div class={`plot-layout${comparison() ? ' comparison-layout' : ''}`}>
                <Show
                  when={comparison()}
                  fallback={
                    <PlotPane
                      count={channels()}
                      waveform={waveform()}
                      spectrogram={spectrogram()}
                      scales={scales()}
                      waveformStyle={waveformPresets[waveformPreset()]}
                      onError={onViewerError}
                    />
                  }
                >
                  <PlotPane
                    channel={0}
                    count={channels()}
                    waveform={waveform()}
                    spectrogram={spectrogram()}
                    scales={scales()}
                    waveformStyle={waveformPresets[waveformPreset()]}
                    onError={onViewerError}
                  />
                  <PlotPane
                    channel={1}
                    count={channels()}
                    waveform={waveform()}
                    spectrogram={spectrogram()}
                    scales={scales()}
                    waveformStyle={waveformPresets[waveformPreset()]}
                    onError={onViewerError}
                  />
                </Show>
              </div>
            </Show>
            <div class="timeline-foot">
              <Show when={scales().time}>
                <span>Time in seconds</span>
              </Show>
              <div class="layer-key">
                <span>
                  <i class="key-playhead" />
                  Playhead
                </span>
                <span>
                  <i class="key-cursor" />
                  Cursor
                </span>
                <span>
                  <i class="key-selection" />
                  Selection
                </span>
              </div>
            </div>
          </section>
        </div>
        <aside class="side-column" aria-label="Analysis inspector">
          <div class="inspector-heading">
            <span class="icon icon-inspector" aria-hidden="true" />
            <h2>Inspector</h2>
          </div>
          <section class="inspector-section display-section">
            <div class="panel-header">
              <h2>Display</h2>
            </div>
            <div class="control-row view-checkboxes">
              <label class="checkbox-row">
                <Checkbox
                  aria-label="Built-in plots"
                  checked={builtins()}
                  onChange={(event) => setBuiltins(event.currentTarget.checked)}
                />
                Plots
              </label>
              <label class="checkbox-row">
                <Checkbox checked={waveform()} onChange={(event) => setWaveform(event.currentTarget.checked)} />
                Waveform
              </label>
              <label class="checkbox-row">
                <Checkbox checked={spectrogram()} onChange={(event) => setSpectrogram(event.currentTarget.checked)} />
                Spectrogram
              </label>
            </div>
            <fieldset class="scale-visibility">
              <legend>Scales</legend>
              <For each={scaleVisibilityOptions}>
                {({ key, label }) => (
                  <label class="checkbox-row">
                    <Checkbox
                      checked={scales()[key]}
                      onChange={(event) =>
                        setScales((previous) => ({ ...previous, [key]: event.currentTarget.checked }))
                      }
                    />
                    {label}
                  </label>
                )}
              </For>
            </fieldset>
            <label class="control-row">
              <span>{comparison() ? 'Inspect channel' : 'Channel'}</span>
              <Select
                controlSize="sm"
                aria-label="Channel"
                value={String(s().channelIndex ?? 0)}
                disabled={channels() <= 1}
                onChange={(event) => c().setChannelIndex(Number(event.currentTarget.value))}
              >
                <For each={Array.from({ length: Math.max(1, channels()) }, (_, index) => index)}>
                  {(index) => <option value={index}>{channelLabel(index, Math.max(1, channels()))}</option>}
                </For>
              </Select>
            </label>
            <label class="control-row">
              <span>Waveform style</span>
              <Select
                controlSize="sm"
                value={waveformPreset()}
                onChange={(event) => setWaveformPreset(event.currentTarget.value as WaveformPreset)}
              >
                <For each={waveformPresetOptions}>{({ value, label }) => <option value={value}>{label}</option>}</For>
              </Select>
            </label>
            <label class="control-row">
              <span>Frequency scale</span>
              <Select
                controlSize="sm"
                value={scale()}
                disabled={!s().viewportModel}
                onChange={(event) => setFrequencyScale(c(), event.currentTarget.value as 'linear' | 'log')}
              >
                <option value="linear">Linear</option>
                <option value="log">Logarithmic</option>
              </Select>
            </label>
            <label class="control-row">
              <span>Palette</span>
              <Select
                controlSize="sm"
                value={palette()}
                onChange={(event) => c().setColorMap(event.currentTarget.value as 'viridis' | 'magma' | 'grayscale')}
              >
                <option value="viridis">Viridis</option>
                <option value="magma">Magma</option>
                <option value="grayscale">Grayscale</option>
              </Select>
            </label>
            <div class="range-field">
              <span class="range-label">
                <span>Dynamic range</span>
                <strong>{dynamicRange().toFixed(0)} dB</strong>
              </span>
              <RangeSlider
                aria-label="Dynamic range"
                min={20}
                max={80}
                step={5}
                value={Math.min(80, Math.max(20, dynamicRange()))}
                valueText={`${dynamicRange().toFixed(0)} dB`}
                disabled={!intensityRange()}
                onValueChange={(value) => setDisplayRange(c(), value)}
              />
              <span class="range-label">
                <span>20 dB</span>
                <span>80 dB</span>
              </span>
            </div>
          </section>
          <SpectrumInspector showFrequencyAxis={scales().frequency} />
          <section class="inspector-section readout-section">
            <div class="panel-header">
              <h2>Readout</h2>
              <span class="status" data-testid="analysis-status" role="status">
                {s().analysis.status}
              </span>
            </div>
            <dl class="readout">
              <Show when={s().tiled}>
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
                <dd>{s().sourceDurationSeconds?.toFixed(2) ?? '—'} s</dd>
              </div>
              <div>
                <dt>Viewport</dt>
                <dd data-testid="viewport-readout">
                  {range() ? `${range()!.min.toFixed(2)}–${range()!.max.toFixed(2)} s` : '—'}
                </dd>
              </div>
              <div>
                <dt>Cursor</dt>
                <dd data-testid="cursor-readout">
                  {s().cursor
                    ? `${s().cursor!.timeSeconds.toFixed(2)} s${s().cursor!.frequencyHz === undefined ? '' : ` · ${s().cursor!.frequencyHz!.toFixed(0)} Hz`}`
                    : '—'}
                </dd>
              </div>
              <div>
                <dt>Selection</dt>
                <dd data-testid="selection-readout">
                  {selection()
                    ? `${selection()!.timeSeconds.min.toFixed(2)}–${selection()!.timeSeconds.max.toFixed(2)} s${selection()!.frequencyHz ? ` · ${selection()!.frequencyHz!.min.toFixed(0)}–${selection()!.frequencyHz!.max.toFixed(0)} Hz` : ''}`
                    : '—'}
                </dd>
              </div>
            </dl>
            <Button
              class="clear-selection"
              disabled={!selection()}
              onClick={() => c().updateSelection({ type: 'clear' })}
            >
              Clear selection
            </Button>
            <Show when={s().tiled?.limited}>
              <p class="hint">
                {s().tiled?.overviewActive
                  ? s().tiled?.model.overview
                    ? 'Peak overview of the recording. Zoom in for full analysis resolution.'
                    : 'Preparing the full recording overview…'
                  : 'This view exceeds the tile cache. Zoom in or pan to inspect another region.'}
              </p>
            </Show>
            <div class="transform-meta">
              <span>FFT {defaultSpectrogramPlan.stft.fftSize}</span>
              <span>Hop {defaultSpectrogramPlan.stft.hopSize}</span>
              <span>Hann</span>
            </div>
          </section>
        </aside>
      </div>
      <PlayerControls />
    </>
  );
}
export default function AnalysisPage() {
  const controller = createController();
  controller.setColorMap('grayscale');
  const player = createPlayer();
  const disconnectPlayer = connectPlayer(player, controller, { followPlayback: true });
  onCleanup(() => {
    disconnectPlayer();
    player.dispose();
    controller.dispose();
  });

  return (
    <SpectralProvider controller={controller}>
      <PlayerProvider player={player}>
        <App />
      </PlayerProvider>
    </SpectralProvider>
  );
}
