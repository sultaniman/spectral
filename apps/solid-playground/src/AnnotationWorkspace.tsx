/** Mount the shared annotation panel and a virtual-anchor Solid popover. */
import { createEffect, createSignal, For, onCleanup, Show, untrack } from 'solid-js';
import { Portal } from 'solid-js/web';
import { Popover, usePopover, type UsePopoverProps } from '@ark-ui/solid/popover';
import {
  AnnotationEditor,
  AnnotationPanel,
  Button,
  createSpectralSelector,
} from '@spectral/solid';
import type { AnnotationPlayback } from '@spectral/player';
import {
  annotationSourceBounds,
  downloadAnnotationDocument,
  type AnnotationWorkspace as Workspace,
} from '@spectral/playground-shared/annotation-workspace';
import {
  visibleAnnotationAnchor,
  type AnnotationAnchors,
} from '@spectral/playground-shared/annotation-anchors';
import { closeAudioUrlDialogOnEscape } from '@spectral/playground-shared/workspace';
import '@spectral/playground-shared/annotation-popover.css';

/** Bind the annotation panel and editor to the workspace, playback, and plot anchors. */
export function AnnotationWorkspace(props: {
  workspace: Workspace;
  playback: AnnotationPlayback;
  anchors: AnnotationAnchors;
  opening: boolean;
  workspaceElement: () => HTMLElement | undefined;
  focusTrigger: () => HTMLElement | undefined;
  onAdd: () => void;
  onEdit: (id: string) => void;
  onUseSelection: () => void;
}) {
  const annotations = createSpectralSelector((state) => state.annotations);
  const active = createSpectralSelector((state) => state.activeAnnotationId);
  const sourceId = createSpectralSelector((state) => state.sourceId);
  const selection = createSpectralSelector((state) => state.selections.at(-1));
  const bounds = createSpectralSelector(
    annotationSourceBounds,
    (a, b) =>
      a.durationSeconds === b.durationSeconds &&
      a.maxFrequencyHz === b.maxFrequencyHz &&
      a.channelCount === b.channelCount,
  );
  const [state, setState] = createSignal(props.workspace.getSnapshot());
  const unsubscribe = props.workspace.subscribe(() =>
    setState(props.workspace.getSnapshot()),
  );
  onCleanup(unsubscribe);
  const [playbackState, setPlaybackState] = createSignal(props.playback.getSnapshot());
  const unsubscribePlayback = props.playback.subscribe(() =>
    setPlaybackState(props.playback.getSnapshot()),
  );
  onCleanup(unsubscribePlayback);

  let fileInput: HTMLInputElement | undefined;
  let form: HTMLFormElement | undefined;
  let panel: HTMLElement | undefined;
  const anchorRect = () => {
    const rect = props.anchors.getRect(
      props.workspace.getAnchorAnnotation(),
      props.workspace.getSnapshot().preferredViewId,
    );
    if (rect) return rect;

    return (
      visibleAnnotationAnchor(props.focusTrigger()) ??
      new DOMRect(innerWidth / 2, innerHeight / 2, 1, 1)
    );
  };
  const positioning: UsePopoverProps['positioning'] = {
    getAnchorRect: anchorRect,
    strategy: 'fixed',
    placement: 'right-start',
    gutter: 8,
    overflowPadding: 8,
    flip: ['left-start', 'bottom', 'top'],
    slide: true,
    fitViewport: true,
    boundary: () => props.workspaceElement() ?? document.documentElement,
  };
  const popover = usePopover(() => ({
    open: !!state().draft,
    modal: false,
    closeOnInteractOutside: false,
    onEscapeKeyDown: closeAudioUrlDialogOnEscape,
    restoreFocus: true,
    initialFocusEl: () =>
      form?.querySelector<HTMLInputElement>('[data-spectral-part="label-input"]') ?? null,
    finalFocusEl: () => {
      const trigger = props.focusTrigger();
      return trigger?.isConnected && !trigger.matches(':disabled')
        ? trigger
        : (panel?.querySelector<HTMLElement>('button:not(:disabled)') ?? null);
    },
    onOpenChange: ({ open }) => {
      if (!open) props.workspace.cancel();
    },
    positioning,
  }));
  let frame: number | undefined;
  const reposition = () => {
    if (frame !== undefined || !props.workspace.getSnapshot().draft) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (props.workspace.getSnapshot().draft) popover().reposition();
    });
  };
  const unsubscribeAnchors = props.anchors.subscribe(reposition);
  createEffect(() => {
    if (state().draft) untrack(reposition);
  });
  onCleanup(() => {
    unsubscribeAnchors();
    if (frame !== undefined) cancelAnimationFrame(frame);
  });

  return (
    <>
      <AnnotationPanel
        ref={(element) => {
          panel = element;
        }}
        annotations={annotations()}
        activeAnnotationId={active()}
        disabled={!sourceId() || props.opening}
        playbackDisabled={playbackState().disabled}
        playingAnnotationId={playbackState().playingAnnotationId}
        onPlay={props.playback.play}
        onStop={props.playback.stop}
        onJump={props.playback.jump}
        onSelect={props.workspace.selectAnnotation}
        onAdd={props.onAdd}
        onEdit={props.onEdit}
        onImport={() => fileInput?.click()}
        onExport={() => {
          const document = props.workspace.exportCollection();
          if (document) downloadAnnotationDocument(document);
        }}
      />
      <input
        ref={(element) => {
          fileInput = element;
        }}
        type="file"
        accept=".json,.jsonld,application/json,application/ld+json"
        aria-label="Import annotations"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          if (file) void props.workspace.importFile(file);
          event.currentTarget.value = '';
        }}
      />
      <Show when={state().status && !state().draft}>
        <p class="annotation-workspace-feedback" role="status">
          {state().status}
        </p>
      </Show>
      <Show when={state().canonicalWarning && !state().draft}>
        <p class="annotation-workspace-feedback">{state().canonicalWarning}</p>
      </Show>
      <Show when={state().originals.length}>
        <div class="annotation-original-actions">
          <details>
            <summary>Original imported documents ({state().originals.length})</summary>
            <For each={state().originals}>
              {(original) => (
                <Button
                  controlSize="sm"
                  title={`Download ${original.label}`}
                  onClick={() => {
                    const document = props.workspace.exportOriginal(original.id);
                    if (document)
                      downloadAnnotationDocument(document, `${original.id}.jsonld`);
                  }}
                >
                  Download {original.label}
                </Button>
              )}
            </For>
          </details>
        </div>
      </Show>
      <Popover.RootProvider value={popover} lazyMount unmountOnExit>
        <Portal>
          <Popover.Positioner class="annotation-popover-positioner">
            <Popover.Content
              class="annotation-popover-content"
              aria-label="Annotation editor"
            >
              <Popover.Arrow class="annotation-popover-arrow">
                <Popover.ArrowTip class="annotation-popover-arrow-tip" />
              </Popover.Arrow>
              <Popover.Title class="annotation-popover-title">
                Annotation editor
              </Popover.Title>
              <Show when={state().draft && (state().editingId ?? 'new')} keyed>
                {(_key) => (
                  <AnnotationEditor
                    ref={(element) => {
                      form = element;
                    }}
                    draft={state().draft!}
                    bounds={bounds()}
                    error={state().status}
                    warning={state().canonicalWarning}
                    onChange={(value) => props.workspace.setDraft(value)}
                    onSave={() => props.workspace.save()}
                    onCancel={() => props.workspace.cancel()}
                    onDelete={
                      state().editingId ? () => props.workspace.remove() : undefined
                    }
                    onReveal={() => props.workspace.reveal()}
                    onUseSelection={selection() ? props.onUseSelection : undefined}
                  />
                )}
              </Show>
            </Popover.Content>
          </Popover.Positioner>
        </Portal>
      </Popover.RootProvider>
    </>
  );
}
