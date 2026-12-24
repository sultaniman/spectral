/** Compose Solid plot surfaces, overlays, and inspector readouts. */
import { createEffect, createMemo, For, Show } from 'solid-js';
import {
  Button,
  RangeSlider,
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
  createSpectralSelector,
  usePlotContext,
  useSpectralController,
  type WaveformStyle,
  type AnnotationInteractionOptions,
} from '@spectrals/solid';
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

/** Register the mounted plot while its framework context exists. */
function RegisterAnnotationPlot(props: { anchors: AnnotationAnchors }) {
  const root = usePlotContext();
  createEffect(
    () => ({ mounted: root(), anchors: props.anchors }),
    ({ mounted, anchors }) => anchors.register(mounted.plot, mounted.root),
  );
  return null;
}

/** Compose waveform or spectrogram primitives with shared interactions. */
export function PlotPane(props: {
  channel?: number;
  count: number;
  waveform: boolean;
  spectrogram: boolean;
  scales: ScaleVisibility;
  waveformStyle: WaveformStyle;
  panMode: boolean;
  onError: (cause: unknown) => void;
  annotationAnchors?: AnnotationAnchors;
  annotationInteraction?: AnnotationInteractionOptions;
}) {
  const display = createMemo(() =>
    props.channel === undefined ? undefined : { channelIndex: props.channel },
  );
  const waveformAxes = createMemo(() => ({
    time: props.scales.time,
    vertical: props.scales.amplitude,
    reserveSpace: true,
  }));
  const spectrogramAxes = createMemo(() => ({
    time: props.scales.time,
    vertical: props.scales.frequency,
    reserveSpace: true,
  }));
  const label = () =>
    props.channel === undefined ? undefined : channelLabel(props.channel, props.count);
  return (
    <div class={`plot-stack ${workspaceStyles.plotStack}`}>
      <Show when={label()}>
        <div class={`channel-strip ${workspaceStyles.channelStrip}`}>
          <span class={`channel-marker ${workspaceStyles.channelMarker}`}>
            {props.channel === 0 ? 'L' : 'R'}
          </span>
          <strong>{label()} channel</strong>
        </div>
      </Show>
      <Show when={props.waveform}>
        <section class={`plot-section waveform-section ${workspaceStyles.plotSection}`}>
          <div class={`plot-title ${workspaceStyles.plotTitle}`}>
            <h3>Waveform</h3>
            <span>Amplitude</span>
          </div>
          <WaveformRoot
            class={`plot-host waveform-host ${workspaceStyles.plotHost} ${workspaceStyles.waveformHost}`}
            display={display()}
            axes={waveformAxes()}
            dragMode={props.panMode ? 'pan' : 'select'}
            annotationInteraction={props.annotationInteraction}
            wheelZoom
            waveformStyle={props.waveformStyle}
            onError={props.onError}
          >
            <WaveformSurface />
            <TimeAxis />
            <AmplitudeAxis />
            <Playhead />
            <CursorLayer />
            <SelectionLayer />
            <AnnotationLayer />
            <Show when={props.annotationAnchors}>
              {(anchors) => <RegisterAnnotationPlot anchors={anchors()} />}
            </Show>
            <LoadingIndicator />
          </WaveformRoot>
        </section>
      </Show>
      <Show when={props.spectrogram}>
        <section
          class={`plot-section spectrogram-section ${workspaceStyles.plotSection} ${workspaceStyles.spectrogramSection}`}
        >
          <div class={`plot-title ${workspaceStyles.plotTitle}`}>
            <h3>Spectrogram</h3>
            <span>Power · STFT</span>
          </div>
          <SpectrogramRoot
            class={`plot-host spectrogram-host ${workspaceStyles.plotHost} ${workspaceStyles.spectrogramHost}`}
            display={display()}
            axes={spectrogramAxes()}
            dragMode={props.panMode ? 'pan' : 'select'}
            annotationInteraction={props.annotationInteraction}
            wheelZoom
            onError={props.onError}
          >
            <SpectrogramSurface />
            <TimeAxis />
            <FrequencyAxis />
            <Playhead />
            <CursorLayer />
            <SelectionLayer />
            <AnnotationLayer />
            <Show when={props.annotationAnchors}>
              {(anchors) => <RegisterAnnotationPlot anchors={anchors()} />}
            </Show>
            <LoadingIndicator />
          </SpectrogramRoot>
        </section>
      </Show>
    </div>
  );
}

/** Display the current cursor and selection values. */
export function Readout() {
  const s = createSpectralSelector(selectReadout, sameSelection);
  const c = useSpectralController();
  const range = () => s().timeRange;
  const selection = () => s().selectionPreview ?? s().selections.at(-1);

  return (
    <section
      class={`inspector-section readout-section ${inspectorStyles.inspectorSection}`}
    >
      <div class={`panel-header ${inspectorStyles.panelHeader}`}>
        <h2>Readout</h2>
        <span
          class={`status ${inspectorStyles.status}`}
          data-testid="analysis-status"
          role="status"
        >
          {s().analysis.status}
        </span>
      </div>
      <dl class={`readout ${inspectorStyles.readout}`}>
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
        class={`clear-selection ${inspectorStyles.clearSelection}`}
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
              : 'Preparing the full recording overview'
            : 'This view exceeds the tile cache. Zoom in or pan to inspect another region.'}
        </p>
      </Show>
      <div class={`transform-meta ${inspectorStyles.transformMeta}`}>
        <span>FFT {defaultSpectrogramPlan.stft.fftSize}</span>
        <span>Hop {defaultSpectrogramPlan.stft.hopSize}</span>
        <span>Hann</span>
      </div>
    </section>
  );
}
