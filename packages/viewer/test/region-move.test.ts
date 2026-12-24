import { describe, expect, it } from 'vitest';
import { moveAnnotationRegion, moveSelection } from '../src/region-move.js';

const bounds = {
  timeSeconds: { min: 0, max: 10 },
  frequencyHz: { min: 0, max: 8000 },
};

describe('moving a selection', () => {
  it('moves both axes without shrinking a selection at the source boundaries', () => {
    expect(
      moveSelection(
        { timeSeconds: { min: 2, max: 5 }, frequencyHz: { min: 1000, max: 3000 } },
        { timeSeconds: 3, frequencyHz: 2000 },
        { timeSeconds: 10, frequencyHz: 0 },
        bounds,
      ),
    ).toEqual({ timeSeconds: { min: 7, max: 10 }, frequencyHz: { min: 0, max: 2000 } });
  });
});

describe('moving an annotation region', () => {
  it('clamps a rectangle to the source while preserving its spans and channel', () => {
    expect(
      moveAnnotationRegion(
        {
          kind: 'time-frequency',
          timeSeconds: { min: 1, max: 3 },
          frequencyHz: { min: 3000, max: 5000 },
          channelIndex: 1,
        },
        { timeSeconds: 2, frequencyHz: 4000 },
        { timeSeconds: 0, frequencyHz: 8000 },
        bounds,
      ),
    ).toEqual({
      kind: 'time-frequency',
      timeSeconds: { min: 0, max: 2 },
      frequencyHz: { min: 6000, max: 8000 },
      channelIndex: 1,
    });
  });

  it('moves a time marker without requiring a frequency scale', () => {
    expect(
      moveAnnotationRegion(
        { kind: 'time-point', timeSeconds: 8 },
        { timeSeconds: 8 },
        { timeSeconds: 10 },
        bounds,
      ),
    ).toEqual({ kind: 'time-point', timeSeconds: 10 });
  });

  it('keeps frequency bounds when moving a rectangle on a waveform', () => {
    const region = {
      kind: 'time-frequency',
      timeSeconds: { min: 2, max: 5 },
      frequencyHz: { min: 1000, max: 3000 },
    } as const;
    expect(
      moveAnnotationRegion(region, { timeSeconds: 3 }, { timeSeconds: 9 }, bounds),
    ).toEqual({
      ...region,
      timeSeconds: { min: 7, max: 10 },
    });
  });
});
