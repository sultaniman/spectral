import {
  lookupColorIndex,
  type ColorMap,
  type IntensityMapper,
  type SpectrogramReadModel,
  type Viewport,
  type ViewportModel,
} from '@spectral/visualization';
import { checkRasterSize, RGBA_BYTES_PER_PIXEL } from './canvas-size.js';

export interface SpectrogramCanvasContext {
  readonly canvas: { readonly width: number; readonly height: number };
  createImageData(width: number, height: number, settings?: ImageDataSettings): ImageData;
  putImageData(image: ImageData, x: number, y: number): void;
}

export interface DrawSpectrogramOptions {
  readonly model: SpectrogramReadModel;
  readonly viewportModel: ViewportModel | undefined;
  readonly viewport: Viewport | undefined;
  readonly channelIndex: number;
  readonly intensity: IntensityMapper;
  readonly colorMap: ColorMap;
  readonly maxRasterBytes?: number;
}

const colorTableSize = 256;

/**
 * Draw one center-sampled pixel per backing pixel. Zooming out can skip narrow peaks.
 * @see https://html.spec.whatwg.org/multipage/canvas.html#dom-context-2d-putimagedata
 */
export function drawSpectrogram(context: SpectrogramCanvasContext, options: DrawSpectrogramOptions): void {
  const { model, viewportModel, viewport, channelIndex, intensity, colorMap, maxRasterBytes } = options;
  const { width, height } = context.canvas;
  checkRasterSize(width, height, maxRasterBytes);

  if (!Number.isSafeInteger(channelIndex) || channelIndex < 0 || channelIndex >= model.channelCount) {
    throw new RangeError('Channel index out of bounds');
  }

  if (intensity.options.mode === 'decibels' && intensity.options.sourceQuantity !== model.result.quantity) {
    throw new TypeError('Decibel source quantity must match the spectrogram quantity');
  }

  if (width === 0 || height === 0) return;

  if (model.time.count === 0) {
    const image = context.createImageData(width, height, { colorSpace: 'srgb' });
    context.putImageData(image, 0, 0);
    return;
  }

  if (!viewportModel || !viewport) throw new TypeError('A viewport model and viewport are required');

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

  for (let y = 0; y < height; y++) {
    const bin = bins[y];
    if (bin < 0) continue;

    for (let x = 0; x < width; x++) {
      const frame = frames[x];
      if (frame < 0) continue;

      const value = readValue(channelIndex, frame, bin);
      if (value === undefined) continue;

      const color = lookupColorIndex(intensity.toIntensity(value), colorTableSize) * RGBA_BYTES_PER_PIXEL;
      const pixel = (y * width + x) * RGBA_BYTES_PER_PIXEL;
      data[pixel] = table[color];
      data[pixel + 1] = table[color + 1];
      data[pixel + 2] = table[color + 2];
      data[pixel + 3] = table[color + 3];
    }
  }

  context.putImageData(image, 0, 0);
}
