/** Mount the route-owned analysis workspace and its plot and inspector panels. */
import { createSignal, onSettled, Show, untrack } from 'solid-js';
import { useBlocker } from '@tanstack/solid-router';
import {
  Button,
  SpectralProvider,
  PlayerProvider,
  createSpectralSelector,
  type AnnotationInteractionOptions,
} from '@spectrals/solid';
import {
  createAnalysisSession,
  type AnalysisSession,
} from '@spectrals/playground-shared/analysis-session';
import { createRecordingActions } from '@spectrals/playground-shared/recording-actions';
import {
  analysisErrorMessage,
  defaultWorkspacePlotSettings,
  displayChannelCount,
  sameSelection,
  selectWorkspaceLayout,
  showWorkspacePlots,
  sourceChannelCount,
  type WorkspacePlotSettings,
} from '@spectrals/playground-shared/workspace';
import workspaceStyles from '@spectrals/playground-shared/workspace.module.css';
import inspectorStyles from '@spectrals/playground-shared/inspector.module.css';
import toolbarStyles from '@spectrals/playground-shared/toolbar.module.css';
import { PlayerControls } from '../player/PlayerControls.js';
import { AnalysisIndicator } from '../studio/AnalysisIndicator.js';
import { AnalysisTimeline } from './AnalysisTimeline.js';
import { WorkspaceDisplayControls } from './WorkspaceDisplayControls.js';
import { SpectrumInspector } from './SpectrumInspector.js';
import { WorkspaceReadout } from './WorkspaceReadout.js';
import { AnnotationWorkspace } from './AnnotationWorkspace.js';
import { useStudioHeader } from '../studio/StudioLayout.js';
import { createSourceSnapshot } from '../studio/create-source-snapshot.js';

/** Coordinate the route-owned source session and workspace state. */
function WorkspaceContent(props: { workspace: AnalysisSession }) {
  const workspace = untrack(() => props.workspace);
  const { controller, annotationWorkspace, annotationAnchors, sourceSession } = workspace;
  const s = createSpectralSelector(selectWorkspaceLayout, sameSelection);
  const selection = createSpectralSelector(
    (snapshot) => snapshot.selections.at(-1)?.timeSeconds,
  );
  let workspaceElement!: HTMLDivElement;
  let annotationTrigger: HTMLElement | undefined;
  useBlocker({
    shouldBlockFn: ({ current, next }) =>
      current.pathname !== next.pathname && !workspace.canLeavePage(),
    enableBeforeUnload: false,
  });
  const updateRegion: AnnotationInteractionOptions['onResize'] = (event) => {
    if (event.type === 'start' && !annotationWorkspace.getSnapshot().draft)
      annotationTrigger = undefined;

    annotationWorkspace.updateAnnotationRegion(event);
  };
  const annotationInteraction: AnnotationInteractionOptions = {
    onSelect: annotationWorkspace.selectAnnotation,
    onResize: updateRegion,
    onMove: updateRegion,
  };
  const sourceState = createSourceSnapshot(sourceSession);
  const fileName = () => sourceState().fileName;
  const opening = () => sourceState().isOpening;
  const [viewerError, setError] = createSignal('');
  const error = () => viewerError() || sourceState().error;
  const [plots, setPlots] = createSignal(defaultWorkspacePlotSettings);
  const [compare, setCompare] = createSignal(false);
  const [panMode, setPanMode] = createSignal(false);
  const onViewerError = (cause: unknown) =>
    setError(cause instanceof Error ? cause.message : 'Viewer error');
  const range = () => s().timeRange;
  const analysisError = () => analysisErrorMessage(s().analysis);
  const channels = () => displayChannelCount(s());
  const sourceChannels = () => sourceChannelCount(s());
  const comparison = () => compare() && channels() >= 2;
  const sampleRate = () => s().source?.sampleRate;

  function rememberAnnotationTrigger(trigger?: HTMLElement) {
    annotationTrigger =
      trigger ??
      (document.activeElement instanceof HTMLElement
        ? document.activeElement
        : undefined);
  }

  function addAnnotation(fromSelection = false, trigger?: HTMLElement) {
    rememberAnnotationTrigger(trigger);
    const preferred = fromSelection ? annotationAnchors.getPreferredView() : undefined;
    annotationWorkspace.beginNew(
      fromSelection,
      fromSelection
        ? (preferred?.channelIndex ?? (comparison() ? s().channelIndex : undefined))
        : undefined,
      preferred?.viewId,
    );
  }

  function editAnnotation(id: string) {
    rememberAnnotationTrigger();
    annotationWorkspace.beginEdit(id);
  }

  function useAnnotationSelection() {
    const preferred = annotationAnchors.getPreferredView();
    annotationWorkspace.useSelection(
      preferred?.channelIndex ?? (comparison() ? s().channelIndex : undefined),
      preferred?.viewId,
    );
  }

  function updatePlots(patch: Partial<WorkspacePlotSettings>) {
    setPlots((current) => ({ ...current, ...patch }));
  }

  function showPlots() {
    setPlots(showWorkspacePlots);
  }

  const recordingActions = createRecordingActions({
    controller,
    sourceSession,
    loadSample: workspace.loadSample,
    canReplace: workspace.canReplaceSource,
    clearViewerError: () => setError(''),
    onMonoSource: () => setCompare(false),
  });

  onSettled(() => {
    workspace.loadSample();
  });

  useStudioHeader({
    get fileName() {
      return fileName();
    },
    get sampleRate() {
      return sampleRate();
    },
    get channelCount() {
      return sourceChannels();
    },
    get durationSeconds() {
      return s().sourceDurationSeconds;
    },
    get opening() {
      return opening();
    },
    onLoadSample: recordingActions.loadSample,
    onOpenFile: recordingActions.openFile,
    onOpenUrl: recordingActions.openUrl,
  });

  return (
    <>
      <section
        class={`studio-toolbar ${toolbarStyles.studioToolbar}`}
        aria-label="View controls"
      >
        <div class={`view-tabs ${toolbarStyles.viewTabs}`} aria-label="Workspace layout">
          <Button
            controlSize="sm"
            aria-pressed={comparison() ? 'false' : 'true'}
            onClick={() => setCompare(false)}
          >
            <span class="icon icon-timeline" aria-hidden="true" />
            Single view
          </Button>
          <Button
            controlSize="sm"
            aria-pressed={comparison() ? 'true' : 'false'}
            disabled={channels() < 2}
            onClick={() => setCompare(true)}
          >
            <span class="icon icon-compare" aria-hidden="true" />
            Compare channels
          </Button>
        </div>
        <Button
          controlSize="sm"
          disabled={!selection() || opening()}
          onClick={(event) => addAnnotation(true, event.currentTarget)}
        >
          Annotate selection
        </Button>
        <span class={`toolbar-window ${toolbarStyles.toolbarWindow}`}>
          {range() ? `${range()!.min.toFixed(2)} – ${range()!.max.toFixed(2)} s` : '—'}
        </span>
        <AnalysisIndicator analysis={s().analysis} opening={opening()} />
      </section>
      <Show when={error() || analysisError()}>
        <p class="error" role="alert">
          {error() || analysisError()}
        </p>
      </Show>
      <div
        class={`workspace ${workspaceStyles.workspace}`}
        ref={(element) => {
          workspaceElement = element;
        }}
      >
        <div class={`main-column ${workspaceStyles.mainColumn}`}>
          <AnalysisTimeline
            plots={plots()}
            opening={opening()}
            comparison={comparison()}
            annotatedSample={workspace.annotatedSample}
            annotationAnchors={annotationAnchors}
            annotationInteraction={
              opening() || !s().source ? undefined : annotationInteraction
            }
            panMode={panMode()}
            onPanModeChange={setPanMode}
            onShowPlots={showPlots}
            onViewerError={onViewerError}
          />
        </div>
        <aside
          class={`side-column ${inspectorStyles.sideColumn}`}
          aria-label="Analysis inspector"
        >
          <div class={`inspector-heading ${inspectorStyles.inspectorHeading}`}>
            <span class="icon icon-inspector" aria-hidden="true" />
            <h2>Inspector</h2>
          </div>
          <AnnotationWorkspace
            workspace={annotationWorkspace}
            playback={workspace.annotationPlayback}
            anchors={annotationAnchors}
            opening={opening()}
            workspaceElement={() => workspaceElement}
            focusTrigger={() => annotationTrigger}
            onAdd={() => addAnnotation()}
            onEdit={editAnnotation}
            onUseSelection={useAnnotationSelection}
          />
          <Show when={!workspace.annotatedSample}>
            <WorkspaceDisplayControls
              plots={plots()}
              comparison={comparison()}
              onPlotsChange={updatePlots}
            />
            <SpectrumInspector showFrequencyAxis={plots().scales.frequency} />
            <WorkspaceReadout />
          </Show>
        </aside>
      </div>
      <PlayerControls selection={selection()} />
    </>
  );
}

/** Render an independent analysis session with optional example annotations. */
export function AnalysisWorkspace(props: { annotatedSample?: boolean }) {
  const workspace = createAnalysisSession(untrack(() => props.annotatedSample ?? false));
  onSettled(() => workspace.dispose);

  return (
    <SpectralProvider controller={workspace.controller}>
      <PlayerProvider player={workspace.player}>
        <WorkspaceContent workspace={workspace} />
      </PlayerProvider>
    </SpectralProvider>
  );
}
