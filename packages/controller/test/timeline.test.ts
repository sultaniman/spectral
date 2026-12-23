/** Tests for controller timeline behavior. */

import { describe, expect, it } from 'vitest';
import { reconcileTimeRange, snapshotTimeRange } from '../src/timeline.js';

describe('timeline reconciliation', () => {
  it('keeps exact fractional endpoints when shifting into a new domain', () => {
    const bounds = { min: 0.2, max: 0.9 };
    expect(snapshotTimeRange(bounds, bounds)).toEqual(bounds);
    expect(reconcileTimeRange({ min: 0.94, max: 1 }, bounds).max).toBe(bounds.max);
    expect(reconcileTimeRange({ min: 0.05, max: 0.11 }, bounds).min).toBe(bounds.min);
    expect(reconcileTimeRange({ min: 0.3, max: 0.8 }, bounds)).toEqual({
      min: 0.3,
      max: 0.8,
    });
    expect(reconcileTimeRange({ min: -1, max: 2 }, bounds)).toEqual(bounds);
  });

  it('does not round a clamped endpoint beyond the domain', () => {
    const bounds = { min: -2.9847264962101656, max: 0.9256718644042727 };
    const shifted = reconcileTimeRange(
      { min: 9.09429707939054, max: 12.577499284206839 },
      bounds,
    );
    expect(shifted.max).toBe(bounds.max);
    expect(shifted.min).toBeGreaterThan(bounds.min);
  });
});
