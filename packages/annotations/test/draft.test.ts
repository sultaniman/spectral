/** Verifies controlled draft conversion and label preservation. */

import { describe, expect, it } from 'vitest';
import {
  annotationDraftRegion,
  annotationFromDraft,
  annotationTextualLabel,
  createAnnotationDraft,
} from '../src/draft.js';
import { createAnnotation, type AnnotationRegion } from '../src/model.js';

const source = 'https://example.org/audio';
const bounds = { durationSeconds: 3, maxFrequencyHz: 2000, channelCount: 2 };
const regions: AnnotationRegion[] = [
  { kind: 'time-point', timeSeconds: 3 },
  { kind: 'time-range', timeSeconds: { min: 0, max: 3 } },
  { kind: 'frequency-range', frequencyHz: { min: 0, max: 2000 }, channelIndex: 0 },
  {
    kind: 'time-frequency',
    timeSeconds: { min: 0, max: 3 },
    frequencyHz: { min: 0, max: 2000 },
  },
];

describe('annotation drafts', () => {
  it.each(regions)('round trips $kind with color and label', (region) => {
    const annotation = createAnnotation({
      source,
      region,
      color: '#00aa88',
      body: { type: 'TextualBody', value: 'Bird', language: 'en' },
      motivation: ['tagging'],
    });
    const draft = createAnnotationDraft(annotation);
    expect(draft.label).toBe('Bird');
    expect(draft.color).toBe('#00AA88');
    expect(annotationDraftRegion(draft, bounds)).toEqual(region);
    expect(annotationFromDraft(draft, source, annotation, bounds)).toEqual(annotation);
  });

  it('validates the active fields and source bounds without considering inactive fields', () => {
    const draft = {
      ...createAnnotationDraft(),
      kind: 'time-frequency' as const,
      startSeconds: '1',
      endSeconds: '3',
      minFrequencyHz: '100',
      maxFrequencyHz: '2000',
      channelIndex: '1',
    };

    for (const invalid of [
      { startSeconds: '' },
      { endSeconds: 'Infinity' },
      { endSeconds: '1' },
      { endSeconds: '4' },
      { minFrequencyHz: '-1' },
      { maxFrequencyHz: '2001' },
      { channelIndex: '2' },
      { channelIndex: '0.5' },
    ]) {
      expect(() => annotationDraftRegion({ ...draft, ...invalid }, bounds)).toThrow();
    }

    expect(
      annotationDraftRegion({ ...draft, kind: 'time-point', endSeconds: '' }, bounds),
    ).toEqual({ kind: 'time-point', timeSeconds: 1 });
    expect(
      annotationDraftRegion({ ...draft, channelIndex: '' }, bounds),
    ).not.toHaveProperty('channelIndex');
  });

  it('edits the first recognized textual resource and retains other bodies and motivation', () => {
    const bodies = [
      'urn:other:body',
      { type: 'TextualBody', value: 'Scoped', '@context': {} },
      {
        type: ['http://www.w3.org/ns/oa#TextualBody'],
        value: 'Old',
        language: 'en',
        purpose: 'tagging',
      },
      { type: 'TextualBody', value: 'Other' },
    ] as const;
    const previous = createAnnotation({
      source,
      region: regions[0],
      body: bodies,
      motivation: 'commenting',
      color: '#AA0000',
    });
    const draft = createAnnotationDraft(previous);
    expect(draft.label).toBe('Old');
    const edited = annotationFromDraft(
      { ...draft, label: 'New', color: undefined },
      source,
      previous,
    );

    expect(edited.id).toBe(previous.id);
    expect(edited.motivation).toBe('commenting');
    expect(edited).not.toHaveProperty('color');
    expect(edited.body).toEqual([
      bodies[0],
      bodies[1],
      { ...bodies[2], value: 'New' },
      bodies[3],
    ]);
    expect(annotationTextualLabel(previous.body)).toBe('Old');
    expect(annotationTextualLabel(edited.body)).toBe('New');
  });

  it('adds a label to an existing non-textual body and creates a new native annotation', () => {
    const previous = createAnnotation({
      source,
      region: regions[1],
      body: 'urn:body:1',
    });
    const draft = { ...createAnnotationDraft(previous), label: 'New' };
    expect(annotationFromDraft(draft, source, previous).body).toEqual([
      'urn:body:1',
      { type: 'TextualBody', value: 'New' },
    ]);
    const created = annotationFromDraft(draft, source);
    expect(created.id).not.toBe(previous.id);
    expect(created.body).toEqual({ type: 'TextualBody', value: 'New' });
  });
});
