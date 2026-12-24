/** Projects controller analysis state into a lightweight resource and actions. */

import type { SpectrogramData, SpectrogramReadModel } from '@spectrals/visualization';
import type { TileCoverage } from './tile-request-plan.js';
import type { TiledAnalysisOptions, TiledAnalysisSnapshot } from './tiled-analysis.js';
import type {
  AnalysisExecutor,
  AnalysisState,
  ControllerSnapshot,
  SpectralController,
} from './types.js';

/** A read-only projection of controller-owned state. Result buffers and tiled models are borrowed. */
export interface AnalysisResourceSnapshot {
  /** Shared read model for dense or incremental data, including cached offscreen data. */
  readonly data: SpectrogramReadModel | undefined;
  readonly result: SpectrogramData | undefined;
  readonly status: AnalysisState['status'];
  readonly isLoading: boolean;
  readonly isProcessing: boolean;
  readonly isRefining: boolean;
  readonly isError: boolean;
  readonly error: unknown;
  readonly progress: number | undefined;
  readonly isCancelled: boolean;
  readonly isLimited: boolean;
  readonly detailCoverage: TileCoverage | undefined;
  readonly displayCoverage: TileCoverage | undefined;
  readonly refinement: TiledAnalysisSnapshot['refinement'] | undefined;
  readonly overviewActive: boolean;
  /** A whole-source overview is being prepared, potentially in the background. */
  readonly overviewPending: boolean;
  /** Overview preparation continues after visible detail is complete. */
  readonly isBackground: boolean;
}

/** Select only analysis fields, without owning a second store or modifying borrowed buffers. */
export function selectAnalysisResource(
  snapshot: ControllerSnapshot,
): AnalysisResourceSnapshot {
  const { analysis, tiled } = snapshot;
  const data =
    snapshot.spectrogram ??
    (tiled && (tiled.cachedTiles > 0 || tiled.model.overview) ? tiled.model : undefined);
  const isProcessing = analysis.status === 'running';
  const hasVisibleData = tiled
    ? tiled.displayCoverage !== 'none'
    : (data?.time.count ?? 0) > 0;
  const emptyViewport =
    !!tiled && tiled.visibleFrames.start === tiled.visibleFrames.endExclusive;
  const isBackground =
    !!tiled?.overviewPending &&
    !tiled.overviewActive &&
    tiled.detailCoverage === 'complete';

  return {
    data,
    result: snapshot.result,
    status: analysis.status,
    isLoading: isProcessing && !hasVisibleData && !emptyViewport,
    isProcessing,
    isRefining:
      isProcessing &&
      hasVisibleData &&
      (!tiled ||
        tiled.refinement === 'loading' ||
        (tiled.overviewActive && tiled.overviewPending)),
    isError: analysis.status === 'error',
    error: analysis.status === 'error' ? analysis.error : undefined,
    progress: analysis.status === 'running' ? analysis.progress : undefined,
    isCancelled: analysis.status === 'cancelled',
    isLimited: analysis.status === 'limited' || tiled?.refinement === 'limited',
    detailCoverage: tiled?.detailCoverage,
    displayCoverage: tiled?.displayCoverage,
    refinement: tiled?.refinement,
    overviewActive: tiled?.overviewActive ?? false,
    overviewPending: tiled?.overviewPending ?? false,
    isBackground,
  };
}

/** Equality suitable for framework selectors; interaction changes do not replace the projection. */
export function equalAnalysisResource(
  a: AnalysisResourceSnapshot,
  b: AnalysisResourceSnapshot,
): boolean {
  return (Object.keys(a) as (keyof AnalysisResourceSnapshot)[]).every((key) =>
    Object.is(a[key], b[key]),
  );
}

/** Choose either a dense executor or tiled options for analysis actions. */
export type AnalysisResourceOptions =
  | { readonly executor: AnalysisExecutor; readonly tiled?: never }
  | { readonly tiled: TiledAnalysisOptions; readonly executor?: never };

/** Actions use the controller's current source and never replace or dispose it. */
export function createAnalysisActions(
  controller: SpectralController,
  options?: AnalysisResourceOptions,
) {
  const run = (): Promise<SpectrogramData | undefined> | void => {
    if (options?.executor) return controller.analyze(options.executor);
    if (options?.tiled) return controller.startTiledAnalysis(options.tiled);
    throw new Error('An analysis executor or tiled options are required to run');
  };

  return {
    run,
    retry: (): Promise<SpectrogramData | undefined> | void => {
      if (!options?.executor && controller.getSnapshot().tiled)
        return controller.refreshTiledAnalysis();
      return run();
    },
    cancel: () => controller.cancel(),
  };
}
