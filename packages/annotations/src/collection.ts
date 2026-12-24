/** @file Web Annotation page and collection interchange. */

import { cloneJson, cloneJsonObject, type JsonObject, type JsonValue } from './json.js';
import { validateIri, type Annotation } from './model.js';
import {
  exportWebAnnotation,
  combineWebAnnotationContexts,
  importWebAnnotation,
  isWebAnnotationType,
  webAnnotationContext,
  type ImportedWebAnnotation,
} from './web-annotation.js';

/** Identifiers, items, and navigation links for a generated page. */
export interface AnnotationPageOptions {
  readonly id: string;
  readonly items: readonly (Annotation | ImportedWebAnnotation)[];
  readonly partOf?: string;
  readonly startIndex?: number;
  readonly next?: string;
  readonly prev?: string;
}

/** Identifiers and items for a generated collection. */
export interface AnnotationCollectionOptions {
  readonly id: string;
  readonly label?: string;
  readonly items: readonly (Annotation | ImportedWebAnnotation)[];
  readonly pageId?: string;
}

/** Preserved page with its interpreted annotation items and inherited context. */
export interface ImportedWebAnnotationPage {
  readonly kind: 'web-annotation-page';
  readonly document: JsonObject;
  readonly annotations: readonly ImportedWebAnnotation[];
  readonly inheritedContext?: JsonValue;
}

/** Preserved collection and its embedded first page, when present. */
export interface ImportedWebAnnotationCollection {
  readonly kind: 'web-annotation-collection';
  readonly document: JsonObject;
  readonly firstPage: ImportedWebAnnotationPage | undefined;
}

/** Recognize a JSON object while excluding arrays and null. */
function object(value: JsonValue | undefined): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Copy a page and interpret supported annotation items with inherited context. */
export function importWebAnnotationPage(
  input: unknown,
  inheritedContext?: JsonValue,
): ImportedWebAnnotationPage {
  const document = cloneJsonObject(input);
  if (!isWebAnnotationType(document, 'AnnotationPage'))
    throw new TypeError('Expected an AnnotationPage');

  const context = combineWebAnnotationContexts(inheritedContext, document['@context']);
  const items = Array.isArray(document.items) ? document.items : [];
  const annotations = items
    .filter(
      (item): item is JsonObject =>
        object(item) && isWebAnnotationType(item, 'Annotation'),
    )
    .map((item) => importWebAnnotation(item, context));

  return {
    kind: 'web-annotation-page',
    document,
    annotations,
    ...(inheritedContext !== undefined
      ? { inheritedContext: cloneJson(inheritedContext) }
      : {}),
  };
}

/** Copy a collection and import its embedded first page when present. */
export function importWebAnnotationCollection(
  input: unknown,
): ImportedWebAnnotationCollection {
  const document = cloneJsonObject(input);
  if (!isWebAnnotationType(document, 'AnnotationCollection'))
    throw new TypeError('Expected an AnnotationCollection');

  const first = document.first;
  const firstPage =
    object(first) && isWebAnnotationType(first, 'AnnotationPage')
      ? importWebAnnotationPage(first, document['@context'])
      : undefined;

  return { kind: 'web-annotation-collection', document, firstPage };
}

/** W3C page structure: https://www.w3.org/TR/annotation-model/#annotation-page */
function createPage(options: AnnotationPageOptions, embedded: boolean): JsonObject {
  validateIri(options.id);
  for (const iri of [options.partOf, options.next, options.prev])
    if (iri !== undefined) validateIri(iri);

  if (!Array.isArray(options.items) || options.items.length === 0) {
    throw new RangeError('An AnnotationPage requires items');
  }

  if (
    options.startIndex !== undefined &&
    (!Number.isSafeInteger(options.startIndex) || options.startIndex < 0)
  ) {
    throw new RangeError('Invalid startIndex');
  }

  return {
    ...(embedded ? {} : { '@context': webAnnotationContext() }),
    id: options.id,
    type: 'AnnotationPage',
    ...(options.partOf !== undefined ? { partOf: options.partOf } : {}),
    ...(options.startIndex !== undefined ? { startIndex: options.startIndex } : {}),
    ...(options.next !== undefined ? { next: options.next } : {}),
    ...(options.prev !== undefined ? { prev: options.prev } : {}),
    items: options.items.map(exportWebAnnotation),
  };
}

/** Serialize a new page or preserve an imported page and inherited context. */
export function exportWebAnnotationPage(
  input: AnnotationPageOptions | ImportedWebAnnotationPage,
): JsonObject {
  if ('kind' in input && input.kind === 'web-annotation-page') {
    const document = cloneJsonObject(input.document);
    if (input.inheritedContext === undefined) return document;

    const context = combineWebAnnotationContexts(
      input.inheritedContext,
      document['@context'],
    );
    return context === undefined ? document : { ...document, '@context': context };
  }

  return createPage(input as AnnotationPageOptions, false);
}

/** Serialize a collection or preserve an imported collection document. */
export function exportWebAnnotationCollection(
  input: AnnotationCollectionOptions | ImportedWebAnnotationCollection,
): JsonObject {
  if ('kind' in input && input.kind === 'web-annotation-collection')
    return cloneJsonObject(input.document);

  const options = input as AnnotationCollectionOptions;
  validateIri(options.id);
  if (!Array.isArray(options.items)) throw new TypeError('Expected items');
  if (options.pageId !== undefined) validateIri(options.pageId);
  if (options.label !== undefined && typeof options.label !== 'string')
    throw new TypeError('Expected a label');
  if (options.items.length > 0 && options.pageId === undefined) {
    throw new TypeError('Nonempty collections require a pageId');
  }

  const first =
    options.pageId !== undefined && options.items.length > 0
      ? createPage(
          { id: options.pageId, partOf: options.id, startIndex: 0, items: options.items },
          true,
        )
      : undefined;

  return {
    '@context': webAnnotationContext(),
    id: options.id,
    type: 'AnnotationCollection',
    ...(options.label !== undefined ? { label: options.label } : {}),
    total: options.items.length,
    ...(first !== undefined ? { first, last: options.pageId! } : {}),
  };
}
