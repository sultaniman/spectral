/** Exercises color map behavior and boundary cases. */

import { describe, expect, it } from 'vitest';
import {
  createColorMap,
  lookupColorIndex,
  type ColorStop,
  type RgbaColor,
} from '../src/color-map.js';

describe('color maps', () => {
  it('interpolates encoded bytes and alpha, rounds halves, and clamps finite values', () => {
    const map = createColorMap([
      { position: 0, color: [0, 1, 2, 0] },
      { position: 0.5, color: [1, 2, 3, 5] },
      { position: 1, color: [100, 120, 140, 255] },
    ]);

    expect(map.sample(-1)).toEqual([0, 1, 2, 0]);
    expect(map.sample(0.25)).toEqual([1, 2, 3, 3]);
    expect(map.sample(0.5)).toEqual([1, 2, 3, 5]);
    expect(map.sample(2)).toEqual([100, 120, 140, 255]);
    for (const value of [NaN, Infinity, -Infinity]) {
      expect(() => map.sample(value)).toThrow();
      expect(() => lookupColorIndex(value, 2)).toThrow();
    }
  });

  it('snapshots input and returns independent colors and tables', () => {
    const color: [number, number, number, number] = [1, 2, 3, 4];
    const stops = [
      { position: 0, color },
      { position: 1, color: [10, 20, 30, 40] as RgbaColor },
    ];
    const map = createColorMap(stops);
    color[0] = 200;
    stops[0].position = 0.5;
    (map.sample(0) as number[])[1] = 200;
    const table = map.createLookupTable(2);
    table.fill(0);

    expect(map.sample(0)).toEqual([1, 2, 3, 4]);
    expect(Array.from(map.createLookupTable(2))).toEqual([1, 2, 3, 4, 10, 20, 30, 40]);
  });

  it('samples canonical palettes and produces equivalent 256-entry tables', () => {
    const examples = [
      ['viridis', [68, 1, 84, 255], [33, 145, 140, 255], [253, 231, 37, 255]],
      ['magma', [0, 0, 4, 255], [183, 55, 121, 255], [252, 253, 191, 255]],
      ['grayscale', [0, 0, 0, 255], [128, 128, 128, 255], [255, 255, 255, 255]],
    ] as const;

    for (const [name, first, middle, last] of examples) {
      const map = createColorMap(name);
      expect(map.sample(0)).toEqual(first);
      expect(map.sample(128 / 255)).toEqual(middle);
      expect(map.sample(1)).toEqual(last);
      const table = map.createLookupTable(256);
      for (let index = 0; index < 256; index++) {
        expect(Array.from(table.slice(index * 4, index * 4 + 4))).toEqual(
          map.sample(index / 255),
        );
      }
    }
  });

  it('uses nearest lookup indices and checks sizes', () => {
    expect(lookupColorIndex(-1, 4)).toBe(0);
    expect(lookupColorIndex(0.5, 4)).toBe(2);
    expect(lookupColorIndex(2, 4)).toBe(3);
    for (const size of [0, 1, -1, 2.5, Infinity, NaN, Number.MAX_SAFE_INTEGER]) {
      expect(() => lookupColorIndex(0, size)).toThrow();
      expect(() => createColorMap('grayscale').createLookupTable(size)).toThrow();
    }
  });

  it('rejects malformed, unordered, incomplete, or invalid stops', () => {
    const valid = [
      { position: 0, color: [0, 0, 0, 0] },
      { position: 1, color: [255, 255, 255, 255] },
    ];
    const invalid: unknown[] = [
      [],
      [valid[0]],
      [valid[1], valid[0]],
      [valid[0], valid[0], valid[1]],
      [{ ...valid[0], position: 0.1 }, valid[1]],
      [valid[0], { ...valid[1], position: NaN }],
      [valid[0], { ...valid[1], position: 1.1 }],
      // oxlint-disable-next-line eslint/no-sparse-arrays -- Test a missing color stop.
      [valid[0], , valid[1]],
      [{ ...valid[0], color: [0, 0, 0] }, valid[1]],
      // oxlint-disable-next-line eslint/no-sparse-arrays -- Test a missing RGBA component.
      [{ ...valid[0], color: [0, , 0, 0] }, valid[1]],
      [{ ...valid[0], color: [0, 0.5, 0, 0] }, valid[1]],
      [{ ...valid[0], color: [0, -1, 0, 0] }, valid[1]],
      [{ ...valid[0], color: [0, 256, 0, 0] }, valid[1]],
    ];

    for (const stops of invalid) {
      expect(() => createColorMap(stops as readonly ColorStop[])).toThrow();
    }

    expect(() => createColorMap('unknown' as 'viridis')).toThrow();
  });
});
