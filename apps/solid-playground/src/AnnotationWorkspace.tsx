/** Mount the shared annotation panel and a virtual-anchor Solid popover. */
import { createEffect, createSignal, For, onSettled, Show } from 'solid-js';
import { Portal } from '@solidjs/web';
import {
  AnnotationEditor,
  AnnotationPanel,
  Button,
  createSpectralSelector,
  type AnnotationDraft,
} from '@spectrals/solid';
import type { AnnotationPlayback } from '@spectrals/player';
import {
  annotationSourceBounds,
  downloadAnnotationDocument,
  type AnnotationWorkspace as Workspace,
} from '@spectrals/playground-shared/annotation-workspace';
import {
  visibleAnnotationAnchor,
  type AnnotationAnchors,
} from '@spectrals/playground-shared/annotation-anchors';
import { closeAudioUrlDialogOnEscape } from '@spectrals/playground-shared/workspace';
import '@spectrals/playground-shared/annotation-popover.css';

/** Read the keyed editor's reactive workspace values inside JSX tracking scopes. */
function ActiveAnnotationEditor(props: {
  draft: () => AnnotationDraft;
  snapshot: () => ReturnType<Workspace['getSnapshot']>;
  bounds: () => ReturnType<typeof annotationSourceBounds>;
  hasSelection: () => boolean;
  workspace: Workspace;
  onUseSelection: () => void;
}) {
  return (
    <AnnotationEditor
      draft={props.draft()}
      bounds={props.bounds()}
      error={props.snapshot().status}
      warning={props.snapshot().canonicalWarning}
      onChange={(value) => props.workspace.setDraft(value)}
      onSave={() => props.workspace.save()}
      onCancel={() => props.workspace.cancel()}
      onDelete={props.snapshot().editingId ? () => props.workspace.remove() : undefined}
      onReveal={() => props.workspace.reveal()}
      onUseSelection={props.hasSelection() ? props.onUseSelection : undefined}
    />
  );
}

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
    (snapshot) =>
      annotationSourceBounds(
        snapshot,
        snapshot.annotations.find((item) => item.id === snapshot.activeAnnotationId),
      ),
    (a, b) =>
      a.durationSeconds === b.durationSeconds &&
      a.maxFrequencyHz === b.maxFrequencyHz &&
      a.channelCount === b.channelCount,
  );
  const [state, setState] = createSignal(() => props.workspace.getSnapshot());
  const [playbackState, setPlaybackState] = createSignal(() =>
    props.playback.getSnapshot(),
  );

  let fileInput: HTMLInputElement | undefined;
  let panel: HTMLElement | undefined;
  let content: HTMLDivElement | undefined;
  let frame: number | undefined;
  let focusOnNextFrame = false;
  const [position, setPosition] = createSignal({
    left: 0,
    top: 0,
    placement: 'right-start' as 'right-start' | 'left-start' | 'bottom' | 'top',
  });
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
  const finalFocusElement = () => {
    const trigger = props.focusTrigger();
    return trigger?.isConnected && !trigger.matches(':disabled')
      ? trigger
      : (panel?.querySelector<HTMLElement>('button:not(:disabled)') ?? null);
  };
  const availableBounds = () => {
    const viewport = window.visualViewport;
    const viewportLeft = viewport?.offsetLeft ?? 0;
    const viewportTop = viewport?.offsetTop ?? 0;
    const viewportBounds = {
      left: viewportLeft,
      top: viewportTop,
      right: viewportLeft + (viewport?.width ?? window.innerWidth),
      bottom: viewportTop + (viewport?.height ?? window.innerHeight),
    };
    const boundary = props.workspaceElement();
    if (!boundary) return viewportBounds;

    const rect = boundary.getBoundingClientRect();
    return {
      left: Math.max(viewportBounds.left, rect.left),
      top: Math.max(viewportBounds.top, rect.top),
      right: Math.min(viewportBounds.right, rect.right),
      bottom: Math.min(viewportBounds.bottom, rect.bottom),
    };
  };
  const positionPopover = () => {
    const element = content;
    if (!element) return;

    const bounds = availableBounds();
    const padding = 8;
    element.style.setProperty(
      '--available-width',
      `${Math.max(0, bounds.right - bounds.left - padding * 2)}px`,
    );
    element.style.setProperty(
      '--available-height',
      `${Math.max(0, bounds.bottom - bounds.top - padding * 2)}px`,
    );

    const anchor = anchorRect();
    const size = element.getBoundingClientRect();
    const candidates = [
      { placement: 'right-start' as const, left: anchor.right + 8, top: anchor.top },
      {
        placement: 'left-start' as const,
        left: anchor.left - size.width - 8,
        top: anchor.top,
      },
      { placement: 'bottom' as const, left: anchor.left, top: anchor.bottom + 8 },
      { placement: 'top' as const, left: anchor.left, top: anchor.top - size.height - 8 },
    ];
    const selected =
      candidates.find(
        ({ left, top }) =>
          left >= bounds.left + padding &&
          top >= bounds.top + padding &&
          left + size.width <= bounds.right - padding &&
          top + size.height <= bounds.bottom - padding,
      ) ?? candidates[0]!;
    const minimumLeft = bounds.left + padding;
    const minimumTop = bounds.top + padding;
    const maximumLeft = Math.max(minimumLeft, bounds.right - padding - size.width);
    const maximumTop = Math.max(minimumTop, bounds.bottom - padding - size.height);

    setPosition({
      left: Math.max(minimumLeft, Math.min(maximumLeft, selected.left)),
      top: Math.max(minimumTop, Math.min(maximumTop, selected.top)),
      placement: selected.placement,
    });
  };
  const scheduleReposition = (focus = false) => {
    if (focus) focusOnNextFrame = true;

    if (frame !== undefined || !props.workspace.getSnapshot().draft) return;

    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (!props.workspace.getSnapshot().draft) {
        focusOnNextFrame = false;
        return;
      }

      positionPopover();
      if (focusOnNextFrame) {
        focusOnNextFrame = false;
        content
          ?.querySelector<HTMLInputElement>('[data-spectral-part="label-input"]')
          ?.focus();
      }
    });
  };
  createEffect(
    () => !!state().draft,
    (open, wasOpen) => {
      if (!open) {
        if (wasOpen) finalFocusElement()?.focus();
        return;
      }

      scheduleReposition(!wasOpen);
      const dismissOnEscape = (event: KeyboardEvent) => {
        if (event.key !== 'Escape') return;

        closeAudioUrlDialogOnEscape(event);
        if (event.defaultPrevented) return;

        event.preventDefault();
        props.workspace.cancel();
      };
      document.addEventListener('keydown', dismissOnEscape);
      return () => document.removeEventListener('keydown', dismissOnEscape);
    },
  );
  createEffect(
    () => props.workspace,
    (workspace) => {
      const update = () => setState(workspace.getSnapshot());
      const unsubscribe = workspace.subscribe(update);
      update();
      return unsubscribe;
    },
  );
  createEffect(
    () => props.playback,
    (playback) => {
      const update = () => setPlaybackState(playback.getSnapshot());
      const unsubscribe = playback.subscribe(update);
      update();
      return unsubscribe;
    },
  );
  const reposition = () => scheduleReposition();
  createEffect(
    () => props.anchors,
    (anchors) => anchors.subscribe(reposition),
  );
  onSettled(() => {
    const viewport = window.visualViewport;
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    viewport?.addEventListener('resize', reposition);
    viewport?.addEventListener('scroll', reposition);
    scheduleReposition();

    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
      viewport?.removeEventListener('resize', reposition);
      viewport?.removeEventListener('scroll', reposition);
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
    };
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
          if (!document) return;

          downloadAnnotationDocument(document);
          props.workspace.acknowledgeCollectionExport();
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
      <Show when={state().draft}>
        <Portal>
          <div
            class="annotation-popover-positioner"
            data-placement={position().placement}
            style={`position: fixed; left: ${position().left}px; top: ${position().top}px;`}
          >
            <div
              ref={(element) => {
                content = element;
              }}
              class="annotation-popover-content"
              role="dialog"
              aria-modal="false"
              aria-label="Annotation editor"
              tabindex="-1"
            >
              <span class="annotation-popover-arrow" aria-hidden="true">
                <span class="annotation-popover-arrow-tip" />
              </span>
              <span class="annotation-popover-title">Annotation editor</span>
              <Show when={state().draft && (state().editingId ?? 'new')} keyed>
                {(_key) => (
                  <ActiveAnnotationEditor
                    draft={() => state().draft!}
                    snapshot={state}
                    bounds={bounds}
                    hasSelection={() => !!selection()}
                    workspace={props.workspace}
                    onUseSelection={props.onUseSelection}
                  />
                )}
              </Show>
            </div>
          </div>
        </Portal>
      </Show>
    </>
  );
}
