/** Framework-independent annotation form data and conversion. */

import {
  createAnnotation,
  createTextualBody,
  validateRegion,
  type Annotation,
  type AnnotationRegion,
} from './model.js';
import type { JsonObject, JsonValue } from './json.js';

/** Controlled editor inputs in seconds and hertz. Empty channel input means all channels. */
export interface AnnotationDraft {
  readonly kind: AnnotationRegion['kind'];
  readonly label: string;
  readonly startSeconds: string;
  readonly endSeconds: string;
  readonly minFrequencyHz: string;
  readonly maxFrequencyHz: string;
  readonly channelIndex: string;
  readonly color?: string;
}

/** Optional limits of the source recording being annotated. */
export interface AnnotationDraftBounds {
  readonly durationSeconds?: number;
  readonly maxFrequencyHz?: number;
  readonly channelCount?: number;
}

/** Identify supported textual resources used as native labels. */
function isTextualBody(
  body: JsonValue | undefined,
): body is JsonObject & { value: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;

  const resource = body as JsonObject;
  const types = Array.isArray(resource.type) ? resource.type : [resource.type];
  return (
    resource['@context'] === undefined &&
    typeof resource.value === 'string' &&
    (types.includes('TextualBody') ||
      types.includes('http://www.w3.org/ns/oa#TextualBody'))
  );
}

/** Return the first supported textual body value, if present. */
export function annotationTextualLabel(body: JsonValue | undefined): string | undefined {
  const bodies: readonly (JsonValue | undefined)[] = Array.isArray(body) ? body : [body];
  return bodies.find(isTextualBody)?.value;
}

/** Create empty form inputs or initialize them from a committed annotation. */
export function createAnnotationDraft(annotation?: Annotation): AnnotationDraft {
  const region = annotation?.region;
  const time = region && 'timeSeconds' in region ? region.timeSeconds : undefined;
  const frequency = region && 'frequencyHz' in region ? region.frequencyHz : undefined;
  const channel = region && 'channelIndex' in region ? region.channelIndex : undefined;

  return {
    kind: region?.kind ?? 'time-range',
    label: annotationTextualLabel(annotation?.body) ?? '',
    startSeconds: typeof time === 'number' ? String(time) : (time?.min.toString() ?? ''),
    endSeconds: typeof time === 'object' ? String(time.max) : '',
    minFrequencyHz: frequency?.min.toString() ?? '',
    maxFrequencyHz: frequency?.max.toString() ?? '',
    channelIndex: channel?.toString() ?? '',
    ...(annotation?.color === undefined ? {} : { color: annotation.color.toUpperCase() }),
  };
}

function numberInput(value: string, label: string): number {
  const parsed = Number(value);
  if (value.trim() === '' || !Number.isFinite(parsed))
    throw new RangeError(`Enter a finite ${label}`);
  return parsed;
}

/** Interpret and validate the active region fields, including optional source limits. */
export function annotationDraftRegion(
  draft: AnnotationDraft,
  bounds: AnnotationDraftBounds = {},
): AnnotationRegion {
  const time = () => ({
    min: numberInput(draft.startSeconds, 'start time'),
    max: numberInput(draft.endSeconds, 'end time'),
  });
  const frequency = () => ({
    min: numberInput(draft.minFrequencyHz, 'minimum frequency'),
    max: numberInput(draft.maxFrequencyHz, 'maximum frequency'),
  });
  const channel = () =>
    draft.channelIndex.trim() === ''
      ? {}
      : { channelIndex: numberInput(draft.channelIndex, 'channel index') };

  let region: AnnotationRegion;
  switch (draft.kind) {
    case 'time-point':
      region = { kind: draft.kind, timeSeconds: numberInput(draft.startSeconds, 'time') };
      break;
    case 'time-range':
      region = { kind: draft.kind, timeSeconds: time() };
      break;
    case 'frequency-range':
      region = { kind: draft.kind, frequencyHz: frequency(), ...channel() };
      break;
    case 'time-frequency':
      region = {
        kind: draft.kind,
        timeSeconds: time(),
        frequencyHz: frequency(),
        ...channel(),
      };
      break;
    default:
      throw new TypeError('Unknown annotation region');
  }

  validateRegion(region);

  if ('timeSeconds' in region && bounds.durationSeconds !== undefined) {
    const end =
      typeof region.timeSeconds === 'number'
        ? region.timeSeconds
        : region.timeSeconds.max;
    if (end > bounds.durationSeconds)
      throw new RangeError('Time must be within the source duration');
  }

  if (
    'frequencyHz' in region &&
    bounds.maxFrequencyHz !== undefined &&
    region.frequencyHz.max > bounds.maxFrequencyHz
  ) {
    throw new RangeError('Frequency must be within the source frequency range');
  }

  if (
    'channelIndex' in region &&
    region.channelIndex !== undefined &&
    bounds.channelCount !== undefined &&
    region.channelIndex >= bounds.channelCount
  ) {
    throw new RangeError('Channel must be within the source channel count');
  }

  return region;
}

/** Replace the displayed textual body, preserving other resource values and metadata. */
function bodyWithLabel(
  body: JsonValue | undefined,
  label: string,
): JsonValue | undefined {
  if (Array.isArray(body)) {
    const bodies: readonly JsonValue[] = body;
    const index = bodies.findIndex(isTextualBody);
    if (index >= 0) {
      return bodies.map((item, i) =>
        i === index && isTextualBody(item) ? { ...item, value: label } : item,
      );
    }

    return label === '' ? body : [...body, createTextualBody(label)];
  }

  if (isTextualBody(body)) return { ...body, value: label };
  if (label === '') return body;

  const textual = createTextualBody(label);
  return body === undefined ? textual : [body, textual];
}

/** Build a validated native annotation, preserving the previous ID, motivation, and other bodies. */
export function annotationFromDraft(
  draft: AnnotationDraft,
  source: string,
  previous?: Annotation,
  bounds?: AnnotationDraftBounds,
): Annotation {
  const region = annotationDraftRegion(draft, bounds);
  const body = bodyWithLabel(previous?.body, draft.label);
  return createAnnotation({
    id: previous?.id,
    source,
    region,
    body,
    motivation: previous?.motivation,
    color: draft.color,
  });
}
