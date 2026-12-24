/** @file Web Annotation conversion and supported selector interpretation. */

import { cloneJson, cloneJsonObject, type JsonObject, type JsonValue } from './json.js';
import {
  createAnnotation,
  isAnnotationColor,
  validateAnnotation,
  type Annotation,
  type AnnotationRegion,
} from './model.js';

/** Standard JSON-LD context for Web Annotations. */
export const W3C_ANNOTATION_CONTEXT = 'http://www.w3.org/ns/anno.jsonld';
/** Media Fragments specification IRI used by temporal selectors. */
export const MEDIA_FRAGMENTS_IRI = 'http://www.w3.org/TR/media-frags/';
/** Companion JSON-LD context identifier for the Spectral annotation vocabulary. */
export const SPECTRAL_ANNOTATION_CONTEXT =
  'https://sultaniman.github.io/spectral/ns/annotation-context.jsonld';
/** Canonical vocabulary namespace for Spectral-specific selectors and annotation color. */
export const SPECTRAL_ANNOTATION_NAMESPACE =
  'https://sultaniman.github.io/spectral/ns/annotation.jsonld#';
const LEGACY_SPECTRAL_ANNOTATION_NAMESPACE =
  'https://github.com/sultaniman/spectral/blob/main/docs/specs/annotation-vocabulary.md#';
// The compact profile gives recognized legacy and canonical terms the same native semantics.
const SPECTRAL_NAMESPACES = [
  SPECTRAL_ANNOTATION_NAMESPACE,
  LEGACY_SPECTRAL_ANNOTATION_NAMESPACE,
];
const OA = 'http://www.w3.org/ns/oa#';

/** Preserved Web Annotation document and optional supported native interpretation. */
export interface ImportedWebAnnotation {
  readonly kind: 'web-annotation';
  readonly document: JsonObject;
  readonly annotation: Annotation | undefined;
  readonly inheritedContext?: JsonValue;
}

/** Return the standard annotation context and Spectral vocabulary binding. */
export function webAnnotationContext(): JsonValue {
  return [W3C_ANNOTATION_CONTEXT, { spectral: SPECTRAL_ANNOTATION_NAMESPACE }];
}

/** Recognize object-valued JSON-LD nodes before reading their properties. */
function object(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Match a compact or expanded Web Annotation type. */
export function isWebAnnotationType(document: JsonObject, type: string): boolean {
  const value = document.type;
  return (Array.isArray(value) ? value : [value]).some(
    (item) => item === type || item === OA + type,
  );
}

/** Interpret only locally understood contexts without dereferencing remote contexts. */
function safeContext(context: JsonValue | undefined): boolean {
  if (context === undefined) return true;
  if (Array.isArray(context)) return context.every(safeContext);
  if (typeof context === 'string')
    return context === W3C_ANNOTATION_CONTEXT || context === SPECTRAL_ANNOTATION_CONTEXT;
  if (!object(context)) return false;

  const reserved = new Set([
    'id',
    'type',
    'target',
    'source',
    'selector',
    'refinedBy',
    'value',
    'conformsTo',
    'body',
    'bodyValue',
    'state',
    'motivation',
    'spectral',
    'Annotation',
    'SpecificResource',
    'FragmentSelector',
    'TimePointSelector',
    'FrequencyRangeSelector',
    'timeSeconds',
    'minFrequencyHz',
    'maxFrequencyHz',
    'channelIndex',
    '@vocab',
    '@base',
  ]);
  return Object.entries(context).every(([key, value]) => {
    if (key === 'spectral')
      return typeof value === 'string' && SPECTRAL_NAMESPACES.includes(value);
    if (
      reserved.has(key) ||
      key.startsWith('spectral:') ||
      key.startsWith('@') ||
      SPECTRAL_NAMESPACES.some((namespace) => key.startsWith(namespace))
    )
      return false;

    // Permit independent extension vocabulary terms without allowing aliases for our selectors or targets.
    return (
      typeof value === 'string' &&
      /^(?:https?:\/\/|urn:)/.test(value) &&
      !value.startsWith(OA) &&
      !SPECTRAL_NAMESPACES.some((namespace) => value.startsWith(namespace)) &&
      !value.startsWith('http://www.w3.org/1999/02/22-rdf-syntax-ns#')
    );
  });
}

/** Search nested context arrays without resolving remote documents. */
function hasContext(
  context: JsonValue | undefined,
  predicate: (item: JsonValue) => boolean,
): boolean {
  if (context === undefined) return false;

  return Array.isArray(context)
    ? context.some((item) => hasContext(item, predicate))
    : predicate(context);
}

/** Detect use of the compact Spectral vocabulary in a JSON value. */
function usesCompactSpectral(value: JsonValue | undefined): boolean {
  if (typeof value === 'string') return value.startsWith('spectral:');
  if (Array.isArray(value)) return value.some(usesCompactSpectral);

  return (
    object(value) &&
    Object.entries(value).some(
      ([key, item]) => key.startsWith('spectral:') || usesCompactSpectral(item),
    )
  );
}

/** Collect explicitly supplied spellings of a supported Spectral property. */
function extensionValues(obj: JsonObject, key: string, compact = true): JsonValue[] {
  const keys = [
    ...(compact ? [`spectral:${key}`] : []),
    ...SPECTRAL_NAMESPACES.map((namespace) => namespace + key),
  ];
  return keys.filter((name) => Object.hasOwn(obj, name)).map((name) => obj[name]);
}

/** Read a compact or expanded Spectral property. */
function extension(obj: JsonObject, key: string, compact = true): JsonValue | undefined {
  return extensionValues(obj, key, compact)[0];
}

/** Detect inconsistent compact and expanded property values. */
function conflictingExtension(obj: JsonObject, key: string, compact = true): boolean {
  const values = extensionValues(obj, key, compact);
  return values.some((value) => value !== values[0]);
}

/** Match a Spectral selector type in compact or expanded form. */
function extensionType(obj: JsonObject, type: string): boolean {
  return (
    obj.type === `spectral:${type}` ||
    SPECTRAL_NAMESPACES.some((namespace) => obj.type === namespace + type)
  );
}

/**
 * Parse decimal seconds or clock-formatted Media Fragments time coordinates.
 * @see https://www.w3.org/TR/media-frags/#naming-time
 */
function parseTime(value: string): number | undefined {
  if (/^\d+(?:\.\d*)?$/.test(value)) return Number(value);

  const match = /^(\d+):([0-5]\d):([0-5]\d(?:\.\d*)?)$/.exec(value);
  if (match) return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);

  const short = /^(\d+):([0-5]\d(?:\.\d*)?)$/.exec(value);
  return short ? Number(short[1]) * 60 + Number(short[2]) : undefined;
}

/** Parse a bounded Media Fragments time range into seconds. */
function parseFragment(value: string): { min: number; max: number } | undefined {
  const match = /^t=(?:npt:)?([^,]*),([^,]+)$/.exec(value);
  if (!match) return undefined;

  const min = match[1] === '' ? 0 : parseTime(match[1]);
  const max = parseTime(match[2]);
  return min !== undefined &&
    max !== undefined &&
    Number.isFinite(min) &&
    Number.isFinite(max) &&
    min >= 0 &&
    max > min
    ? { min, max }
    : undefined;
}

/** Interpret a supported Spectral frequency selector. */
function frequency(
  selector: JsonObject,
): { min: number; max: number; channelIndex?: number } | undefined {
  if (
    selector['@context'] !== undefined ||
    !extensionType(selector, 'FrequencyRangeSelector') ||
    selector.refinedBy !== undefined ||
    ['minFrequencyHz', 'maxFrequencyHz', 'channelIndex'].some((key) =>
      conflictingExtension(selector, key),
    )
  )
    return undefined;
  const min = extension(selector, 'minFrequencyHz');
  const max = extension(selector, 'maxFrequencyHz');
  const channelIndex = extension(selector, 'channelIndex');
  if (
    typeof min !== 'number' ||
    typeof max !== 'number' ||
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    min < 0 ||
    max <= min ||
    (channelIndex !== undefined &&
      (typeof channelIndex !== 'number' ||
        !Number.isInteger(channelIndex) ||
        channelIndex < 0))
  )
    return undefined;
  return { min, max, ...(channelIndex === undefined ? {} : { channelIndex }) };
}

/** Interpret supported time and frequency selectors as native regions. */
function selectorRegion(selector: JsonObject): AnnotationRegion | undefined {
  if (selector['@context'] !== undefined) return undefined;
  if (extensionType(selector, 'TimePointSelector')) {
    const timeSeconds = extension(selector, 'timeSeconds');
    if (
      typeof timeSeconds === 'number' &&
      Number.isFinite(timeSeconds) &&
      timeSeconds >= 0 &&
      selector.refinedBy === undefined &&
      !conflictingExtension(selector, 'timeSeconds')
    )
      return { kind: 'time-point', timeSeconds };
    return undefined;
  }

  const freq = frequency(selector);
  if (freq)
    return {
      kind: 'frequency-range',
      frequencyHz: { min: freq.min, max: freq.max },
      ...(freq.channelIndex === undefined ? {} : { channelIndex: freq.channelIndex }),
    };
  if (
    (selector.type !== 'FragmentSelector' && selector.type !== OA + 'FragmentSelector') ||
    typeof selector.value !== 'string' ||
    (selector.conformsTo !== undefined &&
      selector.conformsTo !== MEDIA_FRAGMENTS_IRI &&
      selector.conformsTo !== 'https://www.w3.org/TR/media-frags/')
  )
    return undefined;
  const timeSeconds = parseFragment(selector.value);
  if (!timeSeconds) return undefined;
  if (selector.refinedBy === undefined) return { kind: 'time-range', timeSeconds };
  if (!object(selector.refinedBy)) return undefined;

  const refined = frequency(selector.refinedBy);
  return refined
    ? {
        kind: 'time-frequency',
        timeSeconds,
        frequencyHz: { min: refined.min, max: refined.max },
        ...(refined.channelIndex === undefined
          ? {}
          : { channelIndex: refined.channelIndex }),
      }
    : undefined;
}

/** Derive a native annotation only when target and body semantics are supported. */
function derive(doc: JsonObject, spectral: boolean): Annotation | undefined {
  const target =
    Array.isArray(doc.target) && doc.target.length === 1 ? doc.target[0] : doc.target;
  let source: string;
  let region: AnnotationRegion | undefined;

  if (typeof target === 'string') {
    const hash = target.indexOf('#');
    if (hash < 0) return undefined;

    source = target.slice(0, hash);
    const timeSeconds = parseFragment(target.slice(hash + 1));
    region = timeSeconds ? { kind: 'time-range', timeSeconds } : undefined;
  } else if (
    object(target) &&
    target['@context'] === undefined &&
    target.state === undefined &&
    target.scope === undefined &&
    (target.type === undefined || isWebAnnotationType(target, 'SpecificResource'))
  ) {
    const sourceId =
      object(target.source) && target.source['@context'] === undefined
        ? target.source.id
        : target.source;
    const selector =
      Array.isArray(target.selector) && target.selector.length === 1
        ? target.selector[0]
        : target.selector;
    if (typeof sourceId !== 'string' || !object(selector)) return undefined;

    source = sourceId;
    region = selectorRegion(selector);
  } else return undefined;

  if (!region || typeof doc.id !== 'string') return undefined;
  if (
    doc.bodyValue !== undefined &&
    (doc.body !== undefined || typeof doc.bodyValue !== 'string')
  )
    return undefined;

  const motivation = doc.motivation;
  if (
    motivation !== undefined &&
    typeof motivation !== 'string' &&
    !(Array.isArray(motivation) && motivation.every((v) => typeof v === 'string'))
  )
    return undefined;
  const color = extension(doc, 'color', spectral);
  try {
    return createAnnotation({
      id: doc.id,
      source,
      region,
      ...(doc.body !== undefined
        ? { body: cloneJson(doc.body) }
        : doc.bodyValue !== undefined
          ? { body: { type: 'TextualBody', value: doc.bodyValue } }
          : {}),
      ...(motivation === undefined
        ? {}
        : { motivation: motivation as string | string[] }),
      ...(isAnnotationColor(color) && !conflictingExtension(doc, 'color', spectral)
        ? { color }
        : {}),
    });
  } catch {
    return undefined;
  }
}

/** Preserve the document and interpret its region only for understood contexts. */
export function importWebAnnotation(
  input: unknown,
  inheritedContext?: JsonValue,
): ImportedWebAnnotation {
  const document = cloneJsonObject(input);
  if (!isWebAnnotationType(document, 'Annotation'))
    throw new TypeError('Expected a Web Annotation');

  const inherited =
    inheritedContext === undefined ? undefined : cloneJson(inheritedContext);
  const local = document['@context'];
  const contexts = [inherited, local];
  const standard = contexts.some((context) =>
    hasContext(context, (item) => item === W3C_ANNOTATION_CONTEXT),
  );
  const spectral = contexts.some((context) =>
    hasContext(
      context,
      (item) =>
        item === SPECTRAL_ANNOTATION_CONTEXT ||
        (object(item) &&
          SPECTRAL_NAMESPACES.some((namespace) => item.spectral === namespace)),
    ),
  );
  // Preserve every document, but only project targets when context interpretation is unambiguous.
  const annotation =
    contexts.every(safeContext) &&
    standard &&
    (spectral || !usesCompactSpectral(document.target))
      ? derive(document, spectral)
      : undefined;
  return {
    kind: 'web-annotation',
    document,
    annotation,
    ...(inherited === undefined ? {} : { inheritedContext: inherited }),
  };
}

/** Render finite time coordinates without exponent notation for media fragments. */
function decimal(value: number): string {
  const text = value.toString();
  if (!/[eE]/.test(text)) return text;

  const [mantissa, exponentText] = text.split('e');
  const exponent = Number(exponentText);
  const digits = mantissa.replace('.', '');
  const point =
    (mantissa.indexOf('.') < 0 ? mantissa.length : mantissa.indexOf('.')) + exponent;
  return point <= 0
    ? `0.${'0'.repeat(-point)}${digits}`
    : point >= digits.length
      ? digits + '0'.repeat(point - digits.length)
      : `${digits.slice(0, point)}.${digits.slice(point)}`;
}

/** Build a Spectral selector for a native frequency range. */
function frequencySelector(
  region: Extract<AnnotationRegion, { kind: 'frequency-range' | 'time-frequency' }>,
): JsonObject {
  return {
    type: 'spectral:FrequencyRangeSelector',
    'spectral:minFrequencyHz': region.frequencyHz.min,
    'spectral:maxFrequencyHz': region.frequencyHz.max,
    ...(region.channelIndex === undefined
      ? {}
      : { 'spectral:channelIndex': region.channelIndex }),
  };
}

/** Copy and combine inherited and local contexts in order. */
export function combineWebAnnotationContexts(
  parent: JsonValue | undefined,
  local: JsonValue | undefined,
): JsonValue | undefined {
  if (parent === undefined) return local === undefined ? undefined : cloneJson(local);
  if (local === undefined) return cloneJson(parent);

  return [
    ...(Array.isArray(parent)
      ? (cloneJson(parent) as readonly JsonValue[])
      : [cloneJson(parent)]),
    ...(Array.isArray(local)
      ? (cloneJson(local) as readonly JsonValue[])
      : [cloneJson(local)]),
  ];
}

/** Serialize a native annotation or preserve an imported document and context. */
export function exportWebAnnotation(
  value: Annotation | ImportedWebAnnotation,
): JsonObject {
  if ('kind' in value && value.kind === 'web-annotation') {
    const document = cloneJsonObject(value.document);
    if (value.inheritedContext === undefined) return document;

    return {
      ...document,
      '@context': combineWebAnnotationContexts(
        value.inheritedContext,
        document['@context'],
      )!,
    };
  }

  const annotation = value as Annotation;
  validateAnnotation(annotation);
  const region = annotation.region;
  let selector: JsonObject;
  if (region.kind === 'time-point')
    selector = {
      type: 'spectral:TimePointSelector',
      'spectral:timeSeconds': region.timeSeconds,
    };
  else if (region.kind === 'frequency-range') selector = frequencySelector(region);
  else
    selector = {
      type: 'FragmentSelector',
      conformsTo: MEDIA_FRAGMENTS_IRI,
      value: `t=${decimal(region.timeSeconds.min)},${decimal(region.timeSeconds.max)}`,
      ...(region.kind === 'time-frequency'
        ? { refinedBy: frequencySelector(region) }
        : {}),
    };

  return {
    '@context': webAnnotationContext(),
    id: annotation.id,
    type: 'Annotation',
    ...(annotation.body === undefined ? {} : { body: cloneJson(annotation.body) }),
    ...(annotation.motivation === undefined
      ? {}
      : {
          motivation:
            typeof annotation.motivation === 'string'
              ? annotation.motivation
              : [...annotation.motivation],
        }),
    ...(annotation.color === undefined
      ? {}
      : { 'spectral:color': annotation.color.toUpperCase() }),
    target: { type: 'SpecificResource', source: annotation.source, selector },
  };
}
