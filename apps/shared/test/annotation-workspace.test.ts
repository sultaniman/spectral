/** Verify shared local annotation authoring, source ownership, and interchange. */
import {
  createAnnotation,
  exportWebAnnotation,
  importWebAnnotationCollection,
} from '@spectrals/annotations';
import type { AnnotationRegion, JsonObject } from '@spectrals/annotations';
import { createController } from '@spectrals/controller';
import type { PcmSignal } from '@spectrals/core';
import { describe, expect, it } from 'vitest';
import { createAnnotationWorkspace } from '../annotation-workspace.js';

const sourceId = 'urn:spectral:test';
const legacyNamespace =
  'https://github.com/sultaniman/spectral/blob/main/docs/specs/annotation-vocabulary.md#';
const signal: PcmSignal = {
  channels: [new Float32Array(400), new Float32Array(400)],
  frameCount: 400,
  sampleRate: 100,
  precision: 'float32',
  sampleUnit: null,
};

function setup(confirmDiscardDraft = () => true) {
  const controller = createController();
  controller.setSource(signal, sourceId);
  const workspace = createAnnotationWorkspace(controller, { confirmDiscardDraft });
  return { controller, workspace };
}

function file(document: JsonObject): File {
  return {
    name: 'annotations.jsonld',
    text: async () => JSON.stringify(document),
  } as File;
}

function marker(id: string, source = sourceId) {
  return createAnnotation({ id, source, region: { kind: 'time-point', timeSeconds: 2 } });
}

describe('annotation workspace', () => {
  it('creates from committed selection, edits without mutating committed state, and keeps playback selection separate', () => {
    const { workspace, controller } = setup();
    const selection = {
      timeSeconds: { min: 1, max: 2 },
      frequencyHz: { min: 10, max: 30 },
    };
    controller.setSelections([selection]);
    workspace.beginNew(true, 1);
    const previewId = controller.getSnapshot().annotationPreview?.id;
    expect(previewId).toBeDefined();
    const initial = workspace.getSnapshot().draft!;
    expect(initial.kind).toBe('time-frequency');
    expect(initial.channelIndex).toBe('1');
    workspace.setDraft({ ...initial, label: 'Call', color: '#22D3EE' });
    expect(controller.getSnapshot().annotations).toEqual([]);
    expect(controller.getSnapshot().annotationPreview).toMatchObject({
      id: previewId,
      region: { ...selection, kind: 'time-frequency', channelIndex: 1 },
      color: '#22D3EE',
      body: { value: 'Call' },
    });
    expect(workspace.save()).toBe(true);
    const annotation = controller.getSnapshot().annotations[0];
    expect(annotation).toMatchObject({
      source: sourceId,
      id: previewId,
      region: { ...selection, kind: 'time-frequency', channelIndex: 1 },
      color: '#22D3EE',
      body: { type: 'TextualBody', value: 'Call' },
    });
    expect(controller.getSnapshot().activeAnnotationId).toBe(annotation.id);
    expect(workspace.getSnapshot().draft).toBeUndefined();
    expect(controller.getSnapshot().annotationPreview).toBeUndefined();

    workspace.beginEdit();
    workspace.setDraft({ ...workspace.getSnapshot().draft!, label: 'Discard' });
    workspace.cancel();
    expect(controller.getSnapshot().annotations[0]).toBe(annotation);
    expect(controller.getSnapshot().annotationPreview).toBeUndefined();
    workspace.beginEdit();
    workspace.setDraft({ ...workspace.getSnapshot().draft!, startSeconds: '9' });
    expect(workspace.save()).toBe(false);
    expect(workspace.getSnapshot().draft).toBeDefined();
    expect(controller.getSnapshot().annotations[0]).toBe(annotation);
    expect(controller.getSnapshot().annotationPreview).toEqual(annotation);
    workspace.setDraft({
      ...workspace.getSnapshot().draft!,
      startSeconds: '1.5',
      label: 'Edited',
    });
    expect(workspace.save()).toBe(true);
    expect(controller.getSnapshot().annotations[0]).toMatchObject({
      id: annotation.id,
      body: { value: 'Edited' },
    });

    workspace.remove();
    expect(controller.getSnapshot().annotations).toEqual([]);
    expect(controller.getSnapshot().selections).toEqual([selection]);
    expect(controller.getSnapshot().activeAnnotationId).toBeUndefined();
  });

  it('updates preview geometry for each valid change and retains the last valid region while an input is invalid', () => {
    const { workspace, controller } = setup();
    controller.setSelections([
      { timeSeconds: { min: 1, max: 2 }, frequencyHz: { min: 10, max: 30 } },
    ]);
    workspace.beginNew(true, 0, 'spectrogram');
    const initial = controller.getSnapshot().annotationPreview!;
    workspace.setDraft({
      ...workspace.getSnapshot().draft!,
      endSeconds: '3',
      minFrequencyHz: '12',
      maxFrequencyHz: '45',
    });
    const changed = controller.getSnapshot().annotationPreview!;
    expect(changed).toMatchObject({
      id: initial.id,
      region: { timeSeconds: { min: 1, max: 3 }, frequencyHz: { min: 12, max: 45 } },
    });
    workspace.setDraft({ ...workspace.getSnapshot().draft!, maxFrequencyHz: '' });
    expect(controller.getSnapshot().annotationPreview).toBe(changed);
    expect(workspace.getAnchorAnnotation()).toBe(changed);
    expect(controller.getSnapshot().annotations).toEqual([]);

    workspace.useSelection(1, 'other');
    expect(workspace.getSnapshot().preferredViewId).toBe('other');
    expect(controller.getSnapshot().annotationPreview).toMatchObject({
      id: initial.id,
      region: {
        kind: 'time-frequency',
        timeSeconds: { min: 1, max: 2 },
        frequencyHz: { min: 10, max: 30 },
        channelIndex: 1,
      },
    });
    expect(workspace.save()).toBe(true);
    expect(controller.getSnapshot().annotations[0].id).toBe(initial.id);
    expect(controller.getSnapshot().annotationPreview).toBeUndefined();
  });

  it('selects a plot annotation without editing and keeps direct resize changes in the draft until Save', () => {
    const { workspace, controller } = setup();
    const annotation = createAnnotation({
      id: 'urn:test:region',
      source: sourceId,
      region: {
        kind: 'time-frequency',
        timeSeconds: { min: 1, max: 2 },
        frequencyHz: { min: 10, max: 30 },
        channelIndex: 1,
      },
      body: { type: 'TextualBody', value: 'Bird' },
      color: '#22D3EE',
    });
    controller.addAnnotation(annotation);
    controller.setSelections([{ timeSeconds: { min: 0, max: 0.5 } }]);
    const selection = controller.getSnapshot().selections;
    const event = { annotationId: annotation.id, viewId: 'spectrum-right' };
    const expanded: AnnotationRegion = {
      kind: 'time-frequency',
      timeSeconds: { min: 1, max: 3 },
      frequencyHz: { min: 8, max: 35 },
      channelIndex: 1,
    };
    workspace.selectAnnotation(annotation.id, event.viewId);
    expect(controller.getSnapshot().activeAnnotationId).toBe(annotation.id);
    expect(workspace.getSnapshot().draft).toBeUndefined();

    workspace.updateAnnotationRegion({
      ...event,
      type: 'start',
      region: annotation.region,
    });
    workspace.updateAnnotationRegion({ ...event, type: 'preview', region: expanded });
    expect(controller.getSnapshot().annotationPreview).toMatchObject({
      id: annotation.id,
      region: expanded,
    });
    expect(workspace.getSnapshot().draft).toMatchObject({
      endSeconds: '3',
      minFrequencyHz: '8',
      maxFrequencyHz: '35',
      channelIndex: '1',
      label: 'Bird',
      color: '#22D3EE',
    });
    expect(controller.getSnapshot().annotations).toEqual([annotation]);
    workspace.updateAnnotationRegion({
      ...event,
      type: 'cancel',
      region: annotation.region,
    });
    expect(workspace.getSnapshot().draft).toBeUndefined();
    expect(controller.getSnapshot().annotationPreview).toBeUndefined();

    workspace.beginEdit();
    workspace.setDraft({ ...workspace.getSnapshot().draft!, label: 'Edited' });
    const before = workspace.getSnapshot().draft;
    const preview = controller.getSnapshot().annotationPreview;
    workspace.updateAnnotationRegion({
      ...event,
      type: 'start',
      region: annotation.region,
    });
    workspace.updateAnnotationRegion({ ...event, type: 'preview', region: expanded });
    workspace.updateAnnotationRegion({
      ...event,
      type: 'cancel',
      region: annotation.region,
    });
    expect(workspace.getSnapshot().draft).toBe(before);
    expect(controller.getSnapshot().annotationPreview).toEqual(preview);

    workspace.updateAnnotationRegion({
      ...event,
      type: 'start',
      region: annotation.region,
    });
    workspace.updateAnnotationRegion({ ...event, type: 'commit', region: expanded });
    expect(workspace.getSnapshot().preferredViewId).toBe(event.viewId);
    expect(controller.getSnapshot().annotations).toEqual([annotation]);
    expect(workspace.save()).toBe(true);
    expect(controller.getSnapshot().annotations[0]).toMatchObject({
      id: annotation.id,
      region: expanded,
      body: { value: 'Edited' },
    });
    expect(controller.getSnapshot().selections).toBe(selection);
  });

  it('keeps the editor and its exact draft after a stationary resize handle tap', () => {
    const { workspace, controller } = setup();
    const annotation = createAnnotation({
      id: 'urn:test:interval',
      source: sourceId,
      region: { kind: 'time-range', timeSeconds: { min: 1, max: 2 } },
    });
    controller.addAnnotation(annotation);
    workspace.selectAnnotation(annotation.id, 'waveform');
    const event = {
      annotationId: annotation.id,
      viewId: 'waveform',
      region: annotation.region,
    };

    workspace.updateAnnotationRegion({ ...event, type: 'start' });
    const draft = workspace.getSnapshot().draft;
    const preview = controller.getSnapshot().annotationPreview;
    expect(draft).toMatchObject({ startSeconds: '1', endSeconds: '2' });
    workspace.updateAnnotationRegion({ ...event, type: 'tap' });
    expect(workspace.getSnapshot().draft).toBe(draft);
    expect(controller.getSnapshot().annotationPreview).toBe(preview);

    workspace.setDraft({ ...draft!, endSeconds: '' });
    const intermediateDraft = workspace.getSnapshot().draft;
    workspace.updateAnnotationRegion({ ...event, type: 'start' });
    workspace.updateAnnotationRegion({ ...event, type: 'tap' });
    expect(workspace.getSnapshot().draft).toBe(intermediateDraft);
    expect(controller.getSnapshot().annotationPreview).toBe(preview);
  });

  it('discards the previous draft on record selection and ignores resize events from a replaced source', () => {
    const { workspace, controller } = setup();
    const first = marker('urn:test:first');
    const second = marker('urn:test:second');
    controller.setAnnotations([first, second]);
    workspace.acceptCurrentCollection();
    workspace.beginEdit(first.id);
    workspace.setDraft({ ...workspace.getSnapshot().draft!, label: 'Unsaved' });
    workspace.selectAnnotation(second.id, 'waveform');
    expect(workspace.getSnapshot().draft).toBeUndefined();
    expect(controller.getSnapshot().annotationPreview).toBeUndefined();
    expect(controller.getSnapshot().activeAnnotationId).toBe(second.id);

    workspace.beginNew();
    const preview = controller.getSnapshot().annotationPreview!;
    const event = { annotationId: preview.id, viewId: 'waveform' };
    workspace.updateAnnotationRegion({ ...event, type: 'start', region: preview.region });
    workspace.updateAnnotationRegion({
      ...event,
      type: 'preview',
      region: { kind: 'time-point', timeSeconds: 1 },
    });
    expect(workspace.getSnapshot().draft?.startSeconds).toBe('1');
    expect(controller.getSnapshot().annotationPreview?.id).toBe(preview.id);
    controller.setSource({ ...signal }, sourceId);
    workspace.updateAnnotationRegion({
      ...event,
      type: 'commit',
      region: { kind: 'time-point', timeSeconds: 3 },
    });
    expect(workspace.getSnapshot().draft).toBeUndefined();
    expect(controller.getSnapshot().annotationPreview).toBeUndefined();
    expect(controller.getSnapshot().annotations).toEqual([]);
  });

  it('tracks collection changes against an accepted value baseline, including removals and reversions', () => {
    const { workspace, controller } = setup();
    const first = marker('urn:test:first');
    const second = marker('urn:test:second');
    controller.setAnnotations([first, second]);
    workspace.acceptCurrentCollection();
    expect(workspace.hasUnsavedAnnotations()).toBe(false);

    controller.removeAnnotation(second.id);
    expect(workspace.hasUnsavedAnnotations()).toBe(true);
    controller.addAnnotation(second);
    expect(workspace.hasUnsavedAnnotations()).toBe(false);

    const edited = { ...second, body: { value: 'Edited' } };
    controller.updateAnnotation(edited);
    expect(workspace.hasUnsavedAnnotations()).toBe(true);
    controller.updateAnnotation(second);
    expect(workspace.hasUnsavedAnnotations()).toBe(false);

    const added = marker('urn:test:added');
    controller.addAnnotation(added);
    expect(workspace.hasUnsavedAnnotations()).toBe(true);
    controller.removeAnnotation(added.id);
    expect(workspace.hasUnsavedAnnotations()).toBe(false);
  });

  it('acknowledges only committed collection export while keeping a changed draft dirty', () => {
    const { workspace, controller } = setup();
    controller.addAnnotation(marker('urn:test:exported'));
    workspace.beginNew();
    workspace.setDraft({ ...workspace.getSnapshot().draft!, label: 'Unsaved draft' });

    workspace.acknowledgeCollectionExport();
    expect(workspace.hasUnsavedAnnotations()).toBe(true);
    workspace.cancel();
    expect(workspace.hasUnsavedAnnotations()).toBe(false);
  });

  it('keeps raw invalid draft edits dirty and blocks replacement before controller focus or preview changes', () => {
    let confirmations = 0;
    const { workspace, controller } = setup(() => {
      confirmations++;
      return false;
    });
    const first = marker('urn:test:first');
    const second = marker('urn:test:second');
    controller.setAnnotations([first, second]);
    workspace.acceptCurrentCollection();
    workspace.beginEdit(first.id);
    const originalDraft = workspace.getSnapshot().draft!;
    const originalPreview = controller.getSnapshot().annotationPreview;
    workspace.setDraft({ ...originalDraft, startSeconds: '' });
    expect(workspace.hasUnsavedAnnotations()).toBe(true);
    expect(controller.getSnapshot().annotationPreview).toBe(originalPreview);

    workspace.selectAnnotation(second.id, 'waveform');
    workspace.beginEdit(second.id, 'waveform');
    workspace.beginNew();
    workspace.updateAnnotationRegion({
      annotationId: second.id,
      viewId: 'waveform',
      type: 'start',
      region: second.region,
    });
    expect(confirmations).toBe(4);
    expect(controller.getSnapshot().activeAnnotationId).toBe(first.id);
    expect(controller.getSnapshot().annotationPreview).toBe(originalPreview);
    expect(workspace.getSnapshot().draft).toMatchObject({ startSeconds: '' });

    workspace.setDraft(originalDraft);
    expect(workspace.hasUnsavedAnnotations()).toBe(false);
    workspace.selectAnnotation(second.id, 'waveform');
    expect(confirmations).toBe(4);
    expect(workspace.getSnapshot().draft).toBeUndefined();
    expect(controller.getSnapshot().activeAnnotationId).toBe(second.id);
  });

  it('imports off-display frequency bands and preserves them when editing their other fields', async () => {
    const controller = createController();
    const source: PcmSignal = {
      ...signal,
      channels: [new Float32Array(44_100)],
      frameCount: 44_100,
      sampleRate: 44_100,
    };
    controller.setSource(source, sourceId);
    const workspace = createAnnotationWorkspace(controller);
    const offDisplay = createAnnotation({
      id: 'urn:test:off-display',
      source: sourceId,
      region: {
        kind: 'frequency-range',
        frequencyHz: { min: 22_400, max: 23_000 },
      },
    });

    await workspace.importFile(file(exportWebAnnotation(offDisplay)));
    expect(controller.getSnapshot().annotations).toEqual([offDisplay]);
    expect(workspace.getSnapshot().status).toContain('Imported 1.');

    workspace.beginEdit(offDisplay.id);
    workspace.setDraft({ ...workspace.getSnapshot().draft!, label: 'Preserved band' });
    expect(workspace.save()).toBe(true);
    expect(controller.getSnapshot().annotations[0]).toMatchObject({
      id: offDisplay.id,
      region: offDisplay.region,
      body: { value: 'Preserved band' },
    });
  });

  it('reveals an off-screen marker using the timeline without changing playback or selections', () => {
    const { workspace, controller } = setup();
    controller.addAnnotation(marker('urn:test:marker'));
    controller.setTimeRange({ min: 0, max: 1 });
    const before = controller.getSnapshot();
    workspace.reveal(controller.getSnapshot().annotations[0]);
    const after = controller.getSnapshot();
    expect(after.timeRange).toEqual({ min: 1.5, max: 2.5 });
    expect(after.selections).toBe(before.selections);
    expect(after.playback).toBe(before.playback);
  });

  it('reports skipped imports and preserves original metadata before and after canonical editing', async () => {
    const { workspace, controller } = setup();
    const native = marker('urn:test:marker');
    const original = {
      ...exportWebAnnotation(native),
      '@context': ['http://www.w3.org/ns/anno.jsonld', { spectral: legacyNamespace }],
      creator: 'https://example.com/creator',
      stylesheet: 'https://example.com/style.css',
    };
    const document: JsonObject = {
      '@context': 'http://www.w3.org/ns/anno.jsonld',
      type: 'AnnotationPage',
      id: 'urn:test:page',
      next: 'urn:test:next',
      items: [
        original,
        original,
        exportWebAnnotation(marker('urn:test:foreign', 'urn:test:foreign-source')),
        { type: 'Annotation', id: 'urn:test:opaque', target: 'https://example.com' },
        'urn:test:linked-item',
      ],
    };
    await workspace.importFile(file(document));
    expect(controller.getSnapshot().annotations).toEqual([native]);
    expect(workspace.getSnapshot().status).toBe(
      'Imported 1. Skipped 1 duplicate, 1 different source, 3 unsupported.',
    );
    expect(workspace.getSnapshot().originals).toHaveLength(5);
    const accepted = workspace
      .getSnapshot()
      .originals.find((item) => item.annotationId === native.id)!;
    const preserved = workspace.exportOriginal(accepted.id)!;
    expect(preserved.creator).toBe(original.creator);
    expect(preserved.stylesheet).toBe(original.stylesheet);
    const exported = importWebAnnotationCollection(workspace.exportCollection());
    expect(exported.firstPage?.annotations[0].annotation).toEqual(native);
    expect(exported.firstPage?.annotations[0].document.creator).toEqual(original.creator);
    expect(workspace.getSnapshot().canonicalWarning).toBeUndefined();

    workspace.beginEdit(native.id);
    workspace.setDraft({
      ...workspace.getSnapshot().draft!,
      label: 'Edited',
      color: '#ABCDEF',
    });
    expect(workspace.save()).toBe(true);
    expect(workspace.getSnapshot().canonicalWarning).toMatch(/canonical JSON-LD/);
    const edited = importWebAnnotationCollection(workspace.exportCollection()).firstPage
      ?.annotations[0];
    expect(edited?.annotation).toMatchObject({
      id: native.id,
      color: '#ABCDEF',
      body: { value: 'Edited' },
    });
    expect(edited?.document.creator).toBeUndefined();
    expect(workspace.exportOriginal(accepted.id)).toEqual(preserved);
  });

  it('keeps linked collections opaque and prevents pending imports from crossing source replacement', async () => {
    const { workspace, controller } = setup();
    await workspace.importFile(
      file({
        '@context': 'http://www.w3.org/ns/anno.jsonld',
        type: 'AnnotationCollection',
        id: 'urn:test:collection',
        first: 'urn:test:linked',
        last: 'urn:test:linked',
        total: 1,
      }),
    );
    expect(workspace.getSnapshot().status).toContain('1 unsupported');
    expect(workspace.getSnapshot().originals).toHaveLength(1);
    workspace.beginNew();
    let complete!: (text: string) => void;
    const pending = new Promise<string>((resolve) => {
      complete = resolve;
    });
    const importTask = workspace.importFile({
      name: 'late.json',
      text: () => pending,
    } as File);
    controller.setSource({ ...signal }, sourceId);
    complete(JSON.stringify(exportWebAnnotation(marker('urn:test:late'))));
    await importTask;

    expect(controller.getSnapshot().annotations).toEqual([]);
    expect(workspace.getSnapshot()).toEqual({
      draft: undefined,
      editingId: undefined,
      preferredViewId: undefined,
      status: '',
      originals: [],
      canonicalWarning: undefined,
    });
    expect(workspace.hasUnsavedAnnotations()).toBe(false);
  });
});
