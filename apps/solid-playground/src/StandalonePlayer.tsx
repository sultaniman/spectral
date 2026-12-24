/** Compose standalone waveform and spectrogram player demonstrations. */
import { createSignal, For, onSettled, Show, untrack } from 'solid-js';
import { createController } from '@spectral/controller';
import { createPlayer, connectPlayer } from '@spectral/player';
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
import { defaultSpectrogramPlan } from '@spectral/playground-shared/demo-audio';
import { createSourceSession } from '@spectral/playground-shared/source-session';
import {
  analysisStatus,
  channelLabel,
  formatFrequency,
  paletteGradient,
  sameSelection,
  displayControls,
  selectWorkspaceLayout,
  setDisplayRange,
  setFrequencyScale,
  sourceChannelCount,
} from '@spectral/playground-shared/workspace';
import { PlayerControls } from './PlayerControls.js';
import { PlotNavigation } from './PlotNavigation.js';
import { useStudioHeader } from './studio-layout.js';
import {
  waveformPresetOptions,
  waveformPresets,
  type WaveformPreset,
} from './waveform-presets.js';
import styles from './standalone.module.css';
import workspaceStyles from '@spectral/playground-shared/workspace.module.css';

type PlotKind = 'waveform' | 'spectrogram';

/** Create the route-local source session and plot controls using the provided player and controller. */
function PlayerDemo(props: { kind: PlotKind }) {
  const kind = untrack(() => props.kind);
  const c = useSpectralController();
  const p = usePlayer();
  const s = createSpectralSelector(selectWorkspaceLayout, sameSelection);
  const selectionPreview = createSpectralSelector(
    (snapshot) => snapshot.selectionPreview,
  );
  const selections = createSpectralSelector((snapshot) => snapshot.selections);
  const cursor = createSpectralSelector((snapshot) => snapshot.cursor);
  const viewport = createSpectralSelector((snapshot) => snapshot.viewport);
  const isSpectrogram = () => kind === 'spectrogram';
  const plotLabel = () => (isSpectrogram() ? 'Spectrogram' : 'Waveform');
  const [viewerError, setError] = createSignal('');
  const [showPlot, setShowPlot] = createSignal(true);
  const [showTimeAxis, setShowTimeAxis] = createSignal(isSpectrogram);
  const [showVerticalAxis, setShowVerticalAxis] = createSignal(isSpectrogram);
  const [showLegend, setShowLegend] = createSignal(true);
  const [panMode, setPanMode] = createSignal(false);
  const [selectionMode, setSelectionMode] = createSignal<'time' | 'time-frequency'>(
    'time-frequency',
  );
  const [preset, setPreset] = createSignal<WaveformPreset>('square');
  const channels = () => sourceChannelCount(s());
  const range = () => s().timeRange;
  const selection = () => selectionPreview() ?? selections().at(-1);
  const committedSelection = () => selections().at(-1)?.timeSeconds;
  const controls = () => displayControls(s().display, 'grayscale', true);
  const intensityRange = () => controls().range;
  const dynamicRange = () => controls().dynamicRange;
  const frequencyScale = () => controls().scale;
  const palette = () => controls().palette;
  const analysisError = () => {
    const analysis = s().analysis;
    return analysis.status === 'error'
      ? analysis.error instanceof Error
        ? analysis.error.message
        : String(analysis.error)
      : '';
  };
  const sourceSession = createSourceSession({
    controller: c(),
    player: p(),
    mode: kind,
    ...(isSpectrogram()
      ? {
          viewportOptions: (source) => {
            const scale = frequencyScale();
            const duration = source.frameCount / source.sampleRate;
            return {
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
            };
          },
        }
      : {}),
  });
  const [sourceState, setSourceState] = createSignal(sourceSession.getSnapshot());
  const fileName = () => sourceState().fileName;
  const opening = () => sourceState().isOpening;
  const error = () => viewerError() || sourceState().error;
  const status = () => analysisStatus(s().analysis, opening());

  /** Clear viewer errors before restoring the shared sample. */
  function loadSample() {
    setError('');
    sourceSession.loadSample();
  }

  /** Clear viewer errors and delegate local decoding to the source session. */
  function openFile(file: File) {
    setError('');
    return sourceSession.openFile(file);
  }

  function openUrl(url: string) {
    setError('');
    return sourceSession.openUrl(url);
  }

  onSettled(() => {
    const unsubscribeSource = sourceSession.subscribe(() =>
      setSourceState(sourceSession.getSnapshot()),
    );
    loadSample();

    return () => {
      unsubscribeSource();
      sourceSession.dispose();
    };
  });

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
    get opening() {
      return opening();
    },
    onLoadSample: loadSample,
    onOpenFile: openFile,
    onOpenUrl: openUrl,
  });

  return (
    <div class={`player-demo-content ${styles.content}`}>
      <div class={`player-demo-heading ${styles.heading}`}>
        <h2>Player &amp; {kind}</h2>
        <Show when={opening() || isSpectrogram()}>
          <span
            class="analysis-indicator"
            data-status={status().status}
            role="status"
            data-testid={
              isSpectrogram() ? 'spectrogram-analysis-status' : 'analysis-indicator'
            }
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
        class={`plot-player ${styles.plotPlayer}`}
        aria-label={`${plotLabel()} player`}
        data-spectral-busy={opening() ? '' : undefined}
        aria-busy={opening() ? 'true' : undefined}
      >
        <div class={`plot-player-toolbar ${styles.toolbar}`}>
          <label class="checkbox-row">
            <Checkbox
              checked={showPlot()}
              onChange={(event) => setShowPlot(event.currentTarget.checked)}
            />
            {plotLabel()}
          </label>
          <Show when={showPlot()}>
            <div class={`plot-player-options ${styles.options}`}>
              <label>
                Channel
                <Select
                  aria-label="Channel"
                  controlSize="sm"
                  value={String(s().channelIndex ?? 0)}
                  disabled={channels() <= 1}
                  onChange={(event) =>
                    c().setChannelIndex(Number(event.currentTarget.value))
                  }
                >
                  <For
                    each={Array.from(
                      { length: Math.max(1, channels()) },
                      (_, index) => index,
                    )}
                  >
                    {(index) => (
                      <option value={index}>
                        {channelLabel(index, Math.max(1, channels()))}
                      </option>
                    )}
                  </For>
                </Select>
              </label>
              <Show
                when={isSpectrogram()}
                fallback={
                  <label>
                    Waveform style
                    <Select
                      value={preset()}
                      controlSize="sm"
                      onChange={(event) =>
                        setPreset(event.currentTarget.value as WaveformPreset)
                      }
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
                    onChange={(event) =>
                      setFrequencyScale(
                        c(),
                        event.currentTarget.value as 'linear' | 'log',
                      )
                    }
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
                      c().setColorMap(
                        event.currentTarget.value as 'viridis' | 'magma' | 'grayscale',
                      )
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
                    onChange={(event) =>
                      setSelectionMode(
                        event.currentTarget.value as 'time' | 'time-frequency',
                      )
                    }
                  >
                    <option value="time-frequency">Time &amp; frequency</option>
                    <option value="time">Time</option>
                  </Select>
                </label>
              </Show>
              <label class="checkbox-row">
                <Checkbox
                  checked={showTimeAxis()}
                  onChange={(event) => setShowTimeAxis(event.currentTarget.checked)}
                />
                Time axis
              </label>
              <label class="checkbox-row">
                <Checkbox
                  checked={showVerticalAxis()}
                  onChange={(event) => setShowVerticalAxis(event.currentTarget.checked)}
                />
                {isSpectrogram() ? 'Frequency axis' : 'Amplitude axis'}
              </label>
              <Show when={isSpectrogram()}>
                <label class="checkbox-row">
                  <Checkbox
                    checked={showLegend()}
                    onChange={(event) => setShowLegend(event.currentTarget.checked)}
                  />
                  Color legend
                </label>
              </Show>
            </div>
            <PlotNavigation
              class={`plot-player-navigation ${styles.navigation}`}
              frequency={isSpectrogram()}
              panMode={panMode()}
              onPanModeChange={setPanMode}
            />
          </Show>
        </div>
        <Show when={showPlot()}>
          <Show when={isSpectrogram()}>
            <div class={`spectrogram-display-controls ${styles.displayControls}`}>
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
          <div class={`plot-player-surface ${styles.surface}`}>
            <Show
              when={isSpectrogram()}
              fallback={
                <WaveformViewer
                  class={`plot-host waveform-host player-demo-waveform ${workspaceStyles.plotHost} ${workspaceStyles.waveformHost} ${styles.waveform}`}
                  axes={{ time: showTimeAxis(), vertical: showVerticalAxis() }}
                  dragMode={panMode() ? 'pan' : 'select'}
                  wheelZoom
                  waveformStyle={waveformPresets[preset()]}
                  onError={(cause) =>
                    setError(
                      cause instanceof Error ? cause.message : 'Waveform viewer error',
                    )
                  }
                />
              }
            >
              <SpectrogramViewer
                class={`plot-host spectrogram-host player-demo-spectrogram ${workspaceStyles.plotHost} ${workspaceStyles.spectrogramHost} ${styles.spectrogram}`}
                axes={{ time: showTimeAxis(), vertical: showVerticalAxis() }}
                dragMode={panMode() ? 'pan' : 'select'}
                wheelZoom
                selectionMode={selectionMode()}
                onError={(cause) =>
                  setError(
                    cause instanceof Error ? cause.message : 'Spectrogram viewer error',
                  )
                }
              />
            </Show>
          </div>
          <div class={`plot-player-readout ${styles.readout}`}>
            <span class="technical-value" data-testid={`${kind}-window`}>
              {range() ? `${range()!.min.toFixed(2)}–${range()!.max.toFixed(2)} s` : '—'}
            </span>
            <Show when={isSpectrogram() && viewport()?.frequencyHz}>
              <span class="technical-value" data-testid="spectrogram-frequency-window">
                {formatFrequency(viewport()!.frequencyHz.min)}–
                {formatFrequency(viewport()!.frequencyHz.max)}
              </span>
            </Show>
            <span class="technical-value" data-testid={`${kind}-cursor`}>
              Cursor{' '}
              {cursor()
                ? `${cursor()!.timeSeconds.toFixed(2)} s${isSpectrogram() && cursor()!.frequencyHz !== undefined ? ` · ${formatFrequency(cursor()!.frequencyHz!)}` : ''}`
                : '—'}
            </span>
            <span class="technical-value" data-testid={`${kind}-selection`}>
              Selection{' '}
              {selection()
                ? `${selection()!.timeSeconds.min.toFixed(2)}–${selection()!.timeSeconds.max.toFixed(2)} s${isSpectrogram() && selection()!.frequencyHz ? ` · ${formatFrequency(selection()!.frequencyHz!.min)}–${formatFrequency(selection()!.frequencyHz!.max)}` : ''}`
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

/** Mount a standalone player with either a waveform or spectrogram. */
export function StandalonePlayer(props: { kind: PlotKind }) {
  const kind = untrack(() => props.kind);
  const controller = createController();
  const player = createPlayer();
  const disconnect = connectPlayer(player, controller, {
    followPlayback: true,
    followSelection: true,
  });
  onSettled(() => {
    if (kind === 'spectrogram') controller.setColorMap('grayscale');

    return () => {
      disconnect();
      player.dispose();
      controller.dispose();
    };
  });
  return (
    <SpectralProvider controller={controller}>
      <PlayerProvider player={player}>
        <PlayerDemo kind={kind} />
      </PlayerProvider>
    </SpectralProvider>
  );
}
