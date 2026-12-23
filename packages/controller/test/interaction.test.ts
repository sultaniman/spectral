/** Tests for controller interaction behavior. */

import { describe, expect, it } from 'vitest';
import {
  sameCursor,
  samePlayback,
  sameSelection,
  snapshotAnnotations,
  snapshotCursor,
  snapshotPlayback,
  snapshotSelection,
  snapshotSelections,
} from '../src/interaction.js';

describe('interaction snapshots', () => {
  it('validates and copies physical coordinates', () => {
    const selection = {
      timeSeconds: { min: 1, max: 2 },
      frequencyHz: { min: 0, max: 10 },
    };
    const copy = snapshotSelection(selection);
    selection.timeSeconds.min = 0;
    expect(copy.timeSeconds.min).toBe(1);
    expect(Object.isFrozen(copy.frequencyHz)).toBe(true);
    expect(Object.isFrozen(snapshotSelections([copy]))).toBe(true);
    expect(() => snapshotSelection({ timeSeconds: { min: 1, max: 1 } })).toThrow();
    expect(() => snapshotCursor({ viewId: '', timeSeconds: 0 })).toThrow();
    expect(() => snapshotCursor({ viewId: 'v', timeSeconds: NaN })).toThrow();
    expect(
      sameCursor(snapshotCursor({ viewId: 'v', timeSeconds: 1 }), {
        viewId: 'v',
        timeSeconds: 1,
      }),
    ).toBe(true);
    expect(sameSelection(copy, snapshotSelection(copy))).toBe(true);
  });

  it('copies and deeply freezes annotations and rejects duplicate IDs', () => {
    const annotation = {
      id: 'urn:a',
      source: 'urn:source',
      region: { kind: 'time-range' as const, timeSeconds: { min: 0, max: 1 } },
      body: { type: 'TextualBody', value: 'hello', nested: { value: 1 } },
      motivation: ['commenting'],
    };
    const result = snapshotAnnotations([annotation]);
    annotation.body.nested.value = 2;
    expect(result[0].body).toMatchObject({ nested: { value: 1 } });
    expect(Object.isFrozen((result[0].body as typeof annotation.body).nested)).toBe(true);
    expect(Object.isFrozen(result[0].region)).toBe(true);
    expect(() => snapshotAnnotations([annotation, annotation])).toThrow();
  });

  it('clamps playback and validates it', () => {
    const playback = snapshotPlayback({ timeSeconds: 4, playing: true }, 2);
    expect(playback).toEqual({ timeSeconds: 2, playing: true });
    expect(Object.isFrozen(playback)).toBe(true);
    expect(samePlayback(playback, { timeSeconds: 2, playing: true })).toBe(true);
    expect(() =>
      snapshotPlayback({ timeSeconds: -1, playing: true }, undefined),
    ).toThrow();
  });
});
