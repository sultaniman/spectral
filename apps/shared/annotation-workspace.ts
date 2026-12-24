/** Shared annotation drafts and local Web Annotation interchange for the playgrounds. */
import {
  annotationDraftRegion,
  annotationFromDraft,
  annotationTextualLabel,
  createAnnotationDraft,
  exportWebAnnotation,
  exportWebAnnotationCollection,
  importWebAnnotation,
  importWebAnnotationCollection,
  importWebAnnotationPage,
  type Annotation,
  type AnnotationDraft,
  type AnnotationDraftBounds,
  type AnnotationRegion,
  type ImportedWebAnnotation,
  type ImportedWebAnnotationPage,
  type JsonObject,
  type JsonValue,
} from '@spectrals/annotations';
import type { ControllerSnapshot, SpectralController } from '@spectrals/controller';
import type { AnnotationRegionUpdate } from '@spectrals/viewer';

/** A downloadable original document retained during import. */
export interface AnnotationOriginal {
  readonly id: string;
  readonly label: string;
  readonly annotationId?: string;
}

/** The editor and import state, kept separate from committed controller annotations. */
export interface AnnotationWorkspaceSnapshot {
  readonly draft?: AnnotationDraft;
  readonly editingId?: string;
  readonly preferredViewId?: string;
  readonly status: string;
  readonly originals: readonly AnnotationOriginal[];
  readonly canonicalWarning?: string;
}

/** Local authoring and interchange actions over the borrowed controller. */
export interface AnnotationWorkspace {
  getSnapshot(): AnnotationWorkspaceSnapshot;
  subscribe(listener: () => void): () => void;
  beginNew(fromSelection?: boolean, channelIndex?: number, viewId?: string): void;
  beginEdit(id?: string, viewId?: string): void;
  selectAnnotation(id: string, viewId?: string): void;
  updateAnnotationRegion(event: AnnotationRegionUpdate): void;
  setDraft(draft: AnnotationDraft): void;
  useSelection(channelIndex?: number, viewId?: string): void;
  save(): boolean;
  cancel(): void;
  remove(): void;
  reveal(annotation?: Annotation): void;
  getAnchorAnnotation(): Annotation | undefined;
  importFile(file: File): Promise<void>;
  exportCollection(): JsonObject | undefined;
  acceptCurrentCollection(): void;
  acknowledgeCollectionExport(): void;
  exportOriginal(id: string): JsonObject | undefined;
  hasUnsavedAnnotations(): boolean;
  dispose(): void;
}

/** Host confirmation used before replacing a changed annotation draft. */
export interface AnnotationWorkspaceOptions {
  readonly confirmDiscardDraft?: () => boolean;
}

/** Determine editor limits from the actual source, independent of plot zoom and display scales. */
export function annotationSourceBounds(
  snapshot: ControllerSnapshot,
  annotation?: Annotation,
): AnnotationDraftBounds {
  const { source, sourceDurationSeconds } = snapshot;
  const annotationFrequency =
    annotation?.region && 'frequencyHz' in annotation.region
      ? annotation.region.frequencyHz.max
      : undefined;
  return {
    durationSeconds: sourceDurationSeconds,
    maxFrequencyHz:
      source === undefined
        ? annotationFrequency
        : Math.max(source.sampleRate / 2, annotationFrequency ?? 0),
    channelCount: source
      ? 'channels' in source
        ? source.channels.length
        : source.channelCount
      : undefined,
  };
}

function selectedBounds(
  draft: AnnotationDraft,
  snapshot: ControllerSnapshot,
  channelIndex: number | undefined,
): AnnotationDraft {
  const selection = snapshot.selections.at(-1);
  if (!selection) return draft;

  const { timeSeconds, frequencyHz } = selection;
  return {
    ...draft,
    kind: frequencyHz ? 'time-frequency' : 'time-range',
    startSeconds: String(timeSeconds.min),
    endSeconds: String(timeSeconds.max),
    ...(frequencyHz
      ? {
          minFrequencyHz: String(frequencyHz.min),
          maxFrequencyHz: String(frequencyHz.max),
          channelIndex:
            channelIndex === undefined ? draft.channelIndex : String(channelIndex),
        }
      : {}),
  };
}

/** Replace the applicable physical inputs without discarding other form edits. */
function updateRegionBounds(
  draft: AnnotationDraft,
  region: AnnotationRegion,
): AnnotationDraft {
  const time = 'timeSeconds' in region ? region.timeSeconds : undefined;
  return {
    ...draft,
    kind: region.kind,
    ...(typeof time === 'number'
      ? { startSeconds: String(time) }
      : time
        ? { startSeconds: String(time.min), endSeconds: String(time.max) }
        : {}),
    ...('frequencyHz' in region
      ? {
          minFrequencyHz: String(region.frequencyHz.min),
          maxFrequencyHz: String(region.frequencyHz.max),
          channelIndex: region.channelIndex?.toString() ?? '',
        }
      : {}),
  };
}

function object(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isType(document: JsonObject, type: string): boolean {
  const value = document.type;
  return (Array.isArray(value) ? value : [value]).some(
    (item) => item === type || item === 'http://www.w3.org/ns/oa#' + type,
  );
}

/** Collect interpreted annotations and count page items and links the offline adapter cannot resolve. */
function annotationDocument(document: JsonObject) {
  let records: readonly ImportedWebAnnotation[] = [];
  let unresolved = 0;
  const links = new Set<JsonValue>();

  function readPage(page: ImportedWebAnnotationPage): void {
    records = page.annotations;
    const { items, next, prev } = page.document;
    unresolved += Array.isArray(items)
      ? items.length - records.length
      : items === undefined
        ? 0
        : 1;
    for (const link of [next, prev]) {
      if (link !== undefined && link !== page.document.id) links.add(link);
    }
  }

  if (isType(document, 'Annotation')) {
    records = [importWebAnnotation(document)];
  } else if (isType(document, 'AnnotationPage')) {
    readPage(importWebAnnotationPage(document));
  } else if (isType(document, 'AnnotationCollection')) {
    const { firstPage } = importWebAnnotationCollection(document);
    if (firstPage) readPage(firstPage);

    for (const page of [document.first, document.last]) {
      if (
        page !== undefined &&
        (firstPage === undefined ||
          (page !== document.first && page !== firstPage.document.id))
      ) {
        links.add(page);
      }
    }
  } else {
    unresolved++;
  }

  return { records, unresolved: unresolved + links.size };
}

/** Key order in an annotation's JSON body is irrelevant when detecting edits. */
function sameJson(left: JsonValue, right: JsonValue): boolean {
  if (left === right) return true;

  if (Array.isArray(left) && Array.isArray(right))
    return (
      left.length === right.length &&
      left.every((item, index) => sameJson(item, right[index]))
    );

  if (!object(left) || !object(right)) return false;

  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && sameJson(left[key], right[key]))
  );
}

function sameAnnotation(left: Annotation, right: Annotation): boolean {
  return sameJson(exportWebAnnotation(left), exportWebAnnotation(right));
}

/** Navigate to the region without changing the committed playback selection. */
function revealRegion(controller: SpectralController, region: AnnotationRegion): void {
  const state = controller.getSnapshot();
  const { timeRange, viewport, viewportModel, sourceDurationSeconds } = state;
  if ('channelIndex' in region && region.channelIndex !== undefined) {
    controller.setChannelIndex(region.channelIndex);
    if (controller.getSnapshot().source !== state.source) return;
  }

  if (region.kind === 'time-point') {
    if (!timeRange) return;

    const bounds =
      viewportModel?.bounds.timeSeconds ??
      (sourceDurationSeconds === undefined
        ? undefined
        : { min: 0, max: sourceDurationSeconds });
    if (!bounds) return;

    const width = Math.min(timeRange.max - timeRange.min, bounds.max - bounds.min);
    const min = Math.max(
      bounds.min,
      Math.min(bounds.max - width, region.timeSeconds - width / 2),
    );
    if (width > 0) controller.setTimeRange({ min, max: min + width });
  } else if (region.kind === 'frequency-range') {
    if (viewport && timeRange)
      controller.fitSelection({
        timeSeconds: timeRange,
        frequencyHz: region.frequencyHz,
      });
  } else {
    controller.fitSelection(region);
  }
}

/** Create and own one local annotation workspace per recording workspace. */
export function createAnnotationWorkspace(
  controller: SpectralController,
  options: AnnotationWorkspaceOptions = {},
): AnnotationWorkspace {
  const listeners = new Set<() => void>();
  const provenance = new Map<string, ImportedWebAnnotation>();
  const originalDocuments = new Map<string, JsonObject>();
  let originalSequence = 0;
  let current = controller.getSnapshot();
  let collectionBaseline = current.annotations.map(exportWebAnnotation);
  let originalBaselineIds = new Set<string>();
  let revision = 0;
  let disposed = false;
  let draftBaseline: AnnotationDraft | undefined;
  let regionEdit:
    | {
        annotationId: string;
        viewId: string;
        draft?: AnnotationDraft;
        preview?: Annotation;
        preferredViewId?: string;
      }
    | undefined;
  let snapshot: AnnotationWorkspaceSnapshot = Object.freeze({
    status: '',
    originals: [],
  });

  function publish(patch: Partial<AnnotationWorkspaceSnapshot>): void {
    if (disposed) return;

    snapshot = Object.freeze({ ...snapshot, ...patch });
    for (const listener of Array.from(listeners)) {
      if (!listeners.has(listener)) continue;

      try {
        listener();
      } catch (error) {
        try {
          if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
          else console.error(error);
        } catch {
          // Error reporting must not prevent other subscribers from running.
        }
      }
    }
  }

  function canonicalWarning(): string | undefined {
    const edited = controller.getSnapshot().annotations.some((annotation) => {
      const original = provenance.get(annotation.id)?.annotation;
      return original !== undefined && !sameAnnotation(original, annotation);
    });
    return edited
      ? 'Edited imports export as canonical JSON-LD. Extra imported metadata may be omitted. Original documents are available for download.'
      : undefined;
  }

  function sameDraft(left: AnnotationDraft, right: AnnotationDraft): boolean {
    return (
      left.kind === right.kind &&
      left.label === right.label &&
      left.startSeconds === right.startSeconds &&
      left.endSeconds === right.endSeconds &&
      left.minFrequencyHz === right.minFrequencyHz &&
      left.maxFrequencyHz === right.maxFrequencyHz &&
      left.channelIndex === right.channelIndex &&
      left.color === right.color
    );
  }

  function draftIsDirty(): boolean {
    return (
      snapshot.draft !== undefined &&
      draftBaseline !== undefined &&
      !sameDraft(snapshot.draft, draftBaseline)
    );
  }

  function collectionMatchesBaseline(): boolean {
    const annotations = controller.getSnapshot().annotations;
    return (
      annotations.length === collectionBaseline.length &&
      annotations.every((annotation, index) =>
        sameJson(exportWebAnnotation(annotation), collectionBaseline[index]!),
      )
    );
  }

  function canReplaceDraft(): boolean {
    if (!draftIsDirty()) return true;

    return options.confirmDiscardDraft?.() ?? false;
  }

  function recordCollectionBaseline(acknowledgeRepresentedOriginals: boolean): void {
    const annotations = controller.getSnapshot().annotations;
    collectionBaseline = annotations.map(exportWebAnnotation);
    originalBaselineIds = new Set(
      acknowledgeRepresentedOriginals
        ? snapshot.originals
            .filter(({ annotationId }) => {
              if (!annotationId) return false;

              const record = provenance.get(annotationId);
              const annotation = annotations.find((item) => item.id === annotationId);
              return (
                record?.annotation !== undefined &&
                annotation !== undefined &&
                sameAnnotation(record.annotation, annotation)
              );
            })
            .map(({ id }) => id)
        : [],
    );
  }

  const unsubscribe = controller.subscribe(() => {
    const next = controller.getSnapshot();
    const changedSource =
      next.source !== current.source || next.sourceId !== current.sourceId;
    const changedAnnotations = next.annotations !== current.annotations;
    current = next;
    if (changedSource) {
      revision++;
      regionEdit = undefined;
      provenance.clear();
      originalDocuments.clear();
      collectionBaseline = next.annotations.map(exportWebAnnotation);
      originalBaselineIds.clear();
      draftBaseline = undefined;
      publish({
        draft: undefined,
        editingId: undefined,
        preferredViewId: undefined,
        status: '',
        originals: [],
        canonicalWarning: undefined,
      });
    } else if (changedAnnotations) {
      const currentIds = new Set(next.annotations.map((annotation) => annotation.id));
      for (const id of provenance.keys()) {
        if (!currentIds.has(id)) provenance.delete(id);
      }

      if (snapshot.editingId && !currentIds.has(snapshot.editingId)) {
        closeDraft();
        return;
      }

      const warning = canonicalWarning();
      if (warning !== snapshot.canonicalWarning) publish({ canonicalWarning: warning });
    }
  });

  function editingAnnotation(): Annotation | undefined {
    return controller
      .getSnapshot()
      .annotations.find((item) => item.id === snapshot.editingId);
  }

  function report(error: unknown): void {
    publish({
      status: error instanceof Error ? error.message : 'Annotation operation failed',
    });
  }

  function getAnchorAnnotation(): Annotation | undefined {
    return snapshot.draft
      ? (current.annotationPreview ?? editingAnnotation())
      : undefined;
  }

  /** Reuse a new draft's identity without carrying transient body edits into its next revision. */
  function fromDraft(
    draft: AnnotationDraft,
    previous?: Annotation,
    identity?: Annotation,
  ): Annotation {
    const seed =
      previous ??
      (identity && {
        id: identity.id,
        source: identity.source,
        region: identity.region,
      });
    return annotationFromDraft(
      draft,
      current.sourceId!,
      seed,
      annotationSourceBounds(current, previous),
    );
  }

  /** Publish valid geometry to all linked plots, retaining the last valid preview on invalid inputs. */
  function applyDraft(
    draft: AnnotationDraft,
    editingId: string | undefined,
    preferredViewId: string | undefined,
    replace = false,
  ): void {
    if (disposed || !current.sourceId) return;

    const request = revision;
    const previous = current.annotations.find(
      (annotation) => annotation.id === editingId,
    );
    try {
      const annotation = fromDraft(
        draft,
        previous,
        replace ? undefined : current.annotationPreview,
      );
      controller.setAnnotationPreview(annotation);
    } catch {
      if (replace) controller.setAnnotationPreview(previous);
    }

    if (request === revision && !disposed) {
      if (replace) draftBaseline = Object.freeze({ ...draft });

      publish({
        draft: Object.freeze({ ...draft }),
        editingId,
        preferredViewId,
        status: '',
      });
    }
  }

  function closeDraft(status = '', preferredViewId?: string): void {
    if (disposed) return;

    const request = revision;
    regionEdit = undefined;
    draftBaseline = undefined;
    controller.setAnnotationPreview(undefined);
    if (request === revision && !disposed)
      publish({
        draft: undefined,
        editingId: undefined,
        preferredViewId,
        status,
        canonicalWarning: canonicalWarning(),
      });
  }

  function beginEdit(id = current.activeAnnotationId, viewId?: string): void {
    if (disposed) return;

    const annotation = current.annotations.find((item) => item.id === id);
    if (!annotation || annotation.source !== current.sourceId) return;

    const preferred =
      viewId ??
      (current.activeAnnotationId === annotation.id
        ? snapshot.preferredViewId
        : undefined);
    if (snapshot.editingId !== id && !canReplaceDraft()) return;

    const request = revision;
    controller.setActiveAnnotation(annotation.id);
    if (request !== revision || disposed) return;

    if (snapshot.editingId === id && snapshot.draft) {
      if (preferred !== snapshot.preferredViewId) publish({ preferredViewId: preferred });
      return;
    }

    regionEdit = undefined;
    applyDraft(createAnnotationDraft(annotation), annotation.id, preferred, true);
  }

  function selectAnnotation(id: string, viewId?: string): void {
    if (disposed) return;

    const annotation = current.annotations.find((item) => item.id === id);
    if (!annotation || annotation.source !== current.sourceId) return;

    const request = revision;
    const preferred =
      viewId ??
      (current.activeAnnotationId === id ? snapshot.preferredViewId : undefined);
    if (snapshot.editingId !== id && !canReplaceDraft()) return;

    controller.setActiveAnnotation(id);
    if (request !== revision || disposed) return;

    // Switching records closes a clean or confirmed draft before synchronizing the active row.
    if (snapshot.draft && snapshot.editingId !== id) closeDraft('', preferred);
    else if (snapshot.preferredViewId !== preferred)
      publish({ preferredViewId: preferred });
  }

  function updateAnnotationRegion(event: AnnotationRegionUpdate): void {
    if (disposed) return;

    const { annotationId, viewId, type, region } = event;
    if (type === 'start') {
      const matchesDraft =
        snapshot.draft &&
        (snapshot.editingId === annotationId ||
          current.annotationPreview?.id === annotationId);
      const previous = matchesDraft
        ? {
            draft: snapshot.draft,
            preview: current.annotationPreview,
            preferredViewId: snapshot.preferredViewId,
          }
        : {};
      if (!matchesDraft) beginEdit(annotationId, viewId);

      if (
        !snapshot.draft ||
        (snapshot.editingId !== annotationId &&
          current.annotationPreview?.id !== annotationId)
      )
        return;

      regionEdit = { annotationId, viewId, ...previous };
      if (snapshot.preferredViewId !== viewId) publish({ preferredViewId: viewId });
      return;
    }

    const gesture = regionEdit;
    if (
      !gesture ||
      gesture.annotationId !== annotationId ||
      gesture.viewId !== viewId ||
      !snapshot.draft
    )
      return;

    if (type === 'tap') {
      regionEdit = undefined;
      return;
    }

    if (type === 'cancel') {
      regionEdit = undefined;
      if (gesture.draft) {
        const request = revision;
        controller.setAnnotationPreview(gesture.preview);
        if (request === revision && !disposed)
          publish({
            draft: gesture.draft,
            preferredViewId: gesture.preferredViewId,
            status: '',
          });
      } else {
        closeDraft('', viewId);
      }

      return;
    }

    applyDraft(updateRegionBounds(snapshot.draft, region), snapshot.editingId, viewId);
    if (type === 'commit') regionEdit = undefined;
  }

  function remember(
    document: JsonObject,
    label: string,
    annotationId?: string,
  ): AnnotationOriginal {
    const id = 'original-' + ++originalSequence;
    originalDocuments.set(id, document);
    return { id, label, ...(annotationId === undefined ? {} : { annotationId }) };
  }

  async function importFile(file: File): Promise<void> {
    const request = revision;
    if (disposed || !current.sourceId) return;

    try {
      const text = await file.text();
      if (disposed || request !== revision) return;

      const document: unknown = JSON.parse(text);
      if (!object(document)) throw new TypeError('Expected a JSON-LD document object');

      const { records, unresolved } = annotationDocument(document);
      const state = controller.getSnapshot();
      const ids = new Set(state.annotations.map((annotation) => annotation.id));
      const originals = [...snapshot.originals];
      const added: Annotation[] = [];
      let duplicate = 0;
      let mismatched = 0;
      let unsupported = unresolved;
      if (unresolved > 0)
        originals.push(remember(document, file.name + ' (unresolved items or links)'));

      for (const record of records) {
        const annotation = record.annotation;
        let reason: string | undefined;
        if (!annotation) {
          unsupported++;
          reason = 'unsupported';
        } else if (annotation.source !== state.sourceId) {
          mismatched++;
          reason = 'different source';
        } else if (ids.has(annotation.id)) {
          duplicate++;
          reason = 'duplicate';
        } else {
          try {
            annotationDraftRegion(createAnnotationDraft(annotation), {
              durationSeconds: state.sourceDurationSeconds,
              channelCount: annotationSourceBounds(state).channelCount,
            });
            added.push(annotation);
            ids.add(annotation.id);
            provenance.set(annotation.id, record);
          } catch {
            unsupported++;
            reason = 'outside source bounds';
          }
        }

        const name =
          annotationTextualLabel(annotation?.body) || annotation?.id || file.name;
        const label = reason ? name + ' (' + reason + ')' : name;
        originals.push(
          remember(
            exportWebAnnotation(record),
            label,
            reason ? undefined : annotation?.id,
          ),
        );
      }

      if (added.length > 0) controller.setAnnotations([...state.annotations, ...added]);

      if (disposed || request !== revision) return;

      publish({
        originals,
        status: `Imported ${added.length}. Skipped ${duplicate} duplicate, ${mismatched} different source, ${unsupported} unsupported.`,
        canonicalWarning: canonicalWarning(),
      });
    } catch (error) {
      if (!disposed && request === revision) report(error);
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      if (disposed) return () => {};

      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    beginNew(fromSelection = false, channelIndex, viewId) {
      if (disposed || !current.sourceId) return;
      if (!canReplaceDraft()) return;

      const state = controller.getSnapshot();
      const bounds = annotationSourceBounds(state);
      const start = state.playback.timeSeconds;
      const draft: AnnotationDraft = {
        ...createAnnotationDraft(),
        kind: 'time-point',
        startSeconds: String(start),
        endSeconds: String(Math.min(bounds.durationSeconds ?? Infinity, start + 1)),
        minFrequencyHz: String(state.viewport?.frequencyHz.min ?? 0),
        maxFrequencyHz: String(
          state.viewport?.frequencyHz.max ?? bounds.maxFrequencyHz ?? '',
        ),
      };
      const request = revision;
      controller.setActiveAnnotation(undefined);
      if (request !== revision || disposed) return;

      regionEdit = undefined;
      applyDraft(
        fromSelection ? selectedBounds(draft, state, channelIndex) : draft,
        undefined,
        viewId,
        true,
      );
    },
    beginEdit,
    selectAnnotation,
    updateAnnotationRegion,
    setDraft(draft) {
      if (snapshot.draft) applyDraft(draft, snapshot.editingId, snapshot.preferredViewId);
    },
    useSelection(channelIndex, viewId) {
      if (!snapshot.draft) return;

      const next = selectedBounds(snapshot.draft, current, channelIndex);
      if (!sameDraft(next, snapshot.draft) && !canReplaceDraft()) return;

      applyDraft(next, snapshot.editingId, viewId ?? snapshot.preferredViewId);
    },
    save() {
      const { draft, editingId } = snapshot;
      if (disposed || !draft || !current.sourceId) return false;

      const request = revision;
      try {
        const previous = editingAnnotation();
        if (editingId && !previous) throw new Error('The annotation no longer exists');

        const annotation = fromDraft(draft, previous, current.annotationPreview);
        if (previous) controller.updateAnnotation(annotation);
        else controller.addAnnotation(annotation);

        if (!disposed && request === revision) {
          controller.setActiveAnnotation(annotation.id);
          if (request === revision)
            closeDraft('Annotation saved.', snapshot.preferredViewId);
        }

        return true;
      } catch (error) {
        if (request === revision) report(error);
        return false;
      }
    },
    cancel() {
      closeDraft('', snapshot.preferredViewId);
    },
    remove() {
      const id = snapshot.editingId ?? current.activeAnnotationId;
      if (disposed || !id) return;

      const request = revision;
      try {
        controller.removeAnnotation(id);
        if (request === revision) closeDraft('Annotation deleted.');
      } catch (error) {
        if (request === revision) report(error);
      }
    },
    reveal(annotation) {
      try {
        const active =
          annotation ??
          (snapshot.draft
            ? getAnchorAnnotation()
            : current.annotations.find((item) => item.id === current.activeAnnotationId));
        if (active && active.source === current.sourceId)
          revealRegion(controller, active.region);
      } catch (error) {
        report(error);
      }
    },
    getAnchorAnnotation,
    importFile,
    exportCollection() {
      if (disposed || !current.sourceId) return undefined;

      const items = current.annotations.map((annotation) => {
        const imported = provenance.get(annotation.id);
        return imported?.annotation && sameAnnotation(imported.annotation, annotation)
          ? imported
          : annotation;
      });
      const id = current.sourceId + ':annotations';
      return exportWebAnnotationCollection({ id, pageId: id + ':page', items });
    },
    acceptCurrentCollection() {
      if (!disposed) recordCollectionBaseline(false);
    },
    acknowledgeCollectionExport() {
      if (!disposed) recordCollectionBaseline(true);
    },
    exportOriginal(id) {
      const original = originalDocuments.get(id);
      return original === undefined ? undefined : structuredClone(original);
    },
    hasUnsavedAnnotations() {
      return (
        !collectionMatchesBaseline() ||
        snapshot.originals.some(({ id }) => !originalBaselineIds.has(id)) ||
        draftIsDirty()
      );
    },
    dispose() {
      if (disposed) return;

      disposed = true;
      revision++;
      unsubscribe();
      regionEdit = undefined;
      if (!controller.getSnapshot().disposed) controller.setAnnotationPreview(undefined);

      listeners.clear();
      provenance.clear();
      originalDocuments.clear();
    },
  };
}

/** Download a JSON-LD document without a server or remote context lookup. */
export function downloadAnnotationDocument(
  document: JsonObject,
  name = 'annotations.jsonld',
): void {
  const blob = new Blob([JSON.stringify(document, null, 2) + '\n'], {
    type: 'application/ld+json',
  });
  const url = URL.createObjectURL(blob);
  const anchor = globalThis.document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  globalThis.document.body.append(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
