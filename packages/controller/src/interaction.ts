import { createAnnotation, type Annotation } from '@spectral/annotations';
import type { Cursor, NumericRange, Selection } from '@spectral/visualization';
import type { PlaybackState } from './types.js';

function nonnegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function snapshotRange(range: NumericRange): NumericRange {
  if (!range || !nonnegative(range.min) || !nonnegative(range.max) || range.min >= range.max) {
    throw new RangeError('Expected a nonnegative, nonempty range');
  }

  return Object.freeze({ min: range.min, max: range.max });
}

export function snapshotCursor(cursor: Cursor | undefined): Cursor | undefined {
  if (cursor === undefined) {
    return undefined;
  }

  if (
    !cursor ||
    typeof cursor.viewId !== 'string' ||
    cursor.viewId.trim().length === 0 ||
    !nonnegative(cursor.timeSeconds) ||
    (cursor.frequencyHz !== undefined && !nonnegative(cursor.frequencyHz))
  ) {
    throw new TypeError('Invalid cursor');
  }

  return Object.freeze({
    viewId: cursor.viewId,
    timeSeconds: cursor.timeSeconds,
    ...(cursor.frequencyHz !== undefined ? { frequencyHz: cursor.frequencyHz } : {}),
  });
}

export function snapshotSelection(selection: Selection): Selection {
  if (!selection || typeof selection !== 'object') {
    throw new TypeError('Invalid selection');
  }

  return Object.freeze({
    timeSeconds: snapshotRange(selection.timeSeconds),
    ...(selection.frequencyHz !== undefined ? { frequencyHz: snapshotRange(selection.frequencyHz) } : {}),
  });
}

export function snapshotSelections(selections: readonly Selection[]): readonly Selection[] {
  if (!Array.isArray(selections)) {
    throw new TypeError('Expected selections');
  }

  return Object.freeze(Array.from(selections, snapshotSelection));
}

function freezeOwned(value: unknown): void {
  if (value === null || typeof value !== 'object') {
    return;
  }

  for (const child of Object.values(value)) freezeOwned(child);
  Object.freeze(value);
}

export function snapshotAnnotations(annotations: readonly Annotation[]): readonly Annotation[] {
  if (!Array.isArray(annotations)) {
    throw new TypeError('Expected annotations');
  }

  const ids = new Set<string>();
  const result = Array.from(annotations, (annotation) => {
    if (!annotation || typeof annotation.id !== 'string') {
      throw new TypeError('Annotation requires an ID');
    }

    const copy = createAnnotation(annotation);
    if (ids.has(copy.id)) {
      throw new TypeError('Duplicate annotation ID');
    }

    ids.add(copy.id);
    freezeOwned(copy);
    return copy;
  });

  return Object.freeze(result);
}

export function snapshotPlayback(playback: PlaybackState, durationSeconds: number | undefined): PlaybackState {
  if (!playback || !nonnegative(playback.timeSeconds) || typeof playback.playing !== 'boolean') {
    throw new TypeError('Invalid playback state');
  }

  return Object.freeze({
    timeSeconds: durationSeconds === undefined ? playback.timeSeconds : Math.min(playback.timeSeconds, durationSeconds),
    playing: playback.playing,
  });
}

export function sameCursor(a: Cursor | undefined, b: Cursor | undefined): boolean {
  return (
    a === b ||
    (a !== undefined &&
      b !== undefined &&
      a.viewId === b.viewId &&
      a.timeSeconds === b.timeSeconds &&
      a.frequencyHz === b.frequencyHz)
  );
}

export function sameSelection(a: Selection | undefined, b: Selection | undefined): boolean {
  return (
    a === b ||
    (a !== undefined &&
      b !== undefined &&
      a.timeSeconds.min === b.timeSeconds.min &&
      a.timeSeconds.max === b.timeSeconds.max &&
      a.frequencyHz?.min === b.frequencyHz?.min &&
      a.frequencyHz?.max === b.frequencyHz?.max)
  );
}

export function samePlayback(a: PlaybackState, b: PlaybackState): boolean {
  return a.timeSeconds === b.timeSeconds && a.playing === b.playing;
}
