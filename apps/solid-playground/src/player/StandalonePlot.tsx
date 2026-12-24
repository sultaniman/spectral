/** Render the optional plot and the display controls for a standalone player. */
import { createMemo, createSignal, For, Show, untrack } from 'solid-js';
import {
  Button,
  Checkbox,
  RangeSlider,
  Select,
  SpectrogramViewer,
  WaveformViewer,
  createSpectralSelector,
  PlotNavigation,
  useSpectralController,
} from '@spectrals/solid';
import {
  selectStandaloneReadout,
  standaloneReadout,
  type StandalonePlotKind,
} from '@spectrals/playground-shared/standalone-player';
import {
  channelLabel,
  dynamicRangeSlider,
  paletteGradient,
  sameSelection,
  displayControls,
  selectWorkspaceLayout,
  setDisplayRange,
  setFrequencyScale,
  sourceChannelCount,
} from '@spectrals/playground-shared/workspace';
import {
  waveformPresetOptions,
  waveformPresets,
  type WaveformPreset,
} from '@spectrals/playground-shared/waveform-presets';
import styles from '@spectrals/playground-shared/standalone.module.css';
import workspaceStyles from '@spectrals/playground-shared/workspace.module.css';

type SelectionMode = 'time' | 'time-frequency';

export function StandalonePlot(props: {
  kind: StandalonePlotKind;
  onError: (cause: unknown) => void;
}) {
  const kind = untrack(() => props.kind);
  const c = useSpectralController();
  const s = createSpectralSelector(selectWorkspaceLayout, sameSelection);
  const isSpectrogram = () => kind === 'spectrogram';
  const plotLabel = () => (isSpectrogram() ? 'Spectrogram' : 'Waveform');
  const [showPlot, setShowPlot] = createSignal(true);
  const [showTimeAxis, setShowTimeAxis] = createSignal(isSpectrogram);
  const [showVerticalAxis, setShowVerticalAxis] = createSignal(isSpectrogram);
  const [showLegend, setShowLegend] = createSignal(true);
  const [panMode, setPanMode] = createSignal(false);
  const [selectionMode, setSelectionMode] = createSignal<SelectionMode>('time-frequency');
  const [preset, setPreset] = createSignal<WaveformPreset>('square');
  const channels = () => Math.max(1, sourceChannelCount(s()));

  return (
    <>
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
                <For each={Array.from({ length: channels() }, (_, index) => index)}>
                  {(index) => (
                    <option value={index}>{channelLabel(index, channels())}</option>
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
              <SpectrogramOptions
                selectionMode={selectionMode()}
                onSelectionMode={setSelectionMode}
              />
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
          <SpectrogramRange showLegend={showLegend()} />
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
                onError={props.onError}
              />
            }
          >
            <SpectrogramViewer
              class={`plot-host spectrogram-host player-demo-spectrogram ${workspaceStyles.plotHost} ${workspaceStyles.spectrogramHost} ${styles.spectrogram}`}
              axes={{ time: showTimeAxis(), vertical: showVerticalAxis() }}
              dragMode={panMode() ? 'pan' : 'select'}
              wheelZoom
              selectionMode={selectionMode()}
              onError={props.onError}
            />
          </Show>
        </div>
        <PlotReadout kind={kind} />
      </Show>
    </>
  );
}

function SpectrogramOptions(props: {
  selectionMode: SelectionMode;
  onSelectionMode: (mode: SelectionMode) => void;
}) {
  const c = useSpectralController();
  const s = createSpectralSelector(selectWorkspaceLayout, sameSelection);
  const controls = createMemo(() => displayControls(s().display, 'grayscale', true));
  const frequencyScale = () => controls().scale;
  const palette = () => controls().palette;

  return (
    <>
      <label>
        Frequency scale
        <Select
          controlSize="sm"
          value={frequencyScale()}
          disabled={!s().viewportModel}
          onChange={(event) =>
            setFrequencyScale(c(), event.currentTarget.value as 'linear' | 'log')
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
          value={props.selectionMode}
          onChange={(event) =>
            props.onSelectionMode(event.currentTarget.value as SelectionMode)
          }
        >
          <option value="time-frequency">Time &amp; frequency</option>
          <option value="time">Time</option>
        </Select>
      </label>
    </>
  );
}

function SpectrogramRange(props: { showLegend: boolean }) {
  const c = useSpectralController();
  const display = createSpectralSelector((snapshot) => snapshot.display);
  const controls = createMemo(() => displayControls(display(), 'grayscale'));
  const intensityRange = () => controls().range;
  const dynamicRange = () => controls().dynamicRange;

  return (
    <div class={`spectrogram-display-controls ${styles.displayControls}`}>
      <span class="technical-value">Dynamic range</span>
      <RangeSlider
        aria-label="Dynamic range"
        {...dynamicRangeSlider}
        value={controls().dynamicRangeSliderValue}
        valueText={`${dynamicRange().toFixed(0)} dB`}
        disabled={!intensityRange()}
        onValueChange={(value) => setDisplayRange(c(), value)}
      />
      <span class="technical-value">{dynamicRange().toFixed(0)} dB</span>
      <Show when={props.showLegend && intensityRange()}>
        <div class="color-legend">
          <span>{intensityRange()!.min.toFixed(0)} dB</span>
          <i style={{ background: paletteGradient({ display: display() }) }} />
          <span>{intensityRange()!.max.toFixed(0)} dB</span>
        </div>
      </Show>
    </div>
  );
}

function PlotReadout(props: { kind: StandalonePlotKind }) {
  const controller = useSpectralController();
  const snapshot = createSpectralSelector(selectStandaloneReadout, sameSelection);
  const readout = createMemo(() => standaloneReadout(snapshot(), props.kind));

  return (
    <div class={`plot-player-readout ${styles.readout}`}>
      <span class="technical-value" data-testid={`${props.kind}-window`}>
        {readout().time}
      </span>
      <Show when={readout().frequency}>
        <span class="technical-value" data-testid="spectrogram-frequency-window">
          {readout().frequency}
        </span>
      </Show>
      <span class="technical-value" data-testid={`${props.kind}-cursor`}>
        Cursor {readout().cursor}
      </span>
      <span class="technical-value" data-testid={`${props.kind}-selection`}>
        Selection {readout().selection}
      </span>
      <Button
        controlSize="sm"
        variant="ghost"
        disabled={!readout().hasSelection}
        onClick={() => controller().updateSelection({ type: 'clear' })}
      >
        Clear selection
      </Button>
    </div>
  );
}
