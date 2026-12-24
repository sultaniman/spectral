import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { Popover, usePopover } from '@ark-ui/react/popover';
import {
  AnnotationEditor,
  AnnotationLayer,
  AnnotationPanel,
  Button,
  CursorLayer,
  FrequencyAxis,
  LoadingIndicator,
  Playhead,
  SelectionLayer,
  SpectrogramRoot,
  SpectrogramSurface,
  TimeAxis,
  usePlotContext,
  useSpectralSelector,
} from '@spectrals/react';
import {
  visibleAnnotationAnchor,
  type AnnotationAnchors,
} from '@spectrals/playground-shared/annotation-anchors';
import {
  annotationSourceBounds,
  downloadAnnotationDocument,
  type AnnotationWorkspace,
} from '@spectrals/playground-shared/annotation-workspace';

interface AnnotationDemo {
  readonly workspace: AnnotationWorkspace;
  readonly anchors: AnnotationAnchors;
}

export function DemoAnnotationPlot({
  workspace,
  anchors,
  pan,
  onError,
}: AnnotationDemo & { pan: boolean; onError: (error: unknown) => void }) {
  return (
    <SpectrogramRoot
      className="spectral-demo-plot spectral-demo-spectrogram"
      axes={{ time: true, vertical: true }}
      dragMode={pan ? 'pan' : 'select'}
      wheelZoom="modifier"
      annotationInteraction={{
        onSelect: workspace.selectAnnotation,
        onResize: workspace.updateAnnotationRegion,
        onMove: workspace.updateAnnotationRegion,
      }}
      onError={onError}
    >
      <SpectrogramSurface aria-label="Spectrogram" />
      <TimeAxis />
      <FrequencyAxis />
      <Playhead />
      <CursorLayer />
      <SelectionLayer />
      <AnnotationLayer />
      <LoadingIndicator />
      <RegisterAnnotationAnchor anchors={anchors} />
    </SpectrogramRoot>
  );
}

function RegisterAnnotationAnchor({ anchors }: { anchors: AnnotationAnchors }) {
  const { root, plot } = usePlotContext();
  useEffect(() => anchors.register(plot, root), [anchors, plot, root]);
  return null;
}

export function DemoAnnotations({
  workspace,
  anchors,
  disabled,
}: AnnotationDemo & { disabled: boolean }) {
  const snapshot = useSpectralSelector((snapshot) => snapshot);
  const { annotations, activeAnnotationId, selections } = snapshot;
  const editor = useSyncExternalStore(workspace.subscribe, workspace.getSnapshot);
  const panel = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const editing = editor.draft !== undefined;

  const getAnchorRect = useCallback(
    () =>
      anchors.getRect(
        workspace.getAnchorAnnotation(),
        workspace.getSnapshot().preferredViewId,
      ) ??
      visibleAnnotationAnchor(trigger.current) ??
      new DOMRect(window.innerWidth / 2, window.innerHeight / 2, 1, 1),
    [anchors, workspace],
  );
  const popover = usePopover({
    open: editing,
    onOpenChange: ({ open }) => {
      if (!open) workspace.cancel();
    },
    closeOnInteractOutside: false,
    portalled: false,
    initialFocusEl: () =>
      content.current?.querySelector<HTMLInputElement>(
        '[data-spectral-part="label-input"]',
      ) ?? null,
    finalFocusEl: () => {
      const element = trigger.current;
      return element?.isConnected && !element.matches(':disabled')
        ? element
        : (panel.current?.querySelector<HTMLElement>('button:not(:disabled)') ?? null);
    },
    positioning: {
      strategy: 'fixed',
      placement: 'right-start',
      flip: ['left-start', 'bottom', 'top'],
      slide: true,
      gutter: 8,
      overflowPadding: 8,
      fitViewport: true,
      getAnchorRect,
    },
  });
  const { reposition } = popover;
  const frame = useRef<number | undefined>(undefined);
  const scheduleReposition = useCallback(() => {
    if (frame.current !== undefined || !workspace.getSnapshot().draft) return;

    frame.current = requestAnimationFrame(() => {
      frame.current = undefined;
      if (workspace.getSnapshot().draft) reposition();
    });
  }, [reposition, workspace]);

  useEffect(() => {
    if (!editing) return;

    const unsubscribe = anchors.subscribe(scheduleReposition);
    return () => {
      unsubscribe();
      if (frame.current !== undefined) cancelAnimationFrame(frame.current);
      frame.current = undefined;
    };
  }, [anchors, editing, scheduleReposition]);

  useEffect(() => {
    if (editing) scheduleReposition();
  }, [editing, editor.draft, editor.preferredViewId, scheduleReposition]);

  function beginEdit(edit: () => void) {
    const focused = document.activeElement;
    trigger.current = focused instanceof HTMLElement ? focused : null;
    edit();
  }

  function exportCollection() {
    const document = workspace.exportCollection();
    if (document) downloadAnnotationDocument(document);
  }

  const hasSelection = selections.length > 0;
  const preferred = anchors.getPreferredView();

  return (
    <div className="spectral-demo-annotations" ref={panel}>
      <Button
        disabled={disabled || !hasSelection || editing}
        onClick={() =>
          beginEdit(() =>
            workspace.beginNew(true, preferred?.channelIndex, preferred?.viewId),
          )
        }
      >
        Annotate selection
      </Button>
      <AnnotationPanel
        className="spectral-demo-annotation-panel"
        annotations={annotations}
        activeAnnotationId={activeAnnotationId}
        disabled={disabled || editing}
        onSelect={workspace.selectAnnotation}
        onAdd={() => beginEdit(() => workspace.beginNew())}
        onEdit={(id) => beginEdit(() => workspace.beginEdit(id))}
        onExport={exportCollection}
      />
      <Popover.RootProvider value={popover} lazyMount unmountOnExit>
        <Popover.Positioner className="annotation-popover-positioner">
          <Popover.Content className="annotation-popover-content" ref={content}>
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
                bounds={annotationSourceBounds(
                  snapshot,
                  annotations.find(({ id }) => id === editor.editingId),
                )}
                error={editor.status || undefined}
                onChange={workspace.setDraft}
                onSave={workspace.save}
                onCancel={workspace.cancel}
                onDelete={editor.editingId ? workspace.remove : undefined}
              />
            )}
          </Popover.Content>
        </Popover.Positioner>
      </Popover.RootProvider>
      {!editing && editor.status && <p role="status">{editor.status}</p>}
    </div>
  );
}
