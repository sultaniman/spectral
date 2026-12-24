/** Projects persistent annotations into a particular plot view. */

import { annotationTextualLabel, type Annotation } from '@spectrals/annotations';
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
  readonly activeAnnotationId?: string;
  readonly scales: CursorScales;
  readonly vertical: PositionRange;
}

interface AnnotationProjectionMetadata {
  readonly id: string;
  readonly label?: string;
  readonly color?: string;
  readonly active?: boolean;
}

/** Visible annotation marker or region with optional text label. */
export type AnnotationProjection = AnnotationProjectionMetadata &
  (
    | { readonly kind: 'marker'; readonly x: number; readonly vertical: PositionRange }
    | { readonly kind: 'region'; readonly rect: SelectionProjection }
  );

function annotationApplies(annotation: Annotation, view: AnnotationView): boolean {
  const { source, region } = annotation;
  return (
    source === view.source &&
    (!('channelIndex' in region) ||
      region.channelIndex === undefined ||
      region.channelIndex === view.channelIndex)
  );
}

/**
 * Convert an applicable interval annotation into physical time/frequency selection geometry.
 * Frequency-only regions span the visible time domain. Markers have point geometry.
 */
export function annotationSelection(
  annotation: Annotation,
  view: AnnotationView,
): Selection | undefined {
  const { region } = annotation;
  if (!annotationApplies(annotation, view) || region.kind === 'time-point')
    return undefined;

  if (region.kind !== 'frequency-range') {
    return {
      timeSeconds: region.timeSeconds,
      ...(region.kind === 'time-frequency' ? { frequencyHz: region.frequencyHz } : {}),
    };
  }

  const { scales } = view;
  if (!scales.frequency || scales.time.domain.max <= 0) return undefined;

  return {
    timeSeconds: {
      min: Math.max(0, scales.time.domain.min),
      max: scales.time.domain.max,
    },
    frequencyHz: region.frequencyHz,
  };
}

/**
 * Project an annotation into the supplied view's position ranges.
 * Returns undefined for annotations outside the visible domain or source/channel scope.
 */
export function projectAnnotation(
  annotation: Annotation,
  view: AnnotationView,
): AnnotationProjection | undefined {
  if (!annotationApplies(annotation, view)) return undefined;

  const { id, region } = annotation;

  const { scales, vertical } = view;
  if (
    !Number.isFinite(vertical.start) ||
    !Number.isFinite(vertical.end) ||
    vertical.start === vertical.end
  )
    return undefined;

  const label = annotationTextualLabel(annotation.body);
  const metadata = {
    id,
    ...(label !== undefined ? { label } : {}),
    ...(annotation.color !== undefined ? { color: annotation.color } : {}),
    ...(id === view.activeAnnotationId ? { active: true } : {}),
  };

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

  const rect = projectSelection(annotationSelection(annotation, view), scales, vertical);

  return rect ? { ...metadata, kind: 'region', rect } : undefined;
}
