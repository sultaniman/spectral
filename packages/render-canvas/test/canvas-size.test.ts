/** Exercises canvas size behavior and boundary cases. */

import { describe, expect, it } from 'vitest';
import {
  calculateCanvasDimensions,
  checkRasterSize,
  resizeCanvas,
} from '../src/canvas-size.js';

describe('calculateCanvasDimensions', () => {
  it('rounds each CSS dimension at a fractional pixel ratio', () => {
    expect(
      calculateCanvasDimensions({
        cssWidth: 100.4,
        cssHeight: 50,
        devicePixelRatio: 1.25,
      }),
    ).toEqual({
      cssWidth: 100.4,
      cssHeight: 50,
      devicePixelRatio: 1.25,
      pixelWidth: 126,
      pixelHeight: 63,
    });
  });

  it('allows hidden and zero-sized canvases', () => {
    expect(
      calculateCanvasDimensions({
        cssWidth: 0,
        cssHeight: 100,
        devicePixelRatio: 2,
        maxRasterBytes: 0,
      }),
    ).toMatchObject({ pixelWidth: 0, pixelHeight: 200 });
  });

  it.each([-1, NaN, Infinity, -Infinity])('rejects invalid CSS width %s', (cssWidth) => {
    expect(() =>
      calculateCanvasDimensions({ cssWidth, cssHeight: 1, devicePixelRatio: 1 }),
    ).toThrow(RangeError);
    expect(() =>
      calculateCanvasDimensions({
        cssWidth: 1,
        cssHeight: cssWidth,
        devicePixelRatio: 1,
      }),
    ).toThrow(RangeError);
  });

  it.each([0, -1, NaN, Infinity, -Infinity])(
    'rejects invalid pixel ratio %s',
    (devicePixelRatio) => {
      expect(() =>
        calculateCanvasDimensions({ cssWidth: 1, cssHeight: 1, devicePixelRatio }),
      ).toThrow(RangeError);
    },
  );

  it('rejects rounded dimensions outside the unsigned-long range', () => {
    expect(() =>
      calculateCanvasDimensions({
        cssWidth: 0x100000000,
        cssHeight: 0,
        devicePixelRatio: 1,
      }),
    ).toThrow(RangeError);
    expect(() =>
      calculateCanvasDimensions({
        cssWidth: Number.MAX_VALUE,
        cssHeight: 0,
        devicePixelRatio: 2,
      }),
    ).toThrow(RangeError);
  });
});

describe('checkRasterSize', () => {
  it('returns RGBA bytes and enforces the default and explicit budgets', () => {
    expect(checkRasterSize(4, 3)).toBe(48);
    expect(checkRasterSize(8192, 4096)).toBe(128 * 1024 * 1024);
    expect(() => checkRasterSize(8192, 4097)).toThrow(RangeError);
    expect(checkRasterSize(4, 3, 48)).toBe(48);
    expect(() => checkRasterSize(4, 3, 47)).toThrow(RangeError);
    expect(checkRasterSize(0xffffffff, 0, 0)).toBe(0);
  });

  it.each([-1, 0.5, NaN, Infinity, 0x100000000])(
    'rejects invalid backing dimension %s',
    (dimension) => {
      expect(() => checkRasterSize(dimension, 0)).toThrow(RangeError);
      expect(() => checkRasterSize(0, dimension)).toThrow(RangeError);
    },
  );

  it.each([-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, null])(
    'rejects invalid budget %s',
    (budget) => {
      expect(() => checkRasterSize(0, 0, budget as number)).toThrow(RangeError);
    },
  );

  it('rejects unsafe byte counts even with a maximum safe budget', () => {
    expect(() =>
      checkRasterSize(0xffffffff, 0xffffffff, Number.MAX_SAFE_INTEGER),
    ).toThrow(RangeError);
  });
});

describe('resizeCanvas', () => {
  it('does not assign unchanged dimensions', () => {
    const writes: string[] = [];
    const canvas = {
      get width() {
        return 100;
      },
      set width(value: number) {
        writes.push(`width ${value}`);
      },
      get height() {
        return 50;
      },
      set height(value: number) {
        writes.push(`height ${value}`);
      },
    };

    expect(
      resizeCanvas(canvas, { cssWidth: 80, cssHeight: 40, devicePixelRatio: 1.25 }),
    ).toMatchObject({
      pixelWidth: 100,
      pixelHeight: 50,
    });
    expect(writes).toEqual([]);
  });

  it('shrinks before expanding and assigns rounded dimensions', () => {
    const writes: string[] = [];
    let width = 100;
    let height = 50;
    const canvas = {
      get width() {
        return width;
      },
      set width(value: number) {
        width = value;
        writes.push(`width ${value}`);
      },
      get height() {
        return height;
      },
      set height(value: number) {
        height = value;
        writes.push(`height ${value}`);
      },
    };

    resizeCanvas(canvas, { cssWidth: 40.1, cssHeight: 80.4, devicePixelRatio: 1.25 });
    expect(writes).toEqual(['width 50', 'height 101']);

    writes.length = 0;
    resizeCanvas(canvas, { cssWidth: 100, cssHeight: 20, devicePixelRatio: 1 });
    expect(writes).toEqual(['height 20', 'width 100']);
  });

  it('validates the budget before modifying the backing store', () => {
    const canvas = { width: 10, height: 10 };

    expect(() =>
      resizeCanvas(canvas, {
        cssWidth: 20,
        cssHeight: 20,
        devicePixelRatio: 1,
        maxRasterBytes: 1599,
      }),
    ).toThrow(RangeError);
    expect(canvas).toEqual({ width: 10, height: 10 });
  });
});
