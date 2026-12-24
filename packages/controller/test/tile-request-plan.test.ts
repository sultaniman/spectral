import { describe, expect, it } from 'vitest';
import { planTileRequest } from '../src/tile-request-plan.js';

describe('tile request planning', () => {
  it('accounts for the shorter final tile and fixed overhead', () => {
    expect(planTileRequest({ start: 0, endExclusive: 5 }, 5, 4, 2, 20, 4, 0)).toEqual({
      target: { start: 0, endExclusive: 5 },
      limited: false,
      fits: true,
    });
    expect(planTileRequest({ start: 0, endExclusive: 5 }, 5, 4, 2, 24, 4, 2)).toEqual({
      target: { start: 0, endExclusive: 5 },
      limited: false,
      fits: true,
    });
    expect(planTileRequest({ start: 0, endExclusive: 5 }, 5, 4, 2, 23, 4, 2)).toEqual({
      target: { start: 0, endExclusive: 4 },
      limited: true,
      fits: true,
    });
  });
});
