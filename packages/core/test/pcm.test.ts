/** @file Verifies pcm behavior and contracts. */

import { describe, expect, it } from 'vitest';
import type { PcmSignal } from '../src/pcm.js';
import { validatePcm } from '../src/pcm.js';

describe('validatePcm typed-array precision', () => {
  it('accepts subclasses whose display tag differs from their element type', () => {
    class TaggedFloat32Array extends Float32Array {
      get [Symbol.toStringTag](): string {
        return 'Float64Array';
      }
    }

    const input: PcmSignal = {
      channels: [new TaggedFloat32Array([0.5])],
      frameCount: 1,
      precision: 'float32',
      sampleRate: 8,
      sampleUnit: null,
    };

    expect(() => validatePcm(input)).not.toThrow();
  });

  it('rejects a mismatched element type even when its display tag is spoofed', () => {
    class TaggedFloat64Array extends Float64Array {
      get [Symbol.toStringTag](): string {
        return 'Float32Array';
      }
    }

    const input = {
      channels: [new TaggedFloat64Array([0.5])],
      frameCount: 1,
      precision: 'float32',
      sampleRate: 8,
      sampleUnit: null,
    } as unknown as PcmSignal;

    expect(() => validatePcm(input)).toThrow(/match the declared precision/);
  });
});
