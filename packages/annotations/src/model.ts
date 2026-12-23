/** @file Native annotation regions, construction, and validation. */

import { cloneJson, type JsonObject, type JsonValue } from './json.js';

export type { JsonObject, JsonValue } from './json.js';

/** Finite, nonnegative range with min strictly less than max, in the region's units. */
export interface AnnotationRange {
  readonly min: number;
  readonly max: number;
}

/**
 * Source-relative time in seconds and frequency in hertz.
 * Frequency regions may specify a zero-based channel index. Omit it to target all channels.
 */
export type AnnotationRegion =
  | { readonly kind: 'time-point'; readonly timeSeconds: number }
  | { readonly kind: 'time-range'; readonly timeSeconds: AnnotationRange }
  | {
      readonly kind: 'frequency-range';
      readonly frequencyHz: AnnotationRange;
      readonly channelIndex?: number;
    }
  | {
      readonly kind: 'time-frequency';
      readonly timeSeconds: AnnotationRange;
      readonly frequencyHz: AnnotationRange;
      readonly channelIndex?: number;
    };

/** Native annotation linking a source IRI to a region and optional body. */
export interface Annotation {
  /** Stable absolute IRI of the annotation. */
  readonly id: string;
  /** Absolute IRI of the annotated recording. */
  readonly source: string;
  readonly region: AnnotationRegion;
  readonly body?: JsonValue;
  readonly motivation?: string | readonly string[];
  /** Optional six-digit RGB hex color. */
  readonly color?: string;
}

/** Annotation input with an optional generated identifier. */
export interface AnnotationOptions extends Omit<Annotation, 'id'> {
  readonly id?: string;
}

/** Require an absolute IRI, including a host for HTTP and HTTPS values. */
export function validateIri(value: unknown): asserts value is string {
  if (
    typeof value !== 'string' ||
    !/^[A-Za-z][A-Za-z0-9+.-]*:[^\s<>"{}|\\^`\u0000-\u001f\u007f-\u009f]*$/u.test(
      value,
    ) ||
    /%(?![0-9a-fA-F]{2})/u.test(value)
  ) {
    throw new TypeError('Expected an absolute IRI');
  }

  if (/^https?:/iu.test(value)) {
    try {
      if (!/^https?:\/\/[^/?#]+/iu.test(value) || !new URL(value).hostname)
        throw new TypeError();
    } catch {
      throw new TypeError('Expected an absolute HTTP IRI with a host');
    }
  }
}

/** Reject invalid or empty nonnegative region bounds. */
function validateRange(range: AnnotationRange): void {
  if (
    !range ||
    !Number.isFinite(range.min) ||
    !Number.isFinite(range.max) ||
    range.min < 0 ||
    range.min >= range.max
  ) {
    throw new RangeError('Expected a nonnegative, nonempty range');
  }
}

/** Check region coordinates and channel applicability. */
export function validateRegion(region: AnnotationRegion): void {
  if (!region || typeof region !== 'object')
    throw new TypeError('Expected an annotation region');

  switch (region.kind) {
    case 'time-point':
      if (!Number.isFinite(region.timeSeconds) || region.timeSeconds < 0)
        throw new RangeError('Invalid time point');
      break;
    case 'time-range':
      validateRange(region.timeSeconds);
      break;
    case 'time-frequency':
      validateRange(region.timeSeconds);
      validateRange(region.frequencyHz);
      break;
    case 'frequency-range':
      validateRange(region.frequencyHz);
      break;
    default:
      throw new TypeError('Unknown annotation region');
  }

  if (
    'channelIndex' in region &&
    region.channelIndex !== undefined &&
    (!Number.isSafeInteger(region.channelIndex) || region.channelIndex < 0)
  ) {
    throw new RangeError('Invalid channel index');
  }

  if (
    (region.kind === 'time-point' || region.kind === 'time-range') &&
    'channelIndex' in region
  ) {
    throw new TypeError('Channel requires a frequency range');
  }
}

/** Check for a six-digit RGB hex color, including its leading hash. */
export function isAnnotationColor(value: unknown): value is string {
  return typeof value === 'string' && value.length === 7 && /^#[0-9a-f]{6}$/i.test(value);
}

/** Validate supported body resource shapes and textual values. */
function validateBody(body: JsonValue): void {
  const bodies: readonly JsonValue[] = Array.isArray(body) ? body : [body];

  for (const resource of bodies) {
    if (typeof resource === 'string') {
      validateIri(resource);
      continue;
    }

    if (!resource || typeof resource !== 'object' || Array.isArray(resource)) {
      throw new TypeError('An annotation body must be an IRI or resource object');
    }

    const object = resource as JsonObject;
    const types = Array.isArray(object.type) ? object.type : [object.type];
    if (
      (types.includes('TextualBody') ||
        types.includes('http://www.w3.org/ns/oa#TextualBody')) &&
      typeof object.value !== 'string'
    ) {
      throw new TypeError('A TextualBody requires a string value');
    }
  }
}

/** Check a native annotation before serialization or snapshotting. */
export function validateAnnotation(annotation: Annotation): void {
  if (!annotation || typeof annotation !== 'object')
    throw new TypeError('Expected an annotation');
  validateIri(annotation.id);
  validateIri(annotation.source);
  validateRegion(annotation.region);
  if (annotation.color !== undefined && !isAnnotationColor(annotation.color))
    throw new TypeError('Expected a six-digit RGB hex color');
  if (annotation.body !== undefined) validateBody(cloneJson(annotation.body));
  if (
    annotation.motivation !== undefined &&
    typeof annotation.motivation !== 'string' &&
    (!Array.isArray(annotation.motivation) ||
      !Array.from(annotation.motivation).every((item) => typeof item === 'string'))
  ) {
    throw new TypeError('Invalid motivation');
  }
}

/** Create a UUID using browser cryptographic randomness. */
function uuid(): string {
  const crypto = globalThis.crypto;
  if (!crypto) throw new Error('Secure randomness is unavailable');
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();

  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Validate and snapshot an annotation, generating an identifier when omitted. */
export function createAnnotation(options: AnnotationOptions): Annotation {
  const annotation: Annotation = {
    id: options.id ?? `urn:uuid:${uuid()}`,
    source: options.source,
    region: options.region,
    ...(options.body !== undefined ? { body: options.body } : {}),
    ...(options.motivation !== undefined ? { motivation: options.motivation } : {}),
    ...(options.color !== undefined ? { color: options.color } : {}),
  };
  validateAnnotation(annotation);
  // Snapshot nested values so later caller mutations cannot change the annotation.
  const region = annotation.region;
  const copyRange = (range: AnnotationRange): AnnotationRange => ({
    min: range.min,
    max: range.max,
  });
  let snapshot: AnnotationRegion;
  switch (region.kind) {
    case 'time-point':
      snapshot = { kind: region.kind, timeSeconds: region.timeSeconds };
      break;
    case 'time-range':
      snapshot = { kind: region.kind, timeSeconds: copyRange(region.timeSeconds) };
      break;
    case 'frequency-range':
      snapshot = {
        kind: region.kind,
        frequencyHz: copyRange(region.frequencyHz),
        ...(region.channelIndex !== undefined
          ? { channelIndex: region.channelIndex }
          : {}),
      };
      break;
    case 'time-frequency':
      snapshot = {
        kind: region.kind,
        timeSeconds: copyRange(region.timeSeconds),
        frequencyHz: copyRange(region.frequencyHz),
        ...(region.channelIndex !== undefined
          ? { channelIndex: region.channelIndex }
          : {}),
      };
      break;
  }

  return {
    id: annotation.id,
    source: annotation.source,
    region: snapshot,
    ...(annotation.body !== undefined ? { body: cloneJson(annotation.body) } : {}),
    ...(annotation.motivation !== undefined
      ? {
          motivation:
            typeof annotation.motivation === 'string'
              ? annotation.motivation
              : [...annotation.motivation],
        }
      : {}),
    ...(annotation.color !== undefined ? { color: annotation.color.toUpperCase() } : {}),
  };
}

/** Create a Web Annotation textual body with optional text metadata. */
export function createTextualBody(
  value: string,
  options: {
    readonly purpose?: string;
    readonly language?: string;
    readonly format?: string;
  } = {},
): JsonObject {
  if (typeof value !== 'string') throw new TypeError('Expected text');

  for (const item of [options.purpose, options.language, options.format]) {
    if (item !== undefined && typeof item !== 'string')
      throw new TypeError('Expected text metadata');
  }

  return {
    type: 'TextualBody',
    value,
    ...(options.purpose !== undefined ? { purpose: options.purpose } : {}),
    ...(options.language !== undefined ? { language: options.language } : {}),
    ...(options.format !== undefined ? { format: options.format } : {}),
  };
}

/** Copy and validate a time or time-frequency selection as a native region. */
export function annotationRegionFromSelection(
  selection: {
    readonly timeSeconds: AnnotationRange;
    readonly frequencyHz?: AnnotationRange;
  },
  channelIndex?: number,
): AnnotationRegion {
  if (!selection || typeof selection !== 'object')
    throw new TypeError('Expected a selection');
  if (selection.frequencyHz === undefined && channelIndex !== undefined)
    throw new TypeError('Channel requires a frequency range');
  const region: AnnotationRegion =
    selection.frequencyHz === undefined
      ? { kind: 'time-range', timeSeconds: { ...selection.timeSeconds } }
      : {
          kind: 'time-frequency',
          timeSeconds: { ...selection.timeSeconds },
          frequencyHz: { ...selection.frequencyHz },
          ...(channelIndex !== undefined ? { channelIndex } : {}),
        };
  validateRegion(region);
  return region;
}
