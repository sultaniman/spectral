import {
  RangeSlider,
  useSpectralController,
  useSpectralSelector,
} from '@spectrals/react';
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
export function SpectrumInspector({ showFrequencyAxis }: { showFrequencyAxis: boolean }) {
  const s = useSpectralSelector(selectSpectrumInspector, sameSelection);
  const c = useSpectralController();
  const { values, time, frequencyMax } = spectrumProfile(s);
  const range = s.timeRange;
  const channelCount = displayChannelCount(s);
  const inspectTime = Math.max(range?.min ?? 0, Math.min(range?.max ?? 1, time));

  return (
    <section
      className={`inspector-section spectrum-section ${inspectorStyles.inspectorSection} ${inspectorStyles.spectrumSection}`}
    >
      <div className={`panel-header ${inspectorStyles.panelHeader}`}>
        <h2>Spectrum</h2>
        <span className="technical-value">{time.toFixed(2)} s</span>
      </div>
      <div className={`spectrum-chart ${inspectorStyles.spectrumChart}`}>
        {values.length ? (
          <svg
            className={`custom-chart ${inspectorStyles.customChart}`}
            data-testid="custom-spectrum"
            role="img"
            aria-label="Custom spectrum profile"
            viewBox={spectrumChart.viewBox}
            preserveAspectRatio="none"
          >
            {spectrumChart.gridLines.map((y) => (
              <line key={y} x1={0} x2={spectrumChart.width} y1={y} y2={y} />
            ))}
            {values.map((value, i) => {
              const step = spectrumChart.width / values.length;
              const height = Math.max(1, value * spectrumChart.maxBarHeight);
              return (
                <rect
                  key={i}
                  x={i * step}
                  y={spectrumChart.height - height}
                  width={Math.max(1, step - spectrumChart.barGap)}
                  height={height}
                />
              );
            })}
          </svg>
        ) : (
          <p className="empty">Spectrum unavailable</p>
        )}
        {showFrequencyAxis && (
          <div className={`spectrum-axis ${inspectorStyles.spectrumAxis}`}>
            <span>0 Hz</span>
            <span>{formatFrequency(frequencyMax / 2)}</span>
            <span>{formatFrequency(frequencyMax)}</span>
          </div>
        )}
      </div>
      <div className={`range-label ${inspectorStyles.rangeLabel}`}>
        <span>
          {channelCount ? channelLabel(s.channelIndex ?? 0, channelCount) : 'Channel'}
        </span>
        <span>Peak intensity</span>
      </div>
      <div className={`inspect-time ${inspectorStyles.inspectTime}`}>
        <span>Inspect time</span>
        <RangeSlider
          aria-label="Inspect time"
          min={range?.min ?? 0}
          max={range?.max ?? 1}
          step={spectrumChart.inspectTimeStepSeconds}
          value={inspectTime}
          valueText={`${time.toFixed(2)} s`}
          disabled={!range}
          onValueChange={(timeSeconds) =>
            c.setCursor({ viewId: 'custom-spectrum', timeSeconds })
          }
        />
      </div>
    </section>
  );
}
