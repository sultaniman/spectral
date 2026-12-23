/** Exercises annotations behavior and boundary cases. */

import { describe, expect, it } from 'vitest';
import {
  createAnnotation,
  createTextualBody,
  type AnnotationRegion,
} from '@spectral/annotations';
import {
  createFrequencyScale,
  createLinearScale,
  projectAnnotation,
} from '../src/index.js';

const source = 'https://example.org/audio';
const vertical = { start: 100, end: 0 };
const time = createLinearScale({ min: 0, max: 2 }, { start: 0, end: 200 });
const frequency = createFrequencyScale({ min: 10, max: 1000 }, vertical, 'log');
const spectrum = { source, channelIndex: 0, scales: { time, frequency }, vertical };
const wave = { source, channelIndex: 0, scales: { time }, vertical };

function annotation(region: AnnotationRegion) {
  return createAnnotation({
    id: 'urn:annotation:one',
    source,
    region,
    body: createTextualBody('label'),
  });
}

describe('annotation projection', () => {
  it('projects a time marker including the right viewport edge', () => {
    const marker = annotation({ kind: 'time-point', timeSeconds: 2 });
    expect(projectAnnotation(marker, wave)).toEqual({
      id: marker.id,
      label: 'label',
      kind: 'marker',
      x: 200,
      vertical,
    });
    expect(
      projectAnnotation(marker, { ...wave, source: 'urn:other:source' }),
    ).toBeUndefined();
    expect(
      projectAnnotation(annotation({ kind: 'time-point', timeSeconds: 3 }), wave),
    ).toBeUndefined();
  });

  it('clips a time-frequency region and filters channel-specific annotations', () => {
    const region = annotation({
      kind: 'time-frequency',
      timeSeconds: { min: 0.5, max: 3 },
      frequencyHz: { min: 0, max: 100 },
      channelIndex: 0,
    });
    const projection = projectAnnotation(region, spectrum);
    expect(projection?.kind).toBe('region');
    if (projection?.kind !== 'region') throw new Error('Expected region');
    expect(projection.rect.x).toBe(50);
    expect(projection.rect.width).toBe(150);
    expect(projection.rect.y).toBeCloseTo(50);
    expect(projection.rect.height).toBeCloseTo(50);
    expect(projectAnnotation(region, wave)).toMatchObject({
      kind: 'region',
      rect: { x: 50, y: 0, width: 150, height: 100 },
    });
    expect(projectAnnotation(region, { ...spectrum, channelIndex: 1 })).toBeUndefined();
  });

  it('displays frequency-only regions on spectrograms and time-only regions in both views', () => {
    const band = annotation({
      kind: 'frequency-range',
      frequencyHz: { min: 10, max: 1000 },
    });
    expect(projectAnnotation(band, spectrum)).toMatchObject({
      kind: 'region',
      rect: { x: 0, y: 0, width: 200, height: 100 },
    });
    expect(projectAnnotation(band, wave)).toBeUndefined();

    const segment = annotation({
      kind: 'time-range',
      timeSeconds: { min: 0.5, max: 1.5 },
    });
    expect(projectAnnotation(segment, spectrum)).toEqual(
      projectAnnotation(segment, wave),
    );
  });
});
