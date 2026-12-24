import { createMemo, For } from 'solid-js';
import {
  Checkbox,
  RangeSlider,
  Select,
  useSpectralController,
  createSpectralSelector,
} from '@spectrals/solid';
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
export function WorkspaceDisplayControls(props: WorkspaceDisplayControlsProps) {
  const c = useSpectralController();
  const s = createSpectralSelector(selectWorkspaceLayout, sameSelection);
  const channels = () => displayChannelCount(s());
  const controls = createMemo(() => displayControls(s().display, 'viridis'));
  const intensityRange = () => controls().range;
  const dynamicRange = () => controls().dynamicRange;
  const palette = () => controls().palette;
  const scale = () => controls().scale;

  return (
    <section
      class={`inspector-section display-section ${inspectorStyles.inspectorSection}`}
    >
      <div class={`panel-header ${inspectorStyles.panelHeader}`}>
        <h2>Display</h2>
      </div>
      <div
        class={`control-row view-checkboxes ${inspectorStyles.controlRow} ${inspectorStyles.viewCheckboxes}`}
      >
        <label class="checkbox-row">
          <Checkbox
            aria-label="Built-in plots"
            checked={props.plots.builtins}
            onChange={(event) =>
              props.onPlotsChange({ builtins: event.currentTarget.checked })
            }
          />
          Plots
        </label>
        <label class="checkbox-row">
          <Checkbox
            checked={props.plots.waveform}
            onChange={(event) =>
              props.onPlotsChange({ waveform: event.currentTarget.checked })
            }
          />
          Waveform
        </label>
        <label class="checkbox-row">
          <Checkbox
            checked={props.plots.spectrogram}
            onChange={(event) =>
              props.onPlotsChange({ spectrogram: event.currentTarget.checked })
            }
          />
          Spectrogram
        </label>
      </div>
      <fieldset class={`scale-visibility ${inspectorStyles.scaleVisibility}`}>
        <legend>Scales</legend>
        <For each={scaleVisibilityOptions}>
          {({ key, label }) => (
            <label class="checkbox-row">
              <Checkbox
                checked={props.plots.scales[key]}
                onChange={(event) =>
                  props.onPlotsChange({
                    scales: { ...props.plots.scales, [key]: event.currentTarget.checked },
                  })
                }
              />
              {label}
            </label>
          )}
        </For>
      </fieldset>
      <label class={`control-row ${inspectorStyles.controlRow}`}>
        <span>{props.comparison ? 'Inspect channel' : 'Channel'}</span>
        <Select
          controlSize="sm"
          aria-label="Channel"
          value={String(s().channelIndex ?? 0)}
          disabled={channels() <= 1}
          onChange={(event) => c().setChannelIndex(Number(event.currentTarget.value))}
        >
          <For
            each={Array.from({ length: Math.max(1, channels()) }, (_, index) => index)}
          >
            {(index) => (
              <option value={index}>
                {channelLabel(index, Math.max(1, channels()))}
              </option>
            )}
          </For>
        </Select>
      </label>
      <label class={`control-row ${inspectorStyles.controlRow}`}>
        <span>Waveform style</span>
        <Select
          controlSize="sm"
          value={props.plots.waveformPreset}
          onChange={(event) =>
            props.onPlotsChange({
              waveformPreset: event.currentTarget.value as WaveformPreset,
            })
          }
        >
          <For each={waveformPresetOptions}>
            {({ value, label }) => <option value={value}>{label}</option>}
          </For>
        </Select>
      </label>
      <label class={`control-row ${inspectorStyles.controlRow}`}>
        <span>Frequency scale</span>
        <Select
          controlSize="sm"
          value={scale()}
          disabled={!s().viewportModel}
          onChange={(event) =>
            setFrequencyScale(c(), event.currentTarget.value as 'linear' | 'log')
          }
        >
          <option value="linear">Linear</option>
          <option value="log">Logarithmic</option>
        </Select>
      </label>
      <label class={`control-row ${inspectorStyles.controlRow}`}>
        <span>Palette</span>
        <Select
          controlSize="sm"
          value={palette()}
          onChange={(event) =>
            c().setColorMap(
              event.currentTarget.value as 'viridis' | 'magma' | 'grayscale',
            )
          }
        >
          <option value="viridis">Viridis</option>
          <option value="magma">Magma</option>
          <option value="grayscale">Grayscale</option>
        </Select>
      </label>
      <div class={`range-field ${inspectorStyles.rangeField}`}>
        <span class={`range-label ${inspectorStyles.rangeLabel}`}>
          <span>Dynamic range</span>
          <strong>{dynamicRange().toFixed(0)} dB</strong>
        </span>
        <RangeSlider
          aria-label="Dynamic range"
          {...dynamicRangeSlider}
          value={controls().dynamicRangeSliderValue}
          valueText={`${dynamicRange().toFixed(0)} dB`}
          disabled={!intensityRange()}
          onValueChange={(value) => setDisplayRange(c(), value)}
        />
        <span class={`range-label ${inspectorStyles.rangeLabel}`}>
          <span>{dynamicRangeSlider.min} dB</span>
          <span>{dynamicRangeSlider.max} dB</span>
        </span>
      </div>
    </section>
  );
}
