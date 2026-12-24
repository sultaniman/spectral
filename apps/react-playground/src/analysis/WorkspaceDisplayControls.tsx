import {
  Checkbox,
  RangeSlider,
  Select,
  useSpectralController,
  useSpectralSelector,
} from '@spectrals/react';
import {
  channelLabel,
  displayChannelCount,
  displayControls,
  dynamicRangeSlider,
  sameSelection,
  scaleVisibilityOptions,
  selectWorkspaceLayout,
  setDisplayRange,
  setFrequencyScale,
  type WorkspacePlotSettings,
} from '@spectrals/playground-shared/workspace';
import {
  waveformPresetOptions,
  type WaveformPreset,
} from '@spectrals/playground-shared/waveform-presets';
import inspectorStyles from '@spectrals/playground-shared/inspector.module.css';

interface WorkspaceDisplayControlsProps {
  plots: WorkspacePlotSettings;
  comparison: boolean;
  onPlotsChange: (patch: Partial<WorkspacePlotSettings>) => void;
}

/** Change plot visibility and the controller's display settings from the inspector. */
export function WorkspaceDisplayControls({
  plots,
  comparison,
  onPlotsChange,
}: WorkspaceDisplayControlsProps) {
  const c = useSpectralController();
  const s = useSpectralSelector(selectWorkspaceLayout, sameSelection);
  const channels = displayChannelCount(s);
  const {
    range: intensityRange,
    dynamicRange,
    dynamicRangeSliderValue,
    palette,
    scale,
  } = displayControls(s.display, 'viridis');

  return (
    <section
      className={`inspector-section display-section ${inspectorStyles.inspectorSection}`}
    >
      <div className={`panel-header ${inspectorStyles.panelHeader}`}>
        <h2>Display</h2>
      </div>
      <div
        className={`control-row view-checkboxes ${inspectorStyles.controlRow} ${inspectorStyles.viewCheckboxes}`}
      >
        <label className="checkbox-row">
          <Checkbox
            aria-label="Built-in plots"
            checked={plots.builtins}
            onChange={(event) => onPlotsChange({ builtins: event.target.checked })}
          />
          Plots
        </label>
        <label className="checkbox-row">
          <Checkbox
            checked={plots.waveform}
            onChange={(event) => onPlotsChange({ waveform: event.target.checked })}
          />
          Waveform
        </label>
        <label className="checkbox-row">
          <Checkbox
            checked={plots.spectrogram}
            onChange={(event) => onPlotsChange({ spectrogram: event.target.checked })}
          />
          Spectrogram
        </label>
      </div>
      <fieldset className={`scale-visibility ${inspectorStyles.scaleVisibility}`}>
        <legend>Scales</legend>
        {scaleVisibilityOptions.map(({ key, label }) => (
          <label key={key} className="checkbox-row">
            <Checkbox
              checked={plots.scales[key]}
              onChange={(event) =>
                onPlotsChange({
                  scales: { ...plots.scales, [key]: event.target.checked },
                })
              }
            />
            {label}
          </label>
        ))}
      </fieldset>
      <label className={`control-row ${inspectorStyles.controlRow}`}>
        <span>{comparison ? 'Inspect channel' : 'Channel'}</span>
        <Select
          controlSize="sm"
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
        </Select>
      </label>
      <label className={`control-row ${inspectorStyles.controlRow}`}>
        <span>Waveform style</span>
        <Select
          controlSize="sm"
          value={plots.waveformPreset}
          onChange={(event) =>
            onPlotsChange({ waveformPreset: event.currentTarget.value as WaveformPreset })
          }
        >
          {waveformPresetOptions.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </label>
      <label className={`control-row ${inspectorStyles.controlRow}`}>
        <span>Frequency scale</span>
        <Select
          controlSize="sm"
          value={scale}
          disabled={!s.viewportModel}
          onChange={(event) =>
            setFrequencyScale(c, event.target.value as 'linear' | 'log')
          }
        >
          <option value="linear">Linear</option>
          <option value="log">Logarithmic</option>
        </Select>
      </label>
      <label className={`control-row ${inspectorStyles.controlRow}`}>
        <span>Palette</span>
        <Select
          controlSize="sm"
          value={palette}
          onChange={(event) =>
            c.setColorMap(event.target.value as 'viridis' | 'magma' | 'grayscale')
          }
        >
          <option value="viridis">Viridis</option>
          <option value="magma">Magma</option>
          <option value="grayscale">Grayscale</option>
        </Select>
      </label>
      <div className={`range-field ${inspectorStyles.rangeField}`}>
        <span className={`range-label ${inspectorStyles.rangeLabel}`}>
          <span>Dynamic range</span>
          <strong>{dynamicRange.toFixed(0)} dB</strong>
        </span>
        <RangeSlider
          aria-label="Dynamic range"
          {...dynamicRangeSlider}
          value={dynamicRangeSliderValue}
          valueText={`${dynamicRange.toFixed(0)} dB`}
          disabled={!intensityRange}
          onValueChange={(value) => setDisplayRange(c, value)}
        />
        <span className={`range-label ${inspectorStyles.rangeLabel}`}>
          <span>{dynamicRangeSlider.min} dB</span>
          <span>{dynamicRangeSlider.max} dB</span>
        </span>
      </div>
    </section>
  );
}
