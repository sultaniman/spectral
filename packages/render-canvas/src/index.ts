/** Public Canvas2D spectrogram rendering and backing-store helpers. */

export { calculateCanvasDimensions, resizeCanvas } from './canvas-size.js';
export type {
  CanvasBackingStore,
  CanvasDimensions,
  CanvasSizeOptions,
} from './canvas-size.js';
export { drawSpectrogram } from './spectrogram.js';
export type { DrawSpectrogramOptions, SpectrogramCanvasContext } from './spectrogram.js';
export { createSpectrogramRasterCache } from './raster-cache.js';
export type {
  SpectrogramRasterCache,
  SpectrogramRasterCacheOptions,
  SpectrogramRasterCacheSnapshot,
} from './raster-cache.js';
