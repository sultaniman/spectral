/** Rasterizes a spectrogram read model into a Canvas2D backing store. */

import {
  lookupColorIndex,
  type ColorMap,
  type IntensityMapper,
  type SpectrogramReadModel,
  type Viewport,
  type ViewportModel,
} from '@spectrals/visualization';
import { RasterCache, type SpectrogramRasterCache } from './raster-cache.js';
import { checkRasterSize, RGBA_BYTES_PER_PIXEL } from './canvas-size.js';

/** Minimal Canvas2D operations required to draw a spectrogram. */
export interface SpectrogramCanvasContext {
  readonly canvas: { readonly width: number; readonly height: number };
  createImageData(width: number, height: number, settings?: ImageDataSettings): ImageData;
  putImageData(image: ImageData, x: number, y: number): void;
}

/** Read model, viewport, display mapping, and optional raster limits and cache. */
export interface DrawSpectrogramOptions {
  readonly model: SpectrogramReadModel;
  readonly viewportModel: ViewportModel | undefined;
  readonly viewport: Viewport | undefined;
  readonly channelIndex: number;
  readonly intensity: IntensityMapper;
  readonly colorMap: ColorMap;
  readonly maxRasterBytes?: number;
  readonly rasterCache?: SpectrogramRasterCache;
}

const colorTableSize = 256;

/**
 * Draw one center-sampled pixel per backing pixel. Zooming out can skip narrow peaks.
 * @see https://html.spec.whatwg.org/multipage/canvas.html#dom-context-2d-putimagedata
 */
export function drawSpectrogram(
  context: SpectrogramCanvasContext,
  options: DrawSpectrogramOptions,
): void {
  const {
    model,
    viewportModel,
    viewport,
    channelIndex,
    intensity,
    colorMap,
    maxRasterBytes,
    rasterCache,
  } = options;
  const { width, height } = context.canvas;
  checkRasterSize(width, height, maxRasterBytes);

  if (
    !Number.isSafeInteger(channelIndex) ||
    channelIndex < 0 ||
    channelIndex >= model.channelCount
  ) {
    throw new RangeError('Channel index out of bounds');
  }

  if (
    intensity.options.mode === 'decibels' &&
    intensity.options.sourceQuantity !== model.result.quantity
  ) {
    throw new TypeError('Decibel source quantity must match the spectrogram quantity');
  }

  if (width === 0 || height === 0) return;

  if (model.time.count === 0) {
    const image = context.createImageData(width, height, { colorSpace: 'srgb' });
    context.putImageData(image, 0, 0);
    return;
  }

  if (!viewportModel || !viewport)
    throw new TypeError('A viewport model and viewport are required');

  const timeExtent = model.time.extent;
  const frequencyExtent = model.frequency.extent;
  if (
    !timeExtent ||
    !frequencyExtent ||
    viewport.timeSeconds.min < timeExtent.min ||
    viewport.timeSeconds.max > timeExtent.max ||
    viewport.frequencyHz.min < frequencyExtent.min ||
    viewport.frequencyHz.max > frequencyExtent.max
  ) {
    throw new RangeError('Viewport must lie within the spectrogram axes');
  }

  const scales = viewportModel.scales(viewport, {
    time: { start: 0, end: width },
    frequency: { start: height, end: 0 },
  });
  const frames = new Float64Array(width);
  const bins = new Float64Array(height);

  // Resolve each column and row once so pixel loops reuse the same data coordinates as queries.
  for (let x = 0; x < width; x++) {
    frames[x] = model.time.indexAt(scales.time.fromPosition(x + 0.5)) ?? -1;
  }

  for (let y = 0; y < height; y++) {
    bins[y] = model.frequency.indexAt(scales.frequency.fromPosition(y + 0.5)) ?? -1;
  }

  const table = colorMap.createLookupTable(colorTableSize);
  if (table.length !== colorTableSize * RGBA_BYTES_PER_PIXEL) {
    throw new RangeError('Color lookup table has an invalid RGBA length');
  }

  const image = context.createImageData(width, height, { colorSpace: 'srgb' });
  const { data } = image;
  const readValue = (model.displayValueAt ?? model.valueAt).bind(model);
  const cache =
    rasterCache instanceof RasterCache &&
    rasterCache.canRetain(height * RGBA_BYTES_PER_PIXEL)
      ? rasterCache
      : undefined;
  if (model.displayFrameAt) cache?.prepare(intensity, colorMap, bins);
  // Copy RGBA bytes into native-endian words; the output uses the same byte layout.
  const packedTable = new Uint32Array(colorTableSize);
  const packedBytes = new Uint8Array(packedTable.buffer);
  packedBytes.set(table);
  const packedData =
    data instanceof Uint8ClampedArray &&
    data.byteOffset % 4 === 0 &&
    data.byteLength >= width * height * 4
      ? new Uint32Array(data.buffer, data.byteOffset, width * height)
      : undefined;

  const scratch = new Uint32Array(height);
  let previousFrame = -1;
  let previousColumn: Uint32Array | undefined;
  for (let x = 0; x < width; x++) {
    const frame = frames[x];
    if (frame < 0) continue;

    // Reuse a column for adjacent pixels in the same frame, then consult the bounded cache.
    let column = frame === previousFrame ? previousColumn : undefined;
    if (frame !== previousFrame) {
      previousFrame = frame;
      const display = model.displayFrameAt?.(channelIndex, frame);
      if (model.displayFrameAt && !display) {
        // The entire display frame is absent; the backing column remains transparent.
        previousColumn = undefined;
        continue;
      }

      const key =
        display && cache ? cache.key(display.values, display.offset) : undefined;
      column = key === undefined ? undefined : cache?.get(key);
      if (!column) {
        column = key === undefined ? scratch : new Uint32Array(height);
        if (column === scratch) column.fill(0);
        let previousBin = -1;
        let color = 0;
        for (let y = 0; y < height; y++) {
          const bin = bins[y];
          if (bin < 0) continue;

          if (bin !== previousBin) {
            previousBin = bin;
            const value = display
              ? display.values[display.offset + bin]
              : readValue(channelIndex, frame, bin);
            color =
              value === undefined
                ? 0
                : packedTable[
                    lookupColorIndex(intensity.toIntensity(value), colorTableSize)
                  ];
          }

          column[y] = color;
        }

        if (key !== undefined) cache?.set(key, column);
      }

      previousColumn = column;
    }

    if (!column) continue;

    if (packedData) {
      for (let y = 0; y < height; y++) packedData[y * width + x] = column[y];
    } else {
      const bytes = new Uint8Array(column.buffer, column.byteOffset, column.byteLength);
      for (let y = 0; y < height; y++) {
        const pixel = (y * width + x) * RGBA_BYTES_PER_PIXEL;
        data[pixel] = bytes[y * 4];
        data[pixel + 1] = bytes[y * 4 + 1];
        data[pixel + 2] = bytes[y * 4 + 2];
        data[pixel + 3] = bytes[y * 4 + 3];
      }
    }
  }

  context.putImageData(image, 0, 0);
}
