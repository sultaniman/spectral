import { createEffect, createMemo, Show } from 'solid-js';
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
  usePlotContext,
  type WaveformStyle,
  type AnnotationInteractionOptions,
} from '@spectrals/solid';
import {
  channelLabel,
  type ScaleVisibility,
} from '@spectrals/playground-shared/workspace';
import type { AnnotationAnchors } from '@spectrals/playground-shared/annotation-anchors';
import workspaceStyles from '@spectrals/playground-shared/workspace.module.css';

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
