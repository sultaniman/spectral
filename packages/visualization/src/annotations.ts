/** Projects persistent annotations into a particular plot view. */

import type { Annotation, JsonObject, JsonValue } from '@spectral/annotations';
import type { CursorScales } from './cursor.js';
import type { PositionRange } from './ranges.js';
import {
  projectSelection,
  type Selection,
  type SelectionProjection,
} from './selection.js';

/** Source, channel, and plot scales used to project annotations. */
export interface AnnotationView {
  readonly source: string;
  readonly channelIndex?: number;
  readonly scales: CursorScales;
  readonly vertical: PositionRange;
}

interface AnnotationProjectionMetadata {
  readonly id: string;
  readonly label?: string;
}

/** Visible annotation marker or region with optional text label. */
export type AnnotationProjection = AnnotationProjectionMetadata &
  (
    | { readonly kind: 'marker'; readonly x: number; readonly vertical: PositionRange }
    | { readonly kind: 'region'; readonly rect: SelectionProjection }
  );

/** Find the first supported textual annotation body for the overlay label. */
function textualLabel(body: JsonValue | undefined): string | undefined {
  const bodies = Array.isArray(body) ? body : [body];

  for (const item of bodies) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;

    const body = item as JsonObject;
    if (body['@context'] !== undefined) continue;

    const { type, value } = body;
    const types = Array.isArray(type) ? type : [type];
    if (
      typeof value === 'string' &&
      (types.includes('TextualBody') ||
        types.includes('http://www.w3.org/ns/oa#TextualBody'))
    ) {
      return value;
    }
  }

  return undefined;
}

/** Project a persistent annotation into a view of its source and optional channel. */
export function projectAnnotation(
  annotation: Annotation,
  view: AnnotationView,
): AnnotationProjection | undefined {
  const { id, source, region } = annotation;
  if (source !== view.source) return undefined;

  if (
    'channelIndex' in region &&
    region.channelIndex !== undefined &&
    region.channelIndex !== view.channelIndex
  )
    return undefined;

  const { scales, vertical } = view;
  if (
    !Number.isFinite(vertical.start) ||
    !Number.isFinite(vertical.end) ||
    vertical.start === vertical.end
  )
    return undefined;

  const label = textualLabel(annotation.body);
  const metadata = { id, ...(label !== undefined ? { label } : {}) };

  if (region.kind === 'time-point') {
    const { timeSeconds } = region;
    if (timeSeconds < scales.time.domain.min || timeSeconds > scales.time.domain.max) {
      return undefined;
    }

    return {
      ...metadata,
      kind: 'marker',
      x: scales.time.toPosition(timeSeconds),
      vertical: { ...vertical },
    };
  }

  let selection: Selection;
  if (region.kind === 'frequency-range') {
    if (!scales.frequency || scales.time.domain.max <= 0) return undefined;

    selection = {
      timeSeconds: {
        min: Math.max(0, scales.time.domain.min),
        max: scales.time.domain.max,
      },
      frequencyHz: region.frequencyHz,
    };
  } else {
    selection = region;
  }

  const rect = projectSelection(selection, scales, vertical);

  return rect ? { ...metadata, kind: 'region', rect } : undefined;
}
