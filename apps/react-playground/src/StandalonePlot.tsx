/** Render the optional plot and the display controls for a standalone player. */
import { useState } from 'react';
import {
  Button,
  Checkbox,
  PlotNavigation,
  RangeSlider,
  Select,
  SpectrogramViewer,
  WaveformViewer,
  useSpectralController,
  useSpectralSelector,
} from '@spectrals/react';
import {
  channelLabel,
  displayControls,
  dynamicRangeSlider,
  formatFrequency,
  paletteGradient,
  sameSelection,
  selectReadout,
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

type PlotKind = 'waveform' | 'spectrogram';
type SelectionMode = 'time' | 'time-frequency';

export function StandalonePlot({
  kind,
  onError,
}: {
  kind: PlotKind;
  onError: (cause: unknown) => void;
}) {
  const controller = useSpectralController();
  const snapshot = useSpectralSelector(selectWorkspaceLayout, sameSelection);
  const isSpectrogram = kind === 'spectrogram';
  const label = isSpectrogram ? 'Spectrogram' : 'Waveform';
  const channels = Math.max(1, sourceChannelCount(snapshot));
  const [showPlot, setShowPlot] = useState(true);
  const [timeAxis, setTimeAxis] = useState(isSpectrogram);
  const [verticalAxis, setVerticalAxis] = useState(isSpectrogram);
  const [legend, setLegend] = useState(true);
  const [panMode, setPanMode] = useState(false);
  const [selectionMode, setSelectionMode] = useState<SelectionMode>('time-frequency');
  const [preset, setPreset] = useState<WaveformPreset>('square');

  const viewerOptions = {
    axes: { time: timeAxis, vertical: verticalAxis },
    dragMode: panMode ? 'pan' : 'select',
    wheelZoom: true,
    onError,
  } as const;

  return (
    <>
      <div className={`plot-player-toolbar ${styles.toolbar}`}>
        <label className="checkbox-row">
          <Checkbox
            checked={showPlot}
            onChange={(event) => setShowPlot(event.currentTarget.checked)}
          />
          {label}
        </label>
        {showPlot && (
          <>
            <div className={`plot-player-options ${styles.options}`}>
              <label>
                Channel
                <Select
                  aria-label="Channel"
                  controlSize="sm"
                  value={snapshot.channelIndex ?? 0}
                  disabled={channels <= 1}
                  onChange={(event) =>
                    controller.setChannelIndex(Number(event.currentTarget.value))
                  }
                >
                  {Array.from({ length: channels }, (_, index) => (
                    <option key={index} value={index}>
                      {channelLabel(index, channels)}
                    </option>
                  ))}
                </Select>
              </label>
              {isSpectrogram ? (
                <SpectrogramOptions
                  selectionMode={selectionMode}
                  onSelectionMode={setSelectionMode}
                />
              ) : (
                <label>
                  Waveform style
                  <Select
                    value={preset}
                    controlSize="sm"
                    onChange={(event) =>
                      setPreset(event.currentTarget.value as WaveformPreset)
                    }
                  >
                    {waveformPresetOptions.map(({ value, label }) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
              <label className="checkbox-row">
                <Checkbox
                  checked={timeAxis}
                  onChange={(event) => setTimeAxis(event.currentTarget.checked)}
                />
                Time axis
              </label>
              <label className="checkbox-row">
                <Checkbox
                  checked={verticalAxis}
                  onChange={(event) => setVerticalAxis(event.currentTarget.checked)}
                />
                {isSpectrogram ? 'Frequency axis' : 'Amplitude axis'}
              </label>
              {isSpectrogram && (
                <label className="checkbox-row">
                  <Checkbox
                    checked={legend}
                    onChange={(event) => setLegend(event.currentTarget.checked)}
                  />
                  Color legend
                </label>
              )}
            </div>
            <PlotNavigation
              className={`plot-player-navigation ${styles.navigation}`}
              frequency={isSpectrogram}
              panMode={panMode}
              onPanModeChange={setPanMode}
            />
          </>
        )}
      </div>
      {showPlot && (
        <>
          {isSpectrogram && <SpectrogramRange showLegend={legend} />}
          <div className={`plot-player-surface ${styles.surface}`}>
            {isSpectrogram ? (
              <SpectrogramViewer
                {...viewerOptions}
                className={`plot-host spectrogram-host player-demo-spectrogram ${workspaceStyles.plotHost} ${workspaceStyles.spectrogramHost} ${styles.spectrogram}`}
                selectionMode={selectionMode}
              />
            ) : (
              <WaveformViewer
                {...viewerOptions}
                className={`plot-host waveform-host player-demo-waveform ${workspaceStyles.plotHost} ${workspaceStyles.waveformHost} ${styles.waveform}`}
                waveformStyle={waveformPresets[preset]}
              />
            )}
          </div>
          <PlotReadout kind={kind} />
        </>
      )}
    </>
  );
}

function SpectrogramOptions({
  selectionMode,
  onSelectionMode,
}: {
  selectionMode: SelectionMode;
  onSelectionMode: (mode: SelectionMode) => void;
}) {
  const controller = useSpectralController();
  const snapshot = useSpectralSelector(selectWorkspaceLayout, sameSelection);
  const { scale, palette } = displayControls(snapshot.display, 'grayscale', true);

  return (
    <>
      <label>
        Frequency scale
        <Select
          controlSize="sm"
          value={scale}
          disabled={!snapshot.viewportModel}
          onChange={(event) =>
            setFrequencyScale(controller, event.currentTarget.value as 'linear' | 'log')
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
          value={palette}
          onChange={(event) =>
            controller.setColorMap(
              event.currentTarget.value as 'grayscale' | 'viridis' | 'magma',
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
          value={selectionMode}
          onChange={(event) =>
            onSelectionMode(event.currentTarget.value as SelectionMode)
          }
        >
          <option value="time-frequency">Time &amp; frequency</option>
          <option value="time">Time</option>
        </Select>
      </label>
    </>
  );
}

function SpectrogramRange({ showLegend }: { showLegend: boolean }) {
  const controller = useSpectralController();
  const display = useSpectralSelector((snapshot) => snapshot.display);
  const { range, dynamicRange, dynamicRangeSliderValue } = displayControls(
    display,
    'grayscale',
  );
  const label = `${dynamicRange.toFixed(0)} dB`;

  return (
    <div className={`spectrogram-display-controls ${styles.displayControls}`}>
      <span className="technical-value">Dynamic range</span>
      <RangeSlider
        aria-label="Dynamic range"
        {...dynamicRangeSlider}
        disabled={!range}
        value={dynamicRangeSliderValue}
        valueText={label}
        onValueChange={(value) => setDisplayRange(controller, value)}
      />
      <span className="technical-value">{label}</span>
      {showLegend && range && (
        <div className="color-legend">
          <span>{range.min.toFixed(0)} dB</span>
          <i style={{ background: paletteGradient({ display }) }} />
          <span>{range.max.toFixed(0)} dB</span>
        </div>
      )}
    </div>
  );
}

function PlotReadout({ kind }: { kind: PlotKind }) {
  const controller = useSpectralController();
  const { timeRange, cursor, selectionPreview, selections } = useSpectralSelector(
    selectReadout,
    sameSelection,
  );
  const viewport = useSpectralSelector((snapshot) => snapshot.viewport);
  const selection = selectionPreview ?? selections.at(-1);
  const cursorFrequency = kind === 'spectrogram' ? cursor?.frequencyHz : undefined;
  const selectedFrequency = kind === 'spectrogram' ? selection?.frequencyHz : undefined;
  const selectedTime = selection?.timeSeconds;

  return (
    <div className={`plot-player-readout ${styles.readout}`}>
      <span className="technical-value" data-testid={`${kind}-window`}>
        {timeRange ? `${timeRange.min.toFixed(2)}–${timeRange.max.toFixed(2)} s` : '—'}
      </span>
      {kind === 'spectrogram' && viewport && (
        <span className="technical-value" data-testid="spectrogram-frequency-window">
          {formatFrequency(viewport.frequencyHz.min)}–
          {formatFrequency(viewport.frequencyHz.max)}
        </span>
      )}
      <span className="technical-value" data-testid={`${kind}-cursor`}>
        Cursor {cursor ? `${cursor.timeSeconds.toFixed(2)} s` : '—'}
        {cursorFrequency !== undefined && ` · ${formatFrequency(cursorFrequency)}`}
      </span>
      <span className="technical-value" data-testid={`${kind}-selection`}>
        Selection{' '}
        {selectedTime
          ? `${selectedTime.min.toFixed(2)}–${selectedTime.max.toFixed(2)} s`
          : '—'}
        {selectedFrequency &&
          ` · ${formatFrequency(selectedFrequency.min)}–${formatFrequency(selectedFrequency.max)}`}
      </span>
      <Button
        controlSize="sm"
        variant="ghost"
        disabled={!selection}
        onClick={() => controller.updateSelection({ type: 'clear' })}
      >
        Clear selection
      </Button>
    </div>
  );
}
