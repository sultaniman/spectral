/** @file Public native annotation and Web Annotation interchange APIs. */

export {
  createAnnotation,
  createTextualBody,
  annotationRegionFromSelection,
} from './model.js';
export type {
  Annotation,
  AnnotationOptions,
  AnnotationRange,
  AnnotationRegion,
} from './model.js';
export type { JsonObject, JsonValue } from './json.js';
export {
  W3C_ANNOTATION_CONTEXT,
  MEDIA_FRAGMENTS_IRI,
  SPECTRAL_ANNOTATION_NAMESPACE,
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
