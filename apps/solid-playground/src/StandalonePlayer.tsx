import { createSignal, For, onCleanup, Show } from 'solid-js';
import { createController } from '@spectral/controller';
import { createPlayer, connectPlayer } from '@spectral/player';
import { decodeAudio } from '@spectral/audio-file';
import type { PcmSignal } from '@spectral/core';
import {
  Button,
  Checkbox,
  PlayerProvider,
  RangeSlider,
  Select,
  SpectralProvider,
  SpectrogramViewer,
  WaveformViewer,
  createSpectralSelector,
  usePlayer,
  useSpectralController,
} from '@spectral/solid';
import { createDemoPcm, defaultSpectrogramPlan } from '@spectral/playground-shared/demo-audio';
import { createDemoWave } from '@spectral/playground-shared/playback';
import { startPlaygroundAnalysis } from '@spectral/playground-shared/analysis';
import {
  SAMPLE_NAME,
  analysisStatus,
  channelLabel,
  formatFrequency,
  paletteGradient,
  sameWorkspace,
  selectWorkspace,
  setDisplayRange,
  setFrequencyScale,
  sourceChannelCount,
} from '@spectral/playground-shared/workspace';
import { PlayerControls } from './PlayerControls.js';
import { PlotNavigation } from './PlotNavigation.js';
import { useStudioHeader } from './studio-layout.js';
import { waveformPresetOptions, waveformPresets, type WaveformPreset } from './waveform-presets.js';

type PlotKind = 'waveform' | 'spectrogram';

function PlayerDemo(props: { kind: PlotKind }) {
  const c = useSpectralController();
  const p = usePlayer();
  const s = createSpectralSelector(selectWorkspace, sameWorkspace);
  const isSpectrogram = props.kind === 'spectrogram';
  const plotLabel = isSpectrogram ? 'Spectrogram' : 'Waveform';
  const [fileName, setFileName] = createSignal(SAMPLE_NAME);
  const [error, setError] = createSignal('');
  const [opening, setOpening] = createSignal(false);
  const [showPlot, setShowPlot] = createSignal(true);
  const [showTimeAxis, setShowTimeAxis] = createSignal(isSpectrogram);
  const [showVerticalAxis, setShowVerticalAxis] = createSignal(isSpectrogram);
  const [showLegend, setShowLegend] = createSignal(true);
  const [panMode, setPanMode] = createSignal(false);
  const [selectionMode, setSelectionMode] = createSignal<'time' | 'time-frequency'>('time-frequency');
  const [preset, setPreset] = createSignal<WaveformPreset>('square');
  const channels = () => sourceChannelCount(s());
  const range = () => s().timeRange;
  const selection = () => s().selectionPreview ?? s().selections.at(-1);
  const committedSelection = () => s().selections.at(-1)?.timeSeconds;
  const intensityRange = () => s().display.intensity?.options.range;
  const dynamicRange = () => (intensityRange() ? intensityRange()!.max - intensityRange()!.min : 80);
  const frequencyScale = () => (s().display.viewportOptions.frequencyScale === 'log' ? 'log' : 'linear');
  const palette = () => {
    const definition = s().display.colorMapDefinition;
    return typeof definition === 'string' ? definition : 'grayscale';
  };
  const analysisError = () => {
    const analysis = s().analysis;
    return analysis.status === 'error'
      ? analysis.error instanceof Error
        ? analysis.error.message
        : String(analysis.error)
      : '';
  };
  const status = () => analysisStatus(s().analysis, opening());
  let loadRevision = 0;

  function setSource(source: PcmSignal, encoded: Blob, name: string) {
    if (isSpectrogram) {
      const scale = frequencyScale();
      const duration = source.frameCount / source.sampleRate;
      startPlaygroundAnalysis(c(), source, {
        frequencyScale: scale,
        ...(duration > 0 ? { timeBounds: { min: 0, max: duration } } : {}),
        ...(scale === 'log'
          ? {
              frequencyBounds: {
                min: source.sampleRate / defaultSpectrogramPlan.stft.fftSize,
                max: source.sampleRate / 2,
              },
            }
          : {}),
      });
    } else c().setSource(source);
    p().setSource(encoded);
    setFileName(name);
  }

  function loadSample() {
    loadRevision++;
    setError('');
    setOpening(false);
    const pcm = createDemoPcm();
    setSource(pcm, createDemoWave(pcm), SAMPLE_NAME);
  }

  async function openFile(file: File) {
    const revision = ++loadRevision;
    setOpening(true);
    setError('');
    let context: AudioContext | undefined;
    try {
      context = new AudioContext();
      const source = await decodeAudio(await file.arrayBuffer(), context);
      if (revision === loadRevision) setSource(source, file, file.name);
    } catch (cause) {
      if (revision === loadRevision) setError(cause instanceof Error ? cause.message : 'Could not open audio file');
    } finally {
      if (context) {
        await context.close().catch((cause: unknown) => {
          if (revision === loadRevision)
            setError(cause instanceof Error ? cause.message : 'Could not close audio context');
        });
      }
      if (revision === loadRevision) setOpening(false);
    }
  }

  loadSample();
  onCleanup(() => loadRevision++);

  useStudioHeader({
    get fileName() {
      return fileName();
    },
    get sampleRate() {
      return s().source?.sampleRate;
    },
    get channelCount() {
      return channels();
    },
    get durationSeconds() {
      return s().sourceDurationSeconds;
    },
    onLoadSample: loadSample,
    onOpenFile: openFile,
  });

  return (
    <div class="player-demo-content">
      <div class="player-demo-heading">
        <h2>Player &amp; {props.kind}</h2>
        <Show when={opening() || isSpectrogram}>
          <span
            class="analysis-indicator"
            data-status={status().status}
            role="status"
            data-testid={isSpectrogram ? 'spectrogram-analysis-status' : 'analysis-indicator'}
          >
            <i aria-hidden="true" />
            {status().label}
            <Show when={status().progress !== undefined}>
              <span class="analysis-progress" aria-hidden="true">
                {status().progress}%
              </span>
            </Show>
          </span>
        </Show>
      </div>
      <Show when={error() || analysisError()}>
        <p class="error" role="alert">
          {error() || analysisError()}
        </p>
      </Show>
      <section
        class="plot-player"
        aria-label={`${plotLabel} player`}
        data-spectral-busy={opening() ? '' : undefined}
        aria-busy={opening()}
      >
        <div class="plot-player-toolbar">
          <label class="checkbox-row">
            <Checkbox checked={showPlot()} onChange={(event) => setShowPlot(event.currentTarget.checked)} />
            {plotLabel}
          </label>
          <Show when={showPlot()}>
            <div class="plot-player-options">
              <label>
                Channel
                <Select
                  aria-label="Channel"
                  controlSize="sm"
                  value={String(s().channelIndex ?? 0)}
                  disabled={channels() <= 1}
                  onChange={(event) => c().setChannelIndex(Number(event.currentTarget.value))}
                >
                  <For each={Array.from({ length: Math.max(1, channels()) }, (_, index) => index)}>
                    {(index) => <option value={index}>{channelLabel(index, Math.max(1, channels()))}</option>}
                  </For>
                </Select>
              </label>
              <Show
                when={isSpectrogram}
                fallback={
                  <label>
                    Waveform style
                    <Select
                      value={preset()}
                      controlSize="sm"
                      onChange={(event) => setPreset(event.currentTarget.value as WaveformPreset)}
                    >
                      <For each={waveformPresetOptions}>
                        {({ value, label }) => <option value={value}>{label}</option>}
                      </For>
                    </Select>
                  </label>
                }
              >
                <label>
                  Frequency scale
                  <Select
                    controlSize="sm"
                    value={frequencyScale()}
                    disabled={!s().viewportModel}
                    onChange={(event) => setFrequencyScale(c(), event.currentTarget.value as 'linear' | 'log')}
                  >
                    <option value="linear">Linear</option>
                    <option value="log">Logarithmic</option>
                  </Select>
                </label>
                <label>
                  Palette
                  <Select
                    controlSize="sm"
                    value={palette()}
                    onChange={(event) =>
                      c().setColorMap(event.currentTarget.value as 'viridis' | 'magma' | 'grayscale')
                    }
                  >
                    <option value="grayscale">Grayscale</option>
                    <option value="viridis">Viridis</option>
                    <option value="magma">Magma</option>
                  </Select>
                </label>
                <label>
                  Selection
                  <Select
                    aria-label="Selection mode"
                    controlSize="sm"
                    value={selectionMode()}
                    onChange={(event) => setSelectionMode(event.currentTarget.value as 'time' | 'time-frequency')}
                  >
                    <option value="time-frequency">Time &amp; frequency</option>
                    <option value="time">Time</option>
                  </Select>
                </label>
              </Show>
              <label class="checkbox-row">
                <Checkbox checked={showTimeAxis()} onChange={(event) => setShowTimeAxis(event.currentTarget.checked)} />
                Time axis
              </label>
              <label class="checkbox-row">
                <Checkbox
                  checked={showVerticalAxis()}
                  onChange={(event) => setShowVerticalAxis(event.currentTarget.checked)}
                />
                {isSpectrogram ? 'Frequency axis' : 'Amplitude axis'}
              </label>
              <Show when={isSpectrogram}>
                <label class="checkbox-row">
                  <Checkbox checked={showLegend()} onChange={(event) => setShowLegend(event.currentTarget.checked)} />
                  Color legend
                </label>
              </Show>
            </div>
            <PlotNavigation
              class="plot-player-navigation"
              frequency={isSpectrogram}
              panMode={panMode()}
              onPanModeChange={setPanMode}
            />
          </Show>
        </div>
        <Show when={showPlot()}>
          <Show when={isSpectrogram}>
            <div class="spectrogram-display-controls">
              <span class="technical-value">Dynamic range</span>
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
              <span class="technical-value">{dynamicRange().toFixed(0)} dB</span>
              <Show when={showLegend() && intensityRange()}>
                <div class="color-legend">
                  <span>{intensityRange()!.min.toFixed(0)} dB</span>
                  <i style={{ background: paletteGradient(s()) }} />
                  <span>{intensityRange()!.max.toFixed(0)} dB</span>
                </div>
              </Show>
            </div>
          </Show>
          <div class="plot-player-surface">
            <Show
              when={isSpectrogram}
              fallback={
                <WaveformViewer
                  class="plot-host waveform-host player-demo-waveform"
                  axes={{ time: showTimeAxis(), vertical: showVerticalAxis() }}
                  dragMode={panMode() ? 'pan' : 'select'}
                  wheelZoom
                  waveformStyle={waveformPresets[preset()]}
                  onError={(cause) => setError(cause instanceof Error ? cause.message : 'Waveform viewer error')}
                />
              }
            >
              <SpectrogramViewer
                class="plot-host spectrogram-host player-demo-spectrogram"
                axes={{ time: showTimeAxis(), vertical: showVerticalAxis() }}
                dragMode={panMode() ? 'pan' : 'select'}
                wheelZoom
                selectionMode={selectionMode()}
                onError={(cause) => setError(cause instanceof Error ? cause.message : 'Spectrogram viewer error')}
              />
            </Show>
          </div>
          <div class="plot-player-readout">
            <span class="technical-value" data-testid={`${props.kind}-window`}>
              {range() ? `${range()!.min.toFixed(2)}–${range()!.max.toFixed(2)} s` : '—'}
            </span>
            <Show when={isSpectrogram && s().viewport?.frequencyHz}>
              <span class="technical-value" data-testid="spectrogram-frequency-window">
                {formatFrequency(s().viewport!.frequencyHz.min)}–{formatFrequency(s().viewport!.frequencyHz.max)}
              </span>
            </Show>
            <span class="technical-value" data-testid={`${props.kind}-cursor`}>
              Cursor{' '}
              {s().cursor
                ? `${s().cursor!.timeSeconds.toFixed(2)} s${isSpectrogram && s().cursor!.frequencyHz !== undefined ? ` · ${formatFrequency(s().cursor!.frequencyHz!)}` : ''}`
                : '—'}
            </span>
            <span class="technical-value" data-testid={`${props.kind}-selection`}>
              Selection{' '}
              {selection()
                ? `${selection()!.timeSeconds.min.toFixed(2)}–${selection()!.timeSeconds.max.toFixed(2)} s${isSpectrogram && selection()!.frequencyHz ? ` · ${formatFrequency(selection()!.frequencyHz!.min)}–${formatFrequency(selection()!.frequencyHz!.max)}` : ''}`
                : '—'}
            </span>
            <Button
              controlSize="sm"
              variant="ghost"
              disabled={!selection()}
              onClick={() => c().updateSelection({ type: 'clear' })}
            >
              Clear selection
            </Button>
          </div>
        </Show>
        <PlayerControls embedded selection={committedSelection()} />
      </section>
    </div>
  );
}

export function StandalonePlayer(props: { kind: PlotKind }) {
  const controller = createController();
  if (props.kind === 'spectrogram') controller.setColorMap('grayscale');
  const player = createPlayer();
  const disconnect = connectPlayer(player, controller, { followPlayback: true, followSelection: true });
  onCleanup(() => {
    disconnect();
    player.dispose();
    controller.dispose();
  });
  return (
    <SpectralProvider controller={controller}>
      <PlayerProvider player={player}>
        <PlayerDemo kind={props.kind} />
      </PlayerProvider>
    </SpectralProvider>
  );
}
