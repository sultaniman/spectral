import { createMemo, For, Show } from 'solid-js';
import {
  Button,
  PlotNavigation,
  createSpectralSelector,
  type AnnotationInteractionOptions,
} from '@spectrals/solid';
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
export function AnalysisTimeline(props: AnalysisTimelineProps) {
  const s = createSpectralSelector(selectWorkspaceLayout, sameSelection);
  const channels = () => displayChannelCount(s());
  const intensityRange = () => displayControls(s().display, 'viridis').range;
  const plotChannels = createMemo(() => (props.comparison ? [0, 1] : [undefined]));

  return (
    <section
      class={`timeline-panel ${workspaceStyles.timelinePanel}`}
      aria-label="Audio timeline"
      data-spectral-busy={props.opening ? '' : undefined}
      aria-busy={props.opening ? 'true' : undefined}
    >
      <div class={`timeline-heading ${workspaceStyles.timelineHeading}`}>
        <div>
          <h2>
            {props.comparison
              ? 'Channel comparison'
              : props.annotatedSample
                ? 'Annotated timeline'
                : 'Timeline'}
          </h2>
          <span class="technical-value">
            {props.comparison
              ? 'Shared time'
              : channels()
                ? channelLabel(s().channelIndex ?? 0, channels())
                : '—'}
          </span>
        </div>
        <Show
          when={
            props.plots.builtins &&
            props.plots.spectrogram &&
            props.plots.scales.legend &&
            intensityRange()
          }
        >
          <div class="color-legend">
            <span>{intensityRange()!.min.toFixed(0)} dB</span>
            <i style={{ background: paletteGradient(s()) }} />
            <span>{intensityRange()!.max.toFixed(0)} dB</span>
          </div>
        </Show>
        <PlotNavigation
          class={workspaceStyles.timelineNavigation}
          frequency={props.plots.builtins && props.plots.spectrogram}
          panMode={props.panMode}
          onPanModeChange={props.onPanModeChange}
        />
      </div>
      <Show
        when={props.plots.builtins && (props.plots.waveform || props.plots.spectrogram)}
        fallback={
          <div class={`timeline-empty ${workspaceStyles.timelineEmpty}`}>
            <span class="icon icon-timeline" aria-hidden="true" />
            <h3>Plots hidden</h3>
            <Button onClick={props.onShowPlots}>Show plots</Button>
          </div>
        }
      >
        <div
          class={`plot-layout ${workspaceStyles.plotLayout}${props.comparison ? ' comparison-layout ' + workspaceStyles.comparisonLayout : ''}`}
        >
          <For each={plotChannels()}>
            {(channel) => (
              <PlotPane
                channel={channel}
                count={channels()}
                waveform={props.plots.waveform}
                spectrogram={props.plots.spectrogram}
                scales={props.plots.scales}
                waveformStyle={waveformPresets[props.plots.waveformPreset]}
                panMode={props.panMode}
                onError={props.onViewerError}
                annotationAnchors={props.annotationAnchors}
                annotationInteraction={props.annotationInteraction}
              />
            )}
          </For>
        </div>
      </Show>
      <div class={`timeline-foot ${workspaceStyles.timelineFoot}`}>
        <Show when={props.plots.scales.time}>
          <span>Time in seconds</span>
        </Show>
        <div class={`layer-key ${workspaceStyles.layerKey}`}>
          <span>
            <i class={`key-playhead ${workspaceStyles.keyPlayhead}`} />
            Playhead
          </span>
          <span>
            <i class={`key-cursor ${workspaceStyles.keyCursor}`} />
            Cursor
          </span>
          <span>
            <i class={`key-selection ${workspaceStyles.keySelection}`} />
            Selection
          </span>
          <span>
            <i class={`key-annotation ${workspaceStyles.keyAnnotation}`} />
            Annotation
          </span>
        </div>
      </div>
    </section>
  );
}
