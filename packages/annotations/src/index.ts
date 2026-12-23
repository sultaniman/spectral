/** @file Public native annotation and Web Annotation interchange APIs. */

export {
  createAnnotation,
  createTextualBody,
  annotationRegionFromSelection,
  isAnnotationColor,
} from './model.js';
export type {
  Annotation,
  AnnotationOptions,
  AnnotationRange,
  AnnotationRegion,
} from './model.js';
export type { JsonObject, JsonValue } from './json.js';
export {
  annotationTextualLabel,
  createAnnotationDraft,
  annotationDraftRegion,
  annotationFromDraft,
} from './draft.js';
export type { AnnotationDraft, AnnotationDraftBounds } from './draft.js';
export {
  W3C_ANNOTATION_CONTEXT,
  MEDIA_FRAGMENTS_IRI,
  SPECTRAL_ANNOTATION_NAMESPACE,
  SPECTRAL_ANNOTATION_CONTEXT,
  webAnnotationContext,
  importWebAnnotation,
  exportWebAnnotation,
} from './web-annotation.js';
export type { ImportedWebAnnotation } from './web-annotation.js';
export {
  importWebAnnotationPage,
  exportWebAnnotationPage,
  importWebAnnotationCollection,
  exportWebAnnotationCollection,
} from './collection.js';
export type {
  AnnotationPageOptions,
  AnnotationCollectionOptions,
  ImportedWebAnnotationPage,
  ImportedWebAnnotationCollection,
} from './collection.js';
