/** Mount the React analysis workspace and manage its controller and player lifetime. */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useBlocker } from '@tanstack/react-router';
import { createController } from '@spectral/controller';
import { createAnnotationPlayback, createPlayer, connectPlayer } from '@spectral/player';
import {
  Button,
  Checkbox,
  PlotNavigation,
  RangeSlider,
  Select,
  SpectralProvider,
  PlayerProvider,
  useSpectralController,
  useSpectralSelector,
  type AnnotationInteractionOptions,
} from '@spectral/react';
import { createSourceSession } from '@spectral/playground-shared/source-session';
import { createDemoAnnotations } from '@spectral/playground-shared/demo-audio';
import { createAnnotationWorkspace } from '@spectral/playground-shared/annotation-workspace';
import { createAnnotationAnchors } from '@spectral/playground-shared/annotation-anchors';
import {
  analysisStatus,
  channelLabel,
  defaultScaleVisibility,
  displayChannelCount,
  dynamicRangeSlider,
  paletteGradient,
  sameSelection,
  displayControls,
  scaleVisibilityOptions,
  selectWorkspaceLayout,
  setDisplayRange,
  setFrequencyScale,
  sourceChannelCount,
} from '@spectral/playground-shared/workspace';
import workspaceStyles from '@spectral/playground-shared/workspace.module.css';
import inspectorStyles from '@spectral/playground-shared/inspector.module.css';
import toolbarStyles from '@spectral/playground-shared/toolbar.module.css';
import {
  waveformPresetOptions,
  waveformPresets,
  type WaveformPreset,
} from '@spectral/playground-shared/waveform-presets';
import { useStudioRecording } from './StudioLayout.js';
import { PlayerControls } from './PlayerControls.js';
import { PlotPane, Readout, SpectrumInspector } from './WorkspaceComponents.js';
import {
  AnnotateSelection,
  WorkspaceAnnotationPanel,
  WorkspaceAnnotationPopover,
} from './AnnotationWorkspace.js';

/** Create the resources owned by one mounted analysis page. */
function createWorkspace(annotatedSample: boolean) {
  const controller = createController();
  controller.setColorMap('grayscale');
  const player = createPlayer();
  const annotationPlayback = createAnnotationPlayback(player, controller);
  const disconnectPlayer = connectPlayer(player, controller, {
    followPlayback: true,
    followSelection: annotationPlayback.followSelection,
  });
  const sourceSession = createSourceSession({ controller, player, mode: 'spectrogram' });
  const annotationWorkspace = createAnnotationWorkspace(controller, {
    confirmDiscardDraft: () =>
      window.confirm('Discard unsaved annotation changes? Save or export them first.'),
  });
  const annotationAnchors = createAnnotationAnchors();

  function loadSample() {
    sourceSession.loadSample();
    const { sourceId } = controller.getSnapshot();
    if (!annotatedSample || !sourceId || sourceSession.getSnapshot().error) return;

    const annotations = createDemoAnnotations(sourceId);
    controller.setAnnotations(annotations);
    controller.setActiveAnnotation(
      annotations.find(({ region }) => region.kind === 'time-frequency')?.id,
    );
    annotationWorkspace.acceptCurrentCollection();
  }

  loadSample();

  return {
    annotatedSample,
    controller,
    player,
    annotationPlayback,
    sourceSession,
    annotationWorkspace,
    annotationAnchors,
    loadSample,
    dispose() {
      annotationPlayback.dispose();
      annotationWorkspace.dispose();
      sourceSession.dispose();
      disconnectPlayer();
      player.dispose();
      controller.dispose();
    },
  };
}

/** Start analysis only while the analysis page is mounted. */
export function AnalysisWorkspace({
  annotatedSample = false,
}: {
  annotatedSample?: boolean;
}) {
  const [workspace, setWorkspace] = useState<ReturnType<typeof createWorkspace>>();

  useEffect(() => {
    const workspace = createWorkspace(annotatedSample);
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
function WorkspaceContent({
  workspace,
}: {
  workspace: ReturnType<typeof createWorkspace>;
}) {
  const { annotationPlayback, annotationWorkspace, annotationAnchors, sourceSession } =
    workspace;
  const c = useSpectralController();
  const s = useSpectralSelector(selectWorkspaceLayout, sameSelection);
  const { isOpening: opening, error: sourceError } = useSyncExternalStore(
    sourceSession.subscribe,
    sourceSession.getSnapshot,
  );
  const [viewerError, setError] = useState<string>();
  const error = viewerError ?? (sourceError || undefined);
  const [waveform, setWaveform] = useState(true);
  const [waveformPreset, setWaveformPreset] = useState<WaveformPreset>('square');
  const [panMode, setPanMode] = useState(false);
  const [spectrogram, setSpectrogram] = useState(true);
  const [builtins, setBuiltins] = useState(true);
  const [compare, setCompare] = useState(false);
  const [scales, setScales] = useState(defaultScaleVisibility);
  const annotationTrigger = useRef<HTMLElement | null>(null);
  const workspaceElement = useRef<HTMLDivElement>(null);
  const annotationInteraction = useMemo<AnnotationInteractionOptions>(
    () => ({
      onSelect: annotationWorkspace.selectAnnotation,
      onResize: (event) => {
        if (event.type === 'start' && !annotationWorkspace.getSnapshot().draft)
          annotationTrigger.current = null;
        annotationWorkspace.resizeAnnotation(event);
      },
    }),
    [annotationWorkspace],
  );
  const onViewerError = useCallback(
    (cause: unknown) => setError(cause instanceof Error ? cause.message : 'Viewer error'),
    [],
  );
  const range = s.timeRange;
  const analysisError = s.analysis.status === 'error' ? s.analysis.error : undefined;
  const channels = displayChannelCount(s);
  const comparison = compare && channels >= 2;
  const {
    range: intensityRange,
    dynamicRange,
    dynamicRangeSliderValue,
    palette,
    scale,
  } = displayControls(s.display, 'viridis');
  const status = analysisStatus(s.analysis, opening);
  const annotationDisabled = opening || !s.source;

  useBlocker({
    shouldBlockFn: ({ current, next }) =>
      current.pathname !== next.pathname &&
      annotationWorkspace.hasUnsavedAnnotations() &&
      !window.confirm(
        'Leave this page? Unsaved annotations and drafts will be discarded. Cancel to export them first.',
      ),
    enableBeforeUnload: false,
  });

  const canReplaceSource = useCallback(
    () =>
      !annotationWorkspace.hasUnsavedAnnotations() ||
      window.confirm(
        'Replace this recording? Current annotations and drafts will be discarded. Cancel to export them first.',
      ),
    [annotationWorkspace],
  );

  /** Open a recording and disable channel comparison when the accepted source is mono. */
  const openRecording = useCallback(
    async (open: () => Promise<void>) => {
      if (!canReplaceSource()) return;
      setError(undefined);
      const previousSource = c.getSnapshot().source;
      await open();

      const next = c.getSnapshot();
      if (
        !next.disposed &&
        next.source !== previousSource &&
        sourceChannelCount(next) < 2
      )
        setCompare(false);
    },
    [c, canReplaceSource],
  );

  useStudioRecording(
    useMemo(
      () => ({
        controller: c,
        sourceSession,
        loadSample() {
          if (!canReplaceSource()) return;
          setError(undefined);
          workspace.loadSample();
        },
        openFile: (file: File) => openRecording(() => sourceSession.openFile(file)),
        openUrl: (url: string) => openRecording(() => sourceSession.openUrl(url)),
      }),
      [c, canReplaceSource, openRecording, sourceSession, workspace],
    ),
  );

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
        <span
          className="analysis-indicator"
          data-testid="analysis-indicator"
          data-status={status.status}
          role="status"
        >
          <i aria-hidden="true" />
          {status.label}
          {status.progress !== undefined && (
            <span className="analysis-progress" aria-hidden="true">
              {status.progress}%
            </span>
          )}
        </span>
      </section>
      {(error !== undefined || s.analysis.status === 'error') && (
        <p className="error" role="alert">
          {error ??
            (analysisError instanceof Error
              ? analysisError.message
              : String(analysisError))}
        </p>
      )}
      <div ref={workspaceElement} className={`workspace ${workspaceStyles.workspace}`}>
        <div className={`main-column ${workspaceStyles.mainColumn}`}>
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
                    : workspace.annotatedSample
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
              {builtins && spectrogram && scales.legend && intensityRange && (
                <div className="color-legend">
                  <span>{intensityRange.min.toFixed(0)} dB</span>
                  <i style={{ background: paletteGradient(s) }} />
                  <span>{intensityRange.max.toFixed(0)} dB</span>
                </div>
              )}
              <PlotNavigation
                className={workspaceStyles.timelineNavigation}
                frequency={builtins && spectrogram}
                panMode={panMode}
                onPanModeChange={setPanMode}
              />
            </div>
            {builtins && (waveform || spectrogram) ? (
              <div
                className={`plot-layout ${workspaceStyles.plotLayout}${comparison ? ' comparison-layout ' + workspaceStyles.comparisonLayout : ''}`}
              >
                {comparison ? (
                  <>
                    <PlotPane
                      key="left"
                      anchors={annotationAnchors}
                      annotationInteraction={
                        annotationDisabled ? undefined : annotationInteraction
                      }
                      channel={0}
                      count={channels}
                      waveform={waveform}
                      spectrogram={spectrogram}
                      scales={scales}
                      waveformStyle={waveformPresets[waveformPreset]}
                      panMode={panMode}
                      onError={onViewerError}
                    />
                    <PlotPane
                      key="right"
                      anchors={annotationAnchors}
                      annotationInteraction={
                        annotationDisabled ? undefined : annotationInteraction
                      }
                      channel={1}
                      count={channels}
                      waveform={waveform}
                      spectrogram={spectrogram}
                      scales={scales}
                      waveformStyle={waveformPresets[waveformPreset]}
                      panMode={panMode}
                      onError={onViewerError}
                    />
                  </>
                ) : (
                  <PlotPane
                    key="single"
                    anchors={annotationAnchors}
                    annotationInteraction={
                      annotationDisabled ? undefined : annotationInteraction
                    }
                    count={channels}
                    waveform={waveform}
                    spectrogram={spectrogram}
                    scales={scales}
                    waveformStyle={waveformPresets[waveformPreset]}
                    panMode={panMode}
                    onError={onViewerError}
                  />
                )}
              </div>
            ) : (
              <div className={`timeline-empty ${workspaceStyles.timelineEmpty}`}>
                <span className="icon icon-timeline" aria-hidden="true" />
                <h3>Plots hidden</h3>
                <Button
                  onClick={() => {
                    setBuiltins(true);
                    if (!waveform && !spectrogram) {
                      setWaveform(true);
                      setSpectrogram(true);
                    }
                  }}
                >
                  Show plots
                </Button>
              </div>
            )}
            <div className={`timeline-foot ${workspaceStyles.timelineFoot}`}>
              {scales.time && <span>Time in seconds</span>}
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
              <section
                className={`inspector-section display-section ${inspectorStyles.inspectorSection}`}
              >
                <div className={`panel-header ${inspectorStyles.panelHeader}`}>
                  <h2>Display</h2>
                </div>
                <div
                  className={`control-row view-checkboxes ${inspectorStyles.controlRow} ${inspectorStyles.viewCheckboxes}`}
                >
                  <label className="checkbox-row">
                    <Checkbox
                      aria-label="Built-in plots"
                      checked={builtins}
                      onChange={(event) => setBuiltins(event.target.checked)}
                    />
                    Plots
                  </label>
                  <label className="checkbox-row">
                    <Checkbox
                      checked={waveform}
                      onChange={(event) => setWaveform(event.target.checked)}
                    />
                    Waveform
                  </label>
                  <label className="checkbox-row">
                    <Checkbox
                      checked={spectrogram}
                      onChange={(event) => setSpectrogram(event.target.checked)}
                    />
                    Spectrogram
                  </label>
                </div>
                <fieldset
                  className={`scale-visibility ${inspectorStyles.scaleVisibility}`}
                >
                  <legend>Scales</legend>
                  {scaleVisibilityOptions.map(({ key, label }) => (
                    <label key={key} className="checkbox-row">
                      <Checkbox
                        checked={scales[key]}
                        onChange={(event) =>
                          setScales({ ...scales, [key]: event.target.checked })
                        }
                      />
                      {label}
                    </label>
                  ))}
                </fieldset>
                <label className={`control-row ${inspectorStyles.controlRow}`}>
                  <span>{comparison ? 'Inspect channel' : 'Channel'}</span>
                  <Select
                    controlSize="sm"
                    aria-label="Channel"
                    value={s.channelIndex ?? 0}
                    disabled={channels <= 1}
                    onChange={(event) => c.setChannelIndex(Number(event.target.value))}
                  >
                    {Array.from({ length: Math.max(1, channels) }, (_, index) => (
                      <option key={index} value={index}>
                        {channelLabel(index, Math.max(1, channels))}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className={`control-row ${inspectorStyles.controlRow}`}>
                  <span>Waveform style</span>
                  <Select
                    controlSize="sm"
                    value={waveformPreset}
                    onChange={(event) =>
                      setWaveformPreset(event.currentTarget.value as WaveformPreset)
                    }
                  >
                    {waveformPresetOptions.map(({ value, label }) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className={`control-row ${inspectorStyles.controlRow}`}>
                  <span>Frequency scale</span>
                  <Select
                    controlSize="sm"
                    value={scale}
                    disabled={!s.viewportModel}
                    onChange={(event) =>
                      setFrequencyScale(c, event.target.value as 'linear' | 'log')
                    }
                  >
                    <option value="linear">Linear</option>
                    <option value="log">Logarithmic</option>
                  </Select>
                </label>
                <label className={`control-row ${inspectorStyles.controlRow}`}>
                  <span>Palette</span>
                  <Select
                    controlSize="sm"
                    value={palette}
                    onChange={(event) =>
                      c.setColorMap(
                        event.target.value as 'viridis' | 'magma' | 'grayscale',
                      )
                    }
                  >
                    <option value="viridis">Viridis</option>
                    <option value="magma">Magma</option>
                    <option value="grayscale">Grayscale</option>
                  </Select>
                </label>
                <div className={`range-field ${inspectorStyles.rangeField}`}>
                  <span className={`range-label ${inspectorStyles.rangeLabel}`}>
                    <span>Dynamic range</span>
                    <strong>{dynamicRange.toFixed(0)} dB</strong>
                  </span>
                  <RangeSlider
                    aria-label="Dynamic range"
                    {...dynamicRangeSlider}
                    value={dynamicRangeSliderValue}
                    valueText={`${dynamicRange.toFixed(0)} dB`}
                    disabled={!intensityRange}
                    onValueChange={(value) => setDisplayRange(c, value)}
                  />
                  <span className={`range-label ${inspectorStyles.rangeLabel}`}>
                    <span>{dynamicRangeSlider.min} dB</span>
                    <span>{dynamicRangeSlider.max} dB</span>
                  </span>
                </div>
              </section>
              <SpectrumInspector showFrequencyAxis={scales.frequency} />
              <Readout />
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
