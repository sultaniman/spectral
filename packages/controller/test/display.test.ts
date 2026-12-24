/** Tests for controller display behavior. */

import { describe, expect, it } from 'vitest';
import type { AudioSource } from '@spectrals/core';
import {
  createDefaultDisplay,
  prepareIntensity,
  snapshotViewportOptions,
  waveTimeRange,
} from '../src/display.js';
import { validateControllerSource } from '../src/source.js';

describe('controller display preparation', () => {
  it('validates source metadata without reading and handles unknown duration', () => {
    const source: AudioSource = {
      sampleRate: 48000,
      channelCount: 2,
      frameCount: null,
      precision: 'float32',
      sampleUnit: null,
      seekable: true,
      read: async () => {
        throw new Error('unexpected read');
      },
    };
    expect(validateControllerSource(source)).toEqual({
      channelCount: 2,
      durationSeconds: undefined,
    });
    expect(() => validateControllerSource({ ...source, sampleRate: 0 })).toThrow();
  });

  it('snapshots options and validates them before a result exists', () => {
    const bounds = { min: 1, max: 10 };
    const options = snapshotViewportOptions({
      frequencyScale: 'log',
      frequencyBounds: bounds,
    });
    bounds.min = 2;
    expect(options.frequencyBounds?.min).toBe(1);
    expect(Object.isFrozen(options.frequencyBounds)).toBe(true);
    expect(() =>
      snapshotViewportOptions({
        frequencyScale: 'log',
        frequencyBounds: { min: 0, max: 10 },
      }),
    ).toThrow();
  });

  it('provides default display and fallback waveform range', () => {
    expect(createDefaultDisplay().viewportOptions.frequencyScale).toBe('linear');
    expect(waveTimeRange(undefined, 2)).toEqual({ min: 0, max: 2 });
    expect(waveTimeRange(undefined, 0)).toBeUndefined();
    expect(prepareIntensity(undefined, undefined)).toBeUndefined();
    expect(() =>
      prepareIntensity({ mode: 'stored', range: { min: 1, max: 1 } }, undefined),
    ).toThrow();
  });
});
