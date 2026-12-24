import {
  Button,
  PlotNavigation,
  useSpectralSelector,
  type AnnotationInteractionOptions,
} from '@spectrals/react';
import type { AnnotationAnchors } from '@spectrals/playground-shared/annotation-anchors';
import {
  channelLabel,
  displayChannelCount,
  displayControls,
  paletteGradient,
  sameSelection,
  selectWorkspaceLayout,
  type WorkspacePlotSettings,
} from '@spectrals/playground-shared/workspace';
import { waveformPresets } from '@spectrals/playground-shared/waveform-presets';
import workspaceStyles from '@spectrals/playground-shared/workspace.module.css';
import { PlotPane } from './PlotPane.js';

interface AnalysisTimelineProps {
  plots: WorkspacePlotSettings;
  opening: boolean;
  comparison: boolean;
  annotatedSample: boolean;
  annotationAnchors: AnnotationAnchors;
  annotationInteraction?: AnnotationInteractionOptions;
  panMode: boolean;
  onPanModeChange: (active: boolean) => void;
  onShowPlots: () => void;
  onViewerError: (cause: unknown) => void;
}

/** Render the timeline and mount plots for the selected channel layout. */
export function AnalysisTimeline({
  plots,
  opening,
  comparison,
  annotatedSample,
  annotationAnchors,
  annotationInteraction,
  panMode,
  onPanModeChange,
  onShowPlots,
  onViewerError,
}: AnalysisTimelineProps) {
  const s = useSpectralSelector(selectWorkspaceLayout, sameSelection);
  const channels = displayChannelCount(s);
  const { range: intensityRange } = displayControls(s.display, 'viridis');
  const plotChannels = comparison ? [0, 1] : [undefined];

  return (
    <section
      className={`timeline-panel ${workspaceStyles.timelinePanel}`}
      aria-label="Audio timeline"
      data-spectral-busy={opening ? '' : undefined}
      aria-busy={opening}
    >
      <div className={`timeline-heading ${workspaceStyles.timelineHeading}`}>
        <div>
          <h2>
            {comparison
              ? 'Channel comparison'
              : annotatedSample
                ? 'Annotated timeline'
                : 'Timeline'}
          </h2>
          <span className="technical-value">
            {comparison
              ? 'Shared time'
              : channels
                ? channelLabel(s.channelIndex ?? 0, channels)
                : '—'}
          </span>
        </div>
        {plots.builtins && plots.spectrogram && plots.scales.legend && intensityRange && (
          <div className="color-legend">
            <span>{intensityRange.min.toFixed(0)} dB</span>
            <i style={{ background: paletteGradient(s) }} />
            <span>{intensityRange.max.toFixed(0)} dB</span>
          </div>
        )}
        <PlotNavigation
          className={workspaceStyles.timelineNavigation}
          frequency={plots.builtins && plots.spectrogram}
          panMode={panMode}
          onPanModeChange={onPanModeChange}
        />
      </div>
      {plots.builtins && (plots.waveform || plots.spectrogram) ? (
        <div
          className={`plot-layout ${workspaceStyles.plotLayout}${comparison ? ' comparison-layout ' + workspaceStyles.comparisonLayout : ''}`}
        >
          {plotChannels.map((channel) => (
            <PlotPane
              key={channel ?? 'single'}
              channel={channel}
              count={channels}
              waveform={plots.waveform}
              spectrogram={plots.spectrogram}
              scales={plots.scales}
              waveformStyle={waveformPresets[plots.waveformPreset]}
              panMode={panMode}
              onError={onViewerError}
              anchors={annotationAnchors}
              annotationInteraction={annotationInteraction}
            />
          ))}
        </div>
      ) : (
        <div className={`timeline-empty ${workspaceStyles.timelineEmpty}`}>
          <span className="icon icon-timeline" aria-hidden="true" />
          <h3>Plots hidden</h3>
          <Button onClick={onShowPlots}>Show plots</Button>
        </div>
      )}
      <div className={`timeline-foot ${workspaceStyles.timelineFoot}`}>
        {plots.scales.time && <span>Time in seconds</span>}
        <div className={`layer-key ${workspaceStyles.layerKey}`}>
          <span>
            <i className={`key-playhead ${workspaceStyles.keyPlayhead}`} />
            Playhead
          </span>
          <span>
            <i className={`key-cursor ${workspaceStyles.keyCursor}`} />
            Cursor
          </span>
          <span>
            <i className={`key-selection ${workspaceStyles.keySelection}`} />
            Selection
          </span>
          <span>
            <i className={`key-annotation ${workspaceStyles.keyAnnotation}`} />
            Annotation
          </span>
        </div>
      </div>
    </section>
  );
}
