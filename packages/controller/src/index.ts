/** Public entry for shared analysis, timeline, and interaction state. */

export { createController } from './controller.js';
export type {
  AnalysisExecutor,
  AnalysisRequest,
  AnalysisState,
  ControllerDisplay,
  ControllerOptions,
  ControllerSnapshot,
  ControllerSource,
  PlaybackState,
  SelectionUpdate,
  SpectralController,
} from './types.js';

export type {
  TileLoadRequest,
  OverviewLoadRequest,
  TiledAnalysisOptions,
  TiledAnalysisProvider,
  TiledAnalysisSnapshot,
} from './tiled-analysis.js';
export type { TileCoverage } from './tile-request-plan.js';
export {
  selectAnalysisResource,
  equalAnalysisResource,
  createAnalysisActions,
} from './analysis-resource.js';
export type {
  AnalysisResourceOptions,
  AnalysisResourceSnapshot,
} from './analysis-resource.js';
