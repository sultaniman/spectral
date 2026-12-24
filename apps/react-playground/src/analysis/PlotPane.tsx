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
  type WaveformStyle,
  type AnnotationInteractionOptions,
} from '@spectrals/react';
import {
  channelLabel,
  type ScaleVisibility,
} from '@spectrals/playground-shared/workspace';
import type { AnnotationAnchors } from '@spectrals/playground-shared/annotation-anchors';
import workspaceStyles from '@spectrals/playground-shared/workspace.module.css';
import { AnnotationPlotAnchor } from './AnnotationWorkspace.js';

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
