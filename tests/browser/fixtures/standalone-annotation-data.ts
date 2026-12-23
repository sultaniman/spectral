/** Native values supplied and owned by the independent React and Solid annotation fixture hosts. */
import {
  createAnnotation,
  createAnnotationDraft,
  createTextualBody,
} from '../../../packages/annotations/src/index.js';
import type {
  AnnotationDraft,
  AnnotationDraftBounds,
} from '../../../packages/annotations/src/index.js';

export const source = 'urn:test:standalone-annotation-source';
export const bounds: AnnotationDraftBounds = {
  durationSeconds: 4,
  maxFrequencyHz: 500,
  channelCount: 2,
};
export const seed = createAnnotation({
  id: 'urn:test:standalone-annotation',
  source,
  region: { kind: 'time-point', timeSeconds: 1 },
  body: [
    createTextualBody('Seed marker', { language: 'en' }),
    'https://example.com/resource',
  ],
  motivation: 'tagging',
  color: '#EAB308',
});
export const imported = createAnnotation({
  id: 'urn:test:imported-annotation',
  source,
  region: { kind: 'time-range', timeSeconds: { min: 0.5, max: 1.5 } },
  body: createTextualBody('Imported range'),
});

export function newDraft(): AnnotationDraft {
  return {
    ...createAnnotationDraft(),
    startSeconds: '0.5',
    endSeconds: '1.5',
    minFrequencyHz: '20',
    maxFrequencyHz: '120',
  };
}

export function selectionDraft(draft: AnnotationDraft): AnnotationDraft {
  return {
    ...draft,
    kind: 'time-frequency',
    startSeconds: '1',
    endSeconds: '2',
    minFrequencyHz: '60',
    maxFrequencyHz: '240',
    channelIndex: '1',
  };
}
