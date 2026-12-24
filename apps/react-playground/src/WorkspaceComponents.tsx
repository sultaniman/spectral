/** Compose React plot surfaces, overlays, and inspector readouts. */
import { useMemo } from 'react';
import {
  SpectrogramRoot,
  WaveformRoot,
  SpectrogramSurface,
  WaveformSurface,
  TimeAxis,
  AmplitudeAxis,
  FrequencyAxis,
  Playhead,
  CursorLayer,
  SelectionLayer,
  AnnotationLayer,
  LoadingIndicator,
  Button,
  RangeSlider,
  useSpectralController,
  useSpectralSelector,
  type WaveformStyle,
  type AnnotationInteractionOptions,
} from '@spectrals/react';
import { defaultSpectrogramPlan } from '@spectrals/playground-shared/demo-audio';
import {
  channelLabel,
  displayChannelCount,
  formatFrequency,
  sameSelection,
  selectSpectrumInspector,
  selectReadout,
  spectrumChart,
  spectrumProfile,
  type ScaleVisibility,
} from '@spectrals/playground-shared/workspace';
import workspaceStyles from '@spectrals/playground-shared/workspace.module.css';
import inspectorStyles from '@spectrals/playground-shared/inspector.module.css';
import type { AnnotationAnchors } from '@spectrals/playground-shared/annotation-anchors';
import { AnnotationPlotAnchor } from './AnnotationWorkspace.js';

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

/** Compose waveform or spectrogram primitives with shared interactions. */
export function PlotPane({
  channel,
  count,
  waveform,
  spectrogram,
  scales,
  waveformStyle,
  panMode,
  anchors,
  annotationInteraction,
  onError,
}: {
  channel?: number;
  count: number;
  waveform: boolean;
  spectrogram: boolean;
  scales: ScaleVisibility;
  waveformStyle: WaveformStyle;
  panMode: boolean;
  anchors: AnnotationAnchors;
  annotationInteraction?: AnnotationInteractionOptions;
  onError: (cause: unknown) => void;
}) {
  const display = useMemo(
    () => (channel === undefined ? undefined : { channelIndex: channel }),
    [channel],
  );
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
    <div className={`plot-stack ${workspaceStyles.plotStack}`}>
      {label && (
        <div className={`channel-strip ${workspaceStyles.channelStrip}`}>
          <span className={`channel-marker ${workspaceStyles.channelMarker}`}>
            {channel === 0 ? 'L' : 'R'}
          </span>
          <strong>{label} channel</strong>
        </div>
      )}
      {waveform && (
        <section
          className={`plot-section waveform-section ${workspaceStyles.plotSection}`}
        >
          <div className={`plot-title ${workspaceStyles.plotTitle}`}>
            <h3>Waveform</h3>
            <span>Amplitude</span>
          </div>
          <WaveformRoot
            className={`plot-host waveform-host ${workspaceStyles.plotHost} ${workspaceStyles.waveformHost}`}
            display={display}
            axes={waveformAxes}
            dragMode={panMode ? 'pan' : 'select'}
            annotationInteraction={annotationInteraction}
            wheelZoom
            waveformStyle={waveformStyle}
            onError={onError}
          >
            <WaveformSurface />
            <TimeAxis />
            <AmplitudeAxis />
            <Playhead />
            <CursorLayer />
            <SelectionLayer />
            <AnnotationLayer />
            <AnnotationPlotAnchor anchors={anchors} />
            <LoadingIndicator />
          </WaveformRoot>
        </section>
      )}
      {spectrogram && (
        <section
          className={`plot-section spectrogram-section ${workspaceStyles.plotSection} ${workspaceStyles.spectrogramSection}`}
        >
          <div className={`plot-title ${workspaceStyles.plotTitle}`}>
            <h3>Spectrogram</h3>
            <span>Power · STFT</span>
          </div>
          <SpectrogramRoot
            className={`plot-host spectrogram-host ${workspaceStyles.plotHost} ${workspaceStyles.spectrogramHost}`}
            display={display}
            axes={spectrogramAxes}
            dragMode={panMode ? 'pan' : 'select'}
            annotationInteraction={annotationInteraction}
            wheelZoom
            onError={onError}
          >
            <SpectrogramSurface />
            <TimeAxis />
            <FrequencyAxis />
            <Playhead />
            <CursorLayer />
            <SelectionLayer />
            <AnnotationLayer />
            <AnnotationPlotAnchor anchors={anchors} />
            <LoadingIndicator />
          </SpectrogramRoot>
        </section>
      )}
    </div>
  );
}

/** Display the current cursor and selection values. */
export function Readout() {
  const s = useSpectralSelector(selectReadout, sameSelection);
  const c = useSpectralController();
  const range = s.timeRange;
  const selection = s.selectionPreview ?? s.selections.at(-1);

  return (
    <section
      className={`inspector-section readout-section ${inspectorStyles.inspectorSection}`}
    >
      <div className={`panel-header ${inspectorStyles.panelHeader}`}>
        <h2>Readout</h2>
        <span
          className={`status ${inspectorStyles.status}`}
          data-testid="analysis-status"
          role="status"
        >
          {s.analysis.status}
        </span>
      </div>
      <dl className={`readout ${inspectorStyles.readout}`}>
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
      <Button
        className={`clear-selection ${inspectorStyles.clearSelection}`}
        disabled={!selection}
        onClick={() => c.updateSelection({ type: 'clear' })}
      >
        Clear selection
      </Button>
      {s.tiled?.limited && (
        <p className="hint">
          {s.tiled.overviewActive
            ? s.tiled.model.overview
              ? 'Peak overview of the recording. Zoom in for full analysis resolution.'
              : 'Preparing the full recording overview'
            : 'This view exceeds the tile cache. Zoom in or pan to inspect another region.'}
        </p>
      )}
      <div className={`transform-meta ${inspectorStyles.transformMeta}`}>
        <span>FFT {defaultSpectrogramPlan.stft.fftSize}</span>
        <span>Hop {defaultSpectrogramPlan.stft.hopSize}</span>
        <span>Hann</span>
      </div>
    </section>
  );
}
