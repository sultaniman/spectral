/** @file Verifies buffers behavior and contracts. */

import { describe, expect, it } from 'vitest';
import { checkOutputSize } from '../src/buffers.js';

describe('output buffer budget', () => {
  it('counts precision and both arrays of a complex result', () => {
    expect(() =>
      checkOutputSize(2, 3, 2, 'float32', { maxOutputBytes: 96 }, 2),
    ).not.toThrow();
    expect(() => checkOutputSize(2, 3, 2, 'float32', { maxOutputBytes: 95 }, 2)).toThrow(
      'STFT output requires 96 bytes (budget: 95 bytes)',
    );
    expect(() =>
      checkOutputSize(2, 3, 2, 'float64', { maxOutputBytes: 96 }, 1, 'Feature'),
    ).not.toThrow();
    expect(() =>
      checkOutputSize(2, 3, 2, 'float64', { maxOutputBytes: 95 }, 1, 'Feature'),
    ).toThrow('Feature output requires 96 bytes (budget: 95 bytes)');
  });

  it('defaults an undefined budget and rejects invalid or unrepresentable sizes', () => {
    expect(() => checkOutputSize(1, 1, 1, 'float64', undefined, 1)).not.toThrow();
    expect(() =>
      checkOutputSize(
        1,
        1,
        1,
        'float64',
        { maxOutputBytes: null as unknown as number },
        1,
      ),
    ).toThrow('maxOutputBytes must be a nonnegative safe integer');
    expect(() =>
      checkOutputSize(Number.MAX_SAFE_INTEGER, 2, 1, 'float64', { maxOutputBytes: 0 }, 1),
    ).toThrow('STFT output size exceeds the safe integer range (budget: 0 bytes)');
  });
});
