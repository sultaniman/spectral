import { createMemo, For, Show } from 'solid-js';
import {
  RangeSlider,
  createSpectralSelector,
  useSpectralController,
} from '@spectrals/solid';
import {
  channelLabel,
  displayChannelCount,
  formatFrequency,
  sameSelection,
  selectSpectrumInspector,
  spectrumChart,
  spectrumProfile,
} from '@spectrals/playground-shared/workspace';
import inspectorStyles from '@spectrals/playground-shared/inspector.module.css';

/** Render a frequency profile at the current cursor or viewport midpoint. */
export function SpectrumInspector(props: { showFrequencyAxis: boolean }) {
  const s = createSpectralSelector(selectSpectrumInspector, sameSelection);
  const c = useSpectralController();
  const profile = createMemo(() => spectrumProfile(s()));
  const range = () => s().timeRange;
  const channels = () => displayChannelCount(s());

  return (
    <section
      class={`inspector-section spectrum-section ${inspectorStyles.inspectorSection} ${inspectorStyles.spectrumSection}`}
    >
      <div class={`panel-header ${inspectorStyles.panelHeader}`}>
        <h2>Spectrum</h2>
        <span class="technical-value">{profile().time.toFixed(2)} s</span>
      </div>
      <div class={`spectrum-chart ${inspectorStyles.spectrumChart}`}>
        <Show
          when={profile().values.length}
          fallback={<p class="empty">Spectrum unavailable</p>}
        >
          <svg
            class={`custom-chart ${inspectorStyles.customChart}`}
            data-testid="custom-spectrum"
            role="img"
            aria-label="Custom spectrum profile"
            viewBox={spectrumChart.viewBox}
            preserveAspectRatio="none"
          >
            <For each={spectrumChart.gridLines}>
              {(y) => <line x1={0} x2={spectrumChart.width} y1={y} y2={y} />}
            </For>
            <For each={profile().values}>
              {(value, index) => {
                const step = () => spectrumChart.width / profile().values.length;
                const height = Math.max(1, value * spectrumChart.maxBarHeight);
                return (
                  <rect
                    x={index() * step()}
                    y={spectrumChart.height - height}
                    width={Math.max(1, step() - spectrumChart.barGap)}
                    height={height}
                  />
                );
              }}
            </For>
          </svg>
        </Show>
        <Show when={props.showFrequencyAxis}>
          <div class={`spectrum-axis ${inspectorStyles.spectrumAxis}`}>
            <span>0 Hz</span>
            <span>{formatFrequency(profile().frequencyMax / 2)}</span>
            <span>{formatFrequency(profile().frequencyMax)}</span>
          </div>
        </Show>
      </div>
      <div class={`range-label ${inspectorStyles.rangeLabel}`}>
        <span>
          {channels() ? channelLabel(s().channelIndex ?? 0, channels()) : 'Channel'}
        </span>
        <span>Peak intensity</span>
      </div>
      <div class={`inspect-time ${inspectorStyles.inspectTime}`}>
        <span>Inspect time</span>
        <RangeSlider
          aria-label="Inspect time"
          min={range()?.min ?? 0}
          max={range()?.max ?? 1}
          step={spectrumChart.inspectTimeStepSeconds}
          value={Math.max(range()?.min ?? 0, Math.min(range()?.max ?? 1, profile().time))}
          valueText={`${profile().time.toFixed(2)} s`}
          disabled={!range()}
          onValueChange={(time) =>
            c().setCursor({ viewId: 'custom-spectrum', timeSeconds: time })
          }
        />
      </div>
    </section>
  );
}
