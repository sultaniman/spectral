/** Compose the controlled annotation panel and plot-anchored editor. */
import {
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
  type RefObject,
} from 'react';
import { Popover, usePopover } from '@ark-ui/react/popover';
import {
  AnnotationEditor,
  AnnotationPanel,
  Button,
  usePlotContext,
  useSpectralSelector,
} from '@spectrals/react';
import type { AnnotationPlayback } from '@spectrals/player';
import {
  annotationSourceBounds,
  downloadAnnotationDocument,
  type AnnotationWorkspace,
} from '@spectrals/playground-shared/annotation-workspace';
import {
  visibleAnnotationAnchor,
  type AnnotationAnchors,
} from '@spectrals/playground-shared/annotation-anchors';
import { closeAudioUrlDialogOnEscape } from '@spectrals/playground-shared/workspace';
import '@spectrals/playground-shared/annotation-popover.css';

/** Register a visible plot independently of the annotation layer. */
export function AnnotationPlotAnchor({ anchors }: { anchors: AnnotationAnchors }) {
  const { root, plot } = usePlotContext();
  useEffect(() => anchors.register(plot, root), [anchors, plot, root]);
  return null;
}

type TriggerRef = RefObject<HTMLElement | null>;

function rememberTrigger(trigger: TriggerRef) {
  trigger.current =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
}

/** Toolbar entry point for the latest committed selection. */
export function AnnotateSelection({
  workspace,
  anchors,
  trigger,
  disabled,
}: {
  workspace: AnnotationWorkspace;
  anchors: AnnotationAnchors;
  trigger: TriggerRef;
  disabled: boolean;
}) {
  const hasSelection = useSpectralSelector((snapshot) => snapshot.selections.length > 0);
  return (
    <Button
      disabled={disabled || !hasSelection}
      onClick={() => {
        rememberTrigger(trigger);
        const preferred = anchors.getPreferredView();
        workspace.beginNew(true, preferred?.channelIndex, preferred?.viewId);
      }}
    >
      Annotate selection
    </Button>
  );
}

/** Bind the annotation panel to the workspace collection, playback, and file actions. */
export function WorkspaceAnnotationPanel({
  workspace,
  playback,
  trigger,
  disabled,
}: {
  workspace: AnnotationWorkspace;
  playback: AnnotationPlayback;
  trigger: TriggerRef;
  disabled: boolean;
}) {
  const annotations = useSpectralSelector((snapshot) => snapshot.annotations);
  const active = useSpectralSelector((snapshot) => snapshot.activeAnnotationId);
  const editor = useSyncExternalStore(workspace.subscribe, workspace.getSnapshot);
  const playbackState = useSyncExternalStore(playback.subscribe, playback.getSnapshot);
  const file = useRef<HTMLInputElement>(null);

  function exportCollection() {
    const document = workspace.exportCollection();
    if (!document) return;

    downloadAnnotationDocument(document);
    workspace.acknowledgeCollectionExport();
  }

  return (
    <>
      <AnnotationPanel
        annotations={annotations}
        activeAnnotationId={active}
        disabled={disabled}
        playbackDisabled={playbackState.disabled}
        playingAnnotationId={playbackState.playingAnnotationId}
        onPlay={playback.play}
        onStop={playback.stop}
        onJump={playback.jump}
        onSelect={workspace.selectAnnotation}
        onAdd={() => {
          rememberTrigger(trigger);
          workspace.beginNew();
        }}
        onEdit={(id) => {
          rememberTrigger(trigger);
          workspace.beginEdit(id);
        }}
        onImport={() => file.current?.click()}
        onExport={exportCollection}
      />
      <input
        ref={file}
        type="file"
        hidden
        accept=".json,.jsonld,application/json,application/ld+json"
        aria-label="Import annotations"
        onChange={(event) => {
          const selected = event.currentTarget.files?.[0];
          if (selected) void workspace.importFile(selected);
          event.currentTarget.value = '';
        }}
      />
      {editor.status && !editor.draft && (
        <p className="annotation-workspace-feedback" role="status">
          {editor.status}
        </p>
      )}
      {editor.canonicalWarning && !editor.draft && (
        <p className="annotation-workspace-feedback">{editor.canonicalWarning}</p>
      )}
      {editor.originals.length > 0 && (
        <div className="annotation-original-actions">
          <details>
            <summary>Original imported documents ({editor.originals.length})</summary>
            {editor.originals.map(({ id, label }) => (
              <Button
                key={id}
                controlSize="sm"
                title={`Download ${label}`}
                onClick={() => {
                  const document = workspace.exportOriginal(id);
                  if (document) downloadAnnotationDocument(document, `${id}.jsonld`);
                }}
              >
                Download {label}
              </Button>
            ))}
          </details>
        </div>
      )}
    </>
  );
}

/** Place one editor beside the annotation or its entry control if it is off-screen. */
export function WorkspaceAnnotationPopover({
  workspace,
  anchors,
  trigger,
  workspaceElement,
}: {
  workspace: AnnotationWorkspace;
  anchors: AnnotationAnchors;
  trigger: TriggerRef;
  workspaceElement: RefObject<HTMLDivElement | null>;
}) {
  const editor = useSyncExternalStore(workspace.subscribe, workspace.getSnapshot);
  const bounds = useSpectralSelector((snapshot) => {
    const annotation = snapshot.annotations.find(
      (item) => item.id === snapshot.activeAnnotationId,
    );
    return annotationSourceBounds(snapshot, annotation);
  });
  const hasSelection = useSpectralSelector((snapshot) => snapshot.selections.length > 0);
  const content = useRef<HTMLDivElement>(null);
  const getAnchorRect = useCallback(() => {
    const rect = anchors.getRect(
      workspace.getAnchorAnnotation(),
      workspace.getSnapshot().preferredViewId,
    );
    if (rect) return rect;

    return (
      visibleAnnotationAnchor(trigger.current) ??
      new DOMRect(window.innerWidth / 2, window.innerHeight / 2, 1, 1)
    );
  }, [anchors, workspace, trigger]);
  const open = !!editor.draft;
  const popover = usePopover({
    open,
    onOpenChange: ({ open }) => {
      if (!open) workspace.cancel();
    },
    closeOnInteractOutside: false,
    onEscapeKeyDown: closeAudioUrlDialogOnEscape,
    portalled: false,
    finalFocusEl: () => {
      const element = trigger.current;
      return element?.isConnected && !element.matches(':disabled')
        ? element
        : (workspaceElement.current?.querySelector<HTMLElement>(
            '[data-spectral-component="annotation-panel"] button:not(:disabled)',
          ) ?? null);
    },
    initialFocusEl: () =>
      content.current?.querySelector<HTMLInputElement>(
        '[data-spectral-part="label-input"]',
      ) ?? null,
    positioning: {
      strategy: 'fixed',
      placement: 'right-start',
      flip: ['left-start', 'bottom', 'top'],
      slide: true,
      gutter: 8,
      overflowPadding: 8,
      fitViewport: true,
      boundary: () => workspaceElement.current ?? document.documentElement,
      getAnchorRect,
    },
  });
  const reposition = popover.reposition;
  const frame = useRef<number | undefined>(undefined);
  const scheduleReposition = useCallback(() => {
    if (frame.current !== undefined || !workspace.getSnapshot().draft) return;

    frame.current = requestAnimationFrame(() => {
      frame.current = undefined;
      if (workspace.getSnapshot().draft) reposition();
    });
  }, [reposition, workspace]);
  useEffect(() => {
    if (!open) return;

    const unsubscribe = anchors.subscribe(scheduleReposition);
    return () => {
      unsubscribe();
      if (frame.current !== undefined) cancelAnimationFrame(frame.current);
      frame.current = undefined;
    };
  }, [open, anchors, scheduleReposition]);
  useEffect(() => {
    if (open) scheduleReposition();
  }, [open, editor.draft, editor.preferredViewId, scheduleReposition]);

  return (
    <Popover.RootProvider value={popover} lazyMount unmountOnExit>
      <Popover.Positioner className="annotation-popover-positioner">
        <Popover.Content ref={content} className="annotation-popover-content">
          <Popover.Title className="annotation-popover-title">
            Annotation editor
          </Popover.Title>
          <Popover.Arrow className="annotation-popover-arrow">
            <Popover.ArrowTip className="annotation-popover-arrow-tip" />
          </Popover.Arrow>
          {editor.draft && (
            <AnnotationEditor
              key={editor.editingId ?? 'new'}
              draft={editor.draft}
              bounds={bounds}
              error={editor.status || undefined}
              warning={editor.canonicalWarning}
              onChange={workspace.setDraft}
              onSave={() => workspace.save()}
              onCancel={workspace.cancel}
              onDelete={editor.editingId ? workspace.remove : undefined}
              onReveal={() => workspace.reveal()}
              onUseSelection={
                hasSelection
                  ? () => {
                      const preferred = anchors.getPreferredView();
                      workspace.useSelection(preferred?.channelIndex, preferred?.viewId);
                    }
                  : undefined
              }
            />
          )}
        </Popover.Content>
      </Popover.Positioner>
    </Popover.RootProvider>
  );
}
