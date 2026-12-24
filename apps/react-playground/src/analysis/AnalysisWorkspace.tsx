/** Mount the route-owned analysis workspace and its plot and inspector panels. */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useBlocker } from '@tanstack/react-router';
import {
  Button,
  SpectralProvider,
  PlayerProvider,
  useSpectralSelector,
  type AnnotationInteractionOptions,
} from '@spectrals/react';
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
import { useStudioRecording } from '../studio/StudioLayout.js';
import {
  AnnotateSelection,
  WorkspaceAnnotationPanel,
  WorkspaceAnnotationPopover,
} from './AnnotationWorkspace.js';

/** Start analysis only while the analysis page is mounted. */
export function AnalysisWorkspace({
  annotatedSample = false,
}: {
  annotatedSample?: boolean;
}) {
  const [workspace, setWorkspace] = useState<AnalysisSession>();

  useEffect(() => {
    const workspace = createAnalysisSession(annotatedSample);
    workspace.loadSample();
    setWorkspace(workspace);
    return workspace.dispose;
  }, [annotatedSample]);

  if (!workspace) return null;

  return (
    <SpectralProvider controller={workspace.controller}>
      <PlayerProvider player={workspace.player}>
        <WorkspaceContent workspace={workspace} />
      </PlayerProvider>
    </SpectralProvider>
  );
}

/** Bind player controls to the current workspace selection. */
function WorkspacePlayerControls() {
  const selection = useSpectralSelector(
    (snapshot) => snapshot.selections.at(-1)?.timeSeconds,
  );
  return <PlayerControls selection={selection} />;
}

/** Coordinate the React workspace source and display controls. */
function WorkspaceContent({ workspace }: { workspace: AnalysisSession }) {
  const { annotationPlayback, annotationWorkspace, annotationAnchors, sourceSession } =
    workspace;
  const s = useSpectralSelector(selectWorkspaceLayout, sameSelection);
  const { isOpening: opening, error: sourceError } = useSyncExternalStore(
    sourceSession.subscribe,
    sourceSession.getSnapshot,
  );
  const [viewerError, setError] = useState<string>();
  const error = viewerError ?? (sourceError || undefined);
  const [plots, setPlots] = useState(defaultWorkspacePlotSettings);
  const [panMode, setPanMode] = useState(false);
  const [compare, setCompare] = useState(false);
  const annotationTrigger = useRef<HTMLElement | null>(null);
  const workspaceElement = useRef<HTMLDivElement>(null);
  const annotationInteraction = useMemo<AnnotationInteractionOptions>(() => {
    const updateRegion: AnnotationInteractionOptions['onResize'] = (event) => {
      if (event.type === 'start' && !annotationWorkspace.getSnapshot().draft)
        annotationTrigger.current = null;

      annotationWorkspace.updateAnnotationRegion(event);
    };
    return {
      onSelect: annotationWorkspace.selectAnnotation,
      onResize: updateRegion,
      onMove: updateRegion,
    };
  }, [annotationWorkspace]);
  const onViewerError = useCallback(
    (cause: unknown) => setError(cause instanceof Error ? cause.message : 'Viewer error'),
    [],
  );
  const range = s.timeRange;
  const analysisError = analysisErrorMessage(s.analysis);
  const channels = displayChannelCount(s);
  const comparison = compare && channels >= 2;
  const annotationDisabled = opening || !s.source;

  useBlocker({
    shouldBlockFn: ({ current, next }) =>
      current.pathname !== next.pathname && !workspace.canLeavePage(),
    enableBeforeUnload: false,
  });

  useStudioRecording(
    useMemo(
      () => ({
        controller: workspace.controller,
        sourceSession,
        ...createRecordingActions({
          controller: workspace.controller,
          sourceSession,
          loadSample: workspace.loadSample,
          canReplace: workspace.canReplaceSource,
          clearViewerError: () => setError(undefined),
          onMonoSource: () => setCompare(false),
        }),
      }),
      [sourceSession, workspace],
    ),
  );

  function updatePlots(patch: Partial<WorkspacePlotSettings>) {
    setPlots((current) => ({ ...current, ...patch }));
  }

  function showPlots() {
    setPlots(showWorkspacePlots);
  }

  return (
    <>
      <section
        className={`studio-toolbar ${toolbarStyles.studioToolbar}`}
        aria-label="View controls"
      >
        <div
          className={`view-tabs ${toolbarStyles.viewTabs}`}
          aria-label="Workspace layout"
        >
          <Button
            controlSize="sm"
            aria-pressed={!comparison}
            onClick={() => setCompare(false)}
          >
            <span className="icon icon-timeline" aria-hidden="true" />
            Single view
          </Button>
          <Button
            controlSize="sm"
            aria-pressed={comparison}
            disabled={channels < 2}
            onClick={() => setCompare(true)}
          >
            <span className="icon icon-compare" aria-hidden="true" />
            Compare channels
          </Button>
        </div>
        <AnnotateSelection
          workspace={annotationWorkspace}
          anchors={annotationAnchors}
          trigger={annotationTrigger}
          disabled={annotationDisabled}
        />
        <span className={`toolbar-window ${toolbarStyles.toolbarWindow}`}>
          {range ? `${range.min.toFixed(2)} – ${range.max.toFixed(2)} s` : '—'}
        </span>
        <AnalysisIndicator analysis={s.analysis} opening={opening} />
      </section>
      {(error !== undefined || analysisError !== undefined) && (
        <p className="error" role="alert">
          {error ?? analysisError}
        </p>
      )}
      <div ref={workspaceElement} className={`workspace ${workspaceStyles.workspace}`}>
        <div className={`main-column ${workspaceStyles.mainColumn}`}>
          <AnalysisTimeline
            plots={plots}
            opening={opening}
            comparison={comparison}
            annotatedSample={workspace.annotatedSample}
            annotationAnchors={annotationAnchors}
            annotationInteraction={annotationDisabled ? undefined : annotationInteraction}
            panMode={panMode}
            onPanModeChange={setPanMode}
            onShowPlots={showPlots}
            onViewerError={onViewerError}
          />
        </div>
        <aside
          className={`side-column ${inspectorStyles.sideColumn}`}
          aria-label="Analysis inspector"
        >
          <div className={`inspector-heading ${inspectorStyles.inspectorHeading}`}>
            <span className="icon icon-inspector" aria-hidden="true" />
            <h2>Inspector</h2>
          </div>
          <WorkspaceAnnotationPanel
            workspace={annotationWorkspace}
            playback={annotationPlayback}
            trigger={annotationTrigger}
            disabled={annotationDisabled}
          />
          {!workspace.annotatedSample && (
            <>
              <WorkspaceDisplayControls
                plots={plots}
                comparison={comparison}
                onPlotsChange={updatePlots}
              />
              <SpectrumInspector showFrequencyAxis={plots.scales.frequency} />
              <WorkspaceReadout />
            </>
          )}
        </aside>
      </div>
      <WorkspacePlayerControls />
      <WorkspaceAnnotationPopover
        workspace={annotationWorkspace}
        anchors={annotationAnchors}
        trigger={annotationTrigger}
        workspaceElement={workspaceElement}
      />
    </>
  );
}
