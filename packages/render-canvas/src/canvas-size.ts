/** Validates and sizes canvas backing stores against an RGBA memory budget. */

/** CSS dimensions, device pixel ratio, and optional RGBA raster budget. */
export interface CanvasSizeOptions {
  readonly cssWidth: number;
  readonly cssHeight: number;
  readonly devicePixelRatio: number;
  readonly maxRasterBytes?: number;
}

/** CSS size and rounded backing-store dimensions. */
export interface CanvasDimensions {
  readonly cssWidth: number;
  readonly cssHeight: number;
  readonly devicePixelRatio: number;
  readonly pixelWidth: number;
  readonly pixelHeight: number;
}

/** Minimal mutable canvas dimensions used by the resize helper. */
export interface CanvasBackingStore {
  width: number;
  height: number;
}

const maxCanvasDimension = 0xffffffff;
const defaultMaxRasterBytes = 128 * 1024 * 1024;
/** Number of bytes in one RGBA backing pixel. */
export const RGBA_BYTES_PER_PIXEL = 4;

/** Validate backing dimensions and return their RGBA byte count. */
export function checkRasterSize(
  width: number,
  height: number,
  maxRasterBytes?: number,
): number {
  if (
    !Number.isInteger(width) ||
    width < 0 ||
    width > maxCanvasDimension ||
    !Number.isInteger(height) ||
    height < 0 ||
    height > maxCanvasDimension
  ) {
    throw new RangeError('Raster dimensions must be nonnegative unsigned-long integers');
  }

  const budget = maxRasterBytes === undefined ? defaultMaxRasterBytes : maxRasterBytes;
  if (!Number.isSafeInteger(budget) || budget < 0) {
    throw new RangeError('Raster budget must be a nonnegative safe integer');
  }

  const byteCount = width * height * RGBA_BYTES_PER_PIXEL;
  if (!Number.isSafeInteger(byteCount)) {
    throw new RangeError(
      `Raster size exceeds the safe integer range (budget: ${budget} bytes)`,
    );
  }

  if (byteCount > budget) {
    throw new RangeError(`Raster requires ${byteCount} bytes (budget: ${budget} bytes)`);
  }

  return byteCount;
}

/** @see https://developer.mozilla.org/en-US/docs/Web/API/Window/devicePixelRatio */
export function calculateCanvasDimensions(options: CanvasSizeOptions): CanvasDimensions {
  const { cssWidth, cssHeight, devicePixelRatio, maxRasterBytes } = options;

  if (
    !Number.isFinite(cssWidth) ||
    cssWidth < 0 ||
    !Number.isFinite(cssHeight) ||
    cssHeight < 0
  ) {
    throw new RangeError('CSS dimensions must be finite and nonnegative');
  }

  if (!Number.isFinite(devicePixelRatio) || devicePixelRatio <= 0) {
    throw new RangeError('Device pixel ratio must be finite and positive');
  }

  const pixelWidth = Math.round(cssWidth * devicePixelRatio);
  const pixelHeight = Math.round(cssHeight * devicePixelRatio);
  checkRasterSize(pixelWidth, pixelHeight, maxRasterBytes);

  return { cssWidth, cssHeight, devicePixelRatio, pixelWidth, pixelHeight };
}

/** @see https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/width Assigning a dimension resets the bitmap. */
export function resizeCanvas(
  canvas: CanvasBackingStore,
  options: CanvasSizeOptions,
): CanvasDimensions {
  const dimensions = calculateCanvasDimensions(options);
  const { pixelWidth, pixelHeight } = dimensions;

  // Shrink first to avoid allocating a larger intermediate backing store.
  if (pixelWidth < canvas.width) {
    canvas.width = pixelWidth;
  }

  if (pixelHeight < canvas.height) {
    canvas.height = pixelHeight;
  }

  if (pixelWidth > canvas.width) {
    canvas.width = pixelWidth;
  }

  if (pixelHeight > canvas.height) {
    canvas.height = pixelHeight;
  }

  return dimensions;
}
