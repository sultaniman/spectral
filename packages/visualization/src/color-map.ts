/** Interpolates color stops and produces RGBA lookup tables. */

import { magmaColors, viridisColors } from './color-palettes.js';

/** RGBA channels represented as integer bytes. */
export type RgbaColor = readonly [
  red: number,
  green: number,
  blue: number,
  alpha: number,
];

/** A color at a normalized position in a palette. */
export interface ColorStop {
  readonly position: number;
  readonly color: RgbaColor;
}

/** Names of the supplied color palettes. */
export type BuiltinColorMapName = 'grayscale' | 'viridis' | 'magma';

/** Samples colors and creates caller-owned RGBA lookup tables. */
export interface ColorMap {
  sample(intensity: number): RgbaColor;
  createLookupTable(size: number): Uint8Array;
}

const channelCount = 4;
const byteMask = 0xff;
const redShift = 16;
const greenShift = 8;

/** Require an RGBA lookup length that fits a safe integer. */
function validateSize(size: number): void {
  if (
    !Number.isSafeInteger(size) ||
    size < 2 ||
    !Number.isSafeInteger(size * channelCount)
  ) {
    throw new RangeError('size must be an integer of at least 2 with a safe RGBA length');
  }
}

/** Constrain finite normalized intensity to the inclusive zero-to-one domain. */
function clampIntensity(intensity: number): number {
  if (!Number.isFinite(intensity)) {
    throw new RangeError('intensity must be finite');
  }

  return Math.max(0, Math.min(1, intensity));
}

/** Clamp intensity and select the nearest lookup-table index. */
export function lookupColorIndex(intensity: number, size: number): number {
  validateSize(size);
  return Math.round(clampIntensity(intensity) * (size - 1));
}

/** Unpack RGB palette entries into opaque, uniformly spaced color stops. */
function paletteStops(colors: readonly number[]): ColorStop[] {
  return colors.map((packed, index) => ({
    position: index / (colors.length - 1),
    color: [
      (packed >> redShift) & byteMask,
      (packed >> greenShift) & byteMask,
      packed & byteMask,
      byteMask,
    ],
  }));
}

/** Validate and copy palette stops so later caller mutations cannot change the map. */
function snapshotStops(stops: readonly ColorStop[]): ColorStop[] {
  if (!Array.isArray(stops) || stops.length < 2) {
    throw new RangeError('color map requires at least two stops');
  }

  const snapshot: ColorStop[] = [];
  let previousPosition = -1;

  for (let index = 0; index < stops.length; index++) {
    const stop = stops[index];
    if (
      !stop ||
      !Number.isFinite(stop.position) ||
      stop.position < 0 ||
      stop.position > 1 ||
      stop.position <= previousPosition ||
      !Array.isArray(stop.color) ||
      stop.color.length !== channelCount
    ) {
      throw new RangeError('invalid color stop');
    }

    const [red, green, blue, alpha] = stop.color;
    if (
      ![red, green, blue, alpha].every(
        (channel) => Number.isInteger(channel) && channel >= 0 && channel <= byteMask,
      )
    ) {
      throw new RangeError('color channels must be integer bytes');
    }

    snapshot.push({ position: stop.position, color: [red, green, blue, alpha] });
    previousPosition = stop.position;
  }

  if (snapshot[0].position !== 0 || snapshot[snapshot.length - 1].position !== 1) {
    throw new RangeError('color stops must include 0 and 1');
  }

  return snapshot;
}

/** Snapshot color stops and create an interpolating color map. */
export function createColorMap(
  stops: readonly ColorStop[] | BuiltinColorMapName,
): ColorMap {
  let source: readonly ColorStop[];
  if (stops === 'grayscale') {
    source = [
      { position: 0, color: [0, 0, 0, byteMask] },
      { position: 1, color: [byteMask, byteMask, byteMask, byteMask] },
    ];
  } else if (stops === 'viridis') {
    source = paletteStops(viridisColors);
  } else if (stops === 'magma') {
    source = paletteStops(magmaColors);
  } else if (Array.isArray(stops)) {
    source = stops;
  } else {
    throw new RangeError('unknown color map');
  }

  const snapshot = snapshotStops(source);

  /** Interpolate an RGBA value between neighboring palette stops. */
  function sample(intensity: number): RgbaColor {
    const value = clampIntensity(intensity);
    let lower = 0;
    let upper = snapshot.length - 1;

    while (upper - lower > 1) {
      const middle = Math.floor((lower + upper) / 2);
      if (value < snapshot[middle].position) {
        upper = middle;
      } else {
        lower = middle;
      }
    }

    const left = snapshot[lower];
    const right = snapshot[upper];
    const fraction = (value - left.position) / (right.position - left.position);
    const channel = (index: number): number =>
      Math.round(left.color[index] + fraction * (right.color[index] - left.color[index]));
    return [channel(0), channel(1), channel(2), channel(3)];
  }

  /** Sample an evenly spaced palette into a new packed RGBA byte array. */
  function createLookupTable(size: number): Uint8Array {
    validateSize(size);

    const table = new Uint8Array(size * channelCount);
    for (let index = 0; index < size; index++) {
      table.set(sample(index / (size - 1)), index * channelCount);
    }

    return table;
  }

  return { sample, createLookupTable };
}
