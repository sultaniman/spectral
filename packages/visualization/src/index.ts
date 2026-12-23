/** Public, renderer-independent visualization models and projections. */

export {
  createLinearFrequencyAxis,
  createMelFrequencyAxis,
  createTimeAxis,
} from './axes.js';
export type { AxisModel } from './axes.js';
export type { NumericRange, PositionRange } from './ranges.js';
export { createFrequencyScale, createLinearScale } from './scales.js';
export type { CoordinateScale, FrequencyScale } from './scales.js';
export {
  createSpectrogramModel,
  createTiledSpectrogramModel,
  validateSpectrogramTile,
  validateSpectrogramOverview,
} from './spectrogram.js';
export type {
  SpectralValue,
  SpectrogramData,
  SpectrogramModel,
  SpectrogramReadModel,
  SpectrogramDisplayFrame,
  SpectrogramTile,
  SpectrogramOverview,
  TiledSpectrogramModel,
} from './spectrogram.js';
export { visibleCellRange } from './visible-cells.js';
export type { IndexRange } from './visible-cells.js';
export { createViewportModel } from './viewport.js';
export { createTimeNavigation } from './time-navigation.js';
export type { TimeNavigation } from './time-navigation.js';
export type {
  AxisZoom,
  Viewport,
  ViewportAxes,
  ViewportModel,
  ViewportOptions,
  ViewportPanOptions,
  ViewportPositions,
  ViewportScales,
  ViewportVisibleRanges,
  ViewportZoomOptions,
} from './viewport.js';
export { createIntensityMapper, createDecibelRange } from './intensity.js';
export type { IntensityMapper, IntensityMappingOptions } from './intensity.js';
export { createColorMap, lookupColorIndex } from './color-map.js';
export type { BuiltinColorMapName, ColorMap, ColorStop, RgbaColor } from './color-map.js';
export {
  waveformFrameRange,
  createWaveformBars,
  readWaveformSample,
} from './waveform.js';
export type { WaveformBar, WaveformBarOptions, WaveformSample } from './waveform.js';
export { createAmplitudeTicks, createTimeTicks } from './ticks.js';
export type { AxisTick, AxisTickOptions } from './ticks.js';
export { createFrequencyTicks } from './frequency-ticks.js';
export { cursorFromPosition, projectCursor, readSpectrogramCursor } from './cursor.js';
export type {
  Cursor,
  CursorScales,
  CursorProjection,
  SpectrogramCursorReadout,
} from './cursor.js';
export {
  createSelection,
  selectionPointFromPosition,
  projectSelection,
  projectSelectionHandles,
  resizeSelection,
  selectedSpectrogramCells,
} from './selection.js';
export type {
  Selection,
  SelectionMode,
  SelectionPoint,
  SelectionBounds,
  SelectionProjection,
  SelectionResizeHandle,
  SelectionHandleProjection,
} from './selection.js';
export { annotationSelection, projectAnnotation } from './annotations.js';
export type { AnnotationProjection, AnnotationView } from './annotations.js';
