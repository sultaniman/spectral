/** Own the Solid analysis workspace and its playback and analysis session. */
import { createSignal, For, onSettled, Show } from 'solid-js';
import { useBeforeLeave } from '@solidjs/router';
import { createController } from '@spectral/controller';
import {
  connectPlayer,
  createAnnotationPlayback,
  createPlayer,
  type AnnotationPlayback,
} from '@spectral/player';
import {
  Button,
  Checkbox,
  PlotNavigation,
  RangeSlider,
  Select,
  SpectralProvider,
  PlayerProvider,
  createSpectralSelector,
  usePlayer,
  useSpectralController,
  type AnnotationInteractionOptions,
} from '@spectral/solid';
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
import { PlayerControls } from './PlayerControls.js';
import { AnnotationWorkspace } from './AnnotationWorkspace.js';
import { PlotPane, Readout, SpectrumInspector } from './WorkspaceComponents.js';
import { useStudioHeader } from './studio-layout.js';
import {
  waveformPresetOptions,
  waveformPresets,
  type WaveformPreset,
} from '@spectral/playground-shared/waveform-presets';

/** Coordinate the route-owned source session and workspace state. */
function WorkspaceContent(props: {
  annotatedSample?: boolean;
  playback: AnnotationPlayback;
}) {
  const s = createSpectralSelector(selectWorkspaceLayout, sameSelection);
  const selection = createSpectralSelector(
    (snapshot) => snapshot.selections.at(-1)?.timeSeconds,
  );
  const c = useSpectralController();
  const player = usePlayer();
  const annotationWorkspace = createAnnotationWorkspace(c(), {
    confirmDiscardDraft: () =>
      window.confirm('Discard unsaved annotation changes? Save or export them first.'),
  });
  const annotationAnchors = createAnnotationAnchors();
  let workspaceElement!: HTMLDivElement;
  let annotationTrigger: HTMLElement | undefined;
  useBeforeLeave((event) => {
    if (event.defaultPrevented || !annotationWorkspace.hasUnsavedAnnotations()) return;
    if (
      !window.confirm(
        'Leave this page? Unsaved annotations and drafts will be discarded. Cancel to export them first.',
      )
    )
      event.preventDefault();
  });
  const annotationInteraction: AnnotationInteractionOptions = {
    onSelect: annotationWorkspace.selectAnnotation,
    onResize: (event) => {
      if (event.type === 'start' && !annotationWorkspace.getSnapshot().draft)
        annotationTrigger = undefined;
      annotationWorkspace.resizeAnnotation(event);
    },
  };
  const sourceSession = createSourceSession({
    controller: c(),
    player: player(),
    mode: 'spectrogram',
  });
  const [sourceState, setSourceState] = createSignal(sourceSession.getSnapshot());
  const fileName = () => sourceState().fileName;
  const opening = () => sourceState().isOpening;
  const [viewerError, setError] = createSignal('');
  const error = () => viewerError() || sourceState().error;
  const [waveform, setWaveform] = createSignal(true);
  const [waveformPreset, setWaveformPreset] = createSignal<WaveformPreset>('square');
  const [spectrogram, setSpectrogram] = createSignal(true);
  const [builtins, setBuiltins] = createSignal(true);
  const [compare, setCompare] = createSignal(false);
  const [panMode, setPanMode] = createSignal(false);
  const [scales, setScales] = createSignal(defaultScaleVisibility);
  const onViewerError = (cause: unknown) =>
    setError(cause instanceof Error ? cause.message : 'Viewer error');
  const range = () => s().timeRange;
  const analysisError = () => {
    const analysis = s().analysis;
    return analysis.status === 'error'
      ? analysis.error instanceof Error
        ? analysis.error.message
        : String(analysis.error)
      : '';
  };
  const channels = () => displayChannelCount(s());
  const sourceChannels = () => sourceChannelCount(s());
  const comparison = () => compare() && channels() >= 2;
  const controls = () => displayControls(s().display, 'viridis');
  const intensityRange = () => controls().range;
  const dynamicRange = () => controls().dynamicRange;
  const palette = () => controls().palette;
  const scale = () => controls().scale;
  const sampleRate = () => s().source?.sampleRate;
  const status = () => analysisStatus(s().analysis, opening());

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

  function canReplaceSource() {
    return (
      !annotationWorkspace.hasUnsavedAnnotations() ||
      window.confirm(
        'Replace this recording? Current annotations and drafts will be discarded. Cancel to export them first.',
      )
    );
  }

  /** Clear viewer errors before restoring the shared sample. */
  function loadSample() {
    if (!canReplaceSource()) return;
    setError('');
    sourceSession.loadSample();

    const sourceId = c().getSnapshot().sourceId;
    if (props.annotatedSample && sourceId && !sourceSession.getSnapshot().error) {
      const annotations = createDemoAnnotations(sourceId);
      c().setAnnotations(annotations);
      c().setActiveAnnotation(
        annotations.find(({ region }) => region.kind === 'time-frequency')?.id,
      );
      annotationWorkspace.acceptCurrentCollection();
    }
  }

  onSettled(() => {
    const unsubscribeSource = sourceSession.subscribe(() =>
      setSourceState(sourceSession.getSnapshot()),
    );
    loadSample();

    return () => {
      unsubscribeSource();
      sourceSession.dispose();
      annotationWorkspace.dispose();
    };
  });

  /** Open a recording and disable channel comparison when the accepted source is mono. */
  async function openRecording(open: () => Promise<void>) {
    if (!canReplaceSource()) return;
    setError('');
    const previousSource = c().getSnapshot().source;
    await open();

    const next = c().getSnapshot();
    if (!next.disposed && next.source !== previousSource && sourceChannelCount(next) < 2)
      setCompare(false);
  }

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
    onLoadSample: () => {
      loadSample();
    },
    onOpenFile: (file) => openRecording(() => sourceSession.openFile(file)),
    onOpenUrl: (url) => openRecording(() => sourceSession.openUrl(url)),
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
        <span
          class="analysis-indicator"
          data-testid="analysis-indicator"
          data-status={status().status}
          role="status"
        >
          <i aria-hidden="true" />
          {status().label}
          <Show when={status().progress !== undefined}>
            <span class="analysis-progress" aria-hidden="true">
              {status().progress}%
            </span>
          </Show>
        </span>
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
          <section
            class={`timeline-panel ${workspaceStyles.timelinePanel}`}
            aria-label="Audio timeline"
            data-spectral-busy={opening() ? '' : undefined}
            aria-busy={opening() ? 'true' : undefined}
          >
            <div class={`timeline-heading ${workspaceStyles.timelineHeading}`}>
              <div>
                <h2>
                  {comparison()
                    ? 'Channel comparison'
                    : props.annotatedSample
                      ? 'Annotated timeline'
                      : 'Timeline'}
                </h2>
                <span class="technical-value">
                  {comparison()
                    ? 'Shared time'
                    : channels()
                      ? channelLabel(s().channelIndex ?? 0, channels())
                      : '—'}
                </span>
              </div>
              <Show
                when={builtins() && spectrogram() && scales().legend && intensityRange()}
              >
                <div class="color-legend">
                  <span>{intensityRange()!.min.toFixed(0)} dB</span>
                  <i style={{ background: paletteGradient(s()) }} />
                  <span>{intensityRange()!.max.toFixed(0)} dB</span>
                </div>
              </Show>
              <PlotNavigation
                class={workspaceStyles.timelineNavigation}
                frequency={builtins() && spectrogram()}
                panMode={panMode()}
                onPanModeChange={setPanMode}
              />
            </div>
            <Show
              when={builtins() && (waveform() || spectrogram())}
              fallback={
                <div class={`timeline-empty ${workspaceStyles.timelineEmpty}`}>
                  <span class="icon icon-timeline" aria-hidden="true" />
                  <h3>Plots hidden</h3>
                  <Button
                    onClick={() => {
                      setBuiltins(true);
                      if (!waveform() && !spectrogram()) {
                        setWaveform(true);
                        setSpectrogram(true);
                      }
                    }}
                  >
                    Show plots
                  </Button>
                </div>
              }
            >
              <div
                class={`plot-layout ${workspaceStyles.plotLayout}${comparison() ? ' comparison-layout ' + workspaceStyles.comparisonLayout : ''}`}
              >
                <Show
                  when={comparison()}
                  fallback={
                    <PlotPane
                      count={channels()}
                      waveform={waveform()}
                      spectrogram={spectrogram()}
                      scales={scales()}
                      waveformStyle={waveformPresets[waveformPreset()]}
                      panMode={panMode()}
                      onError={onViewerError}
                      annotationAnchors={annotationAnchors}
                      annotationInteraction={
                        opening() || !s().source ? undefined : annotationInteraction
                      }
                    />
                  }
                >
                  <PlotPane
                    channel={0}
                    count={channels()}
                    waveform={waveform()}
                    spectrogram={spectrogram()}
                    scales={scales()}
                    waveformStyle={waveformPresets[waveformPreset()]}
                    panMode={panMode()}
                    onError={onViewerError}
                    annotationAnchors={annotationAnchors}
                    annotationInteraction={
                      opening() || !s().source ? undefined : annotationInteraction
                    }
                  />
                  <PlotPane
                    channel={1}
                    count={channels()}
                    waveform={waveform()}
                    spectrogram={spectrogram()}
                    scales={scales()}
                    waveformStyle={waveformPresets[waveformPreset()]}
                    panMode={panMode()}
                    onError={onViewerError}
                    annotationAnchors={annotationAnchors}
                    annotationInteraction={
                      opening() || !s().source ? undefined : annotationInteraction
                    }
                  />
                </Show>
              </div>
            </Show>
            <div class={`timeline-foot ${workspaceStyles.timelineFoot}`}>
              <Show when={scales().time}>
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
            playback={props.playback}
            anchors={annotationAnchors}
            opening={opening()}
            workspaceElement={() => workspaceElement}
            focusTrigger={() => annotationTrigger}
            onAdd={() => addAnnotation()}
            onEdit={editAnnotation}
            onUseSelection={useAnnotationSelection}
          />
          <Show when={!props.annotatedSample}>
            <section
              class={`inspector-section display-section ${inspectorStyles.inspectorSection}`}
            >
              <div class={`panel-header ${inspectorStyles.panelHeader}`}>
                <h2>Display</h2>
              </div>
              <div
                class={`control-row view-checkboxes ${inspectorStyles.controlRow} ${inspectorStyles.viewCheckboxes}`}
              >
                <label class="checkbox-row">
                  <Checkbox
                    aria-label="Built-in plots"
                    checked={builtins()}
                    onChange={(event) => setBuiltins(event.currentTarget.checked)}
                  />
                  Plots
                </label>
                <label class="checkbox-row">
                  <Checkbox
                    checked={waveform()}
                    onChange={(event) => setWaveform(event.currentTarget.checked)}
                  />
                  Waveform
                </label>
                <label class="checkbox-row">
                  <Checkbox
                    checked={spectrogram()}
                    onChange={(event) => setSpectrogram(event.currentTarget.checked)}
                  />
                  Spectrogram
                </label>
              </div>
              <fieldset class={`scale-visibility ${inspectorStyles.scaleVisibility}`}>
                <legend>Scales</legend>
                <For each={scaleVisibilityOptions}>
                  {({ key, label }) => (
                    <label class="checkbox-row">
                      <Checkbox
                        checked={scales()[key]}
                        onChange={(event) =>
                          setScales((previous) => ({
                            ...previous,
                            [key]: event.currentTarget.checked,
                          }))
                        }
                      />
                      {label}
                    </label>
                  )}
                </For>
              </fieldset>
              <label class={`control-row ${inspectorStyles.controlRow}`}>
                <span>{comparison() ? 'Inspect channel' : 'Channel'}</span>
                <Select
                  controlSize="sm"
                  aria-label="Channel"
                  value={String(s().channelIndex ?? 0)}
                  disabled={channels() <= 1}
                  onChange={(event) =>
                    c().setChannelIndex(Number(event.currentTarget.value))
                  }
                >
                  <For
                    each={Array.from(
                      { length: Math.max(1, channels()) },
                      (_, index) => index,
                    )}
                  >
                    {(index) => (
                      <option value={index}>
                        {channelLabel(index, Math.max(1, channels()))}
                      </option>
                    )}
                  </For>
                </Select>
              </label>
              <label class={`control-row ${inspectorStyles.controlRow}`}>
                <span>Waveform style</span>
                <Select
                  controlSize="sm"
                  value={waveformPreset()}
                  onChange={(event) =>
                    setWaveformPreset(event.currentTarget.value as WaveformPreset)
                  }
                >
                  <For each={waveformPresetOptions}>
                    {({ value, label }) => <option value={value}>{label}</option>}
                  </For>
                </Select>
              </label>
              <label class={`control-row ${inspectorStyles.controlRow}`}>
                <span>Frequency scale</span>
                <Select
                  controlSize="sm"
                  value={scale()}
                  disabled={!s().viewportModel}
                  onChange={(event) =>
                    setFrequencyScale(c(), event.currentTarget.value as 'linear' | 'log')
                  }
                >
                  <option value="linear">Linear</option>
                  <option value="log">Logarithmic</option>
                </Select>
              </label>
              <label class={`control-row ${inspectorStyles.controlRow}`}>
                <span>Palette</span>
                <Select
                  controlSize="sm"
                  value={palette()}
                  onChange={(event) =>
                    c().setColorMap(
                      event.currentTarget.value as 'viridis' | 'magma' | 'grayscale',
                    )
                  }
                >
                  <option value="viridis">Viridis</option>
                  <option value="magma">Magma</option>
                  <option value="grayscale">Grayscale</option>
                </Select>
              </label>
              <div class={`range-field ${inspectorStyles.rangeField}`}>
                <span class={`range-label ${inspectorStyles.rangeLabel}`}>
                  <span>Dynamic range</span>
                  <strong>{dynamicRange().toFixed(0)} dB</strong>
                </span>
                <RangeSlider
                  aria-label="Dynamic range"
                  {...dynamicRangeSlider}
                  value={controls().dynamicRangeSliderValue}
                  valueText={`${dynamicRange().toFixed(0)} dB`}
                  disabled={!intensityRange()}
                  onValueChange={(value) => setDisplayRange(c(), value)}
                />
                <span class={`range-label ${inspectorStyles.rangeLabel}`}>
                  <span>{dynamicRangeSlider.min} dB</span>
                  <span>{dynamicRangeSlider.max} dB</span>
                </span>
              </div>
            </section>
            <SpectrumInspector showFrequencyAxis={scales().frequency} />
            <Readout />
          </Show>
        </aside>
      </div>
      <PlayerControls selection={selection()} />
    </>
  );
}
/** Render an independent analysis session with optional example annotations. */
export function AnalysisWorkspace(props: { annotatedSample?: boolean }) {
  const controller = createController();
  const player = createPlayer();
  const playback = createAnnotationPlayback(player, controller);
  const disconnectPlayer = connectPlayer(player, controller, {
    followPlayback: true,
    followSelection: playback.followSelection,
  });
  onSettled(() => {
    controller.setColorMap('grayscale');

    return () => {
      playback.dispose();
      disconnectPlayer();
      player.dispose();
      controller.dispose();
    };
  });

  return (
    <SpectralProvider controller={controller}>
      <PlayerProvider player={player}>
        <WorkspaceContent annotatedSample={props.annotatedSample} playback={playback} />
      </PlayerProvider>
    </SpectralProvider>
  );
}
